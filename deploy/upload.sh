#!/usr/bin/env bash
#
# Upload this working tree to the VM and run the bootstrap there.
#
#   ./deploy/upload.sh ubuntu@203.0.113.10 ~/.ssh/oracle.key
#   ./deploy/upload.sh ubuntu@203.0.113.10 ~/.ssh/oracle.key --no-bootstrap
#
# The working tree is copied as-is (including uncommitted work). Secrets,
# node_modules, the SQLite database and local logs are deliberately excluded.
# On updates, run the same command: local .env.local and the remote database
# are preserved.

set -euo pipefail

TARGET="${1:-}"
KEY="${2:-}"
RUN_BOOTSTRAP=1

for arg in "$@"; do
  case "$arg" in
    --no-bootstrap) RUN_BOOTSTRAP=0 ;;
    -h|--help)
      cat <<'EOF'
Upload this working tree to the VM and run the bootstrap there.

  ./deploy/upload.sh ubuntu@203.0.113.10 ~/.ssh/oracle.key
  ./deploy/upload.sh ubuntu@203.0.113.10 ~/.ssh/oracle.key --no-bootstrap

The working tree is copied as-is (including uncommitted work). Secrets,
node_modules, the SQLite database and local logs are deliberately excluded.
On updates, run the same command: the remote .env.local and database are
preserved.
EOF
      exit 0
      ;;
  esac
done

[ -n "$TARGET" ] || { echo "usage: $0 user@host [ssh-key] [--no-bootstrap]" >&2; exit 2; }
[ "$KEY" = "--no-bootstrap" ] && KEY=""

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

SSH_OPTS=(-o StrictHostKeyChecking=accept-new)
RSYNC_RSH="ssh -o StrictHostKeyChecking=accept-new"
if [ -n "$KEY" ]; then
  SSH_OPTS+=(-i "$KEY")
  RSYNC_RSH="$RSYNC_RSH -i $(printf '%q' "$KEY")"
fi

echo "==> Creating ~/celestial on $TARGET"
ssh "${SSH_OPTS[@]}" "$TARGET" 'mkdir -p ~/celestial'

echo "==> Uploading $ROOT_DIR"
rsync -az --delete -e "$RSYNC_RSH" \
  --exclude='.git' \
  --exclude='node_modules' \
  --exclude='dist' \
  --exclude='logs' \
  --exclude='.env.local' \
  --exclude='celestial.db' \
  --exclude='celestial.db-*' \
  --exclude='.superpowers' \
  --exclude='voice/.venv' \
  --exclude='__pycache__' \
  --exclude='.pytest_cache' \
  --exclude='.DS_Store' \
  --exclude='*.log' \
  "$ROOT_DIR/" "$TARGET:celestial/"

echo "==> Upload complete"

if [ "$RUN_BOOTSTRAP" = 1 ]; then
  echo "==> Running the bootstrap on the server"
  echo "    (it will ask for your DuckDNS domain/token, family password, and model)"
  ssh -t "${SSH_OPTS[@]}" "$TARGET" 'bash ~/celestial/deploy/oracle-bootstrap.sh'
else
  echo "Bootstrap skipped. Run it on the server with:"
  echo "  ssh $TARGET 'bash ~/celestial/deploy/oracle-bootstrap.sh'"
fi
