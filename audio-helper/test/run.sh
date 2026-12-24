#!/bin/zsh
# Builds and runs every audio test in a temporary folder. Makes no sound and never touches the installed app.
set -e
cd "${0:A:h}/.."; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; bad=0
swiftc -O -o "$T/basic" dsp.swift test/main.swift & swiftc -O -o "$T/standards" dsp.swift analysis.swift test/standards/main.swift & swiftc -O -o "$T/slow" dsp.swift slow.swift fx.swift desk.swift test/slow/main.swift & swiftc -O -o "$T/desk" dsp.swift fx.swift desk.swift test/stub.swift cue.swift test/desk/main.swift & swiftc -O -o "$T/formant" dsp.swift studio.swift formant.swift test/formant/main.swift & swiftc -O -o "$T/studio" dsp.swift studio.swift test/studio/main.swift & swiftc -O -o "$T/ears" ears.swift test/ears/main.swift & swiftc -O -o "$T/master" dsp.swift studio.swift master.swift test/master/main.swift & swiftc -O -o "$T/server" dsp.swift slow.swift fx.swift desk.swift studio.swift master.swift rate.swift cue.swift formant.swift vitals.swift ears.swift analysis.swift engine.swift server.swift test/server/main.swift & swiftc -O -o "$T/system" vitals.swift presence.swift test/system/main.swift & wait
# The suites don't depend on each other, so they run side by side; their results are shown one after another
S=(basic standards slow desk studio master formant ears system); for t in $S; do { "$T/$t" > "$T/$t.out" && : > "$T/$t.ok" || true; } & done; { node test/server/check.mjs "$T/server" > "$T/server.out" && : > "$T/server.ok" || true; } & wait
for t in $S server; do echo "== $t"; [ -e "$T/$t.ok" ] || bad=1; if [ -n "$1" ] || [ $t = server ]; then cat "$T/$t.out"; else grep -vE '^PASS' "$T/$t.out" || true; fi; done   # any argument shows every check
exit $bad
