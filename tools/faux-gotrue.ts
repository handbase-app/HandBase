// Faux serveur des comptes (GoTrue v2.197) pour les tests du compte Nextar (tools/test-compte-nextar.ts). Il répond comme le
// vrai sur les points vérifiés le 11/12 contre un GoTrue v2.197.0 local (banc d'essai, docker) : codes d'erreur et statuts
// (otp_disabled 422, otp_expired 403 pour un code faux OU expiré, single_identity_not_deletable 422, email_exists 422,
// identity_already_exists 422, 429 au-delà des limites), liaison automatique par adresse vérifiée identique, liaison
// manuelle, inscription fermée (signup_disabled en retour de fournisseur), retour ?code=… (PKCE S256).
// Les fournisseurs (Google, Apple) sont simulés par passerChezFournisseur(). Rien n'est envoyé nulle part.
import { createHash, randomUUID } from 'node:crypto'

export interface Profil {
  sub: string
  email: string
  verifie?: boolean
  annule?: boolean
}
interface Identite {
  identity_id: string
  provider: string
  provider_id: string
  identity_data: { email: string; sub: string; email_verified?: boolean }
}
interface Utilisateur {
  id: string
  email: string
  confirme: boolean
  created_at: number
  last_sign_in_at: number
  identities: Identite[]
  password?: string
  email_change?: string
}
interface Code {
  code: string
  hash: string
  envoye: number
  type: 'email' | 'email_change'
  uid: string
  email: string
}
export interface Courrier {
  a: string
  code: string
  hash: string
  retour: string
  modele: 'connexion' | 'inscription' | 'adresse'
}

const s256 = (v: string) => createHash('sha256').update(v).digest('base64url')
const iso = (t: number) => new Date(t).toISOString()

export function creerFauxGoTrue(o: { maintenant: () => number; inscriptionOuverte?: boolean; google?: boolean; apple?: boolean; liaisonManuelle?: boolean; adresse?: string }) {
  const BASE = o.adresse ?? 'https://comptes.exemple.test'
  const reglages = { inscriptionOuverte: o.inscriptionOuverte ?? false, google: o.google ?? true, apple: o.apple ?? true, liaisonManuelle: o.liaisonManuelle ?? true }
  const users = new Map<string, Utilisateur>()
  const jetons = new Map<string, string>() // jeton d'accès → uid
  const codes: Code[] = []
  const flux = new Map<string, { defi: string; fournisseur: string; mode: 'connexion' | 'relier'; uid?: string; retour: string }>()
  const autorisations = new Map<string, { uid: string; defi: string; mode: string }>()
  const courriers: Courrier[] = []
  const dernierEnvoi = new Map<string, number>()
  let verifications: number[] = []
  const appels: string[] = []

  const rep = (statut: number, corps: unknown) => new Response(corps === undefined ? null : JSON.stringify(corps), { status: statut, headers: { 'content-type': 'application/json' } })
  const err = (statut: number, error_code: string, msg: string) => rep(statut, { code: statut, error_code, msg })

  const parEmail = (email: string) => [...users.values()].find((u) => u.email.toLowerCase() === email.toLowerCase())
  const vue = (u: Utilisateur) => ({
    id: u.id,
    email: u.email,
    created_at: iso(u.created_at),
    last_sign_in_at: iso(u.last_sign_in_at),
    identities: u.identities.map((i) => ({ ...i, id: i.provider_id, user_id: u.id })),
    app_metadata: { provider: u.identities[0]?.provider, providers: u.identities.map((i) => i.provider) },
    user_metadata: {},
  })
  function session(u: Utilisateur) {
    u.last_sign_in_at = o.maintenant()
    const access_token = 'acces-' + randomUUID()
    jetons.set(access_token, u.id)
    return { access_token, refresh_token: 'renouv-' + randomUUID(), token_type: 'bearer', expires_in: 3600, user: vue(u) }
  }
  function creer(email: string, confirme: boolean, ident?: Omit<Identite, 'identity_id'>): Utilisateur {
    const id = randomUUID()
    const t = o.maintenant()
    const u: Utilisateur = { id, email, confirme, created_at: t, last_sign_in_at: t, identities: [] }
    u.identities.push({ identity_id: randomUUID(), ...(ident ?? { provider: 'email', provider_id: id, identity_data: { email, sub: id } }) })
    users.set(id, u)
    return u
  }
  function envoyer(email: string, uid: string, type: Code['type'], modele: Courrier['modele'], retour: string): Response | null {
    const der = dernierEnvoi.get(email.toLowerCase()) ?? -Infinity
    if (o.maintenant() - der < 60_000) return err(429, 'over_email_send_rate_limit', 'For security purposes, you can only request this after 60 seconds.')
    dernierEnvoi.set(email.toLowerCase(), o.maintenant())
    for (let i = codes.length - 1; i >= 0; i--) if (codes[i].uid === uid && codes[i].type === type) codes.splice(i, 1) // un nouveau code remplace l'ancien
    const code = String(Math.floor(Math.random() * 1e6)).padStart(6, '0')
    const hash = createHash('sha224').update(email + code).digest('hex')
    codes.push({ code, hash, envoye: o.maintenant(), type, uid, email })
    courriers.push({ a: email, code, hash, retour, modele })
    return null
  }
  const utilisateurDe = (req: Request) => {
    const j = (req.headers.get('authorization') || '').replace(/^Bearer /, '')
    const uid = jetons.get(j)
    return uid ? users.get(uid) ?? null : null
  }

  async function traiter(req: Request): Promise<Response> {
    const u = new URL(req.url)
    const chemin = u.pathname
    appels.push(`${req.method} ${chemin}`)
    const corps = req.method === 'GET' || req.method === 'DELETE' ? {} : await req.json().catch(() => ({}))
    const retour = u.searchParams.get('redirect_to') ?? ''

    if (chemin === '/auth/v1/settings')
      return rep(200, { external: { google: reglages.google, apple: reglages.apple, email: true }, disable_signup: !reglages.inscriptionOuverte, mailer_autoconfirm: false })

    if (chemin === '/auth/v1/otp' && req.method === 'POST') {
      const email = String(corps.email || '').trim()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err(400, 'email_address_invalid', 'Email address is invalid')
      const user = parEmail(email)
      if (!user || !user.confirme) {
        if (!corps.create_user || !reglages.inscriptionOuverte) return err(422, 'otp_disabled', 'Signups not allowed for otp')
        const nu = user ?? creer(email, false)
        return envoyer(email, nu.id, 'email', 'inscription', retour) ?? rep(200, {})
      }
      return envoyer(email, user.id, 'email', 'connexion', retour) ?? rep(200, {})
    }

    if (chemin === '/auth/v1/verify' && req.method === 'POST') {
      verifications = verifications.filter((t) => o.maintenant() - t < 5 * 60_000)
      if (verifications.length >= 30) return err(429, 'over_request_rate_limit', 'Request rate limit reached')
      verifications.push(o.maintenant())
      const type = corps.type === 'email_change' ? 'email_change' : 'email'
      const i = codes.findIndex((c) =>
        c.type === type && (corps.token_hash ? c.hash === corps.token_hash : c.code === corps.token && c.email.toLowerCase() === String(corps.email || '').toLowerCase()),
      )
      if (i < 0 || o.maintenant() - codes[i].envoye > 600_000) return err(403, 'otp_expired', 'Token has expired or is invalid')
      const c = codes.splice(i, 1)[0]
      const user = users.get(c.uid)!
      if (type === 'email_change') {
        user.email = user.email_change!
        delete user.email_change
        const ide = user.identities.find((x) => x.provider === 'email')
        if (ide) ide.identity_data.email = user.email
      }
      user.confirme = true
      return rep(200, session(user))
    }

    if (chemin === '/auth/v1/token') {
      const g = u.searchParams.get('grant_type')
      if (g === 'password') {
        const user = parEmail(String(corps.email || ''))
        if (!user?.password || user.password !== corps.password) return err(400, 'invalid_credentials', 'Invalid login credentials')
        return rep(200, session(user))
      }
      if (g === 'pkce') {
        const a = autorisations.get(String(corps.auth_code))
        if (!a) return err(404, 'flow_state_not_found', 'invalid flow state, no valid flow state found')
        autorisations.delete(String(corps.auth_code))
        if (s256(String(corps.code_verifier)) !== a.defi) return err(403, 'bad_code_verifier', 'code challenge does not match previously saved code verifier')
        return rep(200, session(users.get(a.uid)!))
      }
      return err(400, 'validation_failed', 'unsupported_grant_type')
    }

    if (chemin === '/auth/v1/user') {
      const user = utilisateurDe(req)
      if (!user) return err(401, 'no_authorization', 'This endpoint requires a valid Bearer token')
      if (req.method === 'GET') return rep(200, vue(user))
      if (req.method === 'PUT') {
        const email = String(corps.email || '').trim()
        const autre = parEmail(email)
        if (autre && autre.id !== user.id) return err(422, 'email_exists', 'A user with this email address has already been registered')
        user.email_change = email
        return envoyer(email, user.id, 'email_change', 'adresse', retour) ?? rep(200, { ...vue(user), new_email: email })
      }
    }

    if (chemin === '/auth/v1/user/identities/authorize') {
      const user = utilisateurDe(req)
      if (!user) return err(401, 'no_authorization', 'This endpoint requires a valid Bearer token')
      if (!reglages.liaisonManuelle) return err(404, 'manual_linking_disabled', 'Manual linking is disabled')
      const f = u.searchParams.get('provider') || ''
      if (!(reglages as Record<string, unknown>)[f]) return err(400, 'validation_failed', `Unsupported provider: provider ${f} is not enabled`)
      const id = randomUUID()
      flux.set(id, { defi: u.searchParams.get('code_challenge') || '', fournisseur: f, mode: 'relier', uid: user.id, retour })
      return rep(200, { url: `https://fournisseur.test/${f}?flux=${id}` })
    }

    const m = chemin.match(/^\/auth\/v1\/user\/identities\/(.+)$/)
    if (m && req.method === 'DELETE') {
      const user = utilisateurDe(req)
      if (!user) return err(401, 'no_authorization', 'This endpoint requires a valid Bearer token')
      if (user.identities.length <= 1) return err(422, 'single_identity_not_deletable', 'User must have at least 1 identity after unlinking')
      const i = user.identities.findIndex((x) => x.identity_id === m[1])
      if (i < 0) return err(422, 'identity_not_found', "Identity doesn't exist")
      user.identities.splice(i, 1)
      return rep(204, undefined)
    }

    if (chemin === '/auth/v1/logout') return rep(204, undefined)

    if (chemin === '/rest/v1/rpc/hb_abandonner_compte_neuf') {
      const user = utilisateurDe(req)
      if (!user) return rep(401, { code: '42501', message: 'compte_inconnu' })
      const neuf = o.maintenant() - user.created_at < 15 * 60_000 && user.identities.length === 1 && user.identities[0].provider !== 'email'
      if (!neuf) return rep(400, { code: 'P0001', message: 'compte_pas_neuf' })
      users.delete(user.id)
      for (const [j, uid] of jetons) if (uid === user.id) jetons.delete(j)
      return rep(200, true)
    }
    return err(404, 'not_found', 'inconnu : ' + chemin)
  }

  /**
   * Le navigateur part à `url` (/authorize de connexion, ou adresse de liaison) ; le fournisseur répond pour `profil`.
   * Rend l'adresse de retour dans l'appli (avec ?code=… ou ?error=…), comme le ferait GoTrue après /callback.
   */
  function passerChezFournisseur(url: string, profil: Profil): string {
    const u = new URL(url)
    let f: { defi: string; fournisseur: string; mode: 'connexion' | 'relier'; uid?: string; retour: string }
    if (u.pathname === '/auth/v1/authorize') {
      f = { defi: u.searchParams.get('code_challenge') || '', fournisseur: u.searchParams.get('provider') || '', mode: 'connexion', retour: u.searchParams.get('redirect_to') || '' }
      if (!(reglages as Record<string, unknown>)[f.fournisseur]) throw new Error('fournisseur fermé')
    } else {
      f = flux.get(u.searchParams.get('flux') || '')!
      if (!f) throw new Error('flux inconnu')
    }
    const retour = new URL(f.retour)
    const erreur = (code: string, description: string, error = 'server_error') => {
      retour.searchParams.set('error', error)
      if (code) retour.searchParams.set('error_code', code)
      retour.searchParams.set('error_description', description)
      return retour.toString()
    }
    if (profil.annule) return erreur('', 'The user denied the request', 'access_denied')
    const existante = [...users.values()].find((x) => x.identities.some((i) => i.provider === f.fournisseur && i.provider_id === profil.sub))
    let user: Utilisateur
    if (f.mode === 'relier') {
      const cible = users.get(f.uid!)!
      if (existante) return erreur('identity_already_exists', existante.id === cible.id ? 'Identity is already linked' : 'Identity is already linked to another user', 'invalid_request')
      cible.identities.push({ identity_id: randomUUID(), provider: f.fournisseur, provider_id: profil.sub, identity_data: { email: profil.email, sub: profil.sub, email_verified: profil.verifie !== false } })
      user = cible
    } else if (existante) user = existante
    else {
      // Liaison automatique : même adresse vérifiée qu'un compte existant (réglage par défaut de GoTrue).
      const meme = profil.verifie !== false ? parEmail(profil.email) : undefined
      const ident = { provider: f.fournisseur, provider_id: profil.sub, identity_data: { email: profil.email, sub: profil.sub, email_verified: profil.verifie !== false } }
      if (meme) {
        meme.identities.push({ identity_id: randomUUID(), ...ident })
        user = meme
      } else {
        if (!reglages.inscriptionOuverte) return erreur('signup_disabled', 'Signups not allowed for this instance', 'access_denied')
        user = creer(profil.email, true, ident)
      }
    }
    const code = randomUUID()
    autorisations.set(code, { uid: user.id, defi: f.defi, mode: f.mode })
    retour.searchParams.set('code', code)
    return retour.toString()
  }

  const fetchFaux = (entree: string | URL | Request, init?: RequestInit) => traiter(new Request(String(entree instanceof Request ? entree.url : entree), init))
  return {
    adresse: BASE,
    fetch: fetchFaux,
    reglages,
    courriers,
    appels,
    users,
    passerChezFournisseur,
    /** Compte existant (créé par un administrateur : adresse confirmée, identité e-mail, mot de passe éventuel). */
    compte(email: string, mdp?: string) {
      const u = creer(email, true)
      u.created_at = o.maintenant() - 30 * 86_400_000
      if (mdp) u.password = mdp
      return u
    },
    dernierCourrier: (a?: string) => [...courriers].reverse().find((c) => !a || c.a === a)!,
    identites: (uid: string) => users.get(uid)?.identities.map((i) => i.provider) ?? [],
  }
}

/** Stockage en mémoire (localStorage d'un navigateur). */
export function stockageMemoire() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }
}
