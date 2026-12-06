#!/usr/bin/env bash
# Local substitute for the GitHub Actions workflow (.github/workflows/ci.yml).
# Runs the same quality gate without any CI service, so a release can be
# verified from a plain checkout: exact locked install, node test suite,
# production/stress/recovery suites, lint, build, dependency audit,
# Playwright E2E and cross-browser smoke. Records the exact source commit
# tested and writes a full log to logs/ci-local-<short-sha>.log (logs/ is
# gitignored; test-results/ cannot hold the log because Playwright wipes
# its output directory at the start of every run).
#
# Usage:
#   bash scripts/ci-local.sh            # full gate
#   SKIP_E2E=1 bash scripts/ci-local.sh # skip the E2E suite
#   SKIP_COMPAT=1 bash scripts/ci-local.sh # skip the cross-browser smoke
#   SKIP_BROWSER_INSTALL=1 bash scripts/ci-local.sh # browsers already installed
#   SKIP_AUDIT=1 bash scripts/ci-local.sh # skip npm audit (e.g. offline proxy)
#
# Exit code is non-zero if any step fails. No step is skipped by default.
set -euo pipefail

cd "$(dirname "$0")/.."

SHA="$(git rev-parse HEAD)"
SHORT_SHA="$(git rev-parse --short HEAD)"
LOG_DIR="logs"
LOG_FILE="$LOG_DIR/ci-local-$SHORT_SHA.log"
mkdir -p "$LOG_DIR"
# Tee everything to the log while still showing it on the terminal.
exec > >(tee "$LOG_FILE") 2>&1

echo "Planora local CI gate"
echo "Commit: $SHA"
echo "Branch: $(git branch --show-current || echo unknown)"
echo "Log: $LOG_FILE"
echo

step() {
  echo "==> $1"
}

step "Verify supported Node.js 24 runtime"
node -e "const major=Number(process.versions.node.split('.')[0]); if (major !== 24) {console.error('Planora CI needs Node.js 24 LTS'); process.exit(1)}"
node -e "require('node:sqlite')"
node --version
npm --version

step "Install exact locked dependencies"
npm ci --no-audit --no-fund

step "Unit, HTTP, SQLite and security regression tests"
npm test

step "Production mode, HTTPS, session cookie and reverse proxy security tests"
npm run test:production

step "1.3 million deterministic security and tenant checks"
npm run test:stress

step "Persistent SQLite recovery and multiprocess concurrency"
npm run test:recovery

step "ESLint and React Hooks quality gate"
npm run lint

step "TypeScript and Vite production build"
npm run build

if [ "${SKIP_AUDIT:-0}" != "1" ]; then
  step "Audit full dependency tree including developer tooling"
  npm audit --audit-level=moderate
else
  echo "==> Audit skipped (SKIP_AUDIT=1)"
fi

if [ "${SKIP_BROWSER_INSTALL:-0}" != "1" ]; then
  step "Install Playwright browsers"
  npx playwright install --with-deps chromium firefox webkit
else
  echo "==> Playwright browser install skipped (SKIP_BROWSER_INSTALL=1)"
fi

if [ "${SKIP_E2E:-0}" != "1" ]; then
  step "Chromium end-to-end tests"
  npm run test:e2e
else
  echo "==> E2E skipped (SKIP_E2E=1)"
fi

if [ "${SKIP_COMPAT:-0}" != "1" ]; then
  step "Cross-browser smoke (Chromium, Firefox, WebKit and Mobile)"
  npm run test:compat
else
  echo "==> Cross-browser smoke skipped (SKIP_COMPAT=1)"
fi

echo
echo "Local CI gate passed for $SHA"
echo "Log: $LOG_FILE"
