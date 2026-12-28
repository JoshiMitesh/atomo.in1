# Production EC2 domain cutover

This procedure prepares the already-running production Express service on the
new EC2 instance for the final operator-controlled DNS cutover.

## Current application architecture

- The production service is managed by `atomo-production.service`.
- It starts `scripts/start-production.js`, which loads the
  `atomo/production` secret from AWS Secrets Manager before starting Express.
- The production service listens on `127.0.0.1:3001`.
- The unified admin is part of the same Express app:
  - `/admin/login`
  - `/admin`
- Public blogs are served at `/resources/blogs`; `/blogs` is a static
  content/data path and is not the public listing page.
- Staging remains on port 3000 and the staging Apache virtual host is not
  replaced by this procedure.

## Before the DNS cutover

1. Keep the current staging virtual host and port 3000 service running.
2. Confirm `atomo-production.service` is active and its working directory is
   the intended release.
3. Confirm the production application health endpoint:
   `curl -fsS -H 'Host: atomo.in' -H 'X-Forwarded-Proto: https' http://127.0.0.1:3001/health`
4. Ensure the EC2 security group permits inbound TCP 80 and 443.
5. Ensure Certbot and the Apache modules used by the installer are installed.
6. Choose the certificate notification email address.

## Operator-controlled DNS cutover

When ready, the operator updates the A records for both `atomo.in` and
`www.atomo.in` to the public IPv4 address of this EC2 instance. This repository
does not contain credentials or automation to modify DNS.

Wait for DNS propagation. The installer checks that both names resolve to this
instance before it changes Apache configuration or requests a certificate.

## Configure production Apache and TLS

From the deployed repository checkout at the same commit as this script, run:

```bash
sudo CERTBOT_EMAIL='your-operations-email@example.com' \
  bash scripts/configure-production-apache.sh
```

The script:

- Reads the current EC2 public IPv4 through IMDSv2.
- Refuses to proceed unless both production DNS names resolve to that IP.
- Checks the existing production Node service on port 3001.
- Leaves the staging vhost and port 3000 service untouched.
- Enables the Apache proxy, SSL, headers, rewrite and alias modules.
- Installs a temporary HTTP vhost for ACME validation.
- Obtains a certificate for both production names using Certbot webroot.
- Installs HTTP-to-HTTPS and HTTPS reverse-proxy vhosts to port 3001.
- Runs Apache configuration validation and reloads Apache.
- Checks local HTTPS and the public homepage, News, Blogs and admin login.

It never edits DNS, changes application secrets, or modifies database/upload
storage. If DNS does not yet point to this EC2, the script exits before changing
Apache configuration.

## After cutover

Verify manually:

- Admin login and dashboard at `https://atomo.in/admin/login`.
- News and blog publishing, including uploaded image display.
- Electron prebooking flow and server-side pricing.
- Proton and Neutron remain Coming Soon and cannot be prebooked.
- Razorpay live configuration and webhook delivery only after explicit launch
  approval. Do not create an accidental customer charge.
- Database and upload persistence after an application restart.

Keep the previous release and rollback service configuration until these checks
are complete. Do not remove production data, uploads, SQLite databases, AWS
secrets, or backup/restore tooling during release cleanup.
