import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const envNames = [
  "NODE_ENV", "PREBOOKING_DB_PATH", "RAZORPAY_ENABLED", "RAZORPAY_MODE",
  "RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "ADMIN_USERNAME",
  "ADMIN_PASSWORD", "ADMIN_SESSION_SECRET",
];
const originalEnv = Object.fromEntries(envNames.map((key) => [key, process.env[key]]));
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "atomo-reconciliation-"));

process.env.NODE_ENV = "test";
process.env.RAZORPAY_ENABLED = "true";
process.env.RAZORPAY_MODE = "test";
process.env.RAZORPAY_KEY_ID = "rzp_test_reconciliation";
process.env.RAZORPAY_KEY_SECRET = "test-secret";
process.env.ADMIN_USERNAME = "admin-test";
process.env.ADMIN_PASSWORD = "admin-password-test";
process.env.ADMIN_SESSION_SECRET = "test-admin-session-secret-that-is-long-enough";

const razorpayModule = require("../lib/payments/razorpay");
const originalGetRazorpayClient = razorpayModule.getRazorpayClient;
const mockOrderFetch = vi.fn();
const mockOrderPayments = vi.fn();
razorpayModule.getRazorpayClient = vi.fn(() => ({
  client: {
    orders: {
      fetch: mockOrderFetch,
      fetchPayments: mockOrderPayments,
    },
  },
  config: { currency: "USD", keyId: "rzp_test_reconciliation", keySecret: "test-secret" },
}));

const app = require("../server");
const { issue } = require("../lib/publishers/auth");
const {
  createPendingBooking,
  getBookingByOrderId,
  recordCapturedPayment,
  openDatabase,
} = require("../lib/payments/booking-store");

let server;
let baseUrl;
let dbPath;
let bookingCounter = 0;

function makeOrder(orderId) {
  return {
    id: orderId,
    amount: 9900,
    currency: "USD",
    status: "paid",
    notes: {
      purpose: "atomo_prebooking",
      product_slug: "electron",
      product_name: "Electron",
      quantity: "1",
    },
  };
}

function makePayment(orderId) {
  return {
    id: "pay_RECONCILE_" + bookingCounter,
    order_id: orderId,
    amount: 9900,
    currency: "USD",
    status: "captured",
  };
}

async function reconcile(orderId, authenticated = true) {
  return fetch(baseUrl + "/admin/api/bookings/" + orderId + "/reconcile", {
    method: "POST",
    headers: authenticated ? { cookie: "atomo_admin=" + issue(process.env.ADMIN_USERNAME) } : {},
  });
}

describe("admin Razorpay payment reconciliation", () => {
  beforeAll(async () => {
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = "http://127.0.0.1:" + server.address().port;
  });

  beforeEach(() => {
    bookingCounter += 1;
    dbPath = path.join(tempRoot, "reconciliation-" + bookingCounter + ".sqlite");
    process.env.PREBOOKING_DB_PATH = dbPath;
    mockOrderFetch.mockReset();
    mockOrderPayments.mockReset();
  });

  afterEach(() => {
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(dbPath + suffix, { force: true });
    }
  });

  afterAll(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    razorpayModule.getRazorpayClient = originalGetRazorpayClient;
    for (const key of envNames) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  function createBooking() {
    const orderId = "order_RECONCILE" + bookingCounter;
    const booking = createPendingBooking({
      orderId,
      productSlug: "electron",
      productName: "Electron",
      quantity: 1,
      amount: 9900,
      currency: "USD",
      customerName: "Reconciliation Test",
      customerEmail: "reconciliation@example.invalid",
      customerPhone: "+919999999999",
      pricing: {},
    });
    return { orderId, booking };
  }

  async function confirmBooking(reference, authenticated = true) {
    return fetch(baseUrl + "/admin/api/bookings/" + reference + "/confirm", {
      method: "POST",
      headers: authenticated
        ? { cookie: "atomo_admin=" + issue(process.env.ADMIN_USERNAME) }
        : {},
    });
  }

  function prepareConfirmationRecords(booking, { paid = true } = {}) {
    const paymentId = "pay_CONFIRM_" + bookingCounter;
    recordCapturedPayment({
      orderId: "order_RECONCILE" + bookingCounter,
      paymentId,
      amount: 9900,
      currency: "USD",
    });

    const db = openDatabase();
    try {
      require("../lib/payments/final-invoice").ensureFinalInvoiceTables(db);
      require("../lib/payments/balance-payment").ensureBalancePaymentTables(db);

      const invoiceReference = "FIN-TEST-" + bookingCounter;
      db.prepare(`
        UPDATE prebookings
        SET advance_credit_status='applied',amount_credited_minor=9900
        WHERE booking_reference=?
      `).run(booking.bookingReference);

      db.prepare(`
        INSERT INTO advance_credit_allocations
          (booking_reference,final_invoice_reference,amount_minor,currency)
        VALUES (?,?,9900,'USD')
      `).run(booking.bookingReference, invoiceReference);

      db.prepare(`
        INSERT INTO final_invoice_issues
          (booking_reference,final_invoice_reference,product_total_minor,
           advance_credit_minor,balance_due_minor,currency)
        VALUES (?,?,99900,9900,90000,'USD')
      `).run(booking.bookingReference, invoiceReference);

      db.prepare(`
        INSERT INTO balance_payment_links
          (booking_reference,razorpay_payment_link_id,reference_id,short_url,
           amount_minor,currency,status,amount_paid_minor,payment_id,paid_at)
        VALUES (?,?,?,?,?,'USD',?,?,?,?)
      `).run(
        booking.bookingReference,
        "plink_CONFIRM_" + bookingCounter,
        "ref_CONFIRM_" + bookingCounter,
        "https://example.invalid/pay",
        90000,
        paid ? "paid" : "created",
        paid ? 90000 : 0,
        paid ? "pay_BALANCE_" + bookingCounter : null,
        paid ? "2026-12-26 10:00:00" : null,
      );
    } finally {
      db.close();
    }
  }

  it("requires an authenticated admin session", async () => {
    const { orderId } = createBooking();
    const response = await reconcile(orderId, false);
    expect(response.status).toBe(401);
    expect(mockOrderFetch).not.toHaveBeenCalled();
  });

  it("records only a captured Razorpay payment that matches the saved booking", async () => {
    const { orderId, booking } = createBooking();
    mockOrderFetch.mockResolvedValue(makeOrder(orderId));
    mockOrderPayments.mockResolvedValue({ count: 1, items: [makePayment(orderId)] });

    const response = await reconcile(orderId);
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.reconciled).toBe(true);
    expect(result.bookingReference).toBe(booking.bookingReference);
    expect(result.paymentId).toBe("pay_RECONCILE_" + bookingCounter);
    expect(getBookingByOrderId(orderId).paymentStatus).toBe("captured");
    expect(mockOrderFetch).toHaveBeenCalledWith(orderId);
    expect(mockOrderPayments).toHaveBeenCalledWith(orderId);
  });

  it("leaves a booking unchanged when Razorpay has no captured payment", async () => {
    const { orderId } = createBooking();
    mockOrderFetch.mockResolvedValue(makeOrder(orderId));
    mockOrderPayments.mockResolvedValue({ count: 0, items: [] });

    const response = await reconcile(orderId);
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.reconciled).toBe(false);
    expect(result.reason).toBe("no_captured_payment");
    expect(getBookingByOrderId(orderId).paymentStatus).toBe("created");
  });

  it("rejects mismatched captured payment amounts without changing the booking", async () => {
    const { orderId } = createBooking();
    mockOrderFetch.mockResolvedValue(makeOrder(orderId));
    mockOrderPayments.mockResolvedValue({
      count: 1,
      items: [{ ...makePayment(orderId), amount: 100 }],
    });

    const response = await reconcile(orderId);
    expect(response.status).toBe(409);
    expect(getBookingByOrderId(orderId).paymentStatus).toBe("created");
  });

  it("requires an authenticated admin to confirm a booking", async () => {
    const { booking } = createBooking();
    const response = await confirmBooking(booking.bookingReference, false);
    expect(response.status).toBe(401);
  });

  it("does not confirm a booking while its balance is unpaid", async () => {
    const { booking } = createBooking();
    prepareConfirmationRecords(booking, { paid: false });

    const response = await confirmBooking(booking.bookingReference);
    const result = await response.json();

    expect(response.status).toBe(409);
    expect(result.error).toMatch(/not fully paid/i);
    expect(getBookingByOrderId("order_RECONCILE" + bookingCounter).bookingStatus)
      .toBe("payment_received_pending_confirmation");
  });

  it("confirms a fully paid booking and treats retries as idempotent", async () => {
    const { booking } = createBooking();
    prepareConfirmationRecords(booking);

    const firstResponse = await confirmBooking(booking.bookingReference);
    const firstResult = await firstResponse.json();

    expect(firstResponse.status).toBe(200);
    expect(firstResult.success).toBe(true);
    expect(firstResult.alreadyConfirmed).toBe(false);
    expect(firstResult.bookingStatus).toBe("confirmed");

    const secondResponse = await confirmBooking(booking.bookingReference);
    const secondResult = await secondResponse.json();

    expect(secondResponse.status).toBe(200);
    expect(secondResult.success).toBe(true);
    expect(secondResult.alreadyConfirmed).toBe(true);
    expect(getBookingByOrderId("order_RECONCILE" + bookingCounter).bookingStatus)
      .toBe("confirmed");
  });

});
