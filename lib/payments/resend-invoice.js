const { PassThrough } = require("stream");
const {
  getBookingByReference,
  getOrCreateInvoiceReference,
  claimInvoiceEmail,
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
  // Payment/webhook tests must never make real third-party email requests.
  if (process.env.NODE_ENV === "test") {
    return { sent: false, reason: "test_environment" };
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) {
    console.warn("[invoice-email] Resend is not configured; invoice email was not sent.");
    return { sent: false, reason: "not_configured" };
  }

  const initialBooking = getBookingByReference(bookingReference);
  if (!initialBooking || initialBooking.productSlug !== "electron") {
    throw new Error("Captured Electron booking not found for invoice email.");
  }
  if (initialBooking.invoiceEmailSentAt) return { sent: true, duplicate: true };
  if (!claimInvoiceEmail(bookingReference)) return { sent: false, reason: "already_claimed" };

  try {
    const invoiceReference = getOrCreateInvoiceReference(bookingReference);
    const booking = getBookingByReference(bookingReference);
    const pdf = await createInvoicePdfBuffer(booking, invoiceReference);
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [booking.customerEmail],
        reply_to: "hello@atomo.in",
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
          content: pdf.toString("base64"),
        }],
      }),
    });

    if (!response.ok) {
      const details = await response.text();
      throw new Error("Resend API returned " + response.status + ": " + details.slice(0, 500));
    }

    markInvoiceEmailSent(bookingReference);
    return { sent: true };
  } catch (error) {
    releaseInvoiceEmailClaim(bookingReference);
    throw error;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

module.exports = { sendAdvanceInvoiceEmail };
