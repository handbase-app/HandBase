// Test du lecteur simple de la fiche joueur (src/simplePlayer.ts, maquette 62 v4, 17/12) : ralenti ×1 → ×½ → ×¼,
// action en cours, ⏮ (reprise de l'action après 2 s, sinon la précédente), ⏭, fin d'une action (arrêt, suivante,
// match entier qui continue), lecture bornée à l'action telle qu'elle a été découpée.
//
//   npx jiti tools/test-lecteur-simple.ts
import assert from 'node:assert/strict'
import { atEnd, boundsOf, counter, finished, indexAt, nextIndex, nextRate, prevIndex, rateLabel, reached } from '../src/simplePlayer'

// Ralenti
assert.equal(nextRate(1), 0.5)
assert.equal(nextRate(0.5), 0.25)
assert.equal(nextRate(0.25), 1)
assert.equal(nextRate(1.5), 1) // vitesse inconnue : on repart de ×1 au premier appui suivant
assert.deepEqual([1, 0.5, 0.25].map(rateLabel), ['×1', '×½', '×¼'])

// Trois actions : la première découpée (100 → 108), les deux autres sans fin (passage par défaut).
const ms = [{ at: 100, dur: 8 }, { at: 200 }, { at: 205 }]
assert.deepEqual(boundsOf(ms, 0), { at: 100, end: 108 }) // telle qu'elle a été découpée : aucune marge
assert.deepEqual(boundsOf(ms, 1), { at: 200, end: 205 }) // s'arrête au début de la suivante

// Action en cours (match entier)
assert.equal(indexAt(ms, 50), -1)
assert.equal(indexAt(ms, 99.8), 0)
assert.equal(indexAt(ms, 150), 0)
assert.equal(indexAt(ms, 206), 2)

// ⏮ / ⏭
assert.equal(prevIndex(ms, 1, 200.5), 0) // juste au début : la précédente
assert.equal(prevIndex(ms, 1, 203), 1) // plus de 2 s dedans : son début
assert.equal(prevIndex(ms, 0, 100.5), 0) // la première reste la première
assert.equal(prevIndex(ms, -1, 50), 0)
assert.equal(prevIndex([], 0, 0), -1)
assert.equal(nextIndex(ms, -1), 0)
assert.equal(nextIndex(ms, 1), 2)
assert.equal(nextIndex(ms, 2), undefined)

// Fin d'une action
assert.equal(atEnd(ms, 'one', 0), 'stop')
assert.deepEqual(atEnd(ms, 'chain', 0), { next: 1 })
assert.equal(atEnd(ms, 'chain', 2), 'stop')
assert.equal(atEnd(ms, 'whole', 0), 'continue')

// Armement : juste après un saut, l'ancien temps (après la fin) ne compte pas.
assert.equal(reached(ms, 0, 300), false)
assert.equal(finished(ms, 0, 300, false), false)
assert.equal(reached(ms, 0, 99.7), true)
assert.equal(finished(ms, 0, 104, true), false)
assert.equal(finished(ms, 0, 108, true), true)
assert.equal(finished(ms, 0, undefined, true), false)

// Compteur sur l'image
assert.equal(counter(ms, 1), '2 / 3')
assert.equal(counter(ms, -1), '')

console.log('test-lecteur-simple : OK')
