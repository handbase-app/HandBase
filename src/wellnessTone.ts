/*
 * Code couleur des notes du wellness côté STAFF (remarque de Geoffroy et Steph du 12/12 : « vert si c'est bien, rouge si
 * c'est pas bien, orange si c'est moyen »). Partie pure (ni React ni Dexie), testée par tools/test-wellness-couleurs.ts ;
 * écrans : src/pages/GroupWellness.tsx (wellness du groupe) et src/components/PlayerWellness.tsx (onglet Wellness de la
 * fiche). Jamais sur l'écran de saisie du jeune.
 *
 * Seuils (absolus, les mêmes pour tous) :
 *  - les quatre notes du matin (énergie, fraîcheur, humeur, sommeil ; 1 à 10, plus haut = mieux) : rouge 1 à 4,
 *    orange 5 et 6, vert 7 à 10 ;
 *  - la gêne (intensité la plus forte, 0 à 10, plus haut = moins bien : échelle inversée) : vert 0 à 3, orange 4 à 6,
 *    rouge 7 à 10 (mêmes bornes que painTone de src/wellness.ts).
 * La couleur suit toujours « bien / moyen / pas bien », jamais la valeur brute. Une moyenne (6,6) est d'abord arrondie à
 * l'entier le plus proche (7 → vert ; 6,5 → 7, Math.round). Valeur absente, pas un nombre, ou hors échelle : pas de couleur.
 * L'intensité d'une séance (RPE) et la charge n'ont PAS de couleur ici (ni bien ni pas bien ; la charge garde sa logique).
 * Rien de négatif n'est écrit : la couleur seule parle (nom neutre « vert / orange / rouge » pour les lecteurs d'écran).
 */
import type { WellnessKey } from './wellness'

export type NoteTone = 'bien' | 'moyen' | 'pasbien'
/** Ce qu'on colore : une des quatre notes du matin, la moyenne de ces notes, ou la gêne (inversée). */
export type ToneKey = WellnessKey | 'moyenne' | 'douleur'

/** Bornes : notes du matin, la dernière valeur rouge et la dernière orange ; gêne, la dernière verte et la dernière orange. */
export const NOTE_RED_MAX = 4
export const NOTE_ORANGE_MAX = 6
export const PAIN_GREEN_MAX = 3
export const PAIN_ORANGE_MAX = 6

/** Couleur d'une note (null : pas de note, ou hors échelle). Les moyennes sont arrondies avant (6,6 → 7 → « bien »). */
export function noteTone(key: ToneKey, v: number | null | undefined): NoteTone | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null
  const pain = key === 'douleur'
  if (v < (pain ? 0 : 1) || v > 10) return null
  const r = Math.round(v)
  if (pain) return r <= PAIN_GREEN_MAX ? 'bien' : r <= PAIN_ORANGE_MAX ? 'moyen' : 'pasbien'
  return r <= NOTE_RED_MAX ? 'pasbien' : r <= NOTE_ORANGE_MAX ? 'moyen' : 'bien'
}

/**
 * Couleurs (src/index.css, changent seules en clair / sombre) : rond plein et fond de la pastille. Le 12/12, Geoffroy trouve
 * les couleurs de la charte (vert-doux, ambre-doux) trop pastel : vert / orange / rouge francs (--note-*), fond = la
 * couleur mêlée à la carte (--note-fond : 40 % en clair, 38 % en sombre), le chiffre restant écrit en couleur du texte.
 */
export const TONE_DOT: Record<NoteTone, string> = { bien: 'var(--note-bien)', moyen: 'var(--note-moyen)', pasbien: 'var(--note-pasbien)' }
const fond = (c: string) => `color-mix(in srgb, var(${c}) var(--note-fond), var(--color-panel))`
export const TONE_BG: Record<NoteTone, string> = { bien: fond('--note-bien'), moyen: fond('--note-moyen'), pasbien: fond('--note-pasbien') }
/**
 * Choix C de la maquette 17 (Geoffroy, 12/12 : « pas assez péchu », « se rapprocher de l'encadrement des initiales ») :
 * couleurs des cadres de niveaux (Pôle / Comité / Ligue, src/levels.ts ; plus claires en sombre, plus foncées en clair),
 * CADRE vif de la couleur + fond légèrement teinté (--note-fond 22 %). `w` : épaisseur du cadre en px (cases 2,5 ; puces 1,5).
 * Ombre intérieure (pas de bordure) : la taille de la case ne bouge pas.
 */
export const toneStyle = (t: NoteTone, w = 2.5) => ({ background: TONE_BG[t], borderColor: 'transparent', boxShadow: `inset 0 0 0 ${w}px ${TONE_DOT[t]}` })
/** Nom neutre de la couleur (title, lecteurs d'écran) : jamais un jugement. */
export const TONE_NAME: Record<NoteTone, string> = { bien: 'vert', moyen: 'orange', pasbien: 'rouge' }
/** « repère couleur : vert » (vide sans couleur). */
export const toneLabel = (t: NoteTone | null) => (t ? `repère couleur : ${TONE_NAME[t]}` : '')
