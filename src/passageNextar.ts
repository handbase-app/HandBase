import { isAuthRetryableFetchError, type OAuthAuthorizationDetails } from '@supabase/supabase-js'
import { decisionPassage, lireAttente, renvoiAttendu, type AppliNextar, type AttentePorte, type DemandePorte } from './applisNextar'
import { supabase } from './sync'

/*
 * Porte unique du compte Nextar, côté navigateur (les décisions sont dans src/applisNextar.ts, l'écran dans
 * src/components/PorteNextar.tsx) :
 *  - attente : la demande gardée le temps de se connecter. L'aller-retour chez Google ou Apple ramène à l'accueil de
 *    l'appli (l'adresse de retour inscrite sur le serveur des comptes), et « changer de compte » recharge la page : sans
 *    cela, la demande serait perdue. sessionStorage : propre à l'onglet, oubliée à sa fermeture, 15 minutes au plus ;
 *  - lecture et approbation d'une demande : UNE fois par demande, même si l'écran est monté deux fois (StrictMode) ;
 *  - demande laissée au parcours habituel : ses détails déjà lus sont remis à l'écran d'autorisation (pas de 2e lecture).
 */

/** Clé hors de « nextar.* » : le ménage de la déconnexion (wipeDevice) ne l'efface pas, elle doit lui survivre. */
const CLE_ATTENTE = 'nextar-porte-unique.attente'

/** Départ vers une appli de la suite en cours : l'attente qui l'a décidé, gardée en mémoire jusqu'à la fin de la page. */
let figee: AttentePorte | null = null

/** La demande gardée avant la connexion ; null : aucune (ou trop vieille). */
export function attentePorte(): AttentePorte | null {
  if (figee) return figee
  try {
    return lireAttente(sessionStorage.getItem(CLE_ATTENTE), Date.now())
  } catch {
    return null
  }
}

/** Garde la demande le temps de la connexion (la même demande déjà gardée garde son heure). */
export function garderAttente(d: DemandePorte) {
  const deja = attentePorte()
  if (deja && (d.genre === 'passage' ? deja.genre === 'passage' && deja.id === d.id : deja.genre === 'changer' && deja.vers === d.vers)) return
  try {
    sessionStorage.setItem(CLE_ATTENTE, JSON.stringify({ ...d, a: Date.now() }))
  } catch {
    /* stockage interdit : après Google, la personne arrivera à l'accueil et repartira de son appli */
  }
}

export function oublierAttente() {
  try {
    sessionStorage.removeItem(CLE_ATTENTE)
  } catch {
    /* stockage interdit */
  }
}

/**
 * Ouvre une appli de la suite à la place de cette page (arrivée après « changer de compte »). L'attente est effacée du
 * stockage (un retour dans cet onglet ne rouvrira pas l'appli une seconde fois) mais reste vraie pour cette page jusqu'à
 * son départ : un réaffichage entre-temps ne doit pas prendre l'arrivée pour un nouveau « changer de compte ».
 */
export function partirVersAppli(adresse: string) {
  figee ??= attentePorte()
  oublierAttente()
  window.location.replace(adresse)
}

/** Résultat de la lecture d'une demande. */
export type Lecture =
  | { k: 'renvoi'; url: string }
  | { k: 'approuver'; appli: AppliNextar; retour: string }
  | { k: 'laisser' }
  | { k: 'erreur'; genre: ErreurPassage }
/** « reseau » : pas de réponse du serveur (on peut réessayer) ; « expiree » : demande refusée, introuvable ou expirée. */
export type ErreurPassage = 'reseau' | 'expiree'

const genreErreur = (e: unknown): ErreurPassage => (isAuthRetryableFetchError(e) || e instanceof TypeError || !navigator.onLine ? 'reseau' : 'expiree')

const lectures = new Map<string, Promise<Lecture>>()
const approbations = new Map<string, Promise<Lecture>>()
const details = new Map<string, { d: DemandeDejaLue; a: number }>()
/** Les détails remis à l'écran d'autorisation ne valent que le temps d'y arriver (rôle, charte) : ensuite il relit. */
const DUREE_DETAILS_MS = 2 * 60_000

/** Réponse du serveur à la lecture d'une demande : ses détails, ou seulement le renvoi (client déjà autorisé). */
export type DemandeDejaLue = OAuthAuthorizationDetails | { redirect_url: string }

/**
 * Demande lue à l'instant par la porte puis laissée au parcours habituel (écran « Autoriser … ? ») : la réponse du serveur
 * telle quelle. Une demande déjà autorisée ne se lit qu'UNE fois (le serveur la clôt en répondant).
 */
export function detailsDejaLus(id: string): DemandeDejaLue | null {
  const v = details.get(id)
  return v && Date.now() - v.a < DUREE_DETAILS_MS ? v.d : null
}

/** Lit la demande auprès du serveur des comptes et décide. Une erreur n'est pas gardée : on peut relire. */
export function lirePassage(id: string): Promise<Lecture> {
  const deja = lectures.get(id)
  if (deja) return deja
  const p = (async (): Promise<Lecture> => {
    try {
      const { data, error } = await supabase!.auth.oauth.getAuthorizationDetails(id)
      if (error || !data) return { k: 'erreur', genre: genreErreur(error) }
      const d = decisionPassage(data)
      if (d.k === 'renvoi') return d
      const demande = data as OAuthAuthorizationDetails
      if (d.k === 'approuver') return { k: 'approuver', appli: d.appli, retour: demande.redirect_uri }
      details.set(id, { d: data as DemandeDejaLue, a: Date.now() })
      return { k: 'laisser' }
    } catch (e) {
      return { k: 'erreur', genre: genreErreur(e) }
    }
  })()
  lectures.set(id, p)
  void p.then((r) => r.k === 'erreur' && lectures.delete(id))
  return p
}

/**
 * Approuve la demande d'une appli de la suite (aucun écran de choix) et rend le renvoi vers elle. `retour` : l'adresse de
 * retour annoncée par la demande ; un renvoi vers une autre origine est refusé.
 */
export function approuverPassage(id: string, retour: string): Promise<Lecture> {
  const deja = approbations.get(id)
  if (deja) return deja
  const p = (async (): Promise<Lecture> => {
    try {
      const { data, error } = await supabase!.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
      if (error || !data?.redirect_url) return { k: 'erreur', genre: genreErreur(error) }
      return renvoiAttendu(data.redirect_url, retour) ? { k: 'renvoi', url: data.redirect_url } : { k: 'erreur', genre: 'expiree' }
    } catch (e) {
      return { k: 'erreur', genre: genreErreur(e) }
    }
  })()
  approbations.set(id, p)
  // Pas de réseau : rien n'est parti (ou on n'en sait rien), on pourra réessayer ; la lecture dira où en est la demande.
  void p.then((r) => {
    if (r.k !== 'erreur') return
    approbations.delete(id)
    lectures.delete(id)
  })
  return p
}
