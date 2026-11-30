#!/usr/bin/env bash
# ZeroTape — one-shot setup for a free Oracle Cloud Always Free server.
#
# What this does, in order:
#   1. Installs the tools the app needs (Python, Node, Git, Caddy).
#   2. Downloads the ZeroTape code (or updates it, on a re-run).
#   3. Creates the settings file at /etc/zerotape/zerotape.env with
#      every value filled in except your secrets, which stay blank
#      for you to complete. No real secret is ever written by this
#      script; the one value it generates (the session secret) is
#      made fresh on your server and never leaves it.
#   4. Installs a system service that runs the backend all the time
#      and brings it back if it ever stops.
#   5. Builds the website and the app and puts Caddy in front of
#      all of it, so every door gets a real secure (HTTPS) address
#      — Google sign-in will only work over HTTPS.
#
# Safe to re-run: every step checks before it changes anything, and
# a re-run simply updates the code, rebuilds, and restarts.
#
# Run it over SSH on the server:
#   sudo bash oracle-setup.sh
# If your three DuckDNS names differ from the defaults, say so first:
#   WEB_DOMAIN=yourname.duckdns.org APP_DOMAIN=yourname-app.duckdns.org API_DOMAIN=yourname-api.duckdns.org sudo -E bash oracle-setup.sh
# The repository is private: export a read-only GitHub token for the
# download (docs/DEPLOY.md, Step 5) —
#   GITHUB_TOKEN=xxxxx sudo -E bash oracle-setup.sh
# The token is used for that one download and is never saved.
set -euo pipefail

WEB_DOMAIN="${WEB_DOMAIN:-zerotape.duckdns.org}"
APP_DOMAIN="${APP_DOMAIN:-zerotape-app.duckdns.org}"
API_DOMAIN="${API_DOMAIN:-zerotape-api.duckdns.org}"
REPO_PLAIN="https://github.com/aditya011-dev/ZeroTape.git"
APP_DIR="/opt/zerotape"
DATA_DIR="/var/lib/zerotape"
ENV_DIR="/etc/zerotape"
ENV_FILE="$ENV_DIR/zerotape.env"
APP_USER="zerotape"

say() { printf '\n=== %s ===\n' "$*"; }
asapp() { runuser -u "$APP_USER" -- "$@"; }

if [ "$(id -u)" != "0" ]; then
  echo "Please run this with sudo: sudo bash oracle-setup.sh"
  exit 1
fi

# ---------------------------------------------------------------- 1. tools
say "Installing the tools"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y git curl gnupg ca-certificates \
  python3 python3-venv python3-pip ufw \
  debian-keyring debian-archive-keyring apt-transport-https

if ! command -v node >/dev/null 2>&1 || \
   [ "$(node -v 2>/dev/null | sed 's/v//;s/\..*//')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
    | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

# ------------------------------------------------------- 2. user and folders
say "Preparing the app user and folders"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
mkdir -p "$APP_DIR" "$DATA_DIR" "$ENV_DIR"
chown -R "$APP_USER:$APP_USER" "$APP_DIR" "$DATA_DIR"

# ---------------------------------------------------------------- 3. the code
say "Downloading ZeroTape"
CLONE_URL="$REPO_PLAIN"
if [ -n "${GITHUB_TOKEN:-}" ]; then
  CLONE_URL="https://x-access-token:${GITHUB_TOKEN}@github.com/aditya011-dev/ZeroTape.git"
fi
if [ -d "$APP_DIR/.git" ]; then
  asapp git -C "$APP_DIR" remote set-url origin "$CLONE_URL" || true
  asapp git -C "$APP_DIR" pull --ff-only \
    || echo "The update did not download — the running version is unchanged. Check the token and re-run."
  asapp git -C "$APP_DIR" remote set-url origin "$REPO_PLAIN" || true
else
  asapp git clone "$CLONE_URL" "$APP_DIR"
  asapp git -C "$APP_DIR" remote set-url origin "$REPO_PLAIN" || true
fi

# ------------------------------------------------------- 4. backend and console
say "Setting up the backend"
asapp python3 -m venv "$APP_DIR/backend/.venv"
asapp "$APP_DIR/backend/.venv/bin/pip" install --quiet --upgrade pip
asapp "$APP_DIR/backend/.venv/bin/pip" install --quiet -r "$APP_DIR/backend/requirements.txt"

say "Building the website and the app"
(cd "$APP_DIR/frontend" && asapp npm install --no-audit --no-fund \
  && VITE_API_BASE="https://$API_DOMAIN" \
     VITE_APP_URL="https://$APP_DOMAIN/" \
     VITE_WEBSITE_URL="https://$WEB_DOMAIN/" \
     asapp npm run build)

# ------------------------------------------------------------- 5. settings file
say "Writing the settings file"
if [ ! -f "$ENV_FILE" ]; then
  SESSION_SECRET="$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  cat > "$ENV_FILE" <<EOF
# ZeroTape settings on this server. Fill in the blank lines, save,
# then restart the service:  sudo systemctl restart zerotape
# This file is the only place your secrets live. It never goes to git.

# The database file — on this server's own disk, so the record,
# the sign-ins and the keys survive restarts.
ZT_DB_PATH=$DATA_DIR/zerotape.db

# The always-on watchers: on, sweeping every 15 minutes.
ZT_WATCHERS=on
ZT_WATCH_INTERVAL_SECONDS=900

# The advisory AI provider. "local" runs fully offline and is the
# safe start; the deciding core is deterministic either way.
ZT_AI_PROVIDER=local
ZT_LLM_API_KEY=
ZT_LLM_BASE_URL=
ZT_LLM_MODEL=
ZT_GEMINI_API_KEY=

# This site's own addresses (set by the setup script). The brain
# accepts calls from the website's and the app's names alike, and
# after Google sign-in a person lands in the app (beta.39: the
# website and the app are separate pages, on separate names here).
ZT_CORS_ORIGINS=https://$WEB_DOMAIN,https://$APP_DOMAIN
ZT_CONSOLE_URL=https://$APP_DOMAIN

# Sign-in with Google — on. The two Google values come from your
# own Google Cloud project (docs/DEPLOY.md, Step 7).
ZT_AUTH=on
ZT_AUTH_PROVIDER=google
ZT_COOKIE_SECURE=on
ZT_GOOGLE_CLIENT_ID=
ZT_GOOGLE_CLIENT_SECRET=
ZT_SESSION_SECRET=$SESSION_SECRET

# The Google addresses that sign in as Developer (comma-separated).
ZT_DEVELOPER_EMAILS=

# Real Gmail — the account ZeroTape sends from, and its App
# Password (the 16-letter one, not the normal password).
ZT_MAIL_ADDRESS=
ZT_MAIL_APP_PASSWORD=
ZT_MAIL_SENDER_NAME=ZeroTape
EOF
  echo "Created $ENV_FILE — the blank lines are yours to fill in."
else
  echo "$ENV_FILE already exists — left exactly as it is."
fi
chmod 600 "$ENV_FILE"

# ------------------------------------------------------------- 6. the service
say "Installing the always-on service"
cat > /etc/systemd/system/zerotape.service <<EOF
[Unit]
Description=ZeroTape backend
After=network.target

[Service]
User=$APP_USER
Group=$APP_USER
WorkingDirectory=$APP_DIR/backend
EnvironmentFile=$ENV_FILE
ExecStart=$APP_DIR/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable zerotape >/dev/null 2>&1 || true
systemctl restart zerotape

# ----------------------------------------------------------------- 7. Caddy
say "Putting Caddy in front, for the secure address"
cat > /etc/caddy/Caddyfile <<EOF
# The website: the built site, with its own routing.
$WEB_DOMAIN {
    root * $APP_DIR/frontend/dist
    encode gzip
    try_files {path} /index.html
    file_server
}

# The app (beta.39): the same built site standing on its own name.
# Its files serve as they are; every other path answers with the
# app's page, which routes itself from there.
$APP_DOMAIN {
    root * $APP_DIR/frontend/dist
    encode gzip
    try_files {path} /app/index.html
    file_server
}

# The brain: everything is passed to the backend on this machine.
$API_DOMAIN {
    reverse_proxy 127.0.0.1:8000
}
EOF
systemctl enable caddy >/dev/null 2>&1 || true
systemctl reload caddy || systemctl restart caddy

# ------------------------------------------------------- 8. the doors (ports)
say "Opening the doors"
# Oracle's own firewall list is opened in the console (DEPLOY.md,
# Step 3 of the plan). Ubuntu images also carry a host firewall table
# with a closed default — open the same two doors here as well.
for p in 80 443; do
  iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null \
    || iptables -I INPUT 5 -p tcp --dport "$p" -j ACCEPT || true
done
command -v netfilter-persistent >/dev/null 2>&1 && netfilter-persistent save || true
ufw allow 22/tcp >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow 443/tcp >/dev/null 2>&1 || true

# ------------------------------------------------- 9. DuckDNS address keeper
# Optional: if you put your DuckDNS token in the settings file as
# DUCKDNS_TOKEN, this keeps your free names pointed at this server.
DUCKDNS_TOKEN="$(grep -E '^DUCKDNS_TOKEN=' "$ENV_FILE" 2>/dev/null | cut -d= -f2- | tr -d ' \r')"
if [ -n "$DUCKDNS_TOKEN" ]; then
  NAMES="$(echo "$WEB_DOMAIN" | sed 's/\.duckdns\.org$//'),$(echo "$APP_DOMAIN" | sed 's/\.duckdns\.org$//'),$(echo "$API_DOMAIN" | sed 's/\.duckdns\.org$//')"
  cat > /etc/cron.d/zerotape-duckdns <<EOF
*/5 * * * * root curl -s "https://www.duckdns.org/update?domains=$NAMES&token=$DUCKDNS_TOKEN&ip=" >/dev/null 2>&1
EOF
  echo "DuckDNS keeper installed for $NAMES."
fi

say "Done"
cat <<EOF
ZeroTape is installed and running.

  Website:  https://$WEB_DOMAIN
  App:      https://$APP_DOMAIN
  Brain:    https://$API_DOMAIN/health   (answers {"status": "ok", ...} when up)

Next, in this order:
  1. Fill in the blank lines in $ENV_FILE
       sudo nano $ENV_FILE
     then restart:  sudo systemctl restart zerotape
  2. In your Google Cloud project, add this exact redirect address:
       https://$API_DOMAIN/auth/google/callback
  3. Open the app, sign in with your Developer Google account,
     and issue the first Dean key from Developer setup.

The full walk-through is docs/DEPLOY.md in the repository.
EOF
