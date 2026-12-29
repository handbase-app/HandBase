// Test des matchs fictifs de volley de la démonstration (src/demoVolleyMatches.ts) et de leur affichage dans l'onglet
// « Matchs » : sets, gestes selon le poste, instants calés sur la vidéo d'essai, résumé, libellés ; rien du handball.
//
//   npx jiti tools/test-matchs-volley.ts
import assert from 'node:assert/strict'
import { demoVolleyMatches, ECHANGE, ECHANGES, GESTE_A, volleyCategory } from '../src/demoVolleyMatches'
import { actionLabel, momentNote, passageOf, playable, scoreAfter, skillOf, summary, visibleFor, whenOf } from '../src/filmedMatches'
import { entryFacts, entryHead, entryScore, entrySets, matchEntries } from '../src/matchEntries'
import { SORTE_LABEL, sorteOf } from '../src/actionFrise'
import { volleyMomentKind } from '../src/volleyActions'

const now = Date.parse('2026-12-29T12:00:00Z')
const p = (position?: string) => ({ id: 'fiche-fictive', club: 'Ain Volley Bourg Ouest', position, sex: 'F' as const, birthDate: '2012-05-04' })

for (const poste of ['P', 'R4', 'C', 'PT', 'L', undefined]) {
  const ms = demoVolleyMatches(p(poste), now)
  assert.equal(ms.length, 3)
  for (const m of ms) {
    const nom = `${poste} ${m.code}`
    assert.equal(m.competition, 'M15 féminines')
    assert.notEqual(m.equipes.R, m.equipes.V)
    // Sets : score du match = sets gagnés ; un set se gagne de 2 points (25, ou 15 au cinquième)
    const sets = m.sets!
    assert.deepEqual(m.score, [sets.filter(([r, v]) => r > v).length, sets.filter(([r, v]) => v > r).length], nom)
    assert.equal(Math.max(...m.score!), 3)
    sets.forEach(([r, v], i) => {
      assert.equal(Math.max(r, v), i === 4 ? 15 : 25)
      assert.ok(Math.abs(r - v) >= 2)
    })
    // Actions : dans l'ordre, passages qui se suivent (2 s communes au plus), dans la vidéo, à un moment où son équipe fait ce geste
    const as = playable(m)
    assert.equal(as.length, m.actions.length)
    assert.ok(as.length >= 4 && as.length <= 10)
    as.forEach((a, i) => {
      assert.equal(a, m.actions[i], nom)
      const s = skillOf(a)!
      const echange = (a.instant - GESTE_A[s]) / ECHANGE
      assert.ok(Number.isInteger(echange) && echange >= 0 && echange < ECHANGES, nom)
      const receveuse = echange % 2 === 0 ? 'R' : 'V'
      assert.equal(['reception', 'passe', 'attaque'].includes(s), receveuse === m.cote, nom)
      if (i) assert.ok(passageOf(a).at >= passageOf(as[i - 1]).at + 5, nom)
      // Score du set : monte, sans jamais dépasser celui de la fin
      const [r, v] = scoreAfter(a)!
      const [fr, fv] = sets[a.set! - 1]
      assert.ok(r <= fr && v <= fv && r + v < fr + fv, nom)
      const b = as[i - 1]
      if (b?.set === a.set) assert.ok(b.scoreSet![0] <= r && b.scoreSet![1] <= v && b.scoreSet![0] + b.scoreSet![1] < r + v, nom)
      else assert.ok(!b || a.set! > b.set!, nom)
      // Libellés : du volley, relus sous la bonne pastille
      assert.equal(volleyMomentKind(momentNote(a)), a.geste)
      assert.equal(whenOf(a), `Set ${a.set}`)
      assert.ok(SORTE_LABEL[sorteOf(a)])
    })
    const texte = [summary(m), ...as.map(actionLabel), ...as.map(momentNote)].join(' ')
    assert.doesNotMatch(texte, /\bbut|\btir|7 ?m\b|arrêt|minute|′/i, nom)
    if (poste === 'L') assert.ok(as.every((a) => ['reception', 'defense'].includes(skillOf(a)!)))
    if (poste === 'C') assert.ok(as.every((a) => skillOf(a) !== 'reception'))
  }
}

// Une ligne de la liste : son équipe d'abord, à domicile et à l'extérieur
const ms = demoVolleyMatches(p('R4'), now)
const es = matchEntries([], visibleFor('admin', ms))
assert.deepEqual(es.map((e) => entryScore(entryHead(e))), ['V 3–1', 'D 2–3', 'V 3–0'])
assert.equal(entrySets(es[0]), '25–21 · 22–25 · 25–18 · 25–20')
assert.equal(entrySets(es[1]), '25–22 · 19–25 · 25–23 · 21–25 · 12–15')
assert.deepEqual(ms[1].score, [3, 2])
assert.equal(entryFacts(es[0], false), '4 attaques réussies sur 5 · 1 réception réussie sur 2 · 1 service réussi sur 1')
assert.equal(actionLabel(ms[0].actions[0]), 'Réception réussie')
assert.match(momentNote(ms[0].actions[0]), /^Réception réussie · Set 1 · \d+-\d+$/)

// Catégories de la saison 2026-2027
assert.deepEqual(['2014-01-01', '2012-01-01', '2009-01-01', '2006-01-01', '1998-01-01'].map((d) => volleyCategory(d, now)), ['M13', 'M15', 'M18', 'M21', 'Seniors'])
assert.equal(volleyCategory('2012-01-01', Date.parse('2027-03-01')), 'M15')

console.log('matchs de volley : ok')
