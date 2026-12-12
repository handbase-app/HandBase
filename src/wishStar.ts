/*
 * « Mes vœux » : l'étoile filante qui file vers les 3 vœux du jeune (maquette 08 du 08/12/2026, validée par Geoffroy :
 * « il fait trois vœux, mais on ne sait pas forcément lequel se réalisera »). Partie PURE (ni React ni Dexie) : chemin,
 * place de l'étoile, longueur de la traînée, taille et éclat des vœux, choix de l'icône d'un vœu, étoiles du fond (graine
 * fixe). Dessin : src/components/WishStar.tsx ; testé par tools/test-etoile-voeux.ts.
 *  - Ciel de 240 × 150 ; l'étoile part du bas à gauche et suit une courbe vers les vœux (en haut à droite). Elle s'arrête
 *    juste avant eux (86 % du chemin) tant que la saison n'est pas à 100 % ; à 100 %, elle les rejoint (éclat d'étoiles).
 *  - Les 3 vœux grandissent et s'éclairent ENSEMBLE avec le pourcentage (on ne sait pas lequel se réalisera).
 *  - `granted` : vœu réalisé (au centre, en or et en grand ; les deux autres plus petits dessous). Aucune donnée ne le tient
 *    encore (supabase/074 ne garde que les vœux choisis) : prévu pour le jour où les encadrants le choisiront.
 */

import { pctText, type LampWish } from './lamp'

/** Taille du ciel (unités du dessin). */
export const SKY_W = 240
export const SKY_H = 150
/** Centre des vœux, au bout du chemin. */
export const WISH_AT: readonly [number, number] = [192, 52]
/** Part du chemin où l'étoile s'arrête avant 100 %. */
export const PATH_STOP = 0.86

/** Pourcentage de la saison → avancée 0..1 (bornée ; NaN : 0). */
export function starK(pct: number): number {
  return Number.isFinite(pct) ? Math.max(0, Math.min(1, pct / 100)) : 0
}

/** Point du chemin (courbe de Bézier quadratique du bas à gauche vers les vœux), u de 0 à 1. */
export function pathPoint(u: number): [number, number] {
  const a = (1 - u) ** 2
  const b = 2 * (1 - u) * u
  const c = u * u
  return [a * 18 + b * 70 + c * WISH_AT[0], a * 128 + b * 30 + c * WISH_AT[1]]
}

/** Avancée sur le chemin : l'étoile s'arrête à 86 % avant la fin de saison, et rejoint les vœux à 100 %. */
export function pathU(k: number): number {
  return k >= 1 ? 1 : Math.max(0, k) * PATH_STOP
}

/** Place de l'étoile et direction de la traînée (vers l'arrière du chemin, en radians). */
export function starPose(k: number): { x: number; y: number; angle: number } {
  const u = pathU(k)
  const [x, y] = pathPoint(u)
  const [x0, y0] = pathPoint(Math.max(0, u - 0.04))
  // Tout au début (u = 0), on prend la direction du départ du chemin.
  const [bx, by] = u > 0 ? [x0, y0] : (([px, py]) => [2 * x - px, 2 * y - py])(pathPoint(0.04))
  return { x, y, angle: Math.atan2(by - y, bx - x) }
}

/** Longueur de la traînée : un petit bout au départ, plus longue à mesure que la saison avance. */
export function trailLength(k: number): number {
  return k <= 0 ? 8 : 26 + 46 * Math.min(1, k)
}
/** Demi-largeur de la traînée à la tête. */
export function trailWidth(k: number): number {
  return 1.5 + 1.2 * Math.max(0, Math.min(1, k))
}
/** Rayon de la tête de l'étoile. */
export function headSize(k: number): number {
  return 3.2 + 1.6 * Math.max(0, Math.min(1, k))
}

/** Taille des vœux (échelle de l'icône de 40 × 40) et leur éclat, ensemble, selon l'avancée. */
export function wishScale(k: number): number {
  return 0.32 + 0.3 * Math.max(0, Math.min(1, k))
}
export function wishLight(k: number): number {
  return 0.35 + 0.65 * Math.max(0, Math.min(1, k))
}
/** Halo derrière les vœux : rayon et opacité (plein à 100 %). */
export function wishHalo(k: number): { r: number; opacity: number } {
  const c = Math.max(0, Math.min(1, k))
  return { r: 24 + 36 * c, opacity: c >= 1 ? 1 : 0.15 + 0.55 * c }
}

/** Places des 3 vœux autour de WISH_AT (dans l'ordre du jeune : 1er en haut à gauche, 2e en haut à droite, 3e dessous). */
export const WISH_SLOTS: readonly (readonly [number, number])[] = [
  [-24, -14],
  [24, -14],
  [0, 20],
]

export interface WishSlot {
  /** Identifiant du vœu, ou null (place libre : étoile éteinte). */
  id: string | null
  dx: number
  dy: number
  scale: number
  opacity: number
  /** Rempli d'or (fin de saison, ou vœu réalisé). */
  filled: boolean
  /** C'est le vœu réalisé. */
  granted: boolean
}

/**
 * Les 3 places des vœux pour une avancée `k` : vœux choisis dans l'ordre (3 au plus), places libres ensuite. `granted` (un
 * des vœux choisis) : au centre en grand, les deux autres plus petits dessous.
 */
export function wishSlots(ids: readonly string[], k: number, granted?: string | null): WishSlot[] {
  const list: (string | null)[] = ids.slice(0, 3)
  while (list.length < 3) list.push(null)
  const g = granted && list.includes(granted) ? granted : null
  const end = k >= 1
  let other = 0
  return list.map((id, i) => {
    const isGranted = !!g && id === g
    if (isGranted) return { id, dx: 0, dy: -4, scale: 0.85, opacity: 1, filled: true, granted: true }
    if (g) {
      const dx = other++ ? 30 : -30
      return { id, dx, dy: 36, scale: 0.3, opacity: 0.45, filled: false, granted: false }
    }
    const [dx, dy] = WISH_SLOTS[i]
    return { id, dx, dy, scale: wishScale(k), opacity: wishLight(k), filled: end && id !== null, granted: false }
  })
}

/** Icônes de vœu (au trait, centrées sur 0,0 dans un carré de 40). */
export type WishIcon = 'carte' | 'places' | 'ballon' | 'maillot' | 'centre' | 'pro' | 'cadeau'

const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Icône d'un vœu : d'après l'identifiant du catalogue par défaut (src/lamp.ts : DEFAULT_WISHES), sinon d'après les mots de
 * son libellé (vœu ajouté dans Réglages), sinon l'étoile cadeau.
 */
export function wishIcon(w: { id: string; label?: string } | null | undefined): WishIcon {
  if (!w) return 'cadeau'
  const byId: Record<string, WishIcon> = { 'carte-edf': 'carte', 'places-edf': 'places', ballon: 'ballon', maillot: 'maillot', centre: 'centre', pro: 'pro' }
  if (byId[w.id]) return byId[w.id]
  const t = sansAccents(`${w.label ?? ''} ${w.id}`)
  if (/maillot|tenue|t-shirt|tee-shirt/.test(t)) return 'maillot'
  if (/ballon/.test(t)) return 'ballon'
  if (/\bplaces?\b|billet|match de/.test(t)) return 'places'
  if (/carte|photo|autographe/.test(t)) return 'carte'
  if (/centre|visite|stage/.test(t)) return 'centre'
  if (/rencontre|joueur|joueuse|\bpro\b/.test(t)) return 'pro'
  return 'cadeau'
}

/** Étoile à 4 branches (paillettes, éclat). */
export function star4(x: number, y: number, r: number): string {
  return star(x, y, r, r * 0.32, 4)
}
/** Étoile à `n` branches (rayons extérieur et intérieur). */
export function star(x: number, y: number, r: number, inner: number, n: number): string {
  const f = (v: number) => (Math.round(v * 10) / 10).toString()
  let d = ''
  for (let i = 0; i < 2 * n; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n
    const rr = i % 2 ? inner : r
    d += `${i ? 'L' : 'M'}${f(x + rr * Math.cos(a))} ${f(y + rr * Math.sin(a))}`
  }
  return `${d}Z`
}

/** Tracés des icônes (trait de 2,2 à l'échelle 1). Maillot, ballon, places : ceux de la maquette 08. */
export const WISH_PATHS: Record<WishIcon, string> = {
  maillot: 'M-8 -17 L-3 -13 L3 -13 L8 -17 L17 -12 L20 -3 L13 0 L13 18 L-13 18 L-13 0 L-20 -3 L-17 -12 Z M-6 4 C-3 1 1 9 5 5',
  ballon: 'M0 -18 A18 18 0 1 0 0.01 -18 Z M-15 -9 C-7 -5 -3 4 -4 17 M15 -9 C7 -5 3 4 4 17 M-17 5 C-6 0 6 0 17 5 M-7 -8 C-3 -4 3 -4 7 -8',
  places: 'M-20 -11 H20 V-4 A4 4 0 0 0 20 4 V11 H-20 V4 A4 4 0 0 0 -20 -4 Z M6 -11 V11 M-9 -4 L-7 -1 L-3 -1 L-6 1 L-5 5 L-9 3 L-13 5 L-12 1 L-15 -1 L-11 -1 Z',
  // Carte dédicacée : une carte debout, une étoile, une signature.
  carte: `M-12 -18 H12 V18 H-12 Z ${star(0, -5, 7, 2.9, 5)} M-7 11 C-4 6 -2 15 1 10 C3 7 5 13 8 10`,
  // Centre de formation : un bâtiment au toit pointu, sa porte, un fanion.
  centre: 'M-18 18 H18 M-14 18 V-3 L0 -12 L14 -3 V18 M-5 18 V8 H5 V18 M-9 2 H-5 M5 2 H9 M0 -12 V-20 L7 -17.5 L0 -15',
  // Rencontre avec un joueur pro : deux personnes côte à côte.
  pro: 'M-3 -9 A5 5 0 1 0 -13 -9 A5 5 0 1 0 -3 -9 Z M13 -9 A5 5 0 1 0 3 -9 A5 5 0 1 0 13 -9 Z M-18 17 C-18 5 -2 5 -2 17 M2 17 C2 5 18 5 18 17',
  // Étoile cadeau (vœu inconnu ou ajouté) : un paquet, une étoile à la place du nœud.
  cadeau: `M-15 -3 H15 V18 H-15 Z M-17 -9 H17 V-3 H-17 Z M0 -9 V18 ${star(0, -14.5, 5.5, 2.3, 5)}`,
}

/** Étoiles du fond : tirage fixe (graine), réparties sans motif ; [x, y, éclat 0,3..1]. */
export function backgroundStars(seed = 7, n = 46): [number, number, number][] {
  let g = seed
  const rnd = () => ((g = (g * 16807) % 2147483647) - 1) / 2147483646
  return Array.from({ length: n }, () => [rnd() * SKY_W, rnd() * SKY_H, 0.3 + rnd() * 0.7] as [number, number, number])
}

/** Paillettes laissées sur le chemin déjà fait (14 sur tout le chemin) : [x, y, éclat 0..1, du plus ancien au plus récent]. */
export function sparkles(k: number): [number, number, number][] {
  const u = pathU(k)
  const n = 14 * u
  const out: [number, number, number][] = []
  for (let i = 1; i < n; i++) {
    const [x, y] = pathPoint(i / 14)
    out.push([x, y, i / n])
  }
  return out
}

/** Points du chemin qui reste (pointillés), de l'étoile aux vœux ; vide à 100 %. */
export function pathAhead(k: number, steps = 30): [number, number][] {
  if (k >= 1) return []
  const u = pathU(k)
  return Array.from({ length: steps }, (_, i) => pathPoint(u + ((1 - u) * i) / (steps - 1)))
}

/** Glissement de l'étoile vers sa nouvelle place : avancée affichée après `t` (0..1) de l'animation (ease-out cubique). */
export function glide(from: number, to: number, t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return from + (to - from) * (1 - (1 - c) ** 3)
}

/**
 * Ligne sous le pourcentage de « Mes vœux » (le jeune) : à 100 % avec un vœu réalisé, « Ton vœu se réalise : … ! » ; à 100 %
 * sans vœu réalisé, l'étoile est arrivée ; sinon ce qu'elle peut encore atteindre (toujours en positif).
 */
export function wishHeadline(pct: number, maxPct: number, grantedLabel?: string | null): string {
  if (pct >= 100 && grantedLabel) return `Ton vœu se réalise : ${grantedLabel} !`
  if (pct >= 100) return 'Ton étoile est arrivée ! Un lot t’attend : tes encadrants te diront lequel.'
  if (maxPct >= 100) return 'Ton étoile peut encore aller jusqu’à 100 % : continue comme ça !'
  return `Ton étoile peut encore avancer jusqu’à ${pctText(maxPct)}.`
}

/** Phrase de l'image pour les lecteurs d'écran (pourcentage et vœux). */
export function wishSkyLabel(pct: number, wishes: readonly LampWish[], granted?: string | null, you = false): string {
  const g = granted ? wishes.find((w) => w.id === granted) : undefined
  const list = wishes.map((w) => w.label).join(', ')
  const head = you ? `Ton étoile filante à ${pctText(pct)}` : `Étoile filante à ${pctText(pct)}`
  const to = wishes.length ? `, vers ${you ? 'tes' : 'les'} vœux : ${list}` : you ? ', tes vœux sont à choisir' : ', vœux pas encore choisis'
  return `${head}${to}${g ? `. Vœu réalisé : ${g.label}` : ''}`
}
