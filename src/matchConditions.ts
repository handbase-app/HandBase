import { countStats, finalScore, sheetEvents, type LineStats, type Resolve, type SheetEvent } from './playerMatchStats'
import { seasonOf } from './coverage'

/*
 * Stats de match dans la liste des joueurs (maquette 72, décisions de Geoffroy du 18/12, A à I) : conditions et tri sur
 * les feuilles de match FFHB (buts, % au tir, arrêts, % d'arrêts estimé, matchs joués) sur une période (dernier match,
 * N derniers matchs, saison, depuis une date). Calculs PURS (sans base ni écran), faits sur l'appareil, testés par
 * tools/test-stats-liste.ts ; la recette (src/recipe.ts) les pose, la liste Joueurs (src/components/PlayersQuery.tsx)
 * les affiche. Rien ne part : Mistral ne reçoit que la phrase et la liste des filtres possibles.
 *
 * Même lecture que l'onglet Matchs de la fiche (src/playerMatchStats.ts : countStats, finalScore, sheetEvents) : 7 m
 * compris, tirs = buts + tirs non marqués, un match importé deux fois compté une fois, archivés comptés.
 *  - A : « dernier match » = le dernier match DU JOUEUR (pas de son équipe) ; sa date est montrée, en couleur si elle a
 *    plus de 10 jours.
 *  - B : période non dite = la saison en cours (depuis le 1er septembre).
 *  - C : « plus de 10 » garde 10 (≥), comme la taille.
 *  - D : un % au tir n'est calculé qu'à partir de 10 tirs sur la période (réglable : puce « au moins 10 tirs »).
 *  - E : % d'arrêts d'un gardien = ESTIMATION (« ≈ ») : arrêts ÷ (arrêts + buts encaissés), seulement sur les matchs où il
 *    est le seul gardien de son équipe avec des arrêts (la feuille ne dit pas qui était dans la cage à chaque but).
 *  - F : « ses derniers matchs » sans nombre = 3.
 *  - G : une condition posée sans tri trie la liste sur son chiffre (puce grise, retirable) ; voir src/recipe.ts.
 *  - H : sur la carte, le chiffre trié en gros ; l'autre chiffre sur la petite ligne.
 *  - I : dès qu'une condition de match est posée, les joueurs sans feuille sont hors de la liste ; un tri seul les met
 *    en fin de liste.
 * Seulement des faits des feuilles : aucune étiquette de jugement sur les jeunes.
 */

export type MatchStat = 'buts' | 'pct' | 'arrets' | 'pctArrets' | 'matchs'
export const MATCH_STATS: readonly MatchStat[] = ['buts', 'pct', 'arrets', 'pctArrets', 'matchs']
/** Période : les N derniers matchs du joueur (1 : son dernier match), la saison en cours, depuis une date. */
export type MatchSpan = { kind: 'last'; n: number } | { kind: 'season' } | { kind: 'since'; since: string }
export type MatchCmp = 'gte' | 'lte' | 'eq'
/** Ce qu'on compte et sur quels matchs (tri, chiffre de la carte). */
export type MatchMeasure = { stat: MatchStat; span: MatchSpan }
/** Condition : « ≥ 10 buts au dernier match » ; `n` : pourcentage de 0 à 100 pour les % ; `minTirs` : seuil du % au tir (D). */
export type MatchRule = MatchMeasure & { op: MatchCmp; n: number; minTirs?: number }

/** D : tirs minimum pour un % au tir (réglable). */
export const DEFAULT_MIN_TIRS = 10
/** F : « derniers matchs » sans nombre. */
export const DEFAULT_LAST = 3
/** A : date du dernier match en couleur au-delà de 10 jours. */
export const OLD_DAYS = 10
export const MAX_LAST = 20
/** Bornes des nombres (buts, arrêts, matchs ; les % de 0 à 100). */
export const MAX_COUNT = 1000

/** Un match d'un joueur, d'après sa feuille. */
export interface MatchRow extends LineStats {
  eventId: string
  /** AAAA-MM-JJ */
  date: string
  time: string
  team: string
  opponent: string
  /** Buts encaissés par son équipe (score final de l'adversaire). */
  encaisses: number
  /** Seul gardien de son équipe avec des arrêts sur cette feuille (E). */
  soloGk: boolean
}

// ---------- Matchs de chaque joueur ----------

/**
 * Les matchs de chaque fiche reliée à une feuille (événements non supprimés, archivés compris, un match importé deux fois
 * compté une fois), du plus ancien au plus récent. `resolve` : fiches fondues → fiche d'arrivée.
 */
export function matchRowsByPlayer(events: readonly SheetEvent[], resolve: Resolve = (id) => id): Map<string, MatchRow[]> {
  const out = new Map<string, MatchRow[]>()
  for (const e of sheetEvents([...events])) {
    const ms = e.matchSheet!
    // Actions de chaque ligne de la feuille, puis lignes de chaque fiche (une fiche peut avoir deux lignes : fusion).
    const byPl = new Map<number, { k: (typeof ms.actions)[number]['k'] }[]>()
    for (const a of ms.actions) if (a.pl !== undefined) (byPl.get(a.pl) ?? byPl.set(a.pl, []).get(a.pl)!).push(a)
    const byId = new Map<string, number[]>()
    ms.players.forEach((sp, i) => {
      if (!sp.playerId) return
      const id = resolve(sp.playerId)
      ;(byId.get(id) ?? byId.set(id, []).get(id)!).push(i)
    })
    const stats = new Map<string, LineStats>()
    for (const [id, pls] of byId) stats.set(id, countStats(pls.flatMap((i) => byPl.get(i) ?? [])))
    // Gardiens avec des arrêts, par côté (lignes de la feuille, fiches reliées ou non).
    const keepers = { home: new Set<string>(), away: new Set<string>() }
    ms.players.forEach((sp, i) => {
      const arr = countStats(byPl.get(i) ?? []).arrets
      if (arr > 0) keepers[sp.side].add(sp.playerId ? `f:${resolve(sp.playerId)}` : `l:${i}`)
    })
    const fs = finalScore(ms)
    for (const [id, pls] of byId) {
      const side = ms.players[pls[0]].side
      const st = stats.get(id)!
      const row: MatchRow = {
        ...st,
        eventId: e.id,
        date: e.date,
        time: ms.time ?? '',
        team: side === 'home' ? ms.home : ms.away,
        opponent: side === 'home' ? ms.away : ms.home,
        encaisses: fs ? (side === 'home' ? fs[1] : fs[0]) : 0,
        soloGk: st.arrets > 0 && keepers[side].size === 1 && !!fs,
      }
      ;(out.get(id) ?? out.set(id, []).get(id)!).push(row)
    }
  }
  for (const rows of out.values()) rows.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.eventId.localeCompare(b.eventId))
  return out
}

// ---------- Période, valeur, condition ----------

/** Matchs de la période (jamais après aujourd'hui), du plus ancien au plus récent. */
export function spanRows(rows: readonly MatchRow[], span: MatchSpan, today: string): MatchRow[] {
  const past = rows.filter((r) => r.date <= today)
  if (span.kind === 'last') return past.slice(-Math.max(1, span.n))
  const from = span.kind === 'season' ? seasonOf(today).from : span.since
  return past.filter((r) => r.date >= from)
}

export type MatchTotals = { matchs: number; buts: number; tirs: number; arrets: number; sept: number; solo: number; soloArrets: number; soloEnc: number }

export function matchTotals(rows: readonly MatchRow[]): MatchTotals {
  const t: MatchTotals = { matchs: rows.length, buts: 0, tirs: 0, arrets: 0, sept: 0, solo: 0, soloArrets: 0, soloEnc: 0 }
  for (const r of rows) {
    t.buts += r.buts
    t.tirs += r.tirs
    t.arrets += r.arrets
    t.sept += r.sept
    if (r.soloGk) {
      t.solo++
      t.soloArrets += r.arrets
      t.soloEnc += r.encaisses
    }
  }
  return t
}

export type MatchValue = { value?: number; rows: MatchRow[]; t: MatchTotals }

/**
 * Chiffre d'un joueur sur une période. undefined : aucune feuille (I), aucun match sur la période (buts, % et arrêts),
 * moins de `minTirs` tirs (% au tir, D), jamais seul gardien avec des arrêts (% d'arrêts, E). « Matchs joués » : 0 si le
 * joueur a des feuilles mais aucun match sur la période.
 */
export function matchValue(all: readonly MatchRow[] | undefined, m: MatchMeasure & { minTirs?: number }, today: string): MatchValue {
  const rows = all?.length ? spanRows(all, m.span, today) : []
  const t = matchTotals(rows)
  if (!all?.length) return { rows, t }
  let value: number | undefined
  switch (m.stat) {
    case 'matchs':
      value = rows.length
      break
    case 'buts':
      value = rows.length ? t.buts : undefined
      break
    case 'arrets':
      value = rows.length ? t.arrets : undefined
      break
    case 'pct':
      value = rows.length && t.tirs > 0 && t.tirs >= (m.minTirs ?? DEFAULT_MIN_TIRS) ? (100 * t.buts) / t.tirs : undefined
      break
    case 'pctArrets': {
      const d = t.soloArrets + t.soloEnc
      value = t.solo && d > 0 ? (100 * t.soloArrets) / d : undefined
      break
    }
  }
  return { value, rows, t }
}

/** La valeur passe-t-elle la condition ? (% : comparés au pourcentage arrondi à l'unité, comme affiché.) */
export function matchOk(rule: Pick<MatchRule, 'stat' | 'op' | 'n'>, value: number | undefined): boolean {
  if (value === undefined) return false
  const v = isPct(rule.stat) ? Math.round(value) : value
  return rule.op === 'gte' ? v >= rule.n : rule.op === 'lte' ? v <= rule.n : v === rule.n
}

export const isPct = (s: MatchStat) => s === 'pct' || s === 'pctArrets'
/** Seuil de tirs effectif d'une condition (0 : aucun seuil ; seulement pour le % au tir). */
export const minTirsOf = (r: Pick<MatchRule, 'stat' | 'minTirs'>) => (r.stat === 'pct' ? (r.minTirs ?? DEFAULT_MIN_TIRS) : 0)

export const sameSpan = (a: MatchSpan, b: MatchSpan) => a.kind === b.kind && (a.kind !== 'last' || a.n === (b as { n: number }).n) && (a.kind !== 'since' || a.since === (b as { since: string }).since)
export const sameMeasure = (a: MatchMeasure, b: MatchMeasure) => a.stat === b.stat && sameSpan(a.span, b.span)

// ---------- Relecture (adresse, stockage, réponse du modèle déjà lue) ----------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

export function cleanMatchSpan(v: unknown): MatchSpan | undefined {
  if (!isObj(v)) return undefined
  if (v.kind === 'season') return { kind: 'season' }
  if (v.kind === 'since') return isDay(v.since) ? { kind: 'since', since: v.since } : undefined
  if (v.kind === 'last') return typeof v.n === 'number' && Number.isInteger(v.n) && v.n >= 1 && v.n <= MAX_LAST ? { kind: 'last', n: v.n } : undefined
  return undefined
}

export function cleanMatchMeasure(v: unknown): MatchMeasure | undefined {
  if (!isObj(v) || !MATCH_STATS.includes(v.stat as MatchStat)) return undefined
  const span = cleanMatchSpan(v.span)
  return span ? { stat: v.stat as MatchStat, span } : undefined
}

/** Bornes d'un seuil : 0 à 100 pour un %, 0 à 1000 sinon ; entier. */
export const matchBound = (s: MatchStat) => (isPct(s) ? 100 : MAX_COUNT)

export function cleanMatchRules(v: unknown): MatchRule[] {
  const out: MatchRule[] = []
  for (const x of Array.isArray(v) ? v.slice(0, 6) : []) {
    const m = cleanMatchMeasure(x)
    if (!m || !isObj(x)) continue
    const op = (['gte', 'lte', 'eq'] as const).find((o) => o === x.op)
    const n = typeof x.n === 'number' && Number.isInteger(x.n) && x.n >= 0 && x.n <= matchBound(m.stat) ? x.n : undefined
    if (!op || n === undefined) continue
    const rule: MatchRule = { ...m, op, n }
    if (m.stat === 'pct' && typeof x.minTirs === 'number' && Number.isInteger(x.minTirs) && x.minTirs >= 0 && x.minTirs <= 200 && x.minTirs !== DEFAULT_MIN_TIRS) rule.minTirs = x.minTirs
    out.push(rule)
  }
  return out
}

// ---------- Mots ----------

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim()

/** Ce qu'on compte, d'après un mot (« buts », « pct_tir », « réussite au tir », « arrêts », « matchs joués ») ; undefined sinon. */
export function matchStatOfWord(v: unknown): MatchStat | undefined {
  if (typeof v !== 'string') return undefined
  const s = fold(v)
  if (!s) return undefined
  if (/(pct|pourcentage|%|taux|reussite|ratio|efficacite).*arret|arret.*(pct|pourcentage|%|taux)/.test(s)) return 'pctArrets'
  if (/(pct|pourcentage|%|taux|reussite|ratio|efficacite|adresse)( au| de| d)? ?tir|^tir.*(pct|pourcentage|%|taux|reussite)|^(pct|pourcentage|reussite|adresse|efficacite)$/.test(s)) return 'pct'
  if (/^arrets?\b|^parades?\b/.test(s)) return 'arrets'
  if (/^(buts?|buteurs?|buteuses?|goals?)\b/.test(s)) return 'buts'
  if (/^(matchs?|matches|rencontres?|feuilles?)( joues?| disputes?)?$|^(nombre de )?matchs? joues?$|^matchs joues$/.test(s)) return 'matchs'
  return undefined
}

const WEEKDAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.']
/** « sam. 13/12 » ; une autre année : « sam. 13/12/2025 ». */
export function matchDay(day: string, today: string): string {
  const d = new Date(`${day}T12:00:00Z`)
  const wd = Number.isFinite(d.getTime()) ? `${WEEKDAYS[d.getUTCDay()]} ` : ''
  return `${wd}${day.slice(8, 10)}/${day.slice(5, 7)}${day.slice(0, 4) === today.slice(0, 4) ? '' : `/${day.slice(0, 4)}`}`
}
const dmy = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`

/** Jours entre deux dates AAAA-MM-JJ. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
/** A : date en couleur au-delà de 10 jours. */
export const isOld = (day: string, today: string) => daysBetween(day, today) > OLD_DAYS

const fr = (n: number, d = 1) => n.toLocaleString('fr-FR', { maximumFractionDigits: d })
const OP_TEXT: Record<MatchCmp, string> = { gte: '≥', lte: '≤', eq: '=' }

/** Nom de ce qu'on compte, accordé : « but » / « buts », « % au tir »… */
export function statUnit(s: MatchStat, n = 2): string {
  switch (s) {
    case 'buts':
      return n > 1 ? 'buts' : 'but'
    case 'arrets':
      return n > 1 ? 'arrêts' : 'arrêt'
    case 'matchs':
      return n > 1 ? 'matchs joués' : 'match joué'
    case 'pct':
      return '% au tir'
    case 'pctArrets':
      return '% d’arrêts'
  }
}

/** Libellés des choix de « Compter » (fenêtre Filtres). */
export const STAT_LABEL: Record<MatchStat, string> = { buts: 'Buts', pct: '% au tir', arrets: 'Arrêts', pctArrets: '% d’arrêts', matchs: 'Matchs joués' }

/** « au dernier match », « sur ses 3 derniers matchs », « sur la saison », « depuis le 01/11 ». */
export function spanText(span: MatchSpan): string {
  if (span.kind === 'last') return span.n === 1 ? 'au dernier match' : `sur ses ${span.n} derniers matchs`
  if (span.kind === 'season') return 'sur la saison'
  return `depuis le ${dmy(span.since)}`
}

/** Condition en clair (pastille) : « ≥ 10 buts au dernier match », « ≥ 70 % au tir depuis le 01/11 ». */
export function ruleText(r: MatchRule): string {
  const op = OP_TEXT[r.op]
  if (isPct(r.stat)) return `${op} ${r.n} ${statUnit(r.stat)} ${spanText(r.span)}`
  return `${op} ${r.n} ${statUnit(r.stat, r.n)} ${spanText(r.span)}`
}

/** Titre du réglage d'une condition : « Buts au dernier match ». */
export function ruleTitle(m: MatchMeasure): string {
  return `${STAT_LABEL[m.stat]} ${spanText(m.span)}`
}

/** Tri en clair : « buts, du plus au moins » (période dite si aucune condition ne la donne déjà : « buts sur la saison, … »). */
export function sortText(m: MatchMeasure, dir: 'asc' | 'desc', withSpan: boolean): string {
  const what = statUnit(m.stat)
  return `${what}${withSpan ? ` ${spanText(m.span)}` : ''}, ${dir === 'desc' ? 'du plus au moins' : 'du moins au plus'}`
}

/** Puce pointillée du seuil de tirs (D). */
export const minTirsText = (n: number) => `au moins ${n} tir${n > 1 ? 's' : ''}`

/** Chiffre en clair : « 13 », « 78 % », « ≈ 36 % » ; « – » sans valeur. */
export function valueBig(stat: MatchStat, v: number | undefined): string {
  if (v === undefined) return '–'
  if (stat === 'pct') return `${Math.round(v)} %`
  if (stat === 'pctArrets') return `≈ ${Math.round(v)} %`
  return fr(v, 0)
}

/** Unité sous le chiffre : « buts », « au tir », « arrêts », « d'arrêts », « matchs ». */
export function valueUnit(stat: MatchStat, v: number | undefined): string {
  switch (stat) {
    case 'buts':
      return v === 1 ? 'but' : 'buts'
    case 'arrets':
      return v === 1 ? 'arrêt' : 'arrêts'
    case 'matchs':
      return v === 1 ? 'match' : 'matchs'
    case 'pct':
      return 'au tir'
    case 'pctArrets':
      return 'd’arrêts'
  }
}

// ---------- Chiffre de la carte (H) ----------

export type Seg = { t: string; old?: boolean; est?: boolean }
export type MatchFigure = { stat: MatchStat; value?: number; big: string; unit: string; segs: Seg[] }

/** % d'arrêts estimé en clair (E) : « ≈ 36 % d'arrêts, estimé sur 6 matchs » ; jamais seul gardien : dit tel quel. */
function keeperPctSeg(t: MatchTotals): Seg {
  const d = t.soloArrets + t.soloEnc
  if (!t.solo || !d) return { t: '% d’arrêts : – (jamais seul gardien avec arrêts)' }
  return { t: `≈ ${Math.round((100 * t.soloArrets) / d)} % d’arrêts, estimé sur ${t.solo} match${t.solo > 1 ? 's' : ''}`, est: true }
}

/**
 * Le chiffre en gros d'une carte et sa petite ligne (H) : `main` (le tri, sinon la première condition) ; les autres
 * conditions (`others`) ajoutent leur chiffre à la petite ligne. undefined : le joueur n'a aucune feuille.
 */
export function matchFigure(all: readonly MatchRow[] | undefined, main: MatchMeasure & { minTirs?: number }, others: readonly (MatchMeasure & { minTirs?: number })[], today: string): MatchFigure | undefined {
  if (!all?.length) return undefined
  const mv = matchValue(all, main, today)
  const { rows, t } = mv
  const segs: Seg[] = []
  const last = rows.at(-1) ?? all.filter((r) => r.date <= today).at(-1)
  const lastSeg = (prefix: string): Seg | undefined => (last ? { t: `${prefix}${matchDay(last.date, today)}`, old: isOld(last.date, today) } : undefined)
  const keeper = t.arrets > 0 || main.stat === 'arrets' || main.stat === 'pctArrets'
  const per = (x: number) => (t.matchs ? fr(x / t.matchs) : '–')
  if (main.span.kind === 'last' && main.span.n === 1) {
    // Son dernier match (A) : la date (en couleur au-delà de 10 jours), l'adversaire, buts sur tirs ou arrêts.
    const s = lastSeg('dernier match ')
    if (s) segs.push(s)
    if (last) segs.push({ t: `contre ${last.opponent}` })
    if (last && (main.stat === 'buts' || main.stat === 'pct' || main.stat === 'matchs')) segs.push({ t: `${last.buts}/${last.tirs} au tir` })
    if (last && main.stat === 'pctArrets') segs.push({ t: `${last.arrets} arrêt${last.arrets > 1 ? 's' : ''}` })
    if (last && main.stat === 'arrets' && last.soloGk) segs.push(keeperPctSeg(t))
  } else if (main.span.kind === 'last') {
    const k = rows.length
    if (main.stat === 'buts') segs.push({ t: `${k} match${k > 1 ? 's' : ''} : ${rows.map((r) => r.buts).join(' · ')}` }, { t: `${t.buts}/${t.tirs} au tir` })
    else if (main.stat === 'pct') segs.push({ t: `${t.buts} but${t.buts > 1 ? 's' : ''} sur ${t.tirs} tir${t.tirs > 1 ? 's' : ''}` }, { t: `${k} match${k > 1 ? 's' : ''}` })
    else if (main.stat === 'arrets') segs.push({ t: `${k} match${k > 1 ? 's' : ''} : ${rows.map((r) => r.arrets).join(' · ')}` }, keeperPctSeg(t))
    else if (main.stat === 'pctArrets') segs.push({ t: `${t.arrets} arrêt${t.arrets > 1 ? 's' : ''}` }, keeperPctSeg(t))
    const s = lastSeg('dernier : ')
    if (s && (s.old || main.stat === 'matchs')) segs.push(s)
  } else {
    const k = t.matchs
    if (main.stat === 'buts') segs.push({ t: `${k} match${k > 1 ? 's' : ''} · ${per(t.buts)} par match` })
    else if (main.stat === 'pct') segs.push({ t: `${t.buts} but${t.buts > 1 ? 's' : ''} sur ${t.tirs} tir${t.tirs > 1 ? 's' : ''}` }, { t: `${k} match${k > 1 ? 's' : ''}` })
    else if (main.stat === 'arrets') segs.push({ t: `${k} match${k > 1 ? 's' : ''} · ${per(t.arrets)} par match` }, ...(keeper ? [keeperPctSeg(t)] : []))
    else if (main.stat === 'pctArrets') segs.push({ t: `${t.arrets} arrêt${t.arrets > 1 ? 's' : ''}` }, keeperPctSeg(t))
    const s = lastSeg('dernier : ')
    if (s && (s.old || main.stat === 'matchs')) segs.push(s)
  }
  // % au tir sous le seuil de tirs (D) : dit, sans chiffre.
  if (main.stat === 'pct' && mv.value === undefined && t.tirs > 0) segs.push({ t: `moins de ${main.minTirs ?? DEFAULT_MIN_TIRS} tirs` })
  // H : les autres conditions, leur chiffre sur la petite ligne.
  for (const o of others) {
    if (sameMeasure(o, main)) continue
    const v = matchValue(all, o, today).value
    segs.push({ t: `${valueBig(o.stat, v)} ${o.stat === 'pct' || o.stat === 'pctArrets' ? valueUnit(o.stat, v) : statUnit(o.stat, v ?? 0)} ${spanText(o.span)}`, est: o.stat === 'pctArrets' })
  }
  return { stat: main.stat, value: mv.value, big: valueBig(main.stat, mv.value), unit: valueUnit(main.stat, mv.value), segs }
}

/** Réglages par défaut d'une nouvelle condition (fenêtre Filtres) : seuil courant de chaque chiffre. */
export function defaultRule(stat: MatchStat): MatchRule {
  switch (stat) {
    case 'buts':
      return { stat, span: { kind: 'last', n: 1 }, op: 'gte', n: 5 }
    case 'pct':
      return { stat, span: { kind: 'season' }, op: 'gte', n: 60 }
    case 'arrets':
      return { stat, span: { kind: 'last', n: 1 }, op: 'gte', n: 5 }
    case 'pctArrets':
      return { stat, span: { kind: 'season' }, op: 'gte', n: 30 }
    case 'matchs':
      return { stat, span: { kind: 'season' }, op: 'gte', n: 5 }
  }
}

// ---------- Classement : « les N premiers », rang, mis de côté (maquette 72, écarts 1 à 3, 21/12) ----------

/**
 * Clé d'égalité d'un chiffre trié (ex aequo, rang) : un % est comparé arrondi à l'unité, comme affiché (« 70 % » et
 * « 70 % » ont le même rang) ; undefined : sans valeur.
 */
export function tieKey(stat: MatchStat, v: number | null | undefined): number | undefined {
  if (v === null || v === undefined || !Number.isFinite(v)) return undefined
  return isPct(stat) ? Math.round(v) : v
}

/**
 * « Les N premiers » d'un classement déjà trié (clés de tieKey, sans valeur en fin) : nombre de lignes gardées, N plus
 * les ex aequo du N-ième (même clé) ; jamais une ligne sans valeur.
 */
export function topCount(keys: readonly (number | undefined)[], n: number): number {
  const valued = keys.findIndex((k) => k === undefined)
  const m = valued < 0 ? keys.length : valued
  let end = Math.min(Math.max(0, Math.floor(n)), m)
  if (!end) return 0
  const last = keys[end - 1]
  while (end < m && keys[end] === last) end++
  return end
}

/** Rangs d'un classement déjà trié : 1, 2, 2, 4 (ex aequo au même rang) ; undefined : sans valeur, pas de rang. */
export function competitionRanks(keys: readonly (number | undefined)[]): (number | undefined)[] {
  let rank = 0
  return keys.map((k, i) => {
    if (k === undefined) return undefined
    if (i === 0 || k !== keys[i - 1]) rank = i + 1
    return rank
  })
}

/**
 * Mis de côté par le minimum de tirs (D) : le joueur passerait la condition de % au tir sans ce minimum (au moins un tir
 * sur la période), mais il a moins de tirs. Faux pour toute autre condition, ou sans minimum.
 */
export function setAsideByMinTirs(all: readonly MatchRow[] | undefined, rule: MatchRule, today: string): boolean {
  const min = minTirsOf(rule)
  if (!min || !all?.length) return false
  const mv = matchValue(all, { ...rule, minTirs: 0 }, today)
  return mv.t.tirs < min && matchOk(rule, mv.value)
}

/** Tirs du joueur sur la période d'une condition (pour baisser le minimum jusqu'aux mis de côté). */
export const tirsOn = (all: readonly MatchRow[] | undefined, m: MatchMeasure, today: string) => matchTotals(all?.length ? spanRows(all, m.span, today) : []).tirs

/** Ligne des mis de côté : « 2 autres à ≥ 70 % avec moins de 10 tirs » (faits seulement). */
export function setAsideText(n: number, rule: MatchRule): string {
  return `${n} autre${n > 1 ? 's' : ''} à ${OP_TEXT[rule.op]} ${rule.n} % avec moins de ${minTirsOf(rule)} tirs`
}
