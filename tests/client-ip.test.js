import { describe, expect, it } from "vitest";
import { getClientIp } from "../lib/security/client-ip.js";

describe("getClientIp", () => {
  it("uses Express's resolved IP instead of forwarded headers", () => {
    const req = {
      ip: "203.0.113.10",
      socket: { remoteAddress: "127.0.0.1" },
      headers: {
        "x-forwarded-for": "198.51.100.99",
        "x-real-ip": "192.0.2.99",
      },
    };

    expect(getClientIp(req)).toBe("203.0.113.10");
  });

  it("falls back to the socket address when req.ip is unavailable", () => {
    const req = {
      socket: { remoteAddress: "127.0.0.1" },
      headers: { "x-forwarded-for": "198.51.100.99" },
    };

    expect(getClientIp(req)).toBe("127.0.0.1");
  });

  it("returns unknown when no trusted address is available", () => {
    expect(getClientIp({ headers: {
      "x-forwarded-for": "198.51.100.99",
      "x-real-ip": "192.0.2.99",
    } })).toBe("unknown");
  });
});
