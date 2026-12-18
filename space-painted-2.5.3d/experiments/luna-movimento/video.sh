#!/bin/bash
set -eu
cd "$(dirname "$0")"
dir=/tmp/luna-mov
mkdir -p "$dir/frames"
magick mogrify -path "$dir/frames" -background '#f3f1ec' -alpha remove -alpha off "$dir"/web???.png
ffmpeg -loglevel error -y -stream_loop 3 -framerate 30 -i "$dir/frames/web%03d.png" -c:v libx264 -crf 16 -threads 3 -pix_fmt yuv420p -movflags +faststart -metadata comment="Movimento adaptado de Bandai Namco Research Inc. Dataset 1 walk_normal_001 CC BY-NC 4.0 https://creativecommons.org/licenses/by-nc/4.0/" caminhada.mp4
