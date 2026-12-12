/**
 * PREMIER module chargé (premier import de src/main.tsx) : les réglages gardés sous l'ancien nom (« handbase.* »,
 * « handbase-essai.* ») passent sous « nextar.* » / « nextar-essai.* » avant qu'un autre module ne les lise
 * (src/nomsLocaux.ts). Ne dépend d'aucun autre module de l'appli. Sans effet une fois fait.
 */
import { migrateKeys } from './nomsLocaux'

for (const get of [() => localStorage, () => sessionStorage]) {
  try {
    migrateKeys(get())
  } catch {
    /* stockage indisponible */
  }
}
