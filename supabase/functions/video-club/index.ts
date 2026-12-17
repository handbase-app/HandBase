// Nextar : fonction Supabase « video-club » : adresse signée de la copie 720p d'un match sur Cloudflare R2, pour le lecteur
// simple de la fiche joueur (maquette 62 v4, 17/12). Le secret reste ici, jamais dans l'appli.
//
// - Réservée au staff connecté (jeton de session vérifié, hb_profiles.role = admin, preparateur ou observateur : jamais un
//   compte joueur).
// - GET ?code=<CODE> (code de la feuille FFHB, ^[A-Z0-9]{4,20}$) → { url, fin } : <CLUB_R2_URL>/cl/<CODE>.mp4?e=&t= (signer.ts).
//   L'appli lit la vidéo à cette adresse ; si elle ne répond pas (vidéo absente : 404), elle prend le lien YouTube de
//   l'événement en secours.
// - 503 { error: 'non_configure' } tant que CLUB_R2_URL ou le secret manquent : l'appli lit alors YouTube, comme avant.
// - Rien n'est journalisé (ni code de match, ni compte).
//
// Réglages (environnement des fonctions de la pile) : CLUB_R2_URL (https://matchs.nextar.fr, sans chemin) et le secret :
// CLUB_R2_SECRET, ou CLUB_R2_SECRET_FICHIER (chemin d'un fichier qui le contient). Même secret que CLUB_SECRET du Worker.
// SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { adresseSignee, CODE } from './signer.ts'

const STAFF = ['admin', 'preparateur', 'observateur']

// Mêmes origines que « transcrire » : localhost, réseau de la maison, Tailscale (.ts.net).
const LOCAL =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d{1,3}\.\d{1,3}|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}|[a-z0-9-]+\.[a-z0-9-]+\.ts\.net)(:\d+)?$/

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  return {
    ...(LOCAL.test(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  }
}

function secret(): string | undefined {
  const s = Deno.env.get('CLUB_R2_SECRET')
  if (s?.trim()) return s
  const f = Deno.env.get('CLUB_R2_SECRET_FICHIER')
  if (!f) return undefined
  try {
    return Deno.readTextFileSync(f)
  } catch {
    return undefined
  }
}

Deno.serve(async (req) => {
  const h = cors(req)
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: h })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h })
  if (req.method !== 'GET') return json({ error: 'methode' }, 405)

  const code = new URL(req.url).searchParams.get('code') ?? ''
  if (!CODE.test(code)) return json({ error: 'code' }, 400)

  // Compte connecté, du staff.
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!jwt) return json({ error: 'non_connecte' }, 401)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data: auth, error: authError } = await db.auth.getUser(jwt)
  if (authError || !auth?.user) return json({ error: 'non_connecte' }, 401)
  const { data: profil } = await db.from('hb_profiles').select('role').eq('user_id', auth.user.id).maybeSingle()
  if (!STAFF.includes(profil?.role ?? '')) return json({ error: 'pas_staff' }, 403)

  const r = await adresseSignee(Deno.env.get('CLUB_R2_URL'), secret(), code, Math.floor(Date.now() / 1000))
  if (!r) return json({ error: 'non_configure' }, 503)
  return json(r)
})
