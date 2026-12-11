// Types de parcours.js (compte Nextar).
import type { ClientCompte, Moyen, ReglagesServeur, RetourLu, SessionGoTrue } from './noyau.js'

export type Ecran = 'choix' | 'adresse' | 'code' | 'question' | 'relier' | 'code-adresse' | 'depart' | 'fini'
export interface EtatParcours {
  ecran: Ecran
  occupe: boolean
  erreur: string
  info: string
  reglages: ReglagesServeur | null
  motDePasse: boolean
  email?: string
  envoyeA?: number
  essais?: number
  bloque?: boolean
  creer?: boolean
  moyenInconnu?: Moyen
  sessionNeuve?: SessionGoTrue | null
  session?: SessionGoTrue
  aRelier?: { moyen: Moyen; email?: string }
  aRelierEnAttente?: { moyen: Moyen; email?: string } | null
  moyen?: Moyen
  moyenEnCours?: Moyen
}
export interface Parcours {
  readonly etat: EtatParcours
  ecouter(fn: (e: EtatParcours) => void): () => void
  demarrer(retourLu?: RetourLu | null): Promise<void>
  choisir(moyen: Moyen): Promise<void>
  envoyer(email: string): Promise<void>
  valider(code: string): Promise<void>
  attenteRenvoi(): number
  renvoyer(): Promise<void>
  repondre(dejaUnCompte: boolean): Promise<void>
  relier(oui: boolean): Promise<void>
  oublierARelier(): void
  retour(): void
}
export function creerParcours(o: {
  client: ClientCompte
  retour: string
  surSession: (session: SessionGoTrue, info: { moyen: Moyen }) => void | Promise<void>
  aller?: (url: string) => void
  maintenant?: () => number
  motDePasse?: boolean
}): Parcours
