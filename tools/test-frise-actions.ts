/* Frise des actions sur le match entier (src/actionFrise.ts, maquette 75) : npx jiti tools/test-frise-actions.ts */
import assert from 'node:assert/strict'
import { echelle, plusProche, sorteOf } from '../src/actionFrise'
import type { CutTable } from '../src/videoCut'

// Sortes : but (7 m marqué compris), arrêt (7 m arrêté compris), tir, passe, autre.
assert.equal(sorteOf({ type: 'but' }), 'but')
assert.equal(sorteOf({ type: '7m', role: 'buteur' }), 'but')
assert.equal(sorteOf({ type: '7m', role: 'gardien' }), 'arret')
assert.equal(sorteOf({ type: 'arret', role: 'gardien' }), 'arret')
assert.equal(sorteOf({ type: 'tir', role: 'tireur' }), 'tir')
assert.equal(sorteOf({ type: '7m', role: 'tireur' }), 'tir')
assert.equal(sorteOf({ type: 'passe_decisive', role: 'passeur' }), 'passe')
assert.equal(sorteOf({ type: 'perte', role: 'perte' }), 'autre')
assert.equal(sorteOf({ type: 'defense', role: 'defenseur' }), 'defense')

// Vidéo entière : proportion simple, pas de coupure ; sans durée : pas de frise.
const e = echelle(3600)!
assert.equal(e.x(900), 0.25)
assert.equal(e.t(0.5), 1800)
assert.equal(e.x(-5), 0)
assert.equal(e.x(9999), 1)
assert.deepEqual(e.coupures, [])
assert.equal(echelle(undefined), undefined)
assert.equal(echelle(NaN), undefined)

// Copie coupée en deux mi-temps (avant-match de 300 s et mi-temps de 600 s retirés) : échelle de la copie, une coupure.
const T: CutTable = { v: 1, duree_entier: 5000, duree_copie: 3600, octets: 1, segments: [[300, 2100, 0], [2700, 4500, 1800]] }
const c = echelle(5000, T, 3600)!
assert.deepEqual(c.coupures, [0.5])
assert.equal(c.x(300), 0) // coup d'envoi
assert.equal(c.x(1200), 0.25) // milieu de la 1re mi-temps
assert.equal(c.x(2400), 0.5) // pendant la mi-temps coupée : au trait
assert.equal(c.x(3600), 0.75)
assert.equal(c.t(0.75), 3600) // aller-retour
assert.equal(c.t(0.25), 1200)
// Vidéo entière servie à la place de la copie (durée chargée = entière) : échelle de la vidéo entière.
const pleine = echelle(5000, T, 5000)!
assert.deepEqual(pleine.coupures, [])
assert.equal(pleine.x(2500), 0.5)

// Toucher : l'action la plus proche.
assert.equal(plusProche([0.1, 0.4, 0.8], 0.55), 1)
assert.equal(plusProche([0.1, 0.4, 0.8], 0.95), 2)
assert.equal(plusProche([0.1, 0.4, 0.8], 0), 0)
assert.equal(plusProche([], 0.5), -1)

console.log('test-frise-actions : OK')
