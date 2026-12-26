import { entropy, hhi, effectiveCount, topShare, countForShare, similarityDiversity } from './stats.mjs'
import { attribute } from './genres.mjs'
import { topOf } from './aggregate.mjs'
import { makeGraph, communities } from './graph.mjs'

/**
 * The fingerprint page: a written summary of a whole listening history. Everything on it, the sentences included, is worked out from the numbers,
 * so it can be made again whenever there are new plays. The result is plain data: { sub, tiles, sections, raw }.
 * ctx is the engine's context, totals the lifetime totals (songs split between their artists), table the genre table of explore.mjs.
 */
const n0 = v => Math.round(v).toLocaleString('en-US'), n1 = v => (Math.round(v * 10) / 10).toLocaleString('en-US'), pct = v => `${v >= .1 ? Math.round(v * 100) : Math.round(v * 1000) / 10}%`, many = (n, one, more = one + 's') => `${n0(n)} ${n === 1 ? one : more}`
const list = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`
const NEAR = 40, FAMILIES = 400

/** Expected artists you know in each genre, from the genres closest to it on the map and in popularity. Only the closest are kept, so nothing is sorted in full. */
export function expected(meta, known, size, near = NEAR) {
  const N = meta.length, D = 6, at = new Float64Array(N * D), xs = Math.max(1, ...meta.map(m => m[1])), ys = Math.max(1, ...meta.map(m => m[2])), out = new Float64Array(N)
  meta.forEach((m, g) => { const c = /^#[0-9a-f]{6}$/i.test(m[4]) ? [1, 3, 5].map(i => parseInt(m[4].slice(i, i + 2), 16) / 255) : [.5, .5, .5]; at.set([m[1] / xs, m[2] / ys, ...c, .4 * Math.log(m[9] ?? N)], g * D) })
  const d = new Float64Array(near), who = new Int32Array(near)
  for (let g = 0; g < N; g++) {
    let n = 0
    for (let h = 0; h < N; h++) {
      if (h === g || !size[h]) continue
      let s = 0; for (let k = 0; k < 5; k++) { const x = at[g * D + k] - at[h * D + k]; s += x * x }
      const v = Math.sqrt(s) + Math.abs(at[g * D + 5] - at[h * D + 5]); if (n === near && v >= d[n - 1]) continue
      let i = n < near ? n++ : n - 1; for (; i && d[i - 1] > v; i--) { d[i] = d[i - 1]; who[i] = who[i - 1] } d[i] = v; who[i] = h
    }
    let k = 0, s = 0; for (let i = 0; i < n; i++) { k += known[who[i]]; s += size[who[i]] } out[g] = (k + .5) / (s + 1)
  }
  return out
}

export function fingerprint({ genres, dict }, totals, table, { now = Date.now(), least = 2 } = {}) {
  const { of, size, nbr, meta } = genres, N = size.length, name = g => meta[g][0], who = a => { const n = dict.artists.rows[a]?.n; return n === 'Various Artists' ? null : n }, min = totals.artists, rows = table.rows
  const { weights: F, mapped, share: matched } = attribute(min, of, size), sum = [...min.values()].reduce((a, b) => a + b, 0), art = [...min.values()]
  // the artists you know in every genre
  const K = Array.from({ length: N }, () => new Set()); of.forEach((l, a) => { if (l && dict.artists.rows[a]?.n !== 'Various Artists' && (totals.artistPlays.get(a) ?? 0) >= least) for (const g of l) K[g].add(a) })
  const inside = g => [...K[g]].map(a => min.get(a) ?? 0).filter(x => x > 0), scanned = [...size].filter(Boolean).length
  const led = (g, k = 3) => topOf(new Map([...K[g]].filter(who).map(a => [a, min.get(a) ?? 0])), k).map(x => who(x[0])).join(', ')
  /** Leaves out a genre when most of the artists you know there already count for one above it. */
  const distinct = (l, n, lim = .5) => { const out = []; for (const g of l) { if (out.every(h => { let c = 0; for (const a of K[g]) if (K[h].has(a)) c++; return c < lim * Math.min(K[g].size, K[h].size) })) out.push(g); if (out.length === n) break } return out }
  const all = Array.from({ length: N }, (_, g) => g).filter(g => size[g]), by = f => (a, b) => f(b) - f(a)

  // ---- headline numbers
  const w = Array.from(F), sparse = new Map(w.map((v, g) => [g, v]).filter(x => x[1] > 0)), bits = entropy(w) ?? 0, eff = 2 ** bits, sim = similarityDiversity(sparse, g => [[g, 1], ...nbr.get(g)]) ?? 0, conc = (hhi(art) ?? 0) * 1e4, top = topOf(min, 12).filter(x => who(x[0])), first = top[0]
  const knows = k => all.filter(g => K[g].size >= k), three = knows(3), known = new Set(); K.forEach(s => s.forEach(a => known.add(a)))
  const without = first && (m => ({ hhi: (hhi([...m.values()]) ?? 0) * 1e4, eff: 2 ** (entropy(Array.from(attribute(m, of, size).weights)) ?? 0) }))(new Map([...min].filter(x => x[0] !== first[0])))

  // ---- families: genres that share many artists
  const act = topOf(sparse, FAMILIES).map(x => x[0]), at = new Map(act.map((g, i) => [g, i])), seen = new Set(), edges = []
  act.forEach((g, i) => { for (const [h, s] of nbr.get(g)) { const j = at.get(h), id = Math.min(i, j) * FAMILIES + Math.max(i, j); if (j === undefined || s <= .05 || seen.has(id)) continue; seen.add(id); edges.push([i, j, s]) } })
  const fam = new Map(); if (act.length) communities(makeGraph(act.length, edges)).forEach((c, i) => fam.set(c, [...fam.get(c) ?? [], act[i]]))
  const families = [...fam.values()].map(l => ({ l, pct: l.reduce((s, g) => s + F[g], 0) / mapped })).sort((a, b) => b.pct - a.pct).slice(0, 12), called = f => f.l.slice(0, 2).map(name).join(' / ')

  // ---- compared with similar genres
  const counts = Float64Array.from(K, s => s.size), exp = expected(meta, counts, size), use = all.filter(g => size[g] >= 30), dev = g => (counts[g] - size[g] * exp[g]) / Math.sqrt(size[g] * exp[g] * (1 - exp[g]))
  const over = distinct(use.filter(g => dev(g) > 2 && counts[g] >= 5).sort(by(dev)), 12), under = use.filter(g => dev(g) < -2).sort((a, b) => dev(a) - dev(b)).slice(0, 12)

  // ---- tables
  const ranked = all.filter(g => meta[g][9]).sort((a, b) => meta[a][9] - meta[b][9]), rare = ranked.slice(Math.floor(ranked.length / 2)).filter(g => K[g].size >= 15), obscure = distinct(rare.sort(by(g => rows[g].range?.[0] ?? 0)), 12)
  const big = all.filter(g => inside(g).length >= 10 && rows[g].min >= 1000), spread = new Map(big.map(g => [g, effectiveCount(inside(g))])), one = new Map(big.map(g => [g, hhi(inside(g)) * 1e4]))
  const diverse = distinct([...big].sort(by(g => spread.get(g))), 10, .6), single = distinct(big.filter(g => one.get(g) >= 2500).sort(by(g => one.get(g))), 10), shares = topOf(sparse, 15).map(x => x[0])

  // ---- far-apart genres that share artists you know, more often than two unrelated genres would
  const wide = all.filter(g => K[g].size >= 12 && rows[g].min >= 1500), pairs = [], used = new Set(), links = [], Y = Math.max(1, ...meta.map(m => m[2])), X = Math.max(1, ...meta.map(m => m[1])), hue = g => [1, 3, 5].map(i => parseInt(meta[g][4]?.slice(i, i + 2), 16) / 255 || 0), place = new Map(wide.map(g => [g, [meta[g][1] / X, meta[g][2] / Y, ...hue(g)]]))
  wide.forEach((g, i) => { for (const h of wide.slice(0, i)) { if (Math.hypot(...place.get(g).map((x, k) => x - place.get(h)[k])) < .45 || nbr.between(g, h) > .06) continue; let c = 0; for (const a of K[g]) if (K[h].has(a)) c++; if (c < 4) continue; const e = K[g].size * K[h].size / known.size; if (c > e) pairs.push([(c - e) / Math.sqrt(e + .5), g, h, c]) } })
  for (const [, g, h, c] of pairs.sort((a, b) => b[0] - a[0])) { if (used.has(g) || used.has(h)) continue; used.add(g); used.add(h); const both = topOf(new Map([...K[g]].filter(a => K[h].has(a) && who(a)).map(a => [a, min.get(a) ?? 0])), 5).map(x => who(x[0])); links.push([`${name(h)} and ${name(g)}:`, `${list(both)}${c > both.length ? `, among ${n0(c)} artists you know on both lists` : ''}.`]); if (links.length === 8) break }

  const tab = (l, ...cols) => l.length ? { table: { cols: ['Genre', ...cols.map(c => c[0])], rows: l.map(g => [name(g), ...cols.map(c => c[1](g))]) } } : {}, LED = ['Led by', g => led(g)], none = (l, t, else_) => l.length ? t : [else_]
  const tenth = q => { const l = ranked.slice(Math.floor(ranked.length * q / 10), Math.floor(ranked.length * (q + 1) / 10)); return l.length ? Math.round(1000 * l.filter(g => K[g].size >= 3).length / l.length) / 10 : 0 }
  const lost = topOf(new Map([...min].filter(([a]) => !of[a]?.length && who(a))), 2).map(x => who(x[0])), median = (v => v.length ? v[Math.floor(v.length / 2)] : 0)(all.map(g => K[g].size / size[g]).sort((a, b) => a - b))
  const date = new Date(now).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }), share1 = first ? first[1] / sum : 0, share2 = top[1] ? top[1][1] / sum : 0, t10 = topShare(art, 10) ?? 0
  return {
    made: now, sub: `Based on ${n0(totals.minutes)} minutes, ${many(totals.plays, 'play')} and ${many(scanned, 'genre')} on Every Noise at Once. ${date}.`,
    tiles: [['Shannon entropy', `${bits.toFixed(2)} bits`, `of a possible ${Math.log2(N).toFixed(2)} across ${n0(N)} genres (${Math.round(100 * bits / Math.log2(N))}%)`], ['Effective genres', n0(eff), `${n0(sim)} when similar genres count as partly the same`], ['Artist concentration (HHI)', n0(conc), `out of 10,000; like ${many(conc ? 1e4 / conc : 0, 'artist')} played equally`], ['Genres you know', n0(three.length), `3 or more artists each, ${pct(three.length / N)} of the map`]],
    sections: [
      { title: 'Your fingerprint', note: '', text: [
        `Your listening is spread as if you played ${n0(eff)} genres equally.${first ? ` ${who(first[0])} alone ${share1 >= .02 ? 'takes' : 'takes just'} ${pct(share1)} of it${share2 && share1 / share2 >= 1.5 ? `, ${n1(share1 / share2)} times as much as ${who(top[1][0])} in second place` : top[1] ? `, close to ${who(top[1][0])} at ${pct(share2)}` : ''}.` : ''}`,
        ...(families.length > 2 ? [`Your largest group of related genres is ${called(families[0])}, with ${pct(families[0].pct)} of your genre-matched listening. ${called(families[1])} (${pct(families[1].pct)}) and ${called(families[2])} (${pct(families[2].pct)}) come next.`] : []),
        ...(diverse.length && single.length ? [`You explore some genres and return to favorites in others. In ${name(diverse[0])} you spread your time like ${n0(spread.get(diverse[0]))} artists played equally; in ${name(single[0])}, ${led(single[0], 1)} is most of it.`] : []),
        ...(obscure.length ? [`Off the beaten path, you know ${list(obscure.slice(0, 3).map(name))} much better than you know most genres.`] : [])] },
      { title: 'Genre families', text: none(families, [], 'There isn’t enough genre-matched listening for this yet.'), note: families.length ? `Your ${families.length} largest groups, made from genres that share many artists and named after their two biggest. Together they hold ${pct(families.reduce((s, f) => s + f.pct, 0))} of your genre-matched listening.` : '', ...(families.length ? { bars: families.map(f => [called(f), Math.round(f.pct * 1000) / 10]) } : {}) },
      { title: 'How much of the map you’ve covered', text: [`You know at least one artist in ${many(knows(1).length, 'genre')} (${pct(knows(1).length / N)}), three or more in ${n0(three.length)} (${pct(three.length / N)}), and ten or more in ${n0(knows(10).length)} (${pct(knows(10).length / N)}). You know at least a quarter of the artists in ${n0(all.filter(g => K[g].size / size[g] >= .25).length)}.`, `Counted by artist, that’s ${n0(known.size)} of the ${n0(genres.artists)} on the map, or ${pct(known.size / Math.max(1, genres.artists))}. In the typical genre you know ${pct(median)} of the artists.`, 'The chart shows the share of genres where you know three or more artists, from the most popular tenth to the most obscure.'], note: '', bars: Array.from({ length: 10 }, (_, q) => [q === 0 ? 'Most popular 10%' : q === 9 ? 'Most obscure 10%' : `${q * 10}–${q * 10 + 10}%`, tenth(q)]) },
      { title: 'How concentrated your artists are', text: [`HHI adds up the squared share of every artist. Yours is ${n0(conc)} out of 10,000. Your top 10 artists make up ${pct(t10)} of your listening, your top 100 make up ${pct(topShare(art, 100) ?? 0)}, and it takes ${n0(countForShare(art) ?? 0)} to reach half.`, ...(first && without.hhi ? [`Without ${who(first[0])}, the HHI would be ${n0(without.hhi)} and your effective genres ${n0(without.eff)}.`] : [])], note: 'Share of all listening, with each song’s minutes split between its credited artists.', bars: top.map(([a, m]) => [who(a), Math.round(m / sum * 1e4) / 100]) },
      { title: 'Where your listening is concentrated', text: ['Each artist’s minutes are split across all their genres, so these shares can be compared fairly.'], note: '', ...tab(shares, ['Share', g => `${(100 * F[g] / mapped).toFixed(2)}%`], LED) },
      { title: 'Obscure genres you’ve explored most', text: none(obscure, ['From the less popular half of the map, where you know at least 15 artists. They’re ordered by a cautious estimate of coverage, so tiny lists don’t win by luck.'], 'No genre in the less popular half of the map has 15 artists you know yet.'), note: obscure.length ? 'Famous names on a small genre’s list can lift it here even if you never sought it out. Genres sharing most of your artists with one above them are left out.' : '', ...tab(obscure, ['You know', g => `${n0(K[g].size)} of ${n0(size[g])}`], LED) },
      { title: 'Genres with the most artist diversity', text: none(diverse, ['Effective artists is how many equally played artists would give the same spread. For genres with at least 10 artists you know and 1,000 minutes.'], 'No genre has 10 artists you know and 1,000 minutes yet.'), note: '', ...tab(diverse, ['Effective artists', g => n0(spread.get(g))], LED) },
      { title: 'Genres that are mostly one artist', text: none(single, ['An HHI near 10,000 means one artist is nearly all of your listening in that genre.'], 'None of your bigger genres is dominated by one artist.'), note: '', ...tab(single, ['HHI', g => n0(one.get(g))], LED) },
      { title: 'Unusually high: you know more than expected', text: none(over, ['Each genre is compared with the 40 genres closest to it in sound and popularity.'], 'Nothing stands out.'), note: over.length ? 'Read this as a ranking, not as exact odds, because neighboring genres share artists.' : '', ...tab(over, ['You know', g => n0(K[g].size)], ['Expected', g => n1(size[g] * exp[g])]) },
      { title: 'Unusually low: genres you skip', text: none(under, ['You know far fewer artists here than in the 40 most similar genres.'], 'Nothing stands out.'), note: '', ...tab(under, ['You know', g => n0(K[g].size)], ['Expected', g => n1(size[g] * exp[g])]) },
      { title: 'Unexpected connections', text: none(links, ['These genres sit far apart on the map and aren’t closely related, but artists you know are on both lists.'], 'No far-apart genres share enough artists you know yet.'), note: '', ...(links.length ? { items: links } : {}) },
      { title: 'How this was worked out, and its limits', text: [], note: '', items: [['Artists you know', `are those with at least ${least} plays, as on the Genres page.`], ['Songs with several artists.', 'Each song’s minutes are split equally between its credited artists.'], ['Overlapping genres.', 'An artist’s minutes are split equally across every genre that lists them.'], ['Similar genres.', `The ${n0(sim)} figure treats genres as partly the same when they share artists. Another measure of similarity would give a different number.`], ...(matched !== null && matched < .995 ? [['Unmatched listening.', `${pct(1 - matched)} of your minutes are from artists on no genre list${lost.length ? `, including ${list(lost)}` : ''}. They’re left out of genre numbers but included in artist ones.`]] : []), ...(totals.unknown ? [['Unknown lengths.', `${many(totals.unknown, 'play')} have no known length and count as plays only.`]] : []), ['Genre lists', 'are as they were when you last ran the scan on the Genre map.']] },
    ],
    raw: { minutes: totals.minutes, plays: totals.plays, bits, eff, sim, hhi: conc, genres: three, top: top.map(x => who(x[0])) },
  }
}

/** What is different from an earlier fingerprint. Null when the earlier one was made another way and can't be compared. */
export function sinceThen(now, then, meta) {
  const a = then?.raw, b = now?.raw; if (!a || !b) return null
  const had = new Set(a.genres), old = new Set(a.top), fresh = b.genres.filter(g => !had.has(g)).map(g => meta[g][0])
  return { at: then.made, plays: b.plays - a.plays, minutes: b.minutes - a.minutes, bits: b.bits - a.bits, eff: b.eff - a.eff, hhi: b.hhi - a.hhi, known: b.genres.length - a.genres.length, fresh: fresh.slice(0, 12), more: Math.max(0, fresh.length - 12), artists: b.top.filter(x => !old.has(x)) }
}
