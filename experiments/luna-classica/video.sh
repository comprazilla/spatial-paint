#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
dir=/tmp/luna-classica
mkdir -p "$dir"
blender -b Luna.blend -o "$dir/p####" -a
magick montage "$dir"/p00{01,03,05,06,07,08,09,10,11,12,13,14,15,16,17,18,20,23,26,30}.png -tile 5x4 -geometry 260x260+1+1 -background '#d3cec4' ciclo.jpg
ffmpeg -v error -y -framerate 30 -start_number 1 -i "$dir/p%04d.png" -filter_complex '[0:v]split=2[a][b];[a]loop=loop=2:size=30:start=0,setpts=N/(30*TB)[normal];[b]setpts=4*PTS,fps=30,tpad=stop_mode=clone:stop_duration=0.1,trim=end_frame=120[lento];[normal][lento]concat=n=2:v=1:a=0[v]' -map '[v]' -r 30 -c:v libx264 -pix_fmt yuv420p -crf 16 -movflags +faststart Luna.mp4
