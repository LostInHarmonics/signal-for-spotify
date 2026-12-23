#!/bin/zsh
# Draws the Sound page from analysed test sound at each rate. usage: run.sh <folder for pictures> [rates...]
set -e; cd "${0:A:h}/../../.."; O=$1; shift; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
swiftc -O -parse-as-library audio-helper/dsp.swift audio-helper/analysis.swift lab-tab/test/page/frames.swift -o $T/frames & swiftc lab-tab/test/page/draw.swift -o $T/draw & wait
[ $# -gt 0 ] || set -- 24000 44100
for hz in $@; do { $T/frames $hz > $T/$hz.json; python3 -I lab-tab/test/page/page.py $T/$hz.json $T/$hz.html; echo "$hz: $($T/draw $T/$hz.html $O/lab-$hz.png)"; } & done; wait
