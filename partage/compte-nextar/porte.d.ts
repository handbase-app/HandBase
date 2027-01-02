// Types de porte.js (porte Nextar : une seule connexion pour toute la suite). Voir l'en-tête de porte.js pour le contrat.

export const DUREE_DEPART_MS: number
export const PREFIXE_ETAT: string

export type RetourPorte = { genre: 'code'; etat: string; code: string } | { genre: 'erreur'; etat: string; erreur: string; description: string }

export function lireRetourPorte(adresse: string): RetourPorte | null
export function adresseSansRetourPorte(adresse: string): string
export function prendreRetourPorte(fenetre?: Window): RetourPorte | null
export function texteErreurPorte(genre: string): string

export interface SessionPorte {
  access_token: string
  refresh_token?: string
  expires_in?: number
  token_type?: string
}

export interface Porte {
  active: boolean
  adresseDepart(options?: { apres?: string }): Promise<string>
  departEnCours(): boolean
  oublier(): void
  echanger(retour: RetourPorte | null): Promise<{ session: SessionPorte; apres: string }>
}

export function creerPorte(options: {
  auth: string
  client: string
  retour: string
  stockage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  fetch?: typeof fetch
  maintenant?: () => number
  aleatoire?: <T extends Uint8Array>(t: T) => T
}): Porte
