#!/usr/bin/env bash
# bash experiments/verso/encode.sh verso archive [output directory]
set -euo pipefail
name=${1:-verso}
edition=${2:-archive}
cd "${3:-dist/verso}"
mkdir -p "$edition"
audio=256
limit=20000000
case "$name" in
  verso) title="실의 숲 · 뒷면"; width=900; rate=1660 ;;
  inside) title="같은 열한 초"; width=900; rate=4040 ;;
  hollow) title="꽃에서 멀어진 뒤"; width=1200; rate=3160 ;;
  fork) title="한 번 늦춰 읽은 뒤"; width=1080; rate=4460 ;;
  *) exit 2 ;;
esac
if [[ $edition == mobile ]]; then
  limit=11100000
  case "$name" in
    verso) width=720; rate=848; audio=208 ;;
    inside) rate=2300; audio=224 ;;
    hollow) rate=1680; audio=224 ;;
    fork) rate=3180; audio=224 ;;
  esac
elif [[ $edition != archive ]]; then exit 2; fi

# Chromium canvas JPEG is full range 601. Keep a tagged 709 video for phones.
file="$edition/$name"
raw="$name.silent.mp4"
range=$(ffprobe -v error -select_streams v:0 -show_entries stream=color_range -of csv=p=0 "$raw" | head -n1)
in=tv
if [[ $range == pc ]]; then in=full; fi
vf="scale=$width:-2:in_range=$in:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format=yuv420p,setsar=1"
ff=(ffmpeg -nostdin -loglevel error -y -threads 2 -filter_threads 2)
flags=(-i "$raw" -an -vf "$vf" -c:v libx264 -preset slow -threads 3 -pix_fmt yuv420p -g 150
  -b:v "${rate}k" -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -passlogfile "$file")
"${ff[@]}" "${flags[@]}" -pass 1 -f null -
"${ff[@]}" "${flags[@]}" -pass 2 "$file.picture.mp4"
# Repeat the compressed pictures bit for bit for the listening study.
repeat=()
if [[ $name == inside ]]; then repeat=(-stream_loop 2); fi
"${ff[@]}" "${repeat[@]}" -i "$file.picture.mp4" -f f32le -ar 48000 -ac 2 -i "$name.f32" \
  -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a "${audio}k" -movflags +faststart \
  -metadata title="$title" "$file.mp4"
size=$(wc -c < "$file.mp4")
echo "$file.mp4 $size"
if (( size >= limit )); then echo "Exceeded download limit" >&2; exit 1; fi
