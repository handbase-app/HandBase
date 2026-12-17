/*
 * ENTRER AVEC SON COMPTE NEXTAR dans une base qui a son propre serveur des comptes (la vraie base hand, pile « club »,
 * 17/12, maquette 70). Cœur pur : ni React, ni navigateur, ni réseau (test : npx jiti tools/test-compte-club-appli.ts).
 * Branchement : src/compteClub.ts ; écrans : src/components/CompteClub.tsx ; serveur : supabase/functions/compte-nextar.
 *
 * Réglages de construction (absents : rien ne change, ni bouton ni appel ; hand-démo et volley-démo ne les ont pas) :
 *   VITE_COMPTE_NEXTAR_URL     serveur des comptes Nextar (https://…/auth/v1), où vit la porte unique ;
 *   VITE_COMPTE_NEXTAR_CLIENT  identifiant de cette appli sur ce serveur (inscrite comme appli de la suite, slug « hand »).
 */

/** Slug de cette appli dans la suite (porte unique, « changer de compte »). */
export const SLUG_APPLI = 'hand'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Réglages lus : adresse du serveur des comptes (sans barre finale), identifiant du client ; null : non réglé. */
export function lireReglagesClub(url: unknown, client: unknown): { auth: string; client: string } | null {
  const c = String(client ?? '').trim().toLowerCase()
  let u: URL
  try {
    u = new URL(String(url ?? '').trim())
  } catch {
    return null
  }
  const local = u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  if ((u.protocol !== 'https:' && !local) || u.username || u.password || u.search || u.hash || !UUID.test(c)) return null
  return { auth: (u.origin + u.pathname).replace(/\/+$/, ''), client: c }
}

/** Site de l'appli Nextar qui porte le serveur des comptes (« changer de compte ») : l'adresse sans /auth/v1. */
export const siteDesComptes = (auth: string) => auth.replace(/\/auth\/v1$/, '')

/** Adresse « Changer de compte » de la porte : quitte le compte Nextar sur cet appareil, puis revient ici. */
export const adresseChanger = (auth: string) => `${siteDesComptes(auth)}/compte/changer?vers=${SLUG_APPLI}`

/** Ce que dit le jeton du compte Nextar (pour l'affichage seulement : la fonction, elle, le vérifie). */
export function lireJeton(jeton: unknown): { email: string; nom: string; exp: number } {
  try {
    const p = String(jeton ?? '').split('.')[1]
    const t = p.replace(/-/g, '+').replace(/_/g, '/')
    const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4))
    const c = JSON.parse(decodeURIComponent(Array.from(bin, (ch) => '%' + ch.charCodeAt(0).toString(16).padStart(2, '0')).join(''))) as Record<string, unknown>
    const meta = (c.user_metadata && typeof c.user_metadata === 'object' ? c.user_metadata : {}) as Record<string, unknown>
    const nom = typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : ''
    return { email: typeof c.email === 'string' ? c.email.toLowerCase() : '', nom: nom.trim(), exp: typeof c.exp === 'number' ? c.exp : 0 }
  } catch {
    return { email: '', nom: '', exp: 0 }
  }
}

/** « marc.t…@gmail.com » : le début de l'adresse, pour reconnaître son compte sans tout afficher (maquette 70, écran C). */
export function adresseCourte(email: string): string {
  const [local, domaine] = email.split('@')
  if (!local || !domaine) return email
  return local.length <= 6 ? email : `${local.slice(0, 6)}…@${domaine}`
}

/** Réponse de la fonction « compte-nextar », lue. */
export type ReponseClub =
  | { k: 'session'; access_token: string; refresh_token: string }
  | { k: 'pas_acces'; demandeEnvoyee: boolean; responsable: string }
  | { k: 'demande_envoyee'; responsable: string }
  | { k: 'deja_acces' }
  /** Erreur : genre pour le texte (texteErreurClub). */
  | { k: 'erreur'; genre: GenreErreurClub }

export type GenreErreurClub = 'reseau' | 'jeton_perime' | 'jeton' | 'preuve' | 'non_configure' | 'session' | 'serveur'

const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, max) : '')

/** Statut HTTP + corps JSON de la fonction → réponse lue ; status 0 : pas de réponse (réseau). */
export function lireReponseClub(status: number, corps: unknown): ReponseClub {
  if (!status) return { k: 'erreur', genre: 'reseau' }
  const b = (corps && typeof corps === 'object' ? corps : {}) as Record<string, unknown>
  if (status === 200) {
    const responsable = texte(b.responsable, 40)
    if (b.statut === 'ok' && typeof b.access_token === 'string' && b.access_token && typeof b.refresh_token === 'string' && b.refresh_token)
      return { k: 'session', access_token: b.access_token, refresh_token: b.refresh_token }
    if (b.statut === 'pas_acces') return { k: 'pas_acces', demandeEnvoyee: b.demande_envoyee === true, responsable }
    if (b.statut === 'demande_envoyee') return { k: 'demande_envoyee', responsable }
    if (b.statut === 'deja_acces') return { k: 'deja_acces' }
    return { k: 'erreur', genre: 'serveur' }
  }
  if (status === 401) return { k: 'erreur', genre: b.raison === 'expire' ? 'jeton_perime' : 'jeton' }
  // Connexion à la porte par simple mot de passe : la boîte mail n'est pas prouvée (supabase/088).
  if (status === 403 && b.error === 'preuve_requise') return { k: 'erreur', genre: 'preuve' }
  if (status === 503 && b.error === 'non_configure') return { k: 'erreur', genre: 'non_configure' }
  // 404 : fonction pas encore posée sur le serveur ; même texte que « pas encore en service ».
  if (status === 404) return { k: 'erreur', genre: 'non_configure' }
  if (status === 502 && b.error === 'session') return { k: 'erreur', genre: 'session' }
  return { k: 'erreur', genre: 'serveur' }
}

/** Phrase pour une erreur (tutoiement, comme le compte Nextar). `responsable` : prénom de qui ouvre les accès, ou ''. */
export function texteErreurClub(genre: GenreErreurClub, responsable = ''): string {
  const qui = responsable || 'un administrateur'
  switch (genre) {
    case 'reseau':
      return 'Pas de connexion internet : réessaie une fois en ligne.'
    case 'jeton_perime':
      return 'Ta connexion au compte Nextar a expiré : reconnecte-toi.'
    case 'jeton':
      return 'Ce compte Nextar n’a pas pu être vérifié ici : reconnecte-toi, ou utilise une autre façon de te connecter.'
    case 'preuve':
      return 'Reconnecte-toi avec Google ou avec le code reçu par e-mail : c’est ce qui montre que l’adresse est bien la tienne.'
    case 'non_configure':
      return 'L’entrée par le compte Nextar n’est pas encore en service ici : utilise une autre façon de te connecter.'
    case 'session':
      return `Ton accès existe, mais la connexion n’a pas pu s’ouvrir : réessaie, ou demande à ${qui} de vérifier ton compte.`
    default:
      return 'Le serveur ne répond pas comme prévu : réessaie dans un moment.'
  }
}

/** « Demander l'accès à Prénom » ; sans prénom réglé : « Demander l'accès ». */
export const libelleDemander = (responsable: string) => (responsable ? `Demander l’accès à ${responsable}` : 'Demander l’accès')
