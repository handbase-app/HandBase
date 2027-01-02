import { sorteOf, type Sorte } from './actionFrise'
import { actionLabel } from './filmedMatches'
import type { ActionKind, MatchSheet, Side } from './matchSheet'
import { joueurDe, nomDe, pointsOf, precisionsOf } from './studioActions'

/*
 * Encart de l'action en cours, en bas au milieu de la vidéo (maquette 76, validée le 21/12 : « Oui à tout »).
 * « But · Hugo M. · 43′ · 21–18 », « 2 minutes · Léo R. [Lorgues] · 38′ ». Il paraît 1 s avant l'action et s'efface 3 s
 * après. Ses actions quand on les enchaîne ; tout le déroulé de la feuille (les deux équipes) sur le match entier, la frise
 * restant celle du joueur. Noms : prénom + initiale, adversaires compris, avec leur club ; un joueur sans fiche reliée :
 * son numéro. Un point de la couleur de la frise (sanctions en rouge).
 * Deuxième ligne, seulement si l'on en sait plus (maquette 99, idée B, 29/12) : « Passe de Léo R. · tir à 9 m », « Arrêté par
 * Sacha P. » ; et les actions pointées dans Studio que la feuille n'a pas (« Marcher », « Interception ») : studioActions.ts.
 * Calculs purs (test : npx jiti tools/test-encart-actions.ts) ; affichage : src/components/SimplePlayer.tsx.
 */

/** Couleur du point : celles de la frise, plus le rouge des sanctions. */
export type Teinte = Sorte | 'sanction'

export interface Encart {
  /** Instant de l'action dans la vidéo entière (s, calage). */
  instant: number
  /** « But », « 2 minutes »… */
  texte: string
  /** « Hugo M. », « n° 7 » ; absent : action d'équipe (temps mort). */
  qui?: string
  /** Club de l'autre équipe (ou de l'équipe du temps mort). */
  club?: string
  /** Minute de jeu (1 = première minute). */
  minute?: number
  /** Volley : le set, à la place de la minute. */
  set?: number
  /** Score après l'action, « 21–18 ». */
  score?: string
  /** Deuxième ligne : « Passe de Léo R. · tir à 9 m ». */
  plus?: string
  teinte: Teinte
}

/** L'encart paraît AVANT s avant l'action et reste APRES s après. */
export const AVANT = 1
export const APRES = 3

/** Encart à montrer à l'instant t (le plus récent dont la fenêtre couvre t), ou rien. */
export function encartAt(es: readonly Encart[], t: number | undefined): Encart | undefined {
  if (t === undefined || !isFinite(t)) return undefined
  let best: Encart | undefined
  for (const e of es) if (t >= e.instant - AVANT && t <= e.instant + APRES && (!best || e.instant >= best.instant)) best = e
  return best
}

/** « Hugo M. » (prénom + initiale du nom). */
export function nomCourt(first?: string, last?: string): string | undefined {
  const f = (first ?? '').trim()
  const l = (last ?? '').trim()
  if (!f && !l) return undefined
  if (!f) return `${l.charAt(0).toUpperCase()}.`
  return l ? `${f} ${l.charAt(0).toUpperCase()}.` : f
}

/** Mots de l'encart pour une ligne de la feuille (l'« autre » de la feuille n'est pas montré : commotion…). */
const TEXTE: Partial<Record<ActionKind, string>> = {
  but: 'But',
  but7: 'But 7 m',
  tir: 'Tir',
  tir7: 'Tir 7 m',
  arret: 'Arrêt',
  arret7: 'Arrêt 7 m',
  '2mn': '2 minutes',
  avert: 'Avertissement',
  disq: 'Disqualification',
  bleu: 'Carton bleu',
  tm: 'Temps mort',
}

const TEINTE: Record<ActionKind, Teinte> = {
  but: 'but',
  but7: 'but',
  tir: 'tir',
  tir7: 'tir',
  arret: 'arret',
  arret7: 'arret',
  '2mn': 'sanction',
  avert: 'sanction',
  disq: 'sanction',
  bleu: 'sanction',
  tm: 'autre',
  autre: 'autre',
}

const minuteDe = (t: number) => (t < 0 ? undefined : Math.floor(t / 60) + 1)

/**
 * Déroulé complet d'une feuille calée, en encarts : chaque ligne placée sur la vidéo (`instantOf(i)`, vidéo entière), les
 * deux équipes, et les actions pointées dans Studio. Un tir et l'arrêt du même moment : un seul encart, celui du tir. `cote` : côté du joueur de la fiche (le club est écrit pour l'autre côté) ; `nameOf` : nom court d'une fiche.
 */
export function derouleOf(
  ms: Pick<MatchSheet, 'actions' | 'players' | 'home' | 'away' | 'sync'>,
  instantOf: (i: number) => number | undefined,
  cote: Side,
  nameOf: (playerId: string) => string | undefined,
): Encart[] {
  const out: Encart[] = []
  const pr = precisionsOf(ms)
  const equipe = (side?: Side) => (side === 'home' ? ms.home : side === 'away' ? ms.away : undefined)
  const fondus = new Set<number>()
  for (const [tir, arret] of pr.arretDe) {
    const [v, w] = [instantOf(tir), instantOf(arret)]
    if (v !== undefined && w !== undefined && Math.abs(v - w) <= AVANT + APRES) fondus.add(arret)
  }
  ms.actions.forEach((a, i) => {
    const texte = TEXTE[a.k]
    const v = instantOf(i)
    if (!texte || fondus.has(i) || v === undefined || !isFinite(v)) return
    const sp = a.pl !== undefined ? ms.players[a.pl] : undefined
    const side = sp?.side ?? a.side
    const qui = nomDe(ms, a.pl, nameOf)
    const team = equipe(side)
    const club = team && (side !== cote || !sp) ? team : undefined
    out.push({ instant: Math.round(v), texte, qui, club, minute: minuteDe(a.t), score: `${a.s[0]}–${a.s[1]}`, plus: pr.plus(i, nameOf), teinte: TEINTE[a.k] })
  })
  for (const p of pointsOf(ms.sync)) {
    const pl = joueurDe(ms, p.e, p.n)
    const club = p.e !== cote || pl === undefined ? equipe(p.e) : undefined
    out.push({ instant: Math.round(p.v), texte: actionLabel({ type: p.k, sous: p.s }), qui: nomDe(ms, pl, nameOf), club, minute: p.t === undefined ? undefined : minuteDe(p.t), teinte: sorteOf({ type: p.k }) })
  }
  return out.sort((x, y) => x.instant - y.instant)
}
