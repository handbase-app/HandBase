// Petites infos des tuiles Wellness et Vœux d'un groupe (src/groupTiles.ts, 11/12) : courtes (la tuile coupe
// au-delà d'environ 16 signes sur téléphone), rien le week-end sans réponse, rien sans compte joueur ni vœu choisi.
//
//   npx jiti tools/test-tuiles-groupe.ts
import assert from 'node:assert/strict'
import { lampTileText, wellnessTileText } from '../src/groupTiles'

assert.equal(wellnessTileText(8, 10, '2026-12-11'), '8/10 ce matin') // vendredi
assert.equal(wellnessTileText(0, 10, '2026-12-11'), '0/10 ce matin')
assert.equal(wellnessTileText(0, 10, '2026-12-12'), undefined) // samedi, personne : pas de questionnaire
assert.equal(wellnessTileText(2, 10, '2026-12-13'), '2/10 ce matin') // dimanche, des réponses quand même
assert.equal(wellnessTileText(0, 0, '2026-12-11'), undefined)
assert.equal(lampTileText(8, 1), '1 vœu réalisé')
assert.equal(lampTileText(8, 2), '2 vœux réalisés')
assert.equal(lampTileText(8, 0), '8 ont choisi')
assert.equal(lampTileText(1, 0), '1 a choisi')
assert.equal(lampTileText(0, 0), undefined)
for (const s of [wellnessTileText(10, 10, '2026-12-11'), lampTileText(10, 10), lampTileText(10, 0)]) assert.ok(s!.length <= 16, s)
console.log('tuiles-groupe : ok')
