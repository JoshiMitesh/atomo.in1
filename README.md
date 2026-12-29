# Atomo Innovation Website

Production website for **Atomo Innovation**: <https://atomo.in/>

Repository: `JoshiMitesh/atomo.in1`  
Primary development branch: `develop`  
Production host: AWS EC2, Ubuntu, Mumbai region (`ap-south-1`)  
Application directory: `/var/www/atomo`  
Node application listener: `127.0.0.1:3000` (Apache handles public HTTP/HTTPS)

---

## Contents

- [Overview](#overview)
- [Technology](#technology)
- [Requirements](#requirements)
- [Local development](#local-development)
- [Commands](#commands)
- [Project structure](#project-structure)
- [Environment and secrets](#environment-and-secrets)
- [Content, blogs, news, and uploads](#content-blogs-news-and-uploads)
- [Prebooking and payments](#prebooking-and-payments)
- [Testing and verification](#testing-and-verification)
- [Production architecture](#production-architecture)
- [Production deployment](#production-deployment)
- [Operations and troubleshooting](#operations-and-troubleshooting)
- [Backups and recovery](#backups-and-recovery)
- [Git workflow](#git-workflow)
- [Security rules](#security-rules)

## Overview

The application serves Atomo's public website, product and solution pages, newsroom and blog content, contact APIs, administration/publisher tools, and Electron prebooking/payment workflows.

The currently prebookable product is **Electron**. Proton and Neutron are presented as coming soon. Keep product availability, prices, payment configuration, and legal/checkout copy consistent across the website and payment code.

Production uses a Node/Express application behind the web server. The application loads production credentials from AWS Secrets Manager at startup. Persistent customer records and publisher data are stored outside Git in the production data directory.

## Technology

- Node.js (CommonJS)
- Express 4
- EJS templates
- Tailwind CSS 4
- SQLite via `better-sqlite3`
- Razorpay payment integration
- Nodemailer SMTP email delivery
- PDFKit for generated documents
- Zod validation
- Vitest tests
- AWS EC2 and AWS Secrets Manager

Exact dependency versions and supported npm commands are defined in `package.json` and `package-lock.json`.

## Requirements

- Node.js compatible with the versions in the deployment environment.
- npm.
- Git.
- Internet access for dependency installation.
- For production: an Ubuntu EC2 instance, an attached IAM role permitted to read the configured Secrets Manager secret, Apache/reverse-proxy configuration, and the production systemd service.

Check installed versions:

```bash
node --version
npm --version
git --version
```

## Local development

Clone the repository and use the development branch:

```bash
git clone https://github.com/JoshiMitesh/atomo.in1.git
cd atomo.in1
git switch develop
npm ci
```

Start the local development workflow:

```bash
npm run dev
```

The `dev` script builds Tailwind CSS and runs `scripts/export-live.js`. The export script renders the site's routes into the local `live/` directory for static preview. It is not the production server.

To run the Express application directly:

```bash
npm run dev:server
```

Open <http://localhost:3000>. If port 3000 is already in use:

```bash
PORT=3001 npm run dev:server
```

Do not copy production secrets or production customer databases into a developer workstation. Use test credentials and test payment mode for local payment work.

## Commands

| Command | Purpose |
| --- | --- |
| `npm ci` | Install exact dependencies from the lockfile |
| `npm run dev` | Build CSS and export local static preview pages |
| `npm run dev:server` | Build CSS and run the Express development server |
| `npm start` | Build CSS and start the production startup script |
| `npm run build` | Build/minify Tailwind CSS |
| `npm run build:css` | Compile `public/css/input.css` to `public/css/styles.css` |
| `npm test` | Run the Vitest test suite |
| `npm run export:live` | Export the rendered pages to `live/` |
| `npm run sync:blogs` | Validate/normalize the local blog snapshots |
| `npm run sync:news` | Validate/normalize the local news snapshot |
| `npm run admin:check` | Run the admin configuration check |
| `npm run deploy:live` | Run the legacy live rsync deployment script; read the deployment warning below first |
| `npm run deploy:staging` | Run the legacy staging deployment script |
| `npm run migrate:publishers` | Run the publisher migration utility; inspect its source and options before use |

Useful direct commands:

```bash
# Build CSS
npm run build

# Run all automated tests
npm test

# Run a single test file
npx vitest run tests/path/to/test-file.test.js

# Export static HTML locally
npm run export:live

# Check the working tree
git status --short
```

## Project structure

Important paths (some older static asset directories are intentionally retained):

```text
.
├── config/                 # Runtime configuration modules
├── content/                # Structured site content
├── lib/
│   ├── publishers/         # Admin/publisher routes and storage logic
│   ├── payments/           # Razorpay integration
│   ├── seo/                # Metadata, sitemap and route helpers
│   └── security/           # Security middleware
├── routes/
│   ├── api.js              # JSON APIs, contact and payment endpoints
│   └── pages.js            # Website page routes
├── scripts/
│   ├── start-production.js # Loads AWS secrets, then starts server.js
│   ├── deploy-aws.sh       # Legacy SSH/rsync deployment helper
│   ├── export-live.js      # Static HTML export
│   ├── sync-blogs.js       # Blog snapshot normalization
│   └── sync-news.js        # News snapshot normalization
├── public/
│   ├── css/                # Tailwind source and compiled stylesheet
│   ├── js/                 # Browser JavaScript
│   ├── data/               # Blog list/details (production uses data links)
│   └── uploads/            # Uploaded blog, news, press-kit and team media
├── views/                  # EJS templates
├── tests/                  # Vitest tests
├── news/                   # Newsroom content endpoint/data
├── server.js               # Express application
├── package.json
└── package-lock.json
```

## Environment and secrets

### Production environment

The production service is configured with these non-secret settings:

```dotenv
NODE_ENV=production
PORT=3000
HOST=127.0.0.1
AWS_REGION=ap-south-1
ATOMO_SECRET_ID=atomo/production
SITE_URL=https://atomo.in
PREBOOKING_DB_PATH=/var/www/atomo/.local-data/production/prebookings.sqlite
RATE_LIMIT_DB_PATH=/var/www/atomo/.local-data/production/rate-limits/rate-limits.sqlite
```

The systemd service is named `atomo.service`. Its startup command runs `scripts/start-production.js`, which obtains temporary EC2 IAM role credentials through IMDSv2, retrieves the JSON secret from AWS Secrets Manager, validates required values, and starts `server.js`.

The secret identifier is `atomo/production` in `ap-south-1`. The startup script currently requires these string keys:

```text
ADMIN_PASSWORD
ADMIN_SESSION_SECRET
ADMIN_USERNAME
RAZORPAY_CURRENCY
RAZORPAY_ENABLED
RAZORPAY_KEY_ID
RAZORPAY_KEY_SECRET
RAZORPAY_MODE
RAZORPAY_WEBHOOK_SECRET
SMTP_FROM
SMTP_HOST
SMTP_PASS
SMTP_PORT
SMTP_SECURE
SMTP_USER
```

Never put secret values in this README, Git, shell history, issue comments, logs, or chat. Change secrets through AWS Secrets Manager and validate them by restarting/checking the service. Do not replace the EC2 IAM role with long-lived AWS access keys.

For local development, `lib/load-env.js` loads local environment configuration when available. Keep local `.env` files untracked. Use test credentials only.

### Startup checks

On the production host:

```bash
cd /var/www/atomo
sudo systemctl status atomo.service --no-pager
sudo journalctl -u atomo.service -n 100 --no-pager
```

To validate secret loading without starting another website process:

```bash
cd /var/www/atomo
NODE_ENV=production ATOMO_SECRETS_CHECK_ONLY=1 node scripts/start-production.js
```

Run this only on the configured EC2 host with the correct IAM role and environment.

## Content, blogs, news, and uploads

Publicly served media is stored under:

- `public/uploads/blogs/`
- `public/uploads/news/`
- `public/uploads/press-kit/`
- `public/uploads/team/`

Do not remove, rename, or overwrite uploaded media without checking references in blog/news content first.

Production publisher JSON and blog detail files are persisted under:

```text
/var/www/atomo/.local-data/production/publishers/
├── data/
│   ├── blogs-list.json
│   └── blogs/
└── news/
    ├── pub_news.json
    └── archive/
```

The production working tree currently uses symlinks from the public paths to this persistent directory:

```text
/var/www/atomo/news/pub_news.json
    -> /var/www/atomo/.local-data/production/publishers/news/pub_news.json

/var/www/atomo/public/data/blogs-list.json
    -> /var/www/atomo/.local-data/production/publishers/data/blogs-list.json

/var/www/atomo/public/data/blogs
    -> /var/www/atomo/.local-data/production/publishers/data/blogs
```

These are **production-host-specific absolute symlinks**. A fresh clone does not contain the ignored `.local-data` directory. Provision and restore the persistent data directory before creating equivalent links on a new host. Do not replace these links with empty files or directories during deployment.

The `.local-data/` directory is ignored by Git because it contains persistent production state, including customer/payment records and publisher data. Do not run `git clean`, `git reset --hard`, broad deletion commands, or a deployment sync that removes this directory.

Blog and news snapshot commands:

```bash
npm run sync:blogs
npm run sync:news
```

These commands operate on the repository's configured local paths. On production, verify the paths and symlink targets before running them.

## Prebooking and payments

- Electron is the product currently enabled for prebooking.
- Proton and Neutron are coming soon and must not be presented as available for prebooking unless product requirements change.
- Payment processing uses Razorpay.
- Production payment credentials and webhook secret are loaded from AWS Secrets Manager.
- SMTP credentials are also loaded from the same secret for transactional email.
- Customer/prebooking records are stored in the SQLite database at the configured `PREBOOKING_DB_PATH`.
- Rate-limit state is stored at `RATE_LIMIT_DB_PATH`.

Do not log card/payment credentials, webhook secrets, admin passwords, SMTP passwords, or full customer payment data. Never test live payments with real customer details. Use Razorpay test mode and test credentials for development.

Before changing checkout, order creation, webhook verification, invoice generation, email delivery, or database schema:

1. Read the relevant code in `lib/payments/`, `routes/api.js`, and related tests.
2. Add/update automated tests.
3. Run the complete test suite.
4. Test with Razorpay test mode and a non-production email recipient.
5. Deploy through the approved production procedure and verify logs/health.

Do not add a refund workflow unless the business policy explicitly changes.

## Testing and verification

Run these before committing application changes:

```bash
npm ci
npm test
npm run build
git diff --check
git status --short
```

After deployment, verify the service and public endpoints:

```bash
# On EC2
sudo systemctl is-active atomo.service
curl -fsS http://127.0.0.1:3000/health
curl -fsSI https://atomo.in/
curl -fsSI https://atomo.in/robots.txt
curl -fsSI https://atomo.in/sitemap.xml
```

The health endpoint should return the text `ok`. Also manually check the homepage, product pages, contact form, newsroom/blog pages, admin login, and payment test flow when those areas were changed.

## Production architecture

Current production topology:

```text
Browser
  |
  | HTTPS
  v
atomo.in (Apache / TLS on EC2)
  |
  | reverse proxy to 127.0.0.1:3000
  v
Node.js / Express (atomo.service)
  |
  +--> AWS Secrets Manager: atomo/production
  |
  +--> SQLite: .local-data/production/
  |
  +--> Persistent publisher data: .local-data/production/publishers/
  |
  +--> Public uploaded media: public/uploads/
```

The canonical public domain is `https://atomo.in`. Do not configure staging as the canonical URL. Production must use `SITE_URL=https://atomo.in`.

## Production deployment

### Important deployment warning

The existing `scripts/deploy-aws.sh` is a legacy rsync deployment helper. It uses `rsync --delete` and does **not** explicitly exclude `.local-data/`. Do not run `npm run deploy:live` against the current production host until that script has been reviewed and corrected to preserve all persistent production data and symlink targets. The script also contains historical staging defaults. Do not assume it is the approved production deployment mechanism.

### Deploy from the production EC2 working tree

The current production application is managed by systemd. Use a fast-forward-only Git update, preserve persistent data, install the lockfile dependencies, and restart the service:

```bash
ssh ubuntu@<PRODUCTION_EC2_HOST>
cd /var/www/atomo

# Confirm the target and current state
git status --short
git branch --show-current
git log -1 --oneline

# Fetch and review the incoming production changes
git fetch origin
git log --oneline HEAD..origin/develop

# Update only when the working tree is clean and the changes are intended for production
git merge --ff-only origin/develop

# Install dependencies and restart the managed service
npm ci --omit=dev
sudo systemctl restart atomo.service

# Verify
sudo systemctl is-active atomo.service
curl -fsS http://127.0.0.1:3000/health
curl -fsSI https://atomo.in/
sudo journalctl -u atomo.service -n 100 --no-pager
```

Replace `<PRODUCTION_EC2_HOST>` with the approved host. Do not paste private keys or credentials into commands.

If the working tree is not clean, stop and inspect the changes before updating. Do not use `git reset --hard`, `git clean -fd`, or force-push to make deployment succeed. Do not overwrite persistent production data with a Git checkout.

### Rollback

If a deployment fails, do not improvise with destructive Git commands. First inspect service logs and identify the last known-good commit:

```bash
cd /var/www/atomo
git log --oneline -10
sudo journalctl -u atomo.service -n 200 --no-pager
```

Use a reviewed, fast-forward-safe rollback/revert procedure and preserve the production database, publisher data, uploads, and Secrets Manager values. For a shared production branch, prefer a new revert commit rather than rewriting published history.

## Operations and troubleshooting

### Service status and logs

```bash
sudo systemctl status atomo.service --no-pager
sudo systemctl is-active atomo.service
sudo journalctl -u atomo.service -n 100 --no-pager
sudo journalctl -u atomo.service -f
```

### Restart the application

```bash
sudo systemctl restart atomo.service
sudo systemctl status atomo.service --no-pager
```

### Check listener and health

```bash
sudo ss -ltnp | grep ':3000'
curl -i http://127.0.0.1:3000/health
```

### Check reverse proxy

```bash
sudo apachectl configtest
sudo systemctl status apache2 --no-pager
sudo journalctl -u apache2 -n 100 --no-pager
```

### Check persistent data and symlinks

```bash
cd /var/www/atomo
ls -ld .local-data/production
ls -ld .local-data/production/publishers
readlink -f news/pub_news.json
readlink -f public/data/blogs-list.json
readlink -f public/data/blogs
```

### Common failures

| Symptom | Checks |
| --- | --- |
| Service fails immediately | `journalctl -u atomo.service -n 200 --no-pager`; check secret loading, Node version, file permissions |
| Secrets Manager access denied | Verify EC2 IAM role, region `ap-south-1`, secret ID `atomo/production`, and IAM policy |
| Missing secret key | Check the required key names in `scripts/start-production.js`; do not print secret values |
| HTTP 502 | Check `atomo.service`, listener on port 3000, Apache proxy configuration and logs |
| Blog/news content missing | Check the three persistent symlink targets and publisher data files |
| Uploaded images missing | Check the referenced file under `public/uploads/` and file permissions |
| Payment/webhook failure | Inspect sanitized application logs and Razorpay dashboard; never print secrets or raw signatures |

## Backups and recovery

Production data that must be backed up separately from Git:

- SQLite prebooking database.
- SQLite rate-limit database (operational state).
- `.local-data/production/publishers/` (blog/news JSON and archives).
- `public/uploads/` (blog/news media, press kit files, team images).
- Relevant service, Apache, and deployment configuration needed to rebuild the host.

A production-content archive was created on the host during the 2026-12-29 maintenance:

```text
/var/backups/atomo/production-content/production-content-20261229.tar.gz
SHA-256: e8f6020b2da3a70afe71d84fd0b785bcd3027994d90d0cb0ae02c90f99f73985
```

That archive contains the production publisher data and public uploads; it does not replace the separate SQLite database backups.

List available backup files and inspect scheduled backup jobs before restoring:

```bash
sudo find /var/backups/atomo -maxdepth 4 -type f -printf '%p %s bytes\\n' | sort
systemctl list-timers --all | grep -i atomo
```

Verify an archive before extraction:

```bash
sha256sum /path/to/archive.tar.gz
gzip -t /path/to/archive.tar.gz
tar -tzf /path/to/archive.tar.gz | head
```

Restore only after identifying the correct backup, taking a fresh backup of the current target, and confirming the destination. Never extract an archive over live production data without a reviewed restore plan. Preserve ownership and permissions required by the service. Test recovery in a separate directory/host before replacing production files.

## Git workflow

Use `develop` for normal development:

```bash
git switch develop
git pull --ff-only origin develop
git status --short
```

After making changes:

```bash
npm test
npm run build
git diff --check
git diff
git status --short
```

Stage only the intended files whenever possible:

```bash
git add <file-or-directory>
git diff --cached --check
git diff --cached --stat
git commit -m "Describe the change"
git push origin develop
```

Verify synchronization:

```bash
git fetch origin
git status -sb
git rev-list --left-right --count origin/develop...HEAD
```

A result of `0 0` means the local `develop` branch and `origin/develop` have no commits ahead or behind.

Avoid blindly running `git add -A` on production. Review staged symlink changes, deletions, uploaded media, and generated files before committing. Never commit `.env`, credentials, private keys, SQLite databases, or `.local-data/`.

## Security rules

- Never commit secrets, credentials, private keys, session tokens, or customer databases.
- Keep `.env*`, `*.pem`, and `.local-data/` out of Git.
- Do not print Secrets Manager values or payment credentials in logs.
- Use Razorpay test mode for development and test transactions.
- Verify webhook signatures using the raw request body; do not alter webhook parsing without tests.
- Keep production behind HTTPS and bind the Node service to loopback unless the network architecture is deliberately changed.
- Preserve persistent publisher data, uploads, and SQLite databases during every deployment and cleanup.
- Review every command containing `--delete`, `rm -rf`, `git clean`, or `git reset` before execution.
- Do not force-push shared branches.
- Do not use staging URLs as production canonical URLs.

---

## Useful URLs

- Website: <https://atomo.in/>
- Repository: <https://github.com/JoshiMitesh/atomo.in1>
- Production branch: <https://github.com/JoshiMitesh/atomo.in1/tree/develop>
