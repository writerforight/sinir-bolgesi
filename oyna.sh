#!/usr/bin/env bash
# Start the local game server (if it is not running) and open the game in the browser.
cd "$(dirname "$0")"
if ! curl -s -o /dev/null http://127.0.0.1:8123/index.html; then
  systemd-run --user --quiet --unit=sandbox-oyun-http python3 "$PWD/serve.py" 2>/dev/null || (python3 serve.py >/dev/null 2>&1 &)
  sleep 1
fi
xdg-open http://127.0.0.1:8123/index.html >/dev/null 2>&1 &
