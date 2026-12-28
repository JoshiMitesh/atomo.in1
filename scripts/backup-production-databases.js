#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const Database = require("better-sqlite3");

const ROOT = "/var/www/atomo/.local-data/production";
const BUCKET = "atomo-production-backups-070865954834";
const REGION = "ap-south-1";
const PREFIX = "atomo/production/daily";

const DATABASES = [
  {
    name: "prebookings",
    file: path.join(ROOT, "prebookings.sqlite"),
  },
  {
    name: "rate-limits",
    file: path.join(ROOT, "rate-limits/rate-limits.sqlite"),
  },
];

function aws(args) {
  const result = spawnSync("aws", args, {
    encoding: "utf8",
    env: process.env,
    timeout: 600000,
    maxBuffer: 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`AWS CLI failed (exit ${result.status ?? "unknown"}).`);
  }
  return result.stdout;
}

function verify(file) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    if (db.pragma("integrity_check", { simple: true }) !== "ok") {
      throw new Error("SQLite integrity check failed.");
    }
  } finally {
    db.close();
  }
}

async function main() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "atomo-production-backup-"));
  try {
    fs.chmodSync(work, 0o700);
    const timestamp = new Date().toISOString()
      .replace(/[-:.]/g, "").replace("T", "-");

    for (const item of DATABASES) {
      if (!fs.existsSync(item.file)) {
        throw new Error(`${item.name} database is missing.`);
      }

      const backup = path.join(work, `${item.name}.sqlite`);
      const downloaded = path.join(work, `${item.name}-verify.sqlite`);

      const source = new Database(item.file, {
        readonly: true,
        fileMustExist: true,
        timeout: 30000,
      });

      try {
        if (source.pragma("integrity_check", { simple: true }) !== "ok") {
          throw new Error(`${item.name} source integrity check failed.`);
        }
        await source.backup(backup);
      } finally {
        source.close();
      }

      fs.chmodSync(backup, 0o600);
      verify(backup);

      const size = fs.statSync(backup).size;
      if (!size) throw new Error(`${item.name} backup is empty.`);

      const key = `${PREFIX}/${item.name}-${timestamp}.sqlite`;
      const uri = `s3://${BUCKET}/${key}`;

      aws(["s3", "cp", backup, uri, "--region", REGION,
        "--sse", "AES256", "--only-show-errors"]);

      const head = JSON.parse(aws([
        "s3api", "head-object", "--bucket", BUCKET,
        "--key", key, "--region", REGION, "--output", "json",
      ]));

      if (Number(head.ContentLength) !== size ||
          head.ServerSideEncryption !== "AES256") {
        throw new Error(`${item.name} S3 verification failed.`);
      }

      aws(["s3", "cp", uri, downloaded, "--region", REGION,
        "--only-show-errors"]);

      fs.chmodSync(downloaded, 0o600);
      if (fs.statSync(downloaded).size !== size) {
        throw new Error(`${item.name} downloaded size mismatch.`);
      }
      verify(downloaded);

      process.stdout.write(
        `Verified production backup: ${item.name} (${size} bytes).\n`
      );
    }

    process.stdout.write("Production database backup completed successfully.\n");
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  process.stderr.write(`Production database backup FAILED: ${error.message}\n`);
  process.exitCode = 1;
});
