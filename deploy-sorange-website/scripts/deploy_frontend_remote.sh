#!/usr/bin/env bash
set -euo pipefail

readonly ROOT_DIR="/root/app/super-orange-web"
readonly NEXT_DIR="$ROOT_DIR/frontend-next"
readonly OUT_DIR="$NEXT_DIR/out"
readonly DIST_DIR="$ROOT_DIR/frontend/dist"
readonly BACKUP_ROOT="/root/backups/sorange-frontend"
readonly PRODUCTION_URL="https://www.sorange.cn/"

log() {
  printf '[sorange-deploy] %s\n' "$*"
}

fail() {
  printf '[sorange-deploy] ERROR: %s\n' "$*" >&2
  exit 1
}

usage() {
  printf '%s\n' \
    'Usage:' \
    '  deploy_frontend_remote.sh deploy' \
    '  deploy_frontend_remote.sh verify' \
    '  deploy_frontend_remote.sh rollback /root/backups/sorange-frontend/<timestamp>'
}

require_command() {
  command -v "$1" >/dev/null 2>&1 || fail "missing command: $1"
}

check_layout() {
  [[ -d "$ROOT_DIR/.git" ]] || fail "repository not found: $ROOT_DIR"
  [[ -d "$NEXT_DIR" ]] || fail "Next.js source not found: $NEXT_DIR"
  [[ -d "$DIST_DIR" ]] || fail "live static root not found: $DIST_DIR"
  [[ -f "$ROOT_DIR/backend/.env" ]] || fail "backend environment file is missing"
}

verify_runtime() {
  cd "$ROOT_DIR"
  docker compose exec -T nginx nginx -t
  curl \
    --connect-timeout 10 \
    --max-time 30 \
    --fail \
    --silent \
    --show-error \
    -H 'Cache-Control: no-cache' \
    -o /dev/null \
    "$PRODUCTION_URL"
  log "production homepage is reachable: $PRODUCTION_URL"
}

build_frontend() {
  cd "$NEXT_DIR"
  npm ci
  npm test
  [[ "$OUT_DIR" == "$NEXT_DIR/out" ]] || fail "refusing to clean unexpected output path: $OUT_DIR"
  rm -rf "$OUT_DIR"
  unset NEXT_PUBLIC_BASE_PATH
  npm run build
  [[ -f "$OUT_DIR/index.html" ]] || fail "Next.js export did not create out/index.html"

  if grep -qE '/agent/(_next|workbuddy-assets|space-scroll)' "$OUT_DIR/index.html"; then
    fail "root production build still contains /agent asset paths"
  fi
}

backup_live_site() {
  local timestamp backup_dir
  timestamp="$(date -u +'%Y%m%dT%H%M%SZ')"
  backup_dir="$BACKUP_ROOT/$timestamp"
  mkdir -p "$backup_dir"
  rsync -a --link-dest="$DIST_DIR/" "$DIST_DIR/" "$backup_dir/"
  printf '%s\n' "$backup_dir"
}

publish_export() {
  local next_owned

  for next_owned in _next workbuddy-assets space-scroll; do
    if [[ -d "$OUT_DIR/$next_owned" ]]; then
      mkdir -p "$DIST_DIR/$next_owned"
      rsync -a --delete "$OUT_DIR/$next_owned/" "$DIST_DIR/$next_owned/"
    fi
  done

  rsync -a \
    --exclude '_next/' \
    --exclude 'workbuddy-assets/' \
    --exclude 'space-scroll/' \
    "$OUT_DIR/" "$DIST_DIR/"
}

deploy() {
  local backup_dir

  require_command npm
  require_command rsync
  require_command docker
  require_command curl
  check_layout

  cd "$ROOT_DIR"
  log "server Git state before build"
  GIT_PAGER=cat git status --short --branch

  log "running tests and production build"
  build_frontend

  backup_dir="$(backup_live_site)"
  log "live-site backup created: $backup_dir"

  log "publishing static export"
  publish_export
  verify_runtime
  log "deployment completed; browser-level acceptance verification is still required"
}

rollback() {
  local requested_path resolved_path
  requested_path="${1:-}"
  [[ -n "$requested_path" ]] || fail "rollback requires an exact backup directory"
  resolved_path="$(realpath -e "$requested_path")"

  case "$resolved_path/" in
    "$BACKUP_ROOT"/*/) ;;
    *) fail "rollback path is outside $BACKUP_ROOT" ;;
  esac

  [[ -f "$resolved_path/index.html" ]] || fail "backup does not contain index.html: $resolved_path"
  check_layout
  rsync -a --delete "$resolved_path/" "$DIST_DIR/"
  verify_runtime
  log "rollback completed from: $resolved_path"
}

case "${1:-}" in
  deploy)
    deploy
    ;;
  verify)
    require_command docker
    require_command curl
    check_layout
    verify_runtime
    ;;
  rollback)
    require_command rsync
    require_command docker
    require_command curl
    rollback "${2:-}"
    ;;
  -h|--help|help)
    usage
    ;;
  *)
    usage >&2
    exit 2
    ;;
esac
