# Production Apache cutover on the prepared EC2

This procedure configures Apache and TLS on the prepared production EC2 **after**
the operator has manually pointed `atomo.in` and `www.atomo.in` to that
instance. It does not edit DNS.

## Preconditions

- The production release is running under `atomo-production.service` on
  `127.0.0.1:3001` using `scripts/start-production.js`.
- The production instance can load `atomo/production` from AWS Secrets Manager.
- The intended EC2 public IPv4 is stable and both production DNS names already
  resolve only to that IPv4. If a proxy/CDN is intentionally in front, this
  script's direct-DNS guard must be reviewed and adapted before use.
- Ports 80 and 443 are reachable for Let's Encrypt HTTP-01 validation.
- Certbot is installed and `staging.atomo.in` remains configured independently.

## Run

From a checked-out copy of the reviewed repository commit on the prepared EC2:

```bash
cd /path/to/atomo.in1
sudo CERTBOT_EMAIL=your-operations-email@example.com \
  bash scripts/configure-production-apache.sh
```

The script:
1. Reads the instance public IPv4 using IMDSv2.
2. Stops before making changes unless both production DNS names resolve to that
   exact IPv4.
3. Checks the local production app's `/health` endpoint on port 3001.
4. Enables the required Apache modules and installs an HTTP ACME webroot vhost.
5. Obtains a certificate for both production hostnames using HTTP-01.
6. Installs HTTP-to-HTTPS and HTTPS reverse-proxy vhosts to port 3001.
7. Runs Apache config validation and local/public HTTP smoke checks.

It does not modify DNS, the application service, databases, uploads, AWS
secrets, or the staging virtual host. It does not delete old releases or backups.

## Recovery

Before replacing an existing production vhost, the script copies it to a
timestamped `.before-...` file. If the final configuration fails, restore the
prior vhost file, run `apache2ctl configtest`, and reload Apache. Do not remove
the timestamped backup until production is accepted.

If certificate issuance fails, inspect
`/var/log/letsencrypt/letsencrypt.log` and the
`atomo-production-error.log` before retrying. DNS must already point to this
instance; the script deliberately does not change it.

## Acceptance

Verify both hostnames over HTTPS, the homepage, News, Blogs, admin login, and
`/health`. Then manually exercise admin publishing and uploaded-image
rendering. Keep the previous application release and all persistent data until
the complete production acceptance checklist has passed.
