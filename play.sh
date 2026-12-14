#!/bin/bash
# Cube Tunnel Racer -- serve the game locally and open it in its own Chrome window
cd "$(dirname "$0")"
PORT=8780
if ! ss -ltn | grep -q ":$PORT "; then
  nohup python3 -m http.server $PORT --bind 127.0.0.1 > /tmp/cubetunnelracer_http.log 2>&1 &
  sleep 0.7
fi
CHROME=$(command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser)
"$CHROME" --user-data-dir="$HOME/.cache/cubetunnelracer-chrome" --no-first-run --autoplay-policy=no-user-gesture-required \
  --start-fullscreen --app="http://127.0.0.1:$PORT/index.html" >/dev/null 2>&1 &
