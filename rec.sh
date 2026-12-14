#!/bin/bash
# rec.sh start|stop -- record the screen (GPU-encoded, 60 fps) + game audio (music AND sound effects) for videos
#   GEOM="1920x1080+0,0" rec.sh start   records just that rectangle (default: the whole 2560x1600 screen, scaled to 1920x1200)
case "$1" in
  start)
    OUT=~/cubetunnelracer/recordings/play_$(date +%Y%m%d_%H%M%S).mp4; mkdir -p ~/cubetunnelracer/recordings
    SINK="$(pactl get-default-sink).monitor"
    if [ -n "$GEOM" ]; then SIZE=${GEOM%%+*}; OFF=${GEOM#*+}; VF='format=nv12,hwupload'; else SIZE=2560x1600; OFF=0,0; VF='format=nv12,hwupload,scale_vaapi=w=1920:h=1200'; fi
    nohup ffmpeg -hide_banner -loglevel warning -y -thread_queue_size 1024 -f x11grab -draw_mouse 0 -framerate 60 -video_size "$SIZE" -i ":0.0+$OFF" \
      -thread_queue_size 1024 -f pulse -i "$SINK" -vaapi_device /dev/dri/renderD128 \
      -vf "$VF" -c:v h264_vaapi -qp 20 -c:a aac -b:a 192k "$OUT" </dev/null > /tmp/rec.log 2>&1 &
    echo $! > /tmp/rec.pid; echo "$OUT" > /tmp/rec.out; echo "RECORDING -> $OUT";;
  stop)
    kill -INT "$(cat /tmp/rec.pid)" 2>/dev/null; sleep 2; OUT=$(cat /tmp/rec.out)
    echo "saved $OUT"; ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT";;
esac
