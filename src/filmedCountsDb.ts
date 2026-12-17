import { db } from './db'
import { filmedCounts } from './playerMatchStats'

/**
 * Matchs filmés par fiche, lus sur l'appareil : événements dont la feuille est calée sur sa vidéo, où la fiche est reliée
 * (src/playerMatchStats.ts filmedCounts). Partagé par le pictogramme « vidéos » de la liste (components/Pictos.tsx) et le
 * filtre « Avec une vidéo » (src/questionModel.ts), pour qu'ils ne divergent jamais (18/12, Geoffroy : filtre à 0 joueur
 * alors que le pictogramme montrait des vidéos). undefined : aucun événement calé.
 */
export async function loadFilmedCounts(): Promise<Map<string, number> | undefined> {
  const events = await db.events.filter((e) => !e.deleted && !!e.matchSheet?.sync).toArray()
  if (!events.length) return undefined
  const videos = await db.videos.where('targetId').anyOf(events.map((e) => e.id)).toArray()
  return filmedCounts(events, videos)
}
