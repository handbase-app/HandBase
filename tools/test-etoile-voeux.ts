// Test de l'étoile filante de « Mes vœux » (src/wishStar.ts, dessinée par src/components/WishStar.tsx, maquette 08 du
// 08/12/2026) : avancée bornée, chemin du bas à gauche jusqu'aux vœux, arrêt avant les vœux puis arrivée à 100 %, traînée
// qui s'allonge, 3 vœux qui grandissent et s'éclairent ensemble, places libres, vœu réalisé au centre, choix de l'icône
// d'un vœu (catalogue par défaut, libellés ajoutés, étoile cadeau), icônes dans leur carré de 40, étoiles du fond fixes,
// paillettes, glissement, phrase pour les lecteurs d'écran (positive). Données fictives.
//
//   npx jiti tools/test-etoile-voeux.ts
import assert from 'node:assert/strict'
import { cleanGranted, DEFAULT_WISHES } from '../src/lamp'
import {
  backgroundStars,
  glide,
  headSize,
  pathAhead,
  pathPoint,
  pathU,
  PATH_STOP,
  SKY_H,
  SKY_W,
  sparkles,
  starK,
  starPose,
  trailLength,
  trailWidth,
  WISH_AT,
  WISH_PATHS,
  wishHalo,
  wishHeadline,
  wishIcon,
  wishScale,
  wishSkyLabel,
  wishLight,
  wishSlots,
  type WishIcon,
} from '../src/wishStar'

let n = 0
const t = (name: string, f: () => void) => {
  try {
    f()
    n++
  } catch (e) {
    console.error(`ÉCHEC : ${name}`)
    throw e
  }
}
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`)
const KS = Array.from({ length: 21 }, (_, i) => i / 20)

t('avancée : pourcentage borné entre 0 et 1', () => {
  assert.equal(starK(0), 0)
  assert.equal(starK(45), 0.45)
  assert.equal(starK(100), 1)
  assert.equal(starK(130), 1)
  assert.equal(starK(-5), 0)
  assert.equal(starK(Number.NaN), 0)
})

t('chemin : du bas à gauche jusqu’aux vœux, dans le ciel', () => {
  assert.deepEqual(pathPoint(0), [18, 128])
  const [x, y] = pathPoint(1)
  near(x, WISH_AT[0])
  near(y, WISH_AT[1])
  for (let u = 0; u <= 1; u += 0.05) {
    const [px, py] = pathPoint(u)
    assert.ok(px >= 0 && px <= SKY_W && py >= 0 && py <= SKY_H, `point ${u} hors du ciel`)
  }
})

t('position : l’étoile avance avec la saison, s’arrête avant les vœux, les rejoint à 100 %', () => {
  assert.equal(pathU(0), 0)
  near(pathU(0.5), 0.5 * PATH_STOP)
  assert.ok(pathU(0.999) < PATH_STOP)
  assert.equal(pathU(1), 1)
  let last = -1
  for (const k of KS) {
    const { x } = starPose(k)
    assert.ok(x > last, `l’étoile recule à ${k}`)
    last = x
  }
  const end = starPose(1)
  near(end.x, WISH_AT[0])
  near(end.y, WISH_AT[1])
})

t('traînée : vers l’arrière du chemin (en bas à gauche au départ), même à 0 %', () => {
  for (const k of [0, 0.01, 0.3]) {
    const { angle } = starPose(k)
    assert.ok(Math.cos(angle) < 0, `traînée vers la droite à ${k}`)
    assert.ok(Math.sin(angle) > 0, `traînée vers le haut à ${k}`)
  }
})

t('longueur de traînée, largeur, tête : un petit bout au départ, puis de plus en plus grandes', () => {
  assert.equal(trailLength(0), 8)
  assert.equal(trailLength(1), 72)
  for (let i = 2; i < KS.length; i++) assert.ok(trailLength(KS[i]) > trailLength(KS[i - 1]))
  assert.ok(trailLength(0.01) > trailLength(0))
  near(trailWidth(0), 1.5)
  near(trailWidth(1), 2.7)
  near(headSize(0), 3.2)
  near(headSize(1), 4.8)
  assert.equal(trailLength(2), 72)
})

t('taille des vœux : ils grandissent et s’éclairent ensemble, halo plein à 100 %', () => {
  near(wishScale(0), 0.32)
  near(wishScale(1), 0.62)
  near(wishLight(0), 0.35)
  near(wishLight(1), 1)
  for (let i = 1; i < KS.length; i++) {
    assert.ok(wishScale(KS[i]) > wishScale(KS[i - 1]))
    assert.ok(wishLight(KS[i]) > wishLight(KS[i - 1]))
  }
  assert.equal(wishHalo(1).opacity, 1)
  assert.ok(wishHalo(0.5).opacity < 1)
  assert.ok(wishHalo(0.8).r > wishHalo(0.2).r)
})

t('places des vœux : dans l’ordre du jeune, 3 au plus, places libres ensuite, or seulement à 100 %', () => {
  const s = wishSlots(['maillot', 'ballon', 'places-edf'], 0.5)
  assert.deepEqual(
    s.map((x) => x.id),
    ['maillot', 'ballon', 'places-edf'],
  )
  assert.ok(s.every((x) => x.scale === wishScale(0.5) && !x.filled && !x.granted))
  assert.deepEqual(
    s.map((x) => [x.dx, x.dy]),
    [
      [-24, -14],
      [24, -14],
      [0, 20],
    ],
  )
  assert.equal(wishSlots(['a', 'b', 'c', 'd'], 0.5).length, 3)
  const one = wishSlots(['ballon'], 0.2)
  assert.deepEqual(
    one.map((x) => x.id),
    ['ballon', null, null],
  )
  assert.deepEqual(
    wishSlots([], 0).map((x) => x.id),
    [null, null, null],
  )
  const end = wishSlots(['ballon'], 1)
  assert.deepEqual(
    end.map((x) => x.filled),
    [true, false, false],
  )
  assert.ok(wishSlots(['a', 'b', 'c'], 1).every((x) => x.filled))
})

t('vœu réalisé : au centre, en or et en grand ; les deux autres plus petits dessous', () => {
  const s = wishSlots(['maillot', 'ballon', 'places-edf'], 1, 'ballon')
  const g = s.find((x) => x.granted)!
  assert.equal(g.id, 'ballon')
  assert.deepEqual([g.dx, g.dy, g.filled], [0, -4, true])
  const others = s.filter((x) => !x.granted)
  assert.equal(others.length, 2)
  assert.ok(others.every((x) => x.scale < g.scale && x.dy > g.dy && !x.filled))
  assert.deepEqual(others.map((x) => x.dx).sort((a, b) => a - b), [-30, 30])
  // Un vœu réalisé qui n'est pas parmi les siens : rien ne change.
  assert.deepEqual(wishSlots(['maillot'], 1, 'pro'), wishSlots(['maillot'], 1))
})

t('icône d’un vœu : une par vœu du catalogue par défaut, libellés ajoutés reconnus, étoile cadeau sinon', () => {
  const icons = DEFAULT_WISHES.map((w) => wishIcon(w))
  assert.equal(new Set(icons).size, DEFAULT_WISHES.length, 'deux vœux du catalogue ont la même icône')
  assert.ok(!icons.includes('cadeau'))
  assert.equal(wishIcon({ id: 'maillot' }), 'maillot')
  assert.equal(wishIcon({ id: 'places-edf' }), 'places')
  assert.equal(wishIcon({ id: 'carte-edf' }), 'carte')
  assert.equal(wishIcon({ id: 'x1', label: 'Un maillot du club signé' }), 'maillot')
  assert.equal(wishIcon({ id: 'x2', label: 'Un BALLON de la finale' }), 'ballon')
  assert.equal(wishIcon({ id: 'x3', label: 'Deux billets pour la Coupe de France' }), 'places')
  assert.equal(wishIcon({ id: 'x4', label: 'Une photo dédicacée' }), 'carte')
  assert.equal(wishIcon({ id: 'x5', label: 'Un stage d’été au CREPS' }), 'centre')
  assert.equal(wishIcon({ id: 'x6', label: 'Rencontrer une joueuse de l’équipe de France' }), 'pro')
  assert.equal(wishIcon({ id: 'x7', label: 'Une gourde' }), 'cadeau')
  assert.equal(wishIcon({ id: 'inconnu' }), 'cadeau')
  assert.equal(wishIcon(null), 'cadeau')
})

t('icônes : un tracé pour chacune, dans le carré de 40 centré', () => {
  const all: WishIcon[] = ['carte', 'places', 'ballon', 'maillot', 'centre', 'pro', 'cadeau']
  for (const k of all) {
    const d = WISH_PATHS[k]
    assert.ok(d && /^M/.test(d), `pas de tracé pour ${k}`)
    const nums = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
    assert.ok(nums.length > 4)
    assert.ok(
      nums.every((v) => Math.abs(v) <= 20.5),
      `${k} sort du carré de 40`,
    )
  }
})

t('étoiles du fond : tirage fixe (graine), dans le ciel', () => {
  const a = backgroundStars()
  assert.equal(a.length, 46)
  assert.deepEqual(a, backgroundStars())
  assert.notDeepEqual(a, backgroundStars(8))
  assert.ok(a.every(([x, y, o]) => x >= 0 && x <= SKY_W && y >= 0 && y <= SKY_H && o >= 0.3 && o <= 1))
})

t('paillettes derrière l’étoile, chemin qui reste devant', () => {
  assert.equal(sparkles(0).length, 0)
  assert.ok(sparkles(0.5).length > sparkles(0.2).length)
  assert.ok(sparkles(1).length >= sparkles(0.99).length)
  const { x } = starPose(0.6)
  assert.ok(sparkles(0.6).every(([sx]) => sx <= x + 1e-9))
  assert.equal(pathAhead(1).length, 0)
  const ahead = pathAhead(0.3)
  assert.equal(ahead.length, 30)
  near(ahead[0][0], starPose(0.3).x)
  near(ahead[29][0], WISH_AT[0])
})

t('glissement : de l’ancienne place à la nouvelle, sans dépasser', () => {
  assert.equal(glide(0.2, 0.6, 0), 0.2)
  assert.equal(glide(0.2, 0.6, 1), 0.6)
  assert.equal(glide(0.2, 0.6, 3), 0.6)
  let last = 0.2
  for (let i = 1; i <= 10; i++) {
    const v = glide(0.2, 0.6, i / 10)
    assert.ok(v >= last && v <= 0.6)
    last = v
  }
})

t('phrase pour les lecteurs d’écran : pourcentage et vœux, en positif', () => {
  const wishes = DEFAULT_WISHES.slice(2, 4)
  const s = wishSkyLabel(45, wishes, null, true)
  assert.match(s, /^Ton étoile filante à 45 %/)
  assert.ok(s.includes('Un ballon signé') && s.includes('Un maillot dédicacé'))
  assert.match(wishSkyLabel(10, [], null, true), /tes vœux sont à choisir/)
  assert.match(wishSkyLabel(100, wishes, 'ballon'), /Vœu réalisé : Un ballon signé/)
  for (const x of [s, wishSkyLabel(0, []), wishSkyLabel(30, wishes)]) assert.doesNotMatch(x, /lampe|retard|dernier|classement/i)
})

t('vœu réalisé (083) : seulement un des vœux choisis', () => {
  assert.equal(cleanGranted('ballon', ['maillot', 'ballon']), 'ballon')
  assert.equal(cleanGranted('pro', ['maillot', 'ballon']), null)
  assert.equal(cleanGranted(undefined, ['maillot']), null)
  assert.equal(cleanGranted(3, ['maillot']), null)
  assert.equal(cleanGranted('ballon', []), null)
})

t('ligne sous le pourcentage : vœu réalisé à 100 %, sinon toujours en positif', () => {
  assert.equal(wishHeadline(100, 100, 'Un ballon signé'), 'Ton vœu se réalise : Un ballon signé !')
  assert.match(wishHeadline(100, 100), /^Ton étoile est arrivée/)
  assert.match(wishHeadline(100, 100, null), /^Ton étoile est arrivée/)
  // Avant 100 % : le vœu réalisé ne change pas la ligne (l'étoile l'éclaire déjà).
  assert.equal(wishHeadline(60, 100, 'Un ballon signé'), 'Ton étoile peut encore aller jusqu’à 100 % : continue comme ça !')
  assert.equal(wishHeadline(40, 72.5), `Ton étoile peut encore avancer jusqu’à 72,5 %.`)
  for (const x of [wishHeadline(0, 30), wishHeadline(50, 100), wishHeadline(100, 100), wishHeadline(100, 100, 'Un maillot dédicacé')])
    assert.doesNotMatch(x, /perdu|raté|dommage|retard|lampe|classement/i)
})

t('phrase d’accessibilité : le vœu réalisé est dit, les autres vœux aussi', () => {
  const ws = DEFAULT_WISHES.slice(1, 4)
  const s = wishSkyLabel(100, ws, 'ballon', true)
  assert.ok(ws.every((w) => s.includes(w.label)))
  assert.match(s, /Vœu réalisé : Un ballon signé$/)
})

console.log(`test-etoile-voeux : ${n} vérifications, tout est bon.`)
