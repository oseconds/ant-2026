#!/usr/bin/env bash
# Run from the repository root. Choose a separate folder for each new take.
set -euo pipefail
out=${1:-dist/aftersoil-render}
scripts=experiments/aftersoil
mkdir -p "$out/archive"
for shot in wash portrait ear detail seat field left right; do
  paper=ink
  if [[ $shot == left || $shot == right ]]; then paper=plain; fi
  node "$scripts/film.js" "$shot" "$paper" "$out"
  if [[ $shot != right ]]; then node "$scripts/record.js" "$shot" "$out"; fi
done
node "$scripts/master.js" "$out"
for title in hanji aftersoil listening fork distance; do
  bash "$scripts/print.sh" "$out" "$title" archive
  bash "$scripts/print.sh" "$out" "$title" mobile
  node "$scripts/wrap.js" "$title" "$out"
done
node "$scripts/interval.js" "$out"
for name in hanji interval; do
  title="한지"
  if [[ $name == interval ]]; then title="두 발과 한 발"; fi
  ffmpeg -nostdin -loglevel error -n -f f32le -ar 48000 -ac 2 -i "$out/$name.f32" \
    -af 'aresample=osf=s32:output_sample_bits=24:dither_method=triangular' -sample_fmt s32 \
    -compression_level 10 -metadata title="실의 숲 · $title" -c:a flac "$out/archive/$name.flac"
done
node "$scripts/wrap.js" audio "$out"
node "$scripts/playback.js" "$out"
