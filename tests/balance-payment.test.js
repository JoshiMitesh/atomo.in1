import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const {
  createPendingBooking,
  recordCapturedPayment,
  openDatabase,
} = require("../lib/payments/booking-store");
const {
  sendBalancePaymentEmail,
  isReminderDue,
  ensureBalancePaymentTables,
  createOrGetBalancePaymentLink,
  processBalancePaymentWebhook,
  getBalancePayment,
  reconcileBalancePayment,
} = require("../lib/payments/balance-payment");
const razorpayModule = require("../lib/payments/razorpay");
const getRazorpayClient = vi.spyOn(razorpayModule, "getRazorpayClient");

let tempDirectory;

function createCapturedElectronBooking() {
  const orderId = "order_BALANCE_TEST_001";
  const booking = createPendingBooking({
    orderId,
    productSlug: "electron",
    productName: "Electron",
    quantity: 1,
    amount: 9900,
    currency: "USD",
    customerName: "Balance Test Customer",
    customerEmail: "balance-test@example.invalid",
    customerPhone: "+919999999999",
    billingAddress: "Test billing address",
    shippingAddress: "Test shipping address",
    pricing: {
      productUnitPriceMinor: 99900,
      couponCode: "CES27",
      discountPercent: 20,
      discountUnitMinor: 19980,
      discountedUnitPriceMinor: 79920,
      balanceUnitMinor: 70020,
    },
  });
  recordCapturedPayment({
    orderId,
    paymentId: "pay_BALANCETEST001",
    amount: 9900,
    currency: "USD",
  });
  return booking;
}

describe("balance payment safeguards", () => {
  beforeEach(() => {
    getRazorpayClient.mockReset();
    tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "atomo-balance-payment-"));
    process.env.PREBOOKING_DB_PATH = path.join(tempDirectory, "test.sqlite");
    process.env.NODE_ENV = "test";
  });

  afterEach(() => {
    delete process.env.PREBOOKING_DB_PATH;
    delete process.env.NODE_ENV;
    if (tempDirectory) fs.rmSync(tempDirectory, { recursive: true, force: true });
    tempDirectory = undefined;
  });

  it("issues the invoice but never creates a Razorpay link or sends email in tests", async () => {
    const booking = createCapturedElectronBooking();

    const result = await sendBalancePaymentEmail(booking.bookingReference);

    expect(result.emailSent).toBe(false);
    expect(result.emailReason).toBe("test_environment");
    expect(result.invoice).toMatchObject({
      bookingReference: booking.bookingReference,
      productTotal: 79920,
      advanceCredit: 9900,
      balanceDue: 70020,
    });
    expect(result.balancePayment).toBeNull();

    const db = openDatabase();
    try {
      expect(db.prepare(
        "SELECT COUNT(*) AS count FROM balance_payment_links"
      ).get().count).toBe(0);
      expect(db.prepare(
        "SELECT email_sent_at FROM final_invoice_issues WHERE booking_reference = ?"
      ).get(booking.bookingReference).email_sent_at).toBeNull();
    } finally {
      db.close();
    }
  });

  it("does not issue a final invoice for an uncaptured booking in tests", async () => {
    const booking = createPendingBooking({
      orderId: "order_BALANCE_UNPAID_001",
      productSlug: "electron",
      productName: "Electron",
      quantity: 1,
      amount: 9900,
      currency: "USD",
      customerName: "Unpaid Test Customer",
      customerEmail: "unpaid@example.invalid",
      customerPhone: "+919999999999",
      pricing: {
        productUnitPriceMinor: 99900,
        discountedUnitPriceMinor: 99900,
      },
    });

    await expect(sendBalancePaymentEmail(booking.bookingReference))
      .rejects.toThrow("Only captured Electron bookings");
  });

  it("allows only one outstanding Payment Link creation reservation per booking", () => {
    const booking = createCapturedElectronBooking();
    const db = openDatabase();
    try {
      ensureBalancePaymentTables(db);
      db.prepare(`
        INSERT INTO balance_payment_link_creation_locks (booking_reference, reference_id)
        VALUES (?, ?)
      `).run(booking.bookingReference, "FIN-2026-000001-01");

      expect(() => db.prepare(`
        INSERT INTO balance_payment_link_creation_locks (booking_reference, reference_id)
        VALUES (?, ?)
      `).run(booking.bookingReference, "FIN-2026-000001-02")).toThrow();
      expect(db.prepare(
        "SELECT COUNT(*) AS count FROM balance_payment_link_creation_locks WHERE booking_reference = ?"
      ).get(booking.bookingReference).count).toBe(1);
    } finally {
      db.close();
    }
  });

  it("creates one exact-amount Payment Link and marks paid only after Razorpay verification", async () => {
    const booking = createCapturedElectronBooking();
    const paymentLink = {
      id: "plink_BALANCETEST001",
      short_url: "https://rzp.io/i/balance-test",
      amount: 70020,
      currency: "USD",
      reference_id: "FIN-2026-000001-01",
      accept_partial: false,
      status: "created",
    };
    const create = vi.fn().mockResolvedValue(paymentLink);
    const fetchLink = vi.fn();
    const fetchPayment = vi.fn();
    getRazorpayClient.mockReturnValue({
      config: { currency: "USD" },
      client: {
        paymentLink: { create, fetch: fetchLink },
        payments: { fetch: fetchPayment },
      },
    });

    const issued = await createOrGetBalancePaymentLink(booking.bookingReference);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      amount: 70020,
      currency: "USD",
      accept_partial: false,
      notify: { email: false, sms: false },
      reminder_enable: false,
      customer: expect.objectContaining({ email: "balance-test@example.invalid" }),
    }));
    expect(issued.balancePayment).toMatchObject({
      paymentLinkId: paymentLink.id,
      amount: 70020,
      status: "created",
    });

    const invoice = issued.invoice;
    fetchLink.mockResolvedValue({
      ...paymentLink,
      status: "paid",
      amount_paid: 70020,
      payments: [{ status: "captured", payment_id: "pay_BALANCEFINAL001" }],
      notes: {
        purpose: "atomo_final_balance",
        booking_reference: booking.bookingReference,
        invoice_reference: invoice.finalInvoiceReference,
      },
    });
    fetchPayment.mockResolvedValue({
      id: "pay_BALANCEFINAL001",
      status: "captured",
      amount: 70020,
      currency: "USD",
    });

    const webhook = {
      eventId: "evt_balance_paid_001",
      eventType: "payment_link.paid",
      paymentLinkId: paymentLink.id,
      paymentId: "pay_BALANCEFINAL001",
    };
    const processed = await processBalancePaymentWebhook(webhook);
    expect(processed).toMatchObject({
      duplicate: false,
      bookingReference: booking.bookingReference,
      paymentId: "pay_BALANCEFINAL001",
      amount: 70020,
    });
    expect(getBalancePayment(booking.bookingReference)).toMatchObject({
      status: "paid",
      amountPaid: 70020,
      paymentId: "pay_BALANCEFINAL001",
    });

    const duplicate = await processBalancePaymentWebhook(webhook);
    expect(duplicate).toEqual({ duplicate: true });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("rejects a Razorpay webhook when the captured amount does not match", async () => {
    const booking = createCapturedElectronBooking();
    const paymentLink = {
      id: "plink_BALANCETEST002",
      short_url: "https://rzp.io/i/balance-test-2",
      amount: 70020,
      currency: "USD",
      reference_id: "FIN-2026-000001-01",
      accept_partial: false,
      status: "created",
    };
    getRazorpayClient.mockReturnValue({
      config: { currency: "USD" },
      client: {
        paymentLink: {
          create: vi.fn().mockResolvedValue(paymentLink),
          fetch: vi.fn().mockResolvedValue({
            ...paymentLink,
            status: "paid",
            amount_paid: 70020,
            payments: [{ status: "captured", payment_id: "pay_BALANCEFINAL002" }],
            notes: {
              purpose: "atomo_final_balance",
              booking_reference: booking.bookingReference,
              invoice_reference: "FIN-2026-000001",
            },
          }),
        },
        payments: {
          fetch: vi.fn().mockResolvedValue({
            id: "pay_BALANCEFINAL002",
            status: "captured",
            payment_link_id: paymentLink.id,
            amount: 70019,
            currency: "USD",
          }),
        },
      },
    });

    await createOrGetBalancePaymentLink(booking.bookingReference);
    await expect(processBalancePaymentWebhook({
      eventId: "evt_balance_bad_amount",
      eventType: "payment_link.paid",
      paymentLinkId: paymentLink.id,
      paymentId: "pay_BALANCEFINAL002",
    })).rejects.toThrow("does not match the outstanding invoice");
    expect(getBalancePayment(booking.bookingReference)).toMatchObject({
      status: "created",
      amountPaid: 0,
      paymentId: null,
    });
  });

  it("retains a creation reservation after an ambiguous Razorpay failure", async () => {
    const booking = createCapturedElectronBooking();
    const timeout = new Error("network timeout");
    getRazorpayClient.mockReturnValue({
      config: { currency: "USD" },
      client: {
        paymentLink: {
          create: vi.fn().mockRejectedValue(timeout),
          fetch: vi.fn(),
        },
        payments: { fetch: vi.fn() },
      },
    });

    await expect(createOrGetBalancePaymentLink(booking.bookingReference))
      .rejects.toThrow("network timeout");
    const db = openDatabase();
    try {
      expect(db.prepare(
        "SELECT COUNT(*) AS count FROM balance_payment_link_creation_locks WHERE booking_reference = ?"
      ).get(booking.bookingReference).count).toBe(1);
    } finally {
      db.close();
    }
    await expect(createOrGetBalancePaymentLink(booking.bookingReference))
      .rejects.toThrow("needs manual reconciliation");
  });

  it("releases a creation reservation after a definite Razorpay 4xx rejection", async () => {
    const booking = createCapturedElectronBooking();
    const rejection = Object.assign(new Error("invalid request"), { statusCode: 400 });
    getRazorpayClient.mockReturnValue({
      config: { currency: "USD" },
      client: {
        paymentLink: {
          create: vi.fn().mockRejectedValue(rejection),
          fetch: vi.fn(),
        },
        payments: { fetch: vi.fn() },
      },
    });

    await expect(createOrGetBalancePaymentLink(booking.bookingReference))
      .rejects.toThrow("invalid request");
    const db = openDatabase();
    try {
      expect(db.prepare(
        "SELECT COUNT(*) AS count FROM balance_payment_link_creation_locks WHERE booking_reference = ?"
      ).get(booking.bookingReference).count).toBe(0);
    } finally {
      db.close();
    }
  });

  it("reconciles an existing paid balance link against its invoice reference and captured payment", async () => {
    const booking = createCapturedElectronBooking();
    const paymentLink = {
      id: "plink_RECONCILETEST001",
      short_url: "https://rzp.io/i/reconcile-test",
      amount: 70020,
      currency: "USD",
      reference_id: "FIN-2026-000001-01",
      accept_partial: false,
      status: "created",
    };
    const remotePaid = {
      ...paymentLink,
      status: "paid",
      amount_paid: 70020,
      payments: [{ status: "captured", payment_id: "pay_RECONCILETEST001" }],
      notes: {
        purpose: "atomo_final_balance",
        booking_reference: booking.bookingReference,
        invoice_reference: "FIN-2026-000001",
      },
    };
    const fetchLink = vi.fn().mockResolvedValue(remotePaid);
    const fetchPayment = vi.fn().mockResolvedValue({
      id: "pay_RECONCILETEST001",
      status: "captured",
      payment_link_id: paymentLink.id,
      amount: 70020,
      currency: "USD",
    });
    getRazorpayClient.mockReturnValue({
      config: { currency: "USD" },
      client: {
        paymentLink: {
          create: vi.fn().mockResolvedValue(paymentLink),
          fetch: fetchLink,
        },
        payments: { fetch: fetchPayment },
      },
    });

    await createOrGetBalancePaymentLink(booking.bookingReference);
    const result = await reconcileBalancePayment(booking.bookingReference);

    expect(result).toMatchObject({
      reconciled: true,
      paymentId: "pay_RECONCILETEST001",
      balancePayment: {
        status: "paid",
        amountPaid: 70020,
        paymentId: "pay_RECONCILETEST001",
      },
    });
    expect(fetchLink).toHaveBeenCalledWith(paymentLink.id);
    expect(fetchPayment).toHaveBeenCalledWith("pay_RECONCILETEST001");
  });

  it("makes a reminder due only after a full 24 hours", () => {
    const now = Date.parse("2026-12-26T12:00:00.000Z");
    expect(isReminderDue("2026-12-25 12:00:01", now)).toBe(false);
    expect(isReminderDue("2026-12-25 12:00:00", now)).toBe(true);
    expect(isReminderDue(null, now)).toBe(false);
    expect(isReminderDue("not-a-date", now)).toBe(false);
  });
});
