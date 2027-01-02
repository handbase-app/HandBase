import type { EventMode } from './db'

/*
 * Mode d'un événement (16/12, décision de Geoffroy) : un événement n'est plus forcément un déplacement. Sur place (défaut,
 * champ absent), en direct (on le suit en diffusion), à revoir (on le regarde en vidéo après coup). Léger : un choix dans le
 * formulaire, une petite pastille sur les lignes et la page de l'événement (seulement « En direct » et « À revoir » : sur
 * place reste sans pastille, comme avant).
 */

export const EVENT_MODES: { value: EventMode; label: string }[] = [
  { value: 'surplace', label: 'Sur place' },
  { value: 'direct', label: 'En direct' },
  { value: 'revoir', label: 'À revoir' },
]

/** Pastille d'un événement : « En direct », « À revoir », ou rien (sur place). */
export const modeBadge = (mode?: EventMode | null) => (mode === 'direct' ? 'En direct' : mode === 'revoir' ? 'À revoir' : undefined)

/** Valeur enregistrée : rien pour « sur place » (le défaut, comme les événements d'avant). */
export const storedMode = (mode?: EventMode | null): EventMode | undefined => (mode === 'direct' || mode === 'revoir' ? mode : undefined)

/**
 * Proposer « À revoir » : l'événement a un lien vidéo, sa date est passée et aucun mode n'a été choisi (sur place par
 * défaut). Une simple proposition dans le formulaire : rien ne change tant qu'on ne la retient pas.
 */
export const suggestRevoir = (ev: { date: string; mode?: EventMode }, hasVideo: boolean, today: string) => hasVideo && !storedMode(ev.mode) && ev.date < today
