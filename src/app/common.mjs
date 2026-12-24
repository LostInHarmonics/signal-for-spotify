import { put, h, button, select, promptBox, toast, note, num } from './ui.mjs'
import { sayDay } from '../core/time.mjs'

export const sig = () => window.__sig
export const call = (method, params, o) => sig().call(method, params, o)
export const uriOf = x => x?.id ? `spotify:track:${x.id}` : null

/** Period choice shared by the pages. onpick gets { kind, ... }. */
export function periodPicker(value, onpick, { years = [], kinds = ['today', '7d', '30d', '90d', '365d', 'lifetime'] } = {}) {
  const names = { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days', '90d': 'Last 90 days', '365d': 'Last year', lifetime: 'Lifetime' }, id = p => p.kind === 'year' ? 'y' + p.year : p.kind === 'month' ? 'm' : p.kind === 'day' ? 'd' : p.kind
  const box = h('span.dna-period'), draw = v => { const extra = v.kind === 'custom' ? [['custom', `${sayDay(v.from)} to ${sayDay(v.to)}`]] : v.kind === 'month' ? [['m', new Date(v.month + '-02').toLocaleDateString('en', { month: 'long', year: 'numeric' })]] : v.kind === 'day' ? [['d', sayDay(v.day)]] : []; put(box, select('Period', [...kinds.map(k => [k, names[k]]), ...years.map(y => ['y' + y, String(y)]), ...extra, ['pick', 'Choose dates…']], id(v), async x => {
    if (x === 'pick') { const today = new Date().toLocaleDateString('sv'), r = await promptBox('Choose dates', [{ label: 'From', type: 'date', value: v.from ?? today }, { label: 'To', type: 'date', value: v.to ?? today }], 'Use these dates'); if (!r || !r[0] || !r[1]) return draw(v); const [a, b] = r[0] <= r[1] ? r : [r[1], r[0]]; return go({ kind: 'custom', from: a, to: b }) }
    go(x[0] === 'y' ? { kind: 'year', year: +x.slice(1) } : { kind: x })
  })) }, go = v => { draw(v); onpick(v) }
  draw(value); box.set = draw
  return box
}
export const yearsOf = st => { if (!st?.first) return []; const a = new Date(st.first).getFullYear(), b = new Date(st.last).getFullYear(); return Array.from({ length: b - a + 1 }, (_, i) => b - i) }

/** Plays or queues a list, and says what happened, including what could not be played. */
export async function playAll(songs, { now = false } = {}) {
  const uris = songs.map(uriOf).filter(Boolean), missing = songs.length - uris.length, tail = missing ? `. ${num(missing)} aren’t linked to a Spotify song` : ''
  if (!uris.length) return toast('None of these songs are linked to Spotify')
  try { if (now) { await sig().spotify.play(uris[0]); if (uris.length > 1) await sig().spotify.queue(uris.slice(1)) } else await sig().spotify.queue(uris); toast(`${now ? 'Playing' : 'Added'} ${num(uris.length)} ${uris.length === 1 ? 'song' : 'songs'}${now ? '' : ' to your queue'}${tail}`) } catch (e) { sig().note('play', e); toast('Spotify couldn’t do that') }
}
export async function saveAsPlaylist(songs, name) {
  const uris = songs.map(uriOf).filter(Boolean); if (!uris.length) return toast('None of these songs are linked to Spotify')
  const r = await promptBox(`Save ${uris.length} songs as a new playlist`, [{ label: 'Playlist name', value: name }], 'Create playlist'); if (!r?.[0]) return
  try { await sig().spotify.savePlaylist(r[0], uris); toast(`Created “${r[0]}”`) } catch (e) { sig().note('playlist', e); toast('Spotify couldn’t create the playlist') }
}
export const listActions = (get, name) => [button('Play', () => playAll(get(), { now: true }), { title: 'Replaces what is playing' }), button('Add to queue', () => playAll(get())), button('Save as playlist', () => saveAsPlaylist(get(), name))]
export const openArtist = x => x.id ? sig().spotify.open('spotify:artist:' + x.id) : sig().spotify.search(x.n)
export const openSong = x => x.id ? sig().spotify.open('spotify:track:' + x.id) : sig().spotify.search(`${x.n} ${x.a ?? ''}`)
export const openAlbum = x => x.id ? sig().spotify.open('spotify:album:' + x.id) : sig().spotify.search(x.n)

/** Shown instead of a page until there is a history to work with. */
export const needHistory = go => h('div.dna-start', {}, h('h2', {}, 'Bring in your listening history first'), note('This page works from your individual plays. Import them once from stats.fm or from the files Spotify sends you. Everything stays on this Mac.'), button('Open Listening data', () => go('data'), { cls: '.is-main' }))

/** Finds Spotify links for songs that only have a name. A link is kept only if title, version, artist and length (within 3 seconds) agree. */
export async function linkSongs({ period, limit = 300, signal, tell }) {
  const { songs } = await call('unlinked', { period, limit }), S = sig().spotify, options = new Map(), done = []
  await S.each(songs, 4, async x => { try { const ids = await call('sameSong', { i: x.i, found: await S.find(x.n, (x.a ?? '').split(', ')[0]) }); options.set(x.i, ids) } catch { return } finally { tell?.(options.size, songs.length) } await new Promise(r => setTimeout(r, 90)) }, signal)
  const len = await S.lengths([...new Set([...options.values()].flat())]); for (const x of songs) { const ids = options.get(x.i); if (ids) done.push([x.i, ids.find(id => x.d && len.has(id) ? Math.abs(len.get(id) - x.d) <= 3000 : false) ?? null]) }
  return { tried: done.length, linked: done.length ? await call('putLinks', { found: done }) : 0 }
}
