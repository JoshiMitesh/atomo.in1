const { PassThrough } = require("stream");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const PDFDocument = require("pdfkit");
const { openDatabase } = require("./booking-store");
const { ensureAllocationTable } = require("./advance-credit");

function ensureFinalInvoiceTables(db) {
  ensureAllocationTable(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS final_invoice_counters (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      next_number INTEGER NOT NULL CHECK(next_number >= 1)
    );
    INSERT OR IGNORE INTO final_invoice_counters (id, next_number) VALUES (1, 1);

    CREATE TABLE IF NOT EXISTS final_invoice_issues (
      booking_reference TEXT PRIMARY KEY
        REFERENCES prebookings(booking_reference) ON DELETE RESTRICT,
      final_invoice_reference TEXT NOT NULL UNIQUE,
      product_total_minor INTEGER NOT NULL CHECK(product_total_minor >= 0),
      advance_credit_minor INTEGER NOT NULL CHECK(advance_credit_minor > 0),
      balance_due_minor INTEGER NOT NULL CHECK(balance_due_minor >= 0),
      currency TEXT NOT NULL CHECK(currency = 'USD'),
      issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      email_sent_at TEXT,
      email_claimed_at TEXT,
      email_claim_token TEXT
    );
  `);
  const columns = new Set(db.prepare("PRAGMA table_info(final_invoice_issues)").all().map(column => column.name));
  if (!columns.has("email_claim_token")) {
    db.exec("ALTER TABLE final_invoice_issues ADD COLUMN email_claim_token TEXT");
  }
}

function issueFinalInvoice({ bookingReference }) {
  const reference = String(bookingReference || "").trim().toUpperCase();
  if (!/^ATM-[A-F0-9]{12}$/.test(reference)) {
    throw new Error("A valid booking reference is required.");
  }

  const db = openDatabase();
  try {
    ensureFinalInvoiceTables(db);
    return db.transaction(() => {
      const booking = db.prepare(`
        SELECT booking_reference AS bookingReference,
               product_slug AS productSlug,
               product_name AS productName,
               quantity,
               amount_minor AS advanceAmount,
               currency,
               payment_status AS paymentStatus,
               advance_credit_status AS advanceCreditStatus,
               amount_credited_minor AS amountCredited,
               product_unit_price_minor AS productUnitPriceMinor,
               coupon_code AS couponCode,
               discount_percent AS discountPercent,
               discount_unit_minor AS discountUnitMinor,
               discounted_unit_price_minor AS discountedUnitPriceMinor,
               customer_name AS customerName,
               customer_email AS customerEmail,
               customer_phone AS customerPhone,
               company, gstin,
               billing_address AS billingAddress,
               shipping_address AS shippingAddress,
               razorpay_payment_id AS paymentId,
               paid_at AS paidAt
        FROM prebookings WHERE booking_reference = ?
      `).get(reference);

      if (!booking) throw new Error("Booking not found.");
      if (booking.productSlug !== "electron") {
        throw new Error("Final invoices are currently supported only for Electron.");
      }
      if (booking.paymentStatus !== "captured") {
        throw new Error("Only captured Electron bookings can receive a final invoice.");
      }
      if (booking.currency !== "USD" || !Number.isSafeInteger(booking.advanceAmount) ||
          booking.advanceAmount <= 0 || !Number.isInteger(booking.quantity) ||
          booking.quantity < 1 || booking.quantity > 99) {
        throw new Error("The booking payment or quantity data is invalid.");
      }

      const unitPrice = booking.productUnitPriceMinor;
      const discountedUnitPrice = booking.discountedUnitPriceMinor ?? unitPrice;
      if (!Number.isSafeInteger(unitPrice) || unitPrice <= 0 ||
          !Number.isSafeInteger(discountedUnitPrice) || discountedUnitPrice <= 0) {
        throw new Error("A valid stored product pricing snapshot is required.");
      }
      const productTotal = discountedUnitPrice * booking.quantity;
      if (!Number.isSafeInteger(productTotal) || booking.advanceAmount > productTotal) {
        throw new Error("The captured advance exceeds the discounted product total.");
      }

      const existing = db.prepare(`
        SELECT final_invoice_reference AS finalInvoiceReference,
               product_total_minor AS productTotal,
               advance_credit_minor AS advanceCredit,
               balance_due_minor AS balanceDue,
               currency, issued_at AS issuedAt,
               email_sent_at AS emailSentAt
        FROM final_invoice_issues WHERE booking_reference = ?
      `).get(reference);

      if (existing) {
        const allocation = db.prepare(`
          SELECT final_invoice_reference AS finalInvoiceReference,
                 amount_minor AS amount
          FROM advance_credit_allocations WHERE booking_reference = ?
        `).get(reference);
        if (!allocation || allocation.finalInvoiceReference !== existing.finalInvoiceReference ||
            allocation.amount !== existing.advanceCredit ||
            booking.advanceCreditStatus !== "applied" ||
            booking.amountCredited !== existing.advanceCredit) {
          throw new Error("Final invoice and advance-credit records are inconsistent; manual review is required.");
        }
        return {
          ...existing, bookingReference: reference, duplicate: true,
          emailSent: Boolean(existing.emailSentAt),
          booking,
        };
      }

      if (booking.advanceCreditStatus !== "unapplied" || booking.amountCredited !== 0) {
        throw new Error("Advance credit is already allocated; manual review is required.");
      }

      const counter = db.prepare("SELECT next_number AS nextNumber FROM final_invoice_counters WHERE id = 1").get();
      const year = new Date().getFullYear();
      const invoiceReference = "FIN-" + year + "-" + String(counter.nextNumber).padStart(6, "0");
      const balanceDue = productTotal - booking.advanceAmount;

      db.prepare("UPDATE final_invoice_counters SET next_number = next_number + 1 WHERE id = 1").run();
      db.prepare(`
        INSERT INTO advance_credit_allocations
          (booking_reference, final_invoice_reference, amount_minor, currency)
        VALUES (?, ?, ?, 'USD')
      `).run(reference, invoiceReference, booking.advanceAmount);

      const updated = db.prepare(`
        UPDATE prebookings
        SET advance_credit_status = 'applied',
            amount_credited_minor = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE booking_reference = ? AND payment_status = 'captured'
          AND advance_credit_status = 'unapplied' AND amount_credited_minor = 0
      `).run(booking.advanceAmount, reference);
      if (updated.changes !== 1) throw new Error("Booking credit status changed; invoice was not issued.");

      db.prepare(`
        INSERT INTO final_invoice_issues
          (booking_reference, final_invoice_reference, product_total_minor,
           advance_credit_minor, balance_due_minor, currency)
        VALUES (?, ?, ?, ?, ?, 'USD')
      `).run(reference, invoiceReference, productTotal, booking.advanceAmount, balanceDue);

      return {
        bookingReference: reference,
        finalInvoiceReference: invoiceReference,
        productTotal,
        advanceCredit: booking.advanceAmount,
        balanceDue,
        currency: "USD",
        issuedAt: new Date().toISOString(),
        duplicate: false,
        emailSent: false,
        booking: { ...booking, advanceCreditStatus: "applied", amountCredited: booking.advanceAmount },
      };
    })();
  } finally {
    db.close();
  }
}

function claimFinalInvoiceEmail(bookingReference) {
  const db = openDatabase();
  const claimToken = crypto.randomBytes(32).toString("hex");
  try {
    const result = db.prepare(`
      UPDATE final_invoice_issues
      SET email_claimed_at = CURRENT_TIMESTAMP, email_claim_token = ?
      WHERE booking_reference = ? AND email_sent_at IS NULL
        AND (email_claimed_at IS NULL OR email_claimed_at < datetime('now', '-30 minutes'))
    `).run(claimToken, bookingReference);
    return result.changes === 1 ? claimToken : null;
  } finally {
    db.close();
  }
}

function isFinalInvoiceEmailClaimCurrent(bookingReference, claimToken) {
  if (typeof claimToken !== "string" || !/^[a-f0-9]{64}$/.test(claimToken)) return false;
  const db = openDatabase();
  try {
    return Boolean(db.prepare(`
      SELECT 1 FROM final_invoice_issues
      WHERE booking_reference = ? AND email_claim_token = ? AND email_sent_at IS NULL
    `).get(bookingReference, claimToken));
  } finally {
    db.close();
  }
}

function completeFinalInvoiceEmail(bookingReference, claimToken) {
  const db = openDatabase();
  try {
    return db.prepare(`
      UPDATE final_invoice_issues
      SET email_sent_at = CURRENT_TIMESTAMP, email_claimed_at = NULL, email_claim_token = NULL
      WHERE booking_reference = ? AND email_claim_token = ? AND email_sent_at IS NULL
    `).run(bookingReference, claimToken).changes === 1;
  } finally {
    db.close();
  }
}

function releaseFinalInvoiceEmail(bookingReference, claimToken) {
  const db = openDatabase();
  try {
    return db.prepare(`
      UPDATE final_invoice_issues
      SET email_claimed_at = NULL, email_claim_token = NULL
      WHERE booking_reference = ? AND email_claim_token = ? AND email_sent_at IS NULL
    `).run(bookingReference, claimToken).changes === 1;
  } finally {
    db.close();
  }
}

function createFinalInvoicePdfBuffer(booking, invoice) {
  return new Promise((resolve, reject) => {
    const stream = new PassThrough();
    const chunks = [];
    stream.on("data", chunk => chunks.push(chunk));
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);

    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 42, bottom: 48, left: 48, right: 48 },
      info: {
        Title: "Atomo Final Invoice " + invoice.finalInvoiceReference,
        Author: "Atomo Innovation PVT LTD",
        Subject: "Electron product invoice and advance credit statement",
      },
    });
    doc.on("error", reject);
    doc.pipe(stream);

    const orange = "#E9681B", dark = "#20242C", muted = "#626B78", line = "#D9DDE3";
    const money = minor => "$" + (minor / 100).toFixed(2) + " USD";
    const qty = booking.quantity;
    const unit = booking.productUnitPriceMinor;
    const discount = (booking.discountUnitMinor || 0) * qty;
    const subtotal = unit * qty;
    const date = new Date(invoice.issuedAt || Date.now()).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" });
    const left = 48, right = 547, width = right - left;

    doc.fillColor(orange).font("Helvetica-Bold").fontSize(22).text("ATOMO", left, 45);
    doc.fillColor(dark).font("Helvetica-Bold").fontSize(12)
      .text("Atomo Innovation PVT LTD", 48, 80);
    doc.fillColor(muted).font("Helvetica").fontSize(8.5)
      .text("W 406 4th Floor, Siddhraj Z Square", 48, 95)
      .text("Kudasan, Gandhinagar Gujarat 382421, India", 48, 108)
      .text("GSTIN 24ABCCA5156H1ZV", 48, 121)
      .text("hello@atomo.in  |  https://atomo.in", 48, 134);

    doc.fillColor(orange).font("Helvetica-Bold").fontSize(14)
      .text("FINAL COMMERCIAL INVOICE", 300, 48, { width: 247, align: "right" });
    doc.fillColor(dark).font("Helvetica").fontSize(8.5)
      .text("Invoice #: " + invoice.finalInvoiceReference, 300, 73, { width: 247, align: "right" })
      .text("Invoice date: " + date, 300, 87, { width: 247, align: "right" })
      .text("Currency: USD", 300, 101, { width: 247, align: "right" });

    doc.moveTo(left, 157).lineTo(right, 157).strokeColor(line).stroke();
    doc.fillColor(dark).font("Helvetica-Bold").fontSize(9).text("BILL TO", left, 174);
    const customer = [
      booking.customerName || "Customer", booking.company, booking.billingAddress,
      booking.customerEmail, booking.customerPhone, booking.gstin ? "GSTIN: " + booking.gstin : null,
    ].filter(Boolean).join("\n");
    doc.fillColor(muted).font("Helvetica").fontSize(8)
      .text(customer, left, 190, { width: 235, height: 82, lineGap: 2, ellipsis: true });

    doc.fillColor(dark).font("Helvetica-Bold").fontSize(9).text("SHIP TO", 310, 174);
    const shipping = [booking.customerName || "Customer", booking.company, booking.shippingAddress]
      .filter(Boolean).join("\n");
    doc.fillColor(muted).font("Helvetica").fontSize(8)
      .text(shipping, 310, 190, { width: 237, height: 82, lineGap: 2, ellipsis: true });

    const tableY = 292;
    doc.rect(left, tableY, width, 25).fill("#F2F3F5");
    doc.fillColor(dark).font("Helvetica-Bold").fontSize(8)
      .text("#", left + 7, tableY + 8)
      .text("Item & description", left + 28, tableY + 8, { width: 205 })
      .text("Qty", 330, tableY + 8, { width: 30, align: "right" })
      .text("Rate (USD)", 375, tableY + 8, { width: 70, align: "right" })
      .text("Amount (USD)", 455, tableY + 8, { width: 87, align: "right" });
    const rowY = tableY + 38;
    doc.fillColor(dark).font("Helvetica").fontSize(8.5)
      .text("1", left + 7, rowY)
      .text("Atomo Electron product", left + 28, rowY, { width: 205 })
      .text(String(qty), 330, rowY, { width: 30, align: "right" })
      .text((unit / 100).toFixed(2), 375, rowY, { width: 70, align: "right" })
      .text((subtotal / 100).toFixed(2), 455, rowY, { width: 87, align: "right" });
    doc.moveTo(left, rowY + 24).lineTo(right, rowY + 24).strokeColor(line).stroke();

    let y = rowY + 43;
    const totalRow = (label, value, bold = false) => {
      doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8.5)
        .fillColor(bold ? dark : muted).text(label, 340, y, { width: 105 });
      doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(8.5)
        .fillColor(bold ? dark : muted).text(value, 455, y, { width: 87, align: "right" });
      y += 17;
    };
    totalRow("Subtotal", money(subtotal));
    if (discount > 0) totalRow("Discount" + (booking.couponCode ? " (" + booking.couponCode + ")" : ""), "(-) " + money(discount));
    totalRow("Discounted product total", money(invoice.productTotal), true);
    totalRow("Advance paid (credited)", "(-) " + money(invoice.advanceCredit), true);
    doc.moveTo(340, y - 4).lineTo(right, y - 4).strokeColor(line).stroke();
    totalRow("BALANCE DUE", money(invoice.balanceDue), true);

    y += 18;
    doc.fillColor(dark).font("Helvetica-Bold").fontSize(9).text("Payment and fulfilment", left, y);
    y += 16;
    doc.fillColor(muted).font("Helvetica").fontSize(8)
      .text("Advance payment: Captured via Razorpay", left, y)
      .text("Payment ID: " + (booking.paymentId || "—"), left + 220, y, { width: 275 });
    y += 18;
    doc.fillColor(muted).font("Helvetica").fontSize(8)
      .text("The advance shown above has been credited once against this invoice. The balance is payable before dispatch. No further payment has been collected by issuing this invoice.", left, y, { width, lineGap: 3 });
    y += 42;
    doc.fillColor(dark).font("Helvetica-Bold").fontSize(8.5).text("Terms & conditions", left, y);
    y += 14;
    doc.fillColor(muted).font("Helvetica").fontSize(8)
      .text("1. The balance due is payable before dispatch.\n2. Device includes a 1-year warranty.\n3. Software and operating system are supplied without warranty.\n4. Advance payments are non-refundable.", left, y, { width, lineGap: 2 });
    doc.moveTo(left, 755).lineTo(right, 755).strokeColor(line).stroke();
    doc.fillColor(muted).font("Helvetica").fontSize(7.5)
      .text("Commercial invoice based on the stored product pricing. Any separately applicable taxes are not included in these figures.", left, 765, { width, align: "center" });
    doc.end();
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

async function sendFinalInvoiceEmail(bookingReference) {
  const issued = issueFinalInvoice({ bookingReference });
  if (process.env.NODE_ENV === "test") {
    return { ...issued, emailSent: false, emailReason: "test_environment" };
  }

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;
  const secure = String(process.env.SMTP_SECURE || "true").toLowerCase() === "true";
  if (!host || !user || !pass || !from || !Number.isInteger(port)) {
    return { ...issued, emailSent: false, emailReason: "not_configured" };
  }
  if (issued.emailSent) return { ...issued, emailSent: true, emailReason: "already_sent" };
  const claimToken = claimFinalInvoiceEmail(issued.bookingReference);
  if (!claimToken) {
    return { ...issued, emailSent: false, emailReason: "already_claimed" };
  }

  try {
    const booking = issued.booking;
    const pdf = await createFinalInvoicePdfBuffer(booking, issued);
    if (!isFinalInvoiceEmailClaimCurrent(issued.bookingReference, claimToken)) {
      return { ...issued, emailSent: false, emailReason: "claim_lost" };
    }
    const transporter = nodemailer.createTransport({
      host, port, secure, auth: { user, pass },
      connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
    });
    await transporter.sendMail({
      from,
      to: booking.customerEmail,
      replyTo: "hello@atomo.in",
      subject: "Your Atomo Electron final invoice " + issued.finalInvoiceReference,
      html: [
        "<p>Dear " + escapeHtml(booking.customerName || "Customer") + ",</p>",
        "<p>Please find your Atomo Electron final invoice attached.</p>",
        "<p><strong>Invoice:</strong> " + escapeHtml(issued.finalInvoiceReference) + "<br>",
        "<strong>Product total:</strong> " + escapeHtml("$" + (issued.productTotal / 100).toFixed(2) + " USD") + "<br>",
        "<strong>Advance credited:</strong> " + escapeHtml("$" + (issued.advanceCredit / 100).toFixed(2) + " USD") + "<br>",
        "<strong>Balance due:</strong> " + escapeHtml("$" + (issued.balanceDue / 100).toFixed(2) + " USD") + "</p>",
        "<p>The advance has been credited against this invoice. The remaining balance is payable before dispatch. Issuing this invoice does not collect any additional payment.</p>",
        "<p>Regards,<br>Atomo Innovation<br><a href=\"https://atomo.in\">atomo.in</a></p>",
      ].join(""),
      attachments: [{
        filename: "Atomo-Final-Invoice-" + issued.finalInvoiceReference + ".pdf",
        content: pdf,
        contentType: "application/pdf",
      }],
    });
    if (!completeFinalInvoiceEmail(issued.bookingReference, claimToken)) {
      throw new Error("Final invoice email claim was lost before completion.");
    }
    return { ...issued, emailSent: true, emailReason: "sent" };
  } catch (error) {
    releaseFinalInvoiceEmail(issued.bookingReference, claimToken);
    throw error;
  }
}

module.exports = {
  ensureFinalInvoiceTables,
  issueFinalInvoice,
  sendFinalInvoiceEmail,
  claimFinalInvoiceEmail,
  isFinalInvoiceEmailClaimCurrent,
  completeFinalInvoiceEmail,
  releaseFinalInvoiceEmail,
  createFinalInvoicePdfBuffer,
};
