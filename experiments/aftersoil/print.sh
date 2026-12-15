#!/usr/bin/env bash
# Usage: bash experiments/aftersoil/print.sh dist/aftersoil hanji mobile
# Run once per title and edition. The output is always below the size guard.
set -euo pipefail
root=${1:-dist/aftersoil}
name=${2:-hanji}
edition=${3:-mobile}
mkdir -p "$root/$edition"
cd "$root"
track=1
audio=256
limit=20000000
case "$name" in
  hanji)
    input=(-i wash-ink.silent.mp4)
    width=1440
    bitrate=3000
    title="한지 · 1초의 간격" ;;
  aftersoil)
    input=(-i portrait-ink.silent.mp4)
    width=900
    bitrate=1620
    title="남은 간격 · 네 세대 뒤" ;;
  listening)
    input=(-stream_loop 2 -i ear-ink.silent.mp4)
    width=1100
    bitrate=2220
    title="한 장면, 세 가지 소리" ;;
  distance)
    input=(-i detail-ink.silent.mp4 -i seat-ink.silent.mp4 -i field-ink.silent.mp4)
    width=1100
    track=3
    bitrate=2470
    title="한지 · 듣는 거리" ;;
  fork)
    input=(-i left-plain.silent.mp4 -i right-plain.silent.mp4)
    width=1080
    track=2
    bitrate=3540
    title="한 번의 도착" ;;
  *) exit 2 ;;
esac
if [[ $edition == mobile ]]; then
  audio=224
  limit=11100000
  case "$name" in
    hanji) width=1080; bitrate=1570 ;;
    aftersoil) width=720; bitrate=799 ;;
    listening) width=900; bitrate=1430 ;;
    distance) width=950; bitrate=1890 ;;
  esac
elif [[ $edition != archive ]]; then
  exit 2
fi
scale="scale=$width:-2:in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format=yuv420p,setsar=1"
if [[ $name == fork ]]; then
  graph="[0:v][1:v]hstack=inputs=2,$scale,drawbox=x=539:y=0:w=2:h=ih:color=0xF7F6F0:t=fill[out]"
elif [[ $name == distance ]]; then
  graph="[0:v][1:v][2:v]concat=n=3:v=1:a=0,fps=30,$scale[out]"
else
  graph="[0:v]$scale[out]"
fi
dest="$edition/$name"
base=(ffmpeg -nostdin -loglevel error -threads 2 -filter_complex_threads 2 "${input[@]}")
video=(-filter_complex "$graph" -map '[out]' -c:v libx264 -pix_fmt yuv420p -preset slow
  -tune film -threads 3 -b:v "${bitrate}k" -g 150 -color_range tv -colorspace bt709
  -color_trc bt709 -color_primaries bt709 -passlogfile "$dest")
"${base[@]}" "${video[@]}" -pass 1 -an -f null -
"${base[@]}" -f f32le -ar 48000 -ac 2 -i "$name.f32" "${video[@]}" -pass 2 -map "$track:a:0" \
  -c:a aac -b:a "${audio}k" -movflags +faststart -metadata title="$title" -y "$dest.mp4"
bytes=$(wc -c < "$dest.mp4")
echo "$dest.mp4 $bytes"
if (( bytes >= limit )); then echo 'Size guard exceeded' >&2; exit 1; fi
