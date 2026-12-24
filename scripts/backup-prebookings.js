#!/usr/bin/env node
"use strict";

// Consistent online backup of a SQLite database, followed by an S3 upload
// and an independent download/integrity verification.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const Database = require("better-sqlite3");

const DB_PATH = process.env.PREBOOKING_DB_PATH ||
  path.join(process.cwd(), ".local-data", "prebookings.sqlite");
const BUCKET = process.env.ATOMO_BACKUP_BUCKET ||
  "atomo-production-backups-070865954834";
const REGION = process.env.AWS_DEFAULT_REGION || "ap-south-1";
const PREFIX = process.env.ATOMO_BACKUP_PREFIX || "atomo/daily";

function runAws(args) {
  const result = spawnSync("aws", args, {
    encoding: "utf8",
    env: process.env,
    timeout: 10 * 60 * 1000,
    maxBuffer: 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    // AWS CLI stderr is deliberately not echoed: it can contain operational
    // details. The exit status is sufficient for the service journal.
    throw new Error(`AWS CLI command failed (exit ${result.status ?? "unknown"}).`);
  }
  return result.stdout;
}

function assertIntegrity(file) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const result = db.pragma("integrity_check", { simple: true });
    if (result !== "ok") throw new Error("SQLite integrity check failed.");
  } finally {
    db.close();
  }
}

async function main() {
  if (!fs.existsSync(DB_PATH)) throw new Error("Prebooking database file not found.");
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(BUCKET)) {
    throw new Error("Invalid backup bucket configuration.");
  }
  // Keep backups inside the dedicated atomo/ bucket namespace. This allows
  // isolated verification runs without writing into the daily production path.
  if (
    !/^atomo\/[a-zA-Z0-9][a-zA-Z0-9/_-]{0,100}$/.test(PREFIX) ||
    PREFIX.includes("//") ||
    PREFIX.endsWith("/")
  ) {
    throw new Error("Invalid backup prefix configuration.");
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "atomo-db-backup-"));
  try {
    fs.chmodSync(workDir, 0o700);
    const backupPath = path.join(workDir, "prebookings.sqlite");
    const verifyPath = path.join(workDir, "verify.sqlite");

    const source = new Database(DB_PATH, {
      readonly: true,
      fileMustExist: true,
      timeout: 30000,
    });
    try {
      const integrity = source.pragma("integrity_check", { simple: true });
      if (integrity !== "ok") throw new Error("SQLite source database integrity check failed.");
      await source.backup(backupPath);
    } finally {
      source.close();
    }

    fs.chmodSync(backupPath, 0o600);
    assertIntegrity(backupPath);

    const stat = fs.statSync(backupPath);
    if (!stat.size) throw new Error("SQLite backup is empty.");

    const timestamp = new Date().toISOString()
      .replace(/[-:.]/g, "")
      .replace("T", "-");
    const key = `${PREFIX}/prebookings-${timestamp}.sqlite`;
    const s3Uri = `s3://${BUCKET}/${key}`;

    runAws([
      "s3", "cp", backupPath, s3Uri,
      "--region", REGION,
      "--sse", "AES256",
      "--only-show-errors",
    ]);

    const head = JSON.parse(runAws([
      "s3api", "head-object",
      "--bucket", BUCKET,
      "--key", key,
      "--region", REGION,
      "--output", "json",
    ]));
    if (Number(head.ContentLength) !== stat.size) {
      throw new Error("Uploaded S3 object size does not match the local backup.");
    }
    if (head.ServerSideEncryption !== "AES256") {
      throw new Error("Uploaded S3 object is not using expected SSE-S3 encryption.");
    }

    runAws([
      "s3", "cp", s3Uri, verifyPath,
      "--region", REGION,
      "--only-show-errors",
    ]);
    fs.chmodSync(verifyPath, 0o600);
    if (fs.statSync(verifyPath).size !== stat.size) {
      throw new Error("Downloaded S3 backup size does not match.");
    }
    assertIntegrity(verifyPath);

    // Do not log booking/customer data, object contents, or credentials.
    process.stdout.write(
      `Atomo SQLite backup verified: s3://${BUCKET}/${key} (${stat.size} bytes).\\n`
    );
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  process.stderr.write(`Atomo SQLite backup FAILED: ${error.message}\\n`);
  process.exitCode = 1;
});
