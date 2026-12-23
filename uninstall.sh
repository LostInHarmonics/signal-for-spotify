#!/bin/zsh
# Takes Signal out of Spotify and stops Signal Audio. Only files that are recognisably Signal's are removed: other themes, extensions and apps stay,
# even ones that happen to use the same names. Files you edited are moved aside. Your history and settings stay in Spotify's own storage; see docs/INSTALL.md to clear them.
set -u; setopt null_glob; cd "${0:A:h}"; . tools/install-lib.sh; gone=()
[ ! -f "$UNDO/ready" ] || { echo "An earlier installation was cut off. Run ./install.sh --undo first."; exit 1; }
for x in $EXTENSIONS; do
  [ -e "$C/Extensions/$x" ] || { listed extensions $x && [ -n "$(receipt_sum "Extensions/$x")" ] && spicetify config extensions "$x-" >/dev/null; continue; }
  ours "Extensions/$x" || { echo "  left alone: Extensions/$x is not Signal's"; continue; }
  listed extensions $x && spicetify config extensions "$x-" >/dev/null; drop "Extensions/$x"; gone+=("extensions/$x")
done
for a in $APPS; do
  [ -d "$C/CustomApps/$a" ] || continue
  app_ours $a || { echo "  left alone: CustomApps/$a is not Signal's"; continue; }
  listed custom_apps $a && spicetify config custom_apps "$a-" >/dev/null; drop_folder "CustomApps/$a" $app_files; gone+=("spicetify-routes-$a.js" "spicetify-routes-$a.css")
done
if [ -d "$C/Themes/Signal" ]; then if theme_ours; then grep -q '^current_theme *= *Signal$' "$INI" 2>/dev/null && spicetify config current_theme "" color_scheme "" >/dev/null; drop_folder Themes/Signal $theme_files; else echo "  left alone: Themes/Signal is not Signal's"; fi; fi
if agent_ours; then launchctl bootout "gui/$(id -u)/$KEEPER" 2>/dev/null; wipe "$AGENT"; fi
if audio_ours; then pkill -f "^$AUDIO_APP/Contents/MacOS/SignalAudio"; wipe "$AUDIO_APP"; elif [ -e "$AUDIO_APP" ]; then echo "  left alone: ~/Applications/Signal Audio.app is not Signal's"; fi
for f in "$AUDIO_DATA/key" "$AUDIO_DATA"/diagnostics/{latest,snapshot-*}.json; do wipe "$f"; done; prune "$AUDIO_DATA/diagnostics"; prune "$AUDIO_DATA" || echo "  left alone: other files in ~/Library/Application Support/Signal Audio"
X="$(spotify_apps)/xpui"; for f in $gone; do wipe "$X/$f"; done     # unused copies Spicetify leaves in the app
wipe "$RECEIPT"
spicetify apply --no-restart && echo "Signal is removed. Quit Spotify and open it again. For plain Spotify, also run: spicetify restore"
