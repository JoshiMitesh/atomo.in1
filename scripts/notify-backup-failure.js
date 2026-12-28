'use strict';

const { spawnSync } = require('node:child_process');
const region = process.env.AWS_DEFAULT_REGION || 'ap-south-1';
const secretId = 'atomo/production';
const topicArnKey = 'ATOMO_BACKUP_SNS_TOPIC_ARN';

const secretResult = spawnSync('/usr/local/bin/aws', [
  'secretsmanager', 'get-secret-value',
  '--secret-id', secretId,
  '--query', 'SecretString',
  '--output', 'text',
  '--region', region
], { encoding: 'utf8', timeout: 30000 });

if (secretResult.status !== 0) {
  console.error('Backup failure alert could not retrieve application configuration from Secrets Manager:', (secretResult.stderr || '').trim());
  process.exit(secretResult.status || 1);
}

let configuration;
try {
  configuration = JSON.parse((secretResult.stdout || '').trim());
} catch {
  console.error('Backup failure alert skipped: atomo/production is not valid JSON.');
  process.exit(1);
}

const topicArn = configuration[topicArnKey];
if (typeof topicArn !== 'string' || !/^arn:aws:sns:[a-z0-9-]+:\d{12}:[A-Za-z0-9_-]+$/.test(topicArn)) {
  console.error('Backup failure alert skipped: ATOMO_BACKUP_SNS_TOPIC_ARN is missing or invalid in atomo/production.');
  process.exit(1);
}

const message = [
  'Atomo production SQLite backup FAILED.',
  'Host: ' + require('node:os').hostname(),
  'Service: atomo-production-backup.service',
  'Check: sudo journalctl -u atomo-production-backup.service --no-pager',
  'No booking data or credentials are included in this notification.'
].join('\n');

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
