"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const Database = require("better-sqlite3");

const BUCKET = "atomo-production-backups-070865954834";
const REGION = "ap-south-1";
const PREFIX = "atomo/production/daily";

const EXPECTED = {
  prebookings: ["prebookings", "invoice_counters", "checkout_requests"],
  "rate-limits": ["security_rate_limits"],
};

function aws(args) {
  const r = spawnSync("/usr/local/bin/aws", args, {
    encoding: "utf8",
    timeout: 120000,
    maxBuffer: 1024 * 1024,
  });
  if (r.error || r.status !== 0) {
    throw new Error(`AWS CLI failed (exit ${r.status ?? "unknown"}).`);
  }
  return r.stdout;
}

function latestBackup(objects, name) {
  const prefix = `${PREFIX}/${name}-`;
  return objects
    .filter(x => x.Key.startsWith(prefix) && x.Key.endsWith(".sqlite"))
    .sort((a, b) => new Date(b.LastModified) - new Date(a.LastModified))[0];
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), "atomo-prod-recovery-"));

try {
  fs.chmodSync(work, 0o700);

  const listing = JSON.parse(aws([
    "s3api", "list-objects-v2", "--bucket", BUCKET,
    "--prefix", `${PREFIX}/`, "--region", REGION, "--output", "json",
  ]));

  for (const [name, expectedTables] of Object.entries(EXPECTED)) {
    const selected = latestBackup(listing.Contents || [], name);
    if (!selected) throw new Error(`No ${name} backup found.`);

    const local = path.join(work, `${name}.sqlite`);
    aws([
      "s3", "cp", `s3://${BUCKET}/${selected.Key}`, local,
      "--region", REGION, "--only-show-errors",
    ]);

    const db = new Database(local, { readonly: true, fileMustExist: true });
    try {
      if (db.pragma("integrity_check", { simple: true }) !== "ok") {
        throw new Error(`${name} integrity check failed.`);
      }

      const tables = new Set(db.prepare(
        "SELECT name FROM sqlite_master WHERE type='table'"
      ).all().map(row => row.name));

      for (const table of expectedTables) {
        if (!tables.has(table)) {
          throw new Error(`${name} missing required table: ${table}`);
        }
      }
    } finally {
      db.close();
    }

    console.log(`Production recovery verified: ${name}`);
    console.log(`SQLite integrity: ok; required tables: ${expectedTables.join(", ")}`);
  }

  console.log("Production recovery drill PASSED.");
} catch (error) {
  console.error(`Production recovery drill FAILED: ${error.message}`);
  process.exitCode = 1;
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
