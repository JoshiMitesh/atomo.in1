'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const Database = require('better-sqlite3');

const bucket = process.env.ATOMO_BACKUP_BUCKET;
const prefix = process.env.ATOMO_BACKUP_PREFIX || 'atomo/daily';
const region = process.env.AWS_DEFAULT_REGION || 'ap-south-1';

if (
  !bucket ||
  !/^atomo\/[a-zA-Z0-9][a-zA-Z0-9/_-]{0,100}$/.test(prefix) ||
  prefix.includes('//') ||
  prefix.endsWith('/')
) {
  console.error('Recovery verification requires a valid bucket and an atomo/ backup prefix without a trailing slash.');
  process.exit(1);
}

function aws(args) {
  const result = spawnSync('/usr/local/bin/aws', args, {
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 1024 * 1024,
  });

  if (result.error || result.status !== 0) {
    throw new Error('AWS CLI operation failed (exit ' + (result.status ?? 'unknown') + ').');
  }

  return result.stdout;
}

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomo-recovery-'));
let db;

try {
  fs.chmodSync(workDir, 0o700);

  const listing = JSON.parse(aws([
    's3api', 'list-objects-v2',
    '--bucket', bucket,
    '--prefix', prefix + '/',
    '--region', region,
    '--output', 'json',
  ]));

  const expectedKeyPrefix = prefix + '/prebookings-';
  const candidates = (listing.Contents || [])
    .filter(item =>
      typeof item.Key === 'string' &&
      item.Key.startsWith(expectedKeyPrefix) &&
      item.Key.endsWith('.sqlite')
    )
    .sort((a, b) => new Date(b.LastModified) - new Date(a.LastModified));

  if (!candidates.length) {
    throw new Error('No SQLite backup objects found under the configured prefix.');
  }

  const selected = candidates[0];
  const localFile = path.join(workDir, 'recovered.sqlite');

  aws([
    's3', 'cp',
    's3://' + bucket + '/' + selected.Key,
    localFile,
    '--region', region,
    '--only-show-errors',
  ]);

  db = new Database(localFile, { readonly: true, fileMustExist: true });

  const integrity = db.pragma('integrity_check', { simple: true });
  if (integrity !== 'ok') {
    throw new Error('Recovered SQLite integrity_check failed.');
  }

  const tables = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table'"
  ).all().map(row => row.name);

  if (!tables.includes('prebookings')) {
    throw new Error('Recovered database is missing the prebookings table.');
  }

  console.log('Atomo recovery drill PASSED.');
  console.log('Verified S3 object: s3://' + bucket + '/' + selected.Key);
  console.log('SQLite integrity_check: ok; required table: prebookings.');
} catch (error) {
  console.error('Atomo recovery drill FAILED:', error.message);
  process.exitCode = 1;
} finally {
  if (db) db.close();
  fs.rmSync(workDir, { recursive: true, force: true });
}
