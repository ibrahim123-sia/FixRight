#!/usr/bin/env bash
# Runs all sites locally: FixRight on 8080, plumber 8081, hvac 8082, electrician 8083,
# plumber2 8084, hvac2 8085. FixRight's links and router are pointed at the local sites.
# The router needs GROQ_API_KEY (and optionally GEMINI_API_KEY) in the environment.
# To load them from a local env file without printing them:
#   DEV_ENV_FILE=/path/to/.env bash scripts/dev-all.sh
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -n "${DEV_ENV_FILE:-}" ]; then
  for name in GROQ_API_KEY GEMINI_API_KEY; do
    value="$(grep -E "^${name}=" "$DEV_ENV_FILE" | head -1 | cut -d= -f2- | tr -d '\r"'"'" || true)"
    if [ -n "$value" ]; then export "$name=$value"; fi
  done
fi
export BOOKINGS_PIN="${BOOKINGS_PIN:-482913}"
node scripts/dev-server.mjs sites/plumber --port 8081 &
node scripts/dev-server.mjs sites/hvac --port 8082 &
node scripts/dev-server.mjs sites/electrician --port 8083 &
node scripts/dev-server.mjs sites/plumber2 --port 8084 &
node scripts/dev-server.mjs sites/hvac2 --port 8085 &
node scripts/dev-server.mjs sites/fixright --port 8080 \
  --replace "https://fixright-plumber.vercel.app=>http://127.0.0.1:8081" \
  --replace "https://fixright-hvac.vercel.app=>http://127.0.0.1:8082" \
  --replace "https://fixright-electrician.vercel.app=>http://127.0.0.1:8083" \
  --replace "https://fixright-plumber2.vercel.app=>http://127.0.0.1:8084" \
  --replace "https://fixright-hvac2.vercel.app=>http://127.0.0.1:8085" \
  --replace "https://fixright-rho.vercel.app=>http://127.0.0.1:8080" &
wait
