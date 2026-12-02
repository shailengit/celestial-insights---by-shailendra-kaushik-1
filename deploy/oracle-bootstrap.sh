#!/usr/bin/env bash
#
# One-shot setup for Celestial Insights on an Ubuntu VM (Oracle Cloud Always
# Free or any other VPS). Run as the normal SSH user, not root:
#
#   bash ~/celestial/deploy/oracle-bootstrap.sh
#
# It installs Node, Ollama, Caddy and the needed tools, builds the app, creates
# a systemd service, puts HTTPS + a family password in front of it, and points
# a DuckDNS subdomain at the machine.
#
# Non-interactive use: set DOMAIN, DUCKDNS_TOKEN, AUTH_USER, AUTH_PASS and
# optionally OLLAMA_MODEL / LOCAL_MODEL in the environment.

set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/celestial}"
APP_USER="${APP_USER:-$(id -un)}"
DOMAIN="${DOMAIN:-}"
DUCKDNS_TOKEN="${DUCKDNS_TOKEN:-}"
AUTH_USER="${AUTH_USER:-family}"
AUTH_PASS="${AUTH_PASS:-}"
OLLAMA_MODEL="${OLLAMA_MODEL:-deepseek-v4.1-flash:cloud}"
LOCAL_MODEL="${LOCAL_MODEL:-}"

VOICE_ENABLED="${VOICE_ENABLED:-1}"
LIVEKIT_URL="${LIVEKIT_URL:-}"
LIVEKIT_API_KEY="${LIVEKIT_API_KEY:-}"
LIVEKIT_API_SECRET="${LIVEKIT_API_SECRET:-}"
GOOGLE_API_KEY="${GOOGLE_API_KEY:-}"
VOICE_INTERNAL_API_KEY="${VOICE_INTERNAL_API_KEY:-}"
GEMINI_VOICE_MODEL="${GEMINI_VOICE_MODEL:-gemini-3.1-flash-live-preview}"
GEMINI_VOICE_NAME="${GEMINI_VOICE_NAME:-Puck}"

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || die "Run as your normal user (e.g. ubuntu), not root."
[ -f "$APP_DIR/package.json" ] || die "App not found at $APP_DIR. Upload it first with deploy/upload.sh."
command -v sudo >/dev/null 2>&1 || die "sudo is required."

for arg in "$@"; do
  case "$arg" in
    --no-voice) VOICE_ENABLED=0 ;;
  esac
done

# On an update, reuse the server's existing settings instead of asking again.
ENV_FILE="$APP_DIR/.env.local"
FIRST_RUN=1
if [ -f "$ENV_FILE" ]; then
  FIRST_RUN=0
  set -a
  # shellcheck source=/dev/null
  . "$ENV_FILE"
  set +a
fi

# --- prompts --------------------------------------------------------------

if [ -z "$DOMAIN" ] && [ -n "${ALLOWED_ORIGINS:-}" ]; then
  DOMAIN="${ALLOWED_ORIGINS#https://}"
fi
if [ -z "$DOMAIN" ]; then
  read -rp "DuckDNS domain (e.g. myfamily.duckdns.org): " DOMAIN
fi
DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN%%/*}"
DOMAIN="$(printf '%s' "$DOMAIN" | tr '[:upper:]' '[:lower:]')"
[ -n "$DOMAIN" ] || die "A domain is required."

if [ -z "$DUCKDNS_TOKEN" ]; then
  read -rsp "DuckDNS token (input hidden; enter '-' to skip DNS updates): " DUCKDNS_TOKEN
  echo
fi

if [ -z "$AUTH_PASS" ]; then
  read -rsp "Password for the family login (user '$AUTH_USER'): " AUTH_PASS; echo
  read -rsp "Repeat password: " AUTH_PASS_REPEAT; echo
  [ "$AUTH_PASS" = "$AUTH_PASS_REPEAT" ] || die "Passwords do not match."
fi

if [ "$FIRST_RUN" = 1 ] && [ -z "$LOCAL_MODEL" ] && [ "$OLLAMA_MODEL" = "deepseek-v4.1-flash:cloud" ]; then
  echo
  echo "Which Ollama model should the server use?"
  echo "  1) $OLLAMA_MODEL  (cloud; needs 'ollama signin' once; no big download)"
  echo "  2) qwen3:4b            (local; ~3 GB download/RAM)"
  read -rp "Choose [1]: " MODEL_CHOICE
  case "${MODEL_CHOICE:-1}" in
    2) LOCAL_MODEL="qwen3:4b"; OLLAMA_MODEL="qwen3:4b" ;;
    *) : ;;
  esac
fi

# LiveKit Cloud voice. Leave the URL blank to deploy without voice.
if [ "$VOICE_ENABLED" = 1 ]; then
  echo
  echo "LiveKit Cloud voice (leave the URL blank to skip voice):"
  if [ -z "$LIVEKIT_URL" ]; then
    read -rp "  WebSocket URL (wss://...livekit.cloud): " LIVEKIT_URL
  fi
  if [ -z "$LIVEKIT_URL" ]; then
    VOICE_ENABLED=0
  else
    case "$LIVEKIT_URL" in
      wss://*) : ;;
      *) die "LIVEKIT_URL must start with wss:// for LiveKit Cloud." ;;
    esac
    [ -n "$LIVEKIT_API_KEY" ] || read -rp "  LiveKit API key: " LIVEKIT_API_KEY
    if [ -z "$LIVEKIT_API_SECRET" ]; then
      read -rsp "  LiveKit API secret: " LIVEKIT_API_SECRET; echo
    fi
    if [ -z "$GOOGLE_API_KEY" ]; then
      read -rsp "  Google API key (Gemini Live): " GOOGLE_API_KEY; echo
    fi
    [ -n "$LIVEKIT_API_KEY" ] || die "LIVEKIT_API_KEY is required."
    [ -n "$LIVEKIT_API_SECRET" ] || die "LIVEKIT_API_SECRET is required."
    [ -n "$GOOGLE_API_KEY" ] || die "GOOGLE_API_KEY is required."
  fi
fi

# --- packages -------------------------------------------------------------

log "Installing system packages"
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl gnupg git build-essential python3 ufw cron sqlite3 openssl

if ! command -v node >/dev/null 2>&1 || \
   [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  log "Installing Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

if ! command -v ollama >/dev/null 2>&1; then
  log "Installing Ollama"
  curl -fsSL https://ollama.com/install.sh | sh
fi
sudo systemctl enable --now ollama

# --- build ----------------------------------------------------------------

log "Building the app"
cd "$APP_DIR"
npm ci
npm run build

ENV_FILE="$APP_DIR/.env.local"
touch "$ENV_FILE"
chmod 600 "$ENV_FILE"

# Merge one KEY=VALUE into .env.local without disturbing other keys.
set_env() {
  ENV_FILE="$ENV_FILE" ENV_KEY="$1" ENV_VALUE="$2" python3 - <<'PY'
import os, pathlib
path = pathlib.Path(os.environ["ENV_FILE"])
key = os.environ["ENV_KEY"]
value = os.environ["ENV_VALUE"]
lines = path.read_text().splitlines() if path.exists() else []
out, found = [], False
for line in lines:
    if line.startswith(key + "="):
        out.append(f"{key}={value}")
        found = True
    else:
        out.append(line)
if not found:
    out.append(f"{key}={value}")
path.write_text("\n".join(out) + "\n")
PY
}

log "Writing $ENV_FILE"
set_env PORT 3001
set_env OLLAMA_BASE_URL http://127.0.0.1:11434
set_env OLLAMA_MODEL "$OLLAMA_MODEL"
set_env ALLOWED_ORIGINS "https://$DOMAIN"
set_env FAMILY_MODE 1
if [ "$DUCKDNS_TOKEN" != "-" ] && [ -n "$DUCKDNS_TOKEN" ]; then
  set_env DUCKDNS_TOKEN "$DUCKDNS_TOKEN"
fi

if [ "$VOICE_ENABLED" = 1 ]; then
  VOICE_INTERNAL_API_KEY="${VOICE_INTERNAL_API_KEY:-$(openssl rand -hex 32)}"
  set_env LIVEKIT_URL "$LIVEKIT_URL"
  set_env LIVEKIT_API_KEY "$LIVEKIT_API_KEY"
  set_env LIVEKIT_API_SECRET "$LIVEKIT_API_SECRET"
  set_env VOICE_INTERNAL_API_KEY "$VOICE_INTERNAL_API_KEY"
  set_env GOOGLE_API_KEY "$GOOGLE_API_KEY"
  set_env GEMINI_VOICE_MODEL "$GEMINI_VOICE_MODEL"
  set_env GEMINI_VOICE_NAME "$GEMINI_VOICE_NAME"
  set_env CELESTIAL_SERVER_URL http://127.0.0.1:3001
fi

# --- app service ----------------------------------------------------------

log "Installing the systemd service"
sed "s|__APP_DIR__|$APP_DIR|g; s|__APP_USER__|$APP_USER|g" \
  "$APP_DIR/deploy/celestial.service" | sudo tee /etc/systemd/system/celestial.service >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable celestial
sudo systemctl restart celestial

for _ in $(seq 1 30); do
  curl -fsS -o /dev/null http://127.0.0.1:3001/ 2>/dev/null && break
  sleep 2
done

# --- voice agent (LiveKit Cloud) ------------------------------------------

VOICE_OK=0
if [ "$VOICE_ENABLED" = 1 ]; then
  log "Installing the LiveKit Cloud voice agent"
  if ! command -v uv >/dev/null 2>&1; then
    curl -LsSf https://astral.sh/uv/install.sh | sh
  fi
  UV_BIN="$HOME/.local/bin/uv"
  [ -x "$UV_BIN" ] || UV_BIN="$(command -v uv)"
  [ -x "$UV_BIN" ] || die "uv installation failed."

  ( cd "$APP_DIR/voice" && "$UV_BIN" sync )

  sed "s|__APP_DIR__|$APP_DIR|g; s|__APP_USER__|$APP_USER|g" \
    "$APP_DIR/deploy/celestial-voice.service" | sudo tee /etc/systemd/system/celestial-voice.service >/dev/null
  sudo systemctl daemon-reload
  sudo systemctl enable celestial-voice
  sudo systemctl restart celestial-voice

  for _ in $(seq 1 45); do
    if sudo journalctl -u celestial-voice --since "3 min ago" --no-pager 2>/dev/null \
      | grep -q "registered worker"; then
      VOICE_OK=1
      break
    fi
    sleep 2
  done
  if [ "$VOICE_OK" != 1 ]; then
    echo "  warning: the voice agent has not registered yet." >&2
    echo "  check: sudo journalctl -u celestial-voice -n 50" >&2
  fi
else
  sudo systemctl disable --now celestial-voice >/dev/null 2>&1 || true
fi

# --- DuckDNS --------------------------------------------------------------

if [ "$DUCKDNS_TOKEN" != "-" ] && [ -n "$DUCKDNS_TOKEN" ]; then
  log "Pointing $DOMAIN at this machine"
  DUCKDNS_SUB="${DOMAIN%%.duckdns.org}"
  sudo tee /usr/local/bin/duckdns-update >/dev/null <<EOF
#!/bin/sh
curl -fsS "https://www.duckdns.org/update?domains=$DUCKDNS_SUB&token=$DUCKDNS_TOKEN&ip=" >/dev/null 2>&1 || true
EOF
  sudo chmod 700 /usr/local/bin/duckdns-update
  sudo /usr/local/bin/duckdns-update
  printf '*/5 * * * * root /usr/local/bin/duckdns-update\n' | sudo tee /etc/cron.d/duckdns >/dev/null
  sudo chmod 644 /etc/cron.d/duckdns
  sleep 5
fi

# --- Caddy + password -----------------------------------------------------

if ! command -v caddy >/dev/null 2>&1; then
  log "Installing Caddy"
  sudo apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
    | sudo gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y caddy
fi

log "Configuring HTTPS and the family password"
AUTH_HASH="$(caddy hash-password --plaintext "$AUTH_PASS")"
sed "s|__DOMAIN__|$DOMAIN|g; s|__AUTH_USER__|$AUTH_USER|g; s|__AUTH_HASH__|$AUTH_HASH|g" \
  "$APP_DIR/deploy/Caddyfile.template" | sudo tee /etc/caddy/Caddyfile >/dev/null
sudo systemctl enable --now caddy
sudo systemctl reload caddy 2>/dev/null || sudo systemctl restart caddy

# --- firewall -------------------------------------------------------------

log "Opening the firewall"
sudo ufw allow OpenSSH >/dev/null 2>&1 || sudo ufw allow 22/tcp >/dev/null 2>&1 || true
sudo ufw allow 80/tcp >/dev/null 2>&1 || true
sudo ufw allow 443/tcp >/dev/null 2>&1 || true
sudo ufw --force enable >/dev/null 2>&1 || true

# --- database backup ------------------------------------------------------

log "Adding a daily database backup"
sudo tee /usr/local/bin/celestial-backup >/dev/null <<EOF
#!/bin/sh
set -e
mkdir -p /var/backups/celestial
# .backup is WAL-safe; copying just celestial.db can miss recent writes.
sqlite3 "$APP_DIR/celestial.db" ".backup '/var/backups/celestial/celestial-\$(date +%F).db'" 2>/dev/null || true
find /var/backups/celestial -name '*.db' -mtime +14 -delete
EOF
sudo chmod 700 /usr/local/bin/celestial-backup
printf '15 3 * * * root /usr/local/bin/celestial-backup\n' | sudo tee /etc/cron.d/celestial-backup >/dev/null
sudo chmod 644 /etc/cron.d/celestial-backup

# --- model ----------------------------------------------------------------

if [ -n "$LOCAL_MODEL" ]; then
  log "Pulling the local model $LOCAL_MODEL (this can take a few minutes)"
  ollama pull "$LOCAL_MODEL" || true
fi

# --- health check ---------------------------------------------------------

log "Waiting for HTTPS"
CODE=""
for _ in $(seq 1 45); do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' "https://$DOMAIN/" 2>/dev/null || true)"
  if [ "$CODE" = "200" ] || [ "$CODE" = "401" ]; then break; fi
  sleep 2
done

echo
echo "============================================================"
echo " Celestial Insights is deployed"
echo "   URL:   https://$DOMAIN"
echo "   Login: $AUTH_USER  (your chosen password)"
echo "   Plan:  FAMILY_MODE=1 (all features unlocked)"
echo "   App:   sudo systemctl status celestial"
echo "   Logs:  journalctl -u celestial -f"
echo "   DB:    $APP_DIR/celestial.db (daily backups in /var/backups/celestial)"
if [ "$VOICE_ENABLED" = 1 ]; then
  echo "   Voice: $([ "$VOICE_OK" = 1 ] && echo 'LiveKit Cloud (agent registered)' || echo 'LiveKit Cloud (agent still starting)')"
  echo "          sudo systemctl status celestial-voice"
  echo "          journalctl -u celestial-voice -f"
fi
echo "============================================================"
echo

if [ -z "$LOCAL_MODEL" ]; then
  cat <<'EOF'
One manual step for the cloud model: sign in to Ollama once on the server.

    ollama signin

Follow the printed device-code URL in your browser, then verify:

    ollama list

Until then, reading generation will fail with an authentication error.
EOF
fi

if [ "$CODE" != "200" ] && [ "$CODE" != "401" ]; then
  cat <<EOF

HTTPS is not answering yet (last status: ${CODE:-none}). Common causes:
  - port 80/443 not open in the Oracle VCN security list
  - DNS for $DOMAIN not pointing at this VM's public IP yet
Check:  curl -I http://$DOMAIN   and   sudo journalctl -u caddy -n 50
EOF
fi
