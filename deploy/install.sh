#!/usr/bin/env bash
# Planora — installed deploy: Caddy + systemd + Node 24 as dedicated user.
#
# Installs the API from this checkout (rsync), builds it, generates
# independent MFA + backup keys, installs the 5 systemd units + timers,
# renders the Caddyfile from the domain, verifies the units and finishes
# with a live check (health, readiness, metrics, backup create, restore
# drill).
#
#   deploy/install.sh --domain example.com [--staging] [--prefix DIR] [--force-env] [--no-verify]
#
# Modes:
#   System install (default, needs root): user `planora`, /srv/planora,
#     /var/lib/planora, /etc/planora, /etc/systemd/system, /etc/caddy.
#   --staging: separate `-staging` user/dirs/units/env/domain
#     (staging.<domain>), never the production database.
#   --prefix DIR: rootless local test install under DIR (no user creation,
#     no systemctl); the live check runs the API directly on a test port.
#
# The script never deploys to a real production server by itself: a system
# install still needs a real domain + DNS + TLS and `caddy validate` on
# the host (caddy is not installed everywhere this script runs).
set -euo pipefail

DOMAIN=""
STAGING=0
PREFIX=""
FORCE_ENV=0
DO_VERIFY=1
SMOKE_PORT=18787
SMOKE_LOG=""
SMOKE_PID=""
SOURCE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

die() { echo "install: error: $*" >&2; exit 1; }
say() { echo "install: $*"; }
warn() { echo "install: warning: $*" >&2; }

while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --domain=*) DOMAIN="${1#--domain=}"; shift ;;
    --staging) STAGING=1; shift ;;
    --prefix) PREFIX="${2:-}"; shift 2 ;;
    --prefix=*) PREFIX="${1#--prefix=}"; shift ;;
    --force-env) FORCE_ENV=1; shift ;;
    --no-verify) DO_VERIFY=0; shift ;;
    --smoke-port) SMOKE_PORT="${2:-}"; shift 2 ;;
    --smoke-port=*) SMOKE_PORT="${1#--smoke-port=}"; shift ;;
    -h|--help) sed -n '2,20p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) die "unknown argument: $1 (see --help)" ;;
  esac
done

[ -n "$DOMAIN" ] || die "--domain is required (e.g. --domain planora.example.com)"
case "$DOMAIN" in *.*) ;; *) die "--domain must be a hostname with a dot (got '$DOMAIN')" ;; esac
[ -z "$PREFIX" ] || PREFIX="$(cd "$PREFIX" 2>/dev/null && pwd || echo "$PREFIX")"

NAME=planora
if [ "$STAGING" = 1 ]; then
  NAME=planora-staging
  DOMAIN="staging.$DOMAIN"
fi

# Path layout. With --prefix everything is rooted under PREFIX instead.
prefixed() { if [ -n "$PREFIX" ]; then printf '%s%s' "$PREFIX" "$1"; else printf '%s' "$1"; fi; }
APP_DIR="$(prefixed /srv/$NAME)"
DATA_DIR="$(prefixed /var/lib/$NAME)"
BACKUP_DIR="$DATA_DIR/backups"
ENV_DIR="$(prefixed /etc/$NAME)"
ENV_NAME="$NAME.env"
ENV_FILE="$ENV_DIR/$ENV_NAME"
UNIT_DIR="$(prefixed /etc/systemd/system)"
CADDY_FILE="$(prefixed /etc/caddy/Caddyfile)"
SYSTEM_MODE=0
if [ -z "$PREFIX" ]; then
  SYSTEM_MODE=1
  [ "$(id -u)" = 0 ] || die "system install needs root; use --prefix DIR for a rootless test install"
fi

# Staging must never resolve to the production database or directories.
if [ "$STAGING" = 1 ]; then
  case "$DATA_DIR" in */var/lib/planora) die "staging resolved to the production data directory; refusing" ;; esac
fi

# --- Toolchain -------------------------------------------------------------
command -v node >/dev/null || die "node is not installed; install Node.js 24 first"
command -v npm >/dev/null || die "npm is not installed; install Node.js 24 first"
node -e "const [maj, min] = process.versions.node.split('.').map(Number);
  if (maj < 22 || maj >= 25 || (maj === 22 && min < 16)) {
    console.error('install: node ' + process.version + ' is outside the supported range >=22.16 <25; install Node.js 24');
    process.exit(1);
  }"
command -v rsync >/dev/null || die "rsync is not installed"
NODE_BIN="$(command -v node)"
CADDY_OK=0
command -v caddy >/dev/null && CADDY_OK=1 || warn "caddy is not installed — run 'caddy validate --config $CADDY_FILE' on the server before going live"

# --- User ------------------------------------------------------------------
APP_USER="$NAME"
APP_GROUP="$NAME"
if [ "$SYSTEM_MODE" = 1 ]; then
  if id -u "$NAME" >/dev/null 2>&1; then
    say "system user '$NAME' already exists"
  else
    useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$NAME"
    say "created system user '$NAME' (no login)"
  fi
else
  APP_USER="$(id -un)"
  APP_GROUP="$(id -gn)"
  say "rootless install under '$PREFIX' as $APP_USER (no user creation, no systemctl)"
fi

# --- Directories -----------------------------------------------------------
# mkdir -p creates intermediate parents at 0755; that bit us before (the
# data dir itself was created as an intermediate parent at 0755). Every
# directory below gets an explicit chmod right after creation.
mkdir -p "$APP_DIR" "$DATA_DIR" "$BACKUP_DIR" "$ENV_DIR" "$UNIT_DIR" "$(dirname "$CADDY_FILE")" "$DATA_DIR/tmp"
chmod 0750 "$APP_DIR"
chmod 0700 "$DATA_DIR" "$BACKUP_DIR" "$DATA_DIR/tmp"
chmod 0750 "$ENV_DIR"

# --- Environment + keys ----------------------------------------------------
if [ -e "$ENV_FILE" ] && [ "$FORCE_ENV" = 0 ]; then
  die "env file already exists: $ENV_FILE — refusing to overwrite keys; re-run with --force-env to regenerate"
fi
MFA_KEY="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
BACKUP_KEY="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
[ "$MFA_KEY" != "$BACKUP_KEY" ] || die "generated identical MFA and backup keys; refusing"
( umask 077
  cat > "$ENV_FILE" <<EOF
# Generated by deploy/install.sh on $(date -u +%Y-%m-%dT%H:%M:%SZ). Never commit.
NODE_ENV=production
APP_ORIGIN=https://$DOMAIN
AUTH_HOST=127.0.0.1
AUTH_PORT=8787
AUTH_DATABASE_PATH=$DATA_DIR/planora.sqlite
AUTH_TRUSTED_PROXY_IP=127.0.0.1
MFA_ENCRYPTION_KEY=$MFA_KEY
BACKUP_ENCRYPTION_KEY=$BACKUP_KEY
BACKUP_DIRECTORY=$BACKUP_DIR
EOF
)
chmod 0600 "$ENV_FILE"
if [ "$SYSTEM_MODE" = 1 ]; then chown "$APP_USER:$APP_GROUP" "$ENV_FILE"; fi
say "env file written: $ENV_FILE (0600, $APP_USER)"
echo "install: IMPORTANT — copy BACKUP_ENCRYPTION_KEY from $ENV_FILE to a secure OFFLINE location now."
echo "install: Losing that key makes every encrypted backup unrecoverable; it is NOT stored anywhere else."
echo "install: (Known limitation: MFA and backup keys still share this one env file on the host — see issue #66.)"

# --- Application files -----------------------------------------------------
# rsync -a preserves the checkout's modes (770/660 in some checkouts), so
# normalize explicitly afterwards: code 0750/0640, deploy scripts 0750.
# --no-owner/--no-group keeps rsync usable for rootless installs.
rsync -a --no-owner --no-group --delete \
  --exclude=.git --exclude=node_modules --exclude=data --exclude=backups \
  --exclude=.env --exclude=dist \
  "$SOURCE/" "$APP_DIR/"
find "$APP_DIR" -type d -exec chmod 0750 {} +
find "$APP_DIR" -type f -exec chmod 0640 {} +
find "$APP_DIR/deploy" -name '*.sh' -exec chmod 0750 {} +
if [ "$SYSTEM_MODE" = 1 ]; then chown -R "$APP_USER:$APP_GROUP" "$APP_DIR" "$DATA_DIR"; fi
say "application synced to $APP_DIR (dirs 0750, files 0640)"

# --- Build -----------------------------------------------------------------
# npm ci (full deps, needed to build) + build + prune dev deps.
run_build() {
  if [ "$SYSTEM_MODE" = 1 ]; then
    runuser -u "$APP_USER" -- sh -c "cd '$APP_DIR' && HOME='$DATA_DIR' npm ci --no-audit --no-fund && npm run build && npm prune --omit=dev"
  else
    ( cd "$APP_DIR" && HOME="$DATA_DIR" npm ci --no-audit --no-fund && npm run build && npm prune --omit=dev )
  fi
}
run_build
say "npm ci + build + prune --omit=dev OK"
# Caddy (running as its own user) must read the static build: open dist only.
if [ -d "$APP_DIR/dist" ]; then
  find "$APP_DIR/dist" -type d -exec chmod 0755 {} +
  find "$APP_DIR/dist" -type f -exec chmod 0644 {} +
fi

# --- Units + Caddyfile -----------------------------------------------------
render_unit() {
  local template="$1" target="$2"
  sed -e "s|/usr/bin/node|$NODE_BIN|g" \
      -e "s|/srv/planora|$APP_DIR|g" \
      -e "s|/etc/planora|$ENV_DIR|g" \
      -e "s|/var/lib/planora|$DATA_DIR|g" \
      -e "s|planora\.env|$ENV_NAME|g" \
      -e "s|planora-offsite-backup|$NAME-offsite-backup|g" \
      -e "s|planora-local-backup|$NAME-local-backup|g" \
      -e "s|planora-backup|$NAME-backup|g" \
      -e "s|planora-api|$NAME-api|g" \
      -e "s|^StateDirectory=planora\$|StateDirectory=$NAME|" \
      -e "s|^User=planora\$|User=$APP_USER|" \
      -e "s|^Group=planora\$|Group=$APP_GROUP|" \
      "$template" > "$target"
  chmod 0644 "$target"
}
for unit in planora-api.service planora-backup.service planora-backup.timer planora-offsite-backup.service planora-offsite-backup.timer; do
  render_unit "$SOURCE/deploy/$unit" "$UNIT_DIR/${unit/planora-/$NAME-}"
done
sed -e "s|{\$PLANORA_DOMAIN}|$DOMAIN|g" \
    -e "s|/srv/planora/dist|$APP_DIR/dist|g" \
    "$SOURCE/deploy/Caddyfile.example" > "$CADDY_FILE"
chmod 0644 "$CADDY_FILE"
say "units installed in $UNIT_DIR; Caddyfile rendered at $CADDY_FILE for $DOMAIN"

if command -v systemd-analyze >/dev/null; then
  # shellcheck disable=SC2206
  UNITS=( "$UNIT_DIR/$NAME-api.service" "$UNIT_DIR/$NAME-backup.service" "$UNIT_DIR/$NAME-backup.timer" "$UNIT_DIR/$NAME-offsite-backup.service" "$UNIT_DIR/$NAME-offsite-backup.timer" )
  systemd-analyze verify "${UNITS[@]}"
  say "systemd-analyze verify clean on all 5 units"
else
  warn "systemd-analyze not found — units were not verified; run it on the server"
fi

# --- systemd activation (system mode only) ---------------------------------
SYSTEMD_RUNNING=0
if [ "$SYSTEM_MODE" = 1 ] && [ -d /run/systemd/system ] && command -v systemctl >/dev/null; then
  SYSTEMD_RUNNING=1
  systemctl daemon-reload
  # The backup timer is daily 03:00. The offsite timer is opt-in only: it
  # needs a real rclone remote (BACKUP_OFFSITE_REMOTE) and is NOT enabled.
  systemctl enable --now "$NAME-backup.timer"
  systemctl enable --now "$NAME-api.service"
  say "enabled $NAME-backup.timer (daily 03:00) and $NAME-api.service"
elif [ "$SYSTEM_MODE" = 1 ]; then
  warn "systemd is not running here — units installed but not started; run systemctl daemon-reload + enable on the host"
fi

# --- Live verification -----------------------------------------------------
# Runs a command with the generated env file loaded (plus a persistent
# TMPDIR, never the small /tmp tmpfs) as the app user when applicable.
run_with_env() {
  if [ "$SYSTEM_MODE" = 1 ]; then
    local cmd=""
    for arg in "$@"; do cmd="$cmd $(printf '%q' "$arg")"; done
    runuser -u "$APP_USER" -- bash -c "set -a; . $(printf '%q' "$ENV_FILE"); set +a; export TMPDIR=$(printf '%q' "$DATA_DIR/tmp") BACKUP_DIRECTORY=$(printf '%q' "$BACKUP_DIR"); cd $(printf '%q' "$APP_DIR") && exec$cmd"
  else
    ( set -a; . "$ENV_FILE"; set +a
      export TMPDIR="$DATA_DIR/tmp" BACKUP_DIRECTORY="$BACKUP_DIR"
      cd "$APP_DIR" && exec "$@" )
  fi
}

wait_for_health() {
  local base="$1" i=0
  until curl -fsS "$base/api/health" 2>/dev/null | grep -q '"ok":true'; do
    i=$((i + 1))
    [ "$i" -lt 30 ] || { echo "--- server log ($SMOKE_LOG) ---" >&2; [ -n "$SMOKE_LOG" ] && [ -f "$SMOKE_LOG" ] && tail -30 "$SMOKE_LOG" >&2; die "API did not become healthy at $base/api/health"; }
    sleep 1
  done
  say "live: GET /api/health {ok:true}"
}

verify_live() {
  local base="$1"
  local code body
  code="$(curl -s -o /dev/null -w '%{http_code}' "$base/api/health/ready")"
  [ "$code" = 200 ] || die "live: /api/health/ready returned HTTP $code (expected 200)"
  say "live: GET /api/health/ready 200"
  body="$(curl -fsS "$base/api/metrics")"
  echo "$body" | grep -q '"routes"' || die "live: /api/metrics did not return aggregated routes"
  echo "$body" | grep -q '/api/health' || die "live: /api/metrics has no /api/health route yet"
  say "live: GET /api/metrics aggregated"
  run_with_env node server/backup-cli.mjs create >/dev/null \
    || die "live: backup create failed"
  say "live: backup created in $BACKUP_DIR"
  local drill
  drill="$(run_with_env node scripts/restore-drill.mjs)" \
    || die "live: restore drill failed"
  echo "$drill" | grep -q '"drill": "PASS"' || die "live: restore drill did not report PASS"
  echo "$drill" | grep -q '"schema_version": 23' || warn "live: drill schema version is not 23 — check the report"
  say "live: restore drill PASS"
  echo "$drill"
}

if [ "$DO_VERIFY" = 1 ]; then
  if [ "$SYSTEMD_RUNNING" = 1 ]; then
    wait_for_health "http://127.0.0.1:8787"
    SMOKE_LOG="$DATA_DIR/smoke.log"
    verify_live "http://127.0.0.1:8787"
  else
    # Direct smoke run on a test port (NODE_ENV=test), same env file, same
    # data dir. Used by --prefix installs and by hosts without systemd.
    SMOKE_LOG="$DATA_DIR/smoke.log"
    ( set -a; . "$ENV_FILE"; set +a
      export NODE_ENV=test AUTH_PORT="$SMOKE_PORT" APP_ORIGIN="http://127.0.0.1:$SMOKE_PORT" AUTH_TRUSTED_PROXY_IP="" TMPDIR="$DATA_DIR/tmp" BACKUP_DIRECTORY="$BACKUP_DIR"
      cd "$APP_DIR" && exec node server/index.mjs ) >"$SMOKE_LOG" 2>&1 &
    SMOKE_PID=$!
    trap 'kill $SMOKE_PID 2>/dev/null || true' EXIT
    wait_for_health "http://127.0.0.1:$SMOKE_PORT"
    verify_live "http://127.0.0.1:$SMOKE_PORT"
    kill "$SMOKE_PID" 2>/dev/null || true
    wait "$SMOKE_PID" 2>/dev/null || true
    trap - EXIT
  fi
else
  say "live verification skipped (--no-verify)"
fi

say "done: $NAME installed for https://$DOMAIN"
say "app: $APP_DIR | data: $DATA_DIR | env: $ENV_FILE | units: $UNIT_DIR"
if [ "$CADDY_OK" = 0 ]; then
  say "remaining on the server: install caddy, then: caddy validate --config $CADDY_FILE && systemctl reload caddy"
fi
if [ "$SYSTEM_MODE" = 1 ]; then
  say "remaining: real domain + DNS + TLS, offsite remote (BACKUP_OFFSITE_REMOTE), alerting"
fi
