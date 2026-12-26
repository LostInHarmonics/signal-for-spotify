/** Everything that touches Spotify itself, in one place. Reading is free; anything that changes your account says so and is only called from a click. */
export function createSpotify(P, { sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const stats = { analysis: { asked: 0, failed: 0, none: 0 }, library: { asked: 0, failed: 0 }, metadata: { asked: 0, failed: 0 }, artists: { asked: 0, failed: 0 }, search: { asked: 0, failed: 0 } }
  const idOf = u => u?.split(':')[2]
  /** A few at a time; stops early when asked to. */
  async function each(list, width, f, signal) { let i = 0; await Promise.all(Array.from({ length: Math.min(width, list.length) }, async () => { while (i < list.length && !signal?.aborted) await f(list[i++]) })) }
  /** Several panels may want the same song at once. They share one request; if another part of Spotify is asking too, it refuses the second one, so that is tried again a little later. */
  const asking = new Map(), analysis = id => { let p = asking.get(id); if (!p) { p = ask(id).finally(() => asking.delete(id)); asking.set(id, p) } return p }
  async function ask(id) { for (let tries = 0; ; tries++) { stats.analysis.asked++; try { return (await P.RequestBuilder.build().withHost('https://spclient.wg.spotify.com/audio-attributes/v1').withPath(`/audio-analysis/${id}`).withQueryParameters({ format: 'json' }).send())?.body ?? null } catch (e) { if (tries < 5 && /DUPLICATE_REQUEST/.test(`${e?.name} ${e?.code} ${e?.message}`)) { await sleep(300 * (tries + 1)); continue } stats.analysis.failed++; throw e } } }
  const many = ids => P.RequestBuilder.build().withHost('https://spclient.wg.spotify.com/audio-attributes/v1').withPath('/audio-features').withQueryParameters({ ids: ids.join(',') }).send().then(r => r?.body?.audio_features ?? null)
  const r3 = x => x === null || x === undefined ? null : Math.round(x * 1000) / 1000
  /** Spotify's own measurements of a song. Null when Spotify has none, which is different from a zero. */
  function features(f) {
    if (!f || !(f.tempo > 0)) return null
    return { key: f.key >= 0 ? f.key : null, mode: f.key >= 0 ? f.mode : null, bpm: Math.round(f.tempo * 10) / 10, ts: f.time_signature ?? null, loud: f.loudness ?? null, energy: r3(f.energy), dance: r3(f.danceability), valence: r3(f.valence), acoustic: r3(f.acousticness), instrumental: r3(f.instrumentalness), live: r3(f.liveness), speech: r3(f.speechiness) }
  }
  const track = s => ({ uri: s.uri, name: s.name, duration: s.duration?.milliseconds ?? s.durationMs ?? null, addedAt: s.addedAt ? new Date(s.addedAt).getTime() || null : null, playable: s.isPlayable ?? s.playability?.playable ?? null, artists: (s.artists ?? []).filter(a => /^spotify:artist:/.test(a.uri)).map(a => ({ uri: a.uri, name: a.name })), album: /^spotify:album:/.test(s.album?.uri) ? { uri: s.album.uri, name: s.album.name } : null })
  return {
    stats, features, each,
    analysis,
    /** found(id, value|null) for each song, 100 songs per request. Songs that could not be asked about are simply not reported. */
    async audio(ids, { signal, found }) { const parts = []; for (let i = 0; i < ids.length; i += 100) parts.push(ids.slice(i, i + 100)); let bad = 0; await each(parts, 2, async p => { if (bad > 3) return; stats.analysis.asked++; try { const l = await many(p); if (!l) throw Error('no answer'); const by = new Map(l.filter(Boolean).map(f => [f.id, f])); for (const id of p) { const f = features(by.get(id)); if (!f) stats.analysis.none++; found(id, f) } bad = 0; await sleep(150) } catch { bad++; stats.analysis.failed++ } }, signal) },
    /** Songs Spotify finds for a title and artist: [{ id, n, a: [names] }]. */
    async find(name, artist) { stats.search.asked++; try { const r = await P.GraphQLLoader(Spicetify.GraphQL.Definitions.searchModalResults, { searchTerm: `${name} ${artist}`, offset: 0, limit: 10, numberOfTopResults: 10, includeAudiobooks: false, includeArtistHasConcertsField: false, includePreReleases: false, includeAuthors: false }); return (r?.data?.searchV2?.topResultsV2?.itemsV2 ?? []).map(x => x.item?.data).filter(t => t?.__typename === 'Track').map(t => ({ id: t.uri.split(':')[2], n: t.name, a: (t.artists?.items ?? []).map(a => a.profile?.name) })) } catch (e) { stats.search.failed++; throw e } },
    /** Song lengths in ms, 100 per request. */
    async lengths(ids) { const out = new Map(); for (let i = 0; i < ids.length; i += 100) for (const f of await many(ids.slice(i, i + 100)) ?? []) if (f) out.set(f.id, f.duration_ms); return out },
    /** Monthly listeners, related artists and top songs, as Spotify's artist page shows them. */
    async artist(id) { stats.artists.asked++; try { const r = await P.GraphQLLoader(Spicetify.GraphQL.Definitions.queryArtistOverview, { uri: 'spotify:artist:' + id, locale: '', includePrerelease: false, preReleaseV2: false }), a = r?.data?.artistUnion; if (!a) return null; return { id, n: a.profile?.name ?? null, listeners: a.stats?.monthlyListeners ?? null, im: a.visuals?.avatarImage?.sources?.[0]?.url ?? null, related: (a.relatedContent?.relatedArtists?.items ?? []).map(x => ({ id: x.id ?? x.uri?.split(':')[2], n: x.profile?.name })).filter(x => x.id), top: (a.discography?.topTracks?.items ?? []).map(x => ({ id: x.track?.uri?.split(':')[2], n: x.track?.name, a: a.profile?.name, d: x.track?.duration?.totalMilliseconds ?? null })).filter(x => x.id) } } catch (e) { stats.artists.failed++; throw e } },
    /** An album's songs in order: [{ id, n, d }], or null. */
    async album(id) { stats.metadata.asked++; try { const r = await P.GraphQLLoader(Spicetify.GraphQL.Definitions.queryAlbumTracks, { uri: 'spotify:album:' + id, offset: 0, limit: 300 }), l = r?.data?.albumUnion?.tracksV2?.items ?? r?.data?.albumUnion?.tracks?.items; return l?.map(x => x.track).filter(t => /^spotify:track:/.test(t?.uri)).map(t => ({ id: t.uri.split(':')[2], n: t.name, d: t.duration?.totalMilliseconds ?? null })) ?? null } catch (e) { stats.metadata.failed++; throw e } },
    async liked({ signal, progress } = {}) { const out = []; for (let o = 0; !signal?.aborted; o += 500) { stats.library.asked++; const r = await P.LibraryAPI.getTracks({ offset: o, limit: 500, sort: { field: 'ADDED_AT', order: 'DESC' } }); out.push(...(r?.items ?? []).map(track)); progress?.(out.length, r?.totalLength ?? r?.unfilteredTotalLength ?? null); if ((r?.items?.length ?? 0) < 500) break } return out },
    async playlists({ signal, progress } = {}) {
      const list = [], walk = i => { for (const x of i ?? []) x.type === 'folder' ? walk(x.items) : /^spotify:playlist:/.test(x.uri) && list.push(x) }, out = []
      walk((await P.RootlistAPI.getContents())?.items)
      await each(list, 3, async p => { stats.library.asked++; try { const r = await P.PlaylistAPI.getContents(p.uri, { limit: 10000 }); out.push({ uri: p.uri, name: p.name, owned: !!(p.isOwnedBySelf ?? p.canAdd), songs: (r?.items ?? []).map(track) }) } catch { stats.library.failed++ } progress?.(out.length, list.length) }, signal)
      return out
    },
    /** Recording ids (ISRC) from Spotify's catalog, for telling identical recordings from look-alikes. */
    async isrc(ids, { signal, found }) {
      const hex = id => { const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'; let n = 0n; for (const c of id) n = n * 62n + BigInt(A.indexOf(c)); return n.toString(16).padStart(32, '0') }; let bad = 0
      await each(ids, 4, async id => { if (bad > 12) return; stats.metadata.asked++; try { const b = (await P.RequestBuilder.build().withHost('https://spclient.wg.spotify.com/metadata/4').withPath(`/track/${hex(id)}`).withQueryParameters({ market: 'from_token' }).send())?.body, x = b?.external_id?.find(e => /isrc/i.test(e.type))?.id; found(id, x ?? ''); bad = 0 } catch { stats.metadata.failed++; bad++ } }, signal)
    },
    now: () => P.PlayerAPI._state?.item ?? null,
    play: uri => P.PlayerAPI.play({ uri }, {}, {}),
    /** Adds to the end of your queue, 80 at a time. */
    async queue(uris) { for (let i = 0; i < uris.length; i += 80) { await P.PlayerAPI.addToQueue(uris.slice(i, i + 80).map(uri => ({ uri }))); await sleep(120) } return uris.length },
    /** Changes your account: makes a new private playlist. */
    async savePlaylist(name, uris) { const p = await P.RootlistAPI.createPlaylist(name, { before: 'start' }), uri = typeof p === 'string' ? p : p?.uri; for (let i = 0; i < uris.length; i += 100) await P.PlaylistAPI.add(uri, uris.slice(i, i + 100), { after: 'end' }); return uri },
    /** Changes your account: Liked Songs. */
    like: uris => P.LibraryAPI.add({ uris }), unlike: uris => P.LibraryAPI.remove({ uris }),
    open: uri => { const [, type, id] = uri.split(':'); P.History.push(`/${type}/${id}`) }, search: q => P.History.push(`/search/${encodeURIComponent(q)}`), idOf,
  }
}
