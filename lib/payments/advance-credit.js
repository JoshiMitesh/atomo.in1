const { openDatabase } = require("./booking-store");

function ensureAllocationTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS advance_credit_allocations (
      booking_reference TEXT PRIMARY KEY
        REFERENCES prebookings(booking_reference) ON DELETE RESTRICT,
      final_invoice_reference TEXT NOT NULL UNIQUE,
      amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
      currency TEXT NOT NULL CHECK(currency = 'USD'),
      allocated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function allocateAdvanceCredit({ bookingReference, finalInvoiceReference }) {
  const reference = String(bookingReference || "").trim();
  const invoiceReference = String(finalInvoiceReference || "").trim();

  if (!/^ATM-[A-F0-9]{12}$/.test(reference)) {
    throw new Error("A valid booking reference is required.");
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/.test(invoiceReference)) {
    throw new Error("Enter a valid final invoice reference (1–64 letters, numbers, or . _ / -).");
  }

  const db = openDatabase();
  try {
    ensureAllocationTable(db);
    return db.transaction(() => {
      const booking = db.prepare(`
        SELECT booking_reference AS bookingReference,
               product_slug AS productSlug,
               payment_status AS paymentStatus,
               amount_minor AS advanceAmount,
               currency,
               quantity,
               product_unit_price_minor AS productUnitPriceMinor,
               discounted_unit_price_minor AS discountedUnitPriceMinor,
               advance_credit_status AS advanceCreditStatus,
               amount_credited_minor AS amountCredited
        FROM prebookings
        WHERE booking_reference = ?
      `).get(reference);

      if (!booking) throw new Error("Booking not found.");
      if (booking.productSlug !== "electron") {
        throw new Error("Advance credit allocation is only supported for Electron.");
      }
      if (booking.paymentStatus !== "captured") {
        throw new Error("Only captured advance payments can be allocated.");
      }
      if (booking.currency !== "USD" || !Number.isSafeInteger(booking.advanceAmount) ||
          booking.advanceAmount <= 0) {
        throw new Error("The booking has an invalid advance payment amount or currency.");
      }

      const productUnitPrice = booking.discountedUnitPriceMinor ??
        booking.productUnitPriceMinor;
      if (!Number.isSafeInteger(productUnitPrice) || productUnitPrice <= 0) {
        throw new Error("The booking has no valid product pricing snapshot.");
      }
      const finalTotal = productUnitPrice * booking.quantity;
      if (!Number.isSafeInteger(finalTotal) || booking.advanceAmount > finalTotal) {
        throw new Error("The advance amount exceeds the final product total.");
      }

      const existing = db.prepare(`
        SELECT final_invoice_reference AS finalInvoiceReference,
               amount_minor AS amount,
               currency,
               allocated_at AS allocatedAt
        FROM advance_credit_allocations
        WHERE booking_reference = ?
      `).get(reference);

      if (existing) {
        if (existing.finalInvoiceReference !== invoiceReference) {
          throw new Error("This advance has already been allocated to a different final invoice.");
        }
        if (booking.advanceCreditStatus !== "applied" ||
            booking.amountCredited !== existing.amount) {
          throw new Error("Stored credit allocation is inconsistent; manual review is required.");
        }
        return { ...existing, bookingReference: reference, duplicate: true,
          remainingBalance: finalTotal - existing.amount };
      }

      if (booking.advanceCreditStatus !== "unapplied" || booking.amountCredited !== 0) {
        throw new Error("Booking credit status is not unapplied; manual review is required.");
      }

      db.prepare(`
        INSERT INTO advance_credit_allocations (
          booking_reference, final_invoice_reference, amount_minor, currency
        ) VALUES (?, ?, ?, ?)
      `).run(reference, invoiceReference, booking.advanceAmount, booking.currency);

      const updated = db.prepare(`
        UPDATE prebookings
        SET advance_credit_status = 'applied',
            amount_credited_minor = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE booking_reference = ?
          AND payment_status = 'captured'
          AND advance_credit_status = 'unapplied'
      `).run(booking.advanceAmount, reference);

      if (updated.changes !== 1) {
        throw new Error("Booking credit status changed; allocation was not applied.");
      }

      const allocation = db.prepare(`
        SELECT final_invoice_reference AS finalInvoiceReference,
               amount_minor AS amount,
               currency,
               allocated_at AS allocatedAt
        FROM advance_credit_allocations
        WHERE booking_reference = ?
      `).get(reference);

      return { ...allocation, bookingReference: reference, duplicate: false,
        remainingBalance: finalTotal - booking.advanceAmount };
    })();
  } finally {
    db.close();
  }
}

function getAdvanceCreditAllocation(bookingReference) {
  const db = openDatabase();
  try {
    ensureAllocationTable(db);
    return db.prepare(`
      SELECT booking_reference AS bookingReference,
             final_invoice_reference AS finalInvoiceReference,
             amount_minor AS amount,
             currency,
             allocated_at AS allocatedAt
      FROM advance_credit_allocations
      WHERE booking_reference = ?
    `).get(bookingReference) || null;
  } finally {
    db.close();
  }
}

module.exports = { allocateAdvanceCredit, getAdvanceCreditAllocation, ensureAllocationTable };
