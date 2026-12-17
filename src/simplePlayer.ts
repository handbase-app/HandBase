import type { VideoMoment } from './db'
import { passage } from './videos'

/*
 * Lecteur simple de la fiche joueur (maquette 62 v4, validée le 17/12) : calculs purs, sans React.
 * Pensé pour l'entraîneur du comité qui découvre un joueur d'un autre club : passer d'une action à l'autre, ralentir,
 * rien d'autre. Chaque action se lit telle qu'elle a été découpée (de son début à sa fin, aucune marge ajoutée).
 * Écran : src/components/SimplePlayer.tsx ; test : npx jiti tools/test-lecteur-simple.ts
 */

/**
 * Façon de lire :
 *   - « one » : une action, puis l'image reste arrêtée à sa fin ;
 *   - « chain » : les actions l'une après l'autre (« Tout enchaîner ») ;
 *   - « whole » : la vidéo d'un bout à l'autre (« Match entier ») ; ⏮ ⏭ sautent d'une action du joueur à l'autre.
 */
export type PlayMode = 'one' | 'chain' | 'whole'

/** Vitesses du bouton ralenti, dans l'ordre des appuis. */
export const RATES = [1, 0.5, 0.25] as const
export type Rate = (typeof RATES)[number]

/** Vitesse suivante : ×1 → ×½ → ×¼ → ×1. */
export function nextRate(r: number): Rate {
  const i = RATES.indexOf(r as Rate)
  return RATES[(i + 1) % RATES.length]
}

/** Libellé de la vitesse : « ×1 », « ×½ », « ×¼ ». */
export function rateLabel(r: number): string {
  return r === 0.5 ? '×½' : r === 0.25 ? '×¼' : '×1'
}

/** Délai sans geste avant que les boutons s'estompent (lecture en cours seulement). */
export const FADE_AFTER = 2000

/** Après ce temps dans une action, ⏮ la reprend à son début au lieu d'aller à la précédente (comme un lecteur de musique). */
const RESTART_AFTER = 2

/** Bornes de l'action i : début et fin (s). */
export const boundsOf = (ms: VideoMoment[], i: number) => passage(ms, i)

/** Action en cours au temps t (lecture du match entier) : la dernière commencée, -1 avant la première. */
export function indexAt(ms: VideoMoment[], t: number): number {
  let k = -1
  for (let i = 0; i < ms.length; i++) if (ms[i].at <= t + 0.25) k = i
  return k
}

/**
 * Action visée par ⏮ : dans une action lue depuis plus de 2 s, son début ; sinon la précédente (la première reste la
 * première). `i` : action en cours (-1 : avant la première).
 */
export function prevIndex(ms: VideoMoment[], i: number, t: number | undefined): number {
  if (!ms.length) return -1
  if (i < 0) return 0
  if (t !== undefined && t - ms[i].at > RESTART_AFTER) return i
  return Math.max(0, i - 1)
}

/** Action visée par ⏭ : la suivante, undefined après la dernière. */
export function nextIndex(ms: VideoMoment[], i: number): number | undefined {
  return i + 1 < ms.length ? i + 1 : undefined
}

/**
 * Que faire quand l'action i est arrivée à sa fin : passer à la suivante (enchaînement) ou s'arrêter (une action, ou la
 * dernière de l'enchaînement). Le match entier ne s'arrête jamais à la fin d'une action.
 */
export function atEnd(ms: VideoMoment[], mode: PlayMode, i: number): { next: number } | 'stop' | 'continue' {
  if (mode === 'whole') return 'continue'
  if (mode === 'chain') {
    const n = nextIndex(ms, i)
    if (n !== undefined) return { next: n }
  }
  return 'stop'
}

/**
 * L'action i est-elle finie au temps t ? `armed` : le lecteur est bien arrivé dans l'action après le saut (juste après un
 * saut, YouTube rend encore l'ancien temps, qui peut être après la fin).
 */
export function finished(ms: VideoMoment[], i: number, t: number | undefined, armed: boolean): boolean {
  if (!armed || t === undefined || !ms[i]) return false
  return t >= boundsOf(ms, i).end - 0.05
}

/** Le lecteur est-il arrivé dans l'action i (pour armer la fin) ? Petite marge : le saut arrondit le temps. */
export function reached(ms: VideoMoment[], i: number, t: number | undefined): boolean {
  if (t === undefined || !ms[i]) return false
  const { at, end } = boundsOf(ms, i)
  return t >= at - 0.5 && t < end
}

/** Compteur posé sur l'image : « 2 / 15 » (rien avant la première action du match entier). */
export function counter(ms: VideoMoment[], i: number): string {
  return i >= 0 && ms.length ? `${i + 1} / ${ms.length}` : ''
}
