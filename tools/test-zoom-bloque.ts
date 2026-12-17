/* Zoom du navigateur bloqué sur l'interface (règle de toute la suite, 13/12) : balise viewport d'index.html, gestes iPhone,
   double appui (src/index.css) ; sur ordinateur le zoom reste libre (13/12). npx jiti tools/test-zoom-bloque.ts */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const lire = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
const html = lire('index.html')
const metas = [...html.matchAll(/<meta\s+name="viewport"\s+content="([^"]+)"/g)].map((m) => m[1])
assert.equal(metas.length, 1, 'une seule balise viewport')
const parts = Object.fromEntries(metas[0].split(',').map((x) => x.trim().split('=').map((y) => y.trim())))
assert.equal(parts['width'], 'device-width')
assert.equal(Number(parts['initial-scale']), 1)
assert.equal(Number(parts['maximum-scale']), 1)
assert.equal(parts['user-scalable'], 'no')
assert.equal(parts['viewport-fit'], 'cover')

const main = lire('src/main.tsx')
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) assert.ok(main.includes(`'${ev}'`), ev)
assert.match(main, /if \(navigator\.maxTouchPoints > 0\)\s+for \(const ev of \['gesturestart'/, 'gestes iPhone bloqués seulement sur appareil tactile (le Mac garde son pavé)')
// Ordinateur : zoom laissé libre (correction du 13/12) : ni ctrl + molette ni ctrl + / - / 0 bloqués.
assert.doesNotMatch(main, /addEventListener\('wheel'/)
assert.doesNotMatch(main, /ctrlKey/)
assert.match(lire('src/index.css'), /html \{ touch-action: pan-x pan-y; \}/)
console.log('✓ zoom bloqué sur téléphone et tablette (viewport, iPhone, double appui), libre sur ordinateur')
