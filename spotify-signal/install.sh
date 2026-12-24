#!/bin/zsh
# Copies SIGNAL into Spicetify and applies it. Run again after a Spotify update.
set -e
cd "${0:A:h}"; C="$HOME/.config/spicetify"
mkdir -p "$C/Themes/Signal"; cp Signal/* "$C/Themes/Signal/"; cp signal.js signal-layout.js signal-colors.js signal-speed.js signal-space.js "$C/Extensions/"
python3 -I - "$C/Extensions/signal-lyrics.js" <<'P'
import re, sys
logic = open('lyrics-logic.mjs').read(); names = re.findall(r'^export (?:const|function) (\w+)', logic, re.M); mark = 'null /*LYRICS LOGIC*/'; page = open('signal-lyrics.js').read(); assert page.count(mark) == 1
open(sys.argv[1], 'w').write(page.replace(mark, '(() => {' + re.sub(r'^export ', '', logic, flags=re.M) + '\nreturn {' + ','.join(names) + '} })()'))
P
spicetify config current_theme Signal color_scheme "${1:-SunsetLight}" inject_css 1 replace_colors 1 extensions signal-colors.js extensions signal.js extensions signal-layout.js extensions signal-lyrics.js extensions signal-speed.js extensions signal-space.js
# Color schemes of your own, if you have any
[ ! -f schemes.local.js ] || python3 -I - "$C/Extensions/signal-colors.js" <<'P'
import re, sys
f = sys.argv[1]; page = open(f).read(); mark = 'null /*LOCAL SCHEMES*/'; assert page.count(mark) == 1
own = re.sub(r';?\s*$', '', open('schemes.local.js').read()); open(f, 'w').write(page.replace(mark, own))
P
# The first time, or after a Spotify update, Spicetify needs its own backup before it can apply anything
out=$(spicetify apply --no-restart 2>&1) && print -r -- "$out" | tail -2 || case "$out" in *"backed up"*|*"backup"*) out=$(spicetify backup apply --no-restart 2>&1) && print -r -- "$out" | tail -2 || { print -r -- "$out"; exit 1; } ;; *) print -r -- "$out"; exit 1 ;; esac
# Spicetify downloads the current names of Spotify's page parts while it prepares its backup. Without them it uses an older list, and parts of Signal would look wrong
case "$out" in *"Failed to fetch remote CSS map"*) echo; echo "  note     Spicetify could not download its current list of Spotify's page parts, usually because GitHub limits requests for an hour."; echo "           Some of Signal's layout may be missing. In an hour, run: spicetify restore backup apply" ;; esac
