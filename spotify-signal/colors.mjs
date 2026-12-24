// node colors.mjs : prints the weakest contrast in every scheme and writes Signal/color.ini (used for the moment before signal-colors.js starts, and by `spicetify config color_scheme`).
import fs from 'fs'; import vm from 'vm'
const here = new URL('.', import.meta.url), box = {}; vm.runInNewContext(fs.readFileSync(new URL('signal-colors.js', here), 'utf8').replaceAll('globalThis', 'box'), { box })
const { SCHEMES, build, contrast, rgb } = box.__signalColors, sections = []; let bad = 0
const hue = h => { const [r, g, b] = rgb(h).map(v => v / 255), M = Math.max(r, g, b), d = M - Math.min(r, g, b) || 1; return Math.round(((M === r ? (g - b) / d : M === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360) }
for (const id of Object.keys(SCHEMES)) for (const mode of ['light', 'dark', 'black']) {
  const { tokens: t, stripes } = build(id, mode), c = (a, b) => contrast(t[a], t[b]), gap = Math.abs(hue(t.button) - hue(t.warn)), apart = Math.min(gap, 360 - gap)
  const v = { text: Math.min(c('text', 'main'), c('text', 'highlight-elevated')), sub: Math.min(c('subtext', 'main'), c('subtext', 'highlight-elevated')), accent: Math.min(c('button', 'main'), c('button', 'highlight')), warn: c('warn', 'main'), 'on accent': Math.min(c('main', 'button'), c('main', 'button-active')), rest: c('misc', 'main'), stripes: stripes ? Math.min(...stripes.map(m => contrast(m, t.main))) : 9 }
  const fail = v.text < 7 || v.sub < 4.49 || v.accent < 4.49 || v.warn < 4.49 || v['on accent'] < 4.49 || v.rest < 1.7 || v.stripes < 2.99 || apart < 14; bad += fail
  console.log((fail ? 'LOW ' : 'ok  ') + `${id} ${mode}`.padEnd(18), Object.entries(v).map(([k, x]) => `${k} ${x.toFixed(1)}`).join('  '), ` accent/warn ${apart}°`)
  const title = id === 'signal' ? 'Signal' : id[0].toUpperCase() + id.slice(1)
  if (mode !== 'black') sections.push(`[${title}${mode === 'light' ? 'Light' : ''}]\n` + Object.entries(t).map(([k, x]) => `${k.padEnd(18)} = ${x.slice(1).toUpperCase()}`).join('\n'))
}
fs.writeFileSync(new URL('Signal/color.ini', here), sections.join('\n\n') + '\n'); console.log(bad ? `${bad} need work` : 'all readable'); process.exitCode = bad ? 1 : 0
