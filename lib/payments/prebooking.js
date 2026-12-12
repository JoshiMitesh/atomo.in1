const ADVANCE_PAYMENT_CENTS = 9900;
const CURRENCY = "USD";

function getPrebookingPaymentDetails(quantity = 1) {
  const safeQuantity = Number.isInteger(quantity) && quantity > 0 ? quantity : 1;
  return {
    advancePaymentCentsPerUnit: ADVANCE_PAYMENT_CENTS,
    currency: CURRENCY,
    quantity: safeQuantity,
    totalAdvancePaymentCents: ADVANCE_PAYMENT_CENTS * safeQuantity,
    creditTowardFinalInvoice: true,
  };
}

module.exports = {
  ADVANCE_PAYMENT_CENTS,
  CURRENCY,
  getPrebookingPaymentDetails,
};
