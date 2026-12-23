#!/bin/bash
# Cuts the homepage's small fonts out of the full ones, into src/prerender/. Run it again when the page needs a
# letter that src/prerender/letters.txt lacks, which the build reports, or when a font package is updated.
# It needs `pip install "fonttools[woff]"`.
set -euo pipefail
export SOURCE_DATE_EPOCH=0
cd "$(dirname "$0")/.."
fonts=node_modules/@fontsource-variable
out=src/prerender
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# cut <font> <file it makes> <letters> <axis=value or range...>
cut() {
  local font=$1 made=$2 letters=$3
  shift 3
  pyftsubset "$fonts/$font" --output-file="$work/letters.ttf" --text="$letters" \
    --layout-features=kern,tnum --name-IDs= --no-hinting
  fonttools varLib.instancer --quiet "$work/letters.ttf" "$@" --output "$work/axes.ttf"
  fonttools ttLib --flavor woff2 -o "$out/$made" "$work/axes.ttf"
}

inter=inter/files/inter-latin-opsz-normal.woff2
letters=$(cat $out/letters.txt)

cut $inter inter-first.woff2 "$letters" wght=400:600
# The greeting's ˶˃ ˂˶: as the first view has it, and for every size and weight, as home.css gives it to the app.
marks=inter/files/inter-latin-ext-opsz-normal.woff2
cut $marks inter-marks-first.woff2 ˂˃˶ wght=400 opsz=17.6
cut $marks inter-marks.woff2 ˂˃˶ wght=100:900
cut orbitron/files/orbitron-latin-wght-normal.woff2 orbitron-first.woff2 "abcdefghijklmnopqrstuvwxyz " wght=500
# What the 3D shelf writes on its items and name plates, all of it larger than 32px.
cut $inter inter-shelf.woff2 "$letters" wght=600:800 opsz=32
