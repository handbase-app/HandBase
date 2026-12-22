// Nextar : fonction Supabase « acces » de la vraie base : la page Accès (comptes Nextar : ouvrir, nommer, appareils, clés
// d'accès) et les droits lus par les autres applis de la suite (22/12, maquette 80). Règles et contrat : coeur.ts (testé par
// npx jiti tools/test-acces.ts) ; mode d'emploi pour les autres applis : docs/acces-suite.md.
//
// Réglages : ceux de « compte-nextar » (CLUB_COMPTE_JWKS, CLUB_COMPTE_AUTH_INTERNE, CLUB_COMPTE_PREUVE_URL, CLUB_COMPTE_APIKEY,
// CLUB_COMPTE_ISS, CLUB_COMPTE_CLIENT_ID), plus :
//   ACCES_COMPTES_CLE  clé de gestion des comptes (32 signes au hasard au moins) ; son empreinte est posée sur le serveur des
//                      comptes (supabase/091). Le relais interne doit laisser passer POST /rest/v1/rpc/hb_comptes_gestion.
//   ACCES_CLIENTS      « studio=<uuid>,training=<uuid>… » : identifiants OAuth des applis (comptes-nextar/applis-inscrites.txt)
//   ACCES_CLES         « studio=<sha256>,training=<sha256>… » : empreintes des clés des serveurs qui lisent leur registre
// Chacun est facultatif : ce qui n'est pas réglé répond 503 « non_configure », le reste marche.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { lireReglages, type Confirmer, type Preuve, type Prouver } from '../compte-nextar/coeur.ts'
import { lireReglagesAcces, Refus, traiter, type Outils } from './coeur.ts'

// Mêmes origines que « compte-nextar » : l'appli appelle depuis sa propre adresse ; ces en-têtes ne servent qu'aux essais.
const LOCAL =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d{1,3}\.\d{1,3}|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}|[a-z0-9-]+\.[a-z0-9-]+\.ts\.net)(:\d+)?$/
// « droits » est lu depuis les autres applis de la suite, chacune à son adresse : aucun cookie, le jeton est la seule preuve.
const SUITE = /^https:\/\/([a-z0-9-]+\.)*nextar\.fr$/

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  return {
    ...(LOCAL.test(origin) || SUITE.test(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  }
}

const sansSession = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }

const confirmer: Confirmer = async (authInterne, jeton) => {
  try {
    const res = await fetch(`${authInterne}/user`, { headers: { Authorization: `Bearer ${jeton}` }, redirect: 'error', signal: AbortSignal.timeout(8000) })
    if (res.status === 401 || res.status === 403) return 'refuse'
    if (!res.ok) return 'injoignable'
    const u = (await res.json()) as { id?: unknown; email?: unknown }
    return typeof u?.id === 'string' && typeof u.email === 'string' ? { id: u.id, email: u.email } : 'refuse'
  } catch {
    return 'injoignable'
  }
}

/** Appel d'une fonction de la base du serveur des comptes (8 s au plus) ; null : pas de réponse utilisable. */
async function rpcComptes(url: string, nom: string, apikey: string, porteur: string, corps: unknown): Promise<unknown> {
  try {
    const res = await fetch(`${url}/rpc/${nom}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${porteur}`, apikey, 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}

const PREUVES: readonly Preuve[] = ['google', 'code', 'mot_de_passe', 'autre', 'aucune']
const prouver: Prouver = async (p, jeton) => {
  const r = (await rpcComptes(p.url, 'hb_compte_preuve', p.apikey, jeton, {})) as { sub?: unknown; preuve?: unknown } | null
  if (!r) return 'injoignable'
  return { sub: typeof r.sub === 'string' ? r.sub : '', preuve: PREUVES.includes(r.preuve as Preuve) ? (r.preuve as Preuve) : 'aucune' }
}

function outils(session: string): Outils {
  const url = Deno.env.get('SUPABASE_URL')!
  const appelant = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { ...sansSession, global: { headers: { Authorization: session } } })
  const serveur = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, sansSession)
  const appeler = async (db: SupabaseClient, fonction: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(fonction, args)
    if (!error) return data
    // Session absente ou finie, droit manquant : jamais le détail.
    if (error.code === '42501' || error.code === 'PGRST301' || error.code === 'PGRST303') throw new Refus('reserve', 'Réservé à l’administrateur du club')
    // Les erreurs écrites pour être lues portent un genre (hint) ; le reste reste ici.
    if (error.code === 'P0001' && error.hint) throw new Refus(error.hint, error.message, error.hint === 'existe' ? error.details : undefined)
    throw new Error(fonction)
  }
  return {
    admin: (f, a) => appeler(appelant, f, a),
    service: (f, a) => appeler(serveur, f, a),
    comptes: async (r, action, p) => (await rpcComptes(r.url, 'hb_comptes_gestion', r.apikey, r.apikey, { p_cle: r.cle, p_action: action, p })) as Record<string, unknown> | null,
    confirmer,
    prouver,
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
    const env = (k: string) => Deno.env.get(k)
    const base = lireReglages(env)
    const session = req.headers.get('authorization') ?? ''
    const r = await traiter(
      corps,
      { cle: req.headers.get('x-nextar-cle') ?? '', session: /^Bearer \S+$/.test(session) },
      base,
      lireReglagesAcces(env, base),
      outils(session),
      Math.floor(Date.now() / 1000),
    )
    return Response.json(r.body, { status: r.status, headers: h })
  } catch {
    return Response.json({ error: 'serveur' }, { status: 500, headers: h })
  }
})
