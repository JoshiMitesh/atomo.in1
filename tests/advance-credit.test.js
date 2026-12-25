import { beforeEach, afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { createPendingBooking, recordCapturedPayment, getBookingByReference } =
  require("../lib/payments/booking-store");
const { allocateAdvanceCredit, getAdvanceCreditAllocation } =
  require("../lib/payments/advance-credit");

let tempDirectory;

function createCapturedBooking(overrides = {}) {
  const created = createPendingBooking({
    orderId: "order_CREDIT001",
    productSlug: "electron",
    productName: "Electron",
    quantity: 1,
    amount: 9900,
    currency: "USD",
    customerName: "Test Customer",
    customerEmail: "test@example.com",
    customerPhone: "+919999999999",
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
    orderId: overrides.orderId || "order_CREDIT001",
    paymentId: "pay_CREDIT001",
    amount: overrides.amount ?? 9900,
    currency: overrides.currency || "USD",
  });
  return created;
}

describe("advance credit allocation", () => {
  beforeEach(() => {
    tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "atomo-credit-test-"));
    process.env.PREBOOKING_DB_PATH = path.join(tempDirectory, "test.sqlite");
  });

  afterEach(() => {
    delete process.env.PREBOOKING_DB_PATH;
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  });

  it("allocates a captured advance once and records the final invoice and remaining balance", () => {
    const booking = createCapturedBooking();
    const result = allocateAdvanceCredit({
      bookingReference: booking.bookingReference,
      finalInvoiceReference: "FINAL-2026-001",
    });

    expect(result).toMatchObject({
      bookingReference: booking.bookingReference,
      finalInvoiceReference: "FINAL-2026-001",
      amount: 9900,
      currency: "USD",
      duplicate: false,
      remainingBalance: 70020,
    });
    expect(getBookingByReference(booking.bookingReference)).toMatchObject({
      advanceCreditStatus: "applied",
      amountCredited: 9900,
    });
    expect(getAdvanceCreditAllocation(booking.bookingReference).finalInvoiceReference)
      .toBe("FINAL-2026-001");
  });

  it("returns the existing allocation for an identical retry without double-crediting", () => {
    const booking = createCapturedBooking();
    const input = {
      bookingReference: booking.bookingReference,
      finalInvoiceReference: "FINAL-2026-002",
    };
    expect(allocateAdvanceCredit(input).duplicate).toBe(false);
    expect(allocateAdvanceCredit(input).duplicate).toBe(true);
    expect(getBookingByReference(booking.bookingReference).amountCredited).toBe(9900);
  });

  it("rejects allocation to a different invoice after the advance is applied", () => {
    const booking = createCapturedBooking();
    allocateAdvanceCredit({
      bookingReference: booking.bookingReference,
      finalInvoiceReference: "FINAL-2026-003",
    });
    expect(() => allocateAdvanceCredit({
      bookingReference: booking.bookingReference,
      finalInvoiceReference: "FINAL-2026-004",
    })).toThrow("already been allocated");
  });

  it("rejects uncaptured bookings", () => {
    const booking = createPendingBooking({
      orderId: "order_UNPAID001",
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
    expect(() => allocateAdvanceCredit({
      bookingReference: booking.bookingReference,
      finalInvoiceReference: "FINAL-2026-005",
    })).toThrow("Only captured advance payments");
  });

  it("rejects invalid invoice references and unknown bookings", () => {
    const booking = createCapturedBooking();
    expect(() => allocateAdvanceCredit({
      bookingReference: booking.bookingReference,
      finalInvoiceReference: "bad invoice ref",
    })).toThrow("valid final invoice reference");
    expect(() => allocateAdvanceCredit({
      bookingReference: "ATM-FFFFFFFFFFFF",
      finalInvoiceReference: "FINAL-2026-006",
    })).toThrow("Booking not found");
  });
});
