const crypto = require("crypto");
const nodemailer = require("nodemailer");
const { openDatabase } = require("./booking-store");
const razorpay = require("./razorpay");

function ensureBalancePaymentTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS balance_payment_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_reference TEXT NOT NULL REFERENCES prebookings(booking_reference) ON DELETE RESTRICT,
      razorpay_payment_link_id TEXT NOT NULL UNIQUE,
      reference_id TEXT NOT NULL UNIQUE,
      short_url TEXT NOT NULL,
      amount_minor INTEGER NOT NULL CHECK(amount_minor >= 0),
      currency TEXT NOT NULL CHECK(currency = 'USD'),
      status TEXT NOT NULL,
      amount_paid_minor INTEGER NOT NULL DEFAULT 0,
      payment_id TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_email_sent_at TEXT,
      reminder_count INTEGER NOT NULL DEFAULT 0,
      email_claimed_at TEXT,
      email_claim_token TEXT,
      paid_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_balance_payment_booking
      ON balance_payment_links(booking_reference, id DESC);
    CREATE TABLE IF NOT EXISTS balance_payment_link_creation_locks (
      booking_reference TEXT PRIMARY KEY
        REFERENCES prebookings(booking_reference) ON DELETE RESTRICT,
      reference_id TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS balance_payment_email_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_reference TEXT NOT NULL,
      payment_link_id TEXT NOT NULL,
      email_type TEXT NOT NULL CHECK(email_type IN ('initial', 'reminder')),
      recipient TEXT NOT NULL,
      sent_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_balance_payment_email_history
      ON balance_payment_email_events(booking_reference, sent_at DESC);
    CREATE TABLE IF NOT EXISTS balance_payment_webhook_events (
      event_id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      processed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function getBalancePayment(bookingReference) {
  const db = openDatabase();
  try {
    ensureBalancePaymentTables(db);
    return db.prepare(`
      SELECT id, booking_reference AS bookingReference,
             razorpay_payment_link_id AS paymentLinkId,
             reference_id AS referenceId, short_url AS shortUrl,
             amount_minor AS amount, currency, status,
             amount_paid_minor AS amountPaid, payment_id AS paymentId,
             created_at AS createdAt, last_email_sent_at AS lastEmailSentAt,
             reminder_count AS reminderCount, paid_at AS paidAt
      FROM balance_payment_links
      WHERE booking_reference = ?
      ORDER BY id DESC LIMIT 1
    `).get(bookingReference) || null;
  } finally { db.close(); }
}

function getBalancePaymentHistory(bookingReference) {
  const db = openDatabase();
  try {
    ensureBalancePaymentTables(db);
    return {
      links: db.prepare(`
        SELECT razorpay_payment_link_id AS paymentLinkId,
               reference_id AS referenceId, short_url AS shortUrl,
               amount_minor AS amount, amount_paid_minor AS amountPaid,
               currency, status, payment_id AS paymentId,
               created_at AS createdAt, last_email_sent_at AS lastEmailSentAt,
               reminder_count AS reminderCount, paid_at AS paidAt
        FROM balance_payment_links WHERE booking_reference = ? ORDER BY id ASC
      `).all(bookingReference),
      emails: db.prepare(`
        SELECT payment_link_id AS paymentLinkId, email_type AS emailType,
               recipient, sent_at AS sentAt
        FROM balance_payment_email_events
        WHERE booking_reference = ? ORDER BY id ASC
      `).all(bookingReference),
    };
  } finally { db.close(); }
}

function isReminderDue(lastEmailSentAt, now = Date.now()) {
  if (!lastEmailSentAt) return false;
  const normalized = lastEmailSentAt.includes("T") ? lastEmailSentAt : lastEmailSentAt.replace(" ", "T") + "Z";
  const sentAt = Date.parse(normalized);
  return Number.isFinite(sentAt) && now - sentAt >= 24 * 60 * 60 * 1000;
}

function claimBalancePaymentEmail(bookingReference, reminder) {
  const db = openDatabase();
  const token = crypto.randomBytes(32).toString("hex");
  try {
    ensureBalancePaymentTables(db);
    const dueClause = reminder
      ? "last_email_sent_at IS NOT NULL AND datetime(last_email_sent_at) <= datetime('now', '-24 hours')"
      : "last_email_sent_at IS NULL";
    const result = db.prepare(`
      UPDATE balance_payment_links
      SET email_claimed_at = CURRENT_TIMESTAMP, email_claim_token = ?
      WHERE id = (
        SELECT id FROM balance_payment_links
        WHERE booking_reference = ? AND status NOT IN ('paid', 'cancelled', 'expired')
        ORDER BY id DESC LIMIT 1
      )
      AND ${dueClause}
      AND (email_claimed_at IS NULL OR email_claimed_at < datetime('now', '-30 minutes'))
    `).run(token, bookingReference);
    return result.changes === 1 ? token : null;
  } finally { db.close(); }
}

function isBalancePaymentEmailClaimCurrent(bookingReference, token) {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return false;
  const db = openDatabase();
  try {
    ensureBalancePaymentTables(db);
    return Boolean(db.prepare(`
      SELECT 1 FROM balance_payment_links
      WHERE booking_reference = ? AND email_claim_token = ?
        AND status NOT IN ('paid', 'cancelled', 'expired')
    `).get(bookingReference, token));
  } finally { db.close(); }
}

function completeBalancePaymentEmail(bookingReference, token, emailType, recipient) {
  const db = openDatabase();
  try {
    ensureBalancePaymentTables(db);
    return db.transaction(() => {
      const link = db.prepare(`
        SELECT razorpay_payment_link_id AS paymentLinkId
        FROM balance_payment_links
        WHERE booking_reference = ? AND email_claim_token = ?
          AND status NOT IN ('paid', 'cancelled', 'expired')
      `).get(bookingReference, token);
      if (!link) return false;
      const updated = db.prepare(`
        UPDATE balance_payment_links
        SET last_email_sent_at = CURRENT_TIMESTAMP,
            reminder_count = reminder_count + CASE WHEN ? = 'reminder' THEN 1 ELSE 0 END,
            email_claimed_at = NULL, email_claim_token = NULL
        WHERE booking_reference = ? AND email_claim_token = ?
      `).run(emailType, bookingReference, token);
      if (updated.changes !== 1) return false;
      db.prepare(`
        INSERT INTO balance_payment_email_events
          (booking_reference, payment_link_id, email_type, recipient)
        VALUES (?, ?, ?, ?)
      `).run(bookingReference, link.paymentLinkId, emailType, recipient);
      return true;
    })();
  } finally { db.close(); }
}

function releaseBalancePaymentEmail(bookingReference, token) {
  const db = openDatabase();
  try {
    ensureBalancePaymentTables(db);
    return db.prepare(`
      UPDATE balance_payment_links
      SET email_claimed_at = NULL, email_claim_token = NULL
      WHERE booking_reference = ? AND email_claim_token = ?
    `).run(bookingReference, token).changes === 1;
  } finally { db.close(); }
}

function insertBalancePaymentLink(bookingReference, invoice, link) {
  const db = openDatabase();
  try {
    ensureBalancePaymentTables(db);
    db.prepare(`
      INSERT INTO balance_payment_links
        (booking_reference, razorpay_payment_link_id, reference_id, short_url,
         amount_minor, currency, status)
      VALUES (?, ?, ?, ?, ?, 'USD', ?)
    `).run(bookingReference, link.id, link.reference_id, link.short_url,
      invoice.balanceDue, link.currency, link.status || "created");
  } finally { db.close(); }
}

function updateBalancePaymentFromRemote(bookingReference, remote, payment) {
  const db = openDatabase();
  try {
    ensureBalancePaymentTables(db);
    const status = remote.status === "paid" ? "paid" : remote.status;
    db.prepare(`
      UPDATE balance_payment_links
      SET status = ?, amount_paid_minor = ?, payment_id = COALESCE(?, payment_id),
          paid_at = CASE WHEN ? = 'paid' THEN COALESCE(paid_at, CURRENT_TIMESTAMP) ELSE paid_at END
      WHERE booking_reference = ? AND razorpay_payment_link_id = ?
    `).run(status, Number(remote.amount_paid || 0), payment?.id || null,
      status, bookingReference, remote.id);
  } finally { db.close(); }
}

async function reconcileBalancePayment(bookingReference) {
  const stored = getBalancePayment(bookingReference);
  if (!stored) throw new Error("No existing balance Payment Link is recorded for this booking.");
  const { client, config } = razorpay.getRazorpayClient();
  const remote = await client.paymentLink.fetch(stored.paymentLinkId);
  const invoiceReference = stored.referenceId.replace(/-\d{2}$/, "");
  if (
    remote.id !== stored.paymentLinkId ||
    remote.amount !== stored.amount ||
    remote.currency !== stored.currency ||
    remote.currency !== config.currency ||
    remote.reference_id !== stored.referenceId ||
    remote.notes?.purpose !== "atomo_final_balance" ||
    remote.notes?.booking_reference !== bookingReference ||
    remote.notes?.invoice_reference !== invoiceReference
  ) throw new Error("Razorpay Payment Link does not match the saved Atomo balance request.");
  if (remote.status !== "paid" || Number(remote.amount_paid || 0) !== stored.amount) {
    updateBalancePaymentFromRemote(bookingReference, remote, null);
    return { reconciled: false, balancePayment: getBalancePayment(bookingReference), reason: "payment_not_fully_paid" };
  }
  const captured = Array.isArray(remote.payments)
    ? remote.payments.filter(item => item.status === "captured") : [];
  if (captured.length !== 1) throw new Error("Paid Payment Link does not have exactly one captured payment. Manual review is required.");
  const payment = await client.payments.fetch(captured[0].payment_id);
  if (
    payment.status !== "captured" ||
    payment.amount !== stored.amount ||
    payment.currency !== stored.currency
  ) throw new Error("Captured balance payment does not match the outstanding Atomo invoice.");
  updateBalancePaymentFromRemote(bookingReference, remote, payment);
  return { reconciled: true, balancePayment: getBalancePayment(bookingReference), paymentId: payment.id };
}

async function createOrGetBalancePaymentLink(bookingReference) {
  const { issueFinalInvoice } = require("./final-invoice");
  const invoice = issueFinalInvoice({ bookingReference });
  if (!Number.isSafeInteger(invoice.balanceDue) || invoice.balanceDue <= 0) {
    return { invoice, balancePayment: null, alreadyPaid: true };
  }
  const { client, config } = razorpay.getRazorpayClient();
  const existing = getBalancePayment(bookingReference);
  if (existing) {
    const remote = await client.paymentLink.fetch(existing.paymentLinkId);
    if (remote.id !== existing.paymentLinkId || remote.amount !== existing.amount ||
        remote.currency !== config.currency || remote.reference_id !== existing.referenceId) {
      throw new Error("Razorpay Payment Link does not match the stored balance request.");
    }
    if (remote.status === "paid") {
      const captured = Array.isArray(remote.payments)
        ? remote.payments.filter(item => item.status === "captured") : [];
      if (captured.length !== 1) throw new Error("Paid Payment Link does not have exactly one captured payment. Manual review is required.");
      const payment = await client.payments.fetch(captured[0].payment_id);
      if (payment.status !== "captured" || payment.amount !== invoice.balanceDue ||
          payment.currency !== config.currency || payment.payment_link_id !== remote.id) {
        throw new Error("Captured balance payment does not match the invoice. Manual review is required.");
      }
      updateBalancePaymentFromRemote(bookingReference, remote, payment);
      return { invoice, balancePayment: getBalancePayment(bookingReference), alreadyPaid: true };
    }
    if (!["expired", "cancelled"].includes(remote.status)) {
      updateBalancePaymentFromRemote(bookingReference, remote, null);
      return { invoice, balancePayment: getBalancePayment(bookingReference), alreadyPaid: false };
    }
  }

  const history = getBalancePaymentHistory(bookingReference);
  const referenceId = invoice.finalInvoiceReference + "-" + String(history.links.length + 1).padStart(2, "0");
  const lockDb = openDatabase();
  try {
    ensureBalancePaymentTables(lockDb);
    lockDb.prepare(`
      INSERT INTO balance_payment_link_creation_locks (booking_reference, reference_id)
      VALUES (?, ?)
    `).run(bookingReference, referenceId);
  } catch (error) {
    if (String(error.code || "").startsWith("SQLITE_CONSTRAINT")) {
      throw new Error("A balance Payment Link is already being created or needs manual reconciliation. No second link was requested.");
    }
    throw error;
  } finally {
    lockDb.close();
  }

  let created;
  try {
    created = await client.paymentLink.create({
    amount: invoice.balanceDue,
    currency: config.currency,
    accept_partial: false,
    reference_id: referenceId,
    description: "Atomo Electron final balance - " + invoice.finalInvoiceReference,
    customer: {
      name: invoice.booking.customerName,
      email: invoice.booking.customerEmail,
      contact: invoice.booking.customerPhone,
    },
    notify: { email: false, sms: false },
    reminder_enable: false,
    notes: {
      purpose: "atomo_final_balance",
      booking_reference: bookingReference,
      invoice_reference: invoice.finalInvoiceReference,
    },
    });
    if (!created?.id || !created?.short_url || created.amount !== invoice.balanceDue ||
        created.currency !== config.currency || created.reference_id !== referenceId ||
        created.accept_partial !== false) {
      throw new Error("Razorpay returned an invalid final-balance Payment Link.");
    }

    const saveDb = openDatabase();
    try {
      ensureBalancePaymentTables(saveDb);
      saveDb.transaction(() => {
        saveDb.prepare(`
          INSERT INTO balance_payment_links
            (booking_reference, razorpay_payment_link_id, reference_id, short_url,
             amount_minor, currency, status)
          VALUES (?, ?, ?, ?, ?, 'USD', ?)
        `).run(bookingReference, created.id, created.reference_id, created.short_url,
          invoice.balanceDue, created.status || "created");
        saveDb.prepare(
          "DELETE FROM balance_payment_link_creation_locks WHERE booking_reference = ? AND reference_id = ?"
        ).run(bookingReference, referenceId);
      })();
    } finally {
      saveDb.close();
    }
    return { invoice, balancePayment: getBalancePayment(bookingReference), alreadyPaid: false };
  } catch (error) {
    // Only a definite Razorpay 4xx rejection proves that no link was created.
    // Keep the reservation for timeouts/5xx/invalid responses to prevent duplicate remote links.
    if (Number(error.statusCode) >= 400 && Number(error.statusCode) < 500) {
      const releaseDb = openDatabase();
      try {
        ensureBalancePaymentTables(releaseDb);
        releaseDb.prepare(
          "DELETE FROM balance_payment_link_creation_locks WHERE booking_reference = ? AND reference_id = ?"
        ).run(bookingReference, referenceId);
      } finally {
        releaseDb.close();
      }
    }
    throw error;
  }
}

async function sendBalancePaymentEmail(bookingReference, { reminder = false } = {}) {
  if (process.env.NODE_ENV === "test") {
    const { issueFinalInvoice } = require("./final-invoice");
    const invoice = issueFinalInvoice({ bookingReference });
    return {
      invoice,
      balancePayment: getBalancePayment(bookingReference),
      emailSent: false,
      emailReason: "test_environment",
    };
  }

  const { invoice, balancePayment, alreadyPaid } = await createOrGetBalancePaymentLink(bookingReference);
  if (alreadyPaid || !balancePayment) {
    return { invoice, balancePayment, emailSent: false, emailReason: "already_paid" };
  }
  if (reminder && !isReminderDue(balancePayment.lastEmailSentAt)) {
    return { invoice, balancePayment, emailSent: false, emailReason: "reminder_not_due" };
  }
  if (!reminder && balancePayment.lastEmailSentAt) {
    return { invoice, balancePayment, emailSent: false, emailReason: "already_sent" };
  }

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;
  const secure = String(process.env.SMTP_SECURE || "true").toLowerCase() === "true";
  if (!host || !user || !pass || !from || !Number.isInteger(port)) {
    return { invoice, balancePayment, emailSent: false, emailReason: "not_configured" };
  }

  const token = claimBalancePaymentEmail(bookingReference, reminder);
  if (!token) {
    return { invoice, balancePayment: getBalancePayment(bookingReference), emailSent: false,
      emailReason: reminder ? "reminder_not_due_or_claimed" : "already_claimed" };
  }

  try {
    const { createFinalInvoicePdfBuffer } = require("./final-invoice");
    const pdf = await createFinalInvoicePdfBuffer(invoice.booking, invoice);
    if (!isBalancePaymentEmailClaimCurrent(bookingReference, token)) {
      return { invoice, balancePayment, emailSent: false, emailReason: "claim_lost" };
    }
    const transporter = nodemailer.createTransport({
      host, port, secure, auth: { user, pass },
      connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
    });
    await transporter.sendMail({
      from,
      to: invoice.booking.customerEmail,
      replyTo: "hello@atomo.in",
      subject: (reminder ? "Reminder: " : "") + "Atomo Electron balance due - " + invoice.finalInvoiceReference,
      html: [
        "<p>Dear " + escapeHtml(invoice.booking.customerName || "Customer") + ",</p>",
        reminder
          ? "<p>This is a reminder that the remaining balance for your Atomo Electron booking is still due.</p>"
          : "<p>Your Atomo Electron final invoice is attached. Please use the secure Razorpay link below to pay the remaining balance.</p>",
        "<p><strong>Invoice:</strong> " + escapeHtml(invoice.finalInvoiceReference) + "<br>",
        "<strong>Total:</strong> " + escapeHtml(money(invoice.productTotal)) + "<br>",
        "<strong>Advance received:</strong> " + escapeHtml(money(invoice.advanceCredit)) + "<br>",
        "<strong>Balance due:</strong> " + escapeHtml(money(invoice.balanceDue)) + "</p>",
        "<p><a href=\"" + escapeHtml(balancePayment.shortUrl) + "\">Pay remaining balance securely</a></p>",
        "<p>If you have already completed this payment, please ignore this reminder. Atomo will update your booking after Razorpay confirms the captured payment.</p>",
        "<p>Regards,<br>Atomo Innovation<br><a href=\"https://atomo.in\">atomo.in</a></p>",
      ].join(""),
      attachments: [{
        filename: "Atomo-Final-Invoice-" + invoice.finalInvoiceReference + ".pdf",
        content: pdf,
        contentType: "application/pdf",
      }],
    });
    if (!completeBalancePaymentEmail(bookingReference, token,
      reminder ? "reminder" : "initial", invoice.booking.customerEmail)) {
      throw new Error("Balance payment email claim was lost before completion.");
    }
    return { invoice, balancePayment: getBalancePayment(bookingReference),
      emailSent: true, emailReason: reminder ? "reminder_sent" : "sent" };
  } catch (error) {
    releaseBalancePaymentEmail(bookingReference, token);
    throw error;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}
function money(minor) { return "$" + (minor / 100).toFixed(2) + " USD"; }

async function processBalancePaymentWebhook({ eventId, eventType, paymentLinkId, paymentId }) {
  if (eventType !== "payment_link.paid" ||
      typeof eventId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(eventId) ||
      typeof paymentLinkId !== "string" || !/^plink_[A-Za-z0-9]+$/.test(paymentLinkId) ||
      typeof paymentId !== "string" || !/^pay_[A-Za-z0-9]+$/.test(paymentId)) {
    throw new Error("Invalid Razorpay balance-payment webhook details.");
  }

  const db = openDatabase();
  let stored;
  try {
    ensureBalancePaymentTables(db);
    stored = db.prepare(`
      SELECT booking_reference AS bookingReference, reference_id AS referenceId,
             amount_minor AS amount, currency
      FROM balance_payment_links WHERE razorpay_payment_link_id = ?
    `).get(paymentLinkId);
  } finally { db.close(); }
  if (!stored) throw new Error("No Atomo balance payment matches this Razorpay Payment Link.");

  const { client, config } = razorpay.getRazorpayClient();
  const [remote, payment] = await Promise.all([
    client.paymentLink.fetch(paymentLinkId),
    client.payments.fetch(paymentId),
  ]);
  const invoiceReference = stored.referenceId.replace(/-\d{2}$/, "");
  if (
    remote.id !== paymentLinkId || remote.status !== "paid" ||
    remote.amount !== stored.amount || remote.amount_paid !== stored.amount ||
    remote.currency !== stored.currency || remote.currency !== config.currency ||
    remote.reference_id !== stored.referenceId ||
    remote.notes?.purpose !== "atomo_final_balance" ||
    remote.notes?.booking_reference !== stored.bookingReference ||
    remote.notes?.invoice_reference !== invoiceReference ||
    !Array.isArray(remote.payments) ||
    remote.payments.filter(item => item.status === "captured").length !== 1 ||
    remote.payments.find(item => item.status === "captured")?.payment_id !== paymentId ||
    payment.id !== paymentId || payment.status !== "captured" ||
    payment.amount !== stored.amount || payment.currency !== stored.currency
  ) throw new Error("Razorpay balance payment does not match the outstanding invoice.");

  const writeDb = openDatabase();
  try {
    ensureBalancePaymentTables(writeDb);
    return writeDb.transaction(() => {
      const inserted = writeDb.prepare(`
        INSERT OR IGNORE INTO balance_payment_webhook_events (event_id, event_type)
        VALUES (?, ?)
      `).run(eventId, eventType);
      if (inserted.changes === 0) return { duplicate: true };
      const updated = writeDb.prepare(`
        UPDATE balance_payment_links
        SET status = 'paid', amount_paid_minor = ?, payment_id = ?,
            paid_at = COALESCE(paid_at, CURRENT_TIMESTAMP),
            email_claimed_at = NULL, email_claim_token = NULL
        WHERE razorpay_payment_link_id = ? AND amount_minor = ?
      `).run(payment.amount, paymentId, paymentLinkId, stored.amount);
      if (updated.changes !== 1) throw new Error("Balance payment record changed during webhook processing.");
      return { duplicate: false, bookingReference: stored.bookingReference,
        paymentId, amount: payment.amount };
    })();
  } finally { writeDb.close(); }
}

module.exports = {
  ensureBalancePaymentTables, getBalancePayment, getBalancePaymentHistory,
  isReminderDue, createOrGetBalancePaymentLink, reconcileBalancePayment, sendBalancePaymentEmail,
  processBalancePaymentWebhook,
};
