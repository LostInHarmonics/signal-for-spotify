#!/bin/zsh
# Takes Signal out of Spotify and stops Signal Audio. Other Spicetify themes, extensions and apps stay.
# Your history and settings stay in Spotify's own storage; see docs/INSTALL.md to clear them.
set -u; setopt null_glob; C="$HOME/.config/spicetify"; L=local.signal.audio.keeper
for x in signal-colors.js signal-core.js signal-lab.js signal-layout.js signal-lyrics.js signal.js; do grep -q "^extensions.*$x" "$C/config-xpui.ini" 2>/dev/null && spicetify config extensions "$x-" >/dev/null; rm -f "$C/Extensions/$x"; done
for a in dna everynoise lab; do grep -q "^custom_apps.*\b$a\b" "$C/config-xpui.ini" 2>/dev/null && spicetify config custom_apps "$a-" >/dev/null; rm -rf "$C/CustomApps/$a"; done
grep -q '^current_theme *= *Signal$' "$C/config-xpui.ini" 2>/dev/null && spicetify config current_theme "" color_scheme "" >/dev/null; rm -rf "$C/Themes/Signal"
launchctl bootout "gui/$(id -u)/$L" 2>/dev/null; rm -f "$HOME/Library/LaunchAgents/$L.plist"; pkill -x SignalAudio; rm -rf "$HOME/Applications/Signal Audio.app" "$HOME/Library/Application Support/Signal Audio"
APP=$(sed -n 's/^spotify_path *= *//p' "$C/config-xpui.ini" 2>/dev/null | head -1); X="${APP:-/Applications/Spotify.app/Contents/Resources}/Apps/xpui"; rm -f "$X"/extensions/signal{,-colors,-core,-lab,-layout,-lyrics}.js "$X"/spicetify-routes-{dna,everynoise,lab}.*     # unused copies Spicetify leaves in the app
spicetify apply --no-restart && echo "Signal is removed. Quit Spotify and open it again. For plain Spotify, also run: spicetify restore"
