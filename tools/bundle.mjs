import fs from 'node:fs'
import path from 'node:path'

/**
 * Joins ES modules into one plain script, without dependencies. Understands exactly the forms used in src/:
 * import { a, b as c } from './x.mjs' · import * as X from './x.mjs' · export const/let/function/async function/class
 * Each module keeps its own scope. Anything else is an error rather than a silent mistake.
 */
export function bundle(entry, { replace = {} } = {}) {
  const done = new Map(), order = [], open = []
  const visit = file => {
    if (done.has(file)) return
    if (open.includes(file)) throw Error('Circular import: ' + [...open, file].map(f => path.basename(f)).join(' -> '))
    open.push(file)
    let code = fs.readFileSync(file, 'utf8')
    const names = [], id = f => 'm' + order.indexOf(f)
    code = code.replace(/^import\s+(?:\{([^}]*)\}|\*\s+as\s+(\w+))\s+from\s+'(\.[^']+)'\s*;?[ \t]*$/gm, (_, list, star, from) => {
      const dep = path.resolve(path.dirname(file), from)
      visit(dep)
      return star ? `const ${star} = ${id(dep)}` : `const {${list.replace(/(\w+)\s+as\s+(\w+)/g, '$1: $2')}} = ${id(dep)}`
    })
    code = code.replace(/^export\s+(?=(?:async\s+)?(const|let|class|function\*?)\s+(.*))/gm, (_, kind, rest) => { if (kind === 'const' || kind === 'let') { const lead = rest.match(/^\w+/); if (!lead) throw Error(`${file}: unsupported export`); names.push(lead[0]); for (const m of topLevelNames(rest)) names.push(m) } else names.push(rest.match(/^\w+/)[0]); return '' })
    if (/^\s*(import|export)\s/m.test(code)) throw Error(`${file}: unsupported import or export: ${code.match(/^\s*(import|export)\s.*/m)[0]}`)
    for (const [k, v] of Object.entries(replace)) code = code.replaceAll(k, () => v)
    open.pop(); order.push(file); done.set(file, `const ${id(file)} = (() => { // ${path.relative(process.cwd(), file)}\n${code}\nreturn { ${[...new Set(names)].join(', ')} }\n})()`)
  }
  visit(path.resolve(entry))
  return { code: order.map(f => done.get(f)).join('\n'), files: order, last: 'm' + (order.length - 1) }
}
/** Names after the first in `const a = 1, b = 2` on one line, ignoring commas inside brackets and strings. */
function topLevelNames(s) {
  const out = []
  let depth = 0, quote = null
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue }
    if ('\'"`'.includes(c)) quote = c
    else if ('([{'.includes(c)) depth++
    else if (')]}'.includes(c)) depth--
    else if (c === '/' && s[i + 1] === '/') break
    else if (c === ',' && !depth) { const m = s.slice(i + 1).match(/^\s*(\w+)\s*=(?!=)/); if (m) out.push(m[1]) }
  }
  return out
}
