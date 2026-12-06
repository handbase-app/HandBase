import { TRIAL } from './db'
import type { MeTab } from './tabQuery'

/*
 * Dernier onglet ouvert de « Ma page » sur cet appareil (sans paramètre dans l'adresse : menu, lien simple). Partagé par la
 * page (src/pages/Me.tsx) et la barre du bas du compte joueur (src/App.tsx : Aujourd'hui, Mes tests, Mes matchs, Moi).
 */
const TAB_KEY = `handbase${TRIAL ? '-essai' : ''}.moi.onglet`
export const readMeTab = (): string | null => {
  try {
    return localStorage.getItem(TAB_KEY)
  } catch {
    return null
  }
}
export const writeMeTab = (t: MeTab) => {
  try {
    localStorage.setItem(TAB_KEY, t)
  } catch {
    /* stockage indisponible : on revient sur « Aujourd'hui » */
  }
}
