/* Liseré de niveau des groupes et des événements (maquette 12 B, 11/12) : src/levels.ts groupLevel, eventLevel,
   levelFromName ; démo : src/demoLevels.ts buildDemoOrganizers. Lancer : npx jiti tools/test-niveau-liseres.ts */
import assert from 'node:assert/strict'
import { eventLevel, groupLevel, levelFromName } from '../src/levels'
import { buildDemoOrganizers } from '../src/demoLevels'

// Groupes : Pôle, sélection, périmètre ; club ou sans niveau : rien.
assert.equal(groupLevel({ poleUnitId: 'u1', scope: 'ligue' }), 'pole')
assert.equal(groupLevel({ selection: { level: 'france' } }), 'france')
assert.equal(groupLevel({ selection: { level: 'comite' }, scope: 'federation' }), 'comite')
assert.equal(groupLevel({ scope: 'federation' }), 'france')
assert.equal(groupLevel({ scope: 'ligue' }), 'ligue')
assert.equal(groupLevel({ scope: 'comite' }), 'comite')
assert.equal(groupLevel({}), undefined)

// Noms de niveaux de la structure.
assert.equal(levelFromName('Fédération'), 'france')
assert.equal(levelFromName('France'), 'france')
assert.equal(levelFromName('Ligue'), 'ligue')
assert.equal(levelFromName('Comité départemental'), 'comite')
assert.equal(levelFromName('Pôle Espoirs'), 'pole')
assert.equal(levelFromName('Club'), undefined)
assert.equal(levelFromName(undefined), undefined)

// Événements : niveau de l'unité organisatrice.
const units = [
  { id: 'f', levelId: 'niveau-federation' },
  { id: 'l', levelId: 'niveau-ligue' },
  { id: 'c', levelId: 'perso-comite' },
  { id: 'k', levelId: 'niveau-club' },
  { id: 'x', levelId: 'niveau-ligue', deleted: true },
]
const levels = [{ id: 'perso-comite', name: 'Comité' }, { id: 'niveau-club', name: 'Club' }]
assert.equal(eventLevel({ organizerUnitId: 'f' }, units, levels), 'france')
assert.equal(eventLevel({ organizerUnitId: 'l' }, units, levels), 'ligue')
assert.equal(eventLevel({ organizerUnitId: 'c' }, units, levels), 'comite', 'niveau renommé : par son nom')
assert.equal(eventLevel({ organizerUnitId: 'k' }, units, levels), undefined, 'club : pas de couleur')
assert.equal(eventLevel({ organizerUnitId: 'x' }, units, levels), undefined, 'unité effacée')
assert.equal(eventLevel({}, units, levels), undefined, 'sans organisateur')

// Démo : une France, une Ligue, un Comité ; niveaux repris s'ils existent.
const day = (n: number) => `J+${n}`
const ids = Array.from({ length: 12 }, (_, i) => `p${i}`)
const fresh = buildDemoOrganizers('demo-', 1, [], day, ids)
assert.equal(fresh.levels.length, 3)
assert.ok(fresh.levels.every((l) => l.id.startsWith('demo-')), 'niveaux créés sous le préfixe de la démo')
const lv = (u: { levelId: string }) => eventLevel({ organizerUnitId: (u as { id: string }).id }, fresh.units, fresh.levels)
assert.deepEqual(fresh.units.map(lv), ['france', 'ligue', 'comite'])
assert.equal(eventLevel({ organizerUnitId: fresh.stageUnitId }, fresh.units, fresh.levels), 'france', 'Stage de Toussaint : France')
assert.deepEqual(fresh.events.map((e) => eventLevel(e, fresh.units, fresh.levels)), ['ligue', 'comite'])
assert.equal(fresh.events[0].playerIds.length, 8)
assert.equal(fresh.events[1].playerIds.length, 12)
assert.ok(fresh.events.every((e) => e.id.startsWith('demo-') && e.date.startsWith('J+')))
const reuse = buildDemoOrganizers('demo-', 1, ['niveau-federation', 'niveau-ligue', 'niveau-comite'], day, ids)
assert.equal(reuse.levels.length, 0, 'niveaux de la structure repris')
assert.deepEqual(reuse.units.map((u) => u.levelId), ['niveau-federation', 'niveau-ligue', 'niveau-comite'])

console.log('test-niveau-liseres : OK')
