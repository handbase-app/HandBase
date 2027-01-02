import { creerPorte, prendreRetourPorte, texteErreurPorte, type RetourPorte } from '../partage/compte-nextar/porte.js'
import { baseAppli } from './compteNextar'
import { siteDesComptes, adresseChanger, lireJeton, lireReglagesClub, lireReponseClub, texteErreurClub, type ReponseClub } from './compteClubCore'
import { serverConfig, supabase } from './sync'

/*
 * ENTRER AVEC SON COMPTE NEXTAR (vraie base hand, 17/12, maquette 70) : branchement de la porte unique
 * (partage/compte-nextar/porte.js) et de la fonction « compte-nextar » de la base (supabase/functions/compte-nextar).
 *  1. « Continuer avec ton compte Nextar » : départ vers la porte (serveur des comptes + page de passage de l'appli Nextar) ;
 *  2. retour ici (?code=…&state=np.…, lu une fois au chargement) : échange du code → jeton du compte Nextar (gardé en
 *     mémoire seulement, jamais sur l'appareil) ;
 *  3. la fonction le vérifie : accès ouvert → session de CETTE base, posée dans supabase-js (setSession : AuthGate prend la
 *     suite, comme après toute connexion) ; sinon « Tu n'as pas encore accès » et « Demander l'accès ».
 * Sans les réglages de construction (VITE_COMPTE_NEXTAR_URL et VITE_COMPTE_NEXTAR_CLIENT) : rien de tout cela n'existe.
 * Décisions et textes : src/compteClubCore.ts ; écrans : src/components/CompteClub.tsx.
 */

const reglages = supabase && serverConfig ? lireReglagesClub(import.meta.env.VITE_COMPTE_NEXTAR_URL, import.meta.env.VITE_COMPTE_NEXTAR_CLIENT) : null

/** L'entrée par le compte Nextar est réglée dans cette construction. */
export const compteClubRegle = !!reglages

/** Porte vers le serveur des comptes Nextar ; retour EXACT : l'adresse de l'appli (inscrite telle quelle). */
const porte = reglages ? creerPorte({ auth: reglages.auth, client: reglages.client, retour: baseAppli() }) : null

/** Retour de la porte, lu une fois au chargement puis effacé de la barre d'adresse. */
let retour: RetourPorte | null = porte ? prendreRetourPorte() : null
/** Un retour de la porte attend d'être traité (AuthGate montre alors l'écran d'entrée, pas la connexion). */
export const retourClubEnAttente = () => !!retour

/** Jeton du compte Nextar reçu de la porte : en mémoire seulement (une heure de validité au plus). */
let jeton = ''

/** Ce que l'écran montre du compte Nextar reconnu (adresse, nom). */
export const compteReconnu = () => lireJeton(jeton)

/** Sur l'appli d'un club : ses réglages de compte Nextar (clé d'accès…) vivent sur le serveur des comptes ; null ailleurs. */
export const adresseMonCompte = () => (reglages ? `${siteDesComptes(reglages.auth)}/parametres` : null)

/** Part vers la porte (la page est quittée). */
export async function partirVersLaPorte(): Promise<void> {
  if (!porte) return
  location.assign(await porte.adresseDepart())
}

/** « Changer de compte » : la porte fait quitter le compte Nextar de cet appareil puis ramène ici. */
export function changerDeCompte() {
  if (!reglages) return
  jeton = ''
  porte?.oublier()
  location.assign(adresseChanger(reglages.auth))
}

/** Appel de la fonction « compte-nextar » de la base. */
export async function appelerClub(action: 'entrer' | 'demander'): Promise<ReponseClub> {
  if (!serverConfig) return { k: 'erreur', genre: 'non_configure' }
  if (!jeton) return { k: 'erreur', genre: 'jeton_perime' }
  try {
    const res = await fetch(`${serverConfig.url.replace(/\/+$/, '')}/functions/v1/compte-nextar`, {
      method: 'POST',
      // Personne n'est encore connecté à la base : la clé publique seulement ; le compte Nextar est dans le corps.
      headers: { apikey: serverConfig.key, Authorization: `Bearer ${serverConfig.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jeton, action }),
      signal: AbortSignal.timeout(20_000),
    })
    const corps = await res.json().catch(() => null)
    return lireReponseClub(res.status, corps)
  } catch {
    return { k: 'erreur', genre: 'reseau' }
  }
}

/** Session de la base reçue de la fonction → supabase-js (déclenche SIGNED_IN). Le jeton du compte Nextar est oublié. */
export async function ouvrirSessionClub(s: { access_token: string; refresh_token: string }) {
  const { error } = await supabase!.auth.setSession(s)
  if (error) throw error
  jeton = ''
}

/** Étape suivante après un retour de la porte ou un « Entrer » : session ouverte, ou ce qu'il faut montrer. */
export type EtatClub = { k: 'ouvert' } | Exclude<ReponseClub, { k: 'session' }> | { k: 'porte'; texte: string }

/** Entrer avec le jeton gardé : session ouverte, ou l'écran à montrer. */
export async function entrer(): Promise<EtatClub> {
  const r = await appelerClub('entrer')
  if (r.k !== 'session') return r
  try {
    await ouvrirSessionClub(r)
    return { k: 'ouvert' }
  } catch {
    return { k: 'erreur', genre: 'session' }
  }
}

let enCours: Promise<EtatClub> | null = null
/**
 * Traite le retour de la porte : une seule fois pour l'appli (un double montage de l'écran ne refait pas l'échange du code,
 * qui ne sert qu'une fois).
 */
export function traiterRetour(): Promise<EtatClub> {
  if (enCours) return enCours
  const r = retour
  retour = null
  enCours = (async (): Promise<EtatClub> => {
    if (!porte || !r) return { k: 'porte', texte: texteErreurPorte('retour_perime') }
    try {
      const { session } = await porte.echanger(r)
      jeton = session.access_token
    } catch (e) {
      return { k: 'porte', texte: texteErreurPorte((e as { genre?: string }).genre ?? 'serveur') }
    }
    return entrer()
  })()
  return enCours
}

/** Le jeton gardé est-il encore bon (une minute de marge) ? Sinon : repasser par la porte. */
export const jetonValable = () => !!jeton && lireJeton(jeton).exp * 1000 > Date.now() + 60_000

export { texteErreurClub }
