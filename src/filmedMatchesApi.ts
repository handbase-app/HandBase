import { DEMO, TRIAL, type Player } from './db'
import type { FilmedAction, FilmedMatch, Side, StudioRole, StudioType } from './filmedMatches'

/*
 * Source des « Matchs filmés » (src/filmedMatches.ts).
 *
 * - Version d'essai et démonstration : trois matchs fictifs (clubs fictifs de la démonstration), lus sur une petite vidéo
 *   d'essai de 3 minutes servie par l'appli (public/essai/match-essai.mp4 : un terrain dessiné et un chronomètre).
 * - Installation réelle : rien tant que le service de lecture n'est pas en ligne (catalogue de Studio et liaison
 *   n° → fiche dans Cloudflare D1, vidéo lue dans R2 par une adresse à jeton). La section ne s'affiche pas.
 *
 * À brancher plus tard (une seule fonction chacun) : `list` lira les matchs reliés à la fiche (identifiants seulement),
 * `videoUrl` demandera l'adresse à jeton du match (quelques heures, un match).
 */

export interface FilmedSource {
  /** Matchs filmés où la fiche est reliée (tous ; le tri et les droits sont faits par visibleFor). */
  list(p: Player): Promise<FilmedMatch[]>
  /** Adresse de lecture de la vidéo du match (undefined : pas lisible pour l'instant). */
  videoUrl(code: string): Promise<string | undefined>
}

const off: FilmedSource = {
  list: async () => [],
  videoUrl: async () => undefined,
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

const demo: FilmedSource = {
  list: async (p) => demoMatches(p),
  videoUrl: async () => new URL(`${import.meta.env.BASE_URL}essai/match-essai.mp4`, window.location.href).href,
}

/** Source de l'installation. */
export const filmedSource: FilmedSource = TRIAL || DEMO ? demo : off
