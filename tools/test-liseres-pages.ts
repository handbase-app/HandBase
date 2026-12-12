/* Liseré de niveau, maquette 13, endroits 4, 5 et 6 (11/12) : src/eventLevels.ts eventLevelOrStage (organisateur, sinon
   type de stage), rewatchStage (stage visé par un « à revoir » : le premier à venir). Lancer : npx jiti tools/test-liseres-pages.ts */
import assert from 'node:assert/strict'
import { eventLevelOrStage, rewatchStage } from '../src/eventLevels'
import type { Level } from '../src/levels'

const units = [
  { id: 'f', levelId: 'niveau-federation' },
  { id: 'l', levelId: 'niveau-ligue' },
  { id: 'k', levelId: 'niveau-club' },
]
const levels = [{ id: 'niveau-club', name: 'Club' }]

// Niveau d'un événement : l'organisateur d'abord, sinon le type de stage, sinon rien.
assert.equal(eventLevelOrStage({ organizerUnitId: 'f', type: 'stage_comite' }, units, levels), 'france', "l'organisateur l'emporte")
assert.equal(eventLevelOrStage({ organizerUnitId: 'l' }, units, levels), 'ligue')
assert.equal(eventLevelOrStage({ type: 'stage_national' }, units, levels), 'france', 'stage national sans organisateur')
assert.equal(eventLevelOrStage({ type: 'stage_ligue' }, units, levels), 'ligue')
assert.equal(eventLevelOrStage({ type: 'stage_comite' }, units, levels), 'comite')
assert.equal(eventLevelOrStage({ organizerUnitId: 'k', type: 'stage_ligue' }, units, levels), 'ligue', 'club organisateur : le type de stage')
assert.equal(eventLevelOrStage({ organizerUnitId: 'k', type: 'tournoi' }, units, levels), undefined, 'tournoi de club : rien')
assert.equal(eventLevelOrStage({ type: 'match' }, units, levels), undefined)
assert.equal(eventLevelOrStage({}, units, levels), undefined)

// Stage visé par un « à revoir » : le premier à venir, sinon le plus récent des passés ; sans niveau : rien.
type E = { id: string; date?: string; deleted?: boolean; level?: Level }
const of = (e: E) => e.level
const today = '2026-12-11'
const toussaint: E = { id: 't', date: '2026-12-22', level: 'france' }
const ligue: E = { id: 'l', date: '2027-01-04', level: 'ligue' }
const comite: E = { id: 'c', date: '2027-01-11', level: 'comite' }
const club: E = { id: 'k', date: '2026-12-15' }
const passe: E = { id: 'p', date: '2026-10-20', level: 'comite' }
const ancien: E = { id: 'a', date: '2025-10-20', level: 'ligue' }

assert.equal(rewatchStage([toussaint], today, of)?.level, 'france')
assert.equal(rewatchStage([comite, ligue, toussaint], today, of)?.event.id, 't', 'le plus proche à venir, quel que soit l’ordre')
assert.equal(rewatchStage([club, ligue], today, of)?.level, 'ligue', 'un événement sans niveau ne compte pas')
assert.equal(rewatchStage([passe, comite], today, of)?.level, 'comite', 'à venir avant passé')
assert.equal(rewatchStage([ancien, passe], today, of)?.event.id, 'p', 'aucun à venir : le plus récent des passés')
assert.equal(rewatchStage([{ ...toussaint, date: today }, ligue], today, of)?.event.id, 't', "aujourd'hui compte comme à venir")
assert.equal(rewatchStage([{ ...toussaint, deleted: true }, ligue], today, of)?.event.id, 'l', 'événement effacé : ignoré')
assert.equal(rewatchStage([undefined, club], today, of), undefined, 'rien avec un niveau')
assert.equal(rewatchStage([], today, of), undefined)

console.log('test-liseres-pages : OK')
