/**
 * Base locale : recopie depuis son ancien nom (« handbase… » → « nextar… », src/nomsLocaux.ts), sans rien perdre.
 *
 * - À la CRÉATION de la nouvelle base (« populate » de Dexie : seulement quand elle n'existait pas), un repère « recopie à
 *   faire » est posé dans le stockage local (copyMarkKey).
 * - Tant que ce repère est là, à l'ouverture (« ready » : l'appli attend la fin avant toute lecture ou écriture), l'ancienne
 *   base est lue (IndexedDB brute, jamais créée si elle n'existe pas), puis TOUTES ses tables sont écrites dans la nouvelle
 *   en UNE transaction (tout ou rien), file d'envoi comprise : les saisies pas encore envoyées partent ensuite comme avant.
 *   Contrôle du nombre de lignes, puis le repère est retiré. Un échec (ou une page fermée au milieu) laisse le repère : la
 *   recopie reprend à l'ouverture suivante, sans doublon (src/nomsLocaux.ts, rowsToCopy) ; l'appli s'ouvre quand même.
 * - Plusieurs onglets : un verrou (Web Locks) fait passer la recopie une seule fois.
 * - Pendant la recopie (≈ 45 s pour 40 000 joueurs sur un Pixel 9, 11/12) : l'écran d'ouverture reste affiché avec « Mise à
 *   jour de tes données… » (copyRunning, src/splash.ts) et l'écran du téléphone reste allumé (src/wakeLock.ts, motif
 *   « recopie »), sinon l'accueil paraîtrait vide.
 * - L'ancienne base n'est PAS effacée (filet) ; elle l'est avec la nouvelle à la déconnexion (src/sync.ts, wipeDevice) et au
 *   retrait d'un compte de test (src/comptes.ts).
 */
import type Dexie from 'dexie'
import { copyMarkKey, legacyDbName, rowsToCopy } from './nomsLocaux'
import { keepScreenOn } from './wakeLock'

type Row = Record<string, unknown>

const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, ko) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => ko(r.error))))

/** Ancienne base ouverte telle quelle ; null si elle n'existe pas (on ne la crée jamais). */
function openLegacy(name: string): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    let r: IDBOpenDBRequest
    try {
      r = indexedDB.open(name)
    } catch {
      return resolve(null)
    }
    r.onupgradeneeded = () => r.transaction?.abort()
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => resolve(null)
    r.onblocked = () => resolve(null)
  })
}

/** Toutes les lignes des tables de l'ancienne base qui existent aussi dans la nouvelle. */
async function readLegacy(old: IDBDatabase, tables: string[]): Promise<Map<string, Row[]>> {
  const names = tables.filter((t) => old.objectStoreNames.contains(t))
  const out = new Map<string, Row[]>()
  if (!names.length) return out
  const tx = old.transaction(names, 'readonly')
  await Promise.all(names.map(async (t) => out.set(t, (await req(tx.objectStore(t).getAll())) as Row[])))
  return out
}

const withLock = <T>(name: string, fn: () => Promise<T>): Promise<T> => {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks
  return locks ? (locks.request(name, fn) as Promise<T>) : fn()
}

let report: { copied: number; from: string } | null = null
let running = 0
/** Recopie en cours dans cette page (écran d'ouverture : « Mise à jour de tes données… », src/splash.ts). */
export const copyRunning = () => running > 0
/** Dernière recopie faite par cette page (pour l'essai : rien n'est envoyé). */
export const lastCopy = () => report

/** À appeler une fois, après les db.version(...) et avant toute lecture. */
export function installCopy(db: Dexie) {
  const from = legacyDbName(db.name)
  if (!from) return
  const mark = copyMarkKey(db.name)
  db.on('populate', () => {
    try {
      localStorage.setItem(mark, '1')
    } catch {
      /* stockage indisponible : pas de recopie */
    }
  })
  db.on('ready', (vipDb: Dexie) => {
    let pending = false
    try {
      pending = localStorage.getItem(mark) === '1'
    } catch {
      /* stockage indisponible */
    }
    if (!pending) return
    running++
    keepScreenOn(true, 'recopie') // « l'écran reste allumé » (écriteau de l'écran d'ouverture) : vrai aussi ici
    return withLock(`nextar-recopie-${db.name}`, async () => {
      if (localStorage.getItem(mark) !== '1') return // un autre onglet l'a faite
      const old = await openLegacy(from)
      if (!old) {
        localStorage.removeItem(mark)
        return
      }
      try {
        const tables = vipDb.tables.map((t) => t.name)
        const oldRows = await readLegacy(old, tables)
        const names = [...oldRows.keys()]
        let copied = 0
        if (names.length) {
          await vipDb.transaction('rw', names, async () => {
            for (const t of names) {
              const rows = rowsToCopy(t, oldRows.get(t)!, await vipDb.table(t).toArray())
              if (!rows.length) continue
              if (t === 'outbox' && rows.some((r) => r.seq === undefined)) await vipDb.table(t).bulkAdd(rows)
              else await vipDb.table(t).bulkPut(rows)
              copied += rows.length
            }
          })
          // Contrôle : chaque ligne de l'ancienne base est dans la nouvelle ; chaque envoi en attente aussi (même table, même ligne).
          for (const t of names) {
            const now = await vipDb.table(t).toArray()
            const key = (r: Row) => (t === 'outbox' ? `${r.table}|${r.rowId}` : String(r.id))
            const have = new Set(now.map(key))
            const missing = oldRows.get(t)!.filter((r) => !have.has(key(r))).length
            if (missing) throw new Error(`recopie incomplète (${t} : ${missing} ligne(s) manquante(s))`)
          }
        }
        localStorage.removeItem(mark)
        report = { copied, from }
      } finally {
        old.close()
      }
    }).catch((e) => {
      // Repère gardé : nouvel essai à l'ouverture suivante. L'appli s'ouvre quand même.
      console.warn('Base locale : recopie depuis l’ancien nom à reprendre', e)
    }).finally(() => {
      running--
      if (!running) keepScreenOn(false, 'recopie')
    })
  })
}
