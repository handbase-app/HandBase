import { eventLevel, type Level } from './levels'
import { isStageType, STAGE_LEVEL } from './selections'

/*
 * Liseré de niveau, maquette 13, endroits 4, 5 et 6 (11/12) : haut de la page d'un événement, réponses de « Demander »,
 * événement évalué, « à revoir » qui visent un stage. Fichier pur, testé par tools/test-liseres-pages.ts.
 */

type EventLike = { organizerUnitId?: string; type?: string }

/**
 * Niveau d'un événement : celui de son unité organisatrice (src/levels.ts, eventLevel), sinon celui de son type de stage
 * (stage national → France, stage ligue → Ligue, stage comité → Comité), comme le parcours de la fiche. Sinon : aucun.
 */
export function eventLevelOrStage(
  ev: EventLike,
  units: readonly { id: string; levelId: string; deleted?: boolean }[],
  levels: readonly { id: string; name: string }[],
): Level | undefined {
  return eventLevel(ev, units, levels) ?? (isStageType(ev.type) ? STAGE_LEVEL[ev.type] : undefined)
}

/**
 * Stage visé par une ligne « à revoir » (un ou plusieurs événements) : parmi ceux qui ont un niveau, le premier à venir
 * (le plus proche, aujourd'hui compris) ; aucun à venir : le plus récent des passés. Aucun avec un niveau : rien.
 */
export function rewatchStage<E extends { id: string; date?: string; deleted?: boolean }>(
  events: readonly (E | undefined)[],
  today: string,
  levelOf: (e: E) => Level | undefined,
): { event: E; level: Level } | undefined {
  const withLevel = events
    .filter((e): e is E => !!e && !e.deleted)
    .map((event) => ({ event, level: levelOf(event) }))
    .filter((x): x is { event: E; level: Level } => !!x.level)
  const day = (x: { event: E }) => x.event.date ?? ''
  const coming = withLevel.filter((x) => day(x) >= today).sort((a, b) => day(a).localeCompare(day(b)))
  if (coming.length) return coming[0]
  return withLevel.sort((a, b) => day(b).localeCompare(day(a)))[0]
}
