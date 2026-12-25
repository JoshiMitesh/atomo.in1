import { describe, expect, it, vi } from "vitest";
const { createHttpsRedirect } = require("../lib/security/https-redirect");

function request({ secure = false, path = "/", originalUrl = path } = {}) {
  return { secure, path, originalUrl, url: originalUrl };
}

function response() {
  return {
    redirect: vi.fn(),
  };
}

describe("production HTTPS redirect", () => {
  const middleware = createHttpsRedirect({
    canonicalOrigin: "https://staging.atomo.in",
  });

  it("redirects direct HTTP requests even when no forwarded-proto header exists", () => {
    const req = request({ path: "/products/electron/prebook", originalUrl: "/products/electron/prebook?coupon=CES27" });
    const res = response();
    const next = vi.fn();

    middleware(req, res, next);

    expect(res.redirect).toHaveBeenCalledWith(
      308,
      "https://staging.atomo.in/products/electron/prebook?coupon=CES27",
    );
    expect(next).not.toHaveBeenCalled();
  });

  it("allows requests whose trusted proxy reports HTTPS", () => {
    const next = vi.fn();
    middleware(request({ secure: true }), response(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it("exempts the load-balancer health-check path", () => {
    const next = vi.fn();
    middleware(request({ path: "/health" }), response(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it("rejects a non-HTTPS canonical origin", () => {
    expect(() => createHttpsRedirect({
      canonicalOrigin: "http://staging.atomo.in",
    })).toThrow("Canonical origin must be an HTTPS origin");
  });
});
