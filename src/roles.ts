import { useEffect, useState } from 'react'
import { supabase } from './sync'
import { sportProfile } from './sportConfig'
import { GROUP_VIS } from './staffLabels'
import { clearSpy, spyTarget } from './spy'
import { applyAccountAffichage, forgetAccountAffichage } from './affichage'
import { applyAccountPreferences, forgetAccountPreferences } from './preferences'

/*
 * Rôles du staff. Les droits sont vérifiés par le serveur (supabase/002_roles.sql) ;
 * ici on ne fait qu'adapter l'interface. Le rôle est gardé sur l'appareil pour
 * fonctionner hors ligne.
 */

// La valeur technique « preparateur » est conservée côté serveur ; seul le libellé affiché change.
// « joueur » (supabase/051_espace_joueur.sql) : le compte d'un jeune, qui ne voit que sa page (/moi) ; aucun droit du staff.
export type Role = 'admin' | 'preparateur' | 'observateur' | 'joueur'

/** Compte joueur (espace joueur) : pas un membre du staff. */
export const isPlayerRole = (r: Role | string | null | undefined) => r === 'joueur'

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrateur',
  preparateur: 'Encadrant',
  observateur: 'Observateur',
  // Sans le sexe, pas d'accord possible ici ; la page du jeune, elle, s'accorde (src/pages/Me.tsx).
  joueur: 'Joueur',
}

export const ROLE_HELP: Record<Role, string> = {
  admin: 'Tout, y compris les critères, la suppression de joueurs et les rôles.',
  preparateur: 'Fiches joueurs, tests physiques, événements (création et listes de joueurs), ses propres avis ; valide les avis spontanés et fiches proposées de son secteur.',
  observateur: 'Consulte les joueurs de son périmètre et donne ses propres avis ; propose des fiches joueur. Ses avis spontanés et ses fiches sont soumis à validation.',
  // Mot du sport de l'installation (« journal du hand », « journal du volley ») : lu à l'affichage.
  get joueur() {
    return `Un jeune (ou sa famille) : voit sa propre fiche seulement, y écrit « Ma lettre », ses repères, « Mon parcours » et son journal du ${sportProfile().word} (privé). Rien d’autre : ni avis, ni mesures, ni autres joueurs. Relié à sa fiche par un code donné depuis la fiche (ou compte créé depuis la fiche, déjà relié).`
  },
}

const ROLE_KEY = 'nextar.role'
const UID_KEY = 'nextar.uid'
const DEPTS_KEY = 'nextar.departments'
const PLAYER_KEY = 'nextar.playerId'

const read = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const write = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
  } catch {
    /* stockage indisponible */
  }
}

// Sans serveur (mode local), l'unique utilisateur a tous les droits.
let role: Role = supabase ? ((read(ROLE_KEY) as Role | null) ?? 'observateur') : 'admin'
let userId: string | null = read(UID_KEY)
/**
 * Départements de mon secteur (supabase/010_secteurs.sql) ; vide = tous. Sert aux VALIDATIONS (avis spontanés, fiches
 * proposées : can.reviewDept, comme hb_can_review côté serveur) et aux filtres par défaut (fil d'actualité, département
 * d'une fiche proposée). Ce que le compte VOIT, lui, est son périmètre (supabase/046, src/perimeter.ts) : le serveur
 * n'envoie que les joueurs du périmètre ; ce secteur ne fait que trier parmi eux.
 */
let departments: string[] = (() => {
  try {
    return JSON.parse(read(DEPTS_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
})()
/** Compte joueur : sa fiche reliée (hb_profiles.player_id) ; null = pas de fiche (écran « Entre ton code »). */
let playerId: string | null = read(PLAYER_KEY)
const listeners = new Set<() => void>()

function set(r: Role, uid: string | null, depts: string[] = [], pid: string | null = null) {
  role = r
  userId = uid
  departments = depts
  playerId = pid
  write(ROLE_KEY, r)
  write(UID_KEY, uid)
  write(DEPTS_KEY, JSON.stringify(depts))
  write(PLAYER_KEY, pid)
  listeners.forEach((l) => l())
}

/** Fiche reliée au compte joueur connecté (null sinon). */
export const myPlayerId = () => playerId

/*
 * Identité effective : la mienne, ou celle du membre simulé par « Voir comme… » (outil administrateur, spy.ts).
 * Les droits (can.*), « mes avis », mon secteur et les groupes visibles suivent l'identité effective ;
 * le compte réellement connecté (synchronisation, présence) ne change pas.
 */
const effUid = () => spyTarget()?.uid ?? userId
const effDepts = () => spyTarget()?.departments ?? departments
const effRole = (): Role => spyTarget()?.role ?? role

export const currentUserId = () => effUid()
export const myDepartments = () => effDepts()
/** Rôle réel du compte connecté (même pendant « Voir comme… ») : outils administrateur, sortie de la simulation. */
export const realRole = () => role
/** Compte réellement connecté (même pendant « Voir comme… ») : données personnelles (questions enregistrées). */
export const realUserId = () => userId

/** Recharge le rôle depuis le serveur (si connecté et en ligne). */
export async function refreshRole() {
  if (!supabase) return
  const { data: s } = await supabase.auth.getSession()
  const uid = s.session?.user.id ?? null
  if (!uid) return
  if (uid !== userId) set('observateur', uid) // autre compte : on repart du rôle minimal
  // player_id : colonne de 051 ; affichage (pictogrammes et « Sous le nom » des listes, src/affichage.ts) : colonne de 063.
  // preferences (thème, style, filtre Garçons / Filles, src/preferences.ts) : colonne de 075.
  // Avant ces scripts, la requête échoue (colonne inconnue) : on relit sans la colonne en cause.
  let cols = ['role', 'departments', 'player_id', 'affichage', 'preferences']
  let row: Record<string, unknown> | null = null
  let lu = false
  for (;;) {
    const { data, error } = await supabase.from('hb_profiles').select(cols.join(', ')).eq('user_id', uid).maybeSingle()
    const missing = error ? cols.find((c) => c !== 'role' && c !== 'departments' && error.message.includes(c)) : undefined
    if (missing) {
      cols = cols.filter((c) => c !== missing)
      continue
    }
    row = error ? null : (data as Record<string, unknown> | null)
    lu = !error
    break
  }
  // Compte sans rôle (supabase/029 : aucun accès tant qu'un administrateur n'en donne pas un), lu sur le serveur : AuthGate
  // le dit au lieu d'ouvrir une appli vide. Hors ligne ou erreur de lecture : on ne conclut rien.
  noRole = lu && !row?.role
  if (!row?.role) return
  set(row.role as Role, uid, (row.departments as string[] | null) ?? [], (row.player_id as string | null | undefined) ?? null)
  applyAccountAffichage(uid, row.affichage, cols.includes('affichage'))
  applyAccountPreferences(uid, row.preferences, cols.includes('preferences'))
}

/** Le serveur a répondu que ce compte n'a aucun rôle (compte Nextar créé, pas encore d'accès donné par un club). */
let noRole = false
export const hasNoRole = () => noRole

export function clearRole() {
  noRole = false
  clearSpy()
  forgetAccountAffichage()
  forgetAccountPreferences()
  set('observateur', null)
}

export function useRole(): Role {
  const [, force] = useState(0)
  useEffect(() => {
    const l = () => force((n) => n + 1)
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])
  return effRole()
}

/** Visibilité d'un groupe : « Moi seul », « Mon staff » (team : créateur et participants) ou « Tout le staff ». */
export type GroupVisibility = 'private' | 'team' | 'staff'
export const groupVisibility = (g: { private?: boolean; team?: boolean }): GroupVisibility => (g.private ? 'private' : g.team ? 'team' : 'staff')
/** Mention après le nom d'un groupe dans les menus déroulants (qui n'affichent que du texte) : « (privé) », « (mon staff) ». */
export const groupTag = (g: { private?: boolean; team?: boolean }) => GROUP_VIS.tag[groupVisibility(g)]

// ---------- Staffs (supabase/034_equipes_encadrants.sql) ----------

/**
 * Membres des staffs présents sur l'appareil (ceux que je vois : les miens et ceux dont je fais partie), tenus à
 * jour par teams.ts. Un staff supprimé ou absent (dont je ne fais pas partie) est ignoré, comme sur le serveur.
 */
let teamMembers = new Map<string, string[]>()
let teamSig = ''

/** Met à jour les staffs connus ; prévient les écrans (comme un changement de rôle) seulement s'ils ont changé. */
export function setTeamCache(teams: { id: string; members?: string[]; deleted?: boolean }[]) {
  const alive = teams.filter((t) => !t.deleted)
  const sig = alive
    .map((t) => `${t.id}:${[...(t.members ?? [])].sort().join(',')}`)
    .sort()
    .join('|')
  if (sig === teamSig) return
  teamSig = sig
  teamMembers = new Map(alive.map((t) => [t.id, t.members ?? []]))
  listeners.forEach((l) => l())
}

/** Membres d'un staff visible et non supprimé (undefined sinon). */
export const teamMembersOf = (id: string) => teamMembers.get(id)

type WithParticipants = { editors?: string[]; teams?: string[] }

/** Participants effectifs d'un groupe ou d'un événement : choisis un par un, et membres actuels des staffs choisis. */
export function participants(x: WithParticipants): string[] {
  const all = new Set(x.editors ?? [])
  for (const t of x.teams ?? []) for (const u of teamMembers.get(t) ?? []) all.add(u)
  return [...all]
}

/** Ce compte est-il participant (directement ou par un staff dont il est membre) ? (supabase/034 : hb_participant_of) */
export const isParticipant = (x: WithParticipants, uid = effUid()) =>
  !!uid && (!!x.editors?.includes(uid) || !!x.teams?.some((t) => teamMembers.get(t)?.includes(uid)))

/** Ce que chaque rôle peut faire (miroir des règles du serveur). Exporté sous `can`, avec le garde du compte joueur. */
const rules = {
  editPlayers: (r: Role) => r !== 'observateur',
  /**
   * Modifier cette fiche : l'encadrant toutes, l'observateur la fiche qu'il a proposée, tant qu'elle n'est pas traitée
   * (le serveur exige createdBy = son compte : une fiche venue du serveur sans auteur ne lui est pas ouverte ;
   * seule sa propre proposition pas encore envoyée, sans signature du serveur, l'est).
   */
  editPlayer: (r: Role, p: { review?: string; createdBy?: string; createdAtServer?: string }) =>
    r !== 'observateur' || (p.review === 'pending' && (p.createdBy ? p.createdBy === effUid() : !p.createdAtServer)),
  deletePlayers: (r: Role) => r === 'admin',
  editMeasurements: (r: Role) => r !== 'observateur',
  manageEvents: (r: Role) => r !== 'observateur',
  /** Modifier / supprimer un événement : l'admin tous, l'encadrant les siens (ou ceux sans créateur connu, antérieurs au journal). */
  editEvent: (r: Role, ev: { createdBy?: string }) => r === 'admin' || (r === 'preparateur' && (!ev.createdBy || ev.createdBy === effUid())),
  /** Créer des groupes : tout le monde (l'observateur seulement des groupes privés). */
  manageGroups: (_r: Role) => true,
  /** Groupes « Tout le staff » ou « Mon staff » (et profils recherchés partagés) : pas l'observateur. */
  publicGroups: (r: Role) => r !== 'observateur',
  /**
   * Voir un groupe : le sien, ou un groupe du staff, ou un groupe « Mon staff » (team) dont on est participant,
   * directement ou par un staff (supabase/017_groupes_prives.sql, 031_groupes_equipe.sql, 034).
   * Sert aussi aux profils recherchés (sans « team »).
   */
  seeGroup: (g: { createdBy?: string; private?: boolean; team?: boolean; editors?: string[]; teams?: string[] }) =>
    !g.createdBy || g.createdBy === effUid() || (!g.private && (!g.team || isParticipant(g))),
  /** Modifier / supprimer un groupe : privé ou « Mon staff », son créateur seul ; du staff, l'admin tous et l'encadrant les siens. */
  editGroup: (r: Role, g: { createdBy?: string; private?: boolean; team?: boolean }) =>
    g.private || g.team ? !g.createdBy || g.createdBy === effUid() : r === 'admin' || (r === 'preparateur' && (!g.createdBy || g.createdBy === effUid())),
  /** Participant d'un groupe du staff ou « Mon staff » (supabase/023, 031, 034) : encadrant désigné par le créateur, ou membre d'un staff choisi. */
  contributeGroup: (r: Role, g: { private?: boolean; editors?: string[]; teams?: string[] }) => r === 'preparateur' && !g.private && isParticipant(g),
  /** Retirer ce joueur du groupe : créateur ou admin (tous), participant (seulement ceux qu'il a ajoutés). */
  removeFromGroup: (r: Role, g: { private?: boolean; editors?: string[]; teams?: string[]; createdBy?: string; addedBy?: Record<string, string> }, playerId: string) =>
    can.editGroup(r, g) || (can.contributeGroup(r, g) && (g.addedBy?.[playerId] ?? g.createdBy) === effUid()),
  /** Participant d'un événement (supabase/024_participants_evenements.sql) : co-organisateur pour la liste et les avis hors liste. */
  contributeEvent: (r: Role, ev: { editors?: string[]; teams?: string[] }) => r === 'preparateur' && isParticipant(ev),
  /** Retirer ce joueur de la liste : organisateur ou admin (tous), participant (seulement ceux qu'il a ajoutés). */
  removeFromEvent: (r: Role, ev: { editors?: string[]; teams?: string[]; createdBy?: string; addedBy?: Record<string, string> }, playerId: string) =>
    can.editEvent(r, ev) || (can.contributeEvent(r, ev) && (ev.addedBy?.[playerId] ?? ev.createdBy) === effUid()),
  /** Valider ou mettre hors cadre les avis spontanés des observateurs (les siens sont validés d'office). */
  review: (r: Role) => r !== 'observateur',
  /**
   * Valider ce qui concerne un joueur de ce département : l'admin partout ; l'encadrant dans son secteur,
   * ou partout s'il n'a pas de département attribué. Joueur sans département : admin ou encadrant sans secteur.
   */
  reviewDept: (r: Role, dept?: string) =>
    r === 'admin' || (r === 'preparateur' && (effDepts().length === 0 || (!!dept && effDepts().includes(dept)))),
  /**
   * Décider d'un avis en attente : l'encadrant du secteur du joueur, ou, pour un avis hors liste sur un
   * événement, aussi l'organisateur de l'événement (supabase/021_avis_hors_liste.sql).
   */
  reviewAvis: (r: Role, dept: string | undefined, ev?: { createdBy?: string; editors?: string[]; teams?: string[] }) =>
    can.reviewDept(r, dept) || (!!ev && r === 'preparateur' && (!ev.createdBy || ev.createdBy === effUid() || isParticipant(ev))),
  /** Créer un staff (supabase/034) : encadrants et administrateurs. */
  manageTeams: (r: Role) => r !== 'observateur',
  /** Modifier / supprimer un staff : son créateur seul (sans créateur connu : créé sur cet appareil, pas encore envoyé). */
  editTeam: (t: { createdBy?: string }) => !t.createdBy || t.createdBy === effUid(),
  /** Modifier un lien vidéo (supabase/036_videos.sql) : son auteur seul (sans auteur connu : ajouté ici, pas encore envoyé). */
  editVideo: (v: { createdBy?: string; createdAtServer?: string }) => (v.createdBy ? v.createdBy === effUid() : !v.createdAtServer),
  /** Supprimer un lien vidéo : son auteur, l'admin, l'encadrant (lien sur un joueur : dans son secteur ; sur un événement : tous). */
  deleteVideo: (r: Role, v: { createdBy?: string; createdAtServer?: string; targetKind: string }, dept?: string) =>
    can.editVideo(v) || r === 'admin' || (r === 'preparateur' && (v.targetKind === 'event' || can.reviewDept(r, dept))),
  /**
   * Caler la feuille de match d'un événement sur sa vidéo : « C'est ici » (depuis l'événement ou la fiche d'un joueur),
   * « Annuler », retirer un repère, repères de période (coup d'envoi…), décalages. POINT UNIQUE de décision : tous les écrans
   * de calage passent par ici. Chaque calage recale aussi les moments de tous les joueurs du match.
   * Pour l'instant : administrateurs seulement. Plus tard (compte joueur) : ouvrir au joueur lui-même pour ses propres
   * actions, d'après ctx.playerId (fiche dont on regarde les moments) — et autoriser l'écriture côté serveur en même temps.
   */
  calibrateMatch: (r: Role, _ctx?: { eventId?: string; playerId?: string }) => r === 'admin',
  editCriteria: (r: Role) => r === 'admin',
  /**
   * Structure et sport (supabase/044_structure.sql : postes, niveaux, unités, affectations) : administrateurs ; les autres
   * comptes lisent. Les affectations décident du périmètre (joueurs reçus, supabase/046) ; le secteur de validation reste
   * myDepartments() (profil).
   */
  editStructure: (r: Role) => r === 'admin',
  /**
   * Pôle Espoirs (src/poleSeason.ts) : créer le groupe Pôle d'une unité, lancer le changement de saison, retirer un
   * joueur du groupe Pôle, modifier le bloc « Pôle Espoirs » d'une fiche. POINT UNIQUE de décision : l'administrateur de
   * l'appli, ou un « dirigeant du pôle » (`leader` : affecté à l'unité Pôle avec le rôle encadrant ou administrateur,
   * isPoleLeader). Les autres comptes, Ligue comprise, lisent seulement.
   */
  editPoles: (r: Role, leader: boolean) => r === 'admin' || leader,
  manageRoles: (r: Role) => r === 'admin',
  loadDemo: (r: Role) => r === 'admin',
  /**
   * Bilan de détection (/bilan : joueurs vus par génération et par club, qui reste à voir, rapport chiffré) : POINT UNIQUE
   * de décision pour la page, sa tuile d'accueil et ses liens. Tous les rôles : chacun ne voit que son périmètre (unités où il
   * est affecté et en dessous : Fédération → tout, Ligue → ses départements et clubs, Comité → ses clubs ; src/perimeter.ts,
   * supabase/046_perimetre.sql) ; ce qui est hors périmètre est grisé.
   */
  viewCoverage: (_r: Role) => true,
  /**
   * Onglets « Licenciés », « Mesurés par le staff » et « Profils repérés » du bilan de détection (ancienne vue nationale,
   * /national y mène) : administrateurs.
   */
  nationalView: (r: Role) => r === 'admin',
  /** Sauvegarde complète de la base (JSON) : administrateurs seulement. */
  exportAll: (r: Role) => r === 'admin',
  /** Copie de toutes les données d'un joueur (demande d'accès RGPD d'une famille) : admin et encadrants. */
  exportPlayer: (r: Role) => r !== 'observateur',
  /**
   * Dictée vocale des commentaires (bouton micro, src/components/MicButton.tsx) : POINT UNIQUE de décision côté interface.
   * Le bouton s'affiche en plus seulement si l'appareil sait enregistrer et si la fonction « transcrire » répond que
   * l'accès est ouvert (src/dictation/transcribe.ts). Pendant l'essai (offre gratuite Mistral) : administrateurs seulement.
   * Pour élargir plus tard : changer ce test ET le contrôle « pas_admin » de supabase/functions/transcrire/index.ts.
   */
  dictate: (r: Role) => r === 'admin',
}

/**
 * Droits effectifs : ceux des règles ci-dessus, sauf pour un compte joueur (espace joueur, supabase/051) qui n'a AUCUN droit du
 * staff, quelle que soit la règle (les règles testent « pas observateur », « créateur »… : un joueur y passerait). Un seul
 * garde ici, sur l'identité effective, plutôt qu'un test dans chaque règle.
 */
type Rules = typeof rules
export const can: Rules = Object.fromEntries(
  Object.entries(rules).map(([k, f]) => [k, (...a: unknown[]) => !isPlayerRole(effRole()) && (f as (...a: unknown[]) => boolean)(...a)]),
) as Rules
