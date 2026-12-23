/** Turns row numbers into what the pages show. A missing name stays null; the page decides how to say so. */
export const artistOf = (dict, i) => { const r = dict.artists.rows[i]; return { i, n: r?.n ?? null, id: r?.s?.[0] ?? null, im: r?.im ?? null, p: r?.p ?? null } }
export const albumOf = (dict, i) => { const r = dict.albums.rows[i]; return i == null || !r ? null : { i, n: r.n ?? null, id: r.s?.[0] ?? null, im: r.im ?? null, rd: r.rd ?? null } }
export const songOf = (dict, i) => { const r = dict.tracks.rows[i], al = albumOf(dict, r?.al); return { i, n: r?.n ?? null, id: r?.s?.[0] ?? null, a: (r?.ar ?? []).map(x => dict.artists.rows[x]?.n).filter(Boolean).join(', ') || r?.an || null, ai: r?.ar?.[0] ?? null, im: al?.im ?? null, al: al?.n ?? null, d: r?.d ?? null } }
export const genreOf = (genres, i) => { const m = genres.meta[i]; return { i, n: m[0], color: m[4], slug: m[7], list: m[8], rank: m[9] ?? null, size: genres.size[i] } }
