// SIGNAL colors: color schemes, each in a light and a dark version, switched while Spotify runs.
// Every scheme is a few seed colors; the rest is mixed from them and pushed until it is readable. colors.mjs prints the contrast of each one and writes color.ini.
// A scheme needs only `name`, `coat` (its main color), `eyes` (its accent) and `stripes`. `light` and `dark` can fix the calm version's colors by hand.
// Schemes of your own go into schemes.local.js next to this file; install.sh puts them in. See docs/CONFIGURATION.md.
;(function colors() {
  const SCHEMES = {
    sunset: { name: 'Sunset', coat: '#f6a23e', eyes: '#e2571c', stripes: ['#ea3f43', '#f47a2c', '#f9cf45'], light: { bg: '#fff5e6', text: '#3a1a14', accent: '#bd420e', warn: '#a8124a' }, dark: { bg: '#0e0809', text: '#f6ebe2', accent: '#ffb24a', warn: '#ff5a47', keep: { 'main-elevated': '#181011', card: '#181011', highlight: '#1f1516', 'highlight-elevated': '#2a1c1c', 'tab-active': '#2a1c1c', notification: '#2a1c1c', 'selected-row': '#cdbaae', 'button-active': '#ffd07a', 'button-disabled': '#4b3a36', misc: '#4b3a36' } } },
    violet: { name: 'Violet', coat: '#a678d6', eyes: '#7a2fb5', stripes: ['#2b3b7e', '#6a2f8e', '#ec4590'], light: { bg: '#f6f0fc', text: '#231a45', accent: '#6f2c9c', warn: '#b03a00' }, dark: { bg: '#0c0917', text: '#efe9fa', accent: '#c79bea', warn: '#ff7a5c' } },
    sky: { name: 'Sky', coat: '#58b4ea', eyes: '#1577bf', stripes: ['#ec4141', '#ef7135', '#f5d73f', '#5fbb4e', '#1b98d1', '#7a3ba0'], light: { bg: '#ebf7fe', text: '#0f2a44', accent: '#0a67a3', warn: '#b8321a' }, dark: { bg: '#070d14', text: '#e6f3fb', accent: '#6ccbf7', warn: '#ff6a4d' } },
    pink: { name: 'Pink', coat: '#f588b8', eyes: '#d42272', stripes: ['#eb458b', '#f57fb4', '#53b3e6'], light: { bg: '#fff0f6', text: '#44122b', accent: '#c41d66', warn: '#94480a' }, dark: { bg: '#140910', text: '#fbe8f1', accent: '#ff7db5', warn: '#ffb24a' } },
    meadow: { name: 'Meadow', coat: '#f3dc62', eyes: '#c9467f', stripes: ['#f3a8c8', '#ea7fae', '#4fb8ae'], light: { bg: '#fffbe0', text: '#3d3122', accent: '#b0386f', warn: '#9a4a00' }, dark: { bg: '#11100a', text: '#f8f4dc', accent: '#f7a9cb', warn: '#ffa23d' } },
    indigo: { name: 'Indigo', coat: '#8f83dc', eyes: '#5341a3', stripes: ['#4a2a78', '#5e50a2', '#5ac0da'], light: { bg: '#f6f7fb', text: '#221c3a', accent: '#5341a3', warn: '#b03a1a' }, dark: { bg: '#0c0c14', text: '#eeeef6', accent: '#a99bf0', warn: '#ff7a5c' } },
    orchard: { name: 'Orchard', coat: '#a7c957', eyes: '#3f7d1c', stripes: ['#d0402f', '#f0a13c', '#62a53a'], light: { bg: '#fbf5dc', text: '#3b2414', accent: '#3c7219', warn: '#b52c1c' }, dark: { bg: '#110d07', text: '#f6eddb', accent: '#a8d05a', warn: '#ff6a4d' } },
    dawn: { name: 'Dawn', coat: '#e6b7dd', eyes: '#a86a00', stripes: ['#4fc3b0', '#5aa9e6', '#a98be0', '#ee8fc8'], light: { bg: '#fffdf8', text: '#33283f', accent: '#856000', warn: '#b0263c' }, dark: { bg: '#0f0d12', text: '#f7f3ea', accent: '#f2cf6b', warn: '#ff7a5c' } },
    midnight: { name: 'Midnight', coat: '#4a63c4', eyes: '#2f45a6', stripes: ['#2c3a86', '#4f6fcb', '#8fb4f2'], light: { bg: '#ecf0fb', text: '#161e42', accent: '#2f45a6', warn: '#b0321c' }, dark: { bg: '#060914', text: '#e6ebfa', accent: '#8fb0f5', warn: '#ff7a5c' } },
    burgundy: { name: 'Burgundy and gold', coat: '#a8324f', eyes: '#8c1d40', stripes: ['#7d1f3f', '#b5523b', '#e8b04a'], light: { bg: '#fbf1ee', text: '#3b101f', accent: '#8c1d40', warn: '#8a5200' }, dark: { bg: '#1c0a14', text: '#f7e9e2', accent: '#f0b44c', warn: '#ff7a66' } },
    signal: { name: 'Signal', coat: '#2fb8ac', eyes: '#0b6f69', stripes: null, light: { bg: '#f3f6f7', text: '#10191e', accent: '#0b6f69', warn: '#a84a00' }, dark: { bg: '#080a0d', text: '#e6edf0', accent: '#3dd6cb', warn: '#ffb24a', keep: { 'main-elevated': '#10141a', card: '#10141a', highlight: '#141a21', 'highlight-elevated': '#1b232c', 'tab-active': '#1b232c', notification: '#1b232c', 'selected-row': '#b4c2c9', 'button-active': '#6bede3', 'button-disabled': '#39444c', misc: '#39444c', 'notification-error': '#ff6a4d' } } },
  }
  const LOCAL = null /*LOCAL SCHEMES*/
  if (LOCAL) { for (const k of LOCAL.replaces ?? []) delete SCHEMES[k]; const own = { ...SCHEMES }; for (const k in SCHEMES) delete SCHEMES[k]; Object.assign(SCHEMES, LOCAL.schemes, own) }
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
  const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => v + (q[i] - v) * t)) }
  const lum = h => { const f = rgb(h).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2] }
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) }
  /** Moves a color toward `to` in small steps until it reads against every background given. */
  const reach = (c, backs, ratio, to) => { for (let i = 0; i < 60 && backs.some(b => contrast(c, b) < ratio); i++) c = mix(c, to, .04); return c }

  // ---- lightness, strength and hue the way eyes see them (OKLCH), so two schemes with the same numbers look equally light and equally strong
  const line = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, curve = v => 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055)
  function see(h) { const [r, g, b] = rgb(h).map(line), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b), A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s; return { L: .2104542553 * l + .793617785 * m - .0040720468 * s, C: Math.hypot(A, B), h: Math.atan2(B, A) } }
  /** The color with this lightness, strength and hue. Where a screen can't show it that strong, it becomes weaker, never another hue. */
  function make(L, C, h) {
    for (; ; C *= .95) {
      const A = C * Math.cos(h), B = C * Math.sin(h), l = (L + .3963377774 * A + .2158037573 * B) ** 3, m = (L - .1055613458 * A - .0638541728 * B) ** 3, s = (L - .0894841775 * A - 1.291485548 * B) ** 3, c = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
      if (C < .002 || c.every(v => v >= -.0005 && v <= 1.0005)) return hex(c.map(v => curve(Math.max(0, Math.min(1, v)))))
    }
  }
  /** Like reach, but keeps the hue and strength: it only gets lighter or darker. */
  const stretch = (c, backs, ratio, up) => { let { L, C, h } = see(c), o = c; for (let i = 0; i < 90 && backs.some(b => contrast(o, b) < ratio); i++) o = make(L = Math.max(0, Math.min(1, L + (up ? .01 : -.01))), C, h); return o }
  const apart = (a, b) => { const d = Math.abs(a - b) % (2 * Math.PI); return Math.min(d, 2 * Math.PI - d) }

  /** The seeds of a scheme, with what isn't given worked out: a hue for its surfaces, an accent, and a warning color far from the accent. */
  const known = {}
  function seeds(id) {
    if (known[id]) return known[id]; const p = SCHEMES[id], stripes = p.stripes ?? [p.eyes, p.coat], coat = see(p.coat), main = coat.C > .025 ? coat : stripes.map(see).find(c => c.C > .04) ?? coat, C = Math.max(.045, Math.min(.13, main.C * (coat.C > .025 ? 1 : .6))), eyes = see(p.eyes)
    // Dark orange and yellow are brown. Dark surfaces take the nearest strong stripe that isn't, or lean toward wine red.
    const muddy = h => h > .72 && h < 2.25, other = stripes.map(see).find(c => c.C > .07 && !muddy(c.h)), night = muddy(main.h) ? other?.h ?? .42 : main.h
    const H = main.h, lamp = see(p.dark?.accent ?? p.eyes), ink = see(p.light?.accent ?? p.eyes), warnOf = c => [.5, .85, 1.25, .1, 6.1].sort((a, b) => apart(b, c.h) - apart(a, c.h))[0], warnHue = { light: warnOf(ink), dark: warnOf(lamp) }
    return known[id] = { stripes, H, night, C, eyes, lamp, ink, light: p.light ?? { bg: make(.973, .016, H), text: make(.25, .05, H), accent: p.eyes, warn: make(.5, .18, warnHue.light) }, dark: p.dark ?? { bg: make(.15, .022, night), text: make(.96, .012, night), accent: make(.8, Math.min(.15, eyes.C + .02), eyes.h), warn: make(.72, .17, warnHue.dark) }, warnHue }
  }
  /** How much of the light behind a panel shows through it when colors fill the background. user.css uses the same numbers. */
  const THROUGH = { light: .42, dark: .46, black: .62 }
  const cache = {}
  function build(id, mode, fill = false) {
    const k = id + mode + fill; if (cache[k]) return cache[k]; const S = seeds(id), black = mode === 'black', light = mode === 'light', C = S.C, H = light ? S.H : S.night, end = light ? '#000000' : '#ffffff'; let t, lights
    if (fill) {
      // Surfaces carry the scheme's own color. Cards stand clearly apart from the page, and text is as dark or as light as it gets without looking harsh.
      const bg = black ? '#000000' : light ? make(.9, C * .8, H) : make(.215, C * .72, H), card = black ? make(.2, C * .6, H) : light ? make(.977, C * .2, H) : make(.285, C * .68, H), hi = light ? make(.86, C * .85, H) : make(black ? .26 : .335, C * .7, H), hiUp = light ? make(.82, C * .9, H) : make(black ? .31 : .385, C * .72, H), misc = light ? make(.62, C, H) : make(.55, C * .8, H)
      lights = [S.stripes[0], S.stripes[S.stripes.length > 2 ? 2 : S.stripes.length - 1], S.stripes[1] ?? S.stripes[0]].map(c => { const v = see(c), c1 = v.C < .03 ? { C: C, h: H } : { C: Math.max(.09, Math.min(light ? .15 : .19, v.C)), h: v.h }; return light ? make(Math.max(.79, Math.min(.86, v.L)), c1.C, c1.h) : make(Math.max(.34, Math.min(black ? .42 : .46, v.L)), c1.C, c1.h) })
      const worst = lights.map(c => mix(bg, c, THROUGH[mode])), all = [bg, card, hi, ...worst], hot = stretch(light ? make(Math.min(.55, S.ink.L), Math.max(.12, S.ink.C), S.ink.h) : make(Math.max(.78, S.lamp.L), Math.max(.11, Math.min(.17, S.lamp.C)), S.lamp.h), all, 4.6, !light), warn = stretch(light ? make(.5, .2, S.warnHue.light) : make(.76, .16, S.warnHue.dark), all, 4.6, !light)
      const text = light ? make(.17, .04, H) : make(.985, .008, H), subtext = stretch(light ? make(.36, .06, H) : make(.87, .035, H), [bg, card, hi, hiUp, ...worst], 6, !light)
      t = { text, subtext, main: bg, 'main-elevated': card, highlight: hi, 'highlight-elevated': hiUp, sidebar: bg, player: bg, card, shadow: light ? make(.3, .06, H) : '#000000', 'selected-row': mix(text, bg, .1), button: hot, 'button-active': mix(hot, light ? text : '#ffffff', .22), 'button-disabled': misc, 'tab-active': hiUp, notification: hiUp, 'notification-error': warn, misc, warn }
    } else {
      const { bg: own, text, accent, warn, keep: kept } = S[light ? 'light' : 'dark'], bg = black ? '#000000' : own, keep = black ? null : kept, tone = mix(bg, accent, .5)
      const card = light ? mix(bg, '#ffffff', .6) : mix(bg, text, .06), hi = light ? mix(bg, tone, .11) : mix(bg, text, .095), hiUp = light ? mix(bg, tone, .24) : mix(bg, text, .14), misc = light ? mix(bg, text, .36) : mix(bg, text, .3)
      const backs = [bg, card, hi, hiUp], hot = reach(accent, [bg, card, hi], 4.5, end)
      t = { text, subtext: reach(mix(text, bg, .22), backs, 6, text), main: bg, 'main-elevated': card, highlight: hi, 'highlight-elevated': hiUp, sidebar: bg, player: bg, card, shadow: light ? mix(text, '#000000', .3) : '#000000', 'selected-row': mix(text, bg, .16), button: hot, 'button-active': mix(hot, light ? text : '#ffffff', .22), 'button-disabled': misc, 'tab-active': hiUp, notification: hiUp, 'notification-error': reach(warn, [bg, card, hi], 4.5, end), misc, warn: reach(warn, [bg, card, hi], 4.5, end), ...keep }
      lights = [S.stripes[0], S.stripes[S.stripes.length > 2 ? 2 : S.stripes.length - 1], S.stripes[1] ?? S.stripes[0]]
    }
    return cache[k] = { tokens: t, light, lights, stripes: SCHEMES[id].stripes?.map(c => stretch(c, [t.main], 3, !light)) ?? null, raw: S.stripes }
  }
  if (typeof document === 'undefined') { globalThis.__signalColors = { SCHEMES, build, contrast, mix, rgb, see, apart, THROUGH }; return }   // for colors.mjs

  const KEY = 'signal:colors', DEF = { scheme: 'sunset', mode: 'light', stripes: true, look: 'glass', text: 1, fill: true }, root = document.documentElement
  let S; try { const saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; S = { ...DEF, ...(LOCAL?.older?.(saved) ?? saved) } } catch { S = { ...DEF } }
  if (!SCHEMES[S.scheme]) S.scheme = SCHEMES[DEF.scheme] ? DEF.scheme : Object.keys(SCHEMES)[0]
  document.getElementById('sig-colors')?.remove(); const style = document.createElement('style'); style.id = 'sig-colors'
  const now = () => build(S.scheme, S.mode, S.fill)
  function apply() {
    const { tokens, light, lights } = now()
    style.textContent = `html:root{${Object.entries(tokens).map(([k, v]) => `--spice-${k}:${v};--spice-rgb-${k}:${rgb(v).join(',')}`).join(';')};--sig-text:${S.text};--sig-a:${lights[0]};--sig-b:${lights[1]};--sig-fill-a:${lights[0]};--sig-fill-b:${lights[1]};--sig-fill-c:${lights[2]};--sig-through:${THROUGH[S.mode] * 100}%}`
    if (!style.isConnected) document.head.append(style)
    root.classList.toggle('sig-light', light); root.classList.toggle('sig-black', S.mode === 'black'); root.classList.toggle('sig-plain', S.look === 'solid'); root.classList.toggle('sig-fill', !!S.fill); window.dispatchEvent(new Event('signal:colors'))
  }
  /**
   * Some of Spotify's boxes can only be told apart by the colors written on them. Style rules that look for those make the browser recheck
   * the whole window after every small change anywhere, so the boxes are marked here instead, when a page or panel has changed.
   */
  const put = (e, v) => { if (e && e.dataset.sig !== v) e.dataset.sig = v }, all = (s, f) => document.querySelectorAll(s).forEach(f)
  function mark() {
    all('.Root__main-view .main-entityHeader-container', e => { const l = e.querySelectorAll('[style*="--background-base"]'); l.length ? put(e, 'wash') : delete e.dataset.sig; l.forEach(x => put(x, 'wash')) })
    all('.Root__main-view section [style*="--background-base"]:empty', e => put(e, 'wash'))
    all('[style*="--lyrics-color-background"], .main-nowPlayingView-container [style*="background-image: linear-gradient(rgba(0, 0, 0"], .Root__main-view a > [style*="background-color: rgb"]', e => put(e, 'dark'))
    if (document.querySelector('.Root__main-view main [data-testid="home-page"]')) put(document.querySelector('.Root__main-view main > div > div[style*="background-color"]:first-child'), 'home')
  }
  const api = window.__colors = {
    mark,
    list: Object.entries(SCHEMES).map(([id, p]) => ({ id, name: p.name, group: p.group ?? 'More colors' })), state: () => ({ ...S }), repaint: () => window.dispatchEvent(new Event('signal:colors')), light: () => S.mode === 'light', textSize: () => S.text,
    swatch: id => { const b = build(id, S.mode, S.fill); return { bg: b.tokens.main, line: b.tokens.misc, stripes: b.raw } },
    /** Picking a scheme also switches off "accent from album art", which would paint over it. */
    set(p) { S = { ...S, ...p }; try { localStorage.setItem(KEY, JSON.stringify(S)) } catch {} if (p.scheme && window.__lab?.store?.get('tint', false)) window.__lab.tint(false); apply() },
    /** Any color, adjusted until it is readable as text on the current background. */
    readable: h => reach(h, [now().tokens.main, now().tokens.card], 4.5, S.mode === 'light' ? '#000000' : '#ffffff'),
    /** The played part of the waveform: the scheme's stripes from left to right. Null means use the plain accent. */
    wave(g, w) { const m = S.stripes && !root.style.getPropertyValue('--spice-button') && now().stripes; if (!m) return null; const f = g.createLinearGradient(0, 0, w, 0), n = m.length; m.forEach((c, i) => { f.addColorStop(i / n + .12 / n, c); f.addColorStop((i + 1) / n - .12 / n, c) }); return f },
  }
  apply()
})()
