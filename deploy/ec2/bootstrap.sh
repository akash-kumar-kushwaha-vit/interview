#!/usr/bin/env bash
set -euo pipefail

# One-time Ubuntu (22.04 / 24.04) EC2 bootstrap for IntelliView Pro Backend
# Usage:
#   REPO_URL="https://github.com/<your-user>/<your-repo>.git" bash deploy/ec2/bootstrap.sh

APP_DIR="${APP_DIR:-/opt/intelliview-pro}"
REPO_URL="${REPO_URL:-}"
BRANCH="${BRANCH:-main}"

echo "=== [1/5] Updating system packages & installing base tools ==="
sudo apt-get update -y
sudo apt-get install -y curl git nginx ufw build-essential

echo "=== [2/5] Installing Node.js 22 LTS & PM2 ==="
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
sudo npm install -g pm2

echo "=== [3/5] Optional: Installing Docker Engine for Isolated Coding Runner ==="
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
fi

echo "=== [4/5] Preparing application directory at $APP_DIR ==="
sudo mkdir -p "$APP_DIR"
sudo chown -R "$USER:$USER" "$APP_DIR"

if [ ! -d "$APP_DIR/.git" ]; then
  if [ -z "$REPO_URL" ]; then
    echo "Skipping git clone (set REPO_URL to auto-clone). Copy repo into $APP_DIR manually."
  else
    git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
  fi
fi

if [ -d "$APP_DIR/backend" ]; then
  cd "$APP_DIR/backend"
  npm ci --omit=dev
  if [ ! -f ".env" ] && [ -f ".env.example" ]; then
    cp .env.example .env
    echo "Created $APP_DIR/backend/.env from .env.example — fill in secrets before starting PM2."
  fi
fi

echo "=== [5/5] Configuring Nginx reverse proxy ==="
if [ -f "$APP_DIR/deploy/nginx/intelliview.conf" ]; then
  sudo cp "$APP_DIR/deploy/nginx/intelliview.conf" /etc/nginx/sites-available/intelliview
  sudo ln -sf /etc/nginx/sites-available/intelliview /etc/nginx/sites-enabled/intelliview
  sudo rm -f /etc/nginx/sites-enabled/default
  sudo nginx -t
  sudo systemctl enable nginx
  sudo systemctl restart nginx
fi

echo "=== Bootstrap Complete ==="
echo "Next:"
echo "1. Edit $APP_DIR/backend/.env with mongo_db, JWT_SECRET, GROQ_API_KEY, CORS_ORIGINS"
echo "2. Start backend: pm2 start $APP_DIR/deploy/ec2/ecosystem.config.cjs && pm2 save"
echo "3. Enable boot startup: pm2 startup (run the printed sudo command)"
echo "4. Create first admin: cd $APP_DIR/backend && npm run create-admin"
