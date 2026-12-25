import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const nodemailer = require("nodemailer");

const mocks = {
  sendMail: vi.fn(),
};

const {
  createPendingBooking,
  getBookingByReference,
  recordCapturedPayment,
  openDatabase,
} = require("../lib/payments/booking-store");

const { sendAdvanceInvoiceEmail } = require("../lib/payments/gmail-invoice");

let tempDirectory;
let originalEnv;

function createCapturedBooking() {
  const booking = createPendingBooking({
    orderId: "order_EMAIL_TEST",
    productSlug: "electron",
    productName: "Electron",
    quantity: 1,
    amount: 9900,
    currency: "USD",
    customerName: "Test Customer",
    customerEmail: "test@example.com",
    customerPhone: "+919999999999",
    company: "Test Company",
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

  recordCapturedPayment({
    orderId: "order_EMAIL_TEST",
    paymentId: "pay_EMAIL_TEST",
    amount: 9900,
    currency: "USD",
  });

  return booking;
}

describe("Gmail advance invoice email", () => {
  beforeEach(() => {
    originalEnv = { ...process.env };
    tempDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), "atomo-gmail-test-")
    );

    process.env.PREBOOKING_DB_PATH = path.join(
      tempDirectory,
      "test.sqlite"
    );
    process.env.NODE_ENV = "development";
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_PORT = "465";
    process.env.SMTP_SECURE = "true";
    process.env.SMTP_USER = "test@gmail.com";
    process.env.SMTP_PASS = "test-only-password";
    process.env.SMTP_FROM = "Atomo Test <test@gmail.com>";

    mocks.sendMail.mockReset();
    mocks.sendMail.mockResolvedValue({ messageId: "test-message-id" });
    vi.spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: mocks.sendMail,
    });
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) delete process.env[key];
    }
    Object.assign(process.env, originalEnv);

    vi.restoreAllMocks();
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  });

  it("sends the invoice PDF to the booking customer", async () => {
    const booking = createCapturedBooking();

    const result = await sendAdvanceInvoiceEmail(booking.bookingReference);

    expect(result).toEqual({ sent: true });
    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
      })
    );

    const message = mocks.sendMail.mock.calls[0][0];

    expect(message.to).toBe("test@example.com");
    expect(message.from).toBe("Atomo Test <test@gmail.com>");
    expect(message.subject).toContain("INV-000010");
    expect(message.attachments).toHaveLength(1);
    expect(message.attachments[0].contentType).toBe("application/pdf");
    expect(message.attachments[0].content.subarray(0, 5).toString())
      .toBe("%PDF-");

    const saved = getBookingByReference(booking.bookingReference);
    expect(saved.invoiceEmailSentAt).toBeTruthy();
    expect(saved.invoiceEmailClaimedAt).toBeNull();
  });

  it("does not send the same invoice twice", async () => {
    const booking = createCapturedBooking();

    await sendAdvanceInvoiceEmail(booking.bookingReference);
    const duplicate = await sendAdvanceInvoiceEmail(booking.bookingReference);

    expect(duplicate).toEqual({ sent: true, duplicate: true });
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);
  });

  it("releases the email claim after SMTP failure so retry can succeed", async () => {
    const booking = createCapturedBooking();

    mocks.sendMail
      .mockRejectedValueOnce(new Error("SMTP temporarily unavailable"))
      .mockResolvedValueOnce({ messageId: "retry-message-id" });

    await expect(
      sendAdvanceInvoiceEmail(booking.bookingReference)
    ).rejects.toThrow("SMTP temporarily unavailable");

    const afterFailure = getBookingByReference(booking.bookingReference);
    expect(afterFailure.invoiceEmailSentAt).toBeNull();
    expect(afterFailure.invoiceEmailClaimedAt).toBeNull();

    const retry = await sendAdvanceInvoiceEmail(booking.bookingReference);

    expect(retry).toEqual({ sent: true });
    expect(mocks.sendMail).toHaveBeenCalledTimes(2);
    expect(
      getBookingByReference(booking.bookingReference).invoiceEmailSentAt
    ).toBeTruthy();
  });

  it("allows only one concurrent invoice email attempt", async () => {
    const booking = createCapturedBooking();
    let finishFirstSend;
    mocks.sendMail.mockImplementationOnce(() => new Promise((resolve) => {
      finishFirstSend = resolve;
    }));

    const firstAttempt = sendAdvanceInvoiceEmail(booking.bookingReference);
    await vi.waitFor(() => {
      expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    });

    const concurrentAttempt = await sendAdvanceInvoiceEmail(booking.bookingReference);
    expect(concurrentAttempt).toEqual({ sent: false, reason: "already_claimed" });
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);

    finishFirstSend({ messageId: "first-message-id" });
    await expect(firstAttempt).resolves.toEqual({ sent: true });
    expect(getBookingByReference(booking.bookingReference).invoiceEmailSentAt)
      .toBeTruthy();
  });

  it("does not reclaim a claim while an earlier SMTP send is still in progress", async () => {
    const booking = createCapturedBooking();
    let finishFirstSend;
    mocks.sendMail.mockImplementationOnce(() => new Promise((resolve) => {
      finishFirstSend = resolve;
    }));

    const firstAttempt = sendAdvanceInvoiceEmail(booking.bookingReference);
    await vi.waitFor(() => {
      expect(mocks.sendMail).toHaveBeenCalledTimes(1);
    });

    const db = openDatabase();
    try {
      db.prepare(`
        UPDATE prebookings
        SET invoice_email_claimed_at = datetime('now', '-11 minutes')
        WHERE booking_reference = ?
      `).run(booking.bookingReference);
    } finally {
      db.close();
    }

    const concurrentAttempt = await sendAdvanceInvoiceEmail(booking.bookingReference);
    expect(concurrentAttempt).toEqual({ sent: false, reason: "already_claimed" });
    expect(mocks.sendMail).toHaveBeenCalledTimes(1);

    finishFirstSend({ messageId: "first-message-id" });
    await expect(firstAttempt).resolves.toEqual({ sent: true });
    expect(getBookingByReference(booking.bookingReference).invoiceEmailSentAt)
      .toBeTruthy();
  });

  it("does not send invoices for non-Electron bookings", async () => {
    const booking = createPendingBooking({
      orderId: "order_PROTON_TEST",
      productSlug: "proton",
      productName: "Proton",
      quantity: 1,
      amount: 9900,
      currency: "USD",
      customerName: "Test Customer",
      customerEmail: "test@example.com",
      customerPhone: "+919999999999",
      company: "",
      gstin: "",
      pricing: {},
    });

    await expect(
      sendAdvanceInvoiceEmail(booking.bookingReference)
    ).rejects.toThrow("Captured Electron booking not found");

    expect(mocks.sendMail).not.toHaveBeenCalled();
  });
});
