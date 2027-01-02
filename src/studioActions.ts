import type { StudioType } from './filmedMatches'
import type { MatchSheet, MatchSync, Side, StoredAction, StudioPoint } from './matchSheet'
import { actionKeys } from './matchSheet'

/*
 * Actions pointées ou vérifiées dans Studio, en plus de la feuille FFHB (maquette 99, idée B, validée le 29/12) : « Marcher »,
 * « Interception », « 7 m obtenu », et sur une ligne de la feuille le passeur et l'endroit du tir. Rangées avec le calage
 * (matchSheet.sync.studio), par côté et n° de maillot, jamais un nom ; écrites par Studio (buts_match/butsmatch/hand_maj.py),
 * lues seulement ici. Jamais ce que Studio devine, ni les conseils, commentaires ou étoiles d'un entraîneur.
 * Mots neutres : une perte de balle sans raison notée reste « Possession perdue ».
 * Calculs purs (test : npx jiti tools/test-encart-actions.ts).
 */

/** Tir et arrêt du gardien d'en face notés à ce temps de jeu près (s) : la même action (même règle que Studio). */
const APPARIER = 3

const PERTE: Record<string, string> = { marcher: 'Marcher', faute: 'Passage en force', zone: 'Passage en zone' }
const DEFENSE: Record<string, string> = { int: 'Interception', ctr: 'Contre', rec: 'Ballon récupéré', force: 'Passage en force obtenu', marcher: 'Marcher obtenu' }

/** « Marcher », « Interception »… ; undefined : l'action garde son mot général (« Possession perdue », « Défense »). */
export const motPrecis = (type: StudioType, sous?: string): string | undefined => (sous ? (type === 'perte' ? PERTE : type === 'defense' ? DEFENSE : {})[sous] : undefined)

/** Actions de Studio montrées dans l'appli (les autres sont ignorées : une version plus récente de Studio peut en ajouter). */
const MONTREES: readonly string[] = ['perte', 'defense', '7m_obtenu', 'jf_obtenu', '2min_provoquee', 'passe_decisive'] satisfies StudioType[]

/** Points de Studio lisibles, dans l'ordre de la vidéo. */
export const pointsOf = (sync?: MatchSync): (StudioPoint & { k: StudioType })[] =>
  (sync?.studio?.a ?? []).filter((x): x is StudioPoint & { k: StudioType } => MONTREES.includes(x.k) && Number.isFinite(x.v) && x.v >= 0).sort((a, b) => a.v - b.v)

/** Indice, dans la liste de la feuille, du joueur de ce côté qui porte ce numéro. */
export const joueurDe = (ms: Pick<MatchSheet, 'players'>, side?: Side, num?: number): number | undefined => {
  if (!side || num === undefined) return undefined
  const i = ms.players.findIndex((p) => p.side === side && Number(p.num) === num)
  return i < 0 ? undefined : i
}

export type NomDe = (playerId: string) => string | undefined

/** « Léo R. », sinon « n° 7 » (joueur sans fiche reliée). */
export function nomDe(ms: Pick<MatchSheet, 'players'>, i: number | undefined, nameOf?: NomDe): string | undefined {
  const sp = i === undefined ? undefined : ms.players[i]
  return sp && ((sp.playerId && nameOf?.(sp.playerId)) || (sp.num ? `n° ${sp.num}` : undefined))
}

/** « de Léo R. », « d’Adam B. », « du n° 7 ». */
const de = (nom: string) => (nom.startsWith('n°') ? `du ${nom}` : /^[aeiouàâäéèêëîïôöùûü]/i.test(nom) ? `d’${nom}` : `de ${nom}`)
const par = (nom: string) => (nom.startsWith('n°') ? `le ${nom}` : nom)

/** Endroit d'où part le tir (zones de Studio, vues de l'attaquant). */
function endroit(z?: string): string | undefined {
  if (!z) return undefined
  if (z === 'aile_g') return 'aile gauche'
  if (z === 'aile_d') return 'aile droite'
  if (z === 'ca') return 'contre-attaque'
  return z.startsWith('6m') ? 'tir à 6 m' : z.startsWith('9m') ? 'tir à 9 m' : undefined
}
const ISSUE: Record<string, string> = { nc: 'À côté', pot: 'Sur le poteau', ctr: 'Contré' }

const estTir = (k: string) => k === 'tir' || k === 'tir7'
const estArret = (k: string) => k === 'arret' || k === 'arret7'
const coteDe = (ms: Pick<MatchSheet, 'players'>, a: StoredAction): Side | undefined => (a.pl === undefined ? undefined : ms.players[a.pl]?.side) ?? a.side

type Feuille = Pick<MatchSheet, 'actions' | 'players' | 'sync'>

/** Ce que l'on sait de plus sur chaque ligne de la feuille : tir ↔ arrêt (la feuille), passeur, endroit et issue (Studio). */
export function precisionsOf(ms: Feuille) {
  const cles = actionKeys(ms.actions)
  const details = ms.sync?.studio?.d ?? {}
  const arretDe = new Map<number, number>()
  const tirDe = new Map<number, number>()
  ms.actions.forEach((a, i) => {
    if (!estTir(a.k) || details[cles[i]]?.r) return // à côté, poteau, contré : pas d'arrêt du gardien
    const cote = coteDe(ms, a)
    let best: number | undefined
    ms.actions.forEach((b, j) => {
      if (!estArret(b.k) || b.p !== a.p || tirDe.has(j) || !cote || coteDe(ms, b) === cote) return
      const d = Math.abs(b.t - a.t)
      if (d <= APPARIER && (best === undefined || d < Math.abs(ms.actions[best].t - a.t))) best = j
    })
    if (best !== undefined) {
      arretDe.set(i, best)
      tirDe.set(best, i)
    }
  })
  /** Passeur de la ligne i (but) : indice dans la liste de la feuille. */
  const passeurDe = (i: number) => {
    const a = ms.actions[i]
    return a.k === 'but' || a.k === 'but7' ? joueurDe(ms, coteDe(ms, a), details[cles[i]]?.p) : undefined
  }
  const nom = (i: number | undefined, nameOf?: NomDe) => nomDe(ms, i, nameOf)
  return {
    arretDe,
    passeurDe,
    /** Deuxième ligne de l'encart pour la ligne i : « Passe de Léo R. · tir à 9 m », « Arrêté par Sacha P. ». */
    plus(i: number, nameOf?: NomDe): string | undefined {
      const a = ms.actions[i]
      if (estArret(a.k)) {
        const t = tirDe.get(i)
        const qui = t === undefined ? undefined : nom(ms.actions[t].pl, nameOf)
        return qui && [`Tir ${de(qui)}`, endroit(details[cles[t!]]?.z)?.replace('tir ', '')].filter(Boolean).join(' · ')
      }
      const d = details[cles[i]]
      const passeur = nom(passeurDe(i), nameOf)
      const g = arretDe.get(i)
      const gardien = g === undefined ? undefined : nom(ms.actions[g].pl, nameOf)
      const s = [passeur && `Passe ${de(passeur)}`, gardien && `Arrêté par ${par(gardien)}`, d?.r && ISSUE[d.r], endroit(d?.z)].filter(Boolean).join(' · ')
      return s ? s.charAt(0).toUpperCase() + s.slice(1) : undefined
    },
    /** Deuxième ligne pour le passeur du but i : « But de Hugo M. ». */
    plusPasseur(i: number, nameOf?: NomDe): string | undefined {
      const qui = nom(ms.actions[i].pl, nameOf)
      return qui && `But ${de(qui)}`
    },
  }
}
