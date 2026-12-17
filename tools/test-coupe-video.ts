// Test de la copie coupée (src/videoCut.ts, 17/12) : mêmes conversions que butsmatch/coupe_r2.py (vers_copie,
// vers_entier, valide), relevées en Python sur la même table ; commandes du lecteur converties seulement quand la vidéo
// chargée est bien la copie.
//
//   npx jiti tools/test-coupe-video.ts
import assert from 'node:assert/strict'
import { cutControls, cutValid, isCopy, toCopy, toFull, type CutTable } from '../src/videoCut'

const T: CutTable = { v: 1, duree_entier: 3600, duree_copie: 2900, octets: 123456, segments: [[300, 1800, 0], [2200, 3600, 1500]] }
assert.equal(cutValid(T), true)
// Python : [vers_copie(T, t) for t in [0, 299.9, 300, 1000, 1800, 2000, 2200, 2500, 3600, 4000]]
assert.deepEqual([0, 299.9, 300, 1000, 1800, 2000, 2200, 2500, 3600, 4000].map((t) => toCopy(T, t)), [0, 0, 0, 700, 1500, 1500, 1500, 1800, 2900, 2900])
// Python : [vers_entier(T, x) for x in [-5, 0, 500, 1499.9995, 1500, 1499.5, 2000, 2900, 3000]]
assert.deepEqual([-5, 0, 500, 1499.9995, 1500, 1499.5, 2000, 2900, 3000].map((x) => toFull(T, x)), [300, 300, 800, 2200, 2200, 1799.5, 2700, 3600, 3600])

// Tables refusées
assert.equal(cutValid(null), false)
assert.equal(cutValid({ ...T, v: 2 }), false)
assert.equal(cutValid({ ...T, segments: [] }), false)
assert.equal(cutValid({ ...T, duree_copie: 2800 }), false) // segments qui ne finissent pas à la durée de la copie
assert.equal(cutValid({ ...T, segments: [[300, 1800, 0], [1700, 3600, 1500]] }), false) // chevauchement
assert.equal(cutValid({ ...T, octets: 1.5 }), false)

// Vidéo chargée = la copie ?
assert.equal(isCopy(T, 2900.4), true)
assert.equal(isCopy(T, 3600), false) // vidéo entière : rien à convertir
assert.equal(isCopy(T, undefined), false)

// Commandes du lecteur
let pos = 0
let dur: number | undefined = 2900
const raw = { seek: (t: number) => void (pos = t), time: () => pos, duration: () => dur, play: () => {} }
const c = cutControls(raw, T)
c.seek(2500)
assert.equal(pos, 1800) // demandé en vidéo entière, posé dans la copie
assert.equal(c.time(), 2500)
assert.equal(c.duration(), 3600)
assert.equal(typeof c.play, 'function') // le reste passe tel quel
dur = undefined // durée pas encore lue : premier saut déjà dans la copie
c.seek(1000)
assert.equal(pos, 700)
dur = 3600 // la même adresse sert la vidéo entière : aucune conversion
c.seek(2500)
assert.equal(pos, 2500)
assert.equal(c.time(), 2500)

console.log('test-coupe-video : OK')
