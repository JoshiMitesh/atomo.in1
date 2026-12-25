const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

// Unit tests stay isolated and fast. Production uses SQLite so limits survive
// process restarts and are shared by workers on the same EC2 instance.
const memoryStore = new Map();

function getPersistentDatabasePath() {
  return process.env.RATE_LIMIT_DB_PATH ||
    path.join(process.cwd(), ".local-data", "rate-limits", "rate-limits.sqlite");
}

function withPersistentStore(callback) {
  const dbPath = getPersistentDatabasePath();
  const directory = path.dirname(dbPath);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(directory, 0o700); } catch {}

  const db = new Database(dbPath);
  try { fs.chmodSync(dbPath, 0o600); } catch {}
  try {
    db.pragma("journal_mode = WAL");
    db.pragma("busy_timeout = 5000");
    db.exec(`
      CREATE TABLE IF NOT EXISTS security_rate_limits (
        key_hash TEXT PRIMARY KEY,
        request_count INTEGER NOT NULL CHECK(request_count >= 1),
        reset_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_security_rate_limits_reset
        ON security_rate_limits(reset_at);
    `);
    return callback(db);
  } finally {
    db.close();
  }
}

function rateLimit({ key, limit = 5, windowMs = 60000 }) {
  if (typeof key !== "string" || !key || !Number.isInteger(limit) || limit < 1 ||
      !Number.isInteger(windowMs) || windowMs < 1) {
    throw new Error("Invalid rate limit configuration.");
  }

  const now = Date.now();

  if (process.env.NODE_ENV === "test" &&
      process.env.RATE_LIMIT_PERSISTENT_TEST !== "1") {
    const entry = memoryStore.get(key);
    if (!entry || now >= entry.resetAt) {
      const resetAt = now + windowMs;
      memoryStore.set(key, { count: 1, resetAt });
      return { success: true, limit, remaining: limit - 1, resetAt };
    }
    if (entry.count >= limit) {
      return { success: false, limit, remaining: 0, resetAt: entry.resetAt };
    }
    entry.count += 1;
    memoryStore.set(key, entry);
    return { success: true, limit, remaining: limit - entry.count, resetAt: entry.resetAt };
  }

  // Hash caller identifiers before persistence; raw IPs/route keys are not
  // written to the database. BEGIN IMMEDIATE prevents concurrent workers
  // from racing the read/increment sequence.
  const keyHash = crypto.createHash("sha256").update(key, "utf8").digest("hex");
  return withPersistentStore((db) => {
    const consumeLimit = db.transaction(() => {
      db.prepare("DELETE FROM security_rate_limits WHERE reset_at <= ?").run(now);

      const entry = db.prepare(
        "SELECT request_count AS count, reset_at AS resetAt FROM security_rate_limits WHERE key_hash = ?"
      ).get(keyHash);

      if (!entry || now >= entry.resetAt) {
        const resetAt = now + windowMs;
        db.prepare(`
          INSERT INTO security_rate_limits (key_hash, request_count, reset_at)
          VALUES (?, 1, ?)
          ON CONFLICT(key_hash) DO UPDATE SET request_count = 1, reset_at = excluded.reset_at
        `).run(keyHash, resetAt);
        return { success: true, limit, remaining: limit - 1, resetAt };
      }

      if (entry.count >= limit) {
        return { success: false, limit, remaining: 0, resetAt: entry.resetAt };
      }

      const count = entry.count + 1;
      db.prepare("UPDATE security_rate_limits SET request_count = ? WHERE key_hash = ?")
        .run(count, keyHash);

      return { success: true, limit, remaining: limit - count, resetAt: entry.resetAt };
    });

    return consumeLimit.immediate();
  });
}

function clearRateLimitStore() {
  memoryStore.clear();
  if (process.env.NODE_ENV === "test" &&
      process.env.RATE_LIMIT_PERSISTENT_TEST !== "1") return;
  withPersistentStore((db) => {
    db.prepare("DELETE FROM security_rate_limits").run();
  });
}

module.exports = { rateLimit, clearRateLimitStore };
