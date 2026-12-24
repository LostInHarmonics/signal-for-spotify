import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
test('every color scheme is readable, light, dark and black, calm and filled', () => { const t = execFileSync('node', ['spotify-signal/colors.mjs', '--check'], { encoding: 'utf8' }); assert.match(t, /All readable/) })
