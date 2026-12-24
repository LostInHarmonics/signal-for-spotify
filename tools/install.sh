#!/bin/zsh
# Builds the music engine and the Music DNA tab and switches them on in Spicetify. Restart Spotify afterwards.
set -e; cd "${0:A:h}/.."; node tools/build.mjs --install
C="$HOME/.config/spicetify/config-xpui.ini"; grep -q '^extensions.*signal-core.js' "$C" || spicetify config extensions signal-core.js; grep -q '^custom_apps.*\bdna\b' "$C" || spicetify config custom_apps dna; grep -qE '^custom_apps[^=]*=([^=]*[| ])?dj([| ]|$)' "$C" || spicetify config custom_apps dj; grep -qE '^custom_apps[^=]*=([^=]*[| ])?space([| ]|$)' "$C" || spicetify config custom_apps space
