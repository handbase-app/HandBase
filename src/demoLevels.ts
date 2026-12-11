import type { PlayerGroup, PolePeriod, SelectionPeriod } from './db'
import { selectionGroupId, selectionGroupName, type SelectionRef } from './selections'

/*
 * Niveaux de la démonstration (11/12, Geoffroy : « autour des carrés avec les initiales, je vois pas les petites bandes ») :
 * de quoi voir tous les dessins de l'anneau (src/levels.ts) dans « Groupe pôle (démonstration) ». Fichier pur, sans rand()
 * (le reste de la démo ne bouge pas), testé par tools/test-demo-niveaux.ts.
 *  - France : une période de sélection en cours (groupe permanent « Équipe de France U17 masculin », membres calculés) ;
 *  - Pôle : une période au Pôle en cours sur la fiche ;
 *  - Ligue, Comité : la démo n'a pas de structure (ni ligue ni comité), donc deux groupes de démonstration de cette portée ;
 *  - plus une sélection et un Pôle passés (aucun anneau, mais le parcours de la fiche et la saison passée du groupe France).
 */

const FRANCE_U17_M: SelectionRef = { level: 'france', category: 'U17', sex: 'M' }
const SEASON = '2026-09-01'
const LAST_SEASON = { from: '2025-09-01', to: '2026-06-30' }

/** Combinaisons, dans l'ordre des 10 jeunes du groupe pôle de la démo. */
export const DEMO_LEVEL_PLAN: readonly (readonly ('france' | 'pole' | 'ligue' | 'comite' | 'passe')[])[] = [
  ['france'],
  ['pole'],
  ['ligue'],
  ['comite'],
  ['france', 'pole'],
  ['ligue', 'comite'],
  ['pole', 'ligue'],
  ['france', 'comite'],
  ['france', 'pole', 'ligue'],
  ['passe'],
]

export interface DemoLevels {
  /** Périodes à poser sur les fiches (identifiant → champs). */
  fiches: Record<string, { poles?: PolePeriod[]; selections?: SelectionPeriod[] }>
  /** Groupes Ligue et Comité de la démonstration (identifiants « <prefix>g-… », effacés avec la démo). */
  groups: PlayerGroup[]
  /** Groupe permanent France U17 masculin, à créer s'il manque (jamais effacé : comme ceux des administrateurs). */
  france: PlayerGroup
}

export function buildDemoLevels(ids: readonly string[], prefix: string, now: number): DemoLevels {
  const fiches: DemoLevels['fiches'] = {}
  const ligue: string[] = []
  const comite: string[] = []
  DEMO_LEVEL_PLAN.forEach((plan, i) => {
    const id = ids[i]
    if (!id) return
    const f: { poles?: PolePeriod[]; selections?: SelectionPeriod[] } = {}
    if (plan.includes('france')) f.selections = [{ level: 'france', category: 'U17', sex: 'M', from: SEASON }]
    if (plan.includes('pole')) f.poles = [{ site: 'Valence', from: '2025-09-01' }]
    if (plan.includes('passe')) {
      f.selections = [{ level: 'france', category: 'U17', sex: 'M', ...LAST_SEASON, exitReason: 'fin_saison' }]
      f.poles = [{ site: 'Valence', ...LAST_SEASON, exitReason: 'fin_cursus' }]
    }
    if (plan.includes('ligue')) ligue.push(id)
    if (plan.includes('comite')) comite.push(id)
    if (f.poles || f.selections) fiches[id] = f
  })
  const groups: PlayerGroup[] = [
    { id: prefix + 'g-ligue', name: 'Sélection Ligue (démonstration)', description: 'Groupe régional fictif', scope: 'ligue', playerIds: ligue, updatedAt: now },
    { id: prefix + 'g-comite', name: 'Sélection Comité (démonstration)', description: 'Groupe départemental fictif', scope: 'comite', playerIds: comite, updatedAt: now },
  ]
  const france: PlayerGroup = {
    id: selectionGroupId(FRANCE_U17_M),
    name: selectionGroupName(FRANCE_U17_M),
    playerIds: [],
    selection: FRANCE_U17_M,
    private: false,
    sex: 'M',
    scope: 'federation',
    updatedAt: now,
  }
  return { fiches, groups, france }
}
