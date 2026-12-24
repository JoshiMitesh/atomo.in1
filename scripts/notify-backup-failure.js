'use strict';

const { spawnSync } = require('node:child_process');
const region = process.env.AWS_DEFAULT_REGION || 'ap-south-1';
const secretId = 'atomo/backup-alerts';

const secretResult = spawnSync('/usr/local/bin/aws', [
  'secretsmanager', 'get-secret-value',
  '--secret-id', secretId,
  '--query', 'SecretString',
  '--output', 'text',
  '--region', region
], { encoding: 'utf8', timeout: 30000 });

if (secretResult.status !== 0) {
  console.error('Backup failure alert could not retrieve its SNS configuration from Secrets Manager:', (secretResult.stderr || '').trim());
  process.exit(secretResult.status || 1);
}

const topicArn = (secretResult.stdout || '').trim();
if (!/^arn:aws:sns:[a-z0-9-]+:\d{12}:[A-Za-z0-9_-]+$/.test(topicArn)) {
  console.error('Backup failure alert skipped: SNS topic ARN in Secrets Manager is missing or invalid.');
  process.exit(1);
}

const message = [
  'Atomo production SQLite backup FAILED.',
  'Host: ' + require('node:os').hostname(),
  'Service: atomo-backup.service',
  'Check: sudo journalctl -u atomo-backup.service --no-pager',
  'No booking data or credentials are included in this notification.'
].join('\\n');

const result = spawnSync('/usr/local/bin/aws', [
  'sns', 'publish',
  '--topic-arn', topicArn,
  '--subject', 'Atomo production backup FAILED',
  '--message', message,
  '--region', region
], { encoding: 'utf8', timeout: 30000 });

if (result.status !== 0) {
  console.error('SNS backup failure notification failed:', (result.stderr || '').trim());
  process.exit(result.status || 1);
}
console.log('Atomo backup failure notification sent to SNS.');
