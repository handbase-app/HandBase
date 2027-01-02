// Test du mode d'un événement (src/eventMode.ts, 16/12) : pastilles, valeur enregistrée (rien pour « sur place »),
// proposition « À revoir » (lien vidéo + date passée + aucun mode choisi).
//
//   npx jiti tools/test-mode-evenement.ts
import assert from 'node:assert/strict'
import { EVENT_MODES, modeBadge, storedMode, suggestRevoir } from '../src/eventMode'

assert.deepEqual(
  EVENT_MODES.map((m) => m.label),
  ['Sur place', 'En direct', 'À revoir'],
)
assert.equal(modeBadge('direct'), 'En direct')
assert.equal(modeBadge('revoir'), 'À revoir')
assert.equal(modeBadge('surplace'), undefined)
assert.equal(modeBadge(undefined), undefined)
assert.equal(storedMode('surplace'), undefined)
assert.equal(storedMode('revoir'), 'revoir')
assert.equal(storedMode(null), undefined)

assert.equal(suggestRevoir({ date: '2026-12-01' }, true, '2026-12-16'), true)
assert.equal(suggestRevoir({ date: '2026-12-01' }, false, '2026-12-16'), false)
assert.equal(suggestRevoir({ date: '2026-12-16' }, true, '2026-12-16'), false)
assert.equal(suggestRevoir({ date: '2026-12-01', mode: 'revoir' }, true, '2026-12-16'), false)
assert.equal(suggestRevoir({ date: '2026-12-01', mode: 'direct' }, true, '2026-12-16'), false)
assert.equal(suggestRevoir({ date: '2026-12-01', mode: 'surplace' }, true, '2026-12-16'), true)

console.log('test-mode-evenement : OK')
