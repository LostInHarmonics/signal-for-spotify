import { h } from './ui.mjs'

/**
 * Lets one element fill Spotify's window, above everything else. This uses the page's top layer and not the browser's full screen, because that depends on
 * Spotify letting you out again. There is always a visible way back: the Close button, Escape, or the same command once more.
 */
let now = null
export const filled = () => now?.el ?? null
export function unfill() { now?.end() }
export function fillWindow(el, { title = '', onchange } = {}) {
  if (now) { const same = now.el === el; unfill(); if (same) return }
  const doc = el.ownerDocument, win = doc.defaultView, back = doc.activeElement, close = h('button.dna-btn.dna-unfill', { type: 'button', title: 'Back to the page (Esc)', onclick: () => unfill() }, 'Close')
  const key = e => { if (e.key !== 'Escape' || doc.querySelector('dialog[open],.dna-menu:popover-open')) return; e.preventDefault(); e.stopImmediatePropagation(); unfill() }
  // If the page goes away underneath, nothing may be left behind
  const gone = new MutationObserver(() => { if (!el.isConnected) unfill() })
  const end = () => { if (now?.el !== el) return; now = null; win.removeEventListener('keydown', key, true); gone.disconnect(); close.remove(); el.classList.remove('is-filled'); try { el.hidePopover() } catch {} el.removeAttribute('popover'); onchange?.(false); if (back?.isConnected) back.focus({ preventScroll: true }) }
  now = { el, end }; el.classList.add('is-filled'); el.setAttribute('popover', 'manual'); el.prepend(close); win.addEventListener('keydown', key, true); gone.observe(doc.body, { childList: true, subtree: true })
  try { el.showPopover() } catch (e) { end(); throw e } if (title) el.setAttribute('aria-label', title); onchange?.(true); close.focus({ preventScroll: true })
}
/** Shows a small box above everything, next to the button it belongs to, and always inside the window. */
export function beside(box, anchor) {
  const { innerWidth, innerHeight } = anchor.ownerDocument.defaultView
  box.style.left = box.style.top = '0px'; box.showPopover(); const a = anchor.getBoundingClientRect(), b = box.getBoundingClientRect(), z = b.width / box.offsetWidth || 1
  const x = Math.min(innerWidth - b.width - 6, Math.max(6, a.right - b.width)), below = a.bottom + 4, y = below + b.height <= innerHeight - 6 ? below : Math.max(6, a.top - 4 - b.height); box.style.left = x / z + 'px'; box.style.top = y / z + 'px'
}
