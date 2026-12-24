// node tools/test-install.mjs : installs and uninstalls in a pretend home folder with stand-ins for Spicetify, the compiler and macOS's services, and makes every step fail once.
// Never touches the real Spotify, Spicetify or Signal Audio. macOS only.
import { spawnSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'signal-install-'))), nap = ms => new Promise(r => setTimeout(r, ms))
let bad = 0, count = 0; const ok = (name, v, why = '') => { count++; if (v !== true) { bad++; console.log('FAIL', name, String(why || v).slice(0, 900)) } else if (process.argv[2]) console.log('PASS', name) }
const BIN = T + '/bin'; fs.mkdirSync(BIN); const stub = (n, text) => fs.writeFileSync(`${BIN}/${n}`, text, { mode: 0o755 })
stub('spicetify', `#!/usr/bin/python3 -I
import os, re, sys, time, shutil
C = os.environ['HOME'] + '/.config/spicetify'; ini = C + '/config-xpui.ini'; a = sys.argv[1:]; fail = os.environ.get('FAIL', '')
if a[0] == '-v': print('2.46.7'); sys.exit()
if a[0] == 'config':
    if fail == 'config' and ('signal-core.js' in a or 'current_theme' in a): sys.exit('config failed')
    s = open(ini).read()
    for k, v in zip(a[1::2], a[2::2]):
        m = re.search(r'^(%s *= *)(.*)$' % k, s, re.M); old = m.group(2).strip()
        if k in ('extensions', 'custom_apps'): l = [x for x in old.split('|') if x and x != v.rstrip('-')]; v = '|'.join(l if v.endswith('-') else l + [v])
        s = s[:m.start()] + m.group(1) + v + s[m.end():]
    open(ini, 'w').write(s); sys.exit()
if 'apply' in a:
    x = os.environ['HOME'] + '/Spotify.app/Contents/Resources/Apps/xpui'; s = open(ini).read(); on = lambda k: [v for v in re.search(r'^%s *= *(.*)$' % k, s, re.M).group(1).split('|') if v]
    os.makedirs(x + '/extensions', exist_ok=True); open(x + '/index.html', 'w').write('patched')
    for e in on('extensions'): shutil.copy(C + '/Extensions/' + e, x + '/extensions/' + e)
    if fail == 'hang': open(os.environ['HOME'] + '/hanging', 'w').close(); time.sleep(30)
    if fail == 'apply': print('fatal: permission denied'); sys.exit(1)
    for e in on('custom_apps'): shutil.copy(C + '/CustomApps/' + e + '/index.js', x + '/spicetify-routes-' + e + '.js')
    print('success')
`)
stub('swiftc', `#!/bin/zsh\n[ "$FAIL" != swiftc ] || { echo "error: does not compile"; exit 1; }\nwhile [ $# -gt 0 ]; do [ "$1" = -o ] && cp /usr/bin/true "$2"; shift; done\n`)
stub('launchctl', `#!/bin/zsh\necho "$@" >> "$HOME/launchctl.log"; [ "$1" = print ] && exit 1; [ "$FAIL" = launch ] && [ "$1" = bootstrap ] && [ ! -e "$HOME/failed-once" ] && { touch "$HOME/failed-once"; exit 5; }; exit 0\n`)
stub('osascript', '#!/bin/zsh\n[ -n "${PLAYING:-}" ] && [[ "$*" == *"player state"* ]] && echo playing || echo false\n'); stub('pgrep', '#!/bin/zsh\n[ -n "${PLAYING:-}" ] && [[ "$*" == *Spotify* ]] && exit 0; exit 1\n'); for (const n of ['pkill', 'open', 'xcode-select']) stub(n, '#!/bin/zsh\nexit 0\n')

/** A clean copy of the project and a home folder with somebody else's Spicetify setup in it. */
let made = 0; function place() {
  const R = `${T}/${++made}`, home = R + '/home', repo = R + '/repo', C = home + '/.config/spicetify'; const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t) }
  fs.cpSync(SRC, repo, { recursive: true, filter: f => !/\/(\.git|dist|node_modules|private|release|launcher)$/.test(f.slice(SRC.length)) }); fs.rmSync(repo + '/lab-tab/statsfm-user', { force: true })
  put(C + '/config-xpui.ini', `[Setting]\nspotify_path = ${home}/Spotify.app/Contents/Resources\ncurrent_theme = Theirs\ncolor_scheme = base\ninject_css = 1\nreplace_colors = 1\n\n[AdditionalOptions]\nextensions = theirs.js\ncustom_apps = library\n`)
  put(C + '/Extensions/theirs.js', 'theirs'); put(C + '/CustomApps/library/index.js', 'theirs'); put(C + '/Themes/Theirs/user.css', 'theirs'); put(home + '/.local/state/spicetify/Backup/xpui.spa', 'original')
  put(home + '/Spotify.app/Contents/Info.plist', '<?xml version="1.0"?><plist version="1.0"><dict><key>CFBundleShortVersionString</key><string>1.3.14.3042</string></dict></plist>'); put(home + '/Spotify.app/Contents/Resources/Apps/xpui/index.html', 'plain'); put(home + '/Library/Application Support/Spotify/prefs', 'x=1')
  const env = (x = {}) => ({ PATH: `${BIN}:${path.dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`, HOME: home, TMPDIR: os.tmpdir(), LANG: 'en_US.UTF-8', ...x })
  const run = (script, args = [], x) => { const r = spawnSync('/bin/zsh', [`${repo}/${script}`, ...args], { env: env(x), encoding: 'utf8', timeout: 60000 }); return { code: r.status, out: r.stdout + r.stderr } }
  return { home, repo, C, env, run, put, has: f => fs.existsSync(f), read: f => fs.readFileSync(f, 'utf8') }
}
/** Every file with its content and permissions, leaving out what the stand-ins write for themselves. */
const tree = d => { const o = {}; (function walk(p) { for (const e of fs.readdirSync(p, { withFileTypes: true })) { const f = p + '/' + e.name, r = f.slice(d.length); if (/^\/(launchctl\.log|failed-once|hanging)$|^\/Library\/Preferences/.test(r)) continue; if (e.isDirectory()) walk(f); else o[r] = createHash('sha1').update(fs.readFileSync(f)).digest('hex').slice(0, 10) + ':' + (fs.statSync(f).mode & 0o777).toString(8) } })(d); return o }
const diff = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => a[k] !== b[k]).join(', ')
const same = (name, before, p) => { const d = diff(before, tree(p.home)); ok(name, d === '', 'differs: ' + d) }

async function failures() {
  await Promise.all(['config', 'apply', 'swiftc', 'launch'].map(async fail => {
    const p = place(), before = tree(p.home), r = p.run('install.sh', ['--stats-name', 'someone'], { FAIL: fail }); ok(`first install, ${fail} fails: stops with an error`, r.code !== 0 && /put back|back to how it was/.test(r.out), r.out)
    same('  and leaves nothing behind', before, p); ok('  not even the name file', !p.has(p.repo + '/lab-tab/statsfm-user'))
    const good = p.run('install.sh'); ok('  a second try then works', good.code === 0, good.out); const second = tree(p.home), u = p.run('install.sh', ['--scheme', 'Signal'], { FAIL: fail }); fs.rmSync(p.home + '/failed-once', { force: true })
    if (fail !== 'launch' || u.code !== 0) { ok(`update, ${fail} fails: stops with an error`, u.code !== 0, u.out); same('  and the working version is exactly as before', second, p) }
  }))
  { const p = place(); p.run('install.sh'); const before = tree(p.home), r = p.run('install.sh', ['--scheme', 'Signal'], { FAIL: 'launch' }); ok('update, starting the helper fails', r.code !== 0, r.out); same('  puts the old helper back', before, p); ok('  and starts it again', /bootstrap/.test(p.read(p.home + '/launchctl.log').trim().split('\n').at(-1))) }
  for (const how of ['SIGINT', 'SIGTERM', 'SIGKILL']) {
    const p = place(), before = tree(p.home), c = spawn('/bin/zsh', [p.repo + '/install.sh'], { env: p.env({ FAIL: 'hang' }), detached: true }); let out = ''; c.stdout.on('data', d => out += d); c.stderr.on('data', d => out += d); const end = new Promise(r => c.on('exit', (code, sig) => r(code ?? sig)))
    for (let i = 0; i < 200 && !p.has(p.home + '/hanging'); i++) await nap(100); process.kill(-c.pid, how); const code = await end; ok(`cut off by ${how}`, code !== 0)
    if (how === 'SIGKILL') { ok('  the next install refuses to build on a half-finished one', (r => r.code !== 0 && /--undo/.test(r.out))(p.run('install.sh'))); ok('  --undo works', p.run('install.sh', ['--undo']).code === 0) }
    same('  everything is back', before, p)
  }
}
function ownership() {
  { const p = place(), before = tree(p.home), r = p.run('install.sh', [], { PLAYING: '1' }); ok('install asks for a pause while music plays', r.code !== 0 && /music is playing/.test(r.out), r.out); same('  and changes nothing', before, p); const g = p.run('install.sh'); ok('  then installs, the shared sidebar and workspace too', g.code === 0 && p.has(p.C + '/Extensions/signal-space.js') && p.has(p.C + '/CustomApps/space/index.js'), g.out) }
  { const p = place(), before = tree(p.home); ok('install', p.run('install.sh').code === 0); ok('  receipt lists what was installed', /  CustomApps\/lab\/index\.js/.test(p.read(p.C + '/signal-for-spotify.receipt'))); ok('  no undo copy is left', !p.has(p.home + '/Library/Caches/signal-for-spotify-undo'))
    const r = p.run('uninstall.sh'); ok('uninstall', r.code === 0 && !/left alone|refused/.test(r.out), r.out); const d = diff(before, tree(p.home)).split(', ').filter(x => !/config-xpui\.ini|xpui\/(index\.html|extensions\/theirs|spicetify-routes-library)/.test(x)).join(); ok('  leaves only what Spicetify itself changed', d === '', d); const ini = p.read(p.C + '/config-xpui.ini'); ok('  other people’s add-ons stay on', /extensions = theirs\.js$/m.test(ini) && /custom_apps = library$/m.test(ini), ini) }
  { const p = place(); p.put(p.C + '/CustomApps/lab/index.js', 'const render = () => "someone else’s lab"'); p.put(p.C + '/CustomApps/dj/index.js', 'const render = () => "someone else’s dj"'); p.put(p.C + '/Extensions/signal-speed.js', '// a different speed'); p.put(p.C + '/Extensions/signal.js', '// a different signal'); p.put(p.C + '/Themes/Signal/user.css', '/* a different theme */'); const before = tree(p.home), r = p.run('install.sh')
    ok('install refuses to overwrite others with the same names', r.code !== 0 && ['CustomApps/lab', 'CustomApps/dj', 'Extensions/signal.js', 'Extensions/signal-speed.js', 'Themes/Signal'].every(x => r.out.includes(x)), r.out); same('  and changes nothing', before, p)
    p.run('uninstall.sh'); ok('uninstall leaves them alone too', p.has(p.C + '/CustomApps/lab/index.js') && p.has(p.C + '/CustomApps/dj/index.js') && p.has(p.C + '/Extensions/signal-speed.js') && p.has(p.C + '/Extensions/signal.js') && p.has(p.C + '/Themes/Signal/user.css')) }
  { const p = place(); p.run('install.sh'); fs.appendFileSync(p.C + '/Themes/Signal/user.css', '\n/* mine */'); p.put(p.C + '/CustomApps/dna/notes.txt', 'mine'); fs.rmSync(p.C + '/CustomApps/lab', { recursive: true }); p.put(p.C + '/CustomApps/lab/index.js', 'someone else’s'); const r = p.run('uninstall.sh')
    ok('an edited file is moved aside', /\/\* mine \*\//.test(fs.readFileSync(p.C + '/signal-for-spotify.kept/Themes/Signal/user.css', 'utf8')), r.out); ok('an added file stays', p.has(p.C + '/CustomApps/dna/notes.txt') && !p.has(p.C + '/CustomApps/dna/index.js')); ok('an app that took the name later stays, and stays on', p.has(p.C + '/CustomApps/lab/index.js') && /custom_apps = .*lab/.test(p.read(p.C + '/config-xpui.ini')), r.out) }
  { const p = place(); p.run('install.sh'); fs.rmSync(p.C + '/signal-for-spotify.receipt'); const r = p.run('uninstall.sh'); ok('an installation from before receipts is still recognised', !p.has(p.C + '/CustomApps/dna') && !p.has(p.C + '/Extensions/signal.js') && !p.has(p.C + '/Themes/Signal'), r.out) }
  { const p = place(), try_ = x => spawnSync('/bin/zsh', ['-c', `cd "$1"; . tools/install-lib.sh; wipe "${x}"`, '_', p.repo], { env: p.env(), encoding: 'utf8' }), before = tree(p.home); for (const x of ['$HOME', '$C', '$C/CustomApps', '$C/CustomApps/library', '$C/CustomApps/lab/../library', '/', '']) ok(`the remover refuses “${x}”`, try_(x).status !== 0); same('  and nothing went missing', before, p) }
}
try { ownership(); await failures() } catch (e) { bad++; console.log('FAIL', e.stack) } finally { fs.rmSync(T, { recursive: true, force: true }) }
console.log(`${count - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
