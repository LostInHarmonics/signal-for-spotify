# Shared by install.sh and uninstall.sh: knowing which files are Signal's, and putting everything back when an installation fails.
: "${HOME:?HOME is not set}"
C="$HOME/.config/spicetify"; INI="$C/config-xpui.ini"; RECEIPT="$C/signal-for-spotify.receipt"; KEPT="$C/signal-for-spotify.kept"; STATE="${XDG_STATE_HOME:-$HOME/.local/state}/spicetify"
AUDIO_APP="$HOME/Applications/Signal Audio.app"; AUDIO_DATA="$HOME/Library/Application Support/Signal Audio"; KEEPER=local.signal.audio.keeper; AGENT="$HOME/Library/LaunchAgents/$KEEPER.plist"
UNDO="$HOME/Library/Caches/signal-for-spotify-undo"; NAMEFILE="$PWD/lab-tab/statsfm-user"
EXTENSIONS=(signal-colors.js signal-core.js signal-lab.js signal-layout.js signal-lyrics.js signal-space.js signal-speed.js signal.js); APPS=(dj dna everynoise lab space)
# Text that only Signal's own version of a file has. All of a line's words must be there.
typeset -A MARKS; MARKS=(Extensions/signal.js '__signal sig-chip' Extensions/signal-colors.js '__colors signal:colors' Extensions/signal-core.js '__sig signal-engine' Extensions/signal-lab.js '__lab signal:tint' Extensions/signal-layout.js '__signal sig-' Extensions/signal-lyrics.js '__signal sig-' Extensions/signal-space.js '__space sig-nav' Extensions/signal-speed.js '__speed sig-speed'
  CustomApps/dj/index.js 'dj-root __dj'  CustomApps/dna/index.js 'dna-root __sig' CustomApps/everynoise/index.js 'EN_DATA en-heat' CustomApps/lab/index.js 'lab-helper __lab' CustomApps/space/index.js 'space-root __space' Themes/Signal/user.css 'SIGNAL --sig-line')
app_files=(index.js style.css manifest.json); theme_files=(user.css color.ini)

# Every removal goes through here. Only Signal's own places and Spicetify's working copies can be removed, never a folder above them.
wipe() {
  local p="${1:?nothing to remove}"
  case "$p" in *..*) echo "refused to remove $p"; return 1 ;; esac
  case "$p" in
    "$INI"|"$RECEIPT"|"$C"/Extensions/signal*.js|"$C"/CustomApps/(dj|dna|everynoise|lab|space)|"$C"/CustomApps/(dj|dna|everynoise|lab|space)/?*|"$C"/Themes/Signal|"$C"/Themes/Signal/?*|"$STATE"/(Backup|Extracted)|"$AUDIO_APP"|"$AUDIO_DATA"|"$AUDIO_DATA"/?*|"$AGENT"|"$NAMEFILE"|"$UNDO"|"$UNDO"/?*|*.signal-undo|*/Contents/Resources/Apps|*/Contents/Resources/Apps/xpui/?*) rm -rf -- "${p:?}" 2>/dev/null ;;
    *) echo "refused to remove $p"; return 1 ;;
  esac
}
prune() { local p="${1:?no folder given}"; rmdir -- "${p:?}" 2>/dev/null || [ ! -d "$p" ]; }     # an empty folder only
sum() { shasum -a 256 < "$1" | cut -c1-64; }
receipt_sum() { [ -f "$RECEIPT" ] && awk -v p="$1" '{h=$1; sub(/^[^ ]+  /,""); if ($0==p) {print h; exit}}' "$RECEIPT" || true; }
marked() { local w; [ -f "$C/$1" ] && [ -n "${MARKS[$1]:-}" ] || return 1; for w in ${=MARKS[$1]}; do LC_ALL=C grep -qF -- "$w" "$C/$1" || return 1; done; }
# Is this file (path inside Spicetify's folder) Signal's? By its exact content as installed, or else by its marks.
ours() { [ -f "$C/$1" ] || return 1; local r=$(receipt_sum "$1"); { [ -n "$r" ] && [ "$r" = "$(sum "$C/$1")" ]; } || marked "$1"; }
app_ours() { ours "CustomApps/$1/index.js"; }
theme_ours() { ours Themes/Signal/user.css; }
audio_ours() { [ "$(defaults read "$AUDIO_APP/Contents/Info.plist" CFBundleIdentifier 2>/dev/null)" = local.signal.audio ]; }
agent_ours() { [ -f "$AGENT" ] && grep -qF "Signal Audio.app/Contents/MacOS/SignalAudio" "$AGENT"; }
listed() { grep -qE "^$1[^=]*=([^=]*[| ])?${2//./\\.}([| ]|\$)" "$INI" 2>/dev/null; }     # is it switched on? $1 extensions or custom_apps, $2 name

# Names Signal wants that something else already uses. Installing over those would destroy it.
strangers() {
  local f a
  for f in $EXTENSIONS; do [ ! -e "$C/Extensions/$f" ] || ours "Extensions/$f" || echo "Extensions/$f"; done
  for a in $@; do [ ! -e "$C/CustomApps/$a" ] || [ -z "$(ls -A "$C/CustomApps/$a")" ] || app_ours $a || echo "CustomApps/$a"; done
  [ ! -e "$C/Themes/Signal" ] || theme_ours || echo "Themes/Signal"
}
write_receipt() {
  local a f t=$(mktemp)
  { for f in $EXTENSIONS; do f=Extensions/$f; [ ! -f "$C/$f" ] || echo "$(sum "$C/$f")  $f"; done
    for a in $APPS; do app_ours $a || continue; for f in $app_files; do f=CustomApps/$a/$f; [ ! -f "$C/$f" ] || echo "$(sum "$C/$f")  $f"; done; done
    for f in $theme_files; do f=Themes/Signal/$f; [ ! -f "$C/$f" ] || echo "$(sum "$C/$f")  $f"; done; } > "$t"
  mv "$t" "$RECEIPT"; chmod 644 "$RECEIPT"
}
# Removes one of Signal's files. One that was edited after installing is moved aside instead.
drop() {
  local r=$(receipt_sum "$1"); [ -f "$C/$1" ] || return 0
  if [ -n "$r" ] && [ "$r" != "$(sum "$C/$1")" ]; then mkdir -p "$KEPT/${1:h}"; mv "$C/$1" "$KEPT/$1"; echo "  you changed $1, so it was moved to ${KEPT/#$HOME/~}/$1"; else wipe "$C/$1"; fi
}
# Removes Signal's files from a folder, and the folder itself only if nothing else is in it.
drop_folder() { local d="${1:?}" f; shift; for f in $@; do drop "$d/$f"; done; wipe "$C/$d/.DS_Store"; prune "$C/$d" || echo "  left alone: other files in ${C/#$HOME/~}/$d"; }

# ---------- undo
spotify_apps() { local p=$(sed -n 's/^spotify_path *= *//p' "$INI" 2>/dev/null | head -1); echo "${p:-/Applications/Spotify.app/Contents/Resources}/Apps"; }
shape() { if [ -d "$1" ]; then ( cd "$1"; find . \( -type f -o -type l \) -exec stat -f '%N %z %Fm' {} + | LC_ALL=C sort | shasum | cut -c1-40 ); elif [ -e "$1" ]; then sum "$1"; else echo absent; fi; }     # exact times for folders, the content itself for single files
helper_pid() { pgrep -f "^$AUDIO_APP/Contents/MacOS/SignalAudio" | head -1 || true; }
copy() { cp -cRp "$1" "$2" 2>/dev/null || { wipe "$2"; cp -Rp "$1" "$2" 2>/dev/null; }; }     # an instant copy that takes no extra space where the disk allows it
# Copies everything an installation may change.
snapshot() {
  mkdir -p "${UNDO:h}"; mkdir -m 700 "$UNDO"; local n=0 p
  for p in "$INI" "$RECEIPT" "$C/Extensions/"${^EXTENSIONS} "$C/CustomApps/"${^APPS} "$C/Themes/Signal" "$STATE/Backup" "$STATE/Extracted" "$AUDIO_APP" "$AUDIO_DATA" "$AGENT" "$NAMEFILE" "$(spotify_apps)"; do
    n=$((n + 1)); [ ! -e "$p" ] || copy "$p" "$UNDO/$n"; printf '%s\t%s\t%s\n' "$n" "$(shape "$p")" "$p" >> "$UNDO/list"
  done
  [ -z "$(helper_pid)" ] || touch "$UNDO/helper-ran"
  [ "$(osascript -e 'tell application "System Events" to exists login item "Signal Audio"' 2>/dev/null)" != true ] || touch "$UNDO/login-item"
  touch "$UNDO/ready"
}
# Puts back what differs from the snapshot. Returns 1, and keeps the snapshot, if anything could not be put back.
undo() {
  local n was p bad=0 audio=; [ -f "$UNDO/ready" ] || { wipe "$UNDO"; return 0; }
  while IFS=$'\t' read -r n was p; do
    [ "$(shape "$p")" != "$was" ] || continue
    case "$p" in "$AUDIO_APP"|"$AUDIO_DATA"|"$AGENT") [ -n "$audio" ] || { audio=1; launchctl bootout "gui/$(id -u)/$KEEPER" 2>/dev/null || true; pkill -f "^$AUDIO_APP/Contents/MacOS/SignalAudio" || true; } ;; esac
    if [ "$was" = absent ]; then wipe "$p" || true
    else mkdir -p "${p:h}" || true; wipe "$p.signal-undo" || true; if copy "$UNDO/$n" "$p.signal-undo" && wipe "$p"; then mv "$p.signal-undo" "$p" || true; fi; fi
    if [ "$(shape "$p")" = "$was" ]; then echo "  put back  ${p/#$HOME/~}"; else bad=1; wipe "$p.signal-undo" || true; echo "  COULD NOT put back  ${p/#$HOME/~}"; fi
  done < "$UNDO/list"
  if [ -n "$audio" ]; then
    if [ -f "$AGENT" ]; then launchctl bootstrap "gui/$(id -u)" "$AGENT" 2>/dev/null || true; elif [ -f "$UNDO/helper-ran" ]; then open -g "$AUDIO_APP" 2>/dev/null || true; fi
    [ ! -f "$UNDO/login-item" ] || osascript -e "tell application \"System Events\" to if not (exists login item \"Signal Audio\") then make login item at end with properties {path:\"$AUDIO_APP\", hidden:true}" >/dev/null 2>&1 || true
  fi
  if [ $bad = 0 ]; then wipe "$UNDO"; else echo "  The copies are still in ${UNDO/#$HOME/~}. Quit Spotify, then run: ./install.sh --undo"; fi
  return $bad
}
