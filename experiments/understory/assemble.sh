#!/usr/bin/env bash
# Run from the repository root. The folder holds the reusable takes and stems.
# Supply a fresh folder to record again after a change to the world or camera.
set -eu
name=${1:-crossing}
folder=${2:-dist/understory}
mkdir -p "$folder"
base="$PWD/experiments/understory"
out="$(cd "$folder" && pwd)"
movie="$out/$name.mp4"

capture() {
  if [ ! -s "$out/$1.silent.mp4" ]; then node "$base/film.js" "$1" "$out"; fi
}
record() {
  local path="$out/$1.$2${3:+.$3}.f32le"
  if [ ! -s "$path" ]; then node "$base/render.js" "$1" "$2" "$out" "${3:-}"; fi
}
encode() { ffmpeg -nostdin -hide_banner -loglevel error -y "$@"; }
pcm=(-f f32le -ar 24000 -ac 2)
aac=(-c:a aac -b:a 192k -movflags +faststart)

# Take two passes on the longer pieces so wrapping in base64 stays under 40 MB.
long_take() {
  local frame=$1 bitrate=$2 audio=$3 gain=$4 attack=$5 release=$6 fade=$7
  local video=(-map 0:v -vf "scale=$frame:flags=lanczos" -c:v libx264
    -threads 3 -b:v "$bitrate" -passlogfile "$out/$name" -preset slow -pix_fmt yuv420p)
  encode -i "$out/$name.silent.mp4" "${video[@]}" -pass 1 -an -f null -
  encode -i "$out/$name.silent.mp4" "${pcm[@]}" -i "$audio" "${video[@]}" -pass 2 -map 1:a \
    -af "volume=${gain}dB,aresample=48000,afade=t=in:d=$attack,afade=t=out:st=$release:d=$fade" \
    "${aac[@]}" "$movie"
}

case "$name" in
  crossing)
    capture crossing
    record crossing resonance
    record crossing resonance centre
    encode "${pcm[@]}" -i "$out/crossing.resonance.f32le" "${pcm[@]}" -i "$out/crossing.resonance.centre.f32le" \
      -filter_complex "[0:a][1:a]amix=inputs=2:weights='0.31 0.69':normalize=0" -f f32le "$out/mix.f32le"
    long_take 1100:660 2840k "$out/mix.f32le" 1.8 0.32 70.56 1.44
    ;;
  colony)
    capture colony
    record colony resonance
    long_take 1000:600 1695k "$out/colony.resonance.f32le" 2.8 0.26 118.9 1.1
    ;;
  pair)
    capture pair
    capture apart
    record pair resonance
    encode -i "$out/apart.silent.mp4" -i "$out/pair.silent.mp4" "${pcm[@]}" -i "$out/pair.resonance.f32le" \
      -filter_complex '[0:v]scale=900:540:flags=lanczos,pad=900:544:0:0:color=white[a];
        [1:v]scale=900:540:flags=lanczos[b];[a][b]vstack[v];
        [2:a]aresample=48000,afade=t=in:d=0.08,afade=t=out:st=23.53:d=0.47[m]' \
      -map '[v]' -map '[m]' -c:v libx264 -threads 3 -crf 20 -preset fast -pix_fmt yuv420p "${aac[@]}" "$movie"
    ;;
  seed)
    capture relay
    record relay resonance
    record quiet resonance 17
    record relay resonance 17
    encode -stream_loop 2 -i "$out/relay.silent.mp4" "${pcm[@]}" -i "$out/relay.resonance.f32le" \
      "${pcm[@]}" -i "$out/quiet.resonance.17.f32le" "${pcm[@]}" -i "$out/relay.resonance.17.f32le" \
      -filter_complex '[1:a]volume=4dB,afade=t=in:d=0.07,afade=t=out:st=7.79:d=0.21[a];
        [2:a]volume=14dB,afade=t=in:d=0.07,afade=t=out:st=7.79:d=0.21[b];
        [3:a]volume=14dB,afade=t=in:d=0.07,afade=t=out:st=7.79:d=0.21[c];
        [a][b][c]concat=n=3:v=0:a=1,aresample=48000[m]' \
      -map 0:v:0 -map '[m]' -c:v copy "${aac[@]}" "$movie"
    ;;
  studies)
    record moving string
    record moving resonance
    source_film="$base/../section/cross.mp4"
    encode -ss 20 -t 20 -i "$source_film" -vn -ar 48000 -ac 2 "$out/old.wav"
    encode -ss 20 -t 20 -i "$source_film" -an -pix_fmt yuv420p -c:v libx264 \
      -vf scale=1050:630:flags=lanczos -preset medium -threads 2 -crf 20 "$out/moving.silent.mp4"
    encode -stream_loop 2 -i "$out/moving.silent.mp4" -i "$out/old.wav" \
      "${pcm[@]}" -i "$out/moving.string.f32le" "${pcm[@]}" -i "$out/moving.resonance.f32le" \
      -filter_complex '[1:a]volume=1.2dB[a];
        [2:a]aresample=48000,volume=0.5dB,afade=t=in:d=0.06,afade=t=out:st=19.84:d=0.16[b];
        [3:a]aresample=48000,volume=0.9dB,afade=t=in:d=0.06,afade=t=out:st=19.84:d=0.16[c];
        [a][b][c]concat=n=3:a=1:v=0[m]' \
      -map 0:v:0 -map '[m]' -c:v copy "${aac[@]}" "$movie"
    ;;
  *) echo 'Choose crossing, colony, seed, pair or studies' >&2; exit 1 ;;
esac
node "$base/wrap.js" "$name" "$out"
