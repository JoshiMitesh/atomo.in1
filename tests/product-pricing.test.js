import { describe, expect, it } from "vitest";

const { getElectronPricing } = require("../lib/payments/product-pricing");

describe("Electron product pricing", () => {
  it("calculates the standard price without a coupon", () => {
    const pricing = getElectronPricing("", 1);

    expect(pricing.productUnitPriceMinor).toBe(99900);
    expect(pricing.discountTotalMinor).toBe(0);
    expect(pricing.discountedUnitPriceMinor).toBe(99900);
    expect(pricing.advanceTotalMinor).toBe(9900);
    expect(pricing.balanceTotalMinor).toBe(90000);
  });

  it("applies CES27 as a 20 percent product discount", () => {
    const pricing = getElectronPricing("ces27", 1);

    expect(pricing.couponCode).toBe("CES27");
    expect(pricing.discountPercent).toBe(20);
    expect(pricing.discountUnitMinor).toBe(19980);
    expect(pricing.discountedUnitPriceMinor).toBe(79920);
    expect(pricing.advanceTotalMinor).toBe(9900);
    expect(pricing.balanceTotalMinor).toBe(70020);
  });

  it("calculates totals correctly for multiple devices", () => {
    const pricing = getElectronPricing("CES27", 3);

    expect(pricing.productTotalMinor).toBe(299700);
    expect(pricing.discountTotalMinor).toBe(59940);
    expect(pricing.discountedTotalMinor).toBe(239760);
    expect(pricing.advanceTotalMinor).toBe(29700);
    expect(pricing.balanceTotalMinor).toBe(210060);
  });

  it("rejects unsupported coupon codes", () => {
    expect(() => getElectronPricing("SAVE50", 1)).toThrow(
      "Invalid coupon code."
    );
  });

  it("rejects invalid quantities", () => {
    expect(() => getElectronPricing("CES27", 0)).toThrow(
      "Quantity must be between 1 and 99."
    );
  });
});
