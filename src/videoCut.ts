/*
 * Copie COUPÉE d'un match chez Cloudflare R2 (sans avant-match, mi-temps ni après-match : Studio, depuis le 16/12).
 * Les instants de l'appli (calage des feuilles de match) sont en secondes de la vidéo ENTIÈRE (celle mise sur YouTube) :
 * le lecteur les convertit vers la copie, et relit le temps de la copie en secondes de la vidéo entière.
 * Table et règles : handball_ai/buts_match/butsmatch/coupe_r2.py (JS_COEUR : coupeValide, coupeVersCopie,
 * coupeVersEntier), reprises ici à l'identique ; test : npx jiti tools/test-coupe-video.ts (mêmes nombres que Python).
 *
 *   {"v": 1, "duree_entier": s, "duree_copie": s, "octets": n, "segments": [[debut_entier, fin_entier, debut_copie], …]}
 */

export interface CutTable {
  v: 1
  duree_entier: number
  duree_copie: number
  octets: number
  segments: [number, number, number][]
}

/** Table lisible (mêmes contrôles que coupeValide et que le Worker). */
export function cutValid(T: unknown): T is CutTable {
  if (!T || typeof T !== 'object' || (T as CutTable).v !== 1) return false
  const { duree_entier: de, duree_copie: dc, octets: o, segments: S } = T as CutTable
  if (typeof de !== 'number' || typeof dc !== 'number' || !(de > 0) || !(dc > 0) || !isFinite(de) || !isFinite(dc)) return false
  if (!Number.isSafeInteger(o) || o < 0 || !Array.isArray(S) || !S.length) return false
  if (S.some((s) => !Array.isArray(s) || s.length !== 3 || s.some((x) => typeof x !== 'number' || !isFinite(x)))) return false
  if (JSON.stringify({ v: 1, duree_entier: de, duree_copie: dc, octets: o, segments: S }).length > 2048) return false
  if (de > 86400 || dc > de + 1 || S.length > 16) return false
  let fe: number | null = null
  let fc = 0
  for (const [a, b, c] of S) {
    if (a < 0 || b <= a || c < 0 || b > de + 1 || (fe !== null && (a < fe || Math.abs(c - fc) > 0.05))) return false
    fe = b
    fc = c + (b - a)
  }
  return Math.abs(fc - dc) <= 0.05
}

/** Vidéo entière → copie. Partie coupée : début du segment suivant ; après le dernier : fin de la copie. */
export function toCopy(T: CutTable, t: number): number {
  if (!isFinite(t)) return t
  for (const [a, b, c] of T.segments) {
    if (t < a) return c
    if (t < b) return c + (t - a)
  }
  const [a, b, c] = T.segments[T.segments.length - 1]
  return c + (b - a)
}

/** Copie → vidéo entière (à 1 ms avant le début d'un segment : son début ; avant tout : début du premier). */
export function toFull(T: CutTable, x: number): number {
  if (!isFinite(x)) return x
  for (let i = T.segments.length - 1; i >= 0; i--) {
    const [a, b, c] = T.segments[i]
    if (x >= c - 0.001) return Math.min(b, a + Math.max(0, x - c))
  }
  return T.segments[0][0]
}

/**
 * La vidéo chargée est-elle bien la copie coupée ? (durée de la copie à 1 s près, et coupe réelle) : sinon on ne convertit
 * rien (vidéo entière servie sous la même adresse, durée pas encore connue).
 */
export function isCopy(T: CutTable, duration: number | undefined): boolean {
  return duration !== undefined && isFinite(duration) && Math.abs(duration - T.duree_copie) <= 1 && Math.abs(T.duree_entier - T.duree_copie) > 1
}

/**
 * Faut-il convertir les instants ? Durée connue : c'est bien la copie ; pas encore connue : oui si la coupe est réelle
 * (l'adresse et la table viennent de la même copie).
 */
export function cutActive(T: CutTable, duration: number | undefined): boolean {
  return duration === undefined || !isFinite(duration) ? Math.abs(T.duree_entier - T.duree_copie) > 1 : isCopy(T, duration)
}

/**
 * Commandes de lecteur qui parlent en secondes de la vidéo entière (seek, time, duration). Durée pas encore connue (le
 * premier saut part avant la lecture de l'en-tête) : c'est la copie (l'adresse et la table viennent de la même copie).
 */
export function cutControls<C extends { seek(t: number): void; time(): number | undefined; duration(): number | undefined }>(ctl: C, T: CutTable): C {
  const on = () => cutActive(T, ctl.duration())
  return {
    ...ctl,
    seek: (t: number) => ctl.seek(on() ? toCopy(T, t) : t),
    time: () => {
      const x = ctl.time()
      return x !== undefined && on() ? toFull(T, x) : x
    },
    duration: () => (on() ? T.duree_entier : ctl.duration()),
  }
}
