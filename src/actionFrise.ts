import type { FilmedAction } from './filmedMatches'
import { isGoal, skillOf } from './filmedMatches'
import { cutActive, toCopy, toFull, type CutTable } from './videoCut'

/*
 * Frise des actions du joueur en bas du match entier (maquette 75, validée le 21/12 : « Oui à tout »). Seulement ses
 * actions, à leur place dans le match, une couleur par sorte ; un trait à chaque coupure de la copie (la mi-temps) ; toucher
 * un trait = l'action, quelques secondes avant (début de son passage, comme « jouer ce passage ») ; glisser = d'une action
 * à l'autre. Tout le match, tenu droit comme en plein écran.
 * Échelle : temps de la COPIE quand la copie coupée est lue (ce qu'on voit défiler, sans l'avant-match ni la mi-temps),
 * sinon temps de la vidéo entière. Les instants reçus sont en secondes de la vidéo entière (calage), comme partout.
 * Calculs purs (test : npx jiti tools/test-frise-actions.ts) ; affichage : src/components/SimplePlayer.tsx.
 */

/** Sortes de traits (couleurs de la frise) ; volley : une par geste (« passeur » = la passe). */
export type Sorte = 'but' | 'tir' | 'passe' | 'arret' | 'autre' | 'attaque' | 'service' | 'contre' | 'reception' | 'passeur' | 'defense' | 'defense_volley'

/** Sorte d'une action du point de vue du joueur relié. */
export function sorteOf(a: Pick<FilmedAction, 'type' | 'role' | 'geste'>): Sorte {
  const g = skillOf(a)
  if (g) return g === 'passe' ? 'passeur' : g === 'defense' ? 'defense_volley' : g
  if (isGoal(a)) return 'but'
  if (a.type === 'arret' || (a.type === '7m' && a.role === 'gardien')) return 'arret'
  if (a.type === 'tir' || a.type === '7m') return 'tir'
  if (a.type === 'passe_decisive') return 'passe'
  if (a.type === 'defense') return 'defense'
  return 'autre'
}

/** Libellés de la légende, dans l'ordre. */
export const SORTE_LABEL: Record<Sorte, string> = { but: 'But', tir: 'Tir', passe: 'Passe décisive', arret: 'Arrêt', attaque: 'Attaque', service: 'Service', contre: 'Contre', reception: 'Réception', passeur: 'Passe', defense: 'Défense', defense_volley: 'Défense', autre: 'Autre action' }
export const SORTES: Sorte[] = ['but', 'tir', 'passe', 'arret', 'defense', 'service', 'reception', 'passeur', 'attaque', 'contre', 'defense_volley', 'autre']

/** Échelle de la frise : instant de la vidéo entière ↔ position 0…1. */
export interface Echelle {
  /** Position (0…1) d'un instant de la vidéo entière. */
  x(t: number): number
  /** Instant de la vidéo entière à la position x (0…1). */
  t(x: number): number
  /** Coupures (0…1) : la mi-temps d'une copie coupée en deux parties. */
  coupures: number[]
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)

/**
 * Échelle pour la vidéo lue. `duree` : durée de la vidéo chargée telle que le lecteur la donne (secondes de la vidéo
 * entière : les commandes de la copie coupée la convertissent déjà). Sans durée connue : undefined (pas de frise).
 */
export function echelle(duree: number | undefined, cut?: CutTable, dureeChargee?: number): Echelle | undefined {
  if (cut && cutActive(cut, dureeChargee)) {
    const total = cut.duree_copie
    return {
      x: (t) => clamp01(toCopy(cut, t) / total),
      t: (x) => toFull(cut, clamp01(x) * total),
      coupures: cut.segments.slice(1).map(([, , c]) => c / total),
    }
  }
  if (!duree || !isFinite(duree) || duree <= 0) return undefined
  return { x: (t) => clamp01(t / duree), t: (x) => clamp01(x) * duree, coupures: [] }
}

/** Action la plus proche d'une position touchée (indices dans l'ordre des instants) ; -1 sans action. */
export function plusProche(xs: readonly number[], x: number): number {
  let k = -1
  let d = Infinity
  for (let i = 0; i < xs.length; i++) {
    const e = Math.abs(xs[i] - x)
    if (e < d) {
      d = e
      k = i
    }
  }
  return k
}
