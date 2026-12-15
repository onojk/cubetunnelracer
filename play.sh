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
# always run the newest game files: close a game window left open from an earlier launch and drop Chrome's cached copies
pkill -f "user-data-dir=$HOME/.cache/cubetunnelracer-chrome" 2>/dev/null && sleep 1
rm -rf "$HOME/.cache/cubetunnelracer-chrome/Default/Cache" "$HOME/.cache/cubetunnelracer-chrome/Default/Code Cache" 2>/dev/null
CHROME=$(command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser)
if [ "$1" = "rec" ]; then
  # ./play.sh rec -- record a video while you play: the game runs in a 1920x1080 window (half the pixels of full screen,
  # so it stays at a smooth 60 fps while recording) and the screen recorder captures it with the music AND sound effects.
  # Uses a fresh copy of the game profile (same controller setup and high scores) so Chrome honours the window size.
  REC_PROFILE="$HOME/.cache/ctr-rec-chrome"; rm -rf "$REC_PROFILE"; cp -r "$HOME/.cache/cubetunnelracer-chrome" "$REC_PROFILE" 2>/dev/null
  rm -f "$REC_PROFILE"/Singleton*
  python3 - "$REC_PROFILE" <<'PY'
import json, os, sys
p = os.path.join(sys.argv[1], 'Default', 'Preferences')
try:
    d = json.load(open(p)); b = d.get('browser', {}); [b.pop(k, None) for k in ('app_window_placement', 'window_placement')]; json.dump(d, open(p, 'w'))
except Exception: pass
PY
  "$CHROME" --user-data-dir="$REC_PROFILE" --no-first-run --autoplay-policy=no-user-gesture-required \
    --window-position=0,0 --window-size=1920,1080 --app="http://127.0.0.1:$PORT/index.html?rec" >/dev/null 2>&1 &
  CPID=$!
  for i in $(seq 1 40); do
    G=$(xwininfo -root -tree 2>/dev/null | grep '"Cube Tunnel Racer"' | grep -o '1920x1080+[0-9]*+[0-9]*' | head -1); [ -n "$G" ] && break; sleep 0.25
  done
  WIN=$(xwininfo -root -tree | grep '"Cube Tunnel Racer"' | head -1 | awk '{print $1}')
  AX=$(xwininfo -id "$WIN" | awk '/Absolute upper-left X/ {print $4}'); AY=$(xwininfo -id "$WIN" | awk '/Absolute upper-left Y/ {print $4}')
  GEOM="1920x1080+${AX:-0},${AY:-0}" ./rec.sh start
  wait $CPID
  ./rec.sh stop
  # carry high scores / controller setup from the recording session back to the normal game profile
  if [ -d "$REC_PROFILE/Default/Local Storage" ]; then rm -rf "$HOME/.cache/cubetunnelracer-chrome/Default/Local Storage"; cp -r "$REC_PROFILE/Default/Local Storage" "$HOME/.cache/cubetunnelracer-chrome/Default/"; fi
  if [ "$HAD_PADMOUSE" = 1 ]; then nohup python3 "$PADMOUSE" >> "$HOME/padmouse/padmouse.log" 2>&1 & fi
  exit 0
fi
"$CHROME" --user-data-dir="$HOME/.cache/cubetunnelracer-chrome" --no-first-run --autoplay-policy=no-user-gesture-required \
  --start-fullscreen --app="http://127.0.0.1:$PORT/index.html?rec" >/dev/null 2>&1 &
CPID=$!
# give the game window keyboard/controller focus straight away (Chrome ignores the gamepad in a window that isn't focused)
if command -v xdotool >/dev/null; then
  for i in $(seq 1 40); do
    W=$(xdotool search --onlyvisible --name "Cube Tunnel Racer" 2>/dev/null | tail -1)
    if [ -n "$W" ]; then xdotool windowactivate "$W" 2>/dev/null; break; fi
    sleep 0.25
  done
fi
wait $CPID
if [ "$HAD_PADMOUSE" = 1 ]; then nohup python3 "$PADMOUSE" >> "$HOME/padmouse/padmouse.log" 2>&1 & fi
