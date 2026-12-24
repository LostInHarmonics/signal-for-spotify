import * as S from './stats.mjs'
import { totals, sessions, firstSeen } from './aggregate.mjs'
import { attribute } from './genres.mjs'
import { daily } from './dna.mjs'

const sum = it => { let s = 0; for (const x of it) s += x; return s }
/**
 * Works the same number out in different ways and compares. The statistics are made by different code, so a mistake in one of them shows up here
 * even when each looks plausible by itself. Returns { checks: [{ what, period, ok, a, b }], failed, ok }. Only reads.
 */
export function checkStatistics(ctx) {
  const { table, dict, clock, genres } = ctx, checks = []
  const same = (period, what, a, b, slack = 1e-6) => checks.push({ what, period, a, b, ok: Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= slack * Math.max(1, Math.abs(a), Math.abs(b)) }), holds = (period, what, ok, a = null, b = null) => checks.push({ what, period, a, b, ok: !!ok })
  const year = t => new Date(clock.local(t)).getUTCFullYear()
  if (!table.n) return { checks, failed: [], ok: true }
  const whole = [table.end[0], table.end[table.n - 1] + 1], years = []; let from = 0
  for (let i = 1; i <= table.n; i++) if (i === table.n || year(table.end[i]) !== year(table.end[from])) { years.push([String(year(table.end[from])), from, i]); from = i }
  const all = []
  for (const [name, a, b] of [['all years', 0, table.n], ...years]) {
    const t = totals(table, dict, a, b), firstOnly = totals(table, dict, a, b, { credit: 'first' }), full = totals(table, dict, a, b, { credit: 'full' }), lo = table.end[a], hi = table.end[b - 1] + 1, d = daily(ctx, a, b, lo, hi), ses = sessions(table, a, b)
    all.push([name, t])
    same(name, 'minutes of all songs = minutes listened', sum(t.tracks.values()), t.minutes); same(name, 'plays of all songs = plays', sum(t.trackPlays), t.plays)
    same(name, 'minutes shared between artists = minutes listened', sum(t.artists.values()) + t.noArtist, t.minutes); same(name, 'minutes of main artists = minutes listened', sum(firstOnly.artists.values()) + firstOnly.noArtist, t.minutes)
    same(name, 'minutes of all albums = minutes listened', sum(t.albums.values()) + t.noAlbum, t.minutes); same(name, 'minutes of all days = minutes listened', sum(d.map(x => x[1])), t.minutes); same(name, 'plays of all days = plays', sum(d.map(x => x[2])), t.plays)
    same(name, 'plays of all sessions = plays', sum(ses.map(s => s.b - s.a)), t.plays); same(name, 'minutes of all sessions = minutes listened', sum(ses.map(s => s.ms)) / 6e4, t.minutes)
    let less = 0; for (const [k, v] of t.artists) if (v > (full.artists.get(k) ?? 0) + 1e-6) less++; holds(name, 'nobody gets more minutes shared than in full', !less, less, 0)
    const w = [...t.artists.values()].filter(x => x > 0), n = w.length
    if (n) {
      const h = S.entropy(w), hh = S.hhi(w), g = S.gini(w), slack = 1e-9
      holds(name, 'variety lies between none and the most possible', h >= -slack && h <= Math.log2(n) + slack, h, Math.log2(n)); holds(name, 'concentration lies between even and one artist only', hh >= 1 / n - slack && hh <= 1 + slack, hh, 1 / n)
      same(name, 'Simpson = 1 − concentration', S.simpson(w), 1 - hh); holds(name, 'inequality lies between 0 and 1', g >= -slack && g <= 1 + slack, g, 1); holds(name, 'the top ten have at least the share of the first', S.topShare(w, 10) >= S.topShare(w, 1) - slack, S.topShare(w, 10), S.topShare(w, 1))
      holds(name, 'effective artists: fewer than there are, and fewer the more the big ones count', S.effectiveCount(w, 2) <= S.effectiveCount(w, 1) + slack && S.effectiveCount(w, 1) <= n + 1e-6, S.effectiveCount(w, 1), n)
    }
    if (genres) for (const method of ['equal', 'specific']) { const x = attribute(t.artists, genres.of, genres.size, method); let known = 0; for (const [i, v] of t.artists) if (genres.of[i]?.length) known += v; same(name, `minutes of all genres = minutes of artists with a genre (${method})`, sum(x.weights), known, 1e-5) }
  }
  same('all years', 'minutes of the single years = minutes of all years', sum(all.slice(1).map(x => x[1].minutes)), all[0][1].minutes); same('all years', 'plays of the single years = plays of all years', sum(all.slice(1).map(x => x[1].plays)), all[0][1].plays)
  const first = firstSeen(table, dict).artists, played = first.filter(x => x !== Infinity); same('all years', 'artists heard for the first time = artists heard', played.length, all[0][1].artists.size); holds('all years', 'nobody is first heard outside the history', played.every(x => x >= whole[0] && x < whole[1]))
  const failed = checks.filter(c => !c.ok); return { checks, failed, ok: !failed.length }
}
