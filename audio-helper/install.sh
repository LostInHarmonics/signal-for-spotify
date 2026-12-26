#!/bin/zsh
# Builds Signal Audio and puts it in ~/Applications. Creates its private key once.
set -e
# Swapping the helper cuts the sound for a moment, so not while music plays (--anyway skips this)
if [ "$1" != --anyway ] && pgrep -x Spotify >/dev/null && pgrep -x SignalAudio >/dev/null && [ "$(osascript -e 'tell application "Spotify" to return player state as string' 2>/dev/null)" = playing ]; then echo "Spotify is playing. Pause it and run this again."; exit 3; fi
cd "${0:A:h}"; A="$HOME/Applications/Signal Audio.app"; K="$HOME/Library/Application Support/Signal Audio"
mkdir -p "$K"; [ -s "$K/key" ] || { umask 077; openssl rand -hex 32 > "$K/key"; }; chmod 600 "$K/key"
B=$(mktemp -d); swiftc -O -wmo -o "$B/SignalAudio" dsp.swift slow.swift fx.swift desk.swift studio.swift master.swift rate.swift cue.swift formant.swift vitals.swift presence.swift mini.swift ears.swift analysis.swift engine.swift server.swift main.swift
# Finished and signed before it takes the old one's place, so macOS never starts a half-made copy
N="$B/Signal Audio.app"; mkdir -p "$N/Contents/MacOS"; cp "$B/SignalAudio" "$N/Contents/MacOS/"
cat > "$N/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.signal.audio</string><key>CFBundleName</key><string>Signal Audio</string><key>CFBundleExecutable</key><string>SignalAudio</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>2.0</string><key>LSMinimumSystemVersion</key><string>14.4</string><key>LSUIElement</key><true/>
<key>NSAudioCaptureUsageDescription</key><string>Signal Audio listens to Spotify's sound to show the spectrum and loudness, to recognize instruments if you ask for that, and to apply your EQ, crossfeed, pitch, slower playback and the DJ mixer. Nothing is recorded.</string>
<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>local.signal.audio</string><key>CFBundleURLSchemes</key><array><string>signal-audio</string></array></dict></array></dict></plist>
P
# macOS ties the permission to capture audio to the app's signature. Without a certificate that is this exact build, so every update asks again.
# To avoid that, put the name of a code signing certificate of yours in audio-helper/signing-name.local
ID=; if [ -s signing-name.local ]; then ID=$(security find-identity -p codesigning 2>/dev/null | grep -F "\"$(head -1 signing-name.local)\"" | awk '{print $2; exit}'); [ -n "$ID" ] || echo "note: the certificate in signing-name.local was not found, so macOS will ask for its permission again"; fi
codesign --force --timestamp=none -s "${ID:--}" "$N" 2>/dev/null; mkdir -p "${A:h}"
# The keeper (keepalive.sh) is paused during the swap: macOS remembers which copy it started, and would first refuse the new one
D="gui/$(id -u)"; P="$HOME/Library/LaunchAgents/local.signal.audio.keeper.plist"; KEPT=; if launchctl print "$D/local.signal.audio.keeper" >/dev/null 2>&1; then KEPT=1; launchctl bootout "$D/local.signal.audio.keeper" 2>/dev/null || true; fi
pkill -x SignalAudio || true; for i in {1..30}; do pgrep -x SignalAudio >/dev/null || break; sleep .1; done
[ ! -e "$A" ] || mv "$A" "$B/old.app"; mv "$N" "$A"; echo "installed: $A"
[ -z "$KEPT" ] || { for i in {1..20}; do launchctl bootstrap "$D" "$P" 2>/dev/null && break; sleep .3; done; echo "restarted by its keeper"; }
