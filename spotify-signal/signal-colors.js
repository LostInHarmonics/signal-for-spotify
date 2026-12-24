// SIGNAL colors: color schemes, each in a light and a dark version, switched while Spotify runs.
// Every scheme is a few seed colors; the rest is mixed from them and pushed until it is readable. colors.mjs prints the contrast of each one and writes color.ini.
;(function colors() {
  const SCHEMES = {
    sunset: { name: 'Sunset', stripes: ['#ea3f43', '#f47a2c', '#f9cf45'], light: { bg: '#fff5e6', text: '#3a1a14', accent: '#bd420e', warn: '#a8124a' }, dark: { bg: '#0e0809', text: '#f6ebe2', accent: '#ffb24a', warn: '#ff5a47', keep: { subtext: '#a99488', 'main-elevated': '#181011', card: '#181011', highlight: '#1f1516', 'highlight-elevated': '#2a1c1c', 'tab-active': '#2a1c1c', notification: '#2a1c1c', 'selected-row': '#cdbaae', 'button-active': '#ffd07a', 'button-disabled': '#4b3a36', misc: '#4b3a36' } } },
    violet: { name: 'Violet', stripes: ['#2b3b7e', '#6a2f8e', '#ec4590'], light: { bg: '#f6f0fc', text: '#231a45', accent: '#6f2c9c', warn: '#b03a00' }, dark: { bg: '#0c0917', text: '#efe9fa', accent: '#c79bea', warn: '#ff7a5c' } },
    sky: { name: 'Sky', stripes: ['#ec4141', '#ef7135', '#f5d73f', '#5fbb4e', '#1b98d1', '#7a3ba0'], light: { bg: '#ebf7fe', text: '#0f2a44', accent: '#0a67a3', warn: '#b8321a' }, dark: { bg: '#070d14', text: '#e6f3fb', accent: '#6ccbf7', warn: '#ff6a4d' } },
    pink: { name: 'Pink', stripes: ['#eb458b', '#f57fb4', '#53b3e6'], light: { bg: '#fff0f6', text: '#44122b', accent: '#c41d66', warn: '#94480a' }, dark: { bg: '#140910', text: '#fbe8f1', accent: '#ff7db5', warn: '#ffb24a' } },
    meadow: { name: 'Meadow', stripes: ['#f3a8c8', '#ea7fae', '#4fb8ae'], light: { bg: '#fffbe0', text: '#3d3122', accent: '#b0386f', warn: '#9a4a00' }, dark: { bg: '#11100a', text: '#f8f4dc', accent: '#f7a9cb', warn: '#ffa23d' } },
    indigo: { name: 'Indigo', stripes: ['#4a2a78', '#5e50a2', '#5ac0da'], light: { bg: '#f6f7fb', text: '#221c3a', accent: '#5341a3', warn: '#b03a1a' }, dark: { bg: '#0c0c14', text: '#eeeef6', accent: '#a99bf0', warn: '#ff7a5c' } },
    orchard: { name: 'Orchard', stripes: ['#d0402f', '#f0a13c', '#62a53a'], light: { bg: '#fbf5dc', text: '#3b2414', accent: '#3c7219', warn: '#b52c1c' }, dark: { bg: '#110d07', text: '#f6eddb', accent: '#a8d05a', warn: '#ff6a4d' } },
    dawn: { name: 'Dawn', stripes: ['#4fc3b0', '#5aa9e6', '#a98be0', '#ee8fc8'], light: { bg: '#fffdf8', text: '#33283f', accent: '#856000', warn: '#b0263c' }, dark: { bg: '#0f0d12', text: '#f7f3ea', accent: '#f2cf6b', warn: '#ff7a5c' } },
    midnight: { name: 'Midnight', stripes: ['#2c3a86', '#4f6fcb', '#8fb4f2'], light: { bg: '#ecf0fb', text: '#161e42', accent: '#2f45a6', warn: '#b0321c' }, dark: { bg: '#060914', text: '#e6ebfa', accent: '#8fb0f5', warn: '#ff7a5c' } },
    burgundy: { name: 'Burgundy and gold', stripes: ['#7d1f3f', '#b5523b', '#e8b04a'], light: { bg: '#fbf1ee', text: '#3b101f', accent: '#8c1d40', warn: '#8a5200' }, dark: { bg: '#1c0a14', text: '#f7e9e2', accent: '#f0b44c', warn: '#ff7a66' } },
    signal: { name: 'Signal', stripes: null, light: { bg: '#f3f6f7', text: '#10191e', accent: '#0b6f69', warn: '#a84a00' }, dark: { bg: '#080a0d', text: '#e6edf0', accent: '#3dd6cb', warn: '#ffb24a', keep: { subtext: '#8c9ba3', 'main-elevated': '#10141a', card: '#10141a', highlight: '#141a21', 'highlight-elevated': '#1b232c', 'tab-active': '#1b232c', notification: '#1b232c', 'selected-row': '#b4c2c9', 'button-active': '#6bede3', 'button-disabled': '#39444c', misc: '#39444c', 'notification-error': '#ff6a4d' } } },
  }
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
  const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => v + (q[i] - v) * t)) }
  const lum = h => { const f = rgb(h).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2] }
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) }
  /** Moves a color toward `to` in small steps until it reads against every background given. */
  const reach = (c, backs, ratio, to) => { for (let i = 0; i < 60 && backs.some(b => contrast(c, b) < ratio); i++) c = mix(c, to, .04); return c }
  const cache = {}
  function build(id, mode) {
    const k = id + mode; if (cache[k]) return cache[k]
    const black = mode === 'black', { bg: own, text, accent, warn, keep: kept } = SCHEMES[id][black ? 'dark' : mode], bg = black ? '#000000' : own, keep = black ? null : kept, light = mode === 'light', tone = mix(bg, accent, .5)
    const card = light ? mix(bg, '#ffffff', .6) : mix(bg, text, .045), hi = light ? mix(bg, tone, .11) : mix(bg, text, .08), hiUp = light ? mix(bg, tone, .24) : mix(bg, text, .125), misc = light ? mix(bg, text, .32) : mix(bg, text, .26)
    const backs = [bg, card, hi, hiUp], end = light ? '#000000' : '#ffffff', hot = reach(accent, [bg, card, hi], 4.5, end)
    const t = { text, subtext: reach(mix(text, bg, .34), backs, 4.5, text), main: bg, 'main-elevated': card, highlight: hi, 'highlight-elevated': hiUp, sidebar: bg, player: bg, card, shadow: light ? mix(text, '#000000', .3) : '#000000', 'selected-row': mix(text, bg, .16), button: hot, 'button-active': mix(hot, light ? text : '#ffffff', .22), 'button-disabled': misc, 'tab-active': hiUp, notification: hiUp, 'notification-error': reach(warn, [bg, card, hi], 4.5, end), misc, warn: reach(warn, [bg, card, hi], 4.5, end), ...keep }
    return cache[k] = { tokens: t, light, stripes: SCHEMES[id].stripes?.map(c => reach(c, [bg], 3, end)) ?? null, raw: SCHEMES[id].stripes ?? [accent, mix(accent, bg, .5)] }
  }
  if (typeof document === 'undefined') { globalThis.__signalColors = { SCHEMES, build, contrast, mix, rgb }; return }   // for colors.mjs

  const KEY = 'signal:colors', DEF = { scheme: 'sunset', mode: 'light', stripes: true, look: 'glass', text: 1 }, root = document.documentElement
  let S; try { S = { ...DEF, ...JSON.parse(localStorage.getItem(KEY)) } } catch { S = { ...DEF } }
  if (!SCHEMES[S.scheme]) S.scheme = DEF.scheme
  document.getElementById('sig-colors')?.remove(); const style = document.createElement('style'); style.id = 'sig-colors'
  const now = () => build(S.scheme, S.mode)
  function apply() {
    const { tokens, light, raw } = now()
    style.textContent = `html:root{${Object.entries(tokens).map(([k, v]) => `--spice-${k}:${v};--spice-rgb-${k}:${rgb(v).join(',')}`).join(';')};--sig-text:${S.text};--sig-a:${raw[0]};--sig-b:${raw[raw.length > 2 ? 2 : 1]}}`
    if (!style.isConnected) document.head.append(style)
    root.classList.toggle('sig-light', light); root.classList.toggle('sig-black', S.mode === 'black'); root.classList.toggle('sig-plain', S.look === 'solid'); window.dispatchEvent(new Event('signal:colors'))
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
    list: Object.entries(SCHEMES).map(([id, p]) => ({ id, name: p.name })), state: () => ({ ...S }), repaint: () => window.dispatchEvent(new Event('signal:colors')), light: () => S.mode === 'light', textSize: () => S.text,
    swatch: id => { const b = build(id, S.mode); return { bg: b.tokens.main, line: b.tokens.misc, stripes: b.raw } },
    /** Picking a scheme also switches off "accent from album art", which would paint over it. */
    set(p) { S = { ...S, ...p }; try { localStorage.setItem(KEY, JSON.stringify(S)) } catch {} if (p.scheme && window.__lab?.store?.get('tint', false)) window.__lab.tint(false); apply() },
    /** Any color, adjusted until it is readable as text on the current background. */
    readable: h => reach(h, [now().tokens.main, now().tokens.card], 4.5, S.mode === 'light' ? '#000000' : '#ffffff'),
    /** The played part of the waveform: the scheme's stripes from left to right. Null means use the plain accent. */
    wave(g, w) { const m = S.stripes && !root.style.getPropertyValue('--spice-button') && now().stripes; if (!m) return null; const f = g.createLinearGradient(0, 0, w, 0), n = m.length; m.forEach((c, i) => { f.addColorStop(i / n + .12 / n, c); f.addColorStop((i + 1) / n - .12 / n, c) }); return f },
  }
  apply()
})()
