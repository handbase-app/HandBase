// Jauges du matin en dégradé (maquette 02 du 08/12, variante A) : 10 couleurs de case et 10 couleurs de note, en sombre
// (:root) et en clair (:root[data-light]) ; la jauge du matin les utilise case par case.
//
//   npx jiti tools/test-jauge-couleurs.ts
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
const bloc = (sel: string) => {
  const i = css.indexOf(`${sel} {`)
  assert.ok(i >= 0, sel)
  return css.slice(i, css.indexOf('\n}', i))
}
for (const sel of [':root', ':root[data-light]']) {
  const b = bloc(sel)
  for (let v = 1; v <= 10; v++) {
    assert.match(b, new RegExp(`--jauge-${v}: #[0-9a-f]{6};`), `${sel} --jauge-${v}`)
    assert.match(b, new RegExp(`--jauge-texte-${v}: #[0-9a-f]{6};`), `${sel} --jauge-texte-${v}`)
  }
}
// Du rouge au vert : la case 1 tire sur le rouge, la case 10 sur le vert.
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
for (const sel of [':root', ':root[data-light]']) {
  const b = bloc(sel)
  const c = (v: number) => rgb(/#[0-9a-f]{6}/.exec(b.slice(b.indexOf(`--jauge-${v}:`)))![0])
  const [r1, g1] = c(1)
  const [r10, g10] = c(10)
  assert.ok(r1 > g1 * 2, `${sel} : 1 rouge`)
  assert.ok(g10 > r10 * 2, `${sel} : 10 vert`)
}
const tsx = readFileSync(new URL('../src/components/Wellness.tsx', import.meta.url), 'utf8')
assert.ok(tsx.includes('var(--jauge-${v})') && tsx.includes('var(--jauge-texte-${value})'), 'la jauge du matin utilise le dégradé')
console.log('Jauges en dégradé : tout est bon.')
