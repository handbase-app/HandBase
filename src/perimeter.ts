/*
 * Périmètre d'un compte (supabase/046_perimetre.sql) : les joueurs qu'il reçoit du serveur, et ce qui leur est rattaché
 * (avis, mesures, « vu », « à revoir », vidéos d'un joueur). Le serveur filtre (règles de lecture) ; l'appli affiche le
 * périmètre (« Ton périmètre : Comité du Var (83) »), ouvre le bilan dessus et grise ce qui est en dehors.
 *
 * MÊME RÈGLE que le serveur (hb_scope_of) :
 *  - périmètre = chaque unité où le compte est affecté + toutes ses sous-unités ;
 *  - administrateur, ou affecté à une unité de niveau Fédération : tout ;
 *  - unité qui porte un n° de club (et ses sous-unités) : les joueurs de ce club (n° de club, à défaut début de la licence) ;
 *  - autre unité (ligue, comité, pôle…) : les départements de l'unité et de ses sous-unités, plus le département tiré du
 *    n° de chaque club en dessous (outre-mer : ligues 64 à 70 → 971, 973, 972, 988, 974, 976) ;
 *  - sans affectation : rien (hors administrateurs) ;
 *  - ses propres fiches (créées par lui) restent visibles ;
 *  - affectation avec ÉQUIPES (supabase/089_acces_equipes.sql, maquette 74) : elle ne donne que ces équipes, pas son unité
 *    (voir « Équipes » plus bas : clé d'équipe, groupes qui comptent, matchs d'une équipe, ce que voit un compte limité).
 *
 * Fichier pur (ni Dexie ni React) : testé par tools/test-perimetre.ts. Aussi : le plan de la synchronisation quand le
 * périmètre change (src/sync.ts) : quelles tables relire depuis le début, quelles lignes oublier.
 */
import type { AssignmentRow, LevelRow, UnitRow } from './structureTree'

// ---------- Département et club d'un joueur ----------

/** Ligues ultramarines : un seul territoire, son n° de département (le n° de club donne « 01 » après la ligue). */
export const OUTRE_MER_LIGUE: Record<string, string> = { '64': '971', '65': '973', '66': '972', '67': '988', '69': '974', '70': '976' }

type DeptFields = { clubCode?: string; license?: string; department?: string }

/**
 * Département du club, lu dans le numéro FFHB : 63 = ligue, 83 = département…
 * (N° club 6383015, licence 6383015xxxxxx). Ligues ultramarines (64 à 70) : le territoire (6401xxx → 971).
 * Le n° de club est prioritaire : il est toujours renseigné. Joueur sans licence (fiche proposée) : département saisi à la main.
 * Même règle côté serveur : hb_player_dept (supabase/010_secteurs.sql, 045_departement_outre_mer.sql).
 */
export function playerDepartment(p: DeptFields): string | undefined {
  const code = /^\d{7}$/.test(p.clubCode ?? '') ? p.clubCode : /^\d{13}$/.test(p.license ?? '') ? p.license : undefined
  if (!code) return p.department?.trim() || undefined
  return OUTRE_MER_LIGUE[code.slice(0, 2)] ?? code.slice(2, 4)
}

/** Club d'un joueur : n° de club saisi, à défaut les 7 premiers chiffres de la licence (serveur : hb_player_club). */
export function playerClub(p: { clubCode?: string; license?: string }): string | undefined {
  const c = p.clubCode?.trim()
  if (c) return c
  return /^\d{13}$/.test(p.license ?? '') ? p.license!.slice(0, 7) : undefined
}

/** Département d'un n° de club (undefined si ce n'est pas un n° FFHB à 7 chiffres). */
export const clubDepartment = (n: string) => (/^\d{7}$/.test(n) ? playerDepartment({ clubCode: n }) : undefined)

// ---------- Périmètre ----------

/** Unité où le compte est affecté, pour l'affichage. */
export interface PerimeterUnit {
  id: string
  name: string
  /** Départements couverts par l'unité (vide pour un club). */
  depts: string[]
  /** N° du club (unité de club). */
  club?: string
}

export interface Perimeter {
  /** Tout (administrateur, ou niveau Fédération). */
  all: boolean
  /** Départements couverts. */
  depts: string[]
  /** Clubs couverts (n° de club). */
  clubs: string[]
  /** Unités d'affectation (sans leurs sous-unités), triées par nom. */
  units: PerimeterUnit[]
  /** Administrateur (tout, quelles que soient ses affectations). */
  admin: boolean
  /** Équipes des affectations avec équipes (noms tels qu'enregistrés, sans doublon de clé), triées. Vide : aucune. */
  teams: string[]
  /** Compte limité à ses équipes : au moins une affectation avec équipes, aucune sans, pas administrateur. */
  limited: boolean
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/** Niveau Fédération : l'identifiant posé par supabase/044, ou un nom qui commence par « Fédération ». */
export function isFederationLevel(levelId: string, levels: readonly LevelRow[]) {
  if (levelId === 'niveau-federation') return true
  const l = levels.find((x) => x.id === levelId && !x.deleted)
  return !!l && fold(l.name).startsWith('federation')
}

const clubOf = (u: UnitRow) => u.clubNumber?.trim() || undefined

/** Unité et toutes ses sous-unités (non supprimées), sans boucle même si l'arbre en avait une. */
function subtree(byParent: Map<string, UnitRow[]>, root: UnitRow): UnitRow[] {
  const out = [root]
  const seen = new Set([root.id])
  for (let i = 0; i < out.length; i++) {
    for (const c of byParent.get(out[i].id) ?? []) {
      if (seen.has(c.id)) continue
      seen.add(c.id)
      out.push(c)
    }
  }
  return out
}

export function perimeterOf(input: {
  userId: string | null | undefined
  admin: boolean
  units: readonly UnitRow[]
  levels: readonly LevelRow[]
  assignments: readonly AssignmentRow[]
}): Perimeter {
  const units = input.units.filter((u) => !u.deleted)
  const byId = new Map(units.map((u) => [u.id, u]))
  const byParent = new Map<string, UnitRow[]>()
  for (const u of units) if (u.parentId) byParent.set(u.parentId, [...(byParent.get(u.parentId) ?? []), u])
  // Affectations du compte (unité existante) ; celles avec équipes ne donnent pas leur unité (089).
  const own = input.assignments.filter((a) => !a.deleted && !!input.userId && a.userId === input.userId && byId.has(a.unitId))
  const withTeams = own.filter(assignmentHasTeams)
  const mine = [...new Set(own.filter((a) => !assignmentHasTeams(a)).map((a) => a.unitId))]
    .map((id) => byId.get(id))
    .filter((u): u is UnitRow => !!u)
  const depts = new Set<string>()
  const clubs = new Set<string>()
  const shown: PerimeterUnit[] = []
  // Unité sans territoire (ni département ni club en dessous : un Pôle Espoirs) : celui de son parent le plus proche qui en a
  // un (le Pôle Aix → la Ligue Région Sud). Même règle que hb_scope_of (supabase/047_perimetre_poles.sql).
  const empty = (u: UnitRow) => subtree(byParent, u).every((x) => !clubOf(x) && !(x.departments ?? []).some(Boolean))
  const effective = (u: UnitRow) => {
    const seen = new Set([u.id])
    let cur = u
    while (empty(cur) && cur.parentId && !seen.has(cur.parentId) && byId.has(cur.parentId)) {
      seen.add(cur.parentId)
      cur = byId.get(cur.parentId)!
    }
    return cur
  }
  for (const assigned of mine) {
    const root = effective(assigned)
    const clubRoot = !!clubOf(root)
    const own = new Set<string>()
    for (const u of subtree(byParent, root)) {
      const n = clubOf(u)
      if (clubRoot) {
        if (n) clubs.add(n)
        continue
      }
      for (const d of u.departments ?? []) if (d) (depts.add(d), own.add(d))
      const d = n && clubDepartment(n)
      if (d) (depts.add(d), own.add(d))
    }
    shown.push({ id: assigned.id, name: assigned.name, depts: [...own].sort(), ...(clubRoot ? { club: clubOf(root) } : {}) })
  }
  const all = input.admin || mine.some((u) => isFederationLevel(u.levelId, input.levels))
  const teams = new Map<string, string>()
  if (!input.admin)
    for (const a of withTeams)
      for (const t of teamNames(a.equipes)) {
        const k = teamKey(t)
        if (k && !teams.has(k)) teams.set(k, t.trim())
      }
  return {
    all,
    admin: input.admin,
    depts: [...depts].sort(),
    clubs: [...clubs].sort(),
    units: shown.sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    teams: [...teams.values()].sort((a, b) => a.localeCompare(b, 'fr')),
    limited: !all && withTeams.length > 0 && mine.length === 0,
  }
}

/** Le compte a-t-il un périmètre (tout, ou au moins un département, un club ou une équipe) ? */
export const hasPerimeter = (per: Perimeter) => per.all || per.depts.length > 0 || per.clubs.length > 0 || (per.teams?.length ?? 0) > 0

/**
 * Ce joueur est-il dans le périmètre (ou créé par ce compte) ? Même règle que les règles de lecture de 046 ; avec des équipes
 * (089), `teamPlayers` : les joueurs que ses équipes lui donnent (teamAccess).
 */
export function inPerimeter(
  per: Perimeter,
  p: DeptFields & { id?: string; createdBy?: string },
  userId?: string | null,
  teamPlayers?: ReadonlySet<string>,
): boolean {
  if (per.all) return true
  if (userId && p.createdBy === userId) return true
  if (teamPlayers && p.id && teamPlayers.has(p.id)) return true
  const d = playerDepartment(p)
  if (d && per.depts.includes(d)) return true
  const c = playerClub(p)
  return !!c && per.clubs.includes(c)
}

/** Départements où le compte voit des joueurs (ceux de ses clubs compris) : pour la carte du bilan. */
export function perimeterDepts(per: Perimeter): string[] {
  const out = new Set(per.depts)
  for (const c of per.clubs) {
    const d = clubDepartment(c)
    if (d) out.add(d)
  }
  return [...out].sort()
}

/** Le département est-il (au moins en partie) dans le périmètre ? Toujours vrai pour « tout ». */
export const deptInPerimeter = (per: Perimeter, dept: string) => per.all || perimeterDepts(per).includes(dept)

/**
 * Texte du périmètre : « Toute la base », « Comité du Var (83) », « Ligue Sud (04, 05, 06, 13, 83, 84) », « Club A (n° 6383001) » ;
 * plusieurs affectations séparées par « ; ». Sans affectation : null (à l'écran : un message dédié).
 */
export function perimeterText(per: Perimeter): string | null {
  if (per.all) return per.admin ? 'Toute la base (administrateur)' : 'Toute la base'
  const teams = per.teams?.length ? `${per.teams.join(' · ')}${per.limited ? ' seulement' : ''}` : ''
  if (!per.units.length) return teams || (per.teams && per.limited ? 'Aucune équipe' : null)
  return [unitsText(per), teams].filter(Boolean).join(' ; ')
}

function unitsText(per: Perimeter): string {
  return per.units
    .map((u) => {
      if (u.club) return `${u.name} (n° ${u.club})`
      if (!u.depts.length) return u.name
      // Le nom porte déjà le seul département ? « Comité du Var (83) » : on ne le répète pas s'il y est déjà entre parenthèses.
      const list = u.depts.length > 8 ? `${u.depts.length} départements` : u.depts.join(', ')
      return u.name.includes(`(${list})`) ? u.name : `${u.name} (${list})`
    })
    .join(' ; ')
}

/**
 * Lieu où ouvrir le bilan de détection : un seul département → ce département ; plusieurs, tous dans une même région → la
 * région ; sinon (ou « tout ») : null (la France).
 */
export function perimeterPlace(per: Perimeter, regionOf: (dept: string) => string | undefined): { region: string; dept: string } | null {
  if (per.all) return null
  const depts = perimeterDepts(per)
  if (!depts.length) return null
  if (depts.length === 1) return { region: regionOf(depts[0]) ?? '', dept: depts[0] }
  const regions = new Set(depts.map(regionOf))
  if (regions.size === 1) {
    const [r] = regions
    return r ? { region: r, dept: '' } : null
  }
  return null
}

// ---------- Équipes (supabase/089_acces_equipes.sql, maquette 74) ----------
/*
 * MÊME RÈGLE que le serveur :
 *  - une affectation peut porter des équipes (equipes : noms sans saison) ; elle ne donne alors que ces équipes ;
 *  - ÉQUIPE = groupe du staff (ni privé, ni « Mon staff », ni pôle, ni sélection, non archivé, non supprimé) créé par un
 *    administrateur ; CLÉ = son nom sans la saison, en minuscules (teamKey) : le groupe de la saison suivante a la même clé,
 *    l'accès suit l'équipe tout seul ;
 *  - MATCH OU ÉVÉNEMENT D'UNE ÉQUIPE : l'équipe qui y a le plus de ses joueurs (égalité : toutes) ;
 *  - compte limité : joueurs de ses équipes et de leurs MATCHS (adversaires compris ; stage, tournoi, détection, autre type ou
 *    type absent : aucun joueur hors de ses équipes), avis des événements de ses équipes
 *    sur un joueur qu'il voit (et les siens), événements et groupes de ses équipes ;
 *  - il n'élargit jamais ce qu'il voit par ses propres écritures : les joueurs qu'il a ajoutés lui-même (addedBy) ne comptent
 *    pas, et ses propres événements ne comptent que pour les joueurs déjà dans ses équipes.
 */

/** Saison dans un nom (« 2026-2027 », « 2026/27 », « (saison 2026-2027) »). Même expression que hb_equipe_cle. */
const SEASON = /\(?\s*(saison\s*)?(19|20)[0-9]{2}\s*[-/–]\s*((19|20)?[0-9]{2})\s*\)?/gi
const EDGES = /^[\s,;:·–-]+|[\s,;:·–-]+$/g

/** Nom d'équipe d'un groupe, tel qu'affiché : son nom sans la saison (« N1 Club 2026-2027 » → « N1 Club »). */
export const teamLabel = (name: string | undefined) => (name ?? '').normalize('NFC').replace(SEASON, ' ').replace(/\s+/g, ' ').replace(EDGES, '')

/** Clé d'équipe (serveur : hb_equipe_cle) : nom sans saison, en minuscules ; undefined sans nom. */
export function teamKey(name: string | undefined): string | undefined {
  const k = (name ?? '').normalize('NFC').toLowerCase().replace(SEASON, ' ').replace(/\s+/g, ' ').replace(EDGES, '')
  return k || undefined
}

/** L'affectation porte-t-elle des équipes (présent et non null) ? Serveur : hb_affectation_equipes. */
export const assignmentHasTeams = (a: { equipes?: unknown }) => a.equipes !== undefined && a.equipes !== null

/** Noms d'équipes d'une affectation (valeurs non textuelles ignorées, comme le serveur). */
export const teamNames = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [])

/** Groupe (champs lus par la règle). */
export interface TeamGroupRow {
  id: string
  name?: string
  playerIds?: readonly string[]
  /** Qui a ajouté chaque joueur (posé par le serveur). */
  addedBy?: Readonly<Record<string, string>>
  createdBy?: string
  deleted?: boolean
  // Lus comme le serveur : seulement la valeur true compte (une valeur mal formée ne bloque rien).
  archived?: unknown
  private?: unknown
  team?: unknown
  poleUnitId?: string
  selection?: unknown
}

/** Événement (champs lus par la règle). */
export interface TeamEventRow {
  id: string
  /** Seul « match » ouvre les joueurs hors de ses équipes (adversaires). */
  type?: string
  playerIds?: readonly string[]
  addedBy?: Readonly<Record<string, string>>
  createdBy?: string
  deleted?: boolean
}

/** Ce groupe compte-t-il comme équipe ? `admins` : identifiants des comptes administrateurs. */
export function isTeamGroup(g: TeamGroupRow, admins: ReadonlySet<string>): boolean {
  return (
    !g.deleted &&
    g.archived !== true &&
    g.private !== true &&
    g.team !== true &&
    !g.poleUnitId &&
    (g.selection === undefined || g.selection === null) &&
    !!teamKey(g.name) &&
    !!g.createdBy &&
    admins.has(g.createdBy)
  )
}

export interface TeamOption {
  key: string
  /** Nom affiché (celui du groupe le plus récent de la clé, sans saison). */
  label: string
  /** Joueurs de l'équipe (tous les groupes de la clé, sans doublon). */
  players: number
}

/** Équipes proposées dans la fenêtre « Ce qu'il voit » (maquette 74, écran A), triées par nom. */
export function teamOptions(groups: readonly TeamGroupRow[], admins: ReadonlySet<string>): TeamOption[] {
  const by = new Map<string, { label: string; ids: Set<string> }>()
  for (const g of groups) {
    if (!isTeamGroup(g, admins)) continue
    const key = teamKey(g.name)!
    const cur = by.get(key) ?? { label: teamLabel(g.name), ids: new Set<string>() }
    for (const id of g.playerIds ?? []) cur.ids.add(id)
    by.set(key, cur)
  }
  return [...by]
    .map(([key, v]) => ({ key, label: v.label, players: v.ids.size }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr', { numeric: true }))
}

export interface TeamAccess {
  /** Joueurs vus : ceux des équipes, et tous ceux des MATCHS des équipes (adversaires compris). */
  players: Set<string>
  /** Joueurs des équipes seulement (« Ton accès : N1 · 20 joueurs »). */
  members: Set<string>
  /** Événements des équipes. */
  events: Set<string>
  /** Groupes des équipes. */
  groups: Set<string>
}

/**
 * Ce que donnent des équipes (serveur : hb_equipes_portee). `self` : le compte limité lui-même : les joueurs qu'il a ajoutés
 * (addedBy) ne comptent pas, ses propres événements seulement pour les joueurs déjà dans ses équipes.
 */
export function teamAccess(
  names: readonly string[],
  groups: readonly TeamGroupRow[],
  events: readonly TeamEventRow[],
  admins: ReadonlySet<string>,
  self?: string | null,
): TeamAccess {
  const keys = new Set(names.map(teamKey).filter((k): k is string => !!k))
  const notMine = (added: TeamGroupRow['addedBy'], p: string) => !self || added?.[p] !== self
  const teams = groups
    .filter((g) => isTeamGroup(g, admins))
    .map((g) => ({ id: g.id, key: teamKey(g.name)!, players: new Set((g.playerIds ?? []).filter((p) => notMine(g.addedBy, p))) }))
  const mine = teams.filter((t) => keys.has(t.key))
  const members = new Set(mine.flatMap((t) => [...t.players]))
  // Clés de chaque joueur (toutes les équipes).
  const keysOf = new Map<string, Set<string>>()
  for (const t of teams) for (const p of t.players) keysOf.set(p, (keysOf.get(p) ?? new Set()).add(t.key))
  const players = new Set(members)
  const evs = new Set<string>()
  for (const e of events) {
    if (e.deleted) continue
    if (!(e.playerIds ?? []).some((p) => members.has(p))) continue
    const own = !!self && e.createdBy === self
    const ids = [...new Set(e.playerIds ?? [])].filter((p) => notMine(e.addedBy, p) && (!own || members.has(p)))
    const n = new Map<string, number>()
    for (const p of ids) for (const k of keysOf.get(p) ?? []) n.set(k, (n.get(k) ?? 0) + 1)
    const max = Math.max(0, ...n.values())
    if (![...keys].some((k) => n.get(k) === max)) continue
    evs.add(e.id)
    // Seuls les matchs ouvrent l'adversaire (choix « ses joueurs N1 seuls ») ; tout autre type, ou aucun : rien de plus.
    if (e.type === 'match') for (const p of ids) players.add(p)
  }
  return { players, members, events: evs, groups: new Set(mine.map((t) => t.id)) }
}

/**
 * Joueurs de ses équipes présents sur l'appareil d'un compte limité (pour « Ton accès : N1 · 20 joueurs ») : membres des
 * groupes reçus dont la clé est celle d'une de ses équipes. L'appareil ne sait pas qui a créé les groupes (administrateurs) :
 * seuls les joueurs reçus comptent, et le serveur ne lui envoie que ceux de ses équipes.
 */
export function teamMembersOnDevice(teams: readonly string[], groups: readonly TeamGroupRow[], known: ReadonlySet<string>): number {
  const keys = new Set(teams.map(teamKey))
  const ids = new Set<string>()
  for (const g of groups)
    if (!g.deleted && g.archived !== true && g.private !== true && g.team !== true && !g.poleUnitId && !g.selection && keys.has(teamKey(g.name)))
      for (const id of g.playerIds ?? []) if (known.has(id)) ids.add(id)
  return ids.size
}

/**
 * Le serveur sait-il lire les équipes (supabase/089 passé) ? Réponse de l'appel à hb_scope_limite : sans erreur, oui ; fonction
 * inconnue (42883, PGRST202), hors ligne ou autre erreur : non. Tant que ce n'est pas sûr, « Certaines équipes » n'est pas
 * proposé : une affectation avec équipes sur un serveur qui ne les lit pas donnerait toute son unité (tout le club).
 */
export function teamsSupported(error: { code?: string; message?: string } | null | undefined): boolean {
  return !error
}

/** Comptes limités à certaines équipes (au moins une affectation avec équipes) : identifiants. */
export function teamLimitedUsers(assignments: readonly { userId: string; equipes?: unknown; deleted?: boolean }[]): Set<string> {
  return new Set(assignments.filter((a) => !a.deleted && assignmentHasTeams(a)).map((a) => a.userId))
}

/**
 * Phrase avant d'ajouter une affectation SANS équipes à des comptes limités (Réglages → Structure, propositions) : elle leur
 * donne toute l'unité (le club), en plus de leurs équipes. null : aucun compte limité parmi eux.
 */
export function wideningWarning(names: readonly string[], unitName: string): string | null {
  if (!names.length) return null
  const qui = names.length === 1 ? `${names[0]} ne voit que certaines équipes` : `${names.join(', ')} ne voient que certaines équipes`
  return `${qui} : l’affectation à « ${unitName} » ${names.length === 1 ? 'lui' : 'leur'} donne tout ce qu’elle couvre (tout le club), en plus de ${names.length === 1 ? 'ses' : 'leurs'} équipes.`
}

/** Ligne en haut de la liste des joueurs d'un compte limité (écran B) : « Ton accès : N1 · 20 joueurs ». */
export function accessLine(per: Perimeter, members: number): string | null {
  if (!per.limited) return null
  if (!per.teams.length) return 'Ton accès : aucune équipe pour l’instant'
  return `Ton accès : ${per.teams.join(' · ')} · ${members} joueur${members > 1 ? 's' : ''}`
}

/**
 * Ce que voit un membre, sur sa carte (Réglages → Utilisateurs, écran D) : « Tout le club » (ou les unités), « N1 seulement »,
 * « N1 · U18 seulement ». `clubName` : nom affiché pour une affectation à une unité de club (« Tout le club »).
 */
export function accessBadge(assignments: readonly { unitId: string; equipes?: string[] | null; deleted?: boolean }[], opts: {
  admin: boolean
  unitName: (id: string) => string | undefined
  isClub: (id: string) => boolean
}): string | null {
  if (opts.admin) return 'Tout le club'
  const live = assignments.filter((a) => !a.deleted)
  if (!live.length) return null
  const plain = live.filter((a) => !assignmentHasTeams(a))
  const teams = new Map<string, string>()
  for (const a of live.filter(assignmentHasTeams)) for (const t of teamNames(a.equipes)) if (teamKey(t) && !teams.has(teamKey(t)!)) teams.set(teamKey(t)!, t.trim())
  const t = [...teams.values()].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })).join(' · ')
  if (!plain.length) return t ? `${t} seulement` : 'Aucune équipe'
  const units = plain.every((a) => opts.isClub(a.unitId))
    ? 'Tout le club'
    : [...new Set(plain.map((a) => opts.unitName(a.unitId) ?? 'Unité'))].join(' · ')
  return t ? `${units} + ${t}` : units
}

// ---------- Synchronisation : périmètre changé ----------

/** Périmètre tel que le serveur l'applique (hb_my_perimeter). */
export interface ServerScope {
  all: boolean
  depts: string[]
  clubs: string[]
  /** 089, seulement pour un compte avec équipes : clés de ses équipes, compte limité, empreinte de ce qu'il voit. */
  equipes?: string[]
  limite?: boolean
  portee?: string
}

/** Tables filtrées par le périmètre côté serveur (les suivis ne sont lus que par leur auteur : rien ne change pour eux). */
export const SCOPED_TABLES = ['players', 'measurements', 'evaluations', 'seen', 'rewatch', 'videos'] as const
export type ScopedTable = (typeof SCOPED_TABLES)[number]

/** Signature stable d'un périmètre (ordre des listes sans importance). */
export function scopeSignature(s: ServerScope): string {
  const base = { all: !!s.all, depts: [...(s.depts ?? [])].sort(), clubs: [...(s.clubs ?? [])].sort() }
  // Avec des équipes (089) : ses équipes et l'empreinte de ce qu'il voit (un joueur entre dans la N1 : elle change, l'appareil
  // relit). Sans : la signature d'avant, à l'identique (aucun appareil ne relit tout au passage de 089).
  if (!Array.isArray(s.equipes)) return JSON.stringify(base)
  return JSON.stringify({ ...base, equipes: [...s.equipes].sort(), limite: !!s.limite, portee: s.portee ?? '' })
}

/** Signature gardée sur l'appareil : le compte a-t-il des équipes (089) ? Le registre ne cite pas leurs joueurs (pas de canal). */
export function signatureHasTeams(sig: string | null): boolean {
  if (!sig) return false
  try {
    return Array.isArray((JSON.parse(sig) as { equipes?: unknown }).equipes)
  } catch {
    return false
  }
}

/** Vérification complète (« quels joueurs ne vois-je plus ? ») au plus une fois par jour, hors changement de périmètre. */
export const FULL_FORGET_EVERY_MS = 24 * 60 * 60_000

export interface ScopePlan {
  /** Relire depuis le début les tables du périmètre : les lignes devenues visibles ont une ANCIENNE heure serveur. */
  resetCursors: boolean
  /** Retirer de l'appareil les joueurs que le serveur ne montre plus (et ce qui leur est rattaché). */
  forget: boolean
}

/**
 * Que faire après avoir lu le périmètre du serveur ?
 *  - première lecture sur cet appareil (prev absent) : l'appareil peut garder des joueurs reçus avant 046 (tout le monde
 *    voyait tout) → on oublie ce qui n'est plus visible ; rien à relire (on avait déjà tout) ;
 *    SAUF appareil neuf (freshDevice : premier chargement, tout vient d'être reçu avec ce périmètre) : rien à oublier, et
 *    la liste des joueurs visibles n'est pas relue (à l'essai de charge du 29/10 : ~2 200 s de base sur le palier de 5 000,
 *    pour retrouver exactement les joueurs qu'on venait de recevoir) ; la vérification du jour part de là ;
 *  - périmètre changé : on relit tout (les nouveaux joueurs visibles ne sont pas « récents » pour le serveur) et on oublie
 *    ce qui n'est plus visible ;
 *  - inchangé : seulement la vérification du jour (un joueur qui a muté hors du périmètre : le serveur ne prévient pas) ;
 *  - « tout » : rien à oublier.
 */
export function planScopeChange(prev: string | null, next: ServerScope, lastFullForget: number, now: number, freshDevice = false): ScopePlan {
  const sig = scopeSignature(next)
  const changed = prev !== null && prev !== sig
  if (next.all) return { resetCursors: changed, forget: false }
  if (prev === null) return { resetCursors: false, forget: !freshDevice }
  if (changed) return { resetCursors: true, forget: true }
  return { resetCursors: false, forget: now - lastFullForget >= FULL_FORGET_EVERY_MS }
}

/** Ligne rattachée à un joueur, telle que gardée sur l'appareil. */
export interface ChildRow {
  id: string
  playerId?: string
  targetKind?: string
  targetId?: string
  createdBy?: string
}

/** Joueur visé par une ligne rattachée (vidéo : seulement si elle vise un joueur). */
export const childPlayer = (table: Exclude<ScopedTable, 'players'>, r: ChildRow) =>
  table === 'videos' ? (r.targetKind === 'player' ? r.targetId : undefined) : r.playerId

/**
 * Lignes rattachées à oublier, une fois les joueurs invisibles retirés : celles dont le joueur n'est plus sur l'appareil,
 * sauf les siennes (le serveur les lui montre toujours) et celles qui attendent d'être envoyées.
 */
export function orphanIds(
  table: Exclude<ScopedTable, 'players'>,
  rows: readonly ChildRow[],
  players: ReadonlySet<string>,
  pending: ReadonlySet<string>,
  userId: string | null,
  /** Événements sur l'appareil : une vidéo d'un événement qui n'y est plus (plus visible) est oubliée aussi. */
  events?: ReadonlySet<string>,
): string[] {
  return rows
    .filter((r) => {
      if (pending.has(r.id) || (userId && r.createdBy === userId)) return false
      if (table === 'videos' && r.targetKind === 'event') return !!events && !!r.targetId && !events.has(r.targetId)
      const pid = childPlayer(table, r)
      return !!pid && !players.has(pid)
    })
    .map((r) => r.id)
}

/** Joueurs d'une liste (événement, groupe) absents de l'appareil : hors du périmètre (le nom n'est pas connu). */
export const hiddenCount = (ids: readonly string[], known: ReadonlySet<string>) => ids.filter((id) => !known.has(id)).length
