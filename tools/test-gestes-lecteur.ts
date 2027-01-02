// Test des gestes du lecteur simple de la fiche joueur (src/videoGestures.ts, 17/12 : les mêmes que MyMove et Studio) :
// côté touché, image par image (glisser à droite recule, toute la largeur ≈ 5 s), retour rapide ×2, geste vertical,
// délai des touchers, bulles, zoom borné, élan, index de la réserve d'images (plafond, couverture, bloc suivant).
//
//   npx jiti tools/test-gestes-lecteur.ts
import assert from 'node:assert/strict'
import {
  axe,
  blocAutour,
  borner,
  bulleGlisser,
  bulleRapide,
  contenuDe,
  coteDe,
  delaiToucher,
  FrameIndex,
  hmsDix,
  kDe,
  LARGEUR_S,
  pasRecul,
  PAS,
  sensDuGeste,
  tempsGlisser,
  vitesse,
  zoomAutour,
  ZOOM_MAX,
} from '../src/videoGestures'

const proche = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`)

// Images : image k de k/30 à (k+1)/30 (pas d'erreur d'arrondi juste sur la limite).
assert.equal(kDe(0), 0)
assert.equal(kDe(1), 30)
assert.equal(kDe(0.1), 3)
assert.equal(kDe(1 / 30 - 0.001), 0)

// Temps de la bulle
assert.equal(hmsDix(65.34), '1:05,3')
assert.equal(hmsDix(-2), '0:00,0')
assert.equal(bulleGlisser(64, 65), '1:04,0   −1,0 s')
assert.equal(bulleGlisser(65.5, 65), '1:05,5   +0,5 s')
assert.equal(bulleGlisser(10, 10, (t) => t + 100), '1:50,0   +0,0 s') // copie coupée : temps du match entier
assert.deepEqual(bulleRapide(1, 3), { texte: '0:03,0   ▸▸ ×2', gauche: '78%' })
assert.deepEqual(bulleRapide(-1, 3), { texte: '◂◂ ×2   0:03,0', gauche: '22%' })

// Côté touché : tiers gauche, centre, tiers droit
assert.equal(coteDe(0.1), -1)
assert.equal(coteDe(0.5), 0)
assert.equal(coteDe(0.9), 1)
assert.equal(coteDe(1 / 3), 0)

// Image par image : glisser à droite recule (on tire le film), toute la largeur = 5 s, borné à la vidéo
assert.equal(LARGEUR_S, 5)
proche(tempsGlisser(10, 400, 400, 60), 5)
proche(tempsGlisser(10, -200, 400, 60), 12.5)
assert.equal(tempsGlisser(2, 800, 400, 60), 0)
proche(tempsGlisser(58, -800, 400, 60), 59.95)
proche(tempsGlisser(10, 12, 360, 60) - 10, -1 / 6) // 12 px sur un téléphone ≈ 5 images

// Retour rapide ×2 : 40 ms → 0,08 s ; un onglet qui a dormi ne fait pas sauter plus de 0,4 s ; jamais avant 0
proche(pasRecul(10, 40), 9.92)
proche(pasRecul(10, 5000), 9.6)
assert.equal(pasRecul(0.05, 40), 0)

// Geste : vertical = la page défile ; horizontal à partir de 10 px au doigt, 5 px à la souris
assert.equal(sensDuGeste(3, 20, true), 'vertical')
assert.equal(sensDuGeste(9, 2, true), null)
assert.equal(sensDuGeste(10, 2, true), 'horizontal')
assert.equal(sensDuGeste(5, 1, false), 'horizontal')
assert.equal(sensDuGeste(30, 20, true), 'horizontal') // plus horizontal que vertical

// Toucher court : tout de suite (lecture / pause), on n'attend un second toucher que s'il a un sens
assert.equal(delaiToucher(0, false, false), 10)
assert.equal(delaiToucher(1, false, false), 10) // MyMove et Studio depuis le 16/12 : pas de deux touchers sur un bord
assert.equal(delaiToucher(1, true, false), 330)
assert.equal(delaiToucher(0, false, true), 330) // image agrandie : deux touchers au centre = image entière

// Zoom : image 16:9 dans une zone 16:9 de 320 × 180
const B = contenuDe(320, 180, 1280, 720)
assert.deepEqual(B, { W: 320, H: 180, ox: 0, oy: 0, cw: 320, ch: 180 })
const B2 = contenuDe(400, 180, 1280, 720) // bandes noires de 40 px de chaque côté
assert.equal(B2.ox, 40)
assert.deepEqual(borner({ s: 1, ux: 0.3, uy: 0.2 }, B).z, { s: 1, ux: 0, uy: 0 }) // ×1 : image entière, jamais décalée
// ×2 : jamais de bord noir (décalage entre -320 et 0 en x)
assert.equal(borner({ s: 2, ux: 0.5, uy: 0 }, B).tx + 0, 0)
assert.equal(borner({ s: 2, ux: -5, uy: 0 }, B).tx, -320)
proche(axe(0, 1.2, 400, 40, 320), -40) // image ×1,2 (384 px) qui tient dans la zone (400 px) : centrée, 8 px de chaque côté
// zoom autour d'un point : le point de l'image sous le doigt y reste
const z = zoomAutour({ s: 1, ux: 0, uy: 0 }, B, 80, 45, 2)
assert.equal(z.s, 2)
proche(z.ux * 320 + 2 * 80, 80)
assert.equal(zoomAutour({ s: 1, ux: 0, uy: 0 }, B, 0, 0, 50).s, ZOOM_MAX)
assert.equal(zoomAutour({ s: 3, ux: 0, uy: 0 }, B, 0, 0, 0.2).s, 1)

// Élan : vitesse des 100 dernières ms ; doigt arrêté avant de lâcher : pas d'élan
assert.deepEqual(vitesse([[0, 0, 0], [50, 50, 10]], 60), [1, 0.2])
assert.equal(vitesse([[0, 0, 0], [50, 50, 10]], 200), null)
assert.equal(vitesse([[0, 0, 0]], 10), null)

// Index de la réserve
const R = new FrameIndex<{ k: number; size: number }>(1000)
for (const k of [10, 11, 13, 14, 20]) R.add({ k, size: 100 }, 12)
assert.equal(R.size, 5)
assert.equal(R.get(13)?.k, 13)
assert.equal(R.get(12), undefined)
assert.equal(R.near(12, 1)?.k, 11) // à égalité : la première trouvée
assert.equal(R.near(17, 2), undefined)
assert.equal(R.near(18, 1e9)?.k, 20)
assert.deepEqual(R.add({ k: 10, size: 100 }, 12), []) // déjà là : rien ne change
assert.equal(R.bytes, 500)
// couverture : un trou d'une image toléré (12), pas de deux (15-19)
proche(R.coveredBefore(14 * PAS), 10 * PAS)
proche(R.coveredAfter(10 * PAS), 15 * PAS)
// plafond : les plus loin de la position partent d'abord
const P = new FrameIndex<{ k: number; size: number }>(300)
for (const k of [0, 50, 100]) P.add({ k, size: 100 }, 50)
assert.deepEqual(
  P.add({ k: 60, size: 100 }, 50).map((x) => x.k),
  [100],
)
assert.deepEqual(
  P.list.map((x) => x.k),
  [0, 50, 60],
)

// Bloc suivant à remplir autour de t (3 s de chaque côté, le côté du geste d'abord, blocs de 1,5 s)
const V = new FrameIndex<{ k: number; size: number }>()
assert.deepEqual(blocAutour(V, 10, -1, 3, 60), { a: 8.5, b: 10.02 })
assert.deepEqual(blocAutour(V, 10, 1, 3, 60), { a: 9.98, b: 11.5 })
for (let k = kDe(7); k <= kDe(13.5); k++) V.add({ k, size: 1 }, kDe(10))
assert.equal(blocAutour(V, 10, -1, 3, 60), null) // tout est là
assert.equal(blocAutour(V, 0, -1, 3, 60)?.a, 0) // début de la vidéo : rien avant 0
proche(blocAutour(new FrameIndex(), 59.97, 1, 3, 60)!.a, 59.9667 - 1.5, 1e-3) // fin de la vidéo : seulement derrière

console.log('Gestes du lecteur simple : OK')
