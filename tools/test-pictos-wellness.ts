// Test des pictos maison du wellness (src/wellnessPictos.ts, direction A de la charte du 06/12) : chaque niveau des 4 notes
// du matin, de « Ma séance » et l'invite a son picto ; 5 dessins différents par série ; tracés SVG simples (24 × 24).
//
//   npx jiti tools/test-pictos-wellness.ts
import assert from 'node:assert/strict'
import { formeWord, LEVEL_INVITE, LEVEL_WORDS, levelWord, RPE_LEVELS, rpeLevel, WELLNESS_KEYS } from '../src/wellness'
import { PICTO_SETS, pictoParts } from '../src/wellnessPictos'

let n = 0
const t = (name: string, f: () => void) => {
  f()
  n++
  console.log(`ok ${n} - ${name}`)
}

t('chaque niveau a son picto, dans la série de sa question, tranche par tranche', () => {
  for (const k of WELLNESS_KEYS) LEVEL_WORDS[k].levels.forEach((l, i) => assert.equal(l.icon, `${k}-${i}`))
  RPE_LEVELS.forEach((l, i) => assert.equal(l.icon, `rpe-${i}`))
  assert.equal(LEVEL_INVITE.icon, 'invite-0')
  assert.equal(levelWord('sommeil', 10)!.icon, 'sommeil-4')
  assert.equal(levelWord('energie', 1)!.icon, 'energie-0')
  assert.equal(rpeLevel(6)!.icon, 'rpe-2')
  for (const v of [1, 4.2, 6.8, 9.5]) assert.match(formeWord(v).icon!, /^energie-[0-4]$/, 'forme du groupe : série batterie')
})

t('les émojis restent dans les données (textes, anciens écrans)', () => {
  for (const k of WELLNESS_KEYS) for (const l of LEVEL_WORDS[k].levels) assert.ok(l.emoji)
})

t('5 dessins différents par série, aucun vide', () => {
  for (const set of PICTO_SETS.filter((s) => s !== 'invite')) {
    const drawn = [0, 1, 2, 3, 4].map((b) => JSON.stringify(pictoParts(`${set}-${b}`)))
    for (const d of drawn) assert.ok(d.length > 10, set)
    assert.equal(new Set(drawn).size, 5, `${set} : 5 dessins distincts`)
  }
  assert.ok(pictoParts('invite-0').length > 0)
})

t('id inconnu ou hors tranche : rien (pas d’erreur)', () => {
  for (const id of ['', 'energie', 'energie-5', 'energie--1', 'bidon-2', 'ENERGIE-1']) assert.deepEqual(pictoParts(id), [])
})

t('tracés SVG simples : commandes et nombres seulement, dans le carré 24 × 24 (à 1 près)', () => {
  for (const set of PICTO_SETS)
    for (const b of set === 'invite' ? [0] : [0, 1, 2, 3, 4])
      for (const [kind, d] of pictoParts(`${set}-${b}`)) {
        assert.ok(['c', 'l', 'p'].includes(kind))
        assert.match(d, /^[MLHVACQZmlhvacqz0-9.,\s-]+$/, `${set}-${b} : ${d}`)
        assert.doesNotMatch(d, /NaN|Infinity/)
        // Coordonnées absolues des M/L : dans le carré.
        for (const [, x, y] of d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) {
          assert.ok(Number(x) >= -1 && Number(x) <= 25 && Number(y) >= -1 && Number(y) <= 25, `${set}-${b} : ${x},${y}`)
        }
      }
})

console.log(`\n${n} essais réussis`)
