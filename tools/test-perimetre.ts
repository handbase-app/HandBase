// Test du périmètre d'un compte (src/perimeter.ts, même règle que supabase/046_perimetre.sql) : département et club d'un
// joueur (outre-mer compris), périmètre d'un compte (ligue, comité, club, fédération, administrateur, sans affectation,
// sous-unités, boucle dans l'arbre, unités et affectations supprimées), texte affiché, lieu d'ouverture du bilan ; plan de la
// synchronisation quand le périmètre change (curseurs à effacer, lignes à oublier). Données fictives seulement.
//
//   npx jiti tools/test-perimetre.ts
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  clubDepartment,
  deptInPerimeter,
  FULL_FORGET_EVERY_MS,
  hasPerimeter,
  hiddenCount,
  inPerimeter,
  isFederationLevel,
  orphanIds,
  perimeterDepts,
  perimeterOf,
  perimeterPlace,
  perimeterText,
  planScopeChange,
  playerClub,
  playerDepartment,
  SCOPED_TABLES,
  scopeSignature,
  signatureHasTeams,
  teamAccess,
  teamKey,
  teamLabel,
  teamOptions,
  accessBadge,
  accessLine,
  teamMembersOnDevice,
  teamsSupported,
  teamLimitedUsers,
  wideningWarning,
  assignmentHasTeams,
  isTeamGroup,
  type TeamEventRow,
  type TeamGroupRow,
} from '../src/perimeter'
import type { AssignmentRow, LevelRow, UnitRow } from '../src/structureTree'

let n = 0
const t = (name: string, f: () => void) => {
  f()
  n++
  console.log(`ok ${n} - ${name}`)
}

// ---------- Département et club d'un joueur ----------

t('département : n° de club, sinon licence, sinon département saisi', () => {
  assert.equal(playerDepartment({ clubCode: '6383015' }), '83')
  assert.equal(playerDepartment({ license: '6313005123456' }), '13')
  assert.equal(playerDepartment({ clubCode: '6383015', license: '6313005123456' }), '83')
  assert.equal(playerDepartment({ department: ' 2A ' }), '2A')
  assert.equal(playerDepartment({}), undefined)
  assert.equal(playerDepartment({ clubCode: 'ABC', department: '06' }), '06')
})
t('département : ligues ultramarines 64 à 70 → territoire', () => {
  const om: Record<string, string> = { '64': '971', '65': '973', '66': '972', '67': '988', '69': '974', '70': '976' }
  for (const [ligue, dept] of Object.entries(om)) assert.equal(playerDepartment({ clubCode: `${ligue}01001` }), dept)
  assert.equal(clubDepartment('6401001'), '971')
  assert.equal(clubDepartment('club sans numéro'), undefined)
})
t('club : n° saisi, sinon 7 premiers chiffres de la licence', () => {
  assert.equal(playerClub({ clubCode: ' 6383015 ' }), '6383015')
  assert.equal(playerClub({ license: '6383015123456' }), '6383015')
  assert.equal(playerClub({ license: '123' }), undefined)
  assert.equal(playerClub({}), undefined)
})
t('même règle que le serveur : 045 (outre-mer) et 046 (club) écrits comme ici', () => {
  const sql045 = readFileSync(new URL('../supabase/045_departement_outre_mer.sql', import.meta.url), 'utf8')
  for (const pair of ["'64' then '971'", "'65' then '973'", "'66' then '972'", "'67' then '988'", "'69' then '974'", "'70' then '976'"]) assert.ok(sql045.includes(pair), pair)
  const sql046 = readFileSync(new URL('../supabase/046_perimetre.sql', import.meta.url), 'utf8')
  assert.ok(sql046.includes("left(p ->> 'license', 7)"))
  assert.ok(sql046.includes("'niveau-federation'"))
  // Les règles de lecture comparent des colonnes (pas de sous-requête par ligne) et évaluent le périmètre une fois.
  assert.ok(sql046.includes('scope_dept = any ((select public.hb_scope_depts())::text[])'))
})

// ---------- Arbre fictif ----------

const levels: LevelRow[] = [
  { id: 'niveau-federation', name: 'Fédération', order: 1 },
  { id: 'niveau-ligue', name: 'Ligue', order: 2 },
  { id: 'niveau-comite', name: 'Comité', order: 3 },
  { id: 'niveau-pole', name: 'Pôle', order: 4 },
  { id: 'niveau-club', name: 'Club', order: 5 },
  { id: 'lv-fede-bis', name: 'FÉDÉRATION (tête)', order: 0 },
]
const units: UnitRow[] = [
  { id: 'fed', levelId: 'niveau-federation', name: 'Fédération fictive' },
  { id: 'sud', levelId: 'niveau-ligue', name: 'Ligue Sud fictive', parentId: 'fed' },
  { id: 'c83', levelId: 'niveau-comite', name: 'Comité du Var', parentId: 'sud', departments: ['83'] },
  { id: 'c13', levelId: 'niveau-comite', name: 'Comité 13 fictif', parentId: 'sud', departments: ['13'] },
  { id: 'clA', levelId: 'niveau-club', name: 'Club A', parentId: 'c83', clubNumber: '6383001' },
  { id: 'clB', levelId: 'niveau-club', name: 'Club B', parentId: 'sud', clubNumber: '6306002' }, // rangé sous la ligue : le 06 vient de son n°
  { id: 'pole', levelId: 'niveau-pole', name: 'Pôle fictif', parentId: 'sud' },
  { id: 'gp', levelId: 'niveau-ligue', name: 'Ligue GP fictive', parentId: 'fed' },
  { id: 'clGP', levelId: 'niveau-club', name: 'Club GP', parentId: 'gp', clubNumber: '6475001' },
  { id: 'old', levelId: 'niveau-comite', name: 'Comité supprimé', parentId: 'sud', departments: ['84'], deleted: true },
  // Boucle (impossible en principe, refusée par le serveur et l'appli) : le calcul doit s'arrêter.
  { id: 'loopA', levelId: 'niveau-comite', name: 'Boucle A', parentId: 'loopB', departments: ['99'] },
  { id: 'loopB', levelId: 'niveau-comite', name: 'Boucle B', parentId: 'loopA' },
  { id: 'tete', levelId: 'lv-fede-bis', name: 'Tête renommée' },
]
const as = (userId: string, ...unitIds: string[]): AssignmentRow[] => unitIds.map((unitId, i) => ({ id: `${userId}-${i}`, userId, unitId, role: 'observateur' }))
const per = (userId: string, assignments: AssignmentRow[], admin = false) => perimeterOf({ userId, admin, units, levels, assignments })

// ---------- Périmètre d'un compte ----------

t('ligue : départements des comités + départements tirés des n° de clubs en dessous', () => {
  const p = per('u1', as('u1', 'sud'))
  assert.equal(p.all, false)
  assert.deepEqual(p.depts, ['06', '13', '83'])
  assert.deepEqual(p.clubs, [])
  assert.equal(hasPerimeter(p), true)
})
t('comité : son département seulement', () => {
  const p = per('u2', as('u2', 'c83'))
  assert.deepEqual(p.depts, ['83'])
  assert.equal(perimeterText(p), 'Comité du Var (83)')
})
t('club : seulement ce club (n° de club, ou licence du club si pas de n°)', () => {
  const p = per('u3', as('u3', 'clA'))
  assert.deepEqual(p.depts, [])
  assert.deepEqual(p.clubs, ['6383001'])
  assert.equal(inPerimeter(p, { clubCode: '6383001' }), true)
  assert.equal(inPerimeter(p, { license: '6383001999999' }), true)
  assert.equal(inPerimeter(p, { clubCode: '6383009' }), false) // même département, autre club
  assert.equal(perimeterText(p), 'Club A (n° 6383001)')
  assert.deepEqual(perimeterDepts(p), ['83'])
})
t('fédération (par son identifiant ou par le nom de son niveau) et administrateur : tout', () => {
  assert.equal(per('u4', as('u4', 'fed')).all, true)
  assert.equal(per('u5', as('u5', 'tete')).all, true)
  assert.equal(isFederationLevel('lv-fede-bis', levels), true)
  assert.equal(isFederationLevel('niveau-ligue', levels), false)
  const admin = per('u6', [], true)
  assert.equal(admin.all, true)
  assert.equal(perimeterText(admin), 'Toute la base (administrateur)')
  assert.equal(inPerimeter(admin, { clubCode: '6969001' }), true)
})
t('sans affectation : rien (texte absent, aucun joueur)', () => {
  const p = per('u7', as('autre', 'sud'))
  assert.equal(p.all, false)
  assert.equal(hasPerimeter(p), false)
  assert.equal(perimeterText(p), null)
  assert.equal(inPerimeter(p, { clubCode: '6383001' }), false)
  assert.equal(per(null as unknown as string, as('u7', 'sud')).depts.length, 0)
})
t('ses propres fiches restent visibles', () => {
  const p = per('u7', [])
  assert.equal(inPerimeter(p, { clubCode: '6313005', createdBy: 'u7' }, 'u7'), true)
  assert.equal(inPerimeter(p, { clubCode: '6313005', createdBy: 'u8' }, 'u7'), false)
})
t('outre-mer : club guadeloupéen sous une ligue → 971', () => {
  assert.deepEqual(per('u8', as('u8', 'gp')).depts, ['971'])
})
t('plusieurs affectations : union ; unités et affectations supprimées ignorées', () => {
  const p = per('u9', [...as('u9', 'c83', 'c13', 'old'), { id: 'x', userId: 'u9', unitId: 'gp', role: 'observateur', deleted: true }])
  assert.deepEqual(p.depts, ['13', '83'])
  assert.equal(p.units.length, 2)
  assert.equal(perimeterText(p), 'Comité 13 fictif (13) ; Comité du Var (83)')
})
t('boucle dans l’arbre : le calcul s’arrête', () => {
  assert.deepEqual(per('u10', as('u10', 'loopA')).depts, ['99'])
  assert.deepEqual(per('u10', as('u10', 'loopB')).depts, ['99'])
})
t('unité sans territoire (pôle sans département) : celui de sa ligue', () => {
  const p = per('u11', as('u11', 'pole'))
  assert.deepEqual(p.depts, ['06', '13', '83'])
  assert.equal(p.units[0].name, 'Pôle fictif')
})
t('unité sans territoire tout en haut : rien (pas de parent)', () => {
  const seul: UnitRow[] = [{ id: 'P', levelId: 'niveau-pole', name: 'Pôle seul' }]
  assert.deepEqual(perimeterOf({ userId: 'a', admin: false, units: seul, levels, assignments: as('a', 'P') }).depts, [])
})
t('ligue à beaucoup de départements : le nombre plutôt que la liste', () => {
  const many: UnitRow[] = [{ id: 'L', levelId: 'niveau-ligue', name: 'Grande ligue', departments: ['01', '02', '03', '04', '05', '06', '07', '08', '09'] }]
  assert.equal(perimeterText(perimeterOf({ userId: 'a', admin: false, units: many, levels, assignments: as('a', 'L') })), 'Grande ligue (9 départements)')
})
t('département dans le périmètre (carte du bilan)', () => {
  const ligue = per('u1', as('u1', 'sud'))
  assert.equal(deptInPerimeter(ligue, '06'), true)
  assert.equal(deptInPerimeter(ligue, '75'), false)
  assert.equal(deptInPerimeter(per('x', [], true), '75'), true)
})
t('bilan ouvert sur le périmètre : un département, une région, sinon la France', () => {
  const region = (d: string) => ({ '83': 'R-SUD', '13': 'R-SUD', '06': 'R-SUD', '971': 'R-GP', '99': undefined })[d]
  assert.deepEqual(perimeterPlace(per('u2', as('u2', 'c83')), region), { region: 'R-SUD', dept: '83' })
  assert.deepEqual(perimeterPlace(per('u3', as('u3', 'clA')), region), { region: 'R-SUD', dept: '83' })
  assert.deepEqual(perimeterPlace(per('u1', as('u1', 'sud')), region), { region: 'R-SUD', dept: '' })
  assert.equal(perimeterPlace(per('u9', as('u9', 'c83', 'gp')), region), null)
  assert.equal(perimeterPlace(per('x', [], true), region), null)
  assert.equal(perimeterPlace(per('u7', []), region), null)
})

// ---------- Synchronisation : périmètre changé ----------

const comite = { all: false, depts: ['83'], clubs: [] }
const ligue = { all: false, depts: ['13', '06', '83'], clubs: [] }
const tout = { all: true, depts: [], clubs: [] }
const now = 1_000_000_000_000

t('signature : ordre des listes sans importance', () => {
  assert.equal(scopeSignature({ all: false, depts: ['83', '13'], clubs: ['b', 'a'] }), scopeSignature({ all: false, depts: ['13', '83'], clubs: ['a', 'b'] }))
  assert.notEqual(scopeSignature(comite), scopeSignature(ligue))
})
t('première lecture (appareil d’avant 046) : oublier, sans tout relire', () => {
  assert.deepEqual(planScopeChange(null, comite, 0, now), { resetCursors: false, forget: true })
  assert.deepEqual(planScopeChange(null, comite, 0, now, false), { resetCursors: false, forget: true })
})
t('appareil neuf (premier chargement, base locale vide) : ni relecture ni oubli (tout vient d’être reçu avec ce périmètre)', () => {
  assert.deepEqual(planScopeChange(null, comite, 0, now, true), { resetCursors: false, forget: false })
  assert.deepEqual(planScopeChange(null, tout, 0, now, true), { resetCursors: false, forget: false })
  // Seulement à la première lecture : ensuite, mêmes règles qu'avant (périmètre changé, vérification du jour).
  assert.deepEqual(planScopeChange(scopeSignature(comite), ligue, now, now, true), { resetCursors: true, forget: true })
  assert.deepEqual(planScopeChange(scopeSignature(comite), comite, now - FULL_FORGET_EVERY_MS, now, true), { resetCursors: false, forget: true })
})
t('périmètre élargi (comité → ligue) : relire depuis le début (lignes devenues visibles = anciennes) et oublier', () => {
  assert.deepEqual(planScopeChange(scopeSignature(comite), ligue, now, now), { resetCursors: true, forget: true })
})
t('périmètre réduit (ligue → comité) : oublier, et relire (sans effet sur les lignes identiques)', () => {
  assert.deepEqual(planScopeChange(scopeSignature(ligue), comite, now, now), { resetCursors: true, forget: true })
})
t('inchangé : seulement la vérification du jour', () => {
  assert.deepEqual(planScopeChange(scopeSignature(comite), comite, now - 1000, now), { resetCursors: false, forget: false })
  assert.deepEqual(planScopeChange(scopeSignature(comite), comite, now - FULL_FORGET_EVERY_MS, now), { resetCursors: false, forget: true })
})
t('« tout » : rien à oublier ; y passer : tout relire', () => {
  assert.deepEqual(planScopeChange(null, tout, 0, now), { resetCursors: false, forget: false })
  assert.deepEqual(planScopeChange(scopeSignature(tout), tout, 0, now), { resetCursors: false, forget: false })
  assert.deepEqual(planScopeChange(scopeSignature(comite), tout, now, now), { resetCursors: true, forget: false })
})
t('tables relues : joueurs et lignes rattachées (pas les suivis, lus seulement par leur auteur)', () => {
  assert.deepEqual([...SCOPED_TABLES], ['players', 'measurements', 'evaluations', 'seen', 'rewatch', 'videos'])
})
t('lignes rattachées à oublier : joueur absent, sauf les siennes et celles à envoyer ; vidéos d’événement gardées', () => {
  const players = new Set(['p1'])
  const rows = [
    { id: 'a', playerId: 'p1' },
    { id: 'b', playerId: 'p2' },
    { id: 'c', playerId: 'p2', createdBy: 'me' },
    { id: 'd', playerId: 'p3' },
    { id: 'e' },
  ]
  assert.deepEqual(orphanIds('evaluations', rows, players, new Set(['d']), 'me'), ['b'])
  const videos = [
    { id: 'v1', targetKind: 'event', targetId: 'ev1' },
    { id: 'v2', targetKind: 'player', targetId: 'p2' },
    { id: 'v3', targetKind: 'player', targetId: 'p1' },
  ]
  assert.deepEqual(orphanIds('videos', videos, players, new Set(), null), ['v2'])
})
t('joueurs d’une liste hors périmètre : comptés', () => {
  assert.equal(hiddenCount(['p1', 'p2', 'p3'], new Set(['p2'])), 2)
  assert.equal(hiddenCount([], new Set()), 0)
})

// ---------- Équipes (supabase/089_acces_equipes.sql, maquette 74) ----------

t('clé d’équipe : nom sans saison, minuscules (même règle que hb_equipe_cle)', () => {
  assert.equal(teamKey('N1 Club Fictif 2026-2027'), 'n1 club fictif')
  assert.equal(teamKey('N1  Club Fictif 2027-2028'), 'n1 club fictif')
  assert.equal(teamKey('N1 Club Fictif (saison 2026/27)'), 'n1 club fictif')
  assert.equal(teamKey('N1 Club Fictif (Saison 2026-2027)'), 'n1 club fictif')
  assert.equal(teamKey('U15 Élite Club 2026-2027'), 'u15 élite club')
  assert.equal(teamKey('U15 Élite Club'), 'u15 élite club') // accent décomposé : même clé
  assert.equal(teamKey('Sélection Sud, Tournoi 2026'), 'sélection sud, tournoi 2026')
  assert.equal(teamKey('  2026-2027 '), undefined)
  assert.equal(teamKey(undefined), undefined)
  assert.equal(teamLabel('N1 Club Fictif 2026-2027'), 'N1 Club Fictif')
  assert.equal(teamLabel('U18 secteur 83 Club – 2026-2027'), 'U18 secteur 83 Club')
  // Le serveur (089) et l'appli lisent la même expression de saison.
  const sql = readFileSync(new URL('../supabase/089_acces_equipes.sql', import.meta.url), 'utf8')
  assert.ok(sql.includes(String.raw`'\(?\s*(saison\s*)?(19|20)[0-9]{2}\s*[-/–]\s*((19|20)?[0-9]{2})\s*\)?'`))
  assert.ok(sql.includes(String.raw`'^[\s,;:·–-]+|[\s,;:·–-]+$'`))
})

const ADM = new Set(['adm'])
const G: TeamGroupRow[] = [
  { id: 'g-n1', name: 'N1 Club 2026-2027', playerIds: ['n1', 'n2', 'n3', 'd'], createdBy: 'adm' },
  { id: 'g-u18', name: 'U18 Club 2026-2027', playerIds: ['u1', 'u2', 'u3', 'd'], createdBy: 'adm' },
  { id: 'g-old', name: 'N1 Club 2025-2026', playerIds: ['u3'], createdBy: 'adm', archived: true },
  { id: 'g-faux', name: 'N1 Club (saison 2026-2027)', playerIds: ['u2'], createdBy: 'coach' },
  { id: 'g-prive', name: 'N1 Club', playerIds: ['u1'], createdBy: 'adm', private: true },
  { id: 'g-staff', name: 'N1 Club', playerIds: ['u1'], createdBy: 'adm', team: true },
  { id: 'g-pole', name: 'Pôle', playerIds: [], createdBy: 'adm', poleUnitId: 'p' },
  { id: 'g-sel', name: 'Sélection', playerIds: [], createdBy: 'adm', selection: { level: 'comite' } },
  { id: 'g-supp', name: 'U13 Club 2026-2027', playerIds: ['x'], createdBy: 'adm', deleted: true },
]
const E: TeamEventRow[] = [
  { id: 'e-n1', type: 'match', playerIds: ['n1', 'n2', 'n3', 'd', 'o1', 'o2'] },
  { id: 'e-u18', type: 'match', playerIds: ['u1', 'u2', 'u3', 'd', 'p1'] },
  { id: 'e-entr', type: 'entrainement', playerIds: ['u1', 'u2', 'n1'] },
  { id: 'e-egal', type: 'match', playerIds: ['n1', 'u1'] },
  { id: 'e-vide', playerIds: [] },
  { id: 'e-supp', playerIds: ['n1', 'n2'], deleted: true },
]
t('groupes qui comptent comme équipes : créés par un administrateur, ni archivés, privés, « Mon staff », pôle, sélection', () => {
  assert.deepEqual(G.filter((g) => isTeamGroup(g, ADM)).map((g) => g.id), ['g-n1', 'g-u18'])
})
t('équipes proposées (écran A) : nom sans saison et nombre de joueurs', () => {
  assert.deepEqual(teamOptions(G, ADM), [
    { key: 'n1 club', label: 'N1 Club', players: 4 },
    { key: 'u18 club', label: 'U18 Club', players: 4 },
  ])
})
t('accès N1 : ses joueurs, les adversaires de ses matchs, ses matchs (le plus de joueurs ; égalité : les deux)', () => {
  const a = teamAccess(['N1 Club'], G, E, ADM)
  assert.deepEqual([...a.members].sort(), ['d', 'n1', 'n2', 'n3'])
  assert.deepEqual([...a.events].sort(), ['e-egal', 'e-n1'])
  assert.deepEqual([...a.players].sort(), ['d', 'n1', 'n2', 'n3', 'o1', 'o2', 'u1'])
  assert.deepEqual([...a.groups], ['g-n1'])
  // Aucun joueur U18 seul par le match U18 ou l'entraînement U18.
  assert.equal(a.players.has('u2') || a.players.has('p1'), false)
})
t('accès : nouvelle saison (ancien groupe archivé, nouveau groupe) : l’accès suit', () => {
  const g2 = G.map((g) => (g.id === 'g-n1' ? { ...g, archived: true } : g)).concat({ id: 'g-n1b', name: 'N1 Club 2027-2028', playerIds: ['n1', 'n4'], createdBy: 'adm' })
  const a = teamAccess(['N1 Club'], g2, E, ADM)
  assert.deepEqual([...a.members].sort(), ['n1', 'n4'])
  assert.deepEqual([...a.groups], ['g-n1b'])
})
t('périmètre d’un compte limité : pas d’unité, ses équipes, « limité » ; mixte : unité + équipes ; administrateur : tout', () => {
  const lim: AssignmentRow[] = [{ id: 'l', userId: 'u', unitId: 'clA', role: 'preparateur', equipes: ['N1 Club', ' n1 club ', 'U18 Club'] }]
  const p = per('u', lim)
  assert.equal(p.limited, true)
  assert.deepEqual(p.clubs, [])
  assert.deepEqual(p.units, [])
  assert.deepEqual(p.teams, ['N1 Club', 'U18 Club'])
  assert.equal(hasPerimeter(p), true)
  assert.equal(perimeterText(p), 'N1 Club · U18 Club seulement')
  assert.equal(inPerimeter(p, { id: 'u1', clubCode: '6383001' }), false)
  assert.equal(inPerimeter(p, { id: 'n1', clubCode: '6383001' }, null, new Set(['n1'])), true)
  const mixte = per('u', [...lim, { id: 'm', userId: 'u', unitId: 'clB', role: 'preparateur' }])
  assert.equal(mixte.limited, false)
  assert.deepEqual(mixte.clubs, ['6306002'])
  assert.equal(perimeterText(mixte), 'Club B (n° 6306002) ; N1 Club · U18 Club')
  const vide = per('u', [{ id: 'v', userId: 'u', unitId: 'clA', role: 'preparateur', equipes: [] }])
  assert.equal(vide.limited, true)
  assert.equal(perimeterText(vide), 'Aucune équipe')
  assert.equal(per('u', [{ id: 'n', userId: 'u', unitId: 'clA', role: 'preparateur', equipes: null }]).limited, false)
  const adm = per('u', lim, true)
  assert.equal(adm.all, true)
  assert.deepEqual(adm.teams, [])
  assert.equal(assignmentHasTeams({}), false)
  assert.equal(assignmentHasTeams({ equipes: [] }), true)
})
t('ligne « Ton accès » (écran B) et carte d’un membre (écran D)', () => {
  const p = per('u', [{ id: 'l', userId: 'u', unitId: 'clA', role: 'preparateur', equipes: ['N1 Club'] }])
  assert.equal(accessLine(p, 20), 'Ton accès : N1 Club · 20 joueurs')
  assert.equal(accessLine(p, 1), 'Ton accès : N1 Club · 1 joueur')
  assert.equal(accessLine(per('u', as('u', 'clA')), 20), null)
  // Joueurs de ses équipes reçus sur l'appareil (groupes archivés, privés : pas comptés ; joueur absent : pas compté). Le groupe
  // d'un encadrant au même nom n'arrive pas sur son appareil (le serveur ne lui envoie que les groupes de ses équipes).
  const recus = G.filter((g) => g.id !== 'g-faux')
  assert.equal(teamMembersOnDevice(['N1 Club'], recus, new Set(['n1', 'n2', 'd', 'u1', 'u2', 'u3'])), 3)
  const opts = { admin: false, unitName: (id: string) => units.find((u) => u.id === id)?.name, isClub: (id: string) => !!units.find((u) => u.id === id)?.clubNumber }
  assert.equal(accessBadge([{ unitId: 'clA' }], opts), 'Tout le club')
  assert.equal(accessBadge([{ unitId: 'clA', equipes: ['N1 Club'] }], opts), 'N1 Club seulement')
  assert.equal(accessBadge([{ unitId: 'clA', equipes: ['U18 Club', 'N1 Club'] }], opts), 'N1 Club · U18 Club seulement')
  assert.equal(accessBadge([{ unitId: 'c83' }], opts), 'Comité du Var')
  assert.equal(accessBadge([{ unitId: 'clA', equipes: [] }], opts), 'Aucune équipe')
  assert.equal(accessBadge([], opts), null)
  assert.equal(accessBadge([], { ...opts, admin: true }), 'Tout le club')
})
t('signature : inchangée sans équipes (pas de relecture au passage de 089) ; avec équipes, l’empreinte compte', () => {
  const avant = scopeSignature({ all: false, depts: [], clubs: ['6383001'] })
  assert.equal(avant, '{"all":false,"depts":[],"clubs":["6383001"]}')
  const s1 = scopeSignature({ all: false, depts: [], clubs: [], equipes: ['n1 club'], limite: true, portee: 'a' })
  const s2 = scopeSignature({ all: false, depts: [], clubs: [], equipes: ['n1 club'], limite: true, portee: 'b' })
  assert.notEqual(s1, s2)
  assert.deepEqual(planScopeChange(s1, { all: false, depts: [], clubs: [], equipes: ['n1 club'], limite: true, portee: 'b' }, 0, 1), { resetCursors: true, forget: true })
  assert.equal(signatureHasTeams(s1), true)
  assert.equal(signatureHasTeams(avant), false)
  assert.equal(signatureHasTeams(null), false)
})

t('câblage (src/sync.ts) : compte avec équipes : groupes relus au changement, périmètre relu quand groupes ou événements changent, avis oubliés', () => {
  const sync = readFileSync(new URL('../src/sync.ts', import.meta.url), 'utf8')
  assert.ok(sync.includes("localStorage.removeItem(PULL_KEY('groups'))"))
  assert.ok(sync.includes("(table === 'groups' || table === 'events') && signatureHasTeams(store.get(SCOPE_KEY))"))
  assert.ok(sync.includes("const avis = await visibleIds('evaluations')"))
  const accept = readFileSync(new URL('../src/components/CompteClub.tsx', import.meta.url), 'utf8')
  assert.ok(accept.includes("...(mode === 'equipes' ? { p_equipes: equipes } : {})"), 'Tout le club : appel d’avant, inchangé')
  const sql = readFileSync(new URL('../supabase/089_acces_equipes.sql', import.meta.url), 'utf8')
  assert.ok(sql.includes('p_equipes text[] default null'))
})

t('il n’élargit jamais ce qu’il voit par ses propres écritures (miroir de 089, B1)', () => {
  // Son « match » avec un N1 et des U18 : seul le N1 compte ; ses ajouts au groupe N1 (participant) ne comptent pas.
  const evs: TeamEventRow[] = [...E, { id: 'e-lim', createdBy: 'lim', playerIds: ['n1', 'u1', 'u2', 'p1'] }]
  const gs: TeamGroupRow[] = G.map((g) => (g.id === 'g-n1' ? { ...g, playerIds: [...g.playerIds!, 'u3'], addedBy: { u3: 'lim' } } : g))
  const a = teamAccess(['N1 Club'], gs, evs, ADM, 'lim')
  assert.deepEqual([...a.players].sort(), ['d', 'n1', 'n2', 'n3', 'o1', 'o2', 'u1'])
  assert.equal(a.events.has('e-lim'), true, 'son événement reste à son équipe (pour ses joueurs)')
  assert.equal(a.players.has('u3') || a.players.has('u2') || a.players.has('p1'), false)
  // Ajout d'un joueur par lui sur le match d'un autre (participant) : ne compte pas non plus.
  const evs2: TeamEventRow[] = E.map((e) => (e.id === 'e-n1' ? { ...e, playerIds: [...e.playerIds!, 'x9'], addedBy: { x9: 'lim' } } : e))
  assert.equal(teamAccess(['N1 Club'], G, evs2, ADM, 'lim').players.has('x9'), false)
  // Vu par un autre compte (administrateur qui simule) : les mêmes lignes comptent normalement.
  assert.equal(teamAccess(['N1 Club'], G, evs2, ADM).players.has('x9'), true)
})
t('seuls les matchs ouvrent l’adversaire : stage, tournoi, type absent : ses joueurs seuls (C1)', () => {
  const evs: TeamEventRow[] = [
    ...E,
    { id: 'e-stage', type: 'stage', playerIds: ['n1', 'x', 'p1'] },
    { id: 'e-tournoi', type: 'tournoi', playerIds: ['n2', 'x', 'p1'] },
    { id: 'e-sans-type', playerIds: ['n3', 'x', 'p1'] },
  ]
  const a = teamAccess(['N1 Club'], G, evs, ADM)
  assert.equal(a.players.has('x') || a.players.has('p1'), false)
  assert.ok(a.events.has('e-stage') && a.events.has('e-tournoi') && a.events.has('e-sans-type'), 'les événements restent à son équipe')
  assert.ok(a.players.has('o1') && a.players.has('o2'), 'le match de N1 ouvre toujours ses adversaires')
  const sql = readFileSync(new URL('../supabase/089_acces_equipes.sql', import.meta.url), 'utf8')
  assert.ok(sql.includes("where c.data ->> 'type' = 'match') s), '{}'::text[]),"))
})
t('valeur mal formée sur un groupe : seule la valeur true compte, comme le serveur (C2)', () => {
  const g: TeamGroupRow = { id: 'g', name: 'N1 Club', createdBy: 'adm', archived: 'oui', private: 'oui', team: 'oui', playerIds: [] }
  assert.equal(isTeamGroup(g, ADM), true)
  assert.equal(isTeamGroup({ ...g, archived: true }, ADM), false)
})
t('serveur sans 089 : « Certaines équipes » pas proposé (B2)', () => {
  assert.equal(teamsSupported(null), true)
  assert.equal(teamsSupported({ code: 'PGRST202', message: 'Could not find the function public.hb_scope_limite' }), false)
  assert.equal(teamsSupported({ code: '42883' }), false)
  assert.equal(teamsSupported({ message: 'Failed to fetch' }), false)
  const ui = readFileSync(new URL('../src/components/AccesEquipes.tsx', import.meta.url), 'utf8')
  assert.ok(ui.includes("if (supported !== true && mode === 'club') return null"))
  assert.ok(ui.includes("if (mode === 'equipes' && !(await serverReadsTeams())) throw new Error("))
  const accept = readFileSync(new URL('../src/components/CompteClub.tsx', import.meta.url), 'utf8')
  assert.ok(accept.includes("if (mode === 'equipes' && !(await serverReadsTeams())) {"))
  assert.ok(accept.includes("hint === 'compte_existe'"), 'compte existant + équipes : message clair (C5)')
  assert.ok(ui.includes('verra alors TOUT LE CLUB'), 'retour à « Tout le club » : phrase claire avant (C3)')
})
t('vidéos d’un événement plus sur l’appareil : oubliées (C4)', () => {
  const videos = [
    { id: 'v1', targetKind: 'event', targetId: 'ev1' },
    { id: 'v2', targetKind: 'event', targetId: 'ev2' },
    { id: 'v3', targetKind: 'event', targetId: 'ev2', createdBy: 'me' },
    { id: 'v4', targetKind: 'player', targetId: 'p1' },
  ]
  assert.deepEqual(orphanIds('videos', videos, new Set(['p1']), new Set(), 'me', new Set(['ev1'])), ['v2'])
  assert.deepEqual(orphanIds('videos', videos, new Set(['p1']), new Set(), 'me'), [], 'sans liste d’événements : rien de plus')
  const sync = readFileSync(new URL('../src/sync.ts', import.meta.url), 'utf8')
  assert.ok(sync.includes("await forgetOrphans(uid, ['videos'])"))
  assert.ok(sync.includes("const videos = await visibleIds('videos')"))
})
t('affectation simple ajoutée à un compte limité : dite avant (D6)', () => {
  const lim = teamLimitedUsers([{ userId: 'a', equipes: ['N1'] }, { userId: 'b' }, { userId: 'c', equipes: ['U18'], deleted: true }])
  assert.deepEqual([...lim], ['a'])
  assert.equal(wideningWarning([], 'Club'), null)
  assert.match(wideningWarning(['Coach Alpha'], 'Club Fictif')!, /^Coach Alpha ne voit que certaines équipes : .*tout le club/)
  const st = readFileSync(new URL('../src/components/Structure.tsx', import.meta.url), 'utf8')
  assert.ok(st.includes('if (widening && !(await ask('))
})

console.log(`\n${n} tests réussis.`)
