import { beforeEach, afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const {
  createPendingBooking,
  getBookingByOrderId,
  getOrCreateInvoiceReference,
  recordCapturedPayment,
  processCapturedWebhook,
  claimInvoiceEmail,
  markInvoiceEmailSent,
  releaseInvoiceEmailClaim,
  claimCheckoutRequest,
  releaseCheckoutRequest,
} = require("../lib/payments/booking-store");

let tempDirectory;

function createBooking(orderId = "order_TEST123") {
  return createPendingBooking({
    orderId,
    productSlug: "electron",
    productName: "Electron",
    quantity: 1,
    amount: 9900,
    currency: "USD",
    customerName: "Test Customer",
    customerEmail: "test@example.com",
    customerPhone: "+919999999999",
    company: "",
    gstin: "",
    pricing: {
      productUnitPriceMinor: 99900,
      couponCode: "CES27",
      discountPercent: 20,
      discountUnitMinor: 19980,
      discountedUnitPriceMinor: 79920,
      balanceUnitMinor: 70020,
    },
  });
}

describe("pre-booking store", () => {
  beforeEach(() => {
    tempDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), "atomo-booking-test-")
    );
    process.env.PREBOOKING_DB_PATH = path.join(
      tempDirectory,
      "test.sqlite"
    );
  });

  afterEach(() => {
    delete process.env.PREBOOKING_DB_PATH;
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  });

  it("claims checkout keys once and replays the completed response", () => {
    const idempotencyKey = "checkout_test_key_000001";
    const requestHash = "a".repeat(64);
    const response = {
      order_id: "order_IDEMPOTENT001",
      booking_reference: "ATM-ABCDEF123456",
      amount: 9900,
      currency: "USD",
    };

    expect(claimCheckoutRequest({ idempotencyKey, requestHash })).toEqual({
      status: "claimed",
    });
    expect(claimCheckoutRequest({ idempotencyKey, requestHash })).toEqual({
      status: "processing",
    });
    expect(claimCheckoutRequest({
      idempotencyKey,
      requestHash: "b".repeat(64),
    })).toEqual({ status: "conflict" });

    createPendingBooking({
      orderId: response.order_id,
      productSlug: "electron",
      productName: "Electron",
      quantity: 1,
      amount: 9900,
      currency: "USD",
      customerName: "Test Customer",
      customerEmail: "test@example.com",
      customerPhone: "+919999999999",
      pricing: {},
      bookingReference: response.booking_reference,
      idempotencyKey,
      idempotencyResponse: response,
    });

    expect(claimCheckoutRequest({ idempotencyKey, requestHash })).toEqual({
      status: "completed",
      response,
    });
  });

  it("releases a checkout claim only while it is processing", () => {
    const idempotencyKey = "checkout_test_key_000002";
    const requestHash = "c".repeat(64);

    expect(claimCheckoutRequest({ idempotencyKey, requestHash }).status).toBe("claimed");
    releaseCheckoutRequest(idempotencyKey);
    expect(claimCheckoutRequest({ idempotencyKey, requestHash }).status).toBe("claimed");
  });

  it("assigns one persistent invoice number per booking", () => {
    const first = createBooking();
    const second = createBooking("order_TEST456");

    const firstInvoice = getOrCreateInvoiceReference(first.bookingReference);
    const retryInvoice = getOrCreateInvoiceReference(first.bookingReference);
    const secondInvoice = getOrCreateInvoiceReference(second.bookingReference);

    expect(firstInvoice).toBe("INV-000010");
    expect(retryInvoice).toBe(firstInvoice);
    expect(secondInvoice).toBe("INV-000011");
  });

  it("creates and retrieves a pending booking", () => {
    const created = createBooking();
    const booking = getBookingByOrderId("order_TEST123");

    expect(created.bookingReference).toMatch(/^ATM-[A-F0-9]{12}$/);
    expect(booking.productSlug).toBe("electron");
    expect(booking.amount).toBe(9900);
    expect(booking.currency).toBe("USD");
    expect(booking.paymentStatus).toBe("created");
    expect(booking.paymentId).toBeNull();
  });

  it("persists the Electron pricing and coupon snapshot", () => {
    createBooking();

    const booking = getBookingByOrderId("order_TEST123");

    expect(booking.productUnitPriceMinor).toBe(99900);
    expect(booking.couponCode).toBe("CES27");
    expect(booking.discountPercent).toBe(20);
    expect(booking.discountUnitMinor).toBe(19980);
    expect(booking.discountedUnitPriceMinor).toBe(79920);
    expect(booking.balanceUnitMinor).toBe(70020);

    // The actual Razorpay advance remains $99, not the product price.
    expect(booking.amount).toBe(9900);
  });

  it("persists the Electron pricing and coupon snapshot", () => {
    createBooking();

    const booking = getBookingByOrderId("order_TEST123");

    expect(booking.productUnitPriceMinor).toBe(99900);
    expect(booking.couponCode).toBe("CES27");
    expect(booking.discountPercent).toBe(20);
    expect(booking.discountUnitMinor).toBe(19980);
    expect(booking.discountedUnitPriceMinor).toBe(79920);
    expect(booking.balanceUnitMinor).toBe(70020);
    expect(booking.amount).toBe(9900);
  });

  it("records a captured payment and allows the same payment to be retried", () => {
    createBooking();

    const first = recordCapturedPayment({
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "USD",
    });

    const second = recordCapturedPayment({
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "USD",
    });

    expect(first.bookingReference).toBe(second.bookingReference);
    expect(second.paymentStatus).toBe("captured");
    expect(second.bookingStatus).toBe(
      "payment_received_pending_confirmation"
    );
    expect(second.advanceCreditStatus).toBe("unapplied");
  });

  it("rejects a different payment for an already paid booking", () => {
    createBooking();

    recordCapturedPayment({
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "USD",
    });

    expect(() => recordCapturedPayment({
      orderId: "order_TEST123",
      paymentId: "pay_DIFFERENT",
      amount: 9900,
      currency: "USD",
    })).toThrow("A different payment is already recorded.");
  });

  it("rejects an amount or currency mismatch", () => {
    createBooking();

    expect(() => recordCapturedPayment({
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 10000,
      currency: "USD",
    })).toThrow("Payment does not match the stored booking.");

    expect(() => recordCapturedPayment({
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "INR",
    })).toThrow("Payment does not match the stored booking.");

    expect(getBookingByOrderId("order_TEST123").paymentStatus).toBe("created");
  });



  it("allows invoice fulfillment claims only for captured Electron bookings", () => {
    const booking = createBooking();

    expect(claimInvoiceEmail(booking.bookingReference)).toBe(false);

    recordCapturedPayment({
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "USD",
    });

    const claimToken = claimInvoiceEmail(booking.bookingReference);
    expect(claimToken).toMatch(/^[a-f0-9]{64}$/);
    expect(claimInvoiceEmail(booking.bookingReference)).toBeNull();

    expect(markInvoiceEmailSent(booking.bookingReference, claimToken)).toBe(true);
    expect(markInvoiceEmailSent(booking.bookingReference, claimToken)).toBe(false);
    expect(claimInvoiceEmail(booking.bookingReference)).toBeNull();
  });

  it("allows an invoice fulfillment retry after a failed send releases its claim", () => {
    const booking = createBooking();

    recordCapturedPayment({
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "USD",
    });

    const claimToken = claimInvoiceEmail(booking.bookingReference);
    expect(claimToken).toMatch(/^[a-f0-9]{64}$/);
    expect(releaseInvoiceEmailClaim(booking.bookingReference, claimToken)).toBe(true);

    const retryToken = claimInvoiceEmail(booking.bookingReference);
    expect(retryToken).toMatch(/^[a-f0-9]{64}$/);
    expect(retryToken).not.toBe(claimToken);
    expect(claimInvoiceEmail(booking.bookingReference)).toBeNull();
  });

  it("prevents an expired claim owner from releasing or completing a newer claim", () => {
    const booking = createBooking();

    recordCapturedPayment({
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "USD",
    });

    const oldToken = claimInvoiceEmail(booking.bookingReference);
    expect(oldToken).toMatch(/^[a-f0-9]{64}$/);

    const db = require("../lib/payments/booking-store").openDatabase();
    try {
      db.prepare(`
        UPDATE prebookings
        SET invoice_email_claimed_at = datetime('now', '-11 minutes')
        WHERE booking_reference = ?
      `).run(booking.bookingReference);
    } finally {
      db.close();
    }

    const currentToken = claimInvoiceEmail(booking.bookingReference);
    expect(currentToken).toMatch(/^[a-f0-9]{64}$/);
    expect(currentToken).not.toBe(oldToken);

    expect(releaseInvoiceEmailClaim(booking.bookingReference, oldToken)).toBe(false);
    expect(markInvoiceEmailSent(booking.bookingReference, oldToken)).toBe(false);
    expect(claimInvoiceEmail(booking.bookingReference)).toBeNull();

    expect(markInvoiceEmailSent(booking.bookingReference, currentToken)).toBe(true);
    expect(claimInvoiceEmail(booking.bookingReference)).toBeNull();
  });

  it("records a captured webhook and ignores duplicate event IDs", () => {
    createBooking();

    const event = {
      eventId: "evt_CAPTURED_001",
      eventType: "payment.captured",
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "USD",
      productSlug: "electron",
      productName: "Electron",
      quantity: 1,
    };

    const first = processCapturedWebhook(event);
    const second = processCapturedWebhook(event);

    expect(first.duplicate).toBe(false);
    expect(first.paymentStatus).toBe("captured");
    expect(second).toEqual({ duplicate: true });
    expect(getBookingByOrderId("order_TEST123").paymentId).toBe("pay_TEST123");
  });

  it("records an order.paid webhook and ignores its duplicate event ID", () => {
    createBooking();

    const event = {
      eventId: "evt_ORDER_PAID_001",
      eventType: "order.paid",
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "USD",
      productSlug: "electron",
      productName: "Electron",
      quantity: 1,
    };

    const first = processCapturedWebhook(event);
    const second = processCapturedWebhook(event);

    expect(first.duplicate).toBe(false);
    expect(first.paymentStatus).toBe("captured");
    expect(second).toEqual({ duplicate: true });
    expect(getBookingByOrderId("order_TEST123").paymentId).toBe("pay_TEST123");
  });

  it("accepts payment.captured and order.paid for the same payment", () => {
    createBooking();

    const baseEvent = {
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "USD",
      productSlug: "electron",
      productName: "Electron",
      quantity: 1,
    };

    const captured = processCapturedWebhook({
      ...baseEvent,
      eventId: "evt_CAPTURED_SEQUENCE",
      eventType: "payment.captured",
    });

    const orderPaid = processCapturedWebhook({
      ...baseEvent,
      eventId: "evt_ORDER_PAID_SEQUENCE",
      eventType: "order.paid",
    });

    expect(captured.duplicate).toBe(false);
    expect(orderPaid.duplicate).toBe(false);

    const booking = getBookingByOrderId("order_TEST123");
    expect(booking.paymentStatus).toBe("captured");
    expect(booking.paymentId).toBe("pay_TEST123");
  });

  it("rolls back an invalid webhook event so it can be retried", () => {
    createBooking();

    const event = {
      eventId: "evt_INVALID_001",
      eventType: "payment.captured",
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 10000,
      currency: "USD",
      productSlug: "electron",
      productName: "Electron",
      quantity: 1,
    };

    expect(() => processCapturedWebhook(event)).toThrow(
      "Webhook payment does not match the stored booking."
    );

    expect(getBookingByOrderId("order_TEST123").paymentStatus).toBe("created");

    expect(processCapturedWebhook({
      ...event,
      amount: 9900,
    }).duplicate).toBe(false);
  });

  it("rejects unsupported event types and invalid event IDs", () => {
    const base = {
      orderId: "order_TEST123",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "USD",
      productSlug: "electron",
      productName: "Electron",
      quantity: 1,
    };

    expect(() => processCapturedWebhook({
      ...base,
      eventId: "evt_BAD",
      eventType: "payment.failed",
    })).toThrow("Invalid Razorpay webhook event details.");

    expect(() => processCapturedWebhook({
      ...base,
      eventId: "",
      eventType: "payment.captured",
    })).toThrow("Invalid Razorpay webhook event details.");
  });

  it("rejects payments for unknown orders", () => {
    expect(() => recordCapturedPayment({
      orderId: "order_UNKNOWN",
      paymentId: "pay_TEST123",
      amount: 9900,
      currency: "USD",
    })).toThrow("No booking exists for this Razorpay order.");
  });
});
