import { beforeEach, afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { createPendingBooking, recordCapturedPayment, getBookingByReference, openDatabase } =
  require("../lib/payments/booking-store");
const { issueFinalInvoice, sendFinalInvoiceEmail, ensureFinalInvoiceTables } =
  require("../lib/payments/final-invoice");

let tempDirectory;

function createCapturedBooking(overrides = {}) {
  const orderId = overrides.orderId || "order_FINAL001";
  const booking = createPendingBooking({
    orderId,
    productSlug: "electron",
    productName: "Electron",
    quantity: 1,
    amount: 9900,
    currency: "USD",
    customerName: "Test Customer",
    customerEmail: "test@example.com",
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
    ...overrides,
  });
  recordCapturedPayment({
    orderId,
    paymentId: "pay_" + orderId,
    amount: overrides.amount ?? 9900,
    currency: overrides.currency || "USD",
  });
  return booking;
}

describe("final invoice issuance", () => {
  beforeEach(() => {
    tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "atomo-final-invoice-"));
    process.env.PREBOOKING_DB_PATH = path.join(tempDirectory, "test.sqlite");
    process.env.NODE_ENV = "test";
  });

  afterEach(() => {
    delete process.env.PREBOOKING_DB_PATH;
    delete process.env.NODE_ENV;
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  });

  it("issues a final invoice and allocates the captured advance atomically", () => {
    const booking = createCapturedBooking();
    const result = issueFinalInvoice({ bookingReference: booking.bookingReference });

    expect(result).toMatchObject({
      bookingReference: booking.bookingReference,
      productTotal: 79920,
      advanceCredit: 9900,
      balanceDue: 70020,
      currency: "USD",
      duplicate: false,
      emailSent: false,
    });
    expect(result.finalInvoiceReference).toMatch(/^FIN-\d{4}-\d{6}$/);
    expect(getBookingByReference(booking.bookingReference)).toMatchObject({
      advanceCreditStatus: "applied",
      amountCredited: 9900,
    });

    const db = openDatabase();
    try {
      const allocation = db.prepare(
        "SELECT final_invoice_reference, amount_minor FROM advance_credit_allocations WHERE booking_reference = ?"
      ).get(booking.bookingReference);
      const invoice = db.prepare(
        "SELECT final_invoice_reference, product_total_minor, advance_credit_minor, balance_due_minor FROM final_invoice_issues WHERE booking_reference = ?"
      ).get(booking.bookingReference);
      expect(allocation).toMatchObject({
        final_invoice_reference: result.finalInvoiceReference,
        amount_minor: 9900,
      });
      expect(invoice).toMatchObject({
        final_invoice_reference: result.finalInvoiceReference,
        product_total_minor: 79920,
        advance_credit_minor: 9900,
        balance_due_minor: 70020,
      });
    } finally {
      db.close();
    }
  });

  it("returns the same invoice on retries without allocating credit twice", () => {
    const booking = createCapturedBooking();
    const first = issueFinalInvoice({ bookingReference: booking.bookingReference });
    const second = issueFinalInvoice({ bookingReference: booking.bookingReference });
    expect(second.finalInvoiceReference).toBe(first.finalInvoiceReference);
    expect(second.duplicate).toBe(true);
    expect(getBookingByReference(booking.bookingReference).amountCredited).toBe(9900);
  });

  it("rejects bookings without a captured advance", () => {
    const booking = createPendingBooking({
      orderId: "order_UNPAID_FINAL",
      productSlug: "electron",
      productName: "Electron",
      quantity: 1,
      amount: 9900,
      currency: "USD",
      customerName: "Test Customer",
      customerEmail: "test@example.com",
      customerPhone: "+919999999999",
      pricing: { productUnitPriceMinor: 99900, discountedUnitPriceMinor: 99900 },
    });
    expect(() => issueFinalInvoice({ bookingReference: booking.bookingReference }))
      .toThrow("Only captured Electron bookings");
  });

  it("rejects non-Electron products", () => {
    const booking = createCapturedBooking({
      orderId: "order_OTHER001",
      productSlug: "proton",
      productName: "Proton",
    });
    expect(() => issueFinalInvoice({ bookingReference: booking.bookingReference }))
      .toThrow("only for Electron");
  });

  it("rejects an advance larger than the stored discounted total", () => {
    const booking = createCapturedBooking({
      orderId: "order_OVER001",
      amount: 90000,
    });
    expect(() => issueFinalInvoice({ bookingReference: booking.bookingReference }))
      .toThrow("exceeds the discounted product total");
  });

  it("rejects malformed and unknown booking references", () => {
    expect(() => issueFinalInvoice({ bookingReference: "not-a-reference" }))
      .toThrow("valid booking reference");
    expect(() => issueFinalInvoice({ bookingReference: "ATM-FFFFFFFFFFFF" }))
      .toThrow("Booking not found");
  });

  it("allows only one concurrent final-invoice email claim", () => {
    const booking = createCapturedBooking();
    issueFinalInvoice({ bookingReference: booking.bookingReference });
    const { claimFinalInvoiceEmail } = require("../lib/payments/final-invoice");
    const first = claimFinalInvoiceEmail(booking.bookingReference);
    const second = claimFinalInvoiceEmail(booking.bookingReference);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).toBeNull();
  });

  it("rejects stale tokens when checking, completing, or releasing a claim", () => {
    const booking = createCapturedBooking();
    issueFinalInvoice({ bookingReference: booking.bookingReference });
    const {
      claimFinalInvoiceEmail,
      isFinalInvoiceEmailClaimCurrent,
      completeFinalInvoiceEmail,
      releaseFinalInvoiceEmail,
    } = require("../lib/payments/final-invoice");
    const first = claimFinalInvoiceEmail(booking.bookingReference);
    expect(first).toMatch(/^[a-f0-9]{64}$/);

    const db = openDatabase();
    try {
      db.prepare("UPDATE final_invoice_issues SET email_claimed_at = datetime('now', '-31 minutes') WHERE booking_reference = ?")
        .run(booking.bookingReference);
    } finally {
      db.close();
    }

    const second = claimFinalInvoiceEmail(booking.bookingReference);
    expect(second).toMatch(/^[a-f0-9]{64}$/);
    expect(second).not.toBe(first);
    expect(isFinalInvoiceEmailClaimCurrent(booking.bookingReference, first)).toBe(false);
    expect(completeFinalInvoiceEmail(booking.bookingReference, first)).toBe(false);
    expect(releaseFinalInvoiceEmail(booking.bookingReference, first)).toBe(false);
    expect(isFinalInvoiceEmailClaimCurrent(booking.bookingReference, second)).toBe(true);
    expect(completeFinalInvoiceEmail(booking.bookingReference, second)).toBe(true);
    expect(isFinalInvoiceEmailClaimCurrent(booking.bookingReference, second)).toBe(false);
    expect(claimFinalInvoiceEmail(booking.bookingReference)).toBeNull();
  });

  it("uses test-mode email suppression while still issuing the invoice", async () => {
    const booking = createCapturedBooking();
    const result = await sendFinalInvoiceEmail(booking.bookingReference);
    expect(result.emailSent).toBe(false);
    expect(result.emailReason).toBe("test_environment");
    const db = openDatabase();
    try {
      ensureFinalInvoiceTables(db);
      expect(db.prepare(
        "SELECT email_sent_at FROM final_invoice_issues WHERE booking_reference = ?"
      ).get(booking.bookingReference).email_sent_at).toBeNull();
    } finally {
      db.close();
    }
  });
});
