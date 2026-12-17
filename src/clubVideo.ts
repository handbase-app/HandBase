import { supabase } from './sync'

/*
 * Vidéo d'un match lue chez Cloudflare R2 (copie 720p, décision de Geoffroy : Cloudflare d'abord, YouTube en secours).
 * La fonction « video-club » de l'installation (supabase/functions/video-club) vérifie le compte (staff seulement) et rend une
 * adresse signée valable environ 4 h. Rien (fonction absente, pas réglée, hors ligne, compte joueur) : undefined, et le
 * lecteur prend le lien YouTube de l'événement, comme avant.
 */

const baseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, '')
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Code de feuille FFHB accepté par le Worker. */
const CODE = /^[A-Z0-9]{4,20}$/
/** Adresse gardée jusqu'à 10 min avant sa fin de validité. */
const MARGE = 600
const cache = new Map<string, { url: string; fin: number }>()

/** Adresse signée de la copie 720p du match (code de la feuille FFHB), ou undefined. */
export async function clubVideoUrl(code: string | undefined): Promise<string | undefined> {
  if (!code || !CODE.test(code) || !supabase || !baseUrl) return undefined
  const now = Date.now() / 1000
  const c = cache.get(code)
  if (c && c.fin - MARGE > now) return c.url
  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) return undefined
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
    if (anonKey) headers.apikey = anonKey
    const res = await fetch(`${baseUrl}/functions/v1/video-club?code=${encodeURIComponent(code)}`, { headers, signal: AbortSignal.timeout(6000) })
    if (!res.ok) return undefined
    const r = (await res.json()) as { url?: unknown; fin?: unknown }
    if (typeof r.url !== 'string' || typeof r.fin !== 'number' || !r.url.startsWith('https://')) return undefined
    cache.set(code, { url: r.url, fin: r.fin })
    return r.url
  } catch {
    return undefined
  }
}
