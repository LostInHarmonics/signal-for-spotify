import test from 'node:test'
import assert from 'node:assert/strict'
import zlib from 'node:zlib'
import { NEEDS, examine, unzip } from '../tools/compat.mjs'
const words = Object.values(NEEDS).flatMap(n => (n.text ?? []).map(w => w.split('|')[0])), css = Object.values(NEEDS).flatMap(n => n.css ?? []), map = new Map(css.map((c, i) => [c, ['old' + i + 'x', 'h' + i + 'x']])), all = [...words, ...css.map((_, i) => 'h' + i + 'x')].join(' ')
test('nothing is missing when everything is there, by readable or by built name', () => { for (const t of [all, [...words, ...css].join(' ')]) assert.ok(examine(t, map).every(r => !r.missing.length && !r.later.length)) })
test('names a missing part and the feature it belongs to', () => { const r = examine(all.replace('searchModalResults', ''), map).filter(x => x.missing.length); assert.deepEqual(r.map(x => [x.feature, x.missing]), [['Finding songs and artists', ['searchModalResults']]]) })
test('in a plain copy a page part that Spicetify adds is “later”, but missing code is still missing', () => { const r = examine(words.slice(1).join(' '), new Map(), true); assert.equal(r.reduce((n, x) => n + x.later.length, 0), css.length); assert.ok(r[0].missing.length); assert.ok(examine('', new Map()).every(x => x.missing.length === x.needs)) })
test('reads stored and compressed files from an archive, and refuses something else', () => {
  const files = [['a.js', 'plain', 0], ['b.js', 'packed '.repeat(50), 8], ['c.png', 'no', 0]], parts = [], dir = []; let at = 0
  for (const [n, t, how] of files) { const d = how ? zlib.deflateRawSync(t) : Buffer.from(t), h = Buffer.alloc(30), c = Buffer.alloc(46); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(n.length, 26); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(how, 10); c.writeUInt32LE(d.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42); parts.push(h, Buffer.from(n), d); dir.push(c, Buffer.from(n)); at += 30 + n.length + d.length }
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(3, 10); e.writeUInt32LE(at, 16); assert.deepEqual(unzip(Buffer.concat([...parts, ...dir, e])), [['a.js', 'plain'], ['b.js', 'packed '.repeat(50)]]); assert.throws(() => unzip(Buffer.from('nope')), /not a zip/)
})
