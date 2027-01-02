// Test des « Matchs filmés » de la fiche joueur (src/filmedMatches.ts, maquette 14) : titre « qui contre qui », minute en
// cours, score après l'action, libellés neutres, notes rangées sous la bonne pastille du lecteur (momentKind), passage par
// défaut, résumé factuel, « Nouveau », droits (staff, observateur = liaisons confirmées, joueur = rien). Données fictives.
//
//   npx jiti tools/test-matchs-filmes.ts
import assert from 'node:assert/strict'
import { actionLabel, isNew, matchLine, matchTitle, minuteOf, momentNote, momentsFor, passageOf, scoreAfter, summary, toVideo, visibleFor, type FilmedAction, type FilmedMatch } from '../src/filmedMatches'
import { momentKind } from '../src/actionFilter'

const a = (o: Partial<FilmedAction>): FilmedAction => ({ instant: 100, type: 'but', equipe: 'R', ...o })
const match = (o: Partial<FilmedMatch> = {}): FilmedMatch => ({
  code: 'ESSAI1',
  date: '2026-12-06',
  competition: 'U17 M',
  equipes: { R: 'HBC Rhône Sud', V: 'AS Vallée Bleue' },
  score: [31, 27],
  cote: 'R',
  numero: 9,
  confirme: true,
  publie: '2026-12-07T10:00:00Z',
  actions: [],
  ...o,
})

// Titre et ligne
assert.equal(matchTitle(match()), 'HBC Rhône Sud – AS Vallée Bleue')
assert.equal(matchLine(match(), new Date('2026-12-12')), 'U17 M · 06/12')
assert.equal(matchLine(match(), new Date('2027-01-03')), 'U17 M · 06/12/2026')

// Minute en cours (0-59 s = 1′)
assert.equal(minuteOf(0), 1)
assert.equal(minuteOf(141), 3)
assert.equal(minuteOf(undefined), undefined)

// Score après l'action
assert.deepEqual(scoreAfter(a({ scoreAvant: [11, 9] })), [12, 9])
assert.deepEqual(scoreAfter(a({ scoreAvant: [11, 9], equipe: 'V' })), [11, 10])
assert.deepEqual(scoreAfter(a({ type: 'tir', role: 'tireur', scoreAvant: [11, 9] })), [11, 9])
assert.deepEqual(scoreAfter(a({ type: '7m', role: 'buteur', scoreAvant: [11, 9] })), [12, 9])
assert.equal(scoreAfter(a({})), undefined)

// Libellés neutres
assert.equal(actionLabel({ type: 'perte' }), 'Possession perdue')
// Précisions de Studio (maquette 99) ; sans mot prévu, le mot neutre reste.
assert.equal(actionLabel({ type: 'perte', sous: 'marcher' }), 'Marcher')
assert.equal(actionLabel({ type: 'perte', sous: 'passe' }), 'Possession perdue')
assert.equal(actionLabel({ type: 'defense', sous: 'int' }), 'Interception')
assert.equal(actionLabel({ type: '7m', role: 'tireur' }), 'Tir 7 m')
assert.equal(actionLabel({ type: '7m', role: 'gardien' }), 'Arrêt 7 m')
assert.equal(actionLabel({ type: 'intervalle' }), 'Action')

// Notes : rangées sous la bonne pastille du lecteur
assert.equal(momentNote(a({ temps: 1268, scoreAvant: [11, 9] })), 'But 12-9 · 22′')
assert.equal(momentKind({ note: momentNote(a({ temps: 1268, scoreAvant: [11, 9] })) }), 'but')
assert.equal(momentKind({ note: momentNote(a({ type: '7m', role: 'buteur', scoreAvant: [3, 2] })) }), 'but7')
assert.equal(momentKind({ note: momentNote(a({ type: '7m', role: 'gardien', scoreAvant: [3, 2] })) }), 'arret7')
assert.equal(momentKind({ note: momentNote(a({ type: 'tir', role: 'tireur', scoreAvant: [3, 2] })) }), 'tir')
assert.equal(momentKind({ note: momentNote(a({ type: 'arret', role: 'gardien', scoreAvant: [3, 2] })) }), 'arret')
assert.equal(momentNote(a({ type: 'passe_decisive', temps: 611, scoreAvant: [4, 3] })), 'Passe décisive · 11′ · 4-3')
assert.equal(momentKind({ note: 'Passe décisive · 11′ · 4-3' }), 'autre')
// Sans score : libellé seul (pas de faux rangement)
assert.equal(momentNote(a({ temps: 60 })), 'But · 2′')

// Passage
assert.deepEqual(passageOf(a({ instant: 100 })), { at: 96, dur: 7 })
assert.deepEqual(passageOf(a({ instant: 2 })), { at: 0, dur: 5 })
assert.deepEqual(passageOf(a({ instant: 100, debut: 90, fin: 104 })), { at: 90, dur: 14 })

// Moments : dans l'ordre de la vidéo, sans les actions sans instant
const m1 = match({ actions: [a({ instant: 50 }), a({ instant: 20, type: 'tir', role: 'tireur' }), a({ instant: NaN })] })
assert.deepEqual(
  momentsFor(m1).map((m) => m.at),
  [16, 46],
)
const v = toVideo(m1, 'p1', 'https://exemple.test/v.mp4')
assert.equal(v.id, 'studio:ESSAI1')
assert.equal(v.moments?.length, 2)
assert.equal(v.title, 'HBC Rhône Sud – AS Vallée Bleue · U17 M · 06/12')

// Résumé factuel
assert.equal(
  summary(match({ actions: [a({}), a({}), a({ type: 'tir', role: 'tireur' }), a({ type: '7m', role: 'buteur' }), a({ type: 'passe_decisive' })] })),
  '3 buts sur 4 tirs · 1 passe décisive',
)
assert.equal(summary(match({ actions: [a({ type: 'tir', role: 'tireur' })] })), '0 but sur 1 tir')
assert.equal(summary(match({ actions: [a({ type: 'arret', role: 'gardien' }), a({ type: '7m', role: 'gardien' })] })), '2 arrêts')
assert.equal(summary(match({ actions: [a({ type: 'defense' })] })), '1 action')

// Nouveau : 7 jours
const now = Date.parse('2026-12-12T10:00:00Z')
assert.equal(isNew(match(), now), true)
assert.equal(isNew(match({ publie: '2026-12-01T10:00:00Z' }), now), false)

// Droits et ordre
const list = [
  match({ code: 'A', date: '2026-11-23', actions: [a({})] }),
  match({ code: 'B', date: '2026-12-06', actions: [a({})], confirme: false }),
  match({ code: 'C', date: '2026-11-29', actions: [] }),
]
assert.deepEqual(
  visibleFor('admin', list).map((m) => m.code),
  ['B', 'A'],
)
assert.deepEqual(
  visibleFor('preparateur', list).map((m) => m.code),
  ['B', 'A'],
)
assert.deepEqual(
  visibleFor('observateur', list).map((m) => m.code),
  ['A'],
)
assert.deepEqual(visibleFor('joueur', list), [])

console.log('test-matchs-filmes : OK')
