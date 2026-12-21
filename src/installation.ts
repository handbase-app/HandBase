import { liveQuery } from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { alive, db, type Assignment, type ConfigItem, type Level, type Unit } from './db'
import { accessLine, perimeterOf, teamAccess, teamMembersOnDevice, type Perimeter } from './perimeter'
import { currentUserId, useRole } from './roles'
import { spyTarget } from './spy'
import { setViewAsScope } from './viewAsFilter'
import { perimeterSignature } from './viewAsScope'
import { applySportConfig, currentSport, resolveSportConfig, sportHas, sportProfile, type SportConfig, type SportFeature, type SportProfile } from './sportConfig'
import { sortLevels } from './structureTree'
import { setInstallationAppearance } from './theme'
import { resolveAppearance } from './uiStyle'

/*
 * Configuration de l'installation (supabase/044_structure.sql) : sport et postes (table hb_config, src/sportConfig.ts), style
 * de l'interface et identité de l'organisation (clé « apparence », src/uiStyle.ts), structure (niveaux, unités, affectations ; src/structureTree.ts).
 *
 * La configuration est lue en continu dans la base locale : à chaque changement, POSITIONS (src/sportConfig.ts) est mis à
 * jour sur place et les écrans abonnés (useSportConfig, appelé par l'App) se redessinent. Table vide : handball.
 */

const listeners = new Set<() => void>()
liveQuery(() => db.config.toArray()).subscribe({
  next: (rows: ConfigItem[]) => {
    // Style de l'installation (polices, arrondis, couleurs ; src/uiStyle.ts) : posé tout de suite sur la page.
    setInstallationAppearance(resolveAppearance(rows))
    if (applySportConfig(resolveSportConfig(rows))) listeners.forEach((l) => l())
  },
  error: () => {
    /* base locale indisponible : on garde les valeurs par défaut */
  },
})

/** Configuration du sport en cours ; redessine le composant quand elle change. */
export function useSportConfig(): SportConfig {
  const [, force] = useState(0)
  useEffect(() => {
    const l = () => force((n) => n + 1)
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])
  return currentSport()
}

/** Le sport de l'installation a-t-il cette fonction (Gest'Hand, feuille de match FFHB) ? Redessine quand le sport change. */
export const useSportHas = (f: SportFeature) => sportHas(f, useSportConfig().sport)

/** Profil du sport en cours (mot courant « hand » / « volley », fédération…), suivi comme useSportConfig. */
export const useSportProfile = (): SportProfile => sportProfile(useSportConfig().sport)

/** Lignes brutes de la configuration (écran Structure). */
export const useConfigRows = () => useLiveQuery(() => db.config.toArray().then(alive), [], [] as ConfigItem[])

/** Niveaux, dans l'ordre. */
export const useLevels = () => useLiveQuery(() => db.levels.toArray().then((ls) => sortLevels(ls)), [], [] as Level[])
/** Unités (non supprimées). */
export const useUnits = () => useLiveQuery(() => db.units.toArray().then(alive), [], [] as Unit[])
/** Affectations (non supprimées). */
export const useAssignments = () => useLiveQuery(() => db.assignments.toArray().then(alive), [], [] as Assignment[])

/**
 * Périmètre du compte (supabase/046_perimetre.sql, règle dans src/perimeter.ts), calculé sur la structure de l'appareil :
 * affichage (« Ton périmètre : … »), bilan ouvert dessus, zones grisées. Le serveur, lui, filtre les données ; l'appareil ne
 * fait que le montrer. « Voir comme… » : celui du membre simulé. undefined pendant le chargement.
 */
export function usePerimeter(): Perimeter | undefined {
  const role = useRole()
  const uid = currentUserId()
  const data = useLiveQuery(async () => ({ units: await db.units.toArray(), levels: await db.levels.toArray(), assignments: await db.assignments.toArray() }), [])
  return useMemo(() => (data ? perimeterOf({ userId: uid, admin: role === 'admin', ...data }) : undefined), [data, uid, role])
}

/**
 * Compte limité à certaines équipes (supabase/089, maquette 74, écran B) : « Ton accès : N1 · 20 joueurs », en haut de la
 * liste des joueurs. null pour tous les autres comptes.
 */
export function useAccessLine(): string | null {
  const per = usePerimeter()
  const limited = !!per?.limited
  const n = useLiveQuery(
    async () => {
      if (!limited) return 0
      const known = new Set((await db.players.toCollection().primaryKeys()) as string[])
      return teamMembersOnDevice(per!.teams, await db.groups.toArray(), known)
    },
    [limited, per?.teams.join('|')],
    0,
  )
  return per ? accessLine(per, n) : null
}

/**
 * « Voir comme… » : calcule le périmètre du membre simulé et le pose sous tous les écrans (src/viewAsFilter.ts), avant le
 * premier affichage (main.tsx). Suit ensuite la base : joueurs reçus (leurs lignes rattachées deviennent visibles avec
 * eux) ; structure ou affectations changées au point de changer le périmètre : l'appli est rechargée (tous les écrans
 * relisent). Sans simulation : rien.
 */
/** Administrateurs (créateurs des groupes qui comptent comme équipes) ; vide hors ligne. */
async function adminIds(): Promise<Set<string>> {
  const { supabase } = await import('./sync')
  if (!supabase) return new Set()
  const { data, error } = await supabase.rpc('hb_members')
  if (error) return new Set()
  return new Set(((data ?? []) as { user_id: string; role: string | null }[]).filter((p) => p.role === 'admin').map((p) => p.user_id))
}

export async function startViewAs(): Promise<void> {
  const t = spyTarget()
  if (!t) return
  const perimeter = async () =>
    perimeterOf({
      userId: t.uid,
      admin: t.role === 'admin',
      units: await db.units.toArray(),
      levels: await db.levels.toArray(),
      assignments: await db.assignments.toArray(),
    })
  const per = await perimeter()
  const sig = perimeterSignature(per)
  liveQuery(perimeter).subscribe({
    next: (p) => {
      if (perimeterSignature(p) !== sig) window.location.reload()
    },
    error: () => {},
  })
  if (per.all) return setViewAsScope(null)
  // Membre avec équipes (089) : joueurs de ses équipes et de leurs matchs, calculés comme le serveur (l'appareil de
  // l'administrateur a tous les groupes et événements ; administrateurs lus une fois).
  let teamPlayers: Set<string> | undefined
  if (per.teams.length) {
    const admins = await adminIds()
    teamPlayers = teamAccess(per.teams, await db.groups.toArray(), await db.events.toArray(), admins, t.uid).players
  }
  // Joueurs d'abord, filtrés sur le seul périmètre (aucune ligne rattachée n'est lue ici).
  setViewAsScope({ per, uid: t.uid, players: new Set(), teamPlayers })
  const ids = async () => new Set((await db.players.toCollection().primaryKeys()) as string[])
  setViewAsScope({ per, uid: t.uid, players: await ids(), teamPlayers })
  liveQuery(ids).subscribe({ next: (players) => setViewAsScope({ per, uid: t.uid, players, teamPlayers }), error: () => {} })
}
