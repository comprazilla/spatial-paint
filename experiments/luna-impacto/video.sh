#!/bin/bash
set -eu
cd "$(dirname "$0")"
dir=/tmp/luna-hit
mkdir -p "$dir/frames"
magick mogrify -path "$dir/frames" -background '#f3f1ec' -alpha remove -alpha off "$dir"/web???.png
ffmpeg -loglevel error -y -stream_loop 3 -framerate 30 -i "$dir/frames/web%03d.png" -c:v libx264 -crf 16 -threads 3 -pix_fmt yuv420p -movflags +faststart -metadata comment="Movimento procedural da Luna" impacto.mp4
