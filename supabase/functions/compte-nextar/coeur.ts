// Cœur de la fonction « compte-nextar » (supabase/functions/compte-nextar/index.ts) : entrer dans la vraie base hand (pile
// « club ») avec son COMPTE NEXTAR (17/12, maquette 70 « Qui a accès à quoi »). Pur (WebCrypto, aucune dépendance) :
// utilisé par la fonction (Deno) et par le test (Node : npx jiti tools/test-compte-club.ts).
//
// Le compte Nextar vit sur un AUTRE serveur des comptes (GoTrue de la pile hand-démo, serveur OAuth 2.1 : la « porte
// unique », partage/compte-nextar/porte.js). L'appli y envoie la personne, reçoit au retour le jeton d'accès de son compte
// Nextar et le remet ici. Le jeton est vérifié de deux façons (au moins une réglée ; les deux sur la VM) :
//   - HORS LIGNE (ES256, ce que signe la pile hand) : signature contrôlée avec la clé publique du serveur des comptes
//     (CLUB_COMPTE_JWKS) ;
//   - EN LIGNE : le serveur des comptes lui-même confirme le jeton et que sa session n'est pas close (GET
//     <CLUB_COMPTE_AUTH_INTERNE>/user, passage interne de la VM, ex. http://nextar-hand-auth:9999) ; son compte doit être
//     celui du jeton (même id, même adresse). Un jeton HS256 n'est accepté que confirmé ainsi.
// Puis la PREUVE DE LA BOÎTE MAIL (18/12, Geoffroy) : une adresse posée par un administrateur de hand-démo ne prouve rien.
// La connexion en cours doit avoir prouvé la boîte : Google (même adresse, vérifiée par Google) ou code reçu par e-mail ;
// jamais un simple mot de passe. Le jeton ne le dit pas (sa seule méthode amr est « oauth_provider/authorization_code ») :
// la base du serveur des comptes le dit (hb_compte_preuve, supabase/088, appelée avec le jeton par
// <CLUB_COMPTE_PREUVE_URL>/rpc/hb_compte_preuve et la clé publique CLUB_COMPTE_APIKEY). Sans preuve : 403
// { error: 'preuve_requise' }, rien n'est rattaché ni demandé ; l'appli dit « Reconnecte-toi avec Google ou avec le code
// reçu par e-mail ».
//
// Vérification du jeton (verifierJeton) :
//   - ES256 avec une clé du réglage, ou HS256 confirmé en ligne ; rien d'autre (« none », RS256… refusés) ; clé ES256
//     choisie par « kid » parmi les clés publiques EC P-256 du réglage (sans « kid » : acceptée s'il n'y a qu'une clé) ;
//   - exp dépassé : refusé ; nbf dans le futur (plus d'une minute) : refusé ;
//   - iss = CLUB_COMPTE_ISS (barre finale ignorée) ; aud contient « authenticated », role = « authenticated » ;
//     compte anonyme refusé ;
//   - client_id (posé par le serveur OAuth sur un jeton délivré par /oauth/token) : s'il est présent, il doit valoir
//     CLUB_COMPTE_CLIENT_ID (un jeton délivré pour Training ou pour le connecteur Claude n'ouvre pas la base hand) ;
//   - sub (UUID) et adresse e-mail obligatoires ; nom lu dans user_metadata (full_name, sinon name).
//
// Demande (traiter) : POST { jeton, action: 'entrer' | 'demander' }.
//   - 'entrer'   : compte de la base relié à ce compte Nextar (lien sub ↔ user_id), sinon même adresse e-mail (le lien est
//                  alors gardé) → session de la base hand { statut: 'ok', access_token, refresh_token } ; sinon
//                  { statut: 'pas_acces', demande_envoyee, responsable? }.
//   - 'demander' : demande d'accès enregistrée (ou remise en attente) → { statut: 'demande_envoyee', responsable? } ; un
//                  compte qui a déjà accès : { statut: 'deja_acces' } (l'appli refait « entrer »).
// Rien n'est journalisé : ni adresse, ni nom, ni jeton (les erreurs ne disent que leur genre).

export const JETON_MAX = 8192
export const NOM_MAX = 80
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
/** Tolérance d'horloge sur nbf (secondes). */
const DECALAGE = 60

/** Clé publique EC P-256 (JWK), seuls les champs utiles. */
export interface ClePublique {
  kid?: string
  x: string
  y: string
}

export interface Reglages {
  /** Clés publiques ES256 (vérification hors ligne) ; vide : seulement en ligne. */
  cles: ClePublique[]
  /** Service des comptes joint directement (GET /user, sans clé), ex. le relais http://nextar-club-relais-comptes:9999 ; '' : pas en ligne. */
  authInterne: string
  /** API de la base du serveur des comptes (…/rest/v1) et sa clé publique (anon) : preuve de la boîte mail. */
  preuve: { url: string; apikey: string }
  /** Émetteur attendu (iss), sans barre finale. */
  iss: string
  /** Identifiant de l'appli hand sur le serveur des comptes (client OAuth). */
  client: string
  /** Prénom de la personne qui ouvre les accès (« Demander l'accès à … ») ; vide : l'appli dit « un administrateur ». */
  responsable: string
}

export interface Compte {
  sub: string
  email: string
  nom: string
  /** Appli pour laquelle le serveur OAuth a délivré le jeton ; '' : session classique du serveur des comptes. */
  client: string
}

export type Raison =
  | 'illisible'
  | 'algorithme'
  | 'cle_inconnue'
  | 'signature'
  | 'expire'
  | 'pas_encore'
  | 'emetteur'
  | 'usage'
  | 'anonyme'
  | 'client'
  | 'sans_compte'
  | 'sans_adresse'
  /** Le serveur des comptes n'a pas répondu (vérification en ligne) : ni oui ni non. */
  | 'injoignable'

export type Verification = { ok: true; compte: Compte } | { ok: false; raison: Raison }

const b64 = (s: string): Uint8Array => {
  const t = s.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4))
  const o = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i)
  return o
}
const B64URL = /^[A-Za-z0-9_-]+$/
const json = (s: string): unknown => JSON.parse(new TextDecoder().decode(b64(s)))
const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Origine + chemin d'une adresse https, sans barre finale ; '' si ce n'est pas une adresse https propre. */
function emetteur(v: unknown): string {
  try {
    const u = new URL(String(v ?? '').trim())
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) return ''
    return (u.origin + u.pathname).replace(/\/+$/, '')
  } catch {
    return ''
  }
}

/**
 * Clés publiques EC P-256 d'un JWKS ({ keys: [...] }, une liste, ou une clé seule). Toute autre clé est IGNORÉE : clé
 * symétrique (« oct », HS256 : son « k » est un secret), RSA, autre courbe, et toute clé qui porte une partie privée (« d »).
 */
export function clesPubliques(texte: unknown): ClePublique[] {
  let v: unknown
  try {
    v = typeof texte === 'string' ? JSON.parse(texte) : texte
  } catch {
    return []
  }
  const liste = Array.isArray(v) ? v : objet(v) && Array.isArray(v.keys) ? v.keys : objet(v) ? [v] : []
  const cles: ClePublique[] = []
  for (const k of liste) {
    if (!objet(k) || k.kty !== 'EC' || k.crv !== 'P-256' || 'd' in k || 'k' in k) continue
    if (k.alg !== undefined && k.alg !== 'ES256') continue
    if (k.use !== undefined && k.use !== 'sig') continue
    if (typeof k.x !== 'string' || typeof k.y !== 'string' || !B64URL.test(k.x) || !B64URL.test(k.y)) continue
    cles.push({ x: k.x, y: k.y, ...(typeof k.kid === 'string' && k.kid ? { kid: k.kid } : {}) })
  }
  return cles
}

/** Adresse du service des comptes pour la vérification en ligne : https, ou http vers une adresse interne (nom simple,
 *  localhost, réseau privé) ; sans barre finale ; '' sinon. */
export function adresseInterne(v: unknown): string {
  try {
    const u = new URL(String(v ?? '').trim())
    if (u.username || u.password || u.search || u.hash) return ''
    const interne = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+|[a-z0-9_-]+)$/i.test(u.hostname)
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && interne)) return ''
    return (u.origin + u.pathname).replace(/\/+$/, '')
  } catch {
    return ''
  }
}

/** Réglages lus dans l'environnement ; null tant qu'il en manque un (la fonction répond alors 503 « non_configure »). */
export function lireReglages(env: (cle: string) => string | undefined): Reglages | null {
  const cles = clesPubliques(env('CLUB_COMPTE_JWKS') ?? '')
  const iss = emetteur(env('CLUB_COMPTE_ISS'))
  const client = (env('CLUB_COMPTE_CLIENT_ID') ?? '').trim().toLowerCase()
  const authInterne = adresseInterne(env('CLUB_COMPTE_AUTH_INTERNE'))
  const url = adresseInterne(env('CLUB_COMPTE_PREUVE_URL'))
  const apikey = (env('CLUB_COMPTE_APIKEY') ?? '').trim()
  // Sans moyen de prouver la boîte mail, personne ne peut entrer : non réglé.
  if (!url || !/^[A-Za-z0-9._-]{20,4096}$/.test(apikey)) return null
  if ((!cles.length && !authInterne) || !iss || !UUID.test(client)) return null
  const responsable = (env('CLUB_COMPTE_RESPONSABLE') ?? '').replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, 40)
  return { cles, authInterne, preuve: { url, apikey }, iss, client, responsable }
}

/** Réponse du service des comptes à GET /user (vérification en ligne). */
export type Confirmation = { id: string; email: string } | 'refuse' | 'injoignable'
/** Demande la confirmation au service des comptes (index.ts : fetch ; faux dans le test). */
export type Confirmer = (authInterne: string, jeton: string) => Promise<Confirmation>

/** Façon dont la connexion en cours a été faite à la porte (supabase/088). Seules « google » et « code » prouvent la boîte. */
export type Preuve = 'google' | 'code' | 'mot_de_passe' | 'autre' | 'aucune'
export const PREUVES_BOITE: readonly Preuve[] = ['google', 'code']
/** Demande la preuve à la base du serveur des comptes, avec le jeton (index.ts : fetch ; faux dans le test). */
export type Prouver = (preuve: { url: string; apikey: string }, jeton: string) => Promise<{ sub: string; preuve: Preuve } | 'injoignable'>

/** Texte court sans caractères de contrôle (nom affiché). */
const propre = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : ''

/**
 * Jeton d'accès d'un compte Nextar → le compte (sub, adresse, nom), ou la raison du refus. `maintenant` : secondes Unix.
 * `confirmer` : vérification en ligne (tous les jetons quand CLUB_COMPTE_AUTH_INTERNE est réglé ; HS256 refusé sans elle).
 */
export async function verifierJeton(jeton: unknown, r: Reglages, maintenant: number, confirmer?: Confirmer): Promise<Verification> {
  const non = (raison: Raison): Verification => ({ ok: false, raison })
  if (typeof jeton !== 'string' || !jeton || jeton.length > JETON_MAX) return non('illisible')
  const parts = jeton.split('.')
  if (parts.length !== 3 || !parts.every((p) => B64URL.test(p))) return non('illisible')
  let tete: unknown, corps: unknown, sig: Uint8Array
  try {
    tete = json(parts[0])
    corps = json(parts[1])
    sig = b64(parts[2])
  } catch {
    return non('illisible')
  }
  if (!objet(tete) || !objet(corps)) return non('illisible')
  // Confirmation en ligne : demandée seulement APRÈS les contrôles du contenu (un jeton expiré ou d'une autre appli ne
  // part pas au serveur des comptes).
  if (tete.alg === 'ES256' && r.cles.length) {
    const kid = typeof tete.kid === 'string' ? tete.kid : ''
    const cle = kid ? r.cles.find((k) => k.kid === kid) : r.cles.length === 1 ? r.cles[0] : undefined
    if (!cle) return non('cle_inconnue')
    if (sig.length !== 64) return non('signature')
    let bon = false
    try {
      const k = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: cle.x, y: cle.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
      bon = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, sig, new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
    } catch {
      bon = false
    }
    if (!bon) return non('signature')
  } else if (tete.alg === 'HS256' && r.authInterne && confirmer) {
    // Signature vérifiée plus bas, par le serveur des comptes lui-même.
  } else if (tete.alg === 'ES256') {
    return non('cle_inconnue')
  } else {
    return non('algorithme')
  }

  if (typeof corps.exp !== 'number' || !Number.isFinite(corps.exp) || corps.exp <= maintenant) return non('expire')
  if (corps.nbf !== undefined && (typeof corps.nbf !== 'number' || corps.nbf > maintenant + DECALAGE)) return non('pas_encore')
  if (emetteur(corps.iss) !== r.iss) return non('emetteur')
  const aud = Array.isArray(corps.aud) ? corps.aud : [corps.aud]
  if (!aud.includes('authenticated') || corps.role !== 'authenticated') return non('usage')
  if (corps.is_anonymous === true) return non('anonyme')
  const client = corps.client_id === undefined || corps.client_id === null || corps.client_id === '' ? '' : String(corps.client_id).trim().toLowerCase()
  if (client && client !== r.client) return non('client')
  const sub = typeof corps.sub === 'string' ? corps.sub.trim().toLowerCase() : ''
  if (!UUID.test(sub)) return non('sans_compte')
  const email = typeof corps.email === 'string' ? corps.email.trim().toLowerCase() : ''
  if (!EMAIL.test(email) || email.length > 254) return non('sans_adresse')
  const meta = objet(corps.user_metadata) ? corps.user_metadata : {}
  const nom = propre(meta.full_name, NOM_MAX) || propre(meta.name, NOM_MAX)
  if (r.authInterne && confirmer) {
    const c = await confirmer!(r.authInterne, jeton)
    if (c === 'injoignable') return non('injoignable')
    if (c === 'refuse' || c.id.trim().toLowerCase() !== sub || c.email.trim().toLowerCase() !== email) return non('signature')
  }
  return { ok: true, compte: { sub, email, nom, client } }
}

export type Action = 'entrer' | 'demander'

/** Corps de la demande → { jeton, action }, ou null. */
export function lireDemande(corps: unknown): { jeton: string; action: Action } | null {
  if (!objet(corps)) return null
  const { jeton, action } = corps
  if (typeof jeton !== 'string' || !jeton || jeton.length > JETON_MAX) return null
  if (action !== 'entrer' && action !== 'demander') return null
  return { jeton, action }
}

/** Ce que la base répond à « entrer » (fonction SQL hb_compte_nextar_entrer, supabase/087). */
export type Entree = { statut: 'ok'; user_id: string; email: string } | { statut: 'pas_acces'; demande_envoyee: boolean }

/** Accès à la base et au service des comptes de la pile club (index.ts ; faux dans le test). */
export interface Base {
  entrer(c: Compte): Promise<Entree>
  demander(c: Compte): Promise<'demande_envoyee' | 'deja_acces'>
  /** Session de la base hand pour ce compte (lien magique créé puis vérifié côté serveur) ; null : refusée. */
  ouvrirSession(email: string): Promise<{ access_token: string; refresh_token: string } | null>
  /** Vérification en ligne (service des comptes, GET /user). */
  confirmer?: Confirmer
  /** Preuve de la boîte mail (base du serveur des comptes, hb_compte_preuve). Absente : personne n'entre. */
  prouver?: Prouver
}

export type Reponse = { status: number; body: Record<string, unknown> }

/** Une demande complète : jeton vérifié, puis entrer ou demander. `maintenant` : secondes Unix. */
export async function traiter(corps: unknown, r: Reglages | null, base: Base, maintenant: number): Promise<Reponse> {
  const d = lireDemande(corps)
  if (!d) return { status: 400, body: { error: 'demande' } }
  if (!r) return { status: 503, body: { error: 'non_configure' } }
  const v = await verifierJeton(d.jeton, r, maintenant, base.confirmer)
  if (!v.ok && v.raison === 'injoignable') return { status: 502, body: { error: 'comptes' } }
  if (!v.ok) return { status: 401, body: { error: 'jeton', raison: v.raison } }
  // Preuve de la boîte mail AVANT tout rattachement ou demande.
  const p = base.prouver ? await base.prouver(r.preuve, d.jeton) : 'injoignable'
  if (p === 'injoignable') return { status: 502, body: { error: 'comptes' } }
  const subPreuve = p.sub.trim().toLowerCase()
  if (subPreuve && subPreuve !== v.compte.sub) return { status: 401, body: { error: 'jeton', raison: 'signature' } }
  if (!subPreuve || !PREUVES_BOITE.includes(p.preuve)) return { status: 403, body: { error: 'preuve_requise' } }
  const responsable = r.responsable ? { responsable: r.responsable } : {}
  if (d.action === 'demander') {
    const s = await base.demander(v.compte)
    return { status: 200, body: s === 'deja_acces' ? { statut: 'deja_acces' } : { statut: 'demande_envoyee', ...responsable } }
  }
  const e = await base.entrer(v.compte)
  if (e.statut === 'pas_acces') return { status: 200, body: { statut: 'pas_acces', demande_envoyee: !!e.demande_envoyee, ...responsable } }
  const s = await base.ouvrirSession(e.email)
  if (!s) return { status: 502, body: { error: 'session' } }
  return { status: 200, body: { statut: 'ok', access_token: s.access_token, refresh_token: s.refresh_token } }
}
