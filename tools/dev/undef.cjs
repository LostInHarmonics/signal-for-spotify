// node --expose-internals tools/dev/undef.cjs <files> : names that are used but never declared or known. Syntax checks don't catch those.
const fs = require('fs'), { Parser } = require('internal/deps/acorn/acorn/dist/acorn'), walk = require('internal/deps/acorn/acorn-walk/dist/walk')
const known = new Set([...Object.getOwnPropertyNames(globalThis), ...'window document location navigator localStorage sessionStorage indexedDB IDBKeyRange requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback MutationObserver ResizeObserver IntersectionObserver getComputedStyle addEventListener removeEventListener dispatchEvent matchMedia innerWidth innerHeight devicePixelRatio Spicetify React Image Path2D OffscreenCanvas Worker self postMessage importScripts FileReader DOMParser HTMLElement Element Node Event KeyboardEvent MouseEvent CSS alert confirm open close XMLHttpRequest history screen WebGL2RenderingContext createImageBitmap arguments undefined onmessage DOMMatrix SVGElement documentPictureInPicture EN_DATA'.split(' ')])
let bad = 0
for (const f of process.argv.slice(2)) {
  const ast = Parser.parse(fs.readFileSync(f, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true, allowHashBang: true }), made = new Set(), used = new Map()
  const pat = p => { if (!p) return; if (p.type === 'Identifier') made.add(p.name); else if (p.type === 'ObjectPattern') p.properties.forEach(q => pat(q.value ?? q.argument)); else if (p.type === 'ArrayPattern') p.elements.forEach(pat); else if (p.type === 'AssignmentPattern') pat(p.left); else if (p.type === 'RestElement') pat(p.argument) }
  const fn = n => { if (n.id) made.add(n.id.name); n.params.forEach(pat) }
  walk.full(ast, n => { if (n.type === 'VariableDeclarator') pat(n.id); else if (/Function/.test(n.type)) fn(n); else if (/^Class/.test(n.type) && n.id) made.add(n.id.name); else if (n.type === 'CatchClause') pat(n.param); else if (n.type === 'ImportDeclaration') n.specifiers.forEach(s => made.add(s.local.name)); else if (n.type === 'Identifier' && !used.has(n.name)) used.set(n.name, n.loc.start.line) })
  for (const [name, line] of used) if (!made.has(name) && !known.has(name)) { bad++; console.log(`${f}:${line} ${name}`) }
}
console.log(bad ? `${bad} unknown names` : 'every name is declared'); process.exit(bad ? 1 : 0)
