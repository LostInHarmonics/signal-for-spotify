import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { bundle } from '../tools/bundle.mjs'
test('bundler: same names in different files stay apart; renamed, star and multi-name exports work; anything odd is refused', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'b-')), w = (f, s) => fs.writeFileSync(path.join(d, f), s)
  w('a.mjs', "const hidden = 1\nexport const x = [1, 2], y = 'a, z = 3'\nexport function f() { return hidden }\nexport class K {}"); w('b.mjs', "import { x as one, f } from './a.mjs'\nimport * as A from './a.mjs'\nconst hidden = 5\nexport async function g() {}\nexport const sum = one[1] + f() + hidden + A.y.length")
  const b = bundle(path.join(d, 'b.mjs')); assert.equal(vm.runInNewContext(`${b.code}\n${b.last}.sum`), 2 + 1 + 5 + 8)
  w('c.mjs', 'export default 3'); assert.throws(() => bundle(path.join(d, 'c.mjs')), /unsupported/)
})
