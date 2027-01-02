/*
 * Gestes du lecteur simple de la fiche joueur (17/12, Geoffroy : « je veux les mêmes mouvements que dans MyMove et dans
 * Studio ») : calculs purs, sans page ni vidéo. Repris du lecteur de MyMove, lui-même recopié du séquenceur de Studio.
 *
 *   - pincer / écarter = zoom ×1 à ×6 autour des doigts, deux doigts qui glissent = déplacer l'image agrandie ; double
 *     toucher au centre = image entière ; image entière à chaque nouvelle action ;
 *   - un doigt qui glisse à droite ou à gauche = image par image (on tire le film : glisser à droite recule), toute la
 *     largeur ≈ 5 s ; la vidéo se fige pendant le geste ; au relâché, l'état d'avant (la lecture reprend si elle tournait) ;
 *   - appui long (0,3 s) sur le tiers droit = ×2 tant qu'on tient ; tiers gauche = retour rapide ×2 ; centre = figé, puis
 *     glisser = image par image ;
 *   - toucher court = lecture / pause ; geste vertical = rien (la page défile).
 *
 * Réserve d'images (src/videoReserve.ts) : reculer dans une vidéo H.264 oblige le navigateur à repartir de l'image clé
 * précédente ; une vidéo cachée lit donc vers l'avant, chaque image est gardée, et pendant le geste on la dessine sur un
 * canvas posé sur la vidéo ; la vidéo ne se cale qu'au relâché. Index des images : FrameIndex ci-dessous.
 * Pointeurs et page : src/videoGestureController.ts ; test : npx jiti tools/test-gestes-lecteur.ts
 */

/** Images par seconde de la réserve (copies 720p à 30 i/s). */
export const IPS = 30
export const PAS = 1 / IPS
/** Zoom maximal (×6) et temps de freinage de l'élan après un déplacement lâché en mouvement (ms). */
export const ZOOM_MAX = 6
export const ELAN_TAU = 325
/** Appui long (ms). */
export const LONG = 300
/** Déplacement (px) au-delà duquel un doigt (ou la souris) commence un déplacement de l'image agrandie. */
export const SEUIL_DOIGT = 8
export const SEUIL_SOURIS = 5
/** Déplacement horizontal (px) au-delà duquel un doigt commence l'image par image (souris : SEUIL_SOURIS). */
export const SEUIL_GLISSER_DOIGT = 10
/** Déplacement vertical (px) qui fait du geste un défilement de la page. */
export const SEUIL_VERTICAL = 14
/** Toute la largeur de l'image en glissant = 5 s de vidéo. */
export const LARGEUR_S = 5
/** Vitesse de l'avance et du retour rapides. */
export const VITE = 2
/** Retour rapide : attente au plus de cette durée (ms) qu'un bloc d'images soit prêt avant de montrer la plus proche. */
export const ATTENTE_RECUL = 250
/** Deux touchers à moins de cet écart (ms) font un double toucher. */
export const DOUBLE_MS = 320
/** Saut des deux touchers sur un bord (s). */
export const SAUT_S = 5
/** Plafond de la réserve (octets) : les images les plus loin de la position partent d'abord. */
export const RESERVE_MAX = 60 * 1048576

/** Image affichée à l'instant t (image k : de k/30 à (k+1)/30). */
export const kDe = (t: number) => Math.floor(t * IPS + 1e-3)

/** Instant au dixième : « 1:05,3 ». */
export function hmsDix(t: number): string {
  t = Math.max(0, t || 0)
  const m = Math.floor(t / 60)
  const s = t - 60 * m
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1).replace('.', ',')}`
}

/** Nombre au dixième avec une virgule : « 2,5 ». */
export const virgule = (x: number) => (Math.round(x * 10) / 10).toFixed(1).replace('.', ',')

/** Côté touché d'après la position horizontale (0 à 1) : -1 tiers gauche, 0 centre, 1 tiers droit. */
export function coteDe(f: number): -1 | 0 | 1 {
  return f < 1 / 3 ? -1 : f > 2 / 3 ? 1 : 0
}

/** Bulle de l'image par image : « 1:05,3   −0,8 s » (écart depuis le début du geste). */
export function bulleGlisser(t: number, t0: number, montre: (t: number) => number = (x) => x): string {
  const d = t - t0
  return `${hmsDix(montre(t))}   ${d < 0 ? '−' : '+'}${virgule(Math.abs(d))} s`
}

/** Bulle de l'avance (sens 1) ou du retour rapide (sens -1), et sa place (côté du doigt). */
export function bulleRapide(sens: number, t: number, montre: (t: number) => number = (x) => x): { texte: string; gauche: string } {
  return sens > 0 ? { texte: `${hmsDix(montre(t))}   ▸▸ ×${VITE}`, gauche: '78%' } : { texte: `◂◂ ×${VITE}   ${hmsDix(montre(t))}`, gauche: '22%' }
}

/**
 * Instant visé par l'image par image : on tire le film (glisser à droite recule), `dx` px depuis le début du geste sur une
 * image de `largeur` px ; borné à la vidéo.
 */
export function tempsGlisser(t0: number, dx: number, largeur: number, duree: number): number {
  return Math.max(0, Math.min(duree - 0.05, t0 - (dx / (largeur || 1)) * LARGEUR_S))
}

/** Retour rapide : position après `ms` millisecondes (pas plus de 0,2 s d'un coup, pour un onglet qui a dormi). */
export function pasRecul(pos: number, ms: number): number {
  return Math.max(0, pos - VITE * Math.min(0.2, Math.max(0, ms) / 1000))
}

/**
 * Un doigt qui bouge sans geste en cours : « vertical » (la page défile, rien d'autre), « horizontal » (l'image par image
 * commence) ou rien encore.
 */
export function sensDuGeste(dx: number, dy: number, doigt: boolean): 'vertical' | 'horizontal' | null {
  if (Math.abs(dy) > SEUIL_VERTICAL && Math.abs(dy) > Math.abs(dx)) return 'vertical'
  if (Math.abs(dx) >= (doigt ? SEUIL_GLISSER_DOIGT : SEUIL_SOURIS)) return 'horizontal'
  return null
}

/**
 * Délai avant de rendre un toucher court (ms) : on attend un éventuel second toucher seulement quand il a un sens (bord
 * avec les deux touchers ∓ 5 s, ou centre d'une image agrandie : image entière).
 */
export function delaiToucher(cote: number, doubleCote: boolean, zoome: boolean): number {
  return (cote && doubleCote) || zoome ? 330 : 10
}

/* ---------------------------------------------------------------- zoom */

/** Boîte de l'image dans la zone (object-fit: contain) : marges ox, oy et taille cw × ch. */
export interface Contenu {
  W: number
  H: number
  ox: number
  oy: number
  cw: number
  ch: number
}

export function contenuDe(W: number, H: number, vw: number, vh: number): Contenu {
  vw = vw || 16
  vh = vh || 9
  const k = Math.min(W / vw, H / vh) || 1
  const cw = vw * k
  const ch = vh * k
  return { W, H, ox: (W - cw) / 2, oy: (H - ch) / 2, cw, ch }
}

/**
 * Décalage (px) d'un axe de l'image agrandie ×s : l'image ne laisse jamais de bord noir quand elle dépasse la zone, et
 * reste centrée quand elle y tient.
 */
export function axe(t: number, s: number, W: number, oo: number, c: number): number {
  return s * c >= W ? Math.min(-oo * s, Math.max(W - (oo + c) * s, t)) : (W - s * c) / 2 - oo * s
}

/** État du zoom : ×s, décalage en fraction de la zone (ux, uy). */
export interface Zoom {
  s: number
  ux: number
  uy: number
}

/** Zoom borné (image entière à ×1). */
export function borner(z: Zoom, B: Contenu): { z: Zoom; tx: number; ty: number } {
  if (z.s <= 1.001 || !B.W || !B.H) return { z: { s: 1, ux: 0, uy: 0 }, tx: 0, ty: 0 }
  const tx = axe(z.ux * B.W, z.s, B.W, B.ox, B.cw)
  const ty = axe(z.uy * B.H, z.s, B.H, B.oy, B.ch)
  return { z: { s: z.s, ux: tx / B.W, uy: ty / B.H }, tx, ty }
}

/** Zoom ×s2 autour du point (x, y) de la zone : le point de l'image sous (x, y) y reste. */
export function zoomAutour(z: Zoom, B: Contenu, x: number, y: number, s2: number): Zoom {
  const px = (x - z.ux * B.W) / z.s
  const py = (y - z.uy * B.H) / z.s
  s2 = Math.max(1, Math.min(ZOOM_MAX, s2))
  return { s: s2, ux: (x - s2 * px) / B.W, uy: (y - s2 * py) / B.H }
}

/**
 * Vitesse (px/ms) des 100 dernières ms d'un déplacement, pour l'élan au lâcher ; null si le doigt s'était arrêté.
 * `ech` : [instant ms, x, y].
 */
export function vitesse(ech: [number, number, number][], now: number): [number, number] | null {
  const L = ech.filter((p) => now - p[0] <= 100)
  if (L.length < 2 || now - L[L.length - 1][0] > 60) return null
  const a = L[0]
  const b = L[L.length - 1]
  const dt = b[0] - a[0]
  return dt >= 12 ? [(b[1] - a[1]) / dt, (b[2] - a[2]) / dt] : null
}

/* ---------------------------------------------------------------- index de la réserve */

/** Une image de la réserve : son numéro k et sa taille en octets. */
export interface FrameEntry {
  k: number
  size: number
}

/**
 * Images de la réserve, triées par numéro. Au-delà du plafond, les plus loin de la position partent d'abord. La couverture
 * tolère le trou d'une image (la lecture ×1,5 de la vidéo cachée en saute parfois une).
 */
export class FrameIndex<E extends FrameEntry> {
  list: E[] = []
  bytes = 0
  max: number
  constructor(max = RESERVE_MAX) {
    this.max = max
  }
  private place(k: number): number {
    const a = this.list
    let lo = 0
    let hi = a.length
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (a[m].k < k) lo = m + 1
      else hi = m
    }
    return lo
  }
  get(k: number): E | undefined {
    const x = this.list[this.place(k)]
    return x && x.k === k ? x : undefined
  }
  /** La plus proche de k à moins de tol images. */
  near(k: number, tol: number): E | undefined {
    const i = this.place(k)
    let best: E | undefined
    for (const j of [i - 1, i]) {
      const x = this.list[j]
      if (x && Math.abs(x.k - k) <= tol && (!best || Math.abs(x.k - k) < Math.abs(best.k - k))) best = x
    }
    return best
  }
  /** Ajoute e (rien si déjà là) ; rend les images sorties pour tenir sous le plafond (foyer : image de la position). */
  add(e: E, foyer: number): E[] {
    if (this.get(e.k)) return []
    this.list.splice(this.place(e.k), 0, e)
    this.bytes += e.size
    const out: E[] = []
    while (this.bytes > this.max && this.list.length > 1) {
      const a = this.list
      const x = Math.abs(a[0].k - foyer) > Math.abs(a[a.length - 1].k - foyer) ? a.shift()! : a.pop()!
      this.bytes -= x.size
      out.push(x)
    }
    return out
  }
  clear() {
    this.list = []
    this.bytes = 0
  }
  get size() {
    return this.list.length
  }
  /** Début (s) de la suite d'images présentes qui mène à t. */
  coveredBefore(t: number): number {
    let k = kDe(t)
    while (k > 0 && (this.get(k - 1) || (k > 1 && this.get(k - 2)))) k -= this.get(k - 1) ? 1 : 2
    return k * PAS
  }
  /** Fin (s) de la suite d'images présentes à partir de t. */
  coveredAfter(t: number): number {
    let k = kDe(t)
    while (this.get(k) || this.get(k + 1)) k += this.get(k) ? 1 : 2
    return k * PAS
  }
}

/**
 * Prochain bloc à remplir pour garder ±marge s d'images autour de t, le côté « sens » d'abord (-1 derrière, +1 devant) ;
 * blocs de 1,5 s. null : rien à faire.
 */
export function blocAutour(
  idx: FrameIndex<FrameEntry>,
  t: number,
  sens: number,
  marge: number,
  duree: number,
): { a: number; b: number } | null {
  const derriere = () => {
    const d = idx.coveredBefore(t)
    return t - d < marge && d > 0 ? { a: Math.max(0, d - 1.5), b: d + 0.02 } : null
  }
  const devant = () => {
    const f = idx.coveredAfter(t)
    return f - t < marge && f < duree - 0.05 ? { a: Math.max(0, f - 0.02), b: Math.min(duree, f + 1.5) } : null
  }
  return sens > 0 ? (devant() ?? derriere()) : (derriere() ?? devant())
}
