#!/usr/bin/env bash
# Deploy Atomo website to AWS EC2 from your laptop.
#
# Usage (from project root):
#   npm run deploy:live      → https://atomo.in/  (3.111.33.179)
#   npm run deploy:staging   → http://13.233.108.96/ (old staging)
#   bash scripts/deploy-aws.sh
#
# Override host/key/path:
#   AWS_HOST=1.2.3.4 AWS_KEY=~/my.pem bash scripts/deploy-aws.sh

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

case "${DEPLOY_TARGET:-staging}" in
  live|production|atomo.in)
    AWS_HOST="${AWS_HOST:-3.111.33.179}"
    DEPLOY_URL="${DEPLOY_URL:-https://atomo.in/}"
    ;;
  staging|*)
    AWS_HOST="${AWS_HOST:-13.233.108.96}"
    DEPLOY_URL="${DEPLOY_URL:-http://${AWS_HOST}/}"
    ;;
esac
AWS_USER="${AWS_USER:-ubuntu}"
if [[ -z "${AWS_KEY:-}" ]]; then
  if [[ -f "${ROOT_DIR}/atomo_web.pem" ]]; then
    AWS_KEY="${ROOT_DIR}/atomo_web.pem"
  else
    AWS_KEY="${HOME}/atomo_web.pem"
  fi
fi
APP_DIR="${APP_DIR:-/var/www/atomo}"
APP_PORT="${APP_PORT:-3000}"
PM2_NAME="${PM2_NAME:-atomo-website}"

SSH_OPTS=(-i "${AWS_KEY}" -o StrictHostKeyChecking=accept-new)
RSYNC_SSH="ssh ${SSH_OPTS[*]}"

if [[ ! -f "${AWS_KEY}" ]]; then
  echo "ERROR: PEM key not found: ${AWS_KEY}"
  exit 1
fi

chmod 400 "${AWS_KEY}" 2>/dev/null || true

echo "==> Building CSS locally (Tailwind needs your laptop, not AWS)..."
cd "${ROOT_DIR}"
npm run build

echo "==> Syncing blog snapshots for fast live loading..."
node scripts/sync-blogs.js || echo "WARNING: local blog sync failed — will retry on server during export-live"

echo "==> Syncing news snapshots for fast live loading..."
node scripts/sync-news.js || echo "WARNING: local news sync failed — will retry on server during export-live"

echo "==> Ensuring ${APP_DIR} is writable on server..."
ssh "${SSH_OPTS[@]}" "${AWS_USER}@${AWS_HOST}" bash -s <<PREP
set -euo pipefail
APP_DIR="${APP_DIR}"
sudo mkdir -p "\${APP_DIR}"
sudo chown -R ubuntu:ubuntu "\${APP_DIR}"
PREP

echo "==> Deploying to ${AWS_USER}@${AWS_HOST}:${APP_DIR}"
rsync -az --delete \
  --no-owner --no-group \
  --exclude node_modules \
  --exclude .git \
  --exclude .env \
  --exclude .env.* \
  --exclude '*.pem' \
  --exclude coverage \
  --exclude test-results \
  --exclude .DS_Store \
  -e "${RSYNC_SSH}" \
  "${ROOT_DIR}/" "${AWS_USER}@${AWS_HOST}:${APP_DIR}/"

echo "==> Installing production deps and restarting on server..."
ssh "${SSH_OPTS[@]}" "${AWS_USER}@${AWS_HOST}" bash -s <<REMOTE
set -euo pipefail
APP_DIR="${APP_DIR}"
APP_PORT="${APP_PORT}"
PM2_NAME="${PM2_NAME}"

cd "\${APP_DIR}"

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js not installed. Run: bash ~/aws-setup.sh"
  exit 1
fi

echo "Node: \$(node -v)"

echo "==> npm ci --omit=dev"
rm -rf node_modules
npm ci --omit=dev

export NODE_ENV=production
export PORT="\${APP_PORT}"
export HOST=0.0.0.0
export ASSET_VERSION="\$(date +%s)"

DEPLOY_TARGET="${DEPLOY_TARGET:-staging}"

if [[ "\${DEPLOY_TARGET}" == "live" || "\${DEPLOY_TARGET}" == "production" || "\${DEPLOY_TARGET}" == "atomo.in" ]]; then
  echo "==> Exporting static pages to live/ (Apache serves https://atomo.in from here)"
  NODE_ENV=production node scripts/export-live.js
else
  # Stop legacy PM2 apps that may still hold port 3000 (e.g. my-app from ~/atomo.in3-main)
  for LEGACY in my-app atomo atomo-in3; do
    if pm2 describe "\${LEGACY}" >/dev/null 2>&1; then
      echo "==> Stopping legacy PM2 app: \${LEGACY}"
      pm2 delete "\${LEGACY}" || true
    fi
  done

  if pm2 describe "\${PM2_NAME}" >/dev/null 2>&1; then
    pm2 delete "\${PM2_NAME}" || true
  fi

  pm2 start server.js --name "\${PM2_NAME}" --time
  pm2 save

  sleep 2
  echo "==> Health check"
  curl -fsS "http://127.0.0.1:\${APP_PORT}/health"
  echo ""
  pm2 status "\${PM2_NAME}"
fi
REMOTE

echo ""
echo "Deploy complete: ${DEPLOY_URL}"
