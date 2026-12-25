const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const Database = require("better-sqlite3");

function getDatabasePath() {
  return process.env.PREBOOKING_DB_PATH ||
    path.join(process.cwd(), ".local-data", "prebookings.sqlite");
}

function openDatabase() {
  const dbPath = getDatabasePath();
  const directory = path.dirname(dbPath);

  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(directory, 0o700);
  } catch {}

  const db = new Database(dbPath);
  try {
    fs.chmodSync(dbPath, 0o600);
  } catch {}

  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");

  db.exec(`
    CREATE TABLE IF NOT EXISTS prebookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_reference TEXT NOT NULL UNIQUE,
      razorpay_order_id TEXT NOT NULL UNIQUE,
      razorpay_payment_id TEXT UNIQUE,
      product_slug TEXT NOT NULL,
      product_name TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL CHECK(currency = 'USD'),
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      company TEXT,
      gstin TEXT,
      booking_status TEXT NOT NULL DEFAULT 'pending_payment',
      payment_status TEXT NOT NULL DEFAULT 'created',
      advance_credit_status TEXT NOT NULL DEFAULT 'unapplied',
      amount_credited_minor INTEGER NOT NULL DEFAULT 0,
      invoice_reference TEXT,
      invoice_email_sent_at TEXT,
      invoice_email_claimed_at TEXT,
      invoice_email_claim_token TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      paid_at TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS invoice_counters (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      next_number INTEGER NOT NULL CHECK(next_number >= 1)
    );

    INSERT OR IGNORE INTO invoice_counters (id, next_number) VALUES (1, 10);

    CREATE INDEX IF NOT EXISTS idx_prebookings_created
      ON prebookings(created_at);

    CREATE INDEX IF NOT EXISTS idx_prebookings_status
      ON prebookings(booking_status);

    CREATE TABLE IF NOT EXISTS razorpay_webhook_events (
      event_id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      processed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS checkout_requests (
      idempotency_key TEXT PRIMARY KEY,
      request_hash TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('processing', 'completed')),
      response_json TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Backward-compatible pricing snapshot migration.
  // Existing bookings remain NULL in these new columns.
  const pricingColumns = [
    ["product_unit_price_minor", "INTEGER"],
    ["coupon_code", "TEXT"],
    ["discount_percent", "INTEGER"],
    ["discount_unit_minor", "INTEGER"],
    ["discounted_unit_price_minor", "INTEGER"],
    ["balance_unit_minor", "INTEGER"],
  ];

  const existingColumns = new Set(
    db.prepare("PRAGMA table_info(prebookings)").all().map((column) => column.name)
  );

  for (const [columnName, columnType] of pricingColumns) {
    if (!existingColumns.has(columnName)) {
      db.exec(`ALTER TABLE prebookings ADD COLUMN ${columnName} ${columnType}`);
    }
  }

  const emailColumns = new Set(
    db.prepare("PRAGMA table_info(prebookings)").all().map((column) => column.name)
  );
  if (!emailColumns.has("invoice_email_sent_at")) {
    db.exec("ALTER TABLE prebookings ADD COLUMN invoice_email_sent_at TEXT");
  }
  if (!emailColumns.has("invoice_email_claimed_at")) {
    db.exec("ALTER TABLE prebookings ADD COLUMN invoice_email_claimed_at TEXT");
  }
  if (!emailColumns.has("invoice_email_claim_token")) {
    db.exec("ALTER TABLE prebookings ADD COLUMN invoice_email_claim_token TEXT");
  }

  const addressColumns = new Set(
    db.prepare("PRAGMA table_info(prebookings)").all().map((column) => column.name)
  );

  for (const columnName of ["billing_address", "shipping_address"]) {
    if (!addressColumns.has(columnName)) {
      db.exec(`ALTER TABLE prebookings ADD COLUMN ${columnName} TEXT`);
    }
  }

  return db;
}

function createBookingReference() {
  return "ATM-" + crypto.randomBytes(6).toString("hex").toUpperCase();
}

function claimCheckoutRequest({ idempotencyKey, requestHash }) {
  if (
    typeof idempotencyKey !== "string" ||
    !/^[A-Za-z0-9_-]{16,128}$/.test(idempotencyKey) ||
    typeof requestHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(requestHash)
  ) {
    throw new Error("Invalid checkout idempotency details.");
  }

  const db = openDatabase();
  try {
    return db.transaction(() => {
      const existingKey = db.prepare(`
        SELECT request_hash AS requestHash, status, response_json AS responseJson
        FROM checkout_requests
        WHERE idempotency_key = ?
      `).get(idempotencyKey);

      if (existingKey) {
        if (existingKey.requestHash !== requestHash) return { status: "conflict" };
        if (existingKey.status === "completed") {
          return { status: "completed", response: JSON.parse(existingKey.responseJson) };
        }
        return { status: "processing" };
      }

      // Also deduplicate identical customer checkouts across tabs/devices for 15 minutes.
      const recentMatch = db.prepare(`
        SELECT status, response_json AS responseJson
        FROM checkout_requests
        WHERE request_hash = ?
          AND updated_at >= datetime('now', '-15 minutes')
        ORDER BY updated_at DESC
        LIMIT 1
      `).get(requestHash);

      if (recentMatch) {
        if (recentMatch.status === "completed") {
          return { status: "completed", response: JSON.parse(recentMatch.responseJson) };
        }
        return { status: "processing" };
      }

      db.prepare(`
        INSERT INTO checkout_requests (
          idempotency_key, request_hash, status
        ) VALUES (?, ?, 'processing')
      `).run(idempotencyKey, requestHash);

      return { status: "claimed" };
    })();
  } finally {
    db.close();
  }
}

function releaseCheckoutRequest(idempotencyKey) {
  const db = openDatabase();
  try {
    db.prepare(`
      DELETE FROM checkout_requests
      WHERE idempotency_key = ? AND status = 'processing'
    `).run(idempotencyKey);
  } finally {
    db.close();
  }
}

function createPendingBooking(data) {
  const db = openDatabase();

  try {
    const bookingReference = data.bookingReference || createBookingReference();

    const insertBooking = db.transaction(() => {
      db.prepare(`
      INSERT INTO prebookings (
        booking_reference, razorpay_order_id,
        product_slug, product_name, quantity,
        amount_minor, currency,
        customer_name, customer_email, customer_phone,
        company, gstin, billing_address, shipping_address,
        product_unit_price_minor, coupon_code, discount_percent,
        discount_unit_minor, discounted_unit_price_minor, balance_unit_minor
      ) VALUES (
        @bookingReference, @orderId,
        @productSlug, @productName, @quantity,
        @amount, @currency,
        @customerName, @customerEmail, @customerPhone,
        @company, @gstin, @billingAddress, @shippingAddress,
        @productUnitPriceMinor, @couponCode, @discountPercent,
        @discountUnitMinor, @discountedUnitPriceMinor, @balanceUnitMinor
      )
    `).run({
      bookingReference,
      orderId: data.orderId,
      productSlug: data.productSlug,
      productName: data.productName,
      quantity: data.quantity,
      amount: data.amount,
      currency: data.currency,
      customerName: data.customerName,
      customerEmail: data.customerEmail,
      customerPhone: data.customerPhone,
      company: data.company || null,
      gstin: data.gstin || null,
      billingAddress: data.billingAddress,
      shippingAddress: data.shippingAddress,
      productUnitPriceMinor: data.pricing?.productUnitPriceMinor ?? null,
      couponCode: data.pricing?.couponCode ?? null,
      discountPercent: data.pricing?.discountPercent ?? null,
      discountUnitMinor: data.pricing?.discountUnitMinor ?? null,
      discountedUnitPriceMinor: data.pricing?.discountedUnitPriceMinor ?? null,
      balanceUnitMinor: data.pricing?.balanceUnitMinor ?? null,
      });

      if (data.idempotencyKey) {
        if (!data.idempotencyResponse || typeof data.idempotencyResponse !== "object") {
          throw new Error("Missing checkout idempotency response.");
        }

        const completed = db.prepare(`
          UPDATE checkout_requests
          SET status = 'completed',
              response_json = ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE idempotency_key = ? AND status = 'processing'
        `).run(JSON.stringify(data.idempotencyResponse), data.idempotencyKey);

        if (completed.changes !== 1) {
          throw new Error("Checkout idempotency request is no longer claimable.");
        }
      }
    });

    insertBooking();

    return {
      bookingReference,
      orderId: data.orderId,
      bookingStatus: "pending_payment",
      paymentStatus: "created",
    };
  } finally {
    db.close();
  }
}

function getBookingByOrderId(orderId) {
  const db = openDatabase();

  try {
    return db.prepare(`
      SELECT
        booking_reference AS bookingReference,
        razorpay_order_id AS orderId,
        razorpay_payment_id AS paymentId,
        product_slug AS productSlug,
        product_name AS productName,
        quantity,
        amount_minor AS amount,
        currency,
        booking_status AS bookingStatus,
        payment_status AS paymentStatus,
        advance_credit_status AS advanceCreditStatus,
        amount_credited_minor AS amountCredited,
        product_unit_price_minor AS productUnitPriceMinor,
        coupon_code AS couponCode,
        discount_percent AS discountPercent,
        discount_unit_minor AS discountUnitMinor,
        discounted_unit_price_minor AS discountedUnitPriceMinor,
        balance_unit_minor AS balanceUnitMinor
      FROM prebookings
      WHERE razorpay_order_id = ?
    `).get(orderId) || null;
  } finally {
    db.close();
  }
}


function getBookingByReference(reference) {
  const db = openDatabase();

  try {
    return db.prepare(`
      SELECT
        booking_reference AS bookingReference,
        razorpay_order_id AS orderId,
        razorpay_payment_id AS paymentId,
        product_slug AS productSlug,
        product_name AS productName,
        quantity,
        amount_minor AS amount,
        currency,
        customer_name AS customerName,
        customer_email AS customerEmail,
        customer_phone AS customerPhone,
        company,
        gstin,
        billing_address AS billingAddress,
        shipping_address AS shippingAddress,
        booking_status AS bookingStatus,
        payment_status AS paymentStatus,
        advance_credit_status AS advanceCreditStatus,
        amount_credited_minor AS amountCredited,
        invoice_reference AS invoiceReference,
        invoice_email_sent_at AS invoiceEmailSentAt,
        invoice_email_claimed_at AS invoiceEmailClaimedAt,
        created_at AS createdAt,
        paid_at AS paidAt,
        product_unit_price_minor AS productUnitPriceMinor,
        coupon_code AS couponCode,
        discount_percent AS discountPercent,
        discount_unit_minor AS discountUnitMinor,
        discounted_unit_price_minor AS discountedUnitPriceMinor,
        balance_unit_minor AS balanceUnitMinor
      FROM prebookings
      WHERE booking_reference = ?
    `).get(reference) || null;
  } finally {
    db.close();
  }
}

function recordCapturedPayment({ orderId, paymentId, amount, currency }) {
  const db = openDatabase();

  try {
    const recordPayment = db.transaction(() => {
      const booking = db.prepare(`
        SELECT * FROM prebookings WHERE razorpay_order_id = ?
      `).get(orderId);

      if (!booking) {
        throw new Error("No booking exists for this Razorpay order.");
      }

      if (
        booking.amount_minor !== amount ||
        booking.currency !== currency
      ) {
        throw new Error("Payment does not match the stored booking.");
      }

      if (booking.razorpay_payment_id) {
        if (booking.razorpay_payment_id !== paymentId) {
          throw new Error("A different payment is already recorded.");
        }
      } else {
        const duplicate = db.prepare(`
          SELECT id FROM prebookings WHERE razorpay_payment_id = ?
        `).get(paymentId);

        if (duplicate) {
          throw new Error("This payment is already linked to another booking.");
        }

        db.prepare(`
          UPDATE prebookings
          SET razorpay_payment_id = ?,
              payment_status = 'captured',
              booking_status = 'payment_received_pending_confirmation',
              paid_at = CURRENT_TIMESTAMP,
              updated_at = CURRENT_TIMESTAMP
          WHERE razorpay_order_id = ?
        `).run(paymentId, orderId);
      }

      return {
        bookingReference: booking.booking_reference,
        orderId,
        paymentId,
        bookingStatus: "payment_received_pending_confirmation",
        paymentStatus: "captured",
        advanceCreditStatus: "unapplied",
      };
    });

    return recordPayment();
  } finally {
    db.close();
  }
}


function processCapturedWebhook({
  eventId,
  eventType,
  orderId,
  paymentId,
  amount,
  currency,
  productSlug,
  productName,
  quantity,
}) {
  if (
    typeof eventId !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(eventId) ||
    typeof eventType !== "string" ||
    !["payment.captured", "order.paid"].includes(eventType)
  ) {
    throw new Error("Invalid Razorpay webhook event details.");
  }

  const db = openDatabase();

  try {
    const processEvent = db.transaction(() => {
      const inserted = db.prepare(`
        INSERT OR IGNORE INTO razorpay_webhook_events (
          event_id, event_type
        ) VALUES (?, ?)
      `).run(eventId, eventType);

      if (inserted.changes === 0) {
        return { duplicate: true };
      }

      const booking = db.prepare(`
        SELECT * FROM prebookings WHERE razorpay_order_id = ?
      `).get(orderId);

      if (!booking) {
        throw new Error("No booking exists for this Razorpay order.");
      }

      if (
        booking.amount_minor !== amount ||
        booking.currency !== currency ||
        booking.product_slug !== productSlug ||
        booking.product_name !== productName ||
        booking.quantity !== quantity
      ) {
        throw new Error("Webhook payment does not match the stored booking.");
      }

      if (booking.razorpay_payment_id &&
          booking.razorpay_payment_id !== paymentId) {
        throw new Error("A different payment is already recorded.");
      }

      const duplicatePayment = db.prepare(`
        SELECT id FROM prebookings
        WHERE razorpay_payment_id = ? AND razorpay_order_id <> ?
      `).get(paymentId, orderId);

      if (duplicatePayment) {
        throw new Error("This payment is already linked to another booking.");
      }

      db.prepare(`
        UPDATE prebookings
        SET razorpay_payment_id = ?,
            payment_status = 'captured',
            booking_status = 'payment_received_pending_confirmation',
            paid_at = COALESCE(paid_at, CURRENT_TIMESTAMP),
            updated_at = CURRENT_TIMESTAMP
        WHERE razorpay_order_id = ?
      `).run(paymentId, orderId);

      db.prepare(`
        UPDATE razorpay_webhook_events
        SET processed_at = CURRENT_TIMESTAMP
        WHERE event_id = ?
      `).run(eventId);

      return {
        duplicate: false,
        bookingReference: booking.booking_reference,
        orderId,
        paymentId,
        bookingStatus: "payment_received_pending_confirmation",
        paymentStatus: "captured",
        advanceCreditStatus: "unapplied",
      };
    });

    return processEvent();
  } finally {
    db.close();
  }
}

function claimInvoiceEmail(bookingReference) {
  const db = openDatabase();
  const claimToken = crypto.randomBytes(32).toString("hex");
  try {
    const result = db.prepare(`
      UPDATE prebookings
      SET invoice_email_claimed_at = CURRENT_TIMESTAMP,
          invoice_email_claim_token = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE booking_reference = ?
        AND product_slug = 'electron'
        AND payment_status = 'captured'
        AND invoice_email_sent_at IS NULL
        AND (
          invoice_email_claimed_at IS NULL OR
          invoice_email_claimed_at < datetime('now', '-30 minutes')
        )
    `).run(claimToken, bookingReference);
    return result.changes === 1 ? claimToken : null;
  } finally {
    db.close();
  }
}

function isInvoiceEmailClaimCurrent(bookingReference, claimToken) {
  if (typeof claimToken !== "string" || !/^[a-f0-9]{64}$/.test(claimToken)) {
    return false;
  }

  const db = openDatabase();
  try {
    return Boolean(db.prepare(`
      SELECT 1
      FROM prebookings
      WHERE booking_reference = ?
        AND invoice_email_claim_token = ?
        AND invoice_email_sent_at IS NULL
    `).get(bookingReference, claimToken));
  } finally {
    db.close();
  }
}

function markInvoiceEmailSent(bookingReference, claimToken) {
  if (typeof claimToken !== "string" || !/^[a-f0-9]{64}$/.test(claimToken)) {
    return false;
  }

  const db = openDatabase();
  try {
    const result = db.prepare(`
      UPDATE prebookings
      SET invoice_email_sent_at = CURRENT_TIMESTAMP,
          invoice_email_claimed_at = NULL,
          invoice_email_claim_token = NULL,
          updated_at = CURRENT_TIMESTAMP
      WHERE booking_reference = ?
        AND invoice_email_claim_token = ?
        AND invoice_email_sent_at IS NULL
    `).run(bookingReference, claimToken);
    return result.changes === 1;
  } finally {
    db.close();
  }
}

function releaseInvoiceEmailClaim(bookingReference, claimToken) {
  if (typeof claimToken !== "string" || !/^[a-f0-9]{64}$/.test(claimToken)) {
    return false;
  }

  const db = openDatabase();
  try {
    const result = db.prepare(`
      UPDATE prebookings
      SET invoice_email_claimed_at = NULL,
          invoice_email_claim_token = NULL,
          updated_at = CURRENT_TIMESTAMP
      WHERE booking_reference = ?
        AND invoice_email_claim_token = ?
        AND invoice_email_sent_at IS NULL
    `).run(bookingReference, claimToken);
    return result.changes === 1;
  } finally {
    db.close();
  }
}

function getOrCreateInvoiceReference(bookingReference) {
  const db = openDatabase();

  try {
    return db.transaction(() => {
      const booking = db.prepare(`
        SELECT invoice_reference AS invoiceReference
        FROM prebookings
        WHERE booking_reference = ?
      `).get(bookingReference);

      if (!booking) throw new Error("Booking not found.");
      if (booking.invoiceReference) return booking.invoiceReference;

      const counter = db.prepare(`
        SELECT next_number AS nextNumber
        FROM invoice_counters
        WHERE id = 1
      `).get();

      const invoiceReference = "INV-" + String(counter.nextNumber).padStart(6, "0");

      db.prepare(`
        UPDATE invoice_counters SET next_number = next_number + 1 WHERE id = 1
      `).run();

      db.prepare(`
        UPDATE prebookings
        SET invoice_reference = ?, updated_at = CURRENT_TIMESTAMP
        WHERE booking_reference = ? AND invoice_reference IS NULL
      `).run(invoiceReference, bookingReference);

      return db.prepare(`
        SELECT invoice_reference FROM prebookings WHERE booking_reference = ?
      `).get(bookingReference).invoice_reference;
    })();
  } finally {
    db.close();
  }
}

module.exports = {
  openDatabase,
  createBookingReference,
  claimCheckoutRequest,
  releaseCheckoutRequest,
  createPendingBooking,
  getBookingByOrderId,
  getBookingByReference,
  getOrCreateInvoiceReference,
  claimInvoiceEmail,
  isInvoiceEmailClaimCurrent,
  markInvoiceEmailSent,
  releaseInvoiceEmailClaim,
  recordCapturedPayment,
  processCapturedWebhook,
};
