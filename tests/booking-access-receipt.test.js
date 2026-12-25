import { describe, expect, it } from "vitest";
import { PassThrough } from "node:stream";

const {
  createBookingAccessToken,
  isValidBookingAccessToken,
} = require("../lib/payments/booking-access");

const {
  createAdvanceReceiptPdf,
  getPricingReceiptRows,
} = require("../lib/payments/advance-receipt");

describe("booking access token", () => {
  const reference = "ATM-9AF41EC20862";
  const secret = "test-only-secret";

  it("creates and validates a booking token", () => {
    const token = createBookingAccessToken(reference, secret);

    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(isValidBookingAccessToken(reference, token, secret)).toBe(true);
  });

  it("rejects a changed reference, token, or secret", () => {
    const token = createBookingAccessToken(reference, secret);

    expect(isValidBookingAccessToken("ATM-000000000000", token, secret)).toBe(false);
    expect(isValidBookingAccessToken("ATM-000000000001", token, secret)).toBe(false);
    expect(isValidBookingAccessToken(reference, token, "wrong-secret")).toBe(false);
    expect(isValidBookingAccessToken(reference, "invalid", secret)).toBe(false);
  });
});

describe("advance payment receipt PDF", () => {
  it("generates an Electron advance invoice with the stored invoice number", async () => {
    const booking = {
      productSlug: "electron",
      invoiceReference: "INV-000010",
      bookingReference: "ATM-9AF41EC20862",
      orderId: "order_test123",
      paymentId: "pay_test123",
      productName: "Electron",
      quantity: 1,
      amount: 9900,
      currency: "USD",
      customerName: "Test Customer",
      customerEmail: "customer@example.com",
      customerPhone: "+910000000000",
      company: "Test Company",
      productUnitPriceMinor: 99900,
      couponCode: "CES27",
      discountPercent: 20,
      discountUnitMinor: 19980,
      discountedUnitPriceMinor: 79920,
      balanceUnitMinor: 70020,
      paymentStatus: "captured",
      paidAt: "2026-12-14 12:29:15",
    };

    const response = new PassThrough();
    const chunks = [];
    response.on("data", (chunk) => chunks.push(chunk));
    const completed = new Promise((resolve, reject) => {
      response.on("end", resolve);
      response.on("error", reject);
    });

    createAdvanceReceiptPdf(booking, response);
    await completed;

    const pdf = Buffer.concat(chunks);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1000);
  });

  it("generates a PDF document for a captured booking", async () => {
    const booking = {
      bookingReference: "ATM-9AF41EC20862",
      orderId: "order_test123",
      paymentId: "pay_test123",
      productName: "Proton",
      quantity: 1,
      amount: 9900,
      currency: "USD",
      customerName: "Test Customer",
      customerEmail: "customer@example.com",
      customerPhone: "+910000000000",
      company: "Test Company",
      paymentStatus: "captured",
      advanceCreditStatus: "unapplied",
      paidAt: "2026-12-14 12:29:15",
    };

    const response = new PassThrough();
    const chunks = [];

    response.on("data", (chunk) => chunks.push(chunk));

    const completed = new Promise((resolve, reject) => {
      response.on("end", resolve);
      response.on("error", reject);
    });

    createAdvanceReceiptPdf(booking, response);
    await completed;

    const pdf = Buffer.concat(chunks);

    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1000);
  });
});


describe("advance receipt pricing breakdown", () => {
  it("includes Electron subtotal, coupon discount, and remaining balance", () => {
    const rows = getPricingReceiptRows({
      quantity: 1,
      productUnitPriceMinor: 99900,
      couponCode: "CES27",
      discountPercent: 20,
      discountUnitMinor: 19980,
      discountedUnitPriceMinor: 79920,
      balanceUnitMinor: 70020,
    });

    expect(rows).toEqual([
      ["Product unit price", "$999.00 USD"],
      ["Product subtotal", "$999.00 USD"],
      ["Coupon code", "CES27"],
      ["Discount", "20% ($199.80 USD)"],
      ["Discounted product total", "$799.20 USD"],
      ["Remaining balance after advance", "$700.20 USD"],
    ]);
  });

  it("calculates totals correctly for multiple devices", () => {
    const rows = getPricingReceiptRows({
      quantity: 3,
      productUnitPriceMinor: 99900,
      couponCode: "CES27",
      discountPercent: 20,
      discountUnitMinor: 19980,
      discountedUnitPriceMinor: 79920,
      balanceUnitMinor: 70020,
    });

    expect(rows.find(([label]) => label === "Product subtotal")[1])
      .toBe("$2997.00 USD");
    expect(rows.find(([label]) => label === "Discounted product total")[1])
      .toBe("$2397.60 USD");
    expect(rows.find(([label]) => label === "Remaining balance after advance")[1])
      .toBe("$2100.60 USD");
  });

  it("does not add pricing rows to legacy Proton receipts", () => {
    const rows = getPricingReceiptRows({
      productName: "Proton",
      quantity: 1,
      amount: 9900,
      productUnitPriceMinor: null,
    });

    expect(rows).toEqual([]);
  });
});
