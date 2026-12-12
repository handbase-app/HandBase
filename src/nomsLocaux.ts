/**
 * Noms gardés sur l'appareil : passage de « handbase » à « nextar » (11/12/2026), sans rien perdre.
 *
 * - Réglages (localStorage et sessionStorage) : chaque clé « handbase.<x> » devient « nextar.<x> », « handbase-essai.<x> »
 *   devient « nextar-essai.<x> » (src/migrationCles.ts, au tout début du chargement, avant tout autre module). Une clé
 *   « nextar… » déjà là n'est jamais écrasée ; l'ancienne est effacée dans tous les cas.
 * - Base locale (Dexie) : « nextar », « nextar-essai » (version d'essai, serveur maison compris), « nextar-compte-<id> »
 *   (comptes de test). Recopiée depuis l'ancienne à sa création (src/recopieBase.ts) ; l'ancienne est gardée comme filet.
 * Partie pure : testée par tools/test-noms-locaux.ts.
 */

const KEY_RULES: [string, string][] = [
  ['handbase-essai.', 'nextar-essai.'],
  ['handbase.', 'nextar.'],
]

/** Nouveau nom d'une ancienne clé de réglage ; null : clé qui ne vient pas de l'ancien nom. */
export function renamedKey(k: string): string | null {
  for (const [from, to] of KEY_RULES) if (k.startsWith(from)) return to + k.slice(from.length)
  return null
}

/** Stockage minimal (localStorage, sessionStorage ou un double pour les essais). */
export interface KeyStore {
  readonly length: number
  key(i: number): string | null
  getItem(k: string): string | null
  setItem(k: string, v: string): void
  removeItem(k: string): void
}

/** Passe les anciennes clés sous leur nouveau nom (sans écraser une nouvelle clé déjà là). Nombre de clés recopiées. */
export function migrateKeys(s: KeyStore): number {
  const old: string[] = []
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i)
    if (k && renamedKey(k)) old.push(k)
  }
  let n = 0
  for (const k of old) {
    const to = renamedKey(k)!
    const v = s.getItem(k)
    if (v !== null && s.getItem(to) === null) {
      s.setItem(to, v)
      n++
    }
    s.removeItem(k)
  }
  return n
}

/** Réglages d'un compte garé (« Changer de compte ») écrits avec les anciens noms : mêmes règles. */
export function renameBundle(o: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) if (renamedKey(k) === null) out[k] = v
  for (const [k, v] of Object.entries(o)) {
    const to = renamedKey(k)
    if (to !== null && !(to in out)) out[to] = v
  }
  return out
}

/** Ancien nom d'une base locale (« nextar » → « handbase »…) ; null : base qui n'a jamais eu d'autre nom. */
export function legacyDbName(name: string): string | null {
  if (name === 'nextar') return 'handbase'
  if (name === 'nextar-essai') return 'handbase-essai'
  if (name.startsWith('nextar-compte-')) return 'handbase-compte-' + name.slice('nextar-compte-'.length)
  return null
}

/** Nom d'une base gardé avant le changement (« handbase-compte-<id> » dans « hb-comptes.base ») : son nom d'aujourd'hui. */
export function currentDbName(name: string): string {
  if (name === 'handbase') return 'nextar'
  if (name === 'handbase-essai') return 'nextar-essai'
  if (name.startsWith('handbase-compte-')) return 'nextar-compte-' + name.slice('handbase-compte-'.length)
  return name
}

/** Repère « recopie à faire » d'une base (stockage local, hors des réglages du compte : ni rangé ni effacé avec eux). */
export const copyMarkKey = (dbName: string) => `nextar-recopie.${dbName}`

type Row = Record<string, unknown>

/**
 * Lignes de l'ancienne base à écrire dans la nouvelle, table par table. Nouvelle base vide (cas normal) : tout, tel quel
 * (file d'envoi comprise, numéros gardés). Nouvelle base déjà remplie (recopie reprise après un échec) : une ligne
 * seulement si elle manque ou si elle est plus récente (updatedAt) ; file d'envoi : seulement les envois qui n'y sont
 * pas déjà (même table, même ligne), sans leur numéro (la nouvelle base en donne de nouveaux, dans le même ordre).
 */
export function rowsToCopy(
  table: string,
  oldRows: Row[],
  newRows: Row[],
): Row[] {
  if (!newRows.length) return oldRows
  if (table === 'outbox') {
    const have = new Set(newRows.map((r) => `${r.table}|${r.rowId}`))
    return oldRows
      .filter((r) => !have.has(`${r.table}|${r.rowId}`))
      .map((r) => {
        const { seq: _seq, ...rest } = r
        return rest
      })
  }
  const byId = new Map(newRows.map((r) => [r.id, r]))
  return oldRows.filter((r) => {
    const cur = byId.get(r.id)
    return !cur || Number(r.updatedAt ?? 0) > Number(cur.updatedAt ?? 0)
  })
}
