#!/bin/zsh
# Installs Signal into Spotify. Run it again at any time to update or repair.
set -eu; cd "${0:A:h}"
usage() { cat <<'U'
usage: ./install.sh [options]

  --check               only check this Mac, change nothing
  --stats-name NAME     your public stats.fm name, for listening statistics
  --every-noise FOLDER  also build the Every Noise tab from two saved pages (docs/INSTALL.md)
  --no-audio            leave out Signal Audio (no live graphs, EQ, crossfeed or pitch)
  --scheme NAME         base color scheme: SunsetLight (default), Sunset or Signal
U
}
CHECK=; AUDIO=1; NAME=; NOISE=; SCHEME=SunsetLight; C="$HOME/.config/spicetify"
while [ $# -gt 0 ]; do case "$1" in
  --check) CHECK=1 ;; --no-audio) AUDIO= ;;
  --stats-name) NAME="${2:?--stats-name needs a name}"; shift ;; --every-noise) NOISE="${2:?--every-noise needs a folder}"; NOISE="${NOISE:A}"; shift ;; --scheme) SCHEME="${2:?--scheme needs a name}"; shift ;;
  -h|--help) usage; exit 0 ;; *) echo "unknown option: $1"; usage; exit 2 ;; esac; shift; done
bad=0; good() { echo "  ok       $1"; }; warn() { echo "  note     $1"; }; miss() { echo "  missing  $1"; bad=1; }
newer() { [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1)" = "$1" ]; }     # is $2 at least $1?

echo "Checking this Mac"
[ "$(uname -s)" = Darwin ] || { echo "Signal needs macOS."; exit 1; }
v=$(sw_vers -productVersion); if newer 14.4 "$v"; then good "macOS $v"; elif [ -n "$AUDIO" ]; then miss "macOS 14.4 or later for Signal Audio (this is $v). Use --no-audio to leave it out"; else warn "macOS $v is untested"; fi
[ "$(uname -m)" = arm64 ] && good "Apple silicon" || warn "Intel Macs are untested"
if command -v spicetify >/dev/null; then s=$(spicetify -v 2>/dev/null); [[ "$s" == 2.46.* ]] && good "Spicetify $s" || warn "Spicetify $s: only 2.46.7 is tested"; else miss "Spicetify: https://spicetify.app/docs/getting-started"; fi
if command -v node >/dev/null; then n=$(node -p 'process.versions.node'); newer 22 "$n" && good "Node.js $n" || miss "Node.js 22 or later (this is $n): https://nodejs.org"; else miss "Node.js 22 or later: https://nodejs.org"; fi
if xcode-select -p >/dev/null 2>&1 && python3 --version >/dev/null 2>&1; then good "Apple's command line tools"; else miss "Apple's command line tools: run xcode-select --install"; fi
A=$(sed -n 's/^spotify_path *= *//p' "$C/config-xpui.ini" 2>/dev/null | head -1); A="${A%/Contents/Resources}"; [ -n "$A" ] || A=/Applications/Spotify.app
if [ -d "$A" ]; then w=$(defaults read "$A/Contents/Info.plist" CFBundleShortVersionString 2>/dev/null || echo unknown); [ "$w" = 1.3.14.3042 ] && good "Spotify $w" || warn "Spotify $w: only 1.3.14.3042 is tested, parts may not work"; else miss "the Spotify app from spotify.com (not the App Store version)"; fi
[ -s "$HOME/Library/Application Support/Spotify/prefs" ] && good "Spotify has been opened" || miss "Spotify's settings: open Spotify, sign in, then quit it"
[ -z "$NOISE" ] || { [ -s "$NOISE/index.html" ] && [ -s "$NOISE/list.html" ] && good "Every Noise pages" || miss "index.html and list.html in $NOISE (see docs/INSTALL.md)"; }
[ -z "$NAME" ] || [[ "$NAME" =~ '^[A-Za-z0-9._-]+$' ]] || miss "a stats.fm name of letters, digits, dots, dashes or underscores"
grep -q "^\[$SCHEME\]" spotify-signal/Signal/color.ini || miss "a color scheme called $SCHEME"
[ $bad = 0 ] || { echo; echo "Nothing was changed. Fix what is missing and run this again."; exit 1; }
[ -z "$CHECK" ] || { echo; echo "This Mac is ready. Nothing was changed."; exit 0; }

echo; echo "Installing"
[ -z "$NAME" ] || print -r -- "$NAME" > lab-tab/statsfm-user
K="$HOME/Library/Application Support/Signal Audio"; mkdir -p "$K"; [ -s "$K/key" ] || ( umask 077; openssl rand -hex 32 > "$K/key" )     # a private key, made on this Mac
if [ -n "$AUDIO" ]; then zsh audio-helper/install.sh; zsh audio-helper/keepalive.sh on; fi
zsh lab-tab/install.sh; zsh tools/install.sh
if [ -n "$NOISE" ]; then python3 -I everynoise-tab/build.py "$NOISE"; grep -q '^custom_apps.*\beverynoise\b' "$C/config-xpui.ini" || spicetify config custom_apps everynoise; fi
zsh spotify-signal/install.sh "$SCHEME" || { echo; echo "Spicetify could not change Spotify. Allow your terminal app under System Settings > Privacy & Security > App Management, then run this again."; exit 1; }
echo; echo "Done. Quit Spotify and open it again."; [ -z "$AUDIO" ] || echo "macOS asks once whether Signal Audio may capture audio. It measures Spotify's sound and records nothing."
