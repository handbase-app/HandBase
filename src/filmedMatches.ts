import type { Encart } from './actionEncart'
import type { Video, VideoMoment } from './db'
import { motPrecis } from './studioActions'
import { VOLLEY_PILLS, VOLLEY_SKILLS, type VolleyActionKind, type VolleySkill } from './volleyActions'

/*
 * « Matchs filmés » de l’onglet Matchs d’une fiche joueur (maquette 14 ; avec les chiffres depuis le 28/12, maquette 98 bis) : les matchs filmés et
 * découpés par Studio où ce joueur est relié (match, côté, n° de maillot → fiche), rangés par match puis par action.
 *
 * D'où viennent les données (cible, pas encore en ligne) : le catalogue de Studio est publié dans une base Cloudflare D1
 * (codes de match, clubs, actions avec leur instant dans la vidéo, côté et n° de maillot) ; la liaison n° → fiche y est
 * gardée sous forme d'identifiants seulement. La vidéo du match est lue dans le stockage Cloudflare R2 par une adresse à
 * jeton ; on saute à l'instant de l'action, rien n'est découpé.
 *
 * Seule la couche COMMUNE du match arrive ici : vidéo et actions (type, instant, minute, score). Jamais de nom de joueur
 * (le catalogue a des clés NOM+PRÉNOM : elles ne sont pas reprises, seuls côté + n° servent), jamais les conseils, dessins,
 * étoiles ni sélections d'une équipe.
 *
 * Visible par tout le staff (administrateur, encadrant, observateur) ; l'observateur ne voit que les liaisons confirmées ;
 * le compte joueur n'a rien ici (ses vidéos sont dans MyMove).
 *
 * Calculs purs ici (testés par tools/test-matchs-filmes.ts) ; affichage : src/components/MatchList.tsx.
 */

/** Côté dans le match : R recevant, V visiteur (comme le catalogue de Studio). */
export type Side = 'R' | 'V'

/** Codes de types du catalogue de Studio (butsmatch/sequences.py, TYPES). */
export type StudioType =
  | 'but'
  | 'tir'
  | '7m'
  | 'arret'
  | 'sanction'
  | 'perte'
  | 'passe_decisive'
  | '7m_obtenu'
  | 'jf_obtenu'
  | 'defense'
  | 'relance'
  | '2min_provoquee'
  | '2min'
  | 'combinaison'
  | 'jet_franc'
  | 'intervalle'
  /** Volley : un geste et son résultat (FilmedAction.geste, src/volleyActions.ts). */
  | 'geste'

/** Rôle du joueur relié dans l'action (catalogue : joueurs[].role). */
export type StudioRole = 'buteur' | 'tireur' | 'passeur' | 'gardien' | 'sanctionne' | 'perte' | 'defenseur' | 'joueur' | 'gestes'

/** Une action du joueur relié, telle que lue dans le catalogue (couche commune). */
export interface FilmedAction {
  /** Instant dans la vidéo de lecture (s). Les actions sans instant (buts pas encore placés) ne sont pas reprises. */
  instant: number
  /** Bornes du passage (s) ; absentes : passage par défaut autour de l'instant. */
  debut?: number
  fin?: number
  /** Temps de jeu depuis le début du match (s) ; absent pour une action dessinée hors des lignes de la feuille. */
  temps?: number
  type: StudioType
  /** Rôle du joueur relié dans l'action. */
  role?: StudioRole
  /** Score avant l'action [recevant, visiteur], jamais deviné. */
  scoreAvant?: [number, number]
  /** Équipe qui fait l'action. */
  equipe: Side
  /** Précision de Studio (« marcher », « int »…) : src/studioActions.ts. */
  sous?: string
  /** Deuxième ligne de l'encart : « Passe de Léo R. · tir à 9 m ». */
  plus?: string
  /** Volley (type « geste ») : le geste et son résultat, le set, et le score du set après l'échange [recevant, visiteur]. */
  geste?: VolleyActionKind
  set?: number
  scoreSet?: [number, number]
}

/** Un match filmé où la fiche est reliée. */
export interface FilmedMatch {
  /** Code du match (clé de la vidéo dans R2) : jamais affiché seul, toujours « recevant – visiteur ». */
  code: string
  /** AAAA-MM-JJ */
  date: string
  /** Catégorie ou compétition (« U17 M »). */
  competition?: string
  equipes: { R: string; V: string }
  /** Score final ; volley : sets gagnés, le détail dans `sets`. */
  score?: [number, number]
  /** Volley : score de chaque set [recevant, visiteur]. */
  sets?: [number, number][]
  /** Côté et n° de maillot du joueur relié. */
  cote: Side
  numero: number
  /** Liaison confirmée par un encadrant (sinon proposée : « À confirmer »). */
  confirme: boolean
  /** Moment où le match a été publié par Studio (ISO) : badge « Nouveau » pendant 7 jours. */
  publie: string
  actions: FilmedAction[]
  /** Tout le déroulé du match (les deux équipes) pour l'encart du match entier (maquette 76) ; absent : ses actions. */
  deroule?: Encart[]
}

/** Durée du passage par défaut autour de l'instant (s), quand l'action n'a pas de bornes. */
export const BEFORE = 4
export const AFTER = 3
/** « Nouveau » pendant 7 jours après la publication. */
export const NEW_DAYS = 7

/** « Valence – Montélimar » : toujours qui contre qui, jamais le seul code. */
export const matchTitle = (m: Pick<FilmedMatch, 'equipes'>) => `${m.equipes.R} – ${m.equipes.V}`

/** « 06/12 » (année ajoutée si ce n'est pas l'année en cours). */
export function shortDate(iso: string, now = new Date()) {
  const [y, mo, d] = iso.split('-')
  if (!y || !mo || !d) return iso
  return Number(y) === now.getFullYear() ? `${d}/${mo}` : `${d}/${mo}/${y}`
}

/** « U17 M · 06/12 » */
export const matchLine = (m: Pick<FilmedMatch, 'competition' | 'date'>, now = new Date()) => [m.competition, shortDate(m.date, now)].filter(Boolean).join(' · ')

/** « 31–27 », ou rien. */
export const scoreText = (s?: [number, number]) => (s ? `${s[0]}–${s[1]}` : '')

/** Minute en cours (convention de Studio : 0 à 59 s = 1′). */
export const minuteOf = (temps?: number) => (temps === undefined || temps < 0 ? undefined : Math.floor(temps / 60) + 1)

/** Quand, dans le match : « 21′ », ou « Set 2 » au volley ; vide si on ne sait pas. `mark` : signe des minutes. */
export function whenOf(a: Pick<FilmedAction, 'temps' | 'set'>, mark = '′'): string {
  if (a.set) return `Set ${a.set}`
  const min = minuteOf(a.temps)
  return min ? `${min}${mark}` : ''
}

/** Geste du volley, sans son résultat (« attaque_reussi » → attaque) ; undefined pour une action de handball. */
export const skillOf = (a: Pick<FilmedAction, 'geste'>) => a.geste?.split('_')[0] as VolleySkill | undefined

/** L'action fait marquer un but à son équipe. */
export const isGoal = (a: Pick<FilmedAction, 'type' | 'role'>) => a.type === 'but' || (a.type === '7m' && a.role === 'buteur')

/** Score après l'action (but : +1 à l'équipe qui l'a fait ; volley : score du set), ou undefined. */
export function scoreAfter(a: FilmedAction): [number, number] | undefined {
  if (a.scoreSet) return a.scoreSet
  if (!a.scoreAvant) return undefined
  const [r, v] = a.scoreAvant
  if (!isGoal(a)) return [r, v]
  return a.equipe === 'R' ? [r + 1, v] : [r, v + 1]
}

/** Libellé neutre de l'action, du point de vue du joueur relié (mêmes mots que Studio). */
export function actionLabel(a: Pick<FilmedAction, 'type' | 'role' | 'sous' | 'geste'>): string {
  const precis = motPrecis(a.type, a.sous)
  if (precis) return precis
  switch (a.type) {
    case 'geste':
      return (a.geste && VOLLEY_PILLS[a.geste]?.long) || 'Action'
    case 'but':
      return 'But'
    case 'tir':
      return 'Tir'
    case '7m':
      return a.role === 'buteur' ? 'But 7 m' : a.role === 'gardien' ? 'Arrêt 7 m' : 'Tir 7 m'
    case 'arret':
      return 'Arrêt'
    case 'sanction':
      return 'Sanction'
    case 'perte':
      return 'Possession perdue'
    case 'passe_decisive':
      return 'Passe décisive'
    case '7m_obtenu':
      return '7 m obtenu'
    case 'jf_obtenu':
      return 'Jet franc obtenu'
    case 'defense':
      return 'Défense'
    case 'relance':
      return 'Relance'
    case '2min_provoquee':
      return '2 min provoquées'
    case '2min':
      return '2 minutes'
    case 'combinaison':
      return 'Combinaison'
    case 'jet_franc':
      return 'Jet franc'
    default:
      return 'Action'
  }
}

/**
 * Début de la note d'un moment, lue par le lecteur pour ranger l'action sous sa pastille (src/actionFilter.ts momentKind :
 * libellé de matchSheet.ts KIND_LABEL suivi du score « 12-9 »). Les autres types : rangés sous « Autres ».
 */
function kindPrefix(a: FilmedAction): string | undefined {
  switch (a.type) {
    case 'but':
      return 'But'
    case 'tir':
      return 'Tir'
    case '7m':
      return a.role === 'buteur' ? 'But 7m' : a.role === 'gardien' ? 'Arrêt 7m' : 'Tir 7m'
    case 'arret':
      return 'Arrêt'
    case '2min':
      return '2 min'
    default:
      return undefined
  }
}

/** Note du moment dans le lecteur : « But 12-9 · 21′ » (rangé sous BUT) ou « Passe décisive · 21′ · 12-9 ». */
export function momentNote(a: FilmedAction): string {
  const s = scoreAfter(a)
  const score = s ? `${s[0]}-${s[1]}` : ''
  const minute = whenOf(a)
  const prefix = kindPrefix(a)
  const parts = prefix && score ? [`${prefix} ${score}`, minute] : [actionLabel(a), minute, score]
  return parts.filter(Boolean).join(' · ').slice(0, 120)
}

/** Actions lisibles (avec un instant), dans l'ordre du match. */
export const playable = (m: Pick<FilmedMatch, 'actions'>) => m.actions.filter((a) => Number.isFinite(a.instant) && a.instant >= 0).sort((a, b) => a.instant - b.instant)

/** Passage d'une action : début et durée (600 s au plus, comme les moments du lecteur). */
export function passageOf(a: FilmedAction): { at: number; dur: number } {
  const at = Math.max(0, a.debut ?? a.instant - BEFORE)
  const end = Math.max(at + 1, a.fin ?? a.instant + AFTER)
  return { at, dur: Math.min(600, Math.round(end - at)) }
}

/** Moments du lecteur pour un match : une action = un moment. */
export const momentsFor = (m: Pick<FilmedMatch, 'actions'>): VideoMoment[] => playable(m).map((a) => ({ ...passageOf(a), note: momentNote(a) }))

/**
 * Le match comme une vidéo du lecteur de l'appli (VideoDock / VideoPlayer) : identifiant fixe « studio:<code> », jamais
 * enregistré dans la base de l'appli (lecture seulement).
 */
export function toVideo(m: FilmedMatch, playerId: string, url: string): Video {
  const moments = momentsFor(m)
  return { id: `studio:${m.code}`, updatedAt: 0, targetKind: 'player', targetId: playerId, url, title: `${matchTitle(m)} · ${matchLine(m)}`, at: moments[0]?.at, moments }
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`

/**
 * Résumé factuel du match pour ce joueur : « 3 buts sur 4 tirs · 2 passes décisives », « 5 arrêts » (statistiques
 * permises, aucun jugement).
 */
export function summary(m: Pick<FilmedMatch, 'actions'>): string {
  const as = playable(m)
  if (as.some((a) => a.geste)) return gestesSummary(as)
  const buts = as.filter(isGoal).length
  const tirs = buts + as.filter((a) => a.type === 'tir' || (a.type === '7m' && a.role === 'tireur')).length
  const passes = as.filter((a) => a.type === 'passe_decisive').length
  const arrets = as.filter((a) => a.type === 'arret' || (a.type === '7m' && a.role === 'gardien')).length
  const parts = [
    tirs ? `${plural(buts, 'but', 'buts')} sur ${plural(tirs, 'tir', 'tirs')}` : '',
    passes ? plural(passes, 'passe décisive', 'passes décisives') : '',
    arrets ? plural(arrets, 'arrêt', 'arrêts') : '',
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : plural(as.length, 'action', 'actions')
}

/**
 * Volley : les gestes les plus notés du match, trois au plus, réussis sur notés (« 4 attaques réussies sur 6 · 2 contres
 * réussis sur 3 »). Des faits seulement, comme les buts sur tirs.
 */
function gestesSummary(as: FilmedAction[]): string {
  return VOLLEY_SKILLS.map((s) => {
    const mine = as.filter((a) => skillOf(a) === s.id)
    return { s, n: mine.length, ok: mine.filter((a) => a.geste?.endsWith('_reussi')).length }
  })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || b.ok - a.ok)
    .slice(0, 3)
    .map(({ s, n, ok }) => `${ok} ${ok > 1 ? s.plural : s.label.toLowerCase()} réussi${s.fem ? 'e' : ''}${ok > 1 ? 's' : ''} sur ${n}`)
    .join(' · ')
}

/** Publié depuis moins de NEW_DAYS jours. */
export const isNew = (m: Pick<FilmedMatch, 'publie'>, now = Date.now()) => {
  const t = Date.parse(m.publie)
  return Number.isFinite(t) && now - t >= 0 && now - t < NEW_DAYS * 86400_000
}

/** Ce que ce rôle voit : tout le staff ; l'observateur, les liaisons confirmées seulement ; le joueur, rien. */
export function visibleFor(role: string, list: FilmedMatch[]): FilmedMatch[] {
  if (role === 'joueur') return []
  const ok = role === 'observateur' ? list.filter((m) => m.confirme) : list
  return ok.filter((m) => playable(m).length > 0).sort((a, b) => b.date.localeCompare(a.date) || b.publie.localeCompare(a.publie))
}
