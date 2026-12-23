#!/bin/zsh
# tools/dev/flow.sh [parts...] : functional test of the Music DNA pages in the running test copy
cd "${0:A:h}/../.."; for p in ${@:-dna memory genres explorer dj discover library data console}; do { echo "window.__flow='$p';"; cat tools/dev/flow.js; } > private/flow-run.js; node tools/dev/cdp.mjs eval private/flow-run.js; done
