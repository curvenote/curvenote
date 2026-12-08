#!/usr/bin/env bash
# Browser UI smoke test of the SCMS (Playwright). Builds a fresh database, journals_ui, from the
# dev seed and this folder's seed/curve-space.json (made-up works), so the local users
# (prisma/local-users.mts) own works and the site admin has Curve Space; puts the
# local users in the Firebase Auth emulator; then runs the tests in this folder against an SCMS
# dev server on localhost:3033 (the server is started by playwright.config.ts).
#
#   bun run test:ui                     # everything
#   UI_SKIP_DB=1 bun run test:ui        # keep the database from the last run
#   UI_DB=journals_ui_2 UI_PORT=3043 bun run test:ui  # a second run alongside the first
#   bun run test:ui -- --grep Settings  # arguments go to playwright test
#
# Needs Postgres, the Firebase Auth emulator and Mailpit up (bun run dx:up, or docker compose up
# postgres firebase-auth mailpit; the signup tests read their codes from Mailpit), the dev config
# (see DEVELOPMENT.md), the local users' passwords in prisma/.local-users.secrets.json (a JSON
# object of passwords by profile name, see prisma/local-users.mts), and the packages built. Only the
# UI database (journals_ui, or UI_DB) is dropped and recreated: never the dev database (journals).
set -Eeuo pipefail
cd "$(dirname "$0")/../.."

db=${UI_DB:-journals_ui}
# $db goes into DROP DATABASE: only UI test databases are allowed.
[[ $db =~ ^journals_ui[a-z0-9_]*$ ]] || { echo "UI_DB=$db: must start with journals_ui (letters, digits, _)" >&2; exit 1; }
export UI_DATABASE_URL="postgresql://journals:curvenote@localhost:5432/$db?statement_cache_size=0"
export UI_PORT=${UI_PORT:-3033}
# The dev server finds the config schema through .env (VITE_APP_CONFIG_SCHEMA_DIRECTORY).
# Without this, a run with no .env times out waiting for the server.
[[ -f .env ]] || cp .env.sample .env
# The dev server mails the Mailpit that MAILPIT_URL in .env names; the signup tests must read codes
# from the same one. Without it, tests/ui/mailpit.ts keeps its default (localhost:8025).
if [[ -z "${MAILPIT_URL:-}" ]]; then
  MAILPIT_URL=$(sed -n 's/^MAILPIT_URL=//p' .env | tail -n 1 | tr -d "\"'")
  [[ -n $MAILPIT_URL ]] && export MAILPIT_URL || unset MAILPIT_URL
fi
# signup.pw.ts makes its new accounts in the Auth emulator.
export FIREBASE_AUTH_EMULATOR_HOST=${FIREBASE_AUTH_EMULATOR_HOST:-localhost:9099}

if [[ -z "${UI_SKIP_DB:-}" ]]; then
  echo "==> Fresh $db: migrate and seed with the dev seed"
  psql=(docker exec scms-postgres psql -q -v ON_ERROR_STOP=1 -U journals -d postgres)
  "${psql[@]}" -c "DROP DATABASE IF EXISTS $db WITH (FORCE)"
  "${psql[@]}" -c "CREATE DATABASE $db"
  DATABASE_URL=$UI_DATABASE_URL bunx prisma migrate deploy --config=../../prisma.config.ts
  DATABASE_URL=$UI_DATABASE_URL SEED_DATA_DIR=$PWD/tests/ui/seed bun run dev:db:seed

  echo "==> Local users in the Firebase Auth emulator"
  APP_CONFIG_EXTEND="{\"api\":{\"databaseUrl\":\"$UI_DATABASE_URL\"}}" \
    bun run --cwd ../.. dev:local-users
fi

exec playwright test --config tests/ui/playwright.config.ts "$@"
