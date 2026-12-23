#!/bin/zsh
# Builds and runs every audio test in a temporary folder. Makes no sound and never touches the installed app.
set -e
cd "${0:A:h}/.."; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; bad=0
swiftc -O -o "$T/basic" dsp.swift test/main.swift & swiftc -O -o "$T/standards" dsp.swift analysis.swift test/standards/main.swift & swiftc -O -o "$T/server" dsp.swift analysis.swift engine.swift server.swift test/server/main.swift & wait
for t in basic standards; do echo "== $t"; "$T/$t" > "$T/out" || bad=1; if [ -n "$1" ]; then cat "$T/out"; else grep -vE '^PASS' "$T/out" || true; fi; done   # any argument shows every check
echo "== server"; node test/server/check.mjs "$T/server" || bad=1
exit $bad
