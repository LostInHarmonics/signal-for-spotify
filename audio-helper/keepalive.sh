#!/bin/zsh
# Lets macOS start Signal Audio at login and bring it back after a crash. Quitting it from its menu keeps it closed until the next login.
# usage: keepalive.sh on | off
set -eu
L=local.signal.audio.keeper; P="$HOME/Library/LaunchAgents/$L.plist"; X="$HOME/Applications/Signal Audio.app/Contents/MacOS/SignalAudio"; D=gui/$(id -u)
login() { osascript -e 'tell application "System Events" to delete (every login item whose name is "Signal Audio")' >/dev/null; }
gone() { for i in {1..40}; do pgrep -x SignalAudio >/dev/null || return 0; sleep .1; done; return 1; }
case "${1:-}" in
on)
  [ -x "$X" ] || { echo "Signal Audio is not installed; run install.sh first"; exit 1; }
  mkdir -p "${P:h}"; cat > "$P" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$L</string>
<key>ProgramArguments</key><array><string>$X</string></array>
<key>AssociatedBundleIdentifiers</key><string>local.signal.audio</string>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
<key>ThrottleInterval</key><integer>10</integer>
<key>LimitLoadToSessionType</key><string>Aqua</string>
<key>ProcessType</key><string>Interactive</string>
</dict></plist>
PLIST
  plutil -lint -s "$P"; launchctl bootout $D/$L 2>/dev/null || true
  osascript -e 'if application id "local.signal.audio" is running then tell application id "local.signal.audio" to quit' >/dev/null 2>&1 || true
  gone || { echo "Signal Audio did not quit; nothing started"; exit 1; }
  launchctl bootstrap $D "$P"; login     # the keeper starts it at login now, so the old login item would open a second one
  echo "on: starts at login and after a crash" ;;
off)
  launchctl bootout $D/$L 2>/dev/null || true; rm -f "$P"
  osascript -e "tell application \"System Events\" to if not (exists login item \"Signal Audio\") then make login item at end with properties {path:\"$HOME/Applications/Signal Audio.app\", hidden:true}" >/dev/null; open -g "$HOME/Applications/Signal Audio.app"
  echo "off: starts at login only" ;;
*) echo "usage: keepalive.sh on|off"; exit 1 ;;
esac
