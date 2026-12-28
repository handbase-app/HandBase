// Test de la liste unique de l'onglet « Matchs » d'une fiche (src/matchEntries.ts, maquette 98 bis) : un match = une ligne,
// chiffres de la feuille et vidéo réunis, ordre, score de son équipe d'abord, faits ; anciennes adresses ?onglet=videos.
// Données fictives.
//
//   npx jiti tools/test-liste-matchs.ts
import assert from 'node:assert/strict'
import { entryFacts, entryHead, entryScore, matchEntries } from '../src/matchEntries'
import type { FilmedAction, FilmedMatch } from '../src/filmedMatches'
import type { MatchLine } from '../src/playerMatchStats'
import { FOCUS_TAB, focusLink, withFocusTab } from '../src/playerFocus'
import { keepPlayerTab, playerTabOf } from '../src/tabQuery'

const line = (o: Partial<MatchLine>): MatchLine => ({
  eventId: 'e1', date: '2026-11-28', team: 'HBC Rhône Sud', opponent: 'AS Vallée Bleue', home: true, score: [34, 26], result: 'V', gk: false, archived: false, filmed: false,
  buts: 5, tirs: 7, sept: 0, tirs7: 0, deux: 0, avert: 0, disq: 0, arrets: 0, ...o,
})
const act = (o: Partial<FilmedAction>): FilmedAction => ({ instant: 10, type: 'but', role: 'buteur', equipe: 'R', ...o })
const film = (o: Partial<FilmedMatch>): FilmedMatch => ({
  code: 'e1', date: '2026-11-28', equipes: { R: 'HBC Rhône Sud', V: 'AS Vallée Bleue' }, score: [34, 26], cote: 'R', numero: 9, confirme: true, publie: '2026-11-29T10:00:00Z', actions: [act({})], ...o,
})

// Réunis : une seule ligne pour un match qui a sa feuille et sa vidéo ; le match pas filmé reste ; le plus récent en haut
const lines = [line({ eventId: 'e0', date: '2026-11-21' }), line({}), line({ eventId: 'e2', date: '2026-12-05' })]
const es = matchEntries(lines, [film({}), film({ code: 'seul', date: '2026-12-01' })])
assert.deepEqual(es.map((e) => [e.id, !!e.line, !!e.filmed]), [['e2', true, false], ['seul', false, true], ['e1', true, true], ['e0', true, false]])
// Même jour : le dernier de la feuille en haut (lignes données dans l'ordre joué)
assert.deepEqual(matchEntries([line({ eventId: 'a' }), line({ eventId: 'b' })], []).map((e) => e.id), ['b', 'a'])
assert.deepEqual(matchEntries([], []), [])

// Match filmé sans feuille, à l'extérieur : son équipe d'abord
const away = entryHead({ id: 'x', date: '', filmed: film({ cote: 'V' }) })
assert.deepEqual([away.opponent, away.home, away.score, away.result, away.num], ['HBC Rhône Sud', false, [26, 34], 'D', '9'])
assert.equal(entryScore(away), 'D 26–34')
assert.equal(entryScore(entryHead(es[0])), 'V 34–26')
assert.equal(entryScore({}), '–')
// N° de maillot : celui de la feuille, sinon celui du découpage
assert.equal(entryHead(es[2]).num, '9')

// Faits
assert.equal(entryFacts({ id: 'e', date: '', line: line({ sept: 1, deux: 1 }) }, false), '5 buts sur 7 tirs · 1 à 7 m · 1 × 2′')
assert.equal(entryFacts({ id: 'e', date: '', line: line({ buts: 1, tirs: 1 }), filmed: film({ actions: [act({ type: 'passe_decisive', role: 'passeur' })] }) }, false), '1 but sur 1 tir · 1 passe décisive')
assert.equal(entryFacts({ id: 'e', date: '', line: line({ buts: 0, tirs: 0, arrets: 12 }) }, true), '12 arrêts')
assert.equal(entryFacts({ id: 'e', date: '', line: line({ buts: 0, tirs: 0 }) }, false), '')
assert.equal(entryFacts({ id: 'e', date: '', filmed: film({}) }, false), '1 but sur 1 tir')

// Anciennes adresses de l'onglet Vidéos : l'onglet Matchs, aussi en passant à un autre joueur
assert.equal(playerTabOf('?onglet=videos'), 'matchs')
assert.equal(playerTabOf('?onglet=vus&fiche=videos', 'fiche'), 'matchs')
assert.equal(playerTabOf('?onglet=avis'), 'avis')
assert.equal(playerTabOf(''), 'profil')
assert.equal(keepPlayerTab('', '/joueurs', '?onglet=videos'), '?onglet=matchs')
assert.equal(keepPlayerTab('', '/joueurs', '?onglet=matchs&matchs=autres'), '?onglet=matchs&matchs=autres')
// Vidéo visée : « Autres vidéos »
assert.equal(FOCUS_TAB.video, 'matchs')
assert.equal(withFocusTab('?r=x', 'video'), '?r=x&onglet=matchs&matchs=autres')
assert.equal(withFocusTab('?matchs=suivi', 'avis'), '?matchs=suivi&onglet=avis')
assert.equal(focusLink('p1', { kind: 'video', id: 'v1' }), '/joueurs/p1?onglet=matchs&matchs=autres&voir=video%3Av1')

console.log('liste des matchs : ok')
