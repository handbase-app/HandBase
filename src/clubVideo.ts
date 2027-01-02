import { supabase } from './sync'
import { cutValid, type CutTable } from './videoCut'

/*
 * Vidéo d'un match lue chez Cloudflare R2 (copie 720p, décision de Geoffroy : Cloudflare d'abord, YouTube en secours).
 * La fonction « video-club » de l'installation (supabase/functions/video-club) vérifie le compte (staff seulement) et rend une
 * adresse signée valable environ 4 h. Rien (fonction absente, pas réglée, hors ligne, compte joueur) : undefined, et le
 * lecteur prend le lien YouTube de l'événement, comme avant.
 * Copie COUPÉE (sans avant-match ni mi-temps, src/videoCut.ts) : sa table est lue AVANT la vidéo, au même lien
 * (/cl/<CODE>.coupe.json) ; 404 = vidéo entière ; table illisible ou autre réponse : pas de Cloudflare (instants faux),
 * le lecteur prend YouTube.
 */

const baseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, '')
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Code de feuille FFHB accepté par le Worker. */
const CODE = /^[A-Z0-9]{4,20}$/
/** Adresse gardée jusqu'à 10 min avant sa fin de validité. */
const MARGE = 600
export interface ClubVideo {
  url: string
  /** Table de la copie coupée ; absente : vidéo entière. */
  cut?: CutTable
}
const cache = new Map<string, ClubVideo & { fin: number }>()

/** Table de la copie : null (vidéo entière, 404), la table, ou undefined (illisible, refus, réseau : ne pas lire Cloudflare). */
async function cutOf(url: string): Promise<CutTable | null | undefined> {
  const res = await fetch(url.replace(/\.mp4\?/, '.coupe.json?'), { signal: AbortSignal.timeout(6000) })
  if (res.status === 404) return null
  if (!res.ok) return undefined
  const T: unknown = await res.json()
  return cutValid(T) ? T : undefined
}

/** Message du lecteur quand rien ne se lit : la copie du match n'existe pas (404 : réessayer n'y changera rien), ou autre chose. */
export const PAS_EN_LIGNE = 'La vidéo de ce match n’est pas encore en ligne.'
export const PAS_LUE = 'La vidéo n’a pas pu être lue ici. Réessaie plus tard.'

/** Pourquoi la vidéo ne se lit pas : demande un octet à l'adresse, seulement si c'est une copie de Cloudflare (/cl/). */
export async function whyFailed(url: string, get: typeof fetch = fetch): Promise<string> {
  if (!/^https:\/\/[^/]+\/cl\/[A-Z0-9]{4,20}\.mp4\?/.test(url)) return PAS_LUE
  try {
    const res = await get(url, { headers: { Range: 'bytes=0-0' }, signal: AbortSignal.timeout(6000) })
    void res.body?.cancel()
    return res.status === 404 ? PAS_EN_LIGNE : PAS_LUE
  } catch {
    return PAS_LUE
  }
}

/** Copie 720p du match (code de la feuille FFHB) : adresse signée et table de coupe, ou undefined. */
export async function clubVideoUrl(code: string | undefined): Promise<ClubVideo | undefined> {
  if (!code || !CODE.test(code) || !supabase || !baseUrl) return undefined
  const now = Date.now() / 1000
  const c = cache.get(code)
  if (c && c.fin - MARGE > now) return { url: c.url, cut: c.cut }
  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return undefined
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
    if (anonKey) headers.apikey = anonKey
    const res = await fetch(`${baseUrl}/functions/v1/video-club?code=${encodeURIComponent(code)}`, { headers, signal: AbortSignal.timeout(6000) })
    if (!res.ok) return undefined
    const r = (await res.json()) as { url?: unknown; fin?: unknown }
    if (typeof r.url !== 'string' || typeof r.fin !== 'number' || !r.url.startsWith('https://') || !/\.mp4\?/.test(r.url)) return undefined
    const cut = await cutOf(r.url)
    if (cut === undefined) return undefined
    const v: ClubVideo = cut ? { url: r.url, cut } : { url: r.url }
    cache.set(code, { ...v, fin: r.fin })
    return v
  } catch {
    return undefined
  }
}
