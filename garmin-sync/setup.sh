#!/bin/bash
# Sets up automatic workouts to Garmin on this Mac. Safe to run again: it updates
# everything and keeps the setup code.
#   ./setup.sh            install or update
#   ./setup.sh update     only bring the helper and the inbox up to date
#   ./setup.sh code       copy the setup code again, to connect another device
#   ./setup.sh remove     stop the helper and delete what it stored on this Mac
set -euo pipefail
cd "$(dirname "$0")"

DEST="$HOME/Library/Application Support/strength-garmin"
LABEL="local.strength-garmin"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

stop_helper() { launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true; }

if [ "${1:-}" = "remove" ]; then
  stop_helper
  rm -f "$PLIST"
  rm -rf "$DEST"
  echo "Removed from this Mac. The inbox stays on Cloudflare: delete the Worker \"strength-inbox\" there."
  exit 0
fi

if [ "${1:-}" = "code" ]; then
  [ -f "$DEST/config.json" ] || { echo "The helper isn't set up on this Mac yet. Run setup.sh first."; exit 1; }
  "$DEST/venv/bin/python" -c 'import json,sys; c=json.load(open(sys.argv[1])); print(c["url"]+"/#"+c["code"], end="")' "$DEST/config.json" | pbcopy
  echo "Your setup code is copied. Open the app on the other device, and paste it in Settings. Keep it to yourself."
  exit 0
fi

if [ "${1:-}" = "update" ]; then
  [ -f "$DEST/config.json" ] || { echo "The helper isn't set up on this Mac yet. Run setup.sh without \"update\"."; exit 1; }
  cp inbox/worker.ts "$DEST/inbox/"
  (
    cd "$DEST/inbox"
    export WRANGLER_SEND_METRICS=false
    npx --yes wrangler@4.177.0 whoami 2>/dev/null | grep -q "Account ID" || npx --yes wrangler@4.177.0 login
    npx --yes wrangler@4.177.0 deploy
  )
  cp helper/garmin_sync.py "$DEST/garmin_sync.py"
  launchctl kickstart "$DOMAIN/$LABEL"
  echo "The Garmin helper and inbox are up to date."
  exit 0
fi

command -v npx >/dev/null || { echo "Node.js is missing. Install it from https://nodejs.org, then run this again."; exit 1; }
PY=""
for p in python3.14 python3.13 python3.12 python3; do
  if command -v "$p" >/dev/null && "$p" -c 'import sys; sys.exit(sys.version_info < (3, 12))'; then PY="$p"; break; fi
done

umask 077
mkdir -p "$DEST/inbox" "$DEST/tokens" "$HOME/Library/LaunchAgents"

echo "1/4  Installing the helper"
if [ -n "$PY" ]; then
  "$PY" -m venv --clear "$DEST/venv"
elif command -v uv >/dev/null; then
  uv venv --quiet --clear --seed --python 3.13 "$DEST/venv"
else
  echo "Python 3.12 or newer is missing. Install it from https://www.python.org/downloads/, then run this again."
  exit 1
fi
"$DEST/venv/bin/pip" install --quiet --disable-pip-version-check garminconnect==0.3.24 curl_cffi requests
cp helper/garmin_sync.py "$DEST/garmin_sync.py"

echo "2/4  Setting up your private inbox on Cloudflare (a browser window may open: choose Allow)"
cp inbox/worker.ts "$DEST/inbox/"
# keep the copy that already knows its storage
[ -f "$DEST/inbox/wrangler.jsonc" ] || cp inbox/wrangler.jsonc "$DEST/inbox/"
CODE=""
if [ -f "$DEST/config.json" ]; then
  CODE="$("$DEST/venv/bin/python" -c 'import json,sys; print(json.load(open(sys.argv[1]))["code"])' "$DEST/config.json")"
fi
[ -n "$CODE" ] || CODE="$(openssl rand -hex 24)"
(
  cd "$DEST/inbox"
  export WRANGLER_SEND_METRICS=false
  npx --yes wrangler@4.177.0 whoami 2>/dev/null | grep -q "Account ID" || npx --yes wrangler@4.177.0 login
  rm -f deploy.log
  # no pipe here: a new Cloudflare account is asked to choose its address
  WRANGLER_OUTPUT_FILE_PATH="$DEST/inbox/deploy.log" npx --yes wrangler@4.177.0 deploy
  printf '%s' "$CODE" | npx --yes wrangler@4.177.0 secret put CODE
)
HOST="$(grep -Eo '[A-Za-z0-9.-]+\.workers\.dev' "$DEST/inbox/deploy.log" | head -1 || true)"
URL="https://$HOST"
[ -n "$HOST" ] || { echo "Cloudflare didn't give an address for the inbox. Nothing is running yet."; exit 1; }
printf '{"url": "%s", "code": "%s"}\n' "$URL" "$CODE" > "$DEST/config.json"

echo "3/4  Garmin"
if [ -z "$(ls "$DEST/tokens")" ] || [ "${1:-}" = "signin" ]; then
  "$DEST/venv/bin/python" "$DEST/garmin_sync.py" login
fi

echo "4/4  Starting the helper"
cat > "$PLIST" <<PLIST_END
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array>
    <string>$DEST/venv/bin/python</string>
    <string>$DEST/garmin_sync.py</string>
  </array>
  <key>StartInterval</key><integer>300</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>/dev/null</string>
  <key>StandardErrorPath</key><string>$DEST/last-error.log</string>
</dict></plist>
PLIST_END
stop_helper
launchctl bootstrap "$DOMAIN" "$PLIST"

printf '%s/#%s' "$URL" "$CODE" | pbcopy
echo
echo "Done. Your setup code is copied. On your iPhone, open the app's Settings and paste it under Garmin:"
echo
echo "  $URL/#$CODE"
echo
echo "Keep it to yourself: it opens your inbox."
