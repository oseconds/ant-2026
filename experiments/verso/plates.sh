#!/usr/bin/env bash
# Still plates are actual frames in the published cuts.
set -euo pipefail
root=${1:-dist/verso}
frame() {
  ffmpeg -loglevel error -nostdin -y -threads 2 -i "$root/archive/$1.mp4" \
    -vf "$2" -frames:v 1 -q:v 2 "$root/$3.jpg"
}
frame verso "select='eq(n,164)+eq(n,688)+eq(n,972)+eq(n,1899)',scale=306:544:flags=lanczos,tile=4x1:padding=3:color=white" passage
frame fork "select='eq(n,184)+eq(n,573)',scale=532:666:flags=lanczos,tile=2x1:padding=4:color=white" plates
frame hollow "select='eq(n,752)+eq(n,865)',scale=550:330:flags=lanczos,tile=2x1:padding=4:color=white" away
