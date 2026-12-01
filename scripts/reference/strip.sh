#!/usr/bin/env bash
# Frames at 6 fps across a short window, timestamped, tiled — for reading a
# text animation or transition by eye.
#
#   scripts/reference/strip.sh <ref.mp4> <start-s> <duration-s> <rows> <out.jpg>
set -euo pipefail
ffmpeg -v error -y -ss "$2" -t "$3" -i "$1" \
  -vf "fps=6,scale=400:-1,drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial.ttf:text='%{pts\:flt\:$2}':x=4:y=4:fontsize=18:fontcolor=yellow:box=1:boxcolor=black@0.7,tile=6x$4" \
  -frames:v 1 "$5"
