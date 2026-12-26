#!/bin/zsh
# tools/spotify.sh test|measure|normal : restarts Spotify with (test, measure) or without (normal) the local debugging port, and puts your song back.
set -u; cd "${0:A:h}/.."; mkdir -p private
IFS='|' read ST ID POS <<< "$(osascript -e 'if application "Spotify" is running then tell application "Spotify" to return (player state as string) & "|" & (id of current track) & "|" & (player position)' 2>/dev/null)"; [ -n "${ID:-}" ] && echo "$ST|$ID|$POS" > private/spotify-place.txt
osascript -e 'if application "Spotify" is running then tell application "Spotify" to quit'; for i in {1..60}; do pgrep -x Spotify >/dev/null || break; sleep .2; done
spicetify apply --no-restart 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | tr '\r' '\n' | grep -iE 'error|fatal'
if [ "$1" = measure ]; then open -g -a Spotify --args --remote-debugging-port=9229   # like normal use, so timers may sleep
elif [ "$1" = test ]; then open -g -a Spotify --args --remote-debugging-port=9229 --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows; else open -g -a Spotify; fi
for i in {1..40}; do sleep .4; N=$(osascript -e 'tell application "Spotify" to return id of current track' 2>/dev/null); [ -n "$N" ] && break; done; sleep 2
# Right after starting, Spotify sometimes ignores the first "play"
if [ "${ST:-}" = playing ]; then for i in {1..6}; do osascript -e 'tell application "Spotify" to play' >/dev/null; sleep .8; [ "$(osascript -e 'tell application "Spotify" to return player state as string')" = playing ] && break; done; fi
osascript -e 'tell application "Spotify" to return {player state as string, name of current track, player position}'
curl -s --max-time 1 http://127.0.0.1:9229/json >/dev/null && echo "test mode on" || echo "test mode off"
