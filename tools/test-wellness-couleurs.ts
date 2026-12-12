// Test du code couleur des notes du wellness côté staff (src/wellnessTone.ts : noteTone ; écrans : src/pages/GroupWellness.tsx,
// src/components/PlayerWellness.tsx). Remarque de Geoffroy et Steph du 12/12 : vert si c'est bien, orange si c'est moyen,
// rouge si c'est pas bien.
//
//   npx jiti tools/test-wellness-couleurs.ts
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { painTone, WELLNESS_KEYS } from '../src/wellness'
import { noteTone, TONE_BG, TONE_DOT, TONE_NAME, toneLabel, toneStyle } from '../src/wellnessTone'

let n = 0
const ok = (name: string, fn: () => void) => {
  fn()
  n++
  console.log(`✓ ${name}`)
}

ok('notes du matin : rouge 1 à 4, orange 5 et 6, vert 7 à 10 (les quatre notes, aucune inversée)', () => {
  for (const k of WELLNESS_KEYS) {
    for (const v of [1, 2, 3, 4]) assert.equal(noteTone(k, v), 'pasbien', `${k} ${v}`)
    for (const v of [5, 6]) assert.equal(noteTone(k, v), 'moyen', `${k} ${v}`)
    for (const v of [7, 8, 9, 10]) assert.equal(noteTone(k, v), 'bien', `${k} ${v}`)
  }
  // La moyenne des notes suit les mêmes bornes.
  assert.equal(noteTone('moyenne', 4), 'pasbien')
  assert.equal(noteTone('moyenne', 5), 'moyen')
  assert.equal(noteTone('moyenne', 7), 'bien')
})

ok('gêne inversée : vert 0 à 3, orange 4 à 6, rouge 7 à 10 (mêmes bornes que painTone)', () => {
  for (const v of [0, 1, 2, 3]) assert.equal(noteTone('douleur', v), 'bien', `gêne ${v}`)
  for (const v of [4, 5, 6]) assert.equal(noteTone('douleur', v), 'moyen', `gêne ${v}`)
  for (const v of [7, 8, 9, 10]) assert.equal(noteTone('douleur', v), 'pasbien', `gêne ${v}`)
  const same = { light: 'bien', medium: 'moyen', strong: 'pasbien' } as const
  for (let v = 1; v <= 10; v++) assert.equal(noteTone('douleur', v), same[painTone(v)], `gêne ${v} comme painTone`)
  // Une note de 2 est rouge, une gêne de 2 est verte : la couleur suit « bien / pas bien », pas la valeur.
  assert.equal(noteTone('sommeil', 2), 'pasbien')
  assert.equal(noteTone('douleur', 2), 'bien')
})

ok('moyennes : arrondies à l’entier le plus proche avant la couleur', () => {
  assert.equal(noteTone('energie', 6.6), 'bien') // 7
  assert.equal(noteTone('energie', 6.5), 'bien') // Math.round(6,5) = 7
  assert.equal(noteTone('energie', 6.4), 'moyen') // 6
  assert.equal(noteTone('humeur', 4.5), 'moyen') // 5
  assert.equal(noteTone('humeur', 4.49), 'pasbien') // 4
  assert.equal(noteTone('moyenne', 1.2), 'pasbien')
  assert.equal(noteTone('douleur', 3.4), 'bien') // 3
  assert.equal(noteTone('douleur', 3.5), 'moyen') // 4
  assert.equal(noteTone('douleur', 6.5), 'pasbien') // 7
  assert.equal(noteTone('douleur', 0.2), 'bien')
})

ok('valeur absente, pas un nombre ou hors échelle : pas de couleur', () => {
  for (const v of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '7' as unknown as number]) {
    assert.equal(noteTone('energie', v), null, String(v))
    assert.equal(noteTone('douleur', v), null, String(v))
  }
  assert.equal(noteTone('fraicheur', 0), null) // les notes commencent à 1
  assert.equal(noteTone('fraicheur', 0.9), null)
  assert.equal(noteTone('fraicheur', 10.1), null)
  assert.equal(noteTone('fraicheur', 11), null)
  assert.equal(noteTone('fraicheur', -3), null)
  assert.equal(noteTone('douleur', -1), null)
  assert.equal(noteTone('douleur', 10.5), null)
})

ok('couleurs de la charte (variables qui changent en clair / sombre), noms neutres', () => {
  assert.deepEqual(TONE_DOT, { bien: 'var(--note-bien)', moyen: 'var(--note-moyen)', pasbien: 'var(--note-pasbien)' })
  for (const [t, c] of [['bien', 'bien'], ['moyen', 'moyen'], ['pasbien', 'pasbien']] as const)
    assert.equal(TONE_BG[t], `color-mix(in srgb, var(--note-${c}) var(--note-fond), var(--color-panel))`)
  // Couleurs vives (12/12) définies en sombre (:root) et en clair (:root[data-light]).
  const css = readFileSync('src/index.css', 'utf8')
  for (const v of ['--note-bien', '--note-moyen', '--note-pasbien', '--note-fond']) assert.equal(css.split(`  ${v}:`).length - 1, 2, v)
  for (const v of [...Object.values(TONE_DOT), ...Object.values(TONE_BG)]) assert.doesNotMatch(v, /--coeur|--jauge/)
  assert.deepEqual(Object.values(TONE_NAME), ['vert', 'orange', 'rouge'])
  assert.equal(toneLabel('pasbien'), 'repère couleur : rouge')
  assert.equal(toneLabel(null), '')
})

ok('écrans du staff : le code couleur est branché, jamais de mot négatif, pas sur la saisie du jeune ni sur l’intensité des séances', () => {
  const group = readFileSync(new URL('../src/pages/GroupWellness.tsx', import.meta.url), 'utf8')
  const fiche = readFileSync(new URL('../src/components/PlayerWellness.tsx', import.meta.url), 'utf8')
  const shared = readFileSync(new URL('../src/components/Wellness.tsx', import.meta.url), 'utf8')
  const tone = readFileSync(new URL('../src/wellnessTone.ts', import.meta.url), 'utf8')
  assert.match(group, /noteTone\(/)
  assert.match(fiche, /noteTone\(|ToneDot|StaffScoreChip/)
  for (const src of [group, fiche, shared, tone]) assert.doesNotMatch(src, /\bmauvais\b|insuffisant|médiocre/i)
  // Intensité d'une séance : jamais colorée par noteTone.
  for (const src of [group, fiche]) assert.doesNotMatch(src, /noteTone\([^)]*rpe/)
})

ok('cadre vif + fond teinté (maquette 17, choix C) : couleurs des cadres de niveaux, en clair et en sombre', () => {
  assert.deepEqual(toneStyle('moyen'), { background: TONE_BG.moyen, borderColor: 'transparent', boxShadow: 'inset 0 0 0 2.5px var(--note-moyen)' })
  assert.equal(toneStyle('bien', 1.5).boxShadow, 'inset 0 0 0 1.5px var(--note-bien)')
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  for (const c of ['#22d3a0', '#ffb020', '#ff5a5f', '#119670', '#c06c00', '#d8434b']) assert.ok(css.includes(c), c)
})

console.log(`\n${n} tests OK`)
