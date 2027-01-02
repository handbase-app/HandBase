// Passage de « handbase » à « nextar » sur l'appareil (src/nomsLocaux.ts, src/comptesCore.ts, src/sessionStore.ts) :
// réglages renommés sans rien écraser, réglages des comptes garés, noms des bases, lignes à recopier, repère de
// renouvellement sous ses deux noms.  npx jiti tools/test-noms-locaux.ts
import assert from 'node:assert/strict'
import { copyMarkKey, currentDbName, legacyDbName, migrateKeys, renameBundle, renamedKey, rowsToCopy, type KeyStore } from '../src/nomsLocaux'
import { activeDbOf, HOME_DB, isAccountKey, parseBundle, realDbName, testDbName } from '../src/comptesCore'
import { gateMirror, GATE_MIRROR_KEY, LEGACY_GATE_MIRROR_KEY, type Kv } from '../src/sessionStore'

let n = 0
const t = async (name: string, fn: () => void | Promise<void>) => {
  await fn()
  n++
  console.log(`ok ${n} - ${name}`)
}

class Mem implements KeyStore {
  m = new Map<string, string>()
  constructor(o: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(o)) this.m.set(k, v)
  }
  get length() {
    return this.m.size
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null
  }
  getItem(k: string) {
    return this.m.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.m.set(k, v)
  }
  removeItem(k: string) {
    this.m.delete(k)
  }
}

const UID = '11111111-2222-3333-4444-555555555555'

await t('nouveau nom des clés : handbase. et handbase-essai. seulement', () => {
  assert.equal(renamedKey('handbase.theme'), 'nextar.theme')
  assert.equal(renamedKey('handbase-essai.lastPull.players'), 'nextar-essai.lastPull.players')
  assert.equal(renamedKey('handbase.essai-dictee.calib'), 'nextar.essai-dictee.calib')
  for (const k of ['nextar.theme', 'sb-abc-auth-token', 'hb-comptes.base', 'handbaseX.y', 'autre.handbase.z']) assert.equal(renamedKey(k), null, k)
})

await t('réglages recopiés, anciens effacés, une clé nextar déjà là n’est jamais écrasée, rien d’autre ne bouge', () => {
  const s = new Mem({
    'handbase.theme': 'sombre',
    'handbase.role': 'admin',
    'handbase-essai.lastPull.players': '123',
    'nextar.role': 'observateur',
    'sb-x-auth-token': 'jeton',
    'hb-comptes.base': `handbase-compte-${UID}`,
  })
  assert.equal(migrateKeys(s), 2)
  assert.deepEqual(Object.fromEntries([...s.m].sort()), {
    'hb-comptes.base': `handbase-compte-${UID}`,
    'nextar-essai.lastPull.players': '123',
    'nextar.role': 'observateur',
    'nextar.theme': 'sombre',
    'sb-x-auth-token': 'jeton',
  })
  assert.equal(migrateKeys(s), 0, 'deuxième passage : rien')
})

await t('réglages d’un compte garé avant le changement : sous leur nouveau nom (parseBundle)', () => {
  assert.deepEqual(renameBundle({ 'handbase.owner': 'a', 'nextar.owner': 'b', 'handbase.role': 'joueur' }), { 'nextar.owner': 'b', 'nextar.role': 'joueur' })
  assert.deepEqual(parseBundle(JSON.stringify({ 'handbase.owner': UID, 'handbase-essai.perimetre': 'x', 'handbase.theme': 'clair', 'sb-x': 'j' })), {
    'nextar.owner': UID,
    'nextar-essai.perimetre': 'x',
  })
  assert.ok(isAccountKey('nextar.owner') && !isAccountKey('nextar.theme') && !isAccountKey('handbase.owner'))
})

await t('noms des bases : nouveaux, anciens, et nom gardé dans « hb-comptes.base » avant le changement', () => {
  assert.equal(HOME_DB, 'nextar')
  assert.equal(realDbName(HOME_DB, true), 'nextar-essai')
  assert.equal(testDbName(UID), `nextar-compte-${UID}`)
  assert.equal(legacyDbName('nextar'), 'handbase')
  assert.equal(legacyDbName('nextar-essai'), 'handbase-essai')
  assert.equal(legacyDbName(`nextar-compte-${UID}`), `handbase-compte-${UID}`)
  assert.equal(legacyDbName('hb-session'), null)
  assert.equal(currentDbName(`handbase-compte-${UID}`), `nextar-compte-${UID}`)
  assert.equal(activeDbOf(`handbase-compte-${UID}`), `nextar-compte-${UID}`)
  assert.equal(activeDbOf(`nextar-compte-${UID}`), `nextar-compte-${UID}`)
  assert.equal(activeDbOf('handbase'), HOME_DB)
  assert.equal(activeDbOf('handbase-compte-../x'), HOME_DB)
  assert.equal(copyMarkKey('nextar-essai'), 'nextar-recopie.nextar-essai')
  assert.equal(renamedKey(copyMarkKey('nextar')), null, 'repère hors des réglages du compte')
})

await t('recopie, nouvelle base vide : tout, tel quel (file d’envoi avec ses numéros)', () => {
  const old = [{ id: 'a', updatedAt: 1 }, { id: 'b', updatedAt: 2 }]
  assert.deepEqual(rowsToCopy('players', old, []), old)
  const ob = [{ seq: 4, table: 'players', rowId: 'a' }, { seq: 9, table: 'players', rowId: 'a' }]
  assert.deepEqual(rowsToCopy('outbox', ob, []), ob)
})

await t('recopie reprise : seulement le manquant ou le plus récent ; envois déjà là ignorés, sans numéro', () => {
  const old = [{ id: 'a', updatedAt: 5 }, { id: 'b', updatedAt: 2 }, { id: 'c', updatedAt: 1 }]
  const cur = [{ id: 'a', updatedAt: 3 }, { id: 'b', updatedAt: 7 }]
  assert.deepEqual(rowsToCopy('players', old, cur), [{ id: 'a', updatedAt: 5 }, { id: 'c', updatedAt: 1 }])
  const ob = [{ seq: 1, table: 'players', rowId: 'a' }, { seq: 2, table: 'events', rowId: 'e' }]
  assert.deepEqual(rowsToCopy('outbox', ob, [{ seq: 1, table: 'players', rowId: 'a' }]), [{ table: 'events', rowId: 'e' }])
})

await t('repère de renouvellement : écrit et effacé sous les deux noms, lu sous le nouveau puis l’ancien', async () => {
  const m = new Map<string, string>()
  const kv: Kv = { get: async (k) => m.get(k) ?? null, set: async (k, v) => void m.set(k, v), del: async (k) => void m.delete(k) }
  const g = gateMirror(kv)
  m.set(LEGACY_GATE_MIRROR_KEY, 'ancien')
  assert.equal(await g.get(GATE_MIRROR_KEY), 'ancien', 'écrit par une ancienne version')
  await g.set(GATE_MIRROR_KEY, 'neuf')
  assert.equal(m.get(GATE_MIRROR_KEY), 'neuf')
  assert.equal(m.get(LEGACY_GATE_MIRROR_KEY), 'neuf')
  await g.del(GATE_MIRROR_KEY)
  assert.equal(m.size, 0)
  await g.set('autre', 'x')
  assert.deepEqual([...m.keys()], ['autre'])
})

console.log(`\n${n} vérifications : toutes vertes.`)
