/*
 * COMPTE NEXTAR : noyau commun à toutes les applis de la suite (JS sans framework, aucune dépendance).
 *
 * Un seul compte pour une personne, plusieurs façons de s'y connecter, reliées : Google, Apple, code par e-mail (et le mot
 * de passe des anciens comptes). Serveur : GoTrue v2.197 (Supabase auto-hébergé, pile hand du serveur maison).
 *
 * Ce dossier (partage/compte-nextar/) se réutilise PAR COPIE : noyau.js + parcours.js + ecran.js + compte-nextar.css (et
 * les .d.ts pour TypeScript). Rien d'autre à installer. Une page simple : <link rel="stylesheet" href="compte-nextar.css">
 * puis <script type="module"> import { monterConnexion } from './ecran.js' … </script>.
 *
 * Contrat avec le serveur (le même pour Nextar Live, MyMove, Studio, Training) :
 *  - Google / Apple : GET <auth>/authorize?provider=google|apple&redirect_to=<retour>&code_challenge=<S256>&code_challenge_method=s256,
 *    retour sur <retour>?code=… (ou ?error=…&error_code=…), puis POST <auth>/token?grant_type=pkce {auth_code, code_verifier}.
 *    <retour> porte « nextar_retour=connexion|relier » : l'appli reconnaît son retour (et supabase-js le laisse passer).
 *  - e-mail : POST <auth>/otp {email, create_user:false} ; adresse inconnue → 422 otp_disabled → question « Tu as déjà un
 *    compte Nextar ? » ; puis POST <auth>/verify {type:"email", email, token:<6 chiffres>} → session.
 *    Le bouton du mail ouvre <retour>#nextar_jeton=<token_hash>&nextar_type=email → POST <auth>/verify {type:"email",
 *    token_hash} : marche sur n'importe quel appareil (pas de PKCE pour l'e-mail, le code reste la voie sûre).
 *  - relier : GET <auth>/user/identities/authorize?provider=…&skip_http_redirect=true (Bearer) → {url} ; même retour.
 *  - retirer : DELETE <auth>/user/identities/<identity_id> (le serveur refuse le dernier : single_identity_not_deletable).
 *  - adresse : PUT <auth>/user {email} puis POST <auth>/verify {type:"email_change", email, token}.
 *  - compte créé par erreur (Google / Apple inconnu, inscription ouverte, la personne dit « j'ai déjà un compte ») :
 *    POST <rest>/rpc/hb_abandonner_compte_neuf (supabase/086_compte_neuf.sql), puis connexion par l'ancien moyen et liaison.
 * Noms des identités : « google », « apple », « email ». Durée d'un code : 10 min (GOTRUE_MAILER_OTP_EXP=600).
 */

/** Durée de validité d'un code (s) : GOTRUE_MAILER_OTP_EXP du serveur. */
export const DUREE_CODE_S = 600
/** Essais de code avant d'en exiger un nouveau (en plus de la limite par adresse IP du serveur). */
export const ESSAIS_MAX = 5
/** Délai avant de pouvoir redemander un code (s) : GOTRUE_SMTP_MAX_FREQUENCY du serveur. */
export const DELAI_RENVOI_S = 60
/** Délai pendant lequel un « moyen à relier » attend la connexion par l'ancien moyen (ms). */
export const DUREE_A_RELIER_MS = 30 * 60_000
/** Un compte Google / Apple créé il y a moins de 10 min, sans autre moyen, est « neuf » (question posée). */
export const DUREE_COMPTE_NEUF_MS = 10 * 60_000

export const FOURNISSEURS = ['google', 'apple']
export const NOM_MOYEN = { google: 'Google', apple: 'Apple', email: 'e-mail' }

const CLE = 'nextar-compte.'
const CLE_PKCE = CLE + 'pkce'
const CLE_A_RELIER = CLE + 'a-relier'
const CLE_RESULTAT = CLE + 'resultat'
const CLE_GARDE = CLE + 'neuf-garde.'

/** Adresse masquée par Apple (« Masquer mon adresse e-mail »). */
export const estAdresseMasquee = (email) => /@privaterelay\.appleid\.com$/i.test(String(email || ''))

// ---------------------------------------------------------------------------------------------------------------------
// Erreurs
// ---------------------------------------------------------------------------------------------------------------------

/** Erreur d'une opération de compte : `genre` dit quoi afficher (texteErreur), le reste sert au journal. */
export class ErreurCompte extends Error {
  constructor(genre, { codeServeur = '', statut = 0, message = '' } = {}) {
    super(message || genre)
    this.name = 'ErreurCompte'
    this.genre = genre
    this.codeServeur = codeServeur
    this.statut = statut
  }
}

/**
 * Genre d'une erreur du serveur. `contexte` : `{ operation, envoyeA, maintenant }` (operation : 'otp', 'verify',
 * 'pkce', 'lier', 'retirer', 'adresse', 'mdp', 'retour'), envoyeA : instant (ms) de l'envoi du code.
 */
export function genreErreur({ statut = 0, code = '', message = '' } = {}, contexte = {}) {
  const m = String(message || '')
  const op = contexte.operation || ''
  if (code === 'reseau') return 'reseau'
  if (/temp_password_expired/.test(m)) return 'provisoire_expire'
  if (statut === 429 || code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit') {
    if (code === 'over_email_send_rate_limit' || op === 'otp' || op === 'adresse') return 'trop_envois'
    return 'trop_essais'
  }
  switch (code) {
    case 'otp_expired': {
      // Le serveur dit la même chose pour un code faux et un code expiré : on tranche avec l'heure d'envoi.
      const age = contexte.envoyeA ? (contexte.maintenant ?? Date.now()) - contexte.envoyeA : 0
      return op === 'lien' ? 'lien_perime' : age > DUREE_CODE_S * 1000 ? 'code_expire' : 'code_faux'
    }
    case 'otp_disabled':
    case 'signup_disabled':
      return 'compte_inconnu'
    case 'identity_already_exists':
      return /another user/i.test(m) ? 'deja_relie_ailleurs' : 'deja_relie'
    case 'email_exists':
    case 'user_already_exists':
      return 'adresse_prise'
    case 'single_identity_not_deletable':
      return 'dernier_moyen'
    case 'manual_linking_disabled':
      return 'liaison_fermee'
    case 'provider_disabled':
    case 'oauth_provider_not_supported':
    case 'email_provider_disabled':
      return 'fournisseur_indisponible'
    case 'provider_email_needs_verification':
      return 'email_non_verifie'
    case 'bad_code_verifier':
    case 'flow_state_not_found':
    case 'flow_state_expired':
    case 'flow_state_already_used':
    case 'bad_oauth_state':
    case 'bad_oauth_callback':
      return 'retour_perime'
    case 'invalid_credentials':
      return 'mot_de_passe'
    case 'email_address_invalid':
      return 'adresse_invalide'
    case 'user_banned':
      return 'bloque'
    case 'user_cancelled_authorize':
    case 'user_cancelled':
      return 'annule'
    case 'identity_not_found':
      return 'deja_retire'
  }
  if (code === 'validation_failed' && /provider/i.test(m)) return 'fournisseur_indisponible'
  if (code === 'validation_failed' && /email/i.test(m)) return 'adresse_invalide'
  if (code === 'access_denied') return 'annule' // le fournisseur a refusé ou la personne a fermé sa fenêtre
  if (op === 'mdp' && statut === 400) return 'mot_de_passe'
  return 'serveur'
}

const nom = (moyen) => NOM_MOYEN[moyen] || moyen || ''

/** Phrase à afficher (tutoiement, comme les pages publiques de la suite). `moyen` : google, apple ou email. */
export function texteErreur(genre, { moyen = '' } = {}) {
  const n = nom(moyen)
  switch (genre) {
    case 'code_faux':
      return 'Code incorrect. Vérifie les 6 chiffres du dernier mail reçu.'
    case 'code_expire':
      return 'Ce code a expiré (10 minutes) : demande un nouveau code.'
    case 'lien_perime':
      return 'Ce lien a expiré ou a déjà servi : demande un nouveau code.'
    case 'trop_essais':
      return 'Trop d’essais : demande un nouveau code.'
    case 'trop_envois':
      return 'Trop de codes demandés : attends une minute avant d’en redemander un.'
    case 'compte_inconnu':
      return moyen === 'email' ? 'Aucun compte Nextar avec cette adresse.' : `Aucun compte Nextar n’est relié à ce compte ${n}.`
    case 'inscription_fermee':
      return 'Pour avoir un compte Nextar, demande un accès à un administrateur de ton club.'
    case 'annule':
      return n ? `Connexion avec ${n} annulée.` : 'Connexion annulée.'
    case 'deja_relie_ailleurs':
      return `Ce compte ${n} est déjà relié à un autre compte Nextar. Connecte-toi avec lui, ou retire-le de l’autre compte d’abord.`
    case 'deja_relie':
      return `Ce compte ${n} est déjà relié à ton compte.`
    case 'adresse_prise':
      return 'Cette adresse est déjà celle d’un autre compte Nextar. Si les deux comptes sont à toi, demande à un administrateur de les réunir.'
    case 'dernier_moyen':
      return 'C’est ta seule façon de te connecter : ajoutes-en une autre avant de la retirer.'
    case 'deja_retire':
      return 'Ce moyen n’est déjà plus relié à ton compte.'
    case 'fournisseur_indisponible':
      return n ? `La connexion avec ${n} n’est pas encore ouverte.` : 'Cette façon de se connecter n’est pas encore ouverte.'
    case 'liaison_fermee':
      return 'Relier un autre moyen n’est pas encore ouvert sur ce serveur.'
    case 'email_non_verifie':
      return `Ton adresse n’est pas vérifiée chez ${n} : vérifie-la chez ${n}, puis réessaie.`
    case 'retour_perime':
      return 'La connexion a pris trop de temps, ou a été finie dans un autre navigateur : recommence.'
    case 'mot_de_passe':
      return 'E-mail ou mot de passe incorrect.'
    case 'provisoire_expire':
      return 'Ce mot de passe provisoire a expiré (24 h) : demande un nouvel accès à un administrateur.'
    case 'adresse_invalide':
      return 'Cette adresse e-mail n’est pas valable.'
    case 'reseau':
      return 'Pas de connexion internet : réessaie une fois en ligne.'
    case 'bloque':
      return 'Ce compte est bloqué : contacte un administrateur.'
    case 'abandon_impossible':
      return 'Impossible d’annuler le compte qui vient d’être créé : connecte-toi avec lui, puis demande à un administrateur de réunir les deux comptes.'
    default:
      return 'Le serveur des comptes ne répond pas comme prévu : réessaie dans un moment.'
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Petits outils
// ---------------------------------------------------------------------------------------------------------------------

const b64url = (octets) => {
  let s = ''
  for (const o of octets) s += String.fromCharCode(o)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Vérificateur PKCE (RFC 7636 : 43 à 128 caractères) et son défi S256. */
export async function creerPkce(aleatoire = (t) => crypto.getRandomValues(t)) {
  const verificateur = b64url(aleatoire(new Uint8Array(48)))
  const empreinte = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificateur))
  return { verificateur, defi: b64url(new Uint8Array(empreinte)) }
}

/** Adresse e-mail plausible (le serveur tranche). */
export const adresseValable = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim())

/** Code à 6 chiffres : garde les chiffres seulement (collé depuis le mail avec espaces, etc.). */
export const nettoyerCode = (texte) => String(texte || '').replace(/\D/g, '').slice(0, 6)

/** Les moyens de connexion d'un utilisateur GoTrue : identités Google / Apple, et l'adresse du compte. */
export function moyensDe(user) {
  const ids = Array.isArray(user?.identities) ? user.identities : []
  const fournisseurs = ids
    .filter((i) => i.provider !== 'email')
    .map((i) => ({
      moyen: i.provider,
      id: i.identity_id || i.id,
      email: i.identity_data?.email || i.email || '',
    }))
  const email = String(user?.email || '')
  return {
    fournisseurs,
    /** Adresse du compte (codes par e-mail) ; masquée : adresse de relais d'Apple. */
    email,
    emailMasque: estAdresseMasquee(email),
    /** Nombre d'identités : le serveur refuse de retirer la dernière. */
    identites: ids.length,
  }
}

/**
 * Compte Google / Apple qui vient d'être créé par cette connexion (aucun autre moyen) : on demande « Tu as déjà un compte
 * Nextar ? » avant de le garder.
 */
export function estCompteNeuf(user, maintenant = Date.now()) {
  const ids = Array.isArray(user?.identities) ? user.identities : []
  if (ids.length !== 1 || !FOURNISSEURS.includes(ids[0].provider)) return false
  const cree = Date.parse(user.created_at || '')
  if (!Number.isFinite(cree) || maintenant - cree > DUREE_COMPTE_NEUF_MS) return false
  const derniere = Date.parse(user.last_sign_in_at || user.created_at)
  return !Number.isFinite(derniere) || Math.abs(derniere - cree) < 2 * 60_000
}

/** Paramètres de retour posés par cette appli ou par le serveur, lus dans une adresse (sans rien changer). */
export function lireRetour(adresse) {
  let u
  try {
    u = new URL(adresse)
  } catch {
    return null
  }
  const h = new URLSearchParams(u.hash.replace(/^#/, ''))
  if (h.get('nextar_jeton')) return { genre: 'lien', jeton: h.get('nextar_jeton'), type: h.get('nextar_type') || 'email' }
  const mode = u.searchParams.get('nextar_retour')
  if (!mode) return null
  const erreur = u.searchParams.get('error') || h.get('error')
  if (erreur)
    return {
      genre: 'erreur',
      mode,
      erreur,
      code: u.searchParams.get('error_code') || h.get('error_code') || '',
      description: u.searchParams.get('error_description') || h.get('error_description') || '',
    }
  const code = u.searchParams.get('code')
  if (code) return { genre: 'code', mode, code }
  return null
}

/** L'adresse sans les paramètres de retour (à remettre dans la barre d'adresse). */
export function adresseSansRetour(adresse) {
  const u = new URL(adresse)
  for (const k of ['nextar_retour', 'code', 'error', 'error_code', 'error_description', 'state', 'sb']) u.searchParams.delete(k)
  const h = new URLSearchParams(u.hash.replace(/^#/, ''))
  const garde = [...h.keys()].some((k) => !['nextar_jeton', 'nextar_type', 'error', 'error_code', 'error_description', 'sb'].includes(k))
  u.hash = garde ? u.hash : ''
  return u.toString()
}

/**
 * Lit le retour dans la barre d'adresse du navigateur, puis l'efface (rien ne reste dans l'historique ni dans un
 * favori). À appeler UNE fois, tôt au chargement.
 */
export function prendreRetour(fenetre = globalThis.window) {
  if (!fenetre?.location) return null
  const r = lireRetour(fenetre.location.href)
  if (r) fenetre.history?.replaceState?.(fenetre.history.state, '', adresseSansRetour(fenetre.location.href))
  return r
}

/** Adresse de retour d'une appli : `base` (ex. https://…/ ) + nextar_retour=<mode>. */
export function adresseRetour(base, mode = 'connexion') {
  const u = new URL(base)
  u.searchParams.set('nextar_retour', mode)
  u.hash = ''
  return u.toString()
}

// ---------------------------------------------------------------------------------------------------------------------
// Client du serveur des comptes
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Client GoTrue minimal (fetch). `adresse` : racine Supabase (https://…), d'où <adresse>/auth/v1 et <adresse>/rest/v1 ;
 * `auth` / `rest` pour les donner à part. `cle` : clé publique (anon), en-tête apikey. `stockage` : localStorage par défaut
 * (vérificateur PKCE, moyen à relier). Aucune session n'est gardée ici : l'appli reçoit la session et la range à sa façon.
 */
export function creerClient({
  adresse = '',
  auth = '',
  rest = '',
  cle = '',
  stockage = globalThis.localStorage,
  fetch: f = (...a) => globalThis.fetch(...a),
  maintenant = () => Date.now(),
  aleatoire,
} = {}) {
  const racine = String(adresse).replace(/\/+$/, '')
  const A = (auth || racine + '/auth/v1').replace(/\/+$/, '')
  const R = (rest || racine + '/rest/v1').replace(/\/+$/, '')

  const lire = (k) => {
    try {
      return JSON.parse(stockage?.getItem(k) ?? 'null')
    } catch {
      return null
    }
  }
  const ecrire = (k, v) => {
    try {
      if (v == null) stockage?.removeItem(k)
      else stockage?.setItem(k, JSON.stringify(v))
    } catch {
      /* stockage plein ou interdit : la suite du parcours le dira */
    }
  }

  async function appel(methode, url, { corps, jeton, contexte = {} } = {}) {
    const entetes = { 'content-type': 'application/json', 'x-client-info': 'compte-nextar/1' }
    if (cle) entetes.apikey = cle
    if (jeton || cle) entetes.authorization = `Bearer ${jeton || cle}`
    let r
    try {
      r = await f(url, { method: methode, headers: entetes, body: corps === undefined ? undefined : JSON.stringify(corps) })
    } catch (e) {
      throw new ErreurCompte('reseau', { codeServeur: 'reseau', message: String(e?.message || e) })
    }
    const texte = await r.text()
    let d = null
    try {
      d = texte ? JSON.parse(texte) : null
    } catch {
      d = null
    }
    if (!r.ok) {
      const code = d?.error_code || d?.code_erreur || (typeof d?.code === 'string' ? d.code : '') || d?.error || ''
      const message = d?.msg || d?.message || d?.error_description || texte.slice(0, 200)
      const genre = genreErreur({ statut: r.status, code, message }, { ...contexte, maintenant: maintenant() })
      throw new ErreurCompte(genre, { codeServeur: code, statut: r.status, message })
    }
    return d
  }

  const session = (d) => {
    if (!d?.access_token || !d?.refresh_token) throw new ErreurCompte('serveur', { message: 'réponse sans session' })
    return d
  }

  const avecRetour = (url, retour) => (retour ? `${url}${url.includes('?') ? '&' : '?'}redirect_to=${encodeURIComponent(retour)}` : url)

  return {
    adresseAuth: A,
    adresseRest: R,

    /** Moyens ouverts sur le serveur et inscription ouverte ou non (GET /settings). */
    async reglages() {
      const d = await appel('GET', `${A}/settings`)
      const ext = d?.external || {}
      return { google: !!ext.google, apple: !!ext.apple, email: ext.email !== false, inscriptionOuverte: d?.disable_signup === false }
    },

    /** Envoie un code (et le lien) à `email`. `creer` : créer le compte si l'adresse est inconnue. */
    async envoyerCode(email, { creer = false, retour = '' } = {}) {
      await appel('POST', avecRetour(`${A}/otp`, retour), { corps: { email: String(email).trim(), create_user: !!creer }, contexte: { operation: 'otp' } })
      return { envoyeA: maintenant() }
    },

    /** Vérifie le code reçu par e-mail (6 chiffres) : session. */
    async verifierCode(email, code, { envoyeA = 0 } = {}) {
      return session(
        await appel('POST', `${A}/verify`, { corps: { type: 'email', email: String(email).trim(), token: nettoyerCode(code) }, contexte: { operation: 'verify', envoyeA } }),
      )
    },

    /** Vérifie le lien du mail (#nextar_jeton=…) : session, sur n'importe quel appareil. */
    async verifierJeton(jeton, type = 'email') {
      return session(await appel('POST', `${A}/verify`, { corps: { type, token_hash: jeton }, contexte: { operation: 'lien' } }))
    },

    /** Connexion par mot de passe (anciens comptes). */
    async motDePasse(email, mdp) {
      return session(await appel('POST', `${A}/token?grant_type=password`, { corps: { email: String(email).trim(), password: mdp }, contexte: { operation: 'mdp' } }))
    },

    /** Adresse où envoyer la personne pour se connecter avec Google / Apple (le vérificateur PKCE est gardé ici). */
    async adresseFournisseur(fournisseur, { retour }) {
      const { verificateur, defi } = await creerPkce(aleatoire)
      ecrire(CLE_PKCE, { verificateur, fournisseur, mode: 'connexion', a: maintenant() })
      const q = new URLSearchParams({ provider: fournisseur, redirect_to: retour, code_challenge: defi, code_challenge_method: 's256' })
      return `${A}/authorize?${q}`
    },

    /** Adresse où envoyer la personne CONNECTÉE pour relier Google / Apple à son compte. */
    async adresseLiaison(jeton, fournisseur, { retour }) {
      const { verificateur, defi } = await creerPkce(aleatoire)
      const q = new URLSearchParams({ provider: fournisseur, redirect_to: retour, code_challenge: defi, code_challenge_method: 's256', skip_http_redirect: 'true' })
      const d = await appel('GET', `${A}/user/identities/authorize?${q}`, { jeton, contexte: { operation: 'lier' } })
      if (!d?.url) throw new ErreurCompte('serveur', { message: 'adresse de liaison absente' })
      ecrire(CLE_PKCE, { verificateur, fournisseur, mode: 'relier', a: maintenant() })
      return d.url
    },

    /** Ce qui a été lancé avant de partir chez le fournisseur (ou null). */
    pkceEnCours() {
      const p = lire(CLE_PKCE)
      return p && maintenant() - (p.a || 0) < 30 * 60_000 ? p : null
    },

    /** Retour du fournisseur (?code=…) : session. */
    async echangerCode(code) {
      const p = lire(CLE_PKCE)
      ecrire(CLE_PKCE, null)
      if (!p?.verificateur) throw new ErreurCompte('retour_perime', { message: 'vérificateur PKCE absent' })
      const s = session(
        await appel('POST', `${A}/token?grant_type=pkce`, { corps: { auth_code: code, code_verifier: p.verificateur }, contexte: { operation: 'pkce' } }),
      )
      return { session: s, fournisseur: p.fournisseur, mode: p.mode }
    },

    oublierPkce: () => ecrire(CLE_PKCE, null),

    /** Utilisateur à jour (identités comprises). */
    utilisateur: (jeton) => appel('GET', `${A}/user`, { jeton }),

    /** Retire Google ou Apple du compte (le serveur refuse le dernier moyen). */
    async retirer(jeton, idIdentite) {
      await appel('DELETE', `${A}/user/identities/${encodeURIComponent(idIdentite)}`, { jeton, contexte: { operation: 'retirer' } })
    },

    /** Demande à mettre `email` comme adresse du compte : un code part à cette adresse. */
    async changerAdresse(jeton, email, { retour = '' } = {}) {
      await appel('PUT', avecRetour(`${A}/user`, retour), { jeton, corps: { email: String(email).trim() }, contexte: { operation: 'adresse' } })
      return { envoyeA: maintenant() }
    },

    /** Vérifie le code envoyé à la nouvelle adresse : session (adresse changée). */
    async verifierAdresse(email, code, { envoyeA = 0 } = {}) {
      return session(
        await appel('POST', `${A}/verify`, { corps: { type: 'email_change', email: String(email).trim(), token: nettoyerCode(code) }, contexte: { operation: 'verify', envoyeA } }),
      )
    },

    /** Efface le compte Google / Apple qui vient d'être créé par erreur (supabase/086_compte_neuf.sql). */
    async abandonnerCompteNeuf(jeton) {
      try {
        const ok = await appel('POST', `${R}/rpc/hb_abandonner_compte_neuf`, { jeton, corps: {} })
        if (ok !== true) throw new ErreurCompte('abandon_impossible')
      } catch (e) {
        throw e?.genre === 'reseau' ? e : new ErreurCompte('abandon_impossible', { codeServeur: e?.codeServeur, statut: e?.statut, message: e?.message })
      }
      try {
        await appel('POST', `${A}/logout?scope=local`, { jeton })
      } catch {
        /* compte effacé : ses sessions aussi */
      }
    },

    /** Moyen à relier après la connexion par l'ancien moyen ({ moyen, email? }), ou null. */
    aRelier() {
      const v = lire(CLE_A_RELIER)
      return v && maintenant() - (v.a || 0) < DUREE_A_RELIER_MS ? v : null
    },
    poserARelier: (v) => ecrire(CLE_A_RELIER, v ? { ...v, a: maintenant() } : null),

    /** Message laissé pour l'écran suivant (après un aller-retour chez un fournisseur), lu une fois. */
    prendreResultat() {
      const v = lire(CLE_RESULTAT)
      ecrire(CLE_RESULTAT, null)
      return v && maintenant() - (v.a || 0) < 10 * 60_000 ? v : null
    },
    poserResultat: (v) => ecrire(CLE_RESULTAT, v ? { ...v, a: maintenant() } : null),

    /** Compte neuf gardé exprès (« Non, créer mon compte ») : la question n'est plus posée. */
    estGarde: (uid) => !!lire(CLE_GARDE + uid),
    garder: (uid) => ecrire(CLE_GARDE + uid, 1),
  }
}
