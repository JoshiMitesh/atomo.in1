const PDFDocument = require("pdfkit");

function getPricingReceiptRows(booking) {
  if (booking.productUnitPriceMinor == null) return [];

  const quantity = booking.quantity;

  return [
    [
      "Product unit price",
      "$" + (booking.productUnitPriceMinor / 100).toFixed(2) + " USD",
    ],
    [
      "Product subtotal",
      "$" + (booking.productUnitPriceMinor * quantity / 100).toFixed(2) + " USD",
    ],
    ["Coupon code", booking.couponCode || "No coupon"],
    [
      "Discount",
      booking.discountPercent + "% ($" +
        (booking.discountUnitMinor * quantity / 100).toFixed(2) +
        " USD)",
    ],
    [
      "Discounted product total",
      "$" +
        (booking.discountedUnitPriceMinor * quantity / 100).toFixed(2) +
        " USD",
    ],
    [
      "Remaining balance after advance",
      "$" +
        (booking.balanceUnitMinor * quantity / 100).toFixed(2) +
        " USD",
    ],
  ];
}

function createAdvanceReceiptPdf(booking, response) {
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 55, bottom: 55, left: 55, right: 55 },
    info: {
      Title: "Atomo Advance Payment Receipt",
      Author: "Atomo",
      Subject: "Pre-booking advance payment receipt",
    },
  });

  doc.pipe(response);

  const orange = "#E9681B";
  const dark = "#20242C";
  const muted = "#626B78";
  const amount = (booking.amount / 100).toFixed(2);
  const paidDate = booking.paidAt
    ? new Date(booking.paidAt).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      }) + " IST"
    : "Not available";

  doc.fillColor(orange).fontSize(23).font("Helvetica-Bold")
    .text("ATOMO", 55, 55);

  doc.fillColor(dark).fontSize(19)
    .text("ADVANCE PAYMENT RECEIPT", 55, 105);

  doc.fillColor(muted).fontSize(9)
    .text("Receipt confirming an advance payment for product pre-booking", 55, 132);

  doc.moveTo(55, 158).lineTo(540, 158)
    .strokeColor("#E5E7EB").stroke();

  doc.fillColor(muted).fontSize(10).text("BOOKING REFERENCE", 55, 180);
  doc.fillColor(dark).fontSize(12).font("Helvetica-Bold")
    .text(booking.bookingReference, 55, 197);

  doc.fillColor(muted).fontSize(10).font("Helvetica")
    .text("PAYMENT DATE", 320, 180);
  doc.fillColor(dark).fontSize(11).text(paidDate, 320, 197);

  doc.moveTo(55, 232).lineTo(540, 232)
    .strokeColor("#E5E7EB").stroke();

  let y = 255;
  const rowGap = booking.productUnitPriceMinor != null ? 20 : 27;
  const row = (label, value) => {
    doc.fillColor(muted).fontSize(10).font("Helvetica")
      .text(label, 55, y, { width: 155 });
    doc.fillColor(dark).fontSize(10)
      .text(String(value || "—"), 215, y, { width: 325 });
    y += rowGap;
  };

  row("Customer name", booking.customerName);
  row("Email", booking.customerEmail);
  row("Phone", booking.customerPhone);
  row("Company", booking.company);
  row("Product", booking.productName);
  row("Quantity", booking.quantity);
  row("Razorpay order ID", booking.orderId);
  row("Razorpay payment ID", booking.paymentId);
  row("Payment status", "Captured");

  // Older bookings without a pricing snapshot keep their original receipt.
  for (const [label, value] of getPricingReceiptRows(booking)) {
    row(label, value);
  }

  doc.moveTo(55, y + 3).lineTo(540, y + 3)
    .strokeColor("#E5E7EB").stroke();

  y += 23;
  doc.fillColor(muted).fontSize(10).text("ADVANCE PAYMENT RECEIVED", 55, y);
  doc.fillColor(orange).fontSize(22).font("Helvetica-Bold")
    .text("$" + amount + " USD", 55, y + 20);

  y += 65;
  doc.fillColor(dark).fontSize(11).font("Helvetica-Bold")
    .text("Advance credit status: Unapplied", 55, y);

  doc.fillColor(muted).fontSize(9).font("Helvetica")
    .text(
      "This receipt confirms receipt of an advance payment only. The advance is pending allocation toward the final product invoice. It has not yet been applied to an invoice. The remaining balance, if any, will be payable against the final invoice.",
      55,
      y + 22,
      { width: 480, lineGap: 4 }
    );

  doc.moveTo(55, 730).lineTo(540, 730)
    .strokeColor("#E5E7EB").stroke();

  doc.fillColor(muted).fontSize(8)
    .text(
      "This is an advance payment receipt, not a final invoice or tax invoice.",
      55,
      744,
      { width: 480, align: "center" }
    );

  doc.end();
  return doc;
}

module.exports = { createAdvanceReceiptPdf, getPricingReceiptRows };
