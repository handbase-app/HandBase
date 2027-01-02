/*
 * PORTE NEXTAR : « une seule connexion pour toute la suite » (maquette 59, 15/12/2026). JS sans framework, aucune dépendance
 * hors noyau.js. Se réutilise PAR COPIE, comme le reste du dossier.
 *
 * Pour une appli de la suite qui a SA PROPRE ADRESSE (Training, Mes matchs, Studio…). Au lieu de montrer son écran de
 * connexion, elle envoie la personne à la porte : le serveur des comptes (GoTrue, serveur OAuth 2.1, déjà en service pour
 * le connecteur Claude) et la page de passage de l'appli Nextar, à l'adresse du serveur des comptes. La personne y est
 * déjà connectée (ou s'y connecte UNE fois, par Google, Apple ou code par e-mail) et revient connectée, sans rien toucher.
 *
 * Contrat (le même pour toutes les applis) :
 *  1. départ : GET <auth>/oauth/authorize?response_type=code&client_id=<id de l'appli>&redirect_uri=<retour>
 *              &code_challenge=<S256>&code_challenge_method=S256&state=np.<aléa>
 *     (<retour> : adresse EXACTE inscrite pour l'appli sur le serveur des comptes ; aucune clé « apikey » à donner) ;
 *  2. le serveur renvoie vers <site>/oauth/consent?authorization_id=… : la page de passage (appli Nextar) approuve toute
 *     seule une appli de la suite, et renvoie vers <retour>?code=…&state=np.… (ou ?error=access_denied&state=…) ;
 *  3. retour : POST <auth>/oauth/token (formulaire) grant_type=authorization_code, code, redirect_uri, client_id,
 *     code_verifier → { access_token, refresh_token, expires_in } : le jeton d'accès du compte Nextar (le même « sub » que
 *     partout), que l'appli remet à son serveur comme avant (POST …/connexion {jeton}).
 * L'état (« state ») commence par « np. » : l'appli reconnaît SON retour de la porte, sans le confondre avec un retour de
 * Google / Apple (noyau.js : nextar_retour=…). Le départ (état + vérificateur PKCE) vit 15 minutes dans le stockage.
 */
import { creerPkce, ErreurCompte } from './noyau.js'

const CLE_DEPART = 'nextar-porte.depart'
/** Durée de vie d'un départ vers la porte (ms). */
export const DUREE_DEPART_MS = 15 * 60_000
/** Préfixe de l'état : reconnaît un retour de la porte. */
export const PREFIXE_ETAT = 'np.'
/** Paramètres que le retour de la porte pose dans l'adresse. */
const PARAMS_RETOUR = ['code', 'state', 'error', 'error_description', 'error_uri', 'iss']

const b64url = (octets) => {
  let s = ''
  for (const o of octets) s += String.fromCharCode(o)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Retour de la porte lu dans une adresse (sans rien changer) : null si ce n'en est pas un. */
export function lireRetourPorte(adresse) {
  let u
  try {
    u = new URL(adresse)
  } catch {
    return null
  }
  const etat = u.searchParams.get('state') || ''
  if (!etat.startsWith(PREFIXE_ETAT)) return null
  const erreur = u.searchParams.get('error')
  if (erreur) return { genre: 'erreur', etat, erreur, description: u.searchParams.get('error_description') || '' }
  const code = u.searchParams.get('code')
  return code ? { genre: 'code', etat, code } : null
}

/** L'adresse sans les paramètres du retour de la porte. */
export function adresseSansRetourPorte(adresse) {
  const u = new URL(adresse)
  for (const k of PARAMS_RETOUR) u.searchParams.delete(k)
  return u.toString()
}

/** Lit le retour de la porte dans la barre d'adresse, puis l'efface. À appeler UNE fois, tôt au chargement. */
export function prendreRetourPorte(fenetre = globalThis.window) {
  if (!fenetre?.location) return null
  const r = lireRetourPorte(fenetre.location.href)
  if (r) fenetre.history?.replaceState?.(fenetre.history.state, '', adresseSansRetourPorte(fenetre.location.href))
  return r
}

/** Phrase à afficher pour une erreur de la porte (tutoiement). Les autres genres : texteErreur de noyau.js. */
export function texteErreurPorte(genre) {
  switch (genre) {
    case 'porte_refus':
      return 'Connexion annulée.'
    case 'porte_appli_inconnue':
      return 'Cette appli n’est pas encore inscrite sur le serveur des comptes Nextar.'
    case 'retour_perime':
      return 'La connexion a pris trop de temps, ou a été finie dans un autre navigateur : recommence.'
    case 'reseau':
      return 'Pas de connexion internet : réessaie une fois en ligne.'
    default:
      return 'Le serveur des comptes ne répond pas comme prévu : réessaie dans un moment.'
  }
}

/**
 * Porte d'une appli. `auth` : adresse du serveur des comptes (https://…/auth/v1). `client` : identifiant de l'appli sur ce
 * serveur. `retour` : adresse de retour EXACTE inscrite pour l'appli (sans paramètre). `stockage` : localStorage par
 * défaut (le retour peut arriver dans un autre onglet du même navigateur).
 */
export function creerPorte({
  auth = '',
  client = '',
  retour = '',
  stockage = globalThis.localStorage,
  fetch: f = (...a) => globalThis.fetch(...a),
  maintenant = () => Date.now(),
  aleatoire = (t) => crypto.getRandomValues(t),
} = {}) {
  const A = String(auth).replace(/\/+$/, '')

  const lire = () => {
    try {
      return JSON.parse(stockage?.getItem(CLE_DEPART) ?? 'null')
    } catch {
      return null
    }
  }
  const ecrire = (v) => {
    try {
      if (v == null) stockage?.removeItem(CLE_DEPART)
      else stockage?.setItem(CLE_DEPART, JSON.stringify(v))
    } catch {
      /* stockage plein ou interdit : le retour dira « recommence » */
    }
  }
  const enCours = () => {
    const d = lire()
    return d && d.etat && d.verificateur && maintenant() - (d.a || 0) < DUREE_DEPART_MS ? d : null
  }

  return {
    /** La porte est réglée pour cette appli (sinon : garder l'écran de connexion d'avant). */
    active: Boolean(A && client && retour),

    /**
     * Adresse où envoyer la personne (location.assign). `apres` : ce que l'appli veut retrouver au retour (ex. « #/seances »),
     * gardé ici, jamais envoyé au serveur.
     */
    async adresseDepart({ apres = '' } = {}) {
      const { verificateur, defi } = await creerPkce(aleatoire)
      const etat = PREFIXE_ETAT + b64url(aleatoire(new Uint8Array(16)))
      ecrire({ etat, verificateur, apres: String(apres || ''), a: maintenant() })
      const q = new URLSearchParams({
        response_type: 'code',
        client_id: client,
        redirect_uri: retour,
        code_challenge: defi,
        code_challenge_method: 'S256',
        state: etat,
      })
      return `${A}/oauth/authorize?${q}`
    },

    /** Un départ attend son retour (moins de 15 minutes). */
    departEnCours: () => Boolean(enCours()),

    oublier: () => ecrire(null),

    /**
     * Retour de la porte (lireRetourPorte / prendreRetourPorte) → { session: { access_token, … }, apres }.
     * Refus de la personne : ErreurCompte « porte_refus » ; retour qui n'est pas celui du départ gardé : « retour_perime ».
     */
    async echanger(retourLu) {
      const d = enCours()
      ecrire(null)
      if (!retourLu || !d || retourLu.etat !== d.etat) throw new ErreurCompte('retour_perime', { message: 'départ vers la porte absent ou différent' })
      if (retourLu.genre === 'erreur') {
        const refus = retourLu.erreur === 'access_denied'
        const inconnue = retourLu.erreur === 'invalid_client' || retourLu.erreur === 'unauthorized_client'
        throw new ErreurCompte(refus ? 'porte_refus' : inconnue ? 'porte_appli_inconnue' : 'serveur', { codeServeur: retourLu.erreur, message: retourLu.description })
      }
      const corps = new URLSearchParams({
        grant_type: 'authorization_code',
        code: retourLu.code,
        redirect_uri: retour,
        client_id: client,
        code_verifier: d.verificateur,
      })
      let r
      try {
        r = await f(`${A}/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: corps.toString() })
      } catch (e) {
        throw new ErreurCompte('reseau', { codeServeur: 'reseau', message: String(e?.message || e) })
      }
      const texte = await r.text()
      let j = null
      try {
        j = texte ? JSON.parse(texte) : null
      } catch {
        j = null
      }
      if (!r.ok || !j?.access_token) {
        const code = j?.error_code || j?.error || ''
        const perime = code === 'invalid_grant' || /expired|already used|code verifier/i.test(String(j?.error_description || j?.msg || ''))
        throw new ErreurCompte(perime ? 'retour_perime' : code === 'invalid_client' ? 'porte_appli_inconnue' : 'serveur', {
          codeServeur: code,
          statut: r.status,
          message: j?.error_description || j?.msg || texte.slice(0, 200),
        })
      }
      return { session: j, apres: d.apres || '' }
    },
  }
}
