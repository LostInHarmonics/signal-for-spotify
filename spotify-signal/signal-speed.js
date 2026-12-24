// SIGNAL speed: a button beside the play controls that slows songs down. The work is done by Signal Audio (audio-helper/slow.swift) and signal-lab.js.
(async function signalSpeed() {
  const until = async f => { for (let i = 0; i < 480; i++) { try { const v = f(); if (v) return v } catch {} await new Promise(r => setTimeout(r, 250)) } }
  const P = await until(() => Spicetify.Platform?.PlayerAPI?._state && window.__lab?.setSlow && window.__signal && Spicetify.Platform); if (!P) return console.warn('[speed] needs Lab')
  window.__speed?.stop()
  const lab = window.__lab, h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : e.setAttribute(k, v); e.append(...kids.filter(x => x != null)); return e }
  const item = () => P.PlayerAPI._state?.item, song = () => /^spotify:(track|local)/.test(item()?.uri ?? 'spotify:track'), rate = () => song() ? lab.slow.rate : +P.PlayerAPI._state?.speed || 1
  const say = v => `${v.toFixed(2).replace(/0$/, '')}×`, clock = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
  let box = null, tick = 0, wait = 0, told = ''

  const button = h('button', { id: 'sig-speed-btn', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => box ? close() : openBox(), ondblclick: () => { set(1); close() } })
  async function set(v) {
    v = Math.round(v * 100) / 100
    if (song()) lab.setSlow(v); else try { await P.PlayerAPI.setSpeed(v) } catch { told = 'Spotify refused that speed.' }
    draw()
  }
  const range = h('input', { type: 'range', step: '0.01', 'aria-label': 'Playback speed', oninput: e => { shown.textContent = say(+e.target.value) }, onchange: e => set(+e.target.value) }), shown = h('b'), note = h('p'), keep = h('input', { type: 'checkbox', onchange: e => { lab.setSlowKeep(e.target.checked); draw() } }), quick = h('div', { class: 'sp-quick' })
  function openBox() {
    box = h('div', { id: 'sig-speed', role: 'dialog', 'aria-label': 'Playback speed' }, h('header', {}, 'Speed', shown), range, quick, h('label', {}, keep, 'Keep the pitch'), note); document.body.append(box); button.setAttribute('aria-expanded', 'true'); told = ''; draw(); place(); range.focus()
  }
  function place() { if (!box) return; const b = button.getBoundingClientRect(), w = box.getBoundingClientRect().width, z = box.currentCSSZoom || 1; box.style.left = Math.max(8, Math.min(innerWidth - w - 8, b.left + b.width / 2 - w / 2)) / z + 'px'; box.style.bottom = (innerHeight - b.top + 10) / z + 'px' }
  function close() { box?.remove(); box = null; button.setAttribute('aria-expanded', 'false') }
  const problem = () => lab.slow.failed ? `macOS’s speed unit isn’t available (${lab.slow.failed}).` : lab.link === 'off' && lab.slow.rate < 1 ? 'Signal Audio isn’t running. Open it from your Applications folder.' : lab.helper && lab.helper < 5 ? 'Needs a newer Signal Audio.' : ''
  function draw() {
    const v = rate(), slow = song() && lab.slow.rate < 1, text = say(v); if (button.textContent !== text) { button.textContent = text; button.title = 'Playback speed (double-click for normal)'; button.setAttribute('aria-label', `Playback speed ${text}`) }
    button.classList.toggle('on', v !== 1); document.body.classList.toggle('sig-slowed', slow)
    if (box) {
      const s = song(), top = s ? 1 : 2; range.min = '0.5'; range.max = String(top); if (document.activeElement !== range || !range.matches(':active')) { range.value = String(v); shown.textContent = text } keep.checked = s ? lab.slow.keep : lab.keepPitch; keep.disabled = !s
      const list = s ? [.5, .6, .7, .8, .9, 1] : [.75, 1, 1.25, 1.5, 2]; if (quick.dataset.kind !== String(s)) { quick.dataset.kind = String(s); quick.replaceChildren(...list.map(x => h('button', { type: 'button', 'data-v': x, onclick: () => set(x) }, say(x)))) } for (const b of quick.children) b.setAttribute('aria-pressed', String(+b.dataset.v === v))
      note.textContent = told || (s && problem()) || (!s ? 'Podcasts and audiobooks use Spotify’s own speed control.' : slow ? lab.slow.on ? 'The next song’s title appears a little early, because Spotify runs a few seconds ahead of what you hear.' : 'Starts when music plays.' : 'Songs can be slowed down, not sped up.')
    }
    run()
  }
  /** Spotify's own clock runs ahead while slowed, so the time that is really heard is shown over it. */
  function run() { clearTimeout(tick); if (!document.body.classList.contains('sig-slowed') || document.hidden) return; const t = window.__signal.position(); document.body.style.setProperty('--sig-heard', `"${clock(t)}"`); if (!P.PlayerAPI._state?.isPaused) tick = setTimeout(run, 400) }
  function mount() { const to = document.querySelector('.player-controls__right') ?? document.querySelector('.main-nowPlayingBar-extraControls'); if (to && button.parentNode !== to) to.append(button) }

  const style = h('style', { id: 'sig-speed-style' }); style.textContent = `
  #sig-speed-btn{flex:none;min-width:46px;min-height:26px;padding:0 6px;background:none;border:1px solid transparent;border-radius:var(--sig-r-s,8px);color:var(--spice-subtext);font:500 12px ui-monospace,"SF Mono",Menlo,monospace;font-variant-numeric:tabular-nums;cursor:pointer} #sig-speed-btn:hover{color:var(--spice-text)} #sig-speed-btn.on{color:var(--spice-button);border-color:var(--spice-button)}
  #sig-speed{position:fixed;z-index:9050;width:272px;padding:12px 14px;background:var(--spice-main-elevated,#10141a);border:1px solid rgba(var(--spice-rgb-text),.2);border-radius:var(--sig-r-s,8px);color:var(--spice-text);font-size:14px} #sig-speed header{display:flex;justify-content:space-between;margin-bottom:8px} #sig-speed header b{font-family:ui-monospace,"SF Mono",Menlo,monospace;color:var(--spice-button)}
  #sig-speed input[type=range]{width:100%;margin:0;accent-color:var(--spice-button)} .sp-quick{display:flex;gap:4px;margin:8px 0 10px} .sp-quick button{flex:1;height:26px;padding:0;background:none;border:1px solid rgba(var(--spice-rgb-text),.2);border-radius:var(--sig-r-s,8px);color:var(--spice-text);font:500 12px ui-monospace,"SF Mono",Menlo,monospace;cursor:pointer} .sp-quick button[aria-pressed=true]{border-color:var(--spice-button);color:var(--spice-button)}
  #sig-speed label{display:flex;align-items:center;gap:8px} #sig-speed label input{accent-color:var(--spice-button)} #sig-speed p{margin:8px 0 0;color:var(--spice-subtext);font-size:13px;line-height:1.35} #sig-speed-btn:focus-visible,#sig-speed :focus-visible{outline:2px solid var(--spice-button);outline-offset:2px}
  body.sig-slowed [data-testid="playback-position"]{font-size:0!important} body.sig-slowed [data-testid="playback-position"]::after{content:var(--sig-heard,"");font-size:13px}`
  document.head.append(style); mount()
  const outside = e => { if (box && !box.contains(e.target) && e.target !== button) close() }, onKey = e => { if (e.key === 'Escape' && box) { e.stopPropagation(); e.preventDefault(); close(); button.focus() } }
  document.addEventListener('pointerdown', outside, true); window.addEventListener('keydown', onKey, true); window.addEventListener('resize', place); document.addEventListener('visibilitychange', draw)
  const bar = document.querySelector('.Root__now-playing-bar'), watch = new MutationObserver(() => { if (!button.isConnected) wait ||= setTimeout(() => { wait = 0; mount() }, 200) }); if (bar) watch.observe(bar, { childList: true, subtree: true })
  const events = P.PlayerAPI._events ?? P.PlayerAPI.getEvents?.(); events?.addListener('update', draw); let last = ''; const off = lab.on(() => { const k = JSON.stringify([lab.slow, lab.link]); if (k !== last) { last = k; draw() } })
  window.__speed = { set, draw, button, stop() { clearTimeout(tick); clearTimeout(wait); off(); events?.removeListener('update', draw); watch.disconnect(); close(); button.remove(); style.remove(); document.body.classList.remove('sig-slowed'); document.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', place); document.removeEventListener('visibilitychange', draw) } }
  draw()
})()
