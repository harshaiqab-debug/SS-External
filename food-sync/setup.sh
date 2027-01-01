#!/bin/bash
# Sets up the private food connector between Claude and the strength app. Safe to
# run again: it updates the connector and keeps the code and the saved meals.
#   ./setup.sh            install or update
#   ./setup.sh update     only bring the connector up to date
#   ./setup.sh newcode    make a new code, if the old one was seen by someone else
set -euo pipefail
cd "$(dirname "$0")/connector"

DEST="$HOME/Library/Application Support/strength-food"
WRANGLER="wrangler@4.177.0"
export WRANGLER_SEND_METRICS=false

command -v npx >/dev/null || { echo "Node.js is missing. Install it from https://nodejs.org, then run this again."; exit 1; }
umask 077
mkdir -p "$DEST"
[ "${1:-}" != "newcode" ] || rm -f "$DEST/code"
[ -s "$DEST/code" ] || printf 'food-%s' "$(openssl rand -hex 24)" > "$DEST/code"
CODE="$(cat "$DEST/code")"

echo "1/3  Setting up your private food connector on Cloudflare (a browser window may open: choose Allow)"
npx --yes "$WRANGLER" whoami 2>/dev/null | grep -q "Account ID" || npx --yes "$WRANGLER" login
rm -f "$DEST/deploy.log"
WRANGLER_OUTPUT_FILE_PATH="$DEST/deploy.log" npx --yes "$WRANGLER" deploy
[ "${1:-}" != "update" ] || { echo "The food connector is up to date."; exit 0; }
printf '%s' "$CODE" | npx --yes "$WRANGLER" secret put CODE
HOST="$(grep -Eo '[A-Za-z0-9.-]+\.workers\.dev' "$DEST/deploy.log" | head -1 || true)"
[ -n "$HOST" ] || { echo "Cloudflare didn't give an address for the connector. Run this again."; exit 1; }

printf 'https://%s/mcp/%s' "$HOST" "$CODE" | pbcopy
open "https://claude.ai/customize/connectors" || true
cat <<TEXT

2/3  Add it to Claude. Its address is copied, and claude.ai is opening.
     a. Choose Add, then Add custom connector.
     b. Name: Food log
        Address: paste it (Command-V)
        If it asks about sign-in, choose No sign-in.
     c. Choose Add. Then, under Tool permissions, set the tools to Always allow.

TEXT
read -r -p "Press Return when that is done. "

printf 'https://%s/#%s' "$HOST" "$CODE" | pbcopy
cat <<TEXT

3/3  Connect the strength app. Your food code is copied. On your iPhone, open the
     app, go to Food, then Food setup, and paste it under Claude:

  https://$HOST/#$CODE

Keep the address and the code to yourself: they open your food log.
TEXT
