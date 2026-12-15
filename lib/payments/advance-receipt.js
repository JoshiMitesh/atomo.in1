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

function createLegacyAdvanceReceiptPdf(booking, response) {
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



function formatUsd(minor) {
  return "$" + (Number(minor || 0) / 100).toFixed(2);
}

function createAdvanceInvoicePdf(booking, invoiceReference, response) {
  const PDFDocument = require("pdfkit");
  const path = require("path");
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 36, bottom: 42, left: 42, right: 42 },
    info: {
      Title: "Atomo Advance Payment Invoice " + invoiceReference,
      Author: "Atomo Innovation PVT LTD",
      Subject: "Electron pre-booking advance payment invoice",
    },
  });
  doc.pipe(response);

  const orange = "#E9681B";
  const dark = "#20242C";
  const muted = "#626B78";
  const line = "#D9DDE3";
  const left = 42;
  const right = 553;
  const width = right - left;
  const money = (minor) => formatUsd(minor) + " USD";
  const qty = booking.quantity || 1;
  const subtotal = (booking.productUnitPriceMinor || 0) * qty;
  const discount = (booking.discountUnitMinor || 0) * qty;
  const total = (booking.discountedUnitPriceMinor || booking.productUnitPriceMinor || 0) * qty;
  const advance = booking.amount || 0;
  const balance = Math.max(0, total - advance);
  const invoiceDate = booking.paidAt
    ? new Date(booking.paidAt.replace(" ", "T") + (booking.paidAt.endsWith("Z") ? "" : "Z"))
        .toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" })
    : new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" });

  const logo = path.join(process.cwd(), "public", "assets", "brand", "atomo-logo.png");
  try {
    doc.image(logo, left, 34, { fit: [58, 58] });
  } catch {
    doc.fillColor(orange).font("Helvetica-Bold").fontSize(18).text("ATOMO", left, 48);
  }

  doc.fillColor(dark).font("Helvetica-Bold").fontSize(10)
    .text("Atomo Innovation PVT LTD", 112, 35, { width: 245 });
  doc.font("Helvetica").fontSize(8.5).fillColor(muted)
    .text("W 406 4th Floor, Siddhraj Z Square", 112, 49)
    .text("Kudasan, Gandhinagar Gujarat 382421, India", 112, 61)
    .text("GSTIN 24ABCCA5156H1ZV", 112, 73)
    .text("hello@atomo.in  |  https://atomo.in", 112, 85);

  doc.fillColor(orange).font("Helvetica-Bold").fontSize(17)
    .text("ADVANCE PAYMENT INVOICE", 355, 40, { width: 198, align: "right" });
  doc.fillColor(dark).font("Helvetica").fontSize(8.5)
    .text("Invoice # : " + invoiceReference, 355, 66, { width: 198, align: "right" })
    .text("Invoice Date : " + invoiceDate, 355, 79, { width: 198, align: "right" })
    .text("Terms : Due on Receipt", 355, 92, { width: 198, align: "right" });

  doc.moveTo(left, 118).lineTo(right, 118).strokeColor(line).stroke();

  const customerTop = 132;
  doc.fillColor(dark).font("Helvetica-Bold").fontSize(9).text("Bill To", left, customerTop);
  doc.fillColor(dark).font("Helvetica-Bold").fontSize(9).text("Ship To", 310, customerTop);
  doc.font("Helvetica").fontSize(8.5).fillColor(muted)
    .text(booking.customerName || "Customer", left, customerTop + 17, { width: 230 })
    .text(booking.company || "", left, customerTop + 30, { width: 230 })
    .text(booking.customerEmail || "", left, customerTop + 43, { width: 230 })
    .text(booking.customerPhone || "", left, customerTop + 56, { width: 230 })
    .text(booking.customerName || "Customer", 310, customerTop + 17, { width: 243 })
    .text("Shipping address to be confirmed before dispatch", 310, customerTop + 30, { width: 243 });

  const tableTop = 220;
  doc.rect(left, tableTop, width, 25).fill("#F2F3F5");
  doc.fillColor(dark).font("Helvetica-Bold").fontSize(8)
    .text("#", left + 7, tableTop + 8, { width: 15 })
    .text("Item & Description", left + 28, tableTop + 8, { width: 190 })
    .text("HSN/SAC", 270, tableTop + 8, { width: 48 })
    .text("Qty", 330, tableTop + 8, { width: 30, align: "right" })
    .text("Rate (USD)", 375, tableTop + 8, { width: 62, align: "right" })
    .text("Amount (USD)", 455, tableTop + 8, { width: 91, align: "right" });

  const rowY = tableTop + 37;
  doc.fillColor(dark).font("Helvetica").fontSize(8.5)
    .text("1", left + 7, rowY, { width: 15 })
    .text("Atomic Processing Unit (" + (booking.productName || "Electron") + ")", left + 28, rowY, { width: 190 })
    .text("847330", 270, rowY, { width: 48 })
    .text(String(qty) + " pcs", 330, rowY, { width: 30, align: "right" })
    .text(formatUsd(booking.productUnitPriceMinor || 0), 375, rowY, { width: 62, align: "right" })
    .text(formatUsd(subtotal), 455, rowY, { width: 91, align: "right" });
  doc.moveTo(left, rowY + 25).lineTo(right, rowY + 25).strokeColor(line).stroke();

  let y = rowY + 43;
  const totalsX = 342;
  const totalRow = (label, value, emphasized = false) => {
    doc.font(emphasized ? "Helvetica-Bold" : "Helvetica").fontSize(8.5)
      .fillColor(emphasized ? dark : muted).text(label, totalsX, y, { width: 112 });
    doc.font(emphasized ? "Helvetica-Bold" : "Helvetica").fontSize(8.5)
      .fillColor(emphasized ? dark : muted).text(value, 455, y, { width: 91, align: "right" });
    y += 16;
  };
  totalRow("Sub Total", money(subtotal));
  if (discount > 0) totalRow("Discount" + (booking.couponCode ? " (" + booking.couponCode + ")" : ""), "(-) " + money(discount));
  totalRow("Product Total", money(total), true);
  totalRow("Advance Payment Made", "(-) " + money(advance), true);
  doc.moveTo(totalsX, y - 4).lineTo(right, y - 4).strokeColor(line).stroke();
  totalRow("Balance Due", money(balance), true);

  y += 9;
  doc.fillColor(dark).font("Helvetica-Bold").fontSize(8.5).text("Payment Details", left, y);
  y += 14;
  doc.fillColor(muted).font("Helvetica").fontSize(8)
    .text("Payment Status: Captured", left, y)
    .text("Payment Date: " + invoiceDate, left + 175, y)
    .text("Payment ID: " + (booking.paymentId || "—"), left + 340, y, { width: 170 });
  y += 22;
  doc.fillColor(dark).font("Helvetica-Bold").fontSize(8.5).text("Notes", left, y);
  y += 13;
  doc.fillColor(muted).font("Helvetica").fontSize(8)
    .text("Thanks for your business. This document confirms receipt of the pre-booking advance only. The advance will be credited toward the final product invoice.", left, y, { width, lineGap: 2 });
  y += 32;
  doc.fillColor(dark).font("Helvetica-Bold").fontSize(8.5).text("Terms & Conditions", left, y);
  y += 13;
  doc.fillColor(muted).font("Helvetica").fontSize(8)
    .text("1. Advance payment is credited toward the final product invoice.\n2. Remaining balance is payable before dispatch.\n3. Software and OS with no warranty.\n4. Device with 1 year warranty.", left, y, { width, lineGap: 2 });
  y += 50;
  doc.fillColor(dark).font("Helvetica-Bold").fontSize(8.5).text("Bank Account Details", left, y);
  y += 13;
  doc.fillColor(muted).font("Helvetica").fontSize(8)
    .text("A/c Name: ATOMO INNOVATION PRIVATE LIMITED\nA/c Number: 750905010000119\nBranch Name: Kudasan  |  Account Type: CCA\nIFSC Code: UBIN0575097  |  Swift Code: UBININBBELB  |  MICR: 380026057", left, y, { width: 320, lineGap: 2 });

  doc.moveTo(left, 755).lineTo(right, 755).strokeColor(line).stroke();
  doc.fillColor(muted).font("Helvetica").fontSize(7.5)
    .text("Advance payment invoice — not a final tax invoice. Applicable taxes, if any, will be reflected in the final invoice.", left, 765, { width, align: "center" });

  doc.end();
  return doc;
}

function createAdvanceReceiptPdf(booking, response) {
  if (booking.productSlug === "electron" && booking.productUnitPriceMinor != null) {
    const invoiceReference = booking.invoiceReference || booking.invoiceNumber;
    if (!invoiceReference) throw new Error("Invoice reference is required for Electron advance invoices.");
    return createAdvanceInvoicePdf(booking, invoiceReference, response);
  }
  return createLegacyAdvanceReceiptPdf(booking, response);
}

module.exports = { createAdvanceReceiptPdf, createAdvanceInvoicePdf, getPricingReceiptRows };
