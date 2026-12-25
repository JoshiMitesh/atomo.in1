const { PassThrough } = require("stream");
const nodemailer = require("nodemailer");
const {
  getBookingByReference,
  getOrCreateInvoiceReference,
  claimInvoiceEmail,
  isInvoiceEmailClaimCurrent,
  markInvoiceEmailSent,
  releaseInvoiceEmailClaim,
} = require("./booking-store");
const { createAdvanceReceiptPdf } = require("./advance-receipt");

async function createInvoicePdfBuffer(booking, invoiceReference) {
  const stream = new PassThrough();
  const chunks = [];

  const finished = new Promise((resolve, reject) => {
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("end", resolve);
    stream.on("error", reject);
  });

  createAdvanceReceiptPdf({ ...booking, invoiceReference }, stream);
  await finished;
  return Buffer.concat(chunks);
}

async function sendAdvanceInvoiceEmail(bookingReference) {
  if (process.env.NODE_ENV === "test") {
    return { sent: false, reason: "test_environment" };
  }

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;
  const secure = String(process.env.SMTP_SECURE || "true").toLowerCase() === "true";

  if (!host || !user || !pass || !from || !Number.isInteger(port)) {
    console.warn("[invoice-email] Gmail SMTP is not configured; invoice email was not sent.");
    return { sent: false, reason: "not_configured" };
  }

  const initialBooking = getBookingByReference(bookingReference);

  if (!initialBooking || initialBooking.productSlug !== "electron") {
    throw new Error("Captured Electron booking not found for invoice email.");
  }

  if (initialBooking.invoiceEmailSentAt) {
    return { sent: true, duplicate: true };
  }

  const claimToken = claimInvoiceEmail(bookingReference);
  if (!claimToken) {
    return { sent: false, reason: "already_claimed" };
  }

  try {
    const invoiceReference = getOrCreateInvoiceReference(bookingReference);
    const booking = getBookingByReference(bookingReference);
    const pdf = await createInvoicePdfBuffer(booking, invoiceReference);

    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
    });

    if (!isInvoiceEmailClaimCurrent(bookingReference, claimToken)) {
      return { sent: false, reason: "claim_lost" };
    }

    await transporter.sendMail({
      from,
      to: booking.customerEmail,
      replyTo: "hello@atomo.in",
      subject: "Your Atomo Electron advance payment invoice " + invoiceReference,
      html: [
        "<p>Dear " + escapeHtml(booking.customerName || "Customer") + ",</p>",
        "<p>Thank you for your Electron pre-booking. Your advance payment has been confirmed.</p>",
        "<p><strong>Booking reference:</strong> " + escapeHtml(booking.bookingReference) + "<br>",
        "<strong>Invoice number:</strong> " + escapeHtml(invoiceReference) + "<br>",
        "<strong>Advance received:</strong> $" + (booking.amount / 100).toFixed(2) + " USD</p>",
        "<p>Please find your advance payment invoice attached. The remaining balance is shown in the invoice.</p>",
        "<p>Regards,<br>Atomo Innovation<br><a href=\"https://atomo.in\">atomo.in</a></p>",
      ].join(""),
      attachments: [{
        filename: "Atomo-Advance-Invoice-" + booking.bookingReference + ".pdf",
        content: pdf,
        contentType: "application/pdf",
      }],
    });

    if (!markInvoiceEmailSent(bookingReference, claimToken)) {
      throw new Error("Invoice email claim was lost before completion.");
    }
    return { sent: true };
  } catch (error) {
    releaseInvoiceEmailClaim(bookingReference, claimToken);
    throw error;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

module.exports = { sendAdvanceInvoiceEmail };
