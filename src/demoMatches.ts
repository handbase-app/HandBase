import type { HBEvent, Player, Video } from './db'
import { actionKeys, type MatchSheet, type MatchSync, type Side, type StoredAction, type StoredPlayer, type StudioDetail, type StudioPoint } from './matchSheet'

/*
 * Démonstration et essai (16/12, maquette 61) : une poule FICTIVE de 4 clubs fictifs (ceux de src/demo.ts), aller-retour,
 * 12 matchs avec une feuille de match fictive (MatchSheet) reliée aux joueurs fictifs de chaque club, pour voir l'onglet
 * « Matchs » de la fiche (Liste et Suivi), les rangs dans la poule et les « Matchs filmés » tirés des événements.
 * - les matchs du premier club (celui suivi) restent dans les listes ; les autres matchs de la poule sont archivés (cachés
 *   des listes, comptés dans les statistiques), comme l'import réel ;
 * - ses 3 derniers matchs sont « filmés » : lien vidéo de l'événement (la petite vidéo d'essai de 3 minutes servie par
 *   l'appli) et calage (repères de période ramenés dans ces 3 minutes) ; mode « À revoir » ; un autre en « En direct ».
 * Tout est tiré d'un générateur à graine fixe : les mêmes données à chaque chargement. Aucun nom, aucune licence : numéros
 * et identifiants de fiches fictives seulement.
 */

const PREFIX = 'demo-'
export const DEMO_COMPETITION = 'U18 M · Poule fictive'

/** Aller-retour à 4 : [recevant, visiteur] par journée (indices des clubs). */
const ROUNDS: [number, number][][] = [
  [
    [0, 1],
    [2, 3],
  ],
  [
    [0, 2],
    [3, 1],
  ],
  [
    [3, 0],
    [1, 2],
  ],
  [
    [1, 0],
    [3, 2],
  ],
  [
    [2, 0],
    [1, 3],
  ],
  [
    [0, 3],
    [2, 1],
  ],
]
const DATES = ['2026-10-03', '2026-10-17', '2026-10-31', '2026-11-14', '2026-11-28', '2026-12-12']
const PLACES = ['Montélimar', 'Valence', 'Privas', 'Romans']
const HALF = 30

function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Squad = { side: Side; field: number[]; keeper: number; weights: number[] }

/** N° de maillot fictifs : joueurs de champ suivis, gardiens. */
const FIELD_NUMS = ['9', '7', '11', '5', '14', '18', '3', '10']
const GK_NUMS = ['1', '12', '16']

/** Feuille fictive d'un match : effectifs (fiches du club + numéros sans fiche), déroulé, score. */
export function buildDemoSheet(home: { name: string; ids: { id: string; gk: boolean }[] }, away: { name: string; ids: { id: string; gk: boolean }[] }, seed: number, code: string): MatchSheet {
  const rand = rng(seed)
  const players: StoredPlayer[] = []
  const squad = (side: Side, ids: { id: string; gk: boolean }[]): Squad => {
    const field: number[] = []
    let keeper = -1
    const weights: number[] = []
    let nf = 0
    let ng = 0
    for (const p of ids) {
      const i = players.length
      players.push({ side, num: p.gk ? GK_NUMS[ng++ % GK_NUMS.length] : FIELD_NUMS[nf++ % FIELD_NUMS.length], playerId: p.id })
      if (p.gk && keeper < 0) keeper = i
      else if (!p.gk) {
        field.push(i)
        weights.push(1 + rand() * 2.5)
      }
    }
    // Numéros sans fiche (joueurs non suivis), dont un gardien s'il n'y en a pas parmi les fiches.
    if (keeper < 0) {
      keeper = players.length
      players.push({ side, num: GK_NUMS[GK_NUMS.length - 1] })
    }
    for (const n of ['21', '24', '27']) {
      field.push(players.length)
      weights.push(0.8 + rand())
      players.push({ side, num: n })
    }
    return { side, field, keeper, weights }
  }
  const h = squad('home', home.ids)
  const a = squad('away', away.ids)
  const pickW = (s: Squad) => {
    const tot = s.weights.reduce((x, y) => x + y, 0)
    let r = rand() * tot
    for (const [k, wt] of s.weights.entries()) if ((r -= wt) <= 0) return s.field[k]
    return s.field[s.field.length - 1]
  }
  const score: [number, number] = [0, 0]
  const actions: StoredAction[] = []
  const push = (t: number, k: StoredAction['k'], side: Side, pl?: number) => actions.push({ t, p: t < HALF * 60 ? 1 : 2, s: [score[0], score[1]], k, side, ...(pl !== undefined ? { pl } : {}) })
  // Une attaque toutes les ~50 s, les équipes à tour de rôle ; efficacité propre à chaque équipe ce jour-là.
  const eff = { home: 0.55 + rand() * 0.2, away: 0.5 + rand() * 0.2 }
  let t = 20
  let turn: Side = rand() < 0.5 ? 'home' : 'away'
  while (t < 2 * HALF * 60 - 15) {
    const att = turn === 'home' ? h : a
    const def = turn === 'home' ? a : h
    const shooter = pickW(att)
    const seven = rand() < 0.1
    if (rand() < 0.88) {
      if (rand() < eff[turn]) {
        score[turn === 'home' ? 0 : 1]++
        push(t, seven ? 'but7' : 'but', turn, shooter)
      } else {
        push(t, seven ? 'tir7' : 'tir', turn, shooter)
        if (rand() < 0.7) push(t, seven ? 'arret7' : 'arret', def.side, def.keeper)
      }
    }
    if (rand() < 0.07) push(t + 3, '2mn', def.side, def.field[Math.floor(rand() * def.field.length)])
    else if (rand() < 0.03) push(t + 3, 'avert', def.side, def.field[Math.floor(rand() * def.field.length)])
    t += 38 + Math.floor(rand() * 30)
    turn = turn === 'home' ? 'away' : 'home'
  }
  // Gardien : celui qui a des arrêts (comme à l'import, src/matchSheet.ts toStored).
  for (const [i, sp] of players.entries()) if (actions.some((x) => x.pl === i && (x.k === 'arret' || x.k === 'arret7'))) sp.gk = true
  return { v: 1, code, competition: DEMO_COMPETITION, home: home.name, away: away.name, score: [score[0], score[1]], time: '16:00', halfMin: HALF, players, actions, importedAt: '2026-12-13T08:00:00.000Z' }
}

/** Quelques actions « pointées dans Studio » (src/studioActions.ts) : passeurs et endroits des buts, et une action sur huit. */
function demoStudio(ms: MatchSheet, side: Side): NonNullable<MatchSync['studio']> {
  const keys = actionKeys(ms.actions)
  const nums = ms.players.filter((p) => p.side === side && !p.gk).map((p) => Number(p.num))
  const zones = ['9m_c', 'aile_g', '6m_c', 'aile_d', '9m_g']
  const sortes: [string, string?][] = [['perte', 'marcher'], ['defense', 'int'], ['7m_obtenu'], ['perte', 'faute'], ['perte'], ['defense', 'ctr']]
  const d: Record<string, StudioDetail> = {}
  const a: StudioPoint[] = []
  ms.actions.forEach((x, i) => {
    if (x.k === 'but' && x.side === side && x.pl !== undefined) {
      const p = nums[(i * 3) % nums.length]
      d[keys[i]] = { ...(p !== Number(ms.players[x.pl].num) ? { p } : {}), z: zones[i % zones.length] }
    }
    if (i % 8 !== 4) return
    const [k, s] = sortes[a.length % sortes.length]
    const demi = HALF * 60
    const v = x.t < demi ? 4 + (x.t * 82) / demi : 92 + ((x.t - demi) * 82) / demi
    a.push({ v: Math.round(v * 10) / 10 + 1, t: x.t + 20, k, ...(s ? { s } : {}), e: side, n: nums[a.length % 3] })
  })
  return { a, d }
}

/**
 * Les 12 matchs de la poule fictive (événements) et les liens vidéo des 3 derniers matchs du premier club. `players` : les
 * fiches fictives de la démonstration (club, poste) ; `videoUrl` : la vidéo d'essai servie par l'appli.
 */
export function buildDemoMatches(players: Pick<Player, 'id' | 'club' | 'position'>[], clubs: string[], videoUrl: string, now: number): { events: HBEvent[]; videos: Video[] } {
  const ids = clubs.map((c) => players.filter((p) => p.club === c).map((p) => ({ id: p.id, gk: p.position === 'GB' })))
  const events: HBEvent[] = []
  const videos: Video[] = []
  const ours = ROUNDS.flatMap((r, k) => r.filter(([x, y]) => x === 0 || y === 0).map(() => k))
  const filmedRounds = new Set(ours.slice(-3))
  let n = 0
  ROUNDS.forEach((round, k) => {
    for (const [x, y] of round) {
      n++
      const id = `${PREFIX}match-${n}`
      const code = `FICTIF${String(n).padStart(2, '0')}`
      const sheet = buildDemoSheet({ name: clubs[x], ids: ids[x] }, { name: clubs[y], ids: ids[y] }, 9000 + n * 17, code)
      const mine = x === 0 || y === 0
      const filmed = mine && filmedRounds.has(k)
      const ev: HBEvent = {
        id,
        name: `J${k + 1} · ${clubs[x]} – ${clubs[y]}`,
        type: 'match',
        date: DATES[k],
        time: '16:00',
        place: PLACES[x % PLACES.length],
        sex: 'M',
        playerIds: sheet.players.flatMap((sp) => (sp.playerId ? [sp.playerId] : [])),
        ...(mine ? {} : { archived: true }),
        ...(filmed ? { mode: 'revoir' as const } : mine && k === 2 ? { mode: 'direct' as const } : {}),
        matchSheet: sheet,
        updatedAt: now,
      }
      if (filmed) {
        const vid = `${PREFIX}vid-match-${n}`
        // Repères de période ramenés dans la vidéo d'essai (3 minutes) : chaque action y tombe dans l'ordre du match.
        ev.matchSheet = { ...sheet, sync: { videoId: vid, url: videoUrl, marks: { s1: 4, e1: 86, s2: 92, e2: 174 }, studio: demoStudio(sheet, x === 0 ? 'home' : 'away') } }
        videos.push({ id: vid, targetKind: 'event', targetId: id, url: videoUrl, title: `${clubs[x]} – ${clubs[y]} (vidéo d’essai)`, createdByName: 'Coach Paul', updatedAt: now })
      }
      events.push(ev)
    }
  })
  return { events, videos }
}
