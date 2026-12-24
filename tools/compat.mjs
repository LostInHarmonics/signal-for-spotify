// node tools/compat.mjs [--brief] [Spotify.app | Apps folder | xpui.spa] : looks inside a copy of Spotify for everything Signal relies on, and says which features would miss something.
// Reads only. Works on plain and on modified copies. It can't see changes in behaviour, only missing parts, so "found" is not the same as "tested".
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
/** What each feature needs. css: names from Spicetify's list of class names. text: words that must be in Spotify's own code. any: one of these is enough. */
export const NEEDS = {
  'Playback and song details': { text: ['PlayerAPI', 'audio-attributes/v1|audio-analysis|PlayerAPI'], css: ['main-nowPlayingBar-container', 'main-nowPlayingBar-extraControls'] },
  'Waveform seek bar': { text: ['playback-progressbar', 'playback-position', 'playback-duration', 'progress-bar'] },
  'Tidier layout and Customize': { css: ['Root__globalNav', 'Root__nav-bar', 'Root__main-view', 'Root__now-playing-bar', 'Root__right-sidebar', 'main-yourLibraryX-listItem', 'main-yourLibraryX-header', 'main-entityHeader-container', 'main-trackList-trackListRow'] },
  'Now Playing panel and lyrics': { text: ['color-lyrics/v2', 'lyrics-button', 'SYLLABLE_SYNCED|LINE_SYNCED'], css: ['main-nowPlayingView-container'] },
  'Play counts in song lists': { css: ['main-trackList-rowSectionEnd', 'main-trackList-rowDuration'] },
  'Your library, playlists and history': { text: ['LibraryAPI', 'PlaylistAPI', 'RootlistAPI', 'PlayHistoryAPI'] },
  'Finding songs and artists': { text: ['queryArtistOverview', 'searchModalResults'] },
  'Song links and copying': { text: ['metadata/4', 'ClipboardAPI'] },
  'DJ tab and speed control': { text: ['getQueue', 'addToQueue', 'seekTo'], css: ['player-controls__right'] },
  'Sound quality and settings': { text: ['PlaybackAPI', 'EqualizerAPI', 'AudioOutputDevicesAPI', 'SettingsAPI'] }
}
/** Text files of a zip archive (Spotify's xpui.spa), read without unpacking it to disk. */
export function unzip(b, want = /\.(js|css|html)$/) {
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw Error('not a zip archive')
  const out = []; for (let i = 0, n = b.readUInt16LE(e + 10), p = b.readUInt32LE(e + 16); i < n; i++) { const how = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), name = b.toString('utf8', p + 46, p + 46 + nl); p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32); if (!want.test(name)) continue; const d = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(d, d + size); out.push([name, (how ? zlib.inflateRawSync(raw) : raw).toString('utf8')]) }
  return out
}
/**
 * Checks code against NEEDS. classes maps Spicetify's readable names to the names Spotify's build uses.
 * Spicetify adds many of the readable names itself while it changes Spotify, so in a plain copy a name that isn't there yet is `later`, not missing.
 */
export function examine(text, classes, plain = false) {
  return Object.entries(NEEDS).map(([feature, { text: words = [], css = [] }]) => { const noWord = words.filter(w => !w.split('|').some(x => text.includes(x))), noCss = css.filter(c => !(classes.get(c) ?? []).some(x => text.includes(x)) && !text.includes(c)); return { feature, needs: words.length + css.length, missing: plain ? noWord : [...noWord, ...noCss], later: plain ? noCss : [] } })
}
/** Newer Spotify builds keep part of their code in a snapshot file for the browser engine. The words in it can be read as they are. */
function snapshots(app) {
  const d = app + '/Contents/Frameworks/Chromium Embedded Framework.framework/Resources'; if (!fs.existsSync(d)) return []
  return fs.readdirSync(d).filter(f => /^v8_context_snapshot.*\.bin$/.test(f)).flatMap(f => { const b = fs.readFileSync(path.join(d, f)); return [[f, b.toString('latin1')], [f + ' (wide)', b.toString('utf16le')], [f + ' (wide, odd)', b.subarray(1).toString('utf16le')]] })
}
function read(target) {
  const apps = [target, target + '/Contents/Resources/Apps'].find(d => fs.existsSync(d + '/xpui.spa') || fs.existsSync(d + '/xpui')), spa = target.endsWith('.spa') ? target : apps && fs.existsSync(apps + '/xpui.spa') ? apps + '/xpui.spa' : null
  if (spa) return Object.assign([...unzip(fs.readFileSync(spa)), ...snapshots(target)], { plain: true }); if (!apps) throw Error('no Spotify found at ' + target)
  // A copy Spicetify has already changed: leave out what it and its add-ons put in, so only Spotify's own code counts
  const d = apps + '/xpui'; return fs.readdirSync(d, { recursive: true }).filter(f => /\.(js|css|html)$/.test(f) && !/^(extensions|helper)\/|spicetify|^(user|colors)\.css$/.test(f)).map(f => [f, fs.readFileSync(path.join(d, f), 'utf8')])
}
function classMap() {
  let bin; try { bin = fs.realpathSync(execFileSync('/usr/bin/which', ['spicetify'], { encoding: 'utf8' }).trim()) } catch { return null }
  const f = [process.env.SPICETIFY_CSS_MAP, path.join(path.dirname(bin), 'css-map.json'), path.join(path.dirname(bin), '../libexec/css-map.json'), path.join(os.homedir(), '.spicetify/css-map.json')].find(x => x && fs.existsSync(x)); if (!f) return null
  const m = new Map(); for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(f, 'utf8')))) for (const name of v.split(' ')) (m.get(name) ?? m.set(name, []).get(name)).push(k); return m
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), brief = args.includes('--brief'), target = path.resolve(args.find(a => !a.startsWith('--')) ?? '/Applications/Spotify.app'); let files
  try { files = read(target) } catch (e) { console.log(e.message); process.exit(2) }
  const classes = classMap(), plain = files.plain, rows = examine(files.map(f => f[1]).join('\n'), classes ?? new Map(), plain), later = rows.reduce((n, r) => n + r.later.length, 0), hurt = rows.filter(r => r.missing.length), total = rows.reduce((n, r) => n + r.needs, 0), gone = hurt.reduce((n, r) => n + r.missing.length, 0)
  let version = null; try { version = execFileSync('/usr/bin/defaults', ['read', target + '/Contents/Info.plist', 'CFBundleShortVersionString'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { /* not an app folder */ }
  const known = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'compat.json'), 'utf8')).spotify.find(v => v.version === version)
  if (brief) console.log(gone ? `${gone} of the ${total} things Signal needs are missing (${hurt.map(r => r.feature.toLowerCase()).join('; ')})` : known ? known.level : `not tested before. ${later ? `${total - later} of the ${total} things Signal needs are there, and the other ${later} can only be checked after installing` : `All ${total} things Signal needs are there`}`)
  else { console.log(`Spotify ${version ?? '(version unknown)'}: ${known ? known.level : 'not tested'}\n`); if (!classes) console.log('Spicetify was not found, so names of page parts could not be translated and may wrongly count as missing.\n'); for (const r of rows) console.log(`${r.missing.length ? 'MISSING' : r.later.length ? 'partly ' : 'found  '}  ${r.feature} (${r.needs - r.missing.length - r.later.length} of ${r.needs})${r.missing.length ? ': ' + r.missing.join(', ') : ''}`); console.log(`\n${total - gone - later} of ${total} found${later ? `, ${later} can only be checked after installing (this Spotify has not been changed by Spicetify yet)` : ''}`) }
  process.exitCode = gone || (brief && !known) ? 1 : 0
}
