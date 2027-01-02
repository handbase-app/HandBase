import { playable, scoreText, summary, type FilmedMatch } from './filmedMatches'
import { resultOf, type MatchLine, type Result } from './playerMatchStats'

/*
 * Liste unique de l'onglet « Matchs » d'une fiche joueur (maquette 98 bis, 28/12) : un match = une ligne, avec ses chiffres
 * (feuille FFHB, src/playerMatchStats.ts) et, s'il est filmé, ses actions (src/filmedMatches.ts). Un match filmé sans
 * feuille reliée (matchs fictifs de l'essai) garde sa ligne. Calculs purs, testés par tools/test-liste-matchs.ts ;
 * affichage : src/components/PlayerMatchesTab.tsx.
 */

export interface MatchEntry {
  /** Identifiant de l'événement (match filmé sans feuille : son code). */
  id: string
  date: string
  line?: MatchLine
  filmed?: FilmedMatch
}

/** Une ligne par match, du plus récent au plus ancien (même jour : l'ordre des feuilles, le dernier joué en haut). */
export function matchEntries(lines: MatchLine[], filmed: FilmedMatch[]): MatchEntry[] {
  const byCode = new Map(filmed.map((m) => [m.code, m]))
  const out: MatchEntry[] = [...lines].reverse().map((line) => ({ id: line.eventId, date: line.date, line, filmed: byCode.get(line.eventId) }))
  const known = new Set(out.map((e) => e.id))
  for (const m of filmed) if (!known.has(m.code)) out.push({ id: m.code, date: m.date, filmed: m })
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

/** Ce que dit la ligne : l'adversaire, à domicile ou non, le score (son équipe d'abord) et le résultat. */
export function entryHead(e: MatchEntry): { opponent: string; home: boolean; score?: [number, number]; result?: Result; num?: string; competition?: string } {
  if (e.line) return { opponent: e.line.opponent, home: e.line.home, score: e.line.score, result: e.line.result, num: e.line.num ?? (e.filmed ? String(e.filmed.numero) : undefined), competition: e.line.competition ?? e.filmed?.competition }
  const m = e.filmed!
  const home = m.cote === 'R'
  const score: [number, number] | undefined = m.score && (home ? m.score : [m.score[1], m.score[0]])
  return { opponent: home ? m.equipes.V : m.equipes.R, home, score, result: resultOf(score), num: String(m.numero), competition: m.competition }
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`

/**
 * Faits du match : « 5 buts sur 7 tirs · 1 à 7 m · 1 × 2′ » (gardien : ses arrêts d'abord), chiffres de la feuille ; passes
 * décisives du découpage de la vidéo en plus. Seulement des faits, jamais d'étiquette.
 */
export function entryFacts(e: MatchEntry, keeper: boolean): string {
  const l = e.line
  if (!l) return summary(e.filmed!)
  const passes = e.filmed ? playable(e.filmed).filter((a) => a.type === 'passe_decisive').length : 0
  const goals = l.tirs ? `${plural(l.buts, 'but', 'buts')} sur ${plural(l.tirs, 'tir', 'tirs')}` : ''
  const saves = keeper || l.arrets ? plural(l.arrets, 'arrêt', 'arrêts') : ''
  return [
    ...(keeper ? [saves, goals] : [goals, saves]),
    l.sept ? `${l.sept} à 7 m` : '',
    passes ? plural(passes, 'passe décisive', 'passes décisives') : '',
    l.deux ? `${l.deux} × 2′` : '',
    l.avert ? `${l.avert} avert.` : '',
    l.disq ? 'disq.' : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Volley : le score de chaque set, son équipe d'abord (« 25–21 · 22–25 · 25–18 ») ; vide sinon. */
export const entrySets = (e: MatchEntry) => (e.filmed?.sets ?? []).map(([r, v]) => (e.filmed!.cote === 'R' ? `${r}–${v}` : `${v}–${r}`)).join(' · ')

/** « V 34–26 », « 34–26 » si le résultat manque, « – » sans score. */
export const entryScore = (h: { score?: [number, number]; result?: Result }) => (h.score ? [h.result, scoreText(h.score)].filter(Boolean).join(' ') : '–')
