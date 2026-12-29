import { db, DEMO, TRIAL, type Player } from './db'
import type { FilmedAction, FilmedMatch, Side, StudioRole, StudioType } from './filmedMatches'
import { filmedFromEvents, matchVideo } from './playerMatchStats'
import { clubVideoUrl } from './clubVideo'
import { nomCourt } from './actionEncart'
import type { CutTable } from './videoCut'
import { demoVolleyMatches } from './demoVolleyMatches'
import { currentSport } from './sportConfig'

/*
 * Source des « Matchs filmés » (src/filmedMatches.ts).
 *
 * - Version d'essai et démonstration : trois matchs fictifs (clubs fictifs de la démonstration), lus sur une petite vidéo
 *   d'essai de 3 minutes servie par l'appli (public/essai/match-essai.mp4 : un terrain dessiné et un chronomètre). Au volley
 *   (29/12) : trois matchs de volley, score en sets et gestes notés (src/demoVolleyMatches.ts, match-essai-volley.mp4).
 * - Installation réelle (depuis le 16/12, maquette 61) : les événements de l'appareil dont la feuille de match relie la
 *   fiche et qui sont calés sur leur lien vidéo (HBEvent.matchSheet.sync + Video targetKind 'event', YouTube le plus
 *   souvent) : src/playerMatchStats.ts filmedFromEvents. Seulement la vidéo et les actions du joueur placées par le calage
 *   (jamais de conseils ni de dessins de Studio). Rien de calé : la section ne s'affiche pas. Les événements de la
 *   démonstration et de l'essai passent par le même chemin, en plus des trois matchs fictifs.
 *
 * Vidéo (17/12, décision de Geoffroy) : la copie 720p chez Cloudflare R2 d'abord, par une adresse signée de quelques heures
 * (src/clubVideo.ts, fonction « video-club » de l'installation), et le lien de l'événement (YouTube) en secours : si la
 * fonction ne répond pas, ou si la vidéo n'est pas lisible chez Cloudflare, le lecteur prend le secours.
 *
 * À brancher plus tard : le catalogue de Studio dans Cloudflare D1 (liaison n° → fiche, identifiants seulement).
 */

/** Vidéo à lire : `url` d'abord (copie coupée : `cut`), `fallback` (vidéo entière) si elle ne se lit pas. */
export interface VideoSource {
  url: string
  cut?: CutTable
  fallback?: string
}

export interface FilmedSource {
  /** Matchs filmés où la fiche est reliée (tous ; le tri et les droits sont faits par visibleFor). */
  list(p: Player): Promise<FilmedMatch[]>
  /** Adresse de lecture de la vidéo du match et adresse de secours (undefined : pas lisible pour l'instant). */
  videoUrl(code: string): Promise<VideoSource | undefined>
}

/** Fiches fondues dans p : leurs anciennes liaisons comptent pour elle. */
const resolveFor = (p: Pick<Player, 'id' | 'mergedFrom'>) => {
  const old = new Set((p.mergedFrom ?? []).map((m) => m.id))
  return (id: string) => (old.has(id) ? p.id : id)
}

/** Matchs filmés d'après les événements de l'appareil (archivés compris). */
async function fromEvents(p: Player): Promise<FilmedMatch[]> {
  const events = await db.events.filter((e) => !e.deleted && !!e.matchSheet?.sync).toArray()
  const videos = await db.videos.where('targetId').anyOf(events.map((e) => e.id)).toArray()
  // Noms courts des fiches reliées aux feuilles (encart du match entier : prénom + initiale, adversaires compris).
  const ids = [...new Set(events.flatMap((e) => e.matchSheet!.players.flatMap((sp) => (sp.playerId ? [sp.playerId] : []))))]
  const names = new Map<string, string>()
  for (const q of await db.players.bulkGet(ids)) {
    const n = q && !q.deleted ? nomCourt(q.firstName, q.lastName) : undefined
    if (q && n) names.set(q.id, n)
  }
  return filmedFromEvents(events, videos, p.id, resolveFor(p), (id) => names.get(id))
}

/**
 * Vidéo calée d'un événement (code = identifiant de l'événement) : la copie Cloudflare du match (code de la feuille FFHB)
 * d'abord, le lien de l'événement en secours.
 */
async function eventVideoUrl(code: string): Promise<VideoSource | undefined> {
  const ev = await db.events.get(code)
  if (!ev || ev.deleted) return undefined
  const videos = await db.videos.where('targetId').equals(code).toArray()
  const link = matchVideo(ev, videos)?.url
  if (!link) return undefined
  const r2 = await clubVideoUrl(ev.matchSheet?.code)
  return r2 ? { ...r2, fallback: link } : { url: link }
}

const local: FilmedSource = {
  list: fromEvents,
  videoUrl: eventVideoUrl,
}

// ---------- Données d'essai ----------

/** Clubs fictifs, les mêmes que la démonstration (src/demo.ts). */
const CLUBS = ['HBC Rhône Sud', 'Entente Drôme-Ardèche', 'AS Vallée Bleue', 'Handball Collines']
/** Durée de la vidéo d'essai (s) : les instants y sont ramenés. */
const ESSAI_DUR = 178

type Row = [temps: number, type: StudioType, role: StudioRole | undefined, equipe: Side]

/** Déroulé fictif d'un match pour un joueur de champ (côté du joueur : 'M', adversaire : 'A'). */
const FIELD: [number, StudioType, StudioRole | undefined, 'M' | 'A'][][] = [
  [
    [262, 'but', 'buteur', 'M'],
    [611, 'passe_decisive', 'passeur', 'M'],
    [905, 'tir', 'tireur', 'M'],
    [1268, 'but', 'buteur', 'M'],
    [1530, 'perte', 'perte', 'M'],
    [1935, '7m', 'buteur', 'M'],
    [2280, 'defense', 'defenseur', 'A'],
    [2710, 'passe_decisive', 'passeur', 'M'],
    [3302, 'but', 'buteur', 'M'],
  ],
  [
    [400, 'tir', 'tireur', 'M'],
    [1105, 'but', 'buteur', 'M'],
    [1850, '7m_obtenu', 'joueur', 'M'],
    [2440, 'but', 'buteur', 'M'],
    [3010, 'passe_decisive', 'passeur', 'M'],
  ],
  [
    [520, 'passe_decisive', 'passeur', 'M'],
    [1390, 'but', 'buteur', 'M'],
    [2620, '2min_provoquee', 'joueur', 'M'],
  ],
]
/** Le même pour un gardien. */
const KEEPER: [number, StudioType, StudioRole | undefined, 'M' | 'A'][][] = [
  [
    [190, 'arret', 'gardien', 'A'],
    [702, 'arret', 'gardien', 'A'],
    [1180, '7m', 'gardien', 'A'],
    [1660, 'relance', 'gardien', 'M'],
    [2405, 'arret', 'gardien', 'A'],
    [3120, 'arret', 'gardien', 'A'],
  ],
  [
    [480, 'arret', 'gardien', 'A'],
    [1520, 'relance', 'gardien', 'M'],
    [2890, 'arret', 'gardien', 'A'],
  ],
  [[960, 'arret', 'gardien', 'A']],
]

const isoDaysAgo = (n: number, now: number) => new Date(now - n * 86400_000).toISOString()
const dayAgo = (n: number, now: number) => isoDaysAgo(n, now).slice(0, 10)

/** Scores fictifs, cohérents avec les buts : les autres buts des deux équipes sont répartis dans le match. */
function withScores(rows: Row[], final: [number, number]): FilmedAction[] {
  return rows.map(([temps, type, role, equipe], i) => {
    const frac = temps / 3600
    const r = Math.min(final[0] - 1, Math.floor(final[0] * frac))
    const v = Math.min(final[1] - 1, Math.floor(final[1] * frac))
    // Instant dans la vidéo d'essai : actions réparties sur ses 3 minutes, dans l'ordre du match.
    const instant = Math.round(8 + ((ESSAI_DUR - 16) * (i + 0.5)) / rows.length)
    return { instant, temps, type, role, scoreAvant: [r, v], equipe }
  })
}

/** Trois matchs fictifs pour cette fiche : son club (ou un club fictif) contre d'autres clubs fictifs. */
export function demoMatches(p: Pick<Player, 'id' | 'club' | 'position' | 'sex'>, now = Date.now()): FilmedMatch[] {
  const mine = p.club || CLUBS[0]
  const others = CLUBS.filter((c) => c !== mine)
  const cat = `U17 ${p.sex === 'F' ? 'F' : 'M'}`
  const keeper = p.position === 'GB'
  const plans = keeper ? KEEPER : FIELD
  const specs: { days: number; home: boolean; score: [number, number]; numero: number; confirme: boolean; publie: number }[] = [
    { days: 6, home: true, score: [31, 27], numero: keeper ? 1 : 9, confirme: true, publie: 1 },
    { days: 13, home: false, score: [24, 26], numero: keeper ? 1 : 9, confirme: true, publie: 10 },
    { days: 19, home: true, score: [28, 28], numero: keeper ? 12 : 19, confirme: false, publie: 17 },
  ]
  return specs.map((s, k) => {
    const opp = others[k % others.length]
    const cote: Side = s.home ? 'R' : 'V'
    const flip = (w: 'M' | 'A'): Side => (w === 'M' ? cote : cote === 'R' ? 'V' : 'R')
    const rows: Row[] = plans[k].map(([t, type, role, w]) => [t, type, role, flip(w)])
    return {
      code: `ESSAI${k + 1}-${p.id.slice(-6)}`,
      date: dayAgo(s.days, now),
      competition: cat,
      equipes: s.home ? { R: mine, V: opp } : { R: opp, V: mine },
      score: s.score,
      cote,
      numero: s.numero,
      confirme: s.confirme,
      publie: isoDaysAgo(s.publie, now),
      actions: withScores(rows, s.score),
    }
  })
}

/** Adresse de la petite vidéo d'essai servie par l'appli (matchs fictifs, événements de la démonstration). */
export const essaiVideoUrl = () => new URL(`${import.meta.env.BASE_URL}essai/match-essai.mp4`, window.location.href).href

const volley = () => currentSport().sport === 'volley'
const essaiVolleyUrl = () => new URL(`${import.meta.env.BASE_URL}essai/match-essai-volley.mp4`, window.location.href).href

const demo: FilmedSource = {
  // Les événements calés (démonstration, ou ceux qu'on a créés dans l'essai) d'abord, puis les trois matchs fictifs.
  list: async (p) => [...(await fromEvents(p)), ...(volley() ? demoVolleyMatches(p) : demoMatches(p))],
  videoUrl: async (code) => (code.startsWith('ESSAI') ? { url: volley() ? essaiVolleyUrl() : essaiVideoUrl() } : eventVideoUrl(code)),
}

/** Essai et démonstration : chaque fiche a ses trois matchs filmés fictifs, même sans feuille de match. */
export const FICTIFS = TRIAL || DEMO

/** Source de l'installation. */
export const filmedSource: FilmedSource = FICTIFS ? demo : local
