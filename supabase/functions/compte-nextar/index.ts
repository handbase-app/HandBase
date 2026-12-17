// Nextar : fonction Supabase « compte-nextar » de la vraie base hand (pile « club ») : entrer avec son COMPTE NEXTAR, ou
// demander l'accès (17/12, maquette 70). Règles et contrat : coeur.ts (pur, testé par npx jiti tools/test-compte-club.ts).
//
// - POST { jeton, action: 'entrer' | 'demander' } ; le jeton est celui du compte Nextar (serveur des comptes de la pile
//   hand-démo, reçu par l'appli au retour de la porte), vérifié HORS LIGNE (ES256, clé publique en réglage) et EN LIGNE
//   (le serveur des comptes confirme lui-même le jeton, GET /user par le passage interne de la VM) ; puis la connexion
//   en cours doit avoir prouvé la boîte mail (Google ou code reçu par e-mail : hb_compte_preuve, supabase/088), sinon
//   403 { error: 'preuve_requise' }.
// - 'entrer' : compte de la base relié (ou même adresse e-mail) → session de la base hand : lien magique créé par
//   l'administration du service des comptes de la pile (réseau interne), puis vérifié ici (token_hash) : rien n'est envoyé
//   par e-mail ; la session est rendue à l'appli, qui la pose (setSession). Sinon { statut: 'pas_acces', … }.
// - 'demander' : demande d'accès enregistrée pour les administrateurs (Réglages → Utilisateurs → « Demandes d'accès »).
// - L'accès lui-même n'existe qu'après l'accord d'un administrateur (hb_accepter_demande, supabase/087) : ici, aucun compte
//   n'est jamais créé.
// - Rien n'est journalisé (ni adresse, ni nom, ni jeton).
//
// Réglages (environnement des fonctions de la pile club, .env de la VM, posés par club/poser-compte-club.sh) :
//   CLUB_COMPTE_JWKS        clés publiques du serveur des comptes (JSON du JWKS ; seules les clés EC P-256 sont lues)
//   CLUB_COMPTE_AUTH_INTERNE service des comptes joint sans passer par Internet (GET /user, sans clé) : sur la VM, le
//                           relais http://nextar-club-relais-comptes:9999 (nextar-serveur, club/relais-comptes), qui
//                           mène à nextar-hand-auth:9999 ; les fonctions du club ne sont pas sur le réseau de la pile hand
//   CLUB_COMPTE_PREUVE_URL  API de la base du serveur des comptes (POST /rpc/hb_compte_preuve) : sur la VM,
//                           http://nextar-club-relais-comptes:9999/rest/v1 (→ passerelle nextar-hand-envoy:8000)
//   CLUB_COMPTE_APIKEY      clé PUBLIQUE (anon) de la pile hand, pour cette passerelle
//   CLUB_COMPTE_ISS         émetteur des jetons (ex. https://<serveur des comptes>/auth/v1)
//   CLUB_COMPTE_CLIENT_ID   identifiant de l'appli hand sur le serveur des comptes (comptes-nextar/applis-inscrites.txt)
//   CLUB_COMPTE_RESPONSABLE prénom affiché dans « Demander l'accès à … » (facultatif)
// SUPABASE_URL, SUPABASE_ANON_KEY et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { lireReglages, traiter, type Base, type Confirmer, type Entree, type Preuve, type Prouver } from './coeur.ts'

// Mêmes origines que « video-club » et « transcrire » : localhost, réseau de la maison, Tailscale (.ts.net). L'appli appelle
// la fonction depuis sa propre origine (même adresse que l'API) : ces en-têtes ne servent qu'aux essais.
const LOCAL =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d{1,3}\.\d{1,3}|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}|[a-z0-9-]+\.[a-z0-9-]+\.ts\.net)(:\d+)?$/

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  return {
    ...(LOCAL.test(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  }
}

const sansSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }

/** Vérification en ligne : le service des comptes reconnaît-il ce jeton ? (8 s au plus ; rien n'est journalisé.) */
const confirmer: Confirmer = async (authInterne, jeton) => {
  try {
    const res = await fetch(`${authInterne}/user`, {
      headers: { Authorization: `Bearer ${jeton}` },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    if (res.status === 401 || res.status === 403) return 'refuse'
    if (!res.ok) return 'injoignable'
    const u = (await res.json()) as { id?: unknown; email?: unknown }
    return typeof u?.id === 'string' && typeof u.email === 'string' ? { id: u.id, email: u.email } : 'refuse'
  } catch {
    return 'injoignable'
  }
}

const PREUVES: readonly Preuve[] = ['google', 'code', 'mot_de_passe', 'autre', 'aucune']
/** Preuve de la boîte mail : la base du serveur des comptes répond pour ce jeton (8 s au plus). */
const prouver: Prouver = async (p, jeton) => {
  try {
    const res = await fetch(`${p.url}/rpc/hb_compte_preuve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jeton}`, apikey: p.apikey, 'Content-Type': 'application/json' },
      body: '{}',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return 'injoignable'
    const r = (await res.json()) as { sub?: unknown; preuve?: unknown }
    const preuve = PREUVES.includes(r?.preuve as Preuve) ? (r.preuve as Preuve) : 'aucune'
    return { sub: typeof r?.sub === 'string' ? r.sub : '', preuve }
  } catch {
    return 'injoignable'
  }
}

function base(): Base {
  const url = Deno.env.get('SUPABASE_URL')!
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, sansSession)
  return {
    confirmer,
    prouver,
    async entrer(c) {
      const { data, error } = await db.rpc('hb_compte_nextar_entrer', { p_sub: c.sub, p_email: c.email, p_nom: c.nom || null })
      if (error) throw new Error('entrer')
      const e = data as Entree
      if (e?.statut === 'ok' && typeof e.user_id === 'string' && typeof e.email === 'string') return e
      return { statut: 'pas_acces', demande_envoyee: !!(e as { demande_envoyee?: boolean })?.demande_envoyee }
    },
    async demander(c) {
      const { data, error } = await db.rpc('hb_compte_nextar_demander', { p_sub: c.sub, p_email: c.email, p_nom: c.nom || null, p_appli: 'hand' })
      if (error) throw new Error('demander')
      return (data as { statut?: string })?.statut === 'deja_acces' ? 'deja_acces' : 'demande_envoyee'
    },
    async ouvrirSession(email) {
      const { data: lien, error: e1 } = await db.auth.admin.generateLink({ type: 'magiclink', email })
      const hash = lien?.properties?.hashed_token
      if (e1 || !hash) return null
      // Client à part (clé publique), sans rien garder : la session part à l'appli.
      const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, sansSession)
      const { data, error: e2 } = await anon.auth.verifyOtp({ type: 'magiclink', token_hash: hash })
      const s = data?.session
      if (e2 || !s?.access_token || !s.refresh_token) return null
      return { access_token: s.access_token, refresh_token: s.refresh_token }
    },
  }
}

Deno.serve(async (req) => {
  const h = cors(req)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h })
  if (req.method !== 'POST') return Response.json({ error: 'methode' }, { status: 405, headers: h })
  let corps: unknown = null
  try {
    corps = await req.json()
  } catch {
    corps = null
  }
  try {
    const r = await traiter(corps, lireReglages((k) => Deno.env.get(k)), base(), Math.floor(Date.now() / 1000))
    return Response.json(r.body, { status: r.status, headers: h })
  } catch {
    return Response.json({ error: 'serveur' }, { status: 500, headers: h })
  }
})
