import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
} = require("../lib/payments/balance-payment");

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
    paymentId: "pay_BALANCE_TEST_001",
    amount: 9900,
    currency: "USD",
  });
  return booking;
}

describe("balance payment safeguards", () => {
  beforeEach(() => {
    tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "atomo-balance-payment-"));
    process.env.PREBOOKING_DB_PATH = path.join(tempDirectory, "test.sqlite");
    process.env.NODE_ENV = "test";
  });

  afterEach(() => {
    delete process.env.PREBOOKING_DB_PATH;
    delete process.env.NODE_ENV;
    fs.rmSync(tempDirectory, { recursive: true, force: true });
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

  it("makes a reminder due only after a full 24 hours", () => {
    const now = Date.parse("2026-12-26T12:00:00.000Z");
    expect(isReminderDue("2026-12-25 12:00:01", now)).toBe(false);
    expect(isReminderDue("2026-12-25 12:00:00", now)).toBe(true);
    expect(isReminderDue(null, now)).toBe(false);
    expect(isReminderDue("not-a-date", now)).toBe(false);
  });
});
