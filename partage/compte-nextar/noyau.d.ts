// Types de noyau.js (compte Nextar). Voir l'en-tête de noyau.js pour le contrat avec le serveur.
export type Moyen = 'google' | 'apple' | 'email'
export type Fournisseur = 'google' | 'apple'

export interface SessionGoTrue {
  access_token: string
  refresh_token: string
  expires_in?: number
  expires_at?: number
  token_type?: string
  user: UtilisateurGoTrue
}
export interface IdentiteGoTrue {
  identity_id: string
  id?: string
  provider: string
  identity_data?: { email?: string; [k: string]: unknown }
  email?: string
}
export interface UtilisateurGoTrue {
  id: string
  email?: string
  created_at?: string
  last_sign_in_at?: string
  identities?: IdentiteGoTrue[]
  user_metadata?: Record<string, unknown>
  app_metadata?: Record<string, unknown>
}

export type GenreErreur =
  | 'code_faux' | 'code_expire' | 'lien_perime' | 'trop_essais' | 'trop_envois' | 'compte_inconnu' | 'inscription_fermee'
  | 'annule' | 'deja_relie_ailleurs' | 'deja_relie' | 'adresse_prise' | 'dernier_moyen' | 'deja_retire'
  | 'fournisseur_indisponible' | 'liaison_fermee' | 'email_non_verifie' | 'retour_perime' | 'mot_de_passe'
  | 'provisoire_expire' | 'adresse_invalide' | 'reseau' | 'bloque' | 'abandon_impossible' | 'serveur'

export const DUREE_CODE_S: number
export const ESSAIS_MAX: number
export const DELAI_RENVOI_S: number
export const DUREE_A_RELIER_MS: number
export const DUREE_COMPTE_NEUF_MS: number
export const FOURNISSEURS: Fournisseur[]
export const NOM_MOYEN: Record<Moyen, string>

export class ErreurCompte extends Error {
  constructor(genre: GenreErreur, info?: { codeServeur?: string; statut?: number; message?: string })
  genre: GenreErreur
  codeServeur: string
  statut: number
}
export function genreErreur(
  r: { statut?: number; code?: string; message?: string },
  contexte?: { operation?: string; envoyeA?: number; maintenant?: number },
): GenreErreur
export function texteErreur(genre: GenreErreur | string, o?: { moyen?: Moyen | string }): string
export function estAdresseMasquee(email: string | null | undefined): boolean
export function creerPkce(aleatoire?: (t: Uint8Array) => Uint8Array): Promise<{ verificateur: string; defi: string }>
export function adresseValable(email: string): boolean
export function nettoyerCode(texte: string): string
export function moyensDe(user: UtilisateurGoTrue | null | undefined): {
  fournisseurs: { moyen: string; id: string; email: string }[]
  email: string
  emailMasque: boolean
  identites: number
}
export function estCompteNeuf(user: UtilisateurGoTrue | null | undefined, maintenant?: number): boolean

export type RetourLu =
  | { genre: 'lien'; jeton: string; type: string }
  | { genre: 'erreur'; mode: string; erreur: string; code: string; description: string }
  | { genre: 'code'; mode: string; code: string }
export function lireRetour(adresse: string): RetourLu | null
export function adresseSansRetour(adresse: string): string
export function prendreRetour(fenetre?: Window): RetourLu | null
export function adresseRetour(base: string, mode?: 'connexion' | 'relier'): string

export interface Stockage {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
  removeItem(k: string): void
}
export interface ReglagesServeur {
  google: boolean
  apple: boolean
  email: boolean
  inscriptionOuverte: boolean
  injoignable?: boolean
}
export interface ClientCompte {
  adresseAuth: string
  adresseRest: string
  reglages(): Promise<ReglagesServeur>
  envoyerCode(email: string, o?: { creer?: boolean; retour?: string }): Promise<{ envoyeA: number }>
  verifierCode(email: string, code: string, o?: { envoyeA?: number }): Promise<SessionGoTrue>
  verifierJeton(jeton: string, type?: string): Promise<SessionGoTrue>
  motDePasse(email: string, mdp: string): Promise<SessionGoTrue>
  adresseFournisseur(f: Fournisseur, o: { retour: string }): Promise<string>
  adresseLiaison(jeton: string, f: Fournisseur, o: { retour: string }): Promise<string>
  pkceEnCours(): { verificateur: string; fournisseur: Fournisseur; mode: 'connexion' | 'relier'; a: number } | null
  echangerCode(code: string): Promise<{ session: SessionGoTrue; fournisseur: Fournisseur; mode: 'connexion' | 'relier' }>
  oublierPkce(): void
  utilisateur(jeton: string): Promise<UtilisateurGoTrue>
  retirer(jeton: string, idIdentite: string): Promise<void>
  changerAdresse(jeton: string, email: string, o?: { retour?: string }): Promise<{ envoyeA: number }>
  verifierAdresse(email: string, code: string, o?: { envoyeA?: number }): Promise<SessionGoTrue>
  abandonnerCompteNeuf(jeton: string): Promise<void>
  aRelier(): { moyen: Moyen; email?: string; a: number } | null
  poserARelier(v: { moyen: Moyen; email?: string } | null): void
  prendreResultat(): { info?: string; erreur?: string; a: number } | null
  poserResultat(v: { info?: string; erreur?: string } | null): void
  estGarde(uid: string): boolean
  garder(uid: string): void
}
export function creerClient(o: {
  adresse?: string
  auth?: string
  rest?: string
  cle?: string
  stockage?: Stockage | null
  fetch?: (url: string, init?: RequestInit) => Promise<Response>
  maintenant?: () => number
  aleatoire?: (t: Uint8Array) => Uint8Array
}): ClientCompte
