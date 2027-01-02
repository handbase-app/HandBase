// Adresse signée d'une copie 720p sur Cloudflare R2, servie par le Worker de Nextar (route /cl/, décidée le 17/12 avec la
// conversation R2 : secret À PART de celui de MyMove, un lien de MyMove n'ouvre pas /cl/ et inversement).
//
//   <origine du Worker>/cl/<CODE>.mp4?e=<fin>&t=<jeton>
//
// - CODE : ^[A-Z0-9]{4,20}$ (code de la feuille de match FFHB, comme le Worker) ;
// - fin : secondes Unix, 4 h plus tard arrondies au quart d'heure supérieur (même adresse pendant 15 min : le navigateur
//   garde ce qu'il a déjà lu) ; le Worker refuse plus de 6 h ;
// - jeton : base64url sans « = » de HMAC-SHA256(secret, "<CODE>.<fin>") (43 signes) ; la clé est la chaîne du secret,
//   espaces autour retirés, en UTF-8.
// Pur (WebCrypto) : utilisé par la fonction (Deno) et par le test (Node : npx jiti tools/test-video-club.ts).

export const CODE = /^[A-Z0-9]{4,20}$/
export const DUREE = 4 * 3600
export const PAS = 900
export const DUREE_MAX = 6 * 3600
export const SECRET_MIN = 16

/** Fin de validité : maintenant + 4 h, arrondie au quart d'heure supérieur (jamais plus de 6 h). */
export function finDeValidite(maintenant: number): number {
  const fin = Math.ceil((maintenant + DUREE) / PAS) * PAS
  return Math.min(fin, maintenant + DUREE_MAX)
}

function base64url(octets: ArrayBuffer): string {
  let s = ''
  for (const b of new Uint8Array(octets)) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Jeton : base64url sans « = » de HMAC-SHA256(secret, "<code>.<fin>"). */
export async function jeton(secret: string, code: string, fin: number): Promise<string> {
  const cle = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret.trim()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return base64url(await crypto.subtle.sign('HMAC', cle, new TextEncoder().encode(`${code}.${Math.floor(fin)}`)))
}

/** Origine https d'un Worker (sans chemin, sans paramètres), ou undefined. */
export function origineWorker(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    const u = new URL(url.trim())
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) return undefined
    return u.origin
  } catch {
    return undefined
  }
}

/** Adresse signée de la vidéo du match, ou undefined (code invalide, réglage absent ou secret trop court). */
export async function adresseSignee(origine: string | undefined, secret: string | undefined, code: string, maintenant: number) {
  const o = origineWorker(origine)
  const s = secret?.trim() ?? ''
  if (!o || s.length < SECRET_MIN || !CODE.test(code)) return undefined
  const fin = finDeValidite(maintenant)
  return { url: `${o}/cl/${code}.mp4?e=${fin}&t=${await jeton(s, code, fin)}`, fin }
}
