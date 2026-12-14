#!/bin/bash
# Cube Tunnel Racer -- serve the game, pause padmouse (controller->mouse) while playing, restore it after
cd "$(dirname "$0")"
PORT=8780
# serve.py = static files + POST /replay, so every race is saved to replays/ (film.mjs turns one into smooth 60 fps video)
pkill -f "http.server $PORT" 2>/dev/null && sleep 0.4
if ! ss -ltn | grep -q ":$PORT "; then
  nohup python3 serve.py $PORT > /tmp/cubetunnelracer_http.log 2>&1 &
  sleep 0.7
fi
PADMOUSE="$HOME/padmouse/padmouse.py"; HAD_PADMOUSE=0
if pgrep -f "$PADMOUSE" >/dev/null; then HAD_PADMOUSE=1; pkill -f "$PADMOUSE"; fi
CHROME=$(command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser)
"$CHROME" --user-data-dir="$HOME/.cache/cubetunnelracer-chrome" --no-first-run --autoplay-policy=no-user-gesture-required \
  --start-fullscreen --app="http://127.0.0.1:$PORT/index.html?rec" >/dev/null 2>&1
if [ "$HAD_PADMOUSE" = 1 ]; then nohup python3 "$PADMOUSE" >> "$HOME/padmouse/padmouse.log" 2>&1 & fi
