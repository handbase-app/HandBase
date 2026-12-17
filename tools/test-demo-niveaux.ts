// Niveaux de la démonstration (src/demoLevels.ts, 11/12) : dans « Groupe pôle (démonstration) », tous les dessins de
// l'anneau (src/levels.ts) se voient : chaque niveau seul, des paires (anneau coupé en deux), un jeune à trois niveaux
// (deux sur l'anneau, trois étiquettes), et un jeune passé par la France et le Pôle sans anneau aujourd'hui.
//
//   npx jiti tools/test-demo-niveaux.ts
import assert from 'node:assert/strict'
import { poleStatus } from '../src/db'
import { buildDemoLevels, DEMO_LEVEL_PLAN } from '../src/demoLevels'
import { allPlayerLevels, LEVELS, playerLevels, scopeLevelMap, type Level } from '../src/levels'
import { materializeSelectionGroups } from '../src/selections'

const today = '2026-12-11'
const ids = Array.from({ length: 10 }, (_, i) => `demo-p-${i + 1}`)
const d = buildDemoLevels(ids, 'demo-', 1)
const players = ids.map((id) => ({ id, sex: 'M', ...d.fiches[id] }))
const groups = materializeSelectionGroups([...d.groups, d.france], players, today)
const map = scopeLevelMap(groups)
const shown = players.map((p) => playerLevels(map.get(p.id), poleStatus(p, today) === 'current'))
const all = players.map((p) => allPlayerLevels(map.get(p.id), poleStatus(p, today) === 'current'))

// Chaque niveau seul.
for (const l of LEVELS) assert.ok(shown.some((s) => s.length === 1 && s[0] === l), `seul : ${l}`)
// Des paires, dans l'ordre d'importance (moitié gauche le plus important).
const key = (s: Level[]) => s.join('+')
for (const pair of ['france+pole', 'ligue+comite', 'pole+ligue', 'france+comite']) assert.ok(shown.map(key).includes(pair), `paire : ${pair}`)
// Trois niveaux : l'anneau en garde deux, les étiquettes trois.
const i3 = DEMO_LEVEL_PLAN.findIndex((x) => x.length === 3)
assert.deepEqual(shown[i3], ['france', 'pole'])
assert.deepEqual(all[i3], ['france', 'pole', 'ligue'])
// Passé : ni anneau ni étiquette, mais un Pôle passé et une sélection France fermée.
const ip = DEMO_LEVEL_PLAN.findIndex((x) => x.includes('passe'))
assert.deepEqual(shown[ip], [])
assert.equal(poleStatus(players[ip], today), 'past')
assert.equal(players[ip].selections?.[0].exitReason, 'fin_saison')
// Le plan suit la liste, rien de plus.
assert.equal(DEMO_LEVEL_PLAN.length, 10)
assert.deepEqual(buildDemoLevels(ids.slice(0, 3), 'demo-', 1).groups.find((g) => g.scope === 'comite')?.playerIds, [])
// Groupes de la démo : identifiants préfixés (effacés avec elle) ; le groupe France garde son identifiant permanent.
assert.ok(d.groups.every((g) => g.id.startsWith('demo-')))
assert.equal(d.france.id, 'sel-france-u17-m')
console.log('demo-niveaux : ok')
