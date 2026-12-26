#!/bin/zsh
# builds, installs and reloads the running test copy of Spotify (no restart)
cd "${0:A:h}/../.."
node tools/build.mjs --install | tail -1; spicetify apply --no-restart 2>&1 | grep -iE 'error|fatal'
echo "setTimeout(()=>location.reload(),150);1" | node tools/dev/cdp.mjs eval - >/dev/null; sleep 4
for i in {1..20}; do echo "!!window.__sig" | node tools/dev/cdp.mjs eval - 2>/dev/null | grep -q true && break; sleep .4; done
