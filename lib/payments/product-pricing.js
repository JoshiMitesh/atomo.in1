const ELECTRON_UNIT_PRICE_MINOR = 99900;
const ADVANCE_PER_UNIT_MINOR = 9900;
const COUPON_CODE = "CES27";
const COUPON_DISCOUNT_PERCENT = 20;

function getElectronPricing(couponInput = "", quantity = 1) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    throw new Error("Quantity must be between 1 and 99.");
  }

  const couponCode = String(couponInput || "").trim().toUpperCase();

  if (couponCode && couponCode !== COUPON_CODE) {
    throw new Error("Invalid coupon code. Please check the code and try again.");
  }

  const discountPercent = couponCode ? COUPON_DISCOUNT_PERCENT : 0;
  const discountPerUnitMinor = Math.round(
    ELECTRON_UNIT_PRICE_MINOR * discountPercent / 100
  );
  const discountedUnitPriceMinor =
    ELECTRON_UNIT_PRICE_MINOR - discountPerUnitMinor;
  const balancePerUnitMinor =
    discountedUnitPriceMinor - ADVANCE_PER_UNIT_MINOR;

  return {
    productSlug: "electron",
    currency: "USD",
    quantity,
    productUnitPriceMinor: ELECTRON_UNIT_PRICE_MINOR,
    couponCode: couponCode || null,
    discountPercent,
    discountUnitMinor: discountPerUnitMinor,
    discountedUnitPriceMinor,
    advanceUnitMinor: ADVANCE_PER_UNIT_MINOR,
    balanceUnitMinor: balancePerUnitMinor,
    productTotalMinor: ELECTRON_UNIT_PRICE_MINOR * quantity,
    discountTotalMinor: discountPerUnitMinor * quantity,
    discountedTotalMinor: discountedUnitPriceMinor * quantity,
    advanceTotalMinor: ADVANCE_PER_UNIT_MINOR * quantity,
    balanceTotalMinor: balancePerUnitMinor * quantity,
  };
}

module.exports = {
  ELECTRON_UNIT_PRICE_MINOR,
  ADVANCE_PER_UNIT_MINOR,
  COUPON_CODE,
  COUPON_DISCOUNT_PERCENT,
  getElectronPricing,
};
