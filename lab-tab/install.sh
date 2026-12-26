#!/bin/zsh
# Puts Lab into Spicetify's folders. Run `spicetify apply` afterwards.
set -e
cd "${0:A:h}"; C="$HOME/.config/spicetify"; K="$HOME/Library/Application Support/Signal Audio/key"; [ -s "$K" ] || { echo "Install the audio helper first: audio-helper/install.sh"; exit 1; }
mkdir -p "$C/CustomApps/lab"; python3 -I -c 'import sys,os; s=open("app.js").read(); d=open("fingerprint.json").read() if os.path.exists("fingerprint.json") else "null"; a="null /*FINGERPRINT*/"; assert s.count(a)==1; open(sys.argv[1],"w").write(s.replace(a,d))' "$C/CustomApps/lab/index.js"; cp style.css "$C/CustomApps/lab/"
I='<svg height=\"24\" width=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"WW\" stroke-linecap=\"round\"><path d=\"M3 10v4M7.5 6v12M12 3v18M16.5 7v10M21 10v4\"/></svg>'
echo "{\"name\":\"Lab\",\"icon\":\"${I/WW/2}\",\"active-icon\":\"${I/WW/3}\",\"subfiles\":[],\"subfiles_extension\":[]}" > "$C/CustomApps/lab/manifest.json"
umask 077; python3 -I - "$K" "$C/Extensions/signal-lab.js" <<'P'
# Fills in the key, the stats.fm name, whether a fingerprint was made, and audio-logic.mjs (its exports become one object).
import os, re, sys
s = open('signal-lab.js', encoding='utf-8').read(); logic = open('audio-logic.mjs', encoding='utf-8').read(); user = re.sub(r'[^A-Za-z0-9._-]', '', open('statsfm-user').read()) if os.path.exists('statsfm-user') else ''
names = re.findall(r'^export (?:const|function) (\w+)', logic, re.M); logic = re.sub(r'^export ', '', logic, flags=re.M)
for mark, text in (('null /*AUDIO LOGIC*/', '(() => {\n' + logic + '\nreturn { ' + ', '.join(names) + ' }\n})()'), ('__KEY__', open(sys.argv[1]).read().strip()), ('__STATSFM__', user), ('false /*FINGERPRINT*/', 'true' if os.path.exists('fingerprint.json') else 'false')):
    assert s.count(mark) == 1, mark; s = s.replace(mark, text)
assert 'export ' not in logic.split('//')[0]; open(sys.argv[2], 'w', encoding='utf-8').write(s)
P
spicetify config extensions signal-lab.js; grep -qE '^custom_apps[^=]*=([^=]*[| ])?lab([| ]|$)' "$C/config-xpui.ini" || spicetify config custom_apps lab
