import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { rateLimit, clearRateLimitStore } from "../lib/security/rate-limit.js";

describe("rateLimit", () => {
  beforeEach(() => {
    clearRateLimitStore();
  });

  it("allows requests within the limit", () => {
    const first = rateLimit({ key: "test-ip", limit: 2, windowMs: 60_000 });
    const second = rateLimit({ key: "test-ip", limit: 2, windowMs: 60_000 });
    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    expect(second.remaining).toBe(0);
  });

  it("blocks requests over the limit", () => {
    rateLimit({ key: "blocked-ip", limit: 1, windowMs: 60_000 });
    const blocked = rateLimit({ key: "blocked-ip", limit: 1, windowMs: 60_000 });
    expect(blocked.success).toBe(false);
  });

  it("persists production limits across independent database connections", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "atomo-rate-limit-"));
    const previous = {
      nodeEnv: process.env.NODE_ENV,
      dbPath: process.env.RATE_LIMIT_DB_PATH,
      persistentTest: process.env.RATE_LIMIT_PERSISTENT_TEST,
    };

    try {
      process.env.NODE_ENV = "production";
      process.env.RATE_LIMIT_DB_PATH = path.join(directory, "limits.sqlite");
      process.env.RATE_LIMIT_PERSISTENT_TEST = "1";

      const first = rateLimit({ key: "persistent-test-ip", limit: 1, windowMs: 60_000 });
      const second = rateLimit({ key: "persistent-test-ip", limit: 1, windowMs: 60_000 });

      expect(first.success).toBe(true);
      expect(second.success).toBe(false);
    } finally {
      if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous.nodeEnv;
      if (previous.dbPath === undefined) delete process.env.RATE_LIMIT_DB_PATH;
      else process.env.RATE_LIMIT_DB_PATH = previous.dbPath;
      if (previous.persistentTest === undefined) delete process.env.RATE_LIMIT_PERSISTENT_TEST;
      else process.env.RATE_LIMIT_PERSISTENT_TEST = previous.persistentTest;
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it("uses a dedicated default database separate from bookings", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "atomo-rate-limit-default-"));
    const previous = {
      cwd: process.cwd(),
      nodeEnv: process.env.NODE_ENV,
      dbPath: process.env.RATE_LIMIT_DB_PATH,
      bookingPath: process.env.PREBOOKING_DB_PATH,
      persistentTest: process.env.RATE_LIMIT_PERSISTENT_TEST,
    };

    try {
      process.chdir(directory);
      process.env.NODE_ENV = "production";
      delete process.env.RATE_LIMIT_DB_PATH;
      delete process.env.PREBOOKING_DB_PATH;
      process.env.RATE_LIMIT_PERSISTENT_TEST = "1";

      const first = rateLimit({ key: "isolated-default-test", limit: 1, windowMs: 60000 });
      const second = rateLimit({ key: "isolated-default-test", limit: 1, windowMs: 60000 });

      expect(first.success).toBe(true);
      expect(second.success).toBe(false);
      expect(fs.existsSync(path.join(directory, ".local-data", "rate-limits", "rate-limits.sqlite"))).toBe(true);
      expect(fs.existsSync(path.join(directory, ".local-data", "prebookings.sqlite"))).toBe(false);
    } finally {
      process.chdir(previous.cwd);

      if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous.nodeEnv;

      if (previous.dbPath === undefined) delete process.env.RATE_LIMIT_DB_PATH;
      else process.env.RATE_LIMIT_DB_PATH = previous.dbPath;

      if (previous.bookingPath === undefined) delete process.env.PREBOOKING_DB_PATH;
      else process.env.PREBOOKING_DB_PATH = previous.bookingPath;

      if (previous.persistentTest === undefined) delete process.env.RATE_LIMIT_PERSISTENT_TEST;
      else process.env.RATE_LIMIT_PERSISTENT_TEST = previous.persistentTest;

      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
