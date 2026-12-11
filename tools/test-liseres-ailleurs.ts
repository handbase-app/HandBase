/* Liseré de niveau aux autres endroits (maquette 13, 11/12) : niveau des paliers et des étapes du parcours (src/parcours.ts
   palierLevel, ParcoursStep.level). Les fenêtres « Ajouter à un groupe / à un événement » et « Quoi de neuf » reprennent
   groupLevel et eventLevel (src/levels.ts, déjà testés par tools/test-niveau-liseres.ts). Données fictives seulement.
   Lancer : npx jiti tools/test-liseres-ailleurs.ts */
import assert from 'node:assert/strict'
import { palierLevel, parcours, type ParcoursEvent, type ParcoursInput } from '../src/parcours'
import type { LevelRow, UnitRow } from '../src/structureTree'

// Paliers : Comité, Ligue, Pôle, France ; Repéré (club) sans bande.
assert.equal(palierLevel('repere'), undefined)
assert.equal(palierLevel('comite'), 'comite')
assert.equal(palierLevel('ligue'), 'ligue')
assert.equal(palierLevel('pole'), 'pole')
assert.equal(palierLevel('france'), 'france')

const levels: LevelRow[] = [
  { id: 'niveau-federation', name: 'Fédération', order: 1 },
  { id: 'niveau-ligue', name: 'Ligue', order: 2 },
  { id: 'niveau-pole', name: 'Pôle', order: 4 },
  { id: 'niveau-club', name: 'Club', order: 5 },
  { id: 'lv-maison', name: 'Comité départemental', order: 6 },
]
const units: UnitRow[] = [
  { id: 'fed', levelId: 'niveau-federation', name: 'Fédération fictive' },
  { id: 'lig', levelId: 'niveau-ligue', name: 'Ligue fictive', parentId: 'fed' },
  { id: 'cd', levelId: 'lv-maison', name: 'Comité fictif', parentId: 'lig' },
  { id: 'pol', levelId: 'niveau-pole', name: 'Pôle fictif', parentId: 'lig' },
  { id: 'clu', levelId: 'niveau-club', name: 'Club fictif', parentId: 'cd' },
]
const ev = (id: string, name: string, extra: Partial<ParcoursEvent> = {}): ParcoursEvent => ({ id, name, date: '2025-04-12', type: 'entrainement', playerIds: ['j1'], ...extra })
const input: ParcoursInput = {
  playerId: 'j1',
  events: [
    ev('e-fed', 'Stage national fictif', { organizerUnitId: 'fed' }),
    ev('e-lig', 'Stage de printemps', { organizerUnitId: 'lig' }),
    ev('e-cd', 'Détection fictive', { organizerUnitId: 'cd' }),
    ev('e-pol', 'Journée du pôle', { organizerUnitId: 'pol' }),
    ev('e-clu', 'Tournoi de rentrée', { organizerUnitId: 'clu' }),
    // Sans organisateur : le type de stage dit le niveau ; sinon rien, même si le nom fait penser à la ligue.
    ev('e-stage', 'Stage fictif', { type: 'stage_ligue' }),
    ev('e-nom', 'Tournoi régional fictif'),
  ],
  seen: [],
  evaluations: [],
  measurements: [],
  units,
  levels,
  today: '2026-10-31',
  poles: [{ from: '2025-09-01', name: 'Pôle Espoirs fictif' }],
  selections: [
    { level: 'comite', from: '2024-09-01', to: '2025-06-30' },
    { level: 'france', from: '2026-09-01' },
  ],
}
const steps = parcours(input).flatMap((p) => p.steps)
const levelOf = (key: string) => steps.find((s) => s.key === key)?.level
assert.equal(levelOf('ee-fed'), 'france', 'événement : niveau de son organisateur')
assert.equal(levelOf('ee-lig'), 'ligue')
assert.equal(levelOf('ee-cd'), 'comite', 'niveau maison reconnu à son nom')
assert.equal(levelOf('ee-pol'), 'pole')
assert.equal(levelOf('ee-clu'), undefined, 'club : pas de bande')
assert.equal(levelOf('ee-stage'), 'ligue', 'stage sans organisateur : son type')
assert.equal(levelOf('ee-nom'), undefined, 'sans organisateur ni type de stage : pas de bande')
assert.equal(levelOf('p0'), 'pole', 'période de pôle : vert')
assert.equal(levelOf('s0'), 'comite', 'sélection : son niveau')
assert.equal(levelOf('s1'), 'france')
assert.ok(steps.filter((s) => !s.level).every((s) => !('level' in s)), 'sans niveau : pas de champ (comparaisons des autres tests)')

console.log('test-liseres-ailleurs : OK')
