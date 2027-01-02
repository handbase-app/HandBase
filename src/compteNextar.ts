import { adresseRetour, creerClient, genreErreur, prendreRetour, texteErreur, type RetourLu, type SessionGoTrue } from '../partage/compte-nextar/noyau.js'
import { creerParcours, type Parcours } from '../partage/compte-nextar/parcours.js'
import { serverConfig, supabase } from './sync'

/*
 * Compte Nextar dans l'appli : le module commun partage/compte-nextar (sans React), branché sur supabase-js.
 *  - compte : client du serveur des comptes (même adresse et même clé publique que l'appli) ;
 *  - retourCompte / terminerLiaison : retour de Google / Apple ou lien du mail, lu une fois au chargement (supabase-js le
 *    laisse passer : src/sync.ts, detectSessionInUrl) ; « relier » (compte connecté) : terminé par AuthGate ;
 *  - parcoursConnexion : le parcours « Se connecter à Nextar » (écran : src/components/ConnexionNextar.tsx) ;
 *  - ouvrirSession : la session reçue va dans supabase-js (setSession) : stockage, renouvellement, synchronisation restent
 *    ceux de l'appli.
 */

/** Client du serveur des comptes (même adresse et même clé publique que l'appli). */
export const compte = serverConfig ? creerClient({ adresse: serverConfig.url, cle: serverConfig.key }) : null

/** Retour de Google / Apple ou lien du mail, lu une fois au chargement puis effacé de la barre d'adresse. */
let retourAPrendre: RetourLu | null = compte ? prendreRetour() : null
/** Le retour en attente (sans le prendre). */
export const retourCompte = () => retourAPrendre

/** Adresse de l'appli (retours de Google / Apple, lien du mail). */
export const baseAppli = () => location.origin + import.meta.env.BASE_URL

/**
 * Session ouverte par mot de passe ? (champ amr du jeton : password, otp, oauth…). Un compte créé par un administrateur
 * (mot de passe provisoire) qui entre par un code ou par Google n'a pas à choisir de mot de passe.
 */
export function parMotDePasse(jeton: string | undefined): boolean {
  try {
    const amr = JSON.parse(atob((jeton ?? '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).amr as { method?: string }[] | undefined
    return !Array.isArray(amr) || amr.length === 0 || amr.some((a) => a.method === 'password')
  } catch {
    return true // illisible : comme avant
  }
}

/** Session du compte Nextar → supabase-js (déclenche SIGNED_IN : AuthGate prend la suite). */
export async function ouvrirSession(s: SessionGoTrue) {
  const { error } = await supabase!.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token })
  if (error) throw error
}

/**
 * Retour de « Ajouter Google / Apple » (Réglages, compte déjà connecté) : échange du code, nouvelle session, message pour
 * l'écran des réglages. Rend vrai si c'était bien un retour de liaison.
 */
export async function terminerLiaison(): Promise<boolean> {
  const r = retourAPrendre
  if (!compte || !r || r.genre === 'lien' || r.mode !== 'relier') return false
  retourAPrendre = null
  if (r.genre === 'erreur') {
    compte.oublierPkce()
    compte.poserResultat({ erreur: texteErreur(r.code ? genreErreur({ code: r.code, message: r.description }) : genreErreur({ code: r.erreur })) })
    return true
  }
  try {
    const { session, fournisseur } = await compte.echangerCode(r.code)
    await ouvrirSession(session)
    compte.poserResultat({ info: `${fournisseur === 'apple' ? 'Apple' : 'Google'} est relié à ton compte.` })
  } catch (e) {
    compte.poserResultat({ erreur: texteErreur((e as { genre?: string }).genre ?? 'serveur') })
  }
  return true
}

/**
 * Parcours de connexion en cours : un seul pour l'appli (créé à la première ouverture de l'écran, oublié une fois la session
 * remise), pour qu'un double montage (StrictMode, retour à l'écran) ne refasse ni l'échange du code ni l'envoi d'un mail.
 * Le retour de Google / Apple / du lien n'est traité qu'une fois.
 */
let enCours: Parcours | null = null
export function parcoursConnexion(): Parcours {
  if (enCours) return enCours
  const p = creerParcours({ client: compte!, retour: adresseRetour(baseAppli(), 'connexion'), surSession: ouvrirSession, motDePasse: true })
  enCours = p
  p.ecouter((e) => {
    if (e.ecran === 'fini' && enCours === p) enCours = null
  })
  const r = retourAPrendre
  retourAPrendre = null
  void p.demarrer(r)
  return p
}

