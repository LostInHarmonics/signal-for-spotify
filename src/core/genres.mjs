/**
 * Every Noise at Once as data: 6,291 genres with a position on the map, a popularity rank, and the artists on each genre's playlist.
 * Artists are Spotify ids; the lists come from the genre scan (packed: 22 characters per artist, no separators).
 */
export const ID = 22
/** The scanned lists come as a Map, or as { each } that hands them over one at a time so all 20 MB are never in memory together. */
export const eachGenre = async (packed, f) => { if (packed instanceof Map) for (const [slug, ids] of packed) f(slug, ids); else await packed.each(f) }

/**
 * The closest genres of every genre: [other, likeness 0-1, artists shared], closest first. Kept in three flat arrays, which take a tenth of the memory of nested lists.
 * get(g) makes the small list for one genre when it is needed.
 */
export class Neighbours {
  constructor({ at, to, like, shared }) { Object.assign(this, { at, to, like, shared }); this.length = at.length - 1 }
  static from(lists) { const at = new Uint32Array(lists.length + 1); lists.forEach((l, i) => { at[i + 1] = at[i] + l.length }); const n = at[lists.length], p = { at, to: new Uint16Array(n), like: new Float32Array(n), shared: new Uint16Array(n) }; lists.forEach((l, i) => l.forEach(([h, s, k = 0], j) => { p.to[at[i] + j] = h; p.like[at[i] + j] = s; p.shared[at[i] + j] = k })); return new Neighbours(p) }
  get(g) { const out = []; for (let k = this.at[g]; k < this.at[g + 1]; k++) out.push([this.to[k], Math.round(this.like[k] * 1e4) / 1e4, this.shared[k]]); return out }
  between(a, b) { for (let k = this.at[a]; k < this.at[a + 1]; k++) if (this.to[k] === b) return this.like[k]; for (let k = this.at[b]; k < this.at[b + 1]; k++) if (this.to[k] === a) return this.like[k]; return 0 }
  pack() { const { at, to, like, shared } = this; return { at, to, like, shared } }
}

/** meta rows are [name, x, y, size, color, sample track, example, slug, playlist, rank]. packed maps slug -> ids. */
export async function buildGenreIndex(meta, packed, { neighbours = 40 } = {}) {
  const N = meta.length, ids = new Map(), size = new Uint32Array(N), lists = new Array(N).fill(null), place = new Map(meta.map((m, g) => [m[7], g]))
  let scanned = 0
  await eachGenre(packed, (slug, p) => {
    const g = place.get(slug)
    if (g === undefined) return
    scanned++
    const seen = new Set()
    for (let i = 0; i + ID <= p.length; i += ID) { const s = p.slice(i, i + ID); let a = ids.get(s); if (a === undefined) ids.set(s, a = ids.size); seen.add(a) }
    lists[g] = Uint32Array.from(seen); size[g] = seen.size
  })
  // artist -> genres, as one long list with offsets
  const count = new Uint32Array(ids.size + 1)
  for (const l of lists) if (l) for (const a of l) count[a + 1]++
  for (let i = 1; i < count.length; i++) count[i] += count[i - 1]
  const fill = count.slice(), member = new Uint16Array(count.at(-1))
  for (let g = 0; g < N; g++) if (lists[g]) for (const a of lists[g]) member[fill[a]++] = g
  // likeness of two genres: artists they share / sqrt(size a * size b). Only pairs that share someone are ever looked at.
  const nbr = new Array(N), shared = new Uint32Array(N), touched = []
  for (let g = 0; g < N; g++) {
    if (!lists[g]?.length) { nbr[g] = []; continue }
    for (const a of lists[g]) for (let k = count[a]; k < count[a + 1]; k++) { const h = member[k]; if (h !== g && !shared[h]++) touched.push(h) }
    nbr[g] = touched.map(h => [h, shared[h] / Math.sqrt(size[g] * size[h]), shared[h]]).sort((x, y) => y[1] - x[1]).slice(0, neighbours).map(([h, s, n]) => [h, Math.round(s * 1e4) / 1e4, n])
    for (const h of touched) shared[h] = 0
    touched.length = 0
  }
  return { n: N, scanned, artists: ids.size, memberships: member.length, size, nbr: Neighbours.from(nbr) }
}

/** Genres of the artists you have listened to: for each row of the artist table, the genres whose lists include any of its Spotify ids. */
export async function genresOfArtists(artists, meta, packed) {
  const out = artists.rows.map(() => null), place = new Map(meta.map((m, g) => [m[7], g])), known = artists.bySpotify
  await eachGenre(packed, (slug, p) => {
    const g = place.get(slug)
    if (g === undefined) return
    for (let i = 0; i + ID <= p.length; i += ID) {
      const a = known.get(p.slice(i, i + ID))
      if (a === undefined) continue
      const l = out[a] ??= []
      if (l.at(-1) !== g) l.push(g)
    }
  })
  for (const l of out) l?.sort((x, y) => x - y)
  return out
}

export const ATTRIBUTIONS = {
  equal: { name: 'Split equally', why: 'An artist’s minutes are divided equally between the genres that list them, so the total never grows.' },
  specific: { name: 'Favor small genres', why: 'Minutes are divided in proportion to 1 / genre size, because being listed in a small genre says more about an artist.' },
  full: { name: 'Count in full', why: 'Every genre gets all of the artist’s minutes. Shares are easy to picture, but the total is counted several times over.' },
}

/** Spreads per-artist weights over genres. Artists on no list go to `unmapped` instead of being dropped silently. */
export function attribute(weights, genresOf, size, method = 'equal', N = size.length) {
  const out = new Float64Array(N)
  let mapped = 0, unmapped = 0
  for (const [a, w] of weights) {
    if (!(w > 0)) continue
    const l = genresOf[a]
    if (!l?.length) { unmapped += w; continue }
    mapped += w
    if (method === 'full') { for (const g of l) out[g] += w; continue }
    let z = 0
    for (const g of l) z += method === 'specific' ? 1 / Math.max(1, size[g]) : 1
    for (const g of l) out[g] += (w * (method === 'specific' ? 1 / Math.max(1, size[g]) : 1)) / z
  }
  return { weights: out, mapped, unmapped, share: mapped + unmapped ? mapped / (mapped + unmapped) : null }
}

/**
 * Share of a genre's artists you know, pulled toward the typical share when the genre is tiny.
 * Knowing 2 of 3 artists is weak evidence of knowing the genre; 200 of 300 is strong. prior = how many typical artists to mix in.
 */
export const shrunkShare = (known, size, typical, prior = 20) => size ? (known + typical * prior) / (size + prior) : null

export const MILESTONES = [['Bronze', 0.1], ['Silver', 0.25], ['Gold', 0.5], ['Platinum', 0.75], ['Master', 0.9], ['Completionist', 1]]
export function milestone(known, size) {
  if (!size) return null
  let got = null, next = null
  for (const [name, need] of MILESTONES) if (known >= Math.ceil(size * need - 1e-9)) got = name; else { next = { name, need: Math.ceil(size * need - 1e-9) - known }; break }
  return { got, next }
}
