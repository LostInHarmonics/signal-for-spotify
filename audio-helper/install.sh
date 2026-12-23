#!/bin/zsh
# Builds Signal Audio and puts it in ~/Applications. Creates its private key once.
set -e
cd "${0:A:h}"; A="$HOME/Applications/Signal Audio.app"; K="$HOME/Library/Application Support/Signal Audio"
mkdir -p "$K"; [ -s "$K/key" ] || { umask 077; openssl rand -hex 32 > "$K/key"; }; chmod 600 "$K/key"
B=$(mktemp -d); swiftc -O -o "$B/SignalAudio" dsp.swift analysis.swift engine.swift server.swift main.swift
pkill -x SignalAudio || true; mkdir -p "$A/Contents/MacOS"; cp "$B/SignalAudio" "$A/Contents/MacOS/"
cat > "$A/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.signal.audio</string><key>CFBundleName</key><string>Signal Audio</string><key>CFBundleExecutable</key><string>SignalAudio</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>2.0</string><key>LSMinimumSystemVersion</key><string>14.4</string><key>LSUIElement</key><true/>
<key>NSAudioCaptureUsageDescription</key><string>Signal Audio listens to Spotify's sound to show the spectrum and loudness, and to apply your EQ, crossfeed and pitch. Nothing is recorded.</string>
<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>local.signal.audio</string><key>CFBundleURLSchemes</key><array><string>signal-audio</string></array></dict></array></dict></plist>
P
codesign --force -s - "$A" 2>/dev/null; echo "installed: $A"
# With keepalive.sh on, macOS starts the new copy itself; starting it by hand too would open a second one.
launchctl print "gui/$(id -u)/local.signal.audio.keeper" >/dev/null 2>&1 && { launchctl kickstart "gui/$(id -u)/local.signal.audio.keeper"; echo "restarted by its keeper"; } || true
