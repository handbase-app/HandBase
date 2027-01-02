// Test des mini-courbes de « Le groupe dans le temps » (src/wellness.ts : groupSeries, seriesOf, showCurve, CURVE_MIN_DAYS ;
// écran : src/pages/GroupWellness.tsx, maquette 10 direction C). Données fictives.
//
//   npx jiti tools/test-wellness-courbes.ts
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { addDays, CURVE_MIN_DAYS, groupPeriod, groupSeries, isWeekday, periodBounds, seriesOf, showCurve, type WellnessEntry } from '../src/wellness'

let n = 0
const ok = (name: string, fn: () => void) => {
  fn()
  n++
  console.log(`✓ ${name}`)
}

const e = (day: string, s: number, pain?: number): WellnessEntry => ({
  day,
  scores: { energie: s, fraicheur: s, humeur: s, sommeil: s },
  pain: pain !== undefined,
  ...(pain !== undefined ? { pains: [{ zone: 'ischios', cote: 'd', type: 'contracture', intensite: pain }] } : {}),
  at: `${day}T07:30:00.000Z`,
})

// Vendredi 11/12/2026 ; fenêtre des 30 derniers jours (même borne que le repère « 30 j »).
const DAY = '2026-12-11'
const { from, to } = periodBounds(DAY).mois

ok('jours de semaine seulement, jours sans réponse sautés (pas de chute à zéro)', () => {
  // A répond tous les jours (week-end compris : ignoré), B un jour sur deux ; personne le mercredi 2/12.
  const a: WellnessEntry[] = []
  const b: WellnessEntry[] = []
  let i = 0
  for (let d = from; d <= to; d = addDays(d, 1), i++) {
    if (d === '2026-12-02') continue
    a.push(e(d, 6))
    if (i % 2 === 0) b.push(e(d, 8))
  }
  const s = groupSeries([a, b], from, to)
  assert.ok(s.every((x) => isWeekday(x.day)), 'un jour de week-end dans la courbe')
  assert.ok(!s.some((x) => x.day === '2026-12-02'), 'le jour sans réponse doit être sauté')
  assert.ok(s.every((x) => x.p.answers > 0))
  // 22 jours de semaine du 12/11 au 11/12, moins le mercredi sans réponse.
  let weekdays = 0
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWeekday(d)) weekdays++
  assert.equal(s.length, weekdays - 1)
  // Même calcul que les repères : la moyenne d'un jour est celle de groupPeriod sur ce seul jour.
  for (const x of s) assert.deepEqual(x.p, groupPeriod([a, b], x.day, x.day))
  // Ordre chronologique, dernier point = le jour choisi.
  assert.deepEqual(
    s.map((x) => x.day),
    [...s.map((x) => x.day)].sort(),
  )
  assert.equal(s[s.length - 1].day, DAY)
})

ok('valeurs par critère : forme (gêne comprise) et notes', () => {
  const s = groupSeries([[e('2026-12-10', 8, 8)], [e('2026-12-10', 6)]], from, to)
  assert.equal(s.length, 1)
  // Forme : (8 − 2) et 6 → 6 ; énergie : (8 + 6) / 2 = 7.
  assert.deepEqual(seriesOf(s, 'forme'), [{ day: '2026-12-10', v: 6 }])
  assert.deepEqual(seriesOf(s, 'energie'), [{ day: '2026-12-10', v: 7 }])
  // Une note absente ce jour-là : le jour est sauté pour cette note seulement.
  const only = groupSeries([[{ day: '2026-12-09', scores: { humeur: 7 }, pain: false, at: '2026-12-09T07:00:00.000Z' }]], from, to)
  assert.deepEqual(seriesOf(only, 'sommeil'), [])
  assert.deepEqual(seriesOf(only, 'humeur'), [{ day: '2026-12-09', v: 7 }])
})

ok(`seuil : courbe à partir de ${CURVE_MIN_DAYS} jours avec des réponses, barre simple en dessous`, () => {
  assert.equal(CURVE_MIN_DAYS, 7)
  const days: string[] = []
  for (let d = to; days.length < 7; d = addDays(d, -1)) if (isWeekday(d)) days.unshift(d)
  const six = seriesOf(groupSeries([days.slice(1).map((d) => e(d, 6))], from, to), 'forme')
  const seven = seriesOf(groupSeries([days.map((d) => e(d, 6))], from, to), 'forme')
  assert.equal(six.length, 6)
  assert.equal(seven.length, 7)
  assert.equal(showCurve(six), false)
  assert.equal(showCurve(seven), true)
  assert.equal(showCurve([]), false)
})

ok('écran : courbe accessible, pointillé de l’an dernier, seuil partagé', () => {
  const page = readFileSync(new URL('../src/pages/GroupWellness.tsx', import.meta.url), 'utf8')
  assert.match(page, /showCurve\(/)
  assert.match(page, /groupSeries\(/)
  assert.match(page, /aria-label=\{`\$\{label\}, 30 derniers jours, de /)
  assert.match(page, /strokeDasharray/)
  assert.match(page, /overflow-visible/)
})

console.log(`\n${n} tests OK`)
