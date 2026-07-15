#!/usr/bin/env bash
# One-time setup on AWS EC2 (Ubuntu). Run ON the server as ubuntu user:
#   curl -fsSL <raw-url> | bash
# Or copy to server and run:
#   bash aws-setup.sh

set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/atomo}"
APP_PORT="${APP_PORT:-3000}"
NODE_MAJOR="${NODE_MAJOR:-20}"

echo "==> Updating system packages..."
sudo apt-get update -y
sudo apt-get upgrade -y

echo "==> Installing Node.js ${NODE_MAJOR}..."
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | sudo -E bash -
  sudo apt-get install -y nodejs
fi
node -v
npm -v

echo "==> Installing PM2 and Nginx..."
sudo npm install -g pm2
sudo apt-get install -y nginx

echo "==> Creating app directory: ${APP_DIR}"
sudo mkdir -p "${APP_DIR}"
sudo chown -R ubuntu:ubuntu "${APP_DIR}"

echo "==> Configuring Nginx reverse proxy..."
sudo tee /etc/nginx/sites-available/atomo >/dev/null <<NGINX
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    client_max_body_size 20M;

    location / {
        proxy_pass http://127.0.0.1:${APP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
    }

    location /health {
        proxy_pass http://127.0.0.1:${APP_PORT}/health;
        access_log off;
    }
}
NGINX

sudo ln -sf /etc/nginx/sites-available/atomo /etc/nginx/sites-enabled/atomo
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl enable nginx
sudo systemctl restart nginx

echo "==> PM2 startup on boot..."
pm2 startup systemd -u ubuntu --hp /home/ubuntu | tail -1 | bash || true

echo ""
echo "Setup complete."
echo "Next: from your laptop run  bash scripts/deploy-aws.sh"
echo "Then open: http://$(curl -s http://checkip.amazonaws.com 2>/dev/null || echo 'YOUR_EC2_PUBLIC_IP')"
