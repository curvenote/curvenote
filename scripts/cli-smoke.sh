#!/usr/bin/env bash
# Submits examples/textonly-article four times through the built CLI to a local SCMS that runs the
# development config on the test database (journals_test), so the developer's data is untouched.
# First, the oldest CLI the SCMS accepts (from npm) checks auth, init and works list against it.
# Needs Postgres and MinIO up (bun run dx:up). CI's E2E SCMS workflow runs this same script.
set -Eeuo pipefail
cd "$(dirname "$0")/.."

scms=platform/scms
config_url=http://localhost:3031/v1/config

if curl -s -o /dev/null "$config_url"; then
  echo "error: something already answers on localhost:3031. Stop that SCMS dev server first." >&2
  exit 1
fi

bun run build:scms
bun run build:cli

DATABASE_URL=$(set -a && . "$scms/.env.test" && echo "$DATABASE_URL")
export DATABASE_URL
export APP_CONFIG_EXTEND="{\"api\":{\"databaseUrl\":\"$DATABASE_URL\"}}"

bun run --cwd "$scms" test:db:reset

[[ -f "$scms/.env" ]] || cp "$scms/.env.sample" "$scms/.env"
log=$(mktemp)
set -m
bun run --cwd "$scms" dev >"$log" 2>&1 &
server=$!
set +m
trap 'kill -- "-$server" 2>/dev/null || true' EXIT

status=0
curl -sS --retry 60 --retry-delay 5 --retry-all-errors -o /dev/null "$config_url" &&
  bun run --cwd "$scms" test:cli-minimum &&
  bun run --cwd "$scms" test:cli-smoke || status=$?

if ((status)); then
  echo "SCMS log ($log):"
  tail -n 200 "$log"
fi
exit "$status"
