import { CLIP_DUR, CLIP_LEAD, sheetPlayersOf, timelineOf, type ActionKind, type MatchSheet, type Side, type StoredAction } from './matchSheet'
import type { FilmedAction, FilmedMatch } from './filmedMatches'
import { derouleOf } from './actionEncart'
import { joueurDe, pointsOf, precisionsOf } from './studioActions'
import type { StudioRole, StudioType } from './filmedMatches'

/*
 * Onglet « Matchs » de la fiche d'un joueur (maquette 61, écrans 2 et 2b) et « Matchs filmés » en installation réelle :
 * tout est lu dans les feuilles de match FFHB importées avec les événements (HBEvent.matchSheet, src/matchSheet.ts), y
 * compris celles des événements archivés (autres matchs de la poule : cachés des listes, comptés ici).
 *
 * Sens des actions de la feuille (déroulé) : « But » et « But 7m » = but marqué ; « Tir » et « Tir 7m » = tir non marqué
 * (la colonne « Tirs » de la feuille compte les buts ET les tirs non marqués) ; « Arrêt » et « Arrêt 7m » = arrêt du
 * gardien (attribué au gardien). Donc : tirs = buts + tirs non marqués, 7 m compris.
 *
 * Seulement des faits de la feuille (buts, tirs, 7 m, 2′, avertissements, arrêts, ratios) : aucune étiquette de jugement.
 * Calculs purs (testés par tools/test-stats-matchs.ts) ; affichage : src/components/PlayerMatchesTab.tsx.
 */

/** Ce que le calcul lit d'un événement (HBEvent). */
export interface SheetEvent {
  id: string
  date: string
  name?: string
  deleted?: boolean
  archived?: boolean
  updatedAt?: number
  matchSheet?: MatchSheet
}

/** Ce que le calcul lit d'un lien vidéo (Video). */
export interface VideoLink {
  id: string
  targetKind: string
  targetId: string
  url: string
  deleted?: boolean
}

export type Result = 'V' | 'N' | 'D'

/** Statistiques d'un joueur dans un match, d'après le déroulé. */
export interface LineStats {
  /** Buts marqués (7 m compris). */
  buts: number
  /** Tirs : buts + tirs non marqués (7 m compris). */
  tirs: number
  /** Buts sur 7 m. */
  sept: number
  /** Tirs à 7 m (marqués ou non). */
  tirs7: number
  /** Exclusions de 2 minutes. */
  deux: number
  avert: number
  disq: number
  /** Arrêts (gardien), 7 m compris. */
  arrets: number
}

/** Un match du joueur (ligne de l'onglet Matchs). */
export interface MatchLine extends LineStats {
  eventId: string
  /** AAAA-MM-JJ */
  date: string
  competition?: string
  /** Son équipe, et celle d'en face (noms écrits sur la feuille). */
  team: string
  opponent: string
  /** Il jouait à domicile (équipe recevante). */
  home: boolean
  /** Score final, son équipe d'abord. */
  score?: [number, number]
  result?: Result
  /** Gardien sur cette feuille (a des arrêts). */
  gk: boolean
  /** N° de maillot. */
  num?: string
  archived: boolean
  /**
   * Vidéo du match calée (lien vidéo de l'événement + calage) avec au moins une de ses actions placée dessus : ▶ mène à
   * ses actions (onglet Matchs).
   */
  filmed: boolean
}

const EMPTY: LineStats = { buts: 0, tirs: 0, sept: 0, tirs7: 0, deux: 0, avert: 0, disq: 0, arrets: 0 }

/** Compte les actions d'une liste (celles d'un joueur). */
export function countStats(actions: Pick<StoredAction, 'k'>[]): LineStats {
  const s = { ...EMPTY }
  for (const a of actions) {
    const k: ActionKind = a.k
    if (k === 'but' || k === 'but7') s.buts++
    if (k === 'but' || k === 'but7' || k === 'tir' || k === 'tir7') s.tirs++
    if (k === 'but7') s.sept++
    if (k === 'but7' || k === 'tir7') s.tirs7++
    if (k === '2mn') s.deux++
    if (k === 'avert') s.avert++
    if (k === 'disq') s.disq++
    if (k === 'arret' || k === 'arret7') s.arrets++
  }
  return s
}

/** Score final [recevant, visiteur] : celui de la feuille, sinon celui de la dernière action. */
export const finalScore = (ms: Pick<MatchSheet, 'score' | 'actions'>): [number, number] | undefined => ms.score ?? ms.actions.at(-1)?.s

/** Résultat du point de vue de l'équipe d'abord (V, N, D). */
export function resultOf(score?: [number, number]): Result | undefined {
  if (!score) return undefined
  return score[0] > score[1] ? 'V' : score[0] < score[1] ? 'D' : 'N'
}

/** Feuille calée sur une vidéo (au moins un repère posé) : ses actions ont un temps vidéo. */
const isSynced = (ms: MatchSheet) => !!ms.sync && (Object.keys(ms.sync.marks ?? {}).length > 0 || Object.keys(ms.sync.fix ?? {}).length > 0)

/**
 * Vidéo du match d'un événement : le lien vidéo de l'événement utilisé pour le calage (sync.videoId), sinon l'adresse
 * gardée avec le calage (sync.url) ; undefined si la feuille n'est pas calée ou si le lien a été retiré.
 */
export function matchVideo(ev: Pick<SheetEvent, 'id' | 'matchSheet'>, videos: VideoLink[]): { id?: string; url: string } | undefined {
  const ms = ev.matchSheet
  if (!ms || !isSynced(ms)) return undefined
  const s = ms.sync!
  if (s.videoId) {
    const v = videos.find((x) => x.id === s.videoId)
    if (v) return v.deleted || !v.url ? undefined : { id: v.id, url: v.url }
  }
  if (!s.url) return undefined
  const same = videos.find((x) => !x.deleted && x.targetKind === 'event' && x.targetId === ev.id && x.url === s.url)
  return { id: same?.id, url: s.url }
}

/** Clé d'un match : code de la feuille, sinon date et équipes (le même match importé dans deux événements compte une fois). */
const matchKey = (e: SheetEvent) => e.matchSheet!.code || `${e.date}|${e.matchSheet!.home}|${e.matchSheet!.away}`

/**
 * Événements avec une feuille, une seule fois par match : pas supprimés ; en double, celui qui est calé sur une vidéo,
 * sinon le plus récent. Archivés compris.
 */
export function sheetEvents<T extends SheetEvent>(events: T[], videos: VideoLink[] = []): T[] {
  const best = new Map<string, T>()
  const rank = (e: T) => (matchVideo(e, videos) ? 1 : 0)
  for (const e of events) {
    if (e.deleted || !e.matchSheet?.players?.length) continue
    const k = matchKey(e)
    const cur = best.get(k)
    if (!cur || rank(e) > rank(cur) || (rank(e) === rank(cur) && (e.updatedAt ?? 0) > (cur.updatedAt ?? 0))) best.set(k, e)
  }
  return [...best.values()]
}

/** Identité d'une fiche (fiches fondues : l'ancienne rend l'actuelle). */
export type Resolve = (id: string) => string
const same: Resolve = (id) => id

/** Ligne d'un joueur dans un match, ou undefined s'il n'est pas relié à la feuille. */
export function matchLineOf(ev: SheetEvent, videos: VideoLink[], playerId: string, resolve: Resolve = same): MatchLine | undefined {
  const ms = ev.matchSheet
  if (!ms) return undefined
  const pls = sheetPlayersOf(ms, playerId, resolve)
  if (!pls.length) return undefined
  const sp = ms.players[pls[0]]
  const side: Side = sp.side
  const stats = countStats(ms.actions.filter((a) => a.pl !== undefined && pls.includes(a.pl)))
  const fs = finalScore(ms)
  const score: [number, number] | undefined = fs ? (side === 'home' ? [fs[0], fs[1]] : [fs[1], fs[0]]) : undefined
  return {
    eventId: ev.id,
    date: ev.date,
    competition: ms.competition,
    team: side === 'home' ? ms.home : ms.away,
    opponent: side === 'home' ? ms.away : ms.home,
    home: side === 'home',
    score,
    result: resultOf(score),
    gk: pls.some((i) => ms.players[i].gk) || stats.arrets > 0,
    num: sp.num,
    archived: !!ev.archived,
    filmed: !!filmedFromEvent(ev, videos, playerId, resolve)?.actions.length,
    ...stats,
  }
}

/** Les matchs du joueur, du plus ancien au plus récent (même date : l'heure de la feuille). */
export function playerMatchLines(events: SheetEvent[], videos: VideoLink[], playerId: string, resolve: Resolve = same): MatchLine[] {
  const evs = sheetEvents(events, videos)
  const time = new Map(evs.map((e) => [e.id, e.matchSheet?.time ?? '']))
  return evs
    .flatMap((e) => matchLineOf(e, videos, playerId, resolve) ?? [])
    .sort((a, b) => a.date.localeCompare(b.date) || (time.get(a.eventId) ?? '').localeCompare(time.get(b.eventId) ?? '') || a.eventId.localeCompare(b.eventId))
}

/** Gardien sur la saison : gardien sur la majorité de ses feuilles. */
export const isKeeper = (lines: Pick<MatchLine, 'gk'>[]) => lines.length > 0 && lines.filter((l) => l.gk).length * 2 >= lines.length

/** Rapport a / b, undefined si b = 0. */
const ratio = (a: number, b: number) => (b > 0 ? a / b : undefined)

export interface Totals extends LineStats {
  matchs: number
  /** Buts / tirs (0 à 1), undefined sans tir. */
  pct?: number
  butsParMatch?: number
  arretsParMatch?: number
  deuxParMatch?: number
}

export function totals(lines: LineStats[]): Totals {
  const t = { ...EMPTY }
  for (const l of lines) for (const k of Object.keys(EMPTY) as (keyof LineStats)[]) t[k] += l[k]
  const n = lines.length
  return { ...t, matchs: n, pct: ratio(t.buts, t.tirs), butsParMatch: ratio(t.buts, n), arretsParMatch: ratio(t.arrets, n), deuxParMatch: ratio(t.deux, n) }
}

/** % au tir sur les `window` derniers matchs à chaque match (courbe du Suivi) ; undefined sans tir sur la fenêtre. */
export function rollingPct(lines: Pick<LineStats, 'buts' | 'tirs'>[], window = 3): (number | undefined)[] {
  return lines.map((_, i) => {
    const part = lines.slice(Math.max(0, i - window + 1), i + 1)
    return ratio(
      part.reduce((s, l) => s + l.buts, 0),
      part.reduce((s, l) => s + l.tirs, 0),
    )
  })
}

/** Moyenne glissante d'une valeur sur les `window` derniers matchs (arrêts d'un gardien). */
export function rollingMean(values: number[], window = 3): number[] {
  return values.map((_, i) => {
    const part = values.slice(Math.max(0, i - window + 1), i + 1)
    return part.reduce((s, v) => s + v, 0) / part.length
  })
}

/**
 * « Début de saison → maintenant » : les k premiers matchs contre les k derniers (k = 3, moins s'il y a moins de 6 matchs,
 * jamais les mêmes matchs des deux côtés). undefined avec moins de 2 matchs.
 */
export function startVsNow(lines: MatchLine[], k = 3): { k: number; start: Totals; now: Totals } | undefined {
  const n = Math.min(k, Math.floor(lines.length / 2))
  if (n < 1) return undefined
  return { k: n, start: totals(lines.slice(0, n)), now: totals(lines.slice(-n)) }
}

/** Rang : 1 + nombre de joueurs qui ont strictement plus ; ex æquo si un autre a autant. */
export interface Rank {
  rank: number
  of: number
  tie: boolean
  value: number
}

export interface PoolRanks {
  /** Compétition (comme écrite sur les feuilles) : celle de la plupart de ses matchs. */
  competition?: string
  /** Aux arrêts (gardien) ou aux buts. */
  by: 'buts' | 'arrets'
  /** Parmi les joueurs de son club (même club de fiche, sinon même équipe sur la feuille). */
  club?: Rank
  /** Parmi tous les joueurs de la compétition (gardiens : tous les gardiens). */
  pool?: Rank
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Valeur la plus fréquente (la première rencontrée à égalité). */
function mostFrequent(xs: (string | undefined)[]): string | undefined {
  const n = new Map<string, number>()
  let best: string | undefined
  for (const x of xs) {
    if (x === undefined) continue
    n.set(x, (n.get(x) ?? 0) + 1)
    if (best === undefined || n.get(x)! > n.get(best)!) best = x
  }
  return best
}

function rankIn(values: Map<string, number>, id: string): Rank | undefined {
  const v = values.get(id)
  if (v === undefined) return undefined
  const all = [...values.values()]
  return { rank: 1 + all.filter((x) => x > v).length, of: all.length, tie: all.filter((x) => x === v).length > 1, value: v }
}

/**
 * Rang du joueur dans sa poule : parmi les joueurs de son club et parmi tous les joueurs reliés des feuilles de la même
 * compétition, aux buts (gardien : aux arrêts, parmi les gardiens). Seules les fiches reliées comptent (un numéro sans fiche
 * ne se suit pas d'un match à l'autre). `clubOf` : club de la fiche (sinon l'équipe écrite sur la feuille).
 */
export function poolRanks(events: SheetEvent[], playerId: string, opts: { resolve?: Resolve; clubOf?: (id: string) => string | undefined } = {}): PoolRanks | undefined {
  const resolve = opts.resolve ?? same
  const evs = sheetEvents(events)
  const mine = evs.filter((e) => e.matchSheet!.players.some((sp) => sp.playerId && resolve(sp.playerId) === playerId))
  if (!mine.length) return undefined
  const competition = mostFrequent(mine.map((e) => e.matchSheet!.competition))
  const inComp = evs.filter((e) => e.matchSheet!.competition === competition)
  // Par fiche : buts, arrêts, feuilles comme gardien, équipes écrites.
  const acc = new Map<string, { buts: number; arrets: number; gk: number; n: number; teams: string[] }>()
  for (const e of inComp) {
    const ms = e.matchSheet!
    const byPl = new Map<number, LineStats>()
    ms.players.forEach((sp, i) => {
      if (!sp.playerId) return
      const id = resolve(sp.playerId)
      const st = byPl.get(i) ?? countStats(ms.actions.filter((a) => a.pl === i))
      byPl.set(i, st)
      const cur = acc.get(id) ?? { buts: 0, arrets: 0, gk: 0, n: 0, teams: [] }
      cur.buts += st.buts
      cur.arrets += st.arrets
      cur.gk += sp.gk || st.arrets > 0 ? 1 : 0
      cur.n += 1
      cur.teams.push(sp.side === 'home' ? ms.home : ms.away)
      acc.set(id, cur)
    })
  }
  const me = acc.get(playerId)
  if (!me) return { competition, by: 'buts' }
  const keeperOf = (a: { gk: number; n: number }) => a.gk * 2 >= a.n
  const keeper = keeperOf(me)
  const by = keeper ? 'arrets' : 'buts'
  const clubKey = (id: string, teams: string[]) => {
    const c = opts.clubOf?.(id)
    return c ? `c:${fold(c)}` : `t:${fold(mostFrequent(teams) ?? '')}`
  }
  const myClub = clubKey(playerId, me.teams)
  const pool = new Map<string, number>()
  const club = new Map<string, number>()
  for (const [id, a] of acc) {
    if (keeper !== keeperOf(a)) continue
    pool.set(id, a[by])
    if (clubKey(id, a.teams) === myClub) club.set(id, a[by])
  }
  return { competition, by, club: rankIn(club, playerId), pool: rankIn(pool, playerId) }
}

/** « 1er », « 1re », « 3e ». */
export const ordinal = (n: number, fem = false) => (n === 1 ? (fem ? '1re' : '1er') : `${n}e`)

/** « 72 % », ou « – » sans tir. */
export const pctText = (p?: number) => (p === undefined ? '–' : `${Math.round(p * 100)} %`)

/** « 6,5 » (une décimale au plus), ou « – ». */
export const perMatchText = (v?: number) => (v === undefined ? '–' : v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }))

// ---------- Matchs filmés depuis les événements (installation réelle) ----------

/** Type et rôle de Studio d'une action de la feuille (vu du joueur relié) ; undefined : pas montrée. */
function studioOf(k: ActionKind): { type: StudioType; role: StudioRole } | undefined {
  switch (k) {
    case 'but':
      return { type: 'but', role: 'buteur' }
    case 'but7':
      return { type: '7m', role: 'buteur' }
    case 'tir':
      return { type: 'tir', role: 'tireur' }
    case 'tir7':
      return { type: '7m', role: 'tireur' }
    case 'arret':
      return { type: 'arret', role: 'gardien' }
    case 'arret7':
      return { type: '7m', role: 'gardien' }
    case '2mn':
      return { type: '2min', role: 'sanctionne' }
    case 'avert':
    case 'disq':
    case 'bleu':
      return { type: 'sanction', role: 'sanctionne' }
    default:
      return undefined
  }
}

/** Score avant l'action d'après le score après (but : 1 de moins à l'équipe qui l'a marqué). */
function scoreBefore(a: StoredAction, side: Side): [number, number] {
  const [h, v] = a.s
  if (a.k !== 'but' && a.k !== 'but7') return [h, v]
  return side === 'home' ? [Math.max(0, h - 1), v] : [h, Math.max(0, v - 1)]
}

/**
 * Un événement comme un « match filmé » de la fiche (src/filmedMatches.ts) : la vidéo calée de l'événement et les actions
 * du joueur relié placées dessus (temps vidéo du calage, src/matchSheet.ts timeline ; passage de CLIP_LEAD s avant à
 * CLIP_DUR s, comme les moments générés sur les fiches). Code = identifiant de l'événement (jamais affiché). Seulement la
 * vidéo et les actions : rien d'autre de Studio (ni conseils, ni dessins). undefined si pas de vidéo calée ou pas relié.
 */
export function filmedFromEvent(
  ev: SheetEvent,
  videos: VideoLink[],
  playerId: string,
  resolve: Resolve = same,
  /** Nom court d'une fiche (« Hugo M. ») pour l'encart du match entier ; absent : pas de déroulé. */
  nameOf?: (playerId: string) => string | undefined,
): FilmedMatch | undefined {
  const ms = ev.matchSheet
  if (!ms || !matchVideo(ev, videos)) return undefined
  const pls = sheetPlayersOf(ms, playerId, resolve)
  if (!pls.length) return undefined
  const sp = ms.players[pls[0]]
  const tl = timelineOf(ms)
  // Action absente de la vidéo (« Ignorer » du séquençage, ou vidéo commencée après le coup d'envoi) : ni passage à lire, ni
  // encart, ni trait de frise ; elle reste dans les statistiques du match.
  const at = (i: number) => (ms.sync?.skip?.[tl.keys[i]] ? undefined : tl.at(i))
  const pr = precisionsOf(ms)
  const passage = (v: number) => {
    const debut = Math.max(0, Math.round(v - CLIP_LEAD))
    return { instant: Math.round(v), debut, fin: debut + CLIP_DUR }
  }
  const equipe = sp.side === 'home' ? 'R' : 'V'
  // Deuxième ligne de l'encart : seulement avec les noms (elle n'est pas lue pour compter).
  const plusDe = (plus?: string) => (nameOf && plus ? { plus } : {})
  const actions: FilmedAction[] = ms.actions.flatMap((a, i): FilmedAction[] => {
    const v = at(i)
    if (v === undefined) return []
    // Passeur du but (Studio) : une action de plus pour lui, au moment du but.
    const passeur = pr.passeurDe(i)
    if (passeur !== undefined && pls.includes(passeur))
      return [{ ...passage(v), temps: a.t, type: 'passe_decisive', role: 'passeur', equipe, ...plusDe(pr.plusPasseur(i, nameOf)) }]
    if (a.pl === undefined || !pls.includes(a.pl)) return []
    const st = studioOf(a.k)
    if (!st) return []
    const side: Side = a.side ?? ms.players[a.pl]?.side ?? sp.side
    return [{ ...passage(v), ...plusDe(pr.plus(i, nameOf)), temps: a.t, type: st.type, role: st.role, scoreAvant: scoreBefore(a, side), equipe: side === 'home' ? 'R' : 'V' }]
  })
  // Ses actions pointées dans Studio, absentes de la feuille : passages à regarder et traits de frise ; jamais comptées dans
  // les chiffres du match, qui restent ceux de la feuille.
  for (const p of pointsOf(ms.sync)) {
    const pl = joueurDe(ms, p.e, p.n)
    if (pl !== undefined && pls.includes(pl)) actions.push({ ...passage(p.v), ...(p.t !== undefined ? { temps: p.t } : {}), type: p.k, ...(p.s ? { sous: p.s } : {}), equipe })
  }
  const num = Number(sp.num)
  return {
    code: ev.id,
    date: ev.date,
    competition: ms.competition,
    equipes: { R: ms.home, V: ms.away },
    score: finalScore(ms),
    cote: sp.side === 'home' ? 'R' : 'V',
    numero: Number.isFinite(num) ? num : 0,
    confirme: true,
    // « Nouveau » pendant 7 jours après le match.
    publie: `${ev.date}T20:00:00Z`,
    actions,
    // Encart du match entier (maquette 76) : tout le déroulé de la feuille, les deux équipes.
    ...(nameOf ? { deroule: derouleOf(ms, at, sp.side, nameOf) } : {}),
  }
}

/** Tous les matchs filmés d'une fiche d'après les événements de l'appareil (un par match). */
/**
 * Nombre de matchs filmés par fiche, pour le pictogramme « vidéos » de la liste (17/12, Geoffroy : « un gamin qui a des
 * vidéos, ça ne l'affiche pas dans le picto ») : les mêmes matchs que la section « Matchs filmés » de sa fiche (événement
 * gardé par sheetEvents, vidéo calée, fiche reliée à la feuille), comptés une fois par match. Les fiches fondues comptent
 * pour leur fiche d'arrivée (`resolve`).
 */
export function filmedCounts(events: SheetEvent[], videos: VideoLink[], resolve: Resolve = same): Map<string, number> {
  const out = new Map<string, number>()
  for (const e of sheetEvents(events, videos)) {
    if (!matchVideo(e, videos)) continue
    const ids = new Set(e.matchSheet!.players.flatMap((sp) => (sp.playerId ? [resolve(sp.playerId)] : [])))
    for (const id of ids) out.set(id, (out.get(id) ?? 0) + 1)
  }
  return out
}

export const filmedFromEvents = (
  events: SheetEvent[],
  videos: VideoLink[],
  playerId: string,
  resolve: Resolve = same,
  nameOf?: (playerId: string) => string | undefined,
): FilmedMatch[] => sheetEvents(events, videos).flatMap((e) => filmedFromEvent(e, videos, playerId, resolve, nameOf) ?? [])
