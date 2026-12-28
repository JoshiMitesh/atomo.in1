#!/usr/bin/env bash
# Configure the production Apache virtual host on the intended Atomo EC2.
#
# Run only AFTER the operator has pointed atomo.in and www.atomo.in at this
# instance. This script never edits DNS. It verifies DNS before requesting TLS.
#
# Usage:
#   sudo CERTBOT_EMAIL=ops@example.com bash scripts/configure-production-apache.sh

set -euo pipefail

DOMAIN="atomo.in"
WWW_DOMAIN="www.atomo.in"
APP_PORT="${APP_PORT:-3001}"
WEBROOT="/var/www/letsencrypt"
SITE_NAME="atomo-production.conf"
AVAILABLE="/etc/apache2/sites-available/${SITE_NAME}"
ENABLED="/etc/apache2/sites-enabled/${SITE_NAME}"

if [[ "${EUID}" -ne 0 ]]; then
  echo "ERROR: Run this script with sudo/root."
  exit 1
fi

if [[ -z "${CERTBOT_EMAIL:-}" ]]; then
  echo "ERROR: Set CERTBOT_EMAIL to an address for certificate expiry notices."
  exit 1
fi

for command in curl getent certbot a2enmod a2ensite apache2ctl; do
  command -v "${command}" >/dev/null 2>&1 || {
    echo "ERROR: Required command not found: ${command}"
    exit 1
  }
done

echo "==> Detecting this EC2 instance public IPv4 using IMDSv2"
TOKEN="$(curl -fsS -X PUT \
  -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' \
  http://169.254.169.254/latest/api/token)"
INSTANCE_IP="$(curl -fsS \
  -H "X-aws-ec2-metadata-token: ${TOKEN}" \
  http://169.254.169.254/latest/meta-data/public-ipv4)"
echo "This EC2 public IPv4: ${INSTANCE_IP}"

echo "==> Verifying DNS already points both production names to this EC2"
for domain in "${DOMAIN}" "${WWW_DOMAIN}"; do
  mapfile -t resolved_ips < <(getent ahostsv4 "${domain}" | awk '{print $1}' | sort -u)
  if [[ "${#resolved_ips[@]}" -eq 0 ]]; then
    echo "ERROR: No IPv4 DNS answer found for ${domain}. No changes made."
    exit 1
  fi
  for ip in "${resolved_ips[@]}"; do
    if [[ "${ip}" != "${INSTANCE_IP}" ]]; then
      echo "ERROR: ${domain} resolves to ${ip}, not this EC2 (${INSTANCE_IP})."
      echo "Update DNS yourself, wait for propagation, then rerun. No DNS is changed by this script."
      exit 1
    fi
  done
  echo "${domain} -> ${INSTANCE_IP}"
done

echo "==> Verifying the production Node application on port ${APP_PORT}"
curl -fsS --max-time 15 \
  -H "Host: ${DOMAIN}" \
  -H 'X-Forwarded-Proto: https' \
  "http://127.0.0.1:${APP_PORT}/health" >/dev/null
echo "Production Node health check passed."

echo "==> Enabling required Apache modules"
a2enmod proxy proxy_http ssl headers rewrite alias >/dev/null

echo "==> Preparing ACME webroot"
install -d -o www-data -g www-data -m 0755 "${WEBROOT}/.well-known/acme-challenge"

if [[ -f "${AVAILABLE}" ]]; then
  BACKUP="${AVAILABLE}.before-$(date -u +%Y%m%dT%H%M%SZ)"
  cp -a "${AVAILABLE}" "${BACKUP}"
  echo "Existing production vhost backed up to ${BACKUP}"
fi

echo "==> Installing temporary HTTP vhost for ACME validation"
cat >"${AVAILABLE}" <<APACHE
<VirtualHost *:80>
    ServerName ${DOMAIN}
    ServerAlias ${WWW_DOMAIN}

    ProxyPreserveHost On
    ProxyRequests Off
    ProxyPass /.well-known/acme-challenge/ !
    Alias /.well-known/acme-challenge/ ${WEBROOT}/.well-known/acme-challenge/
    <Directory "${WEBROOT}/.well-known/acme-challenge/">
        Options None
        AllowOverride None
        Require all granted
    </Directory>

    ProxyPass / http://127.0.0.1:${APP_PORT}/ connectiontimeout=5 timeout=60
    ProxyPassReverse / http://127.0.0.1:${APP_PORT}/

    ErrorLog ${APACHE_LOG_DIR}/atomo-production-error.log
    CustomLog ${APACHE_LOG_DIR}/atomo-production-access.log combined
</VirtualHost>
APACHE

a2ensite "${SITE_NAME}" >/dev/null
apache2ctl configtest
systemctl reload apache2

echo "==> Requesting/renewing TLS certificate with HTTP-01 webroot validation"
certbot certonly --webroot -w "${WEBROOT}" \
  --cert-name "${DOMAIN}" \
  -d "${DOMAIN}" -d "${WWW_DOMAIN}" \
  --email "${CERTBOT_EMAIL}" --agree-tos --non-interactive --keep-until-expiring

CERT_DIR="/etc/letsencrypt/live/${DOMAIN}"
test -s "${CERT_DIR}/fullchain.pem"
test -s "${CERT_DIR}/privkey.pem"

echo "==> Installing final HTTP-to-HTTPS and HTTPS reverse-proxy vhosts"
cat >"${AVAILABLE}" <<APACHE
<VirtualHost *:80>
    ServerName ${DOMAIN}
    ServerAlias ${WWW_DOMAIN}

    ProxyPreserveHost On
    ProxyRequests Off
    ProxyPass /.well-known/acme-challenge/ !
    Alias /.well-known/acme-challenge/ ${WEBROOT}/.well-known/acme-challenge/
    <Directory "${WEBROOT}/.well-known/acme-challenge/">
        Options None
        AllowOverride None
        Require all granted
    </Directory>

    RewriteEngine On
    RewriteCond %{REQUEST_URI} !^/\.well-known/acme-challenge/ [NC]
    RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L,NE]

    ErrorLog ${APACHE_LOG_DIR}/atomo-production-error.log
    CustomLog ${APACHE_LOG_DIR}/atomo-production-access.log combined
</VirtualHost>

<IfModule mod_ssl.c>
<VirtualHost *:443>
    ServerName ${DOMAIN}
    ServerAlias ${WWW_DOMAIN}

    ProxyPreserveHost On
    ProxyRequests Off
    RequestHeader set X-Forwarded-Proto "https"
    ProxyPass / http://127.0.0.1:${APP_PORT}/ connectiontimeout=5 timeout=60
    ProxyPassReverse / http://127.0.0.1:${APP_PORT}/

    ErrorLog ${APACHE_LOG_DIR}/atomo-production-ssl-error.log
    CustomLog ${APACHE_LOG_DIR}/atomo-production-ssl-access.log combined

    SSLEngine on
    SSLCertificateFile ${CERT_DIR}/fullchain.pem
    SSLCertificateKeyFile ${CERT_DIR}/privkey.pem
    Include /etc/letsencrypt/options-ssl-apache.conf
</VirtualHost>
</IfModule>
APACHE

apache2ctl configtest
systemctl reload apache2

echo "==> Verifying production HTTPS locally on this EC2"
curl -fsS --resolve "${DOMAIN}:443:127.0.0.1" \
  --max-time 20 -o /dev/null "https://${DOMAIN}/health"
curl -fsS --resolve "${WWW_DOMAIN}:443:127.0.0.1" \
  --max-time 20 -o /dev/null "https://${WWW_DOMAIN}/health"

echo "==> Verifying public production pages"
for path in / /news/ /resources/blogs /admin/login /health; do
  code="$(curl -sS -L -o /dev/null -w '%{http_code}' --max-time 25 "https://${DOMAIN}${path}")"
  echo "${path}: HTTP ${code}"
  case "${code}" in
    2??|3??) ;;
    *) echo "ERROR: Production smoke check failed for ${path}"; exit 1 ;;
  esac
done

echo "Production Apache configuration completed. DNS was not modified."
