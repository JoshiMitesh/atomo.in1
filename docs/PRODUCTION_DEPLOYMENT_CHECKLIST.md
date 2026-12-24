# Atomo Production Deployment Checklist

Status: **HOLD — production deployment is not yet approved**

Last verified development revision: `8da6318` on `develop`.
Development verification reported by the operator: **67/67 automated tests passed (11 files)** and the development checkout scenarios passed.

This checklist is additive. Do not remove, rename, weaken, or replace existing tests or the operator's checkout/payment scenario checklist. Keep the current Vitest suite intact and add regression tests for any future changes.

## 1. Existing checkout and payment scenarios — preserve and re-run

- [ ] Electron is the only product that can be prebooked; Proton and Neutron remain Coming Soon.
- [ ] Server calculates the amount and currency; the browser cannot choose or override the payable amount.
- [ ] Quantity boundaries are enforced (1–99); invalid quantities are rejected.
- [ ] Checkout creates one Razorpay order for a valid request.
- [ ] Double-click/repeated submission does not create duplicate payable orders.
- [ ] Reusing an idempotency key with the same payload replays the original response.
- [ ] Reusing an idempotency key with a different payload returns a conflict.
- [ ] Refresh/retry retains the browser idempotency key and does not create a second order.
- [ ] Matching simultaneous checkout requests from multiple tabs are deduplicated.
- [ ] An uncertain Razorpay order-creation result does not silently release the key and create another payable order.
- [ ] Webhook signature is checked against the exact raw request body.
- [ ] Oversized webhook bodies are rejected; the webhook body limit remains 1 MB.
- [ ] Missing/invalid webhook event IDs and invalid signatures are rejected.
- [ ] Duplicate webhook delivery is acknowledged safely and does not duplicate payment/invoice processing.
- [ ] Only a captured payment matching the saved order, amount, currency, product and quantity is recorded.
- [ ] A payment for another order or a mismatched amount is rejected without changing the booking.
- [ ] A webhook arriving before its local booking exists is not falsely acknowledged as processed; Razorpay retry/reconciliation remains possible.
- [ ] Admin reconciliation requires an authenticated admin and only records a matching captured Razorpay payment.
- [ ] Reconciliation leaves the booking unchanged when there is no captured payment or any order/payment detail mismatches.
- [ ] Invoice delivery/retry does not create duplicate invoices.
- [ ] Admin and checkout errors do not disclose secrets or sensitive provider responses.
- [ ] No refund workflow, refund endpoint, refund UI, or refund database feature is introduced; Atomo does not offer refunds.

Run the full suite before and after deployment:
```bash
npm ci
npm test
```
Expected baseline from the last operator-reported run: 11 test files, 67 tests passing. If the suite has legitimately grown, record the new totals; do not delete tests to match the baseline.

## 2. Critical deployment blockers found in the current branch

- [ ] **Fix and verify the production deployment path before using it.** In the current `scripts/deploy-aws.sh`, the live target runs `scripts/export-live.js`, which starts `server.js` directly. It does not run `scripts/start-production.js` and therefore does not load production credentials from AWS Secrets Manager. The live target exports static HTML rather than starting the full Express API. Confirm the intended live architecture (including checkout/API/webhook routes) and implement a tested deployment path before production.
- [ ] The staging branch of `scripts/deploy-aws.sh` starts `server.js` directly as well, bypassing the Secrets Manager startup wrapper. Do not treat that path as proof of AWS secret loading.
- [ ] Confirm the actual production host, service manager, app directory, reverse proxy and TLS termination from the production environment. Do not infer them from the staging EC2 instance.
- [ ] Confirm that the production service starts with `NODE_ENV=production node scripts/start-production.js` (or an equivalently tested wrapper that loads Secrets Manager before starting `server.js`). Do not launch `server.js` directly in production.
- [ ] Verify that the existing live site architecture supports server-side checkout creation, Razorpay webhook handling, admin APIs and payment reconciliation. A static HTML export alone cannot provide these Express routes.
- [ ] Confirm production DB path and durable storage. Back up the SQLite database and verify restore procedure before deployment.
- [ ] Confirm the service user can write only to the intended database/upload/cache directories and that database files are not exposed as static assets.

## 3. AWS Secrets Manager and IAM

The current startup wrapper reads secret ID `atomo/production`, defaults the region to `ap-south-1`, obtains temporary credentials from the EC2 instance metadata service, validates required values, and only then starts the app.

- [ ] Confirm the production EC2 instance has the intended IAM instance profile attached.
- [ ] Confirm its least-privilege policy allows `secretsmanager:GetSecretValue` only for the intended production secret (and `kms:Decrypt` only if a customer-managed KMS key requires it).
- [ ] Confirm secret `atomo/production` exists in the correct region and contains all required keys: `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`, `ADMIN_USERNAME`, `RAZORPAY_CURRENCY`, `RAZORPAY_ENABLED`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_MODE`, `RAZORPAY_WEBHOOK_SECRET`, `SMTP_FROM`, `SMTP_HOST`, `SMTP_PASS`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`.
- [ ] Verify key values and mode without printing or copying secret values into terminal logs, chat, Git, or deployment output.
- [ ] Verify the Secrets Manager read using the production instance role, without starting the website:
  ```bash
  cd /var/www/atomo
  NODE_ENV=production ATOMO_SECRETS_CHECK_ONLY=1 node scripts/start-production.js
  ```
  Expected result: `Secrets check passed; website was not started.`
- [ ] Confirm `AWS_REGION` or `AWS_DEFAULT_REGION` is correct if the secret is not in `ap-south-1`.
- [ ] Confirm admin session secret is at least 32 characters and admin credentials are unique to production.

## 4. Razorpay production configuration

- [ ] Confirm live Razorpay account activation and the correct live API key pair in Secrets Manager.
- [ ] Set `RAZORPAY_MODE` to the intended live mode and verify `RAZORPAY_ENABLED` is explicitly enabled.
- [ ] Configure the Razorpay webhook to the production HTTPS endpoint `/api/razorpay/webhook`.
- [ ] Configure the same webhook signing secret in Razorpay and Secrets Manager; never use the API key secret as the webhook secret.
- [ ] Subscribe to the payment events handled by the application (including `payment.captured` and `order.paid`).
- [ ] Verify webhook delivery, signature validation and event deduplication with Razorpay's supported test procedure before accepting real orders.
- [ ] Confirm server-side currency and amount match the approved Atomo pricing. Do not change pricing as part of deployment.

## 5. Pre-deployment backup and release

- [ ] Confirm the exact Git commit to deploy; use a reviewed commit on `develop` and an explicit production release decision.
- [ ] Confirm `git status --short` and preserve all operator-owned local files. Never use `git reset --hard`, `git clean -fd`, or broad destructive sync commands on the existing server.
- [ ] Back up the SQLite database, uploads, required local content and service configuration to a protected location; verify backup integrity and restore steps.
- [ ] Confirm disk space, Node.js version, production dependencies, file ownership and permissions.
- [ ] Run `npm ci`, `npm test` and `npm run build` in a clean release checkout.
- [ ] Deploy to a separate release directory or otherwise preserve the previous known-good release for rollback. Do not overwrite the only working copy.
- [ ] Review the exact file sync/delete behavior. The current deploy script uses `rsync --delete`; do not run it against a directory containing unique uploads or other operator-owned data unless exclusions and backups have been verified.
- [ ] Do not change DNS, live traffic routing, or the live host during staging verification.

## 6. Post-deployment smoke checks

- [ ] `/health` returns HTTP 200 from the app and through the production reverse proxy.
- [ ] HTTPS certificate, redirects, canonical URL, static assets and key public pages work.
- [ ] Admin login works; unauthenticated admin APIs return 401.
- [ ] Electron prebooking page works; Proton/Neutron remain unavailable for prebooking.
- [ ] Complete a controlled low-risk live-mode verification only after explicit approval; never create an accidental customer charge.
- [ ] Razorpay webhook reaches the correct service and a matching captured payment updates exactly one booking.
- [ ] Admin reconciliation works for an intentionally recoverable test case and rejects mismatches.
- [ ] Invoice email sends once; retry behavior does not duplicate it.
- [ ] Verify logs contain no secret values, payment credentials or unnecessary customer data.
- [ ] Confirm database, uploads and backups remain durable after service restart.

## 7. Rollback

- [ ] Keep the previous release, database backup and service configuration available until the new release is accepted.
- [ ] If health checks or payment/webhook checks fail, stop new checkout traffic first.
- [ ] Restore the previous application release and service configuration; do not restore an older database over newer valid bookings unless the recovery plan explicitly accounts for them.
- [ ] Reconcile any payments captured during the incident against Razorpay before reopening checkout.
- [ ] Verify health, admin access, webhook processing and booking state after rollback.
- [ ] Record the failed commit, symptoms and recovery actions; fix and re-test on staging before another production attempt.

## 8. Local `.env` retirement

- [ ] First pass the Secrets Manager check-only command in section 3 on the intended production EC2 instance.
- [ ] Confirm the production service is configured to start through `scripts/start-production.js`, not directly through `server.js`.
- [ ] Check whether `.env` is tracked without printing its contents:
  ```bash
  cd /var/www/atomo
  git ls-files --error-unmatch .env >/dev/null 2>&1 && echo ".env is tracked" || echo ".env is not tracked"
  git check-ignore -v .env || true
  ```
- [ ] After the service migration and successful restart, remove only the local root `.env` file if it exists:
  ```bash
  if [ -f .env ]; then rm -- .env; fi
  test ! -e .env && echo "Local .env is absent"
  ```
- [ ] Do not remove `.env.example` or other documentation/templates. Do not run `git rm` unless a tracked `.env` is discovered and its removal is reviewed as a separate repository change.
- [ ] Confirm service restart and health check still pass with no local `.env`.

## Release decision

Production deployment remains **blocked** until section 2 is resolved, Secrets Manager is verified on the actual production instance, backups and rollback are proven, and the preserved scenario checklist plus full automated suite pass.
