import { loadDemoCriteria } from './criteriaImport'
import { db, localDay, type Evaluation, type HBEvent, type Measurement, type Player, type PlayerGroup, type Rewatch, type Seen, type Team, type Video } from './db'
import { buildProgressDemo } from './demoProgress'
import { buildDemoMatches } from './demoMatches'
import { essaiVideoUrl } from './filmedMatchesApi'
import { buildVolleyDemo, GRID_CHAMP, GRID_MENTAL, GRID_PASSEUR } from './demoVolley'
import { DEMO_TEMPLATES, GOAL_TEMPLATES_KEY, isDemoTemplatesValue } from './goalTemplates'
import type { MyGoals } from './myGoals'
import { clearDemoGoals, seedDemoGoals } from './myGoalsApi'
import type { ObjectiveStep, WorkObjective } from './objectives'
import { clearDemoSelfEvals, seedDemoSelfEvals } from './selfEvalApi'
import { clearDemoWellness } from './wellnessApi'
import { buildDemoWellness, buildDemoWellnessLastYear } from './demoWellness'
import { buildDemoLamp } from './demoLamp'
import { buildDemoLevels, buildDemoOrganizers } from './demoLevels'
import { clearDemoLamp, seedDemoLamp } from './lampApi'
import { scoutId } from './scouting'
import { currentSport, type HandballPosition } from './sportConfig'

/*
 * Données de démonstration : joueurs FICTIFS (profil U18), observateurs, événements et avis.
 * Tous les identifiants commencent par « demo- » pour pouvoir les effacer proprement.
 * Les données ne sont pas mises dans la file de synchro : elles restent sur l'appareil.
 * Critères : l'appli n'en livre aucun ; ceux qui manquent sont lus dans public/demo/criteres-demo.json (mêmes
 * identifiants que les mesures et avis ci-dessous : taille, sprint_10, vision, gb_placement…).
 * Volley (sport de l'installation) : sa propre démonstration, src/demoVolley.ts, et ses critères (criteres-volley.json).
 */

/** Ce que contient la démonstration du sport de l'installation (Réglages → Données de démonstration). */
export const demoInfo = () =>
  currentSport().sport === 'volley'
    ? '40 joueuses et joueurs fictifs (M13 à M18), 5 observateurs, 6 événements de la filière (détection, stages CDE et CRE, Volleyades, Interpôles), un pôle espoirs fictif et leurs avis (et, pour 4 d’entre eux, une saison passée d’avis : onglet Avis, vue Progression), pour tester l’app. Elles restent sur cet appareil et s’effacent sans toucher à tes vraies données.'
    : "24 joueurs fictifs (U18), 5 observateurs, 4 matchs / tournois et leurs avis (et, pour 4 d'entre eux, une saison passée d'avis : onglet Avis, vue Progression), une poule fictive de 12 matchs avec leurs feuilles de match (onglet Matchs des fiches, 3 matchs filmés), pour tester l'app. Elles restent sur cet appareil et s'effacent sans toucher à tes vraies données."

const PREFIX = 'demo-'

// Générateur pseudo-aléatoire déterministe (mêmes données à chaque chargement).
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
let rand = rng(2026)
const between = (a: number, b: number) => a + rand() * (b - a)
const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)]
const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))

const FIRST = ['Lucas', 'Hugo', 'Nathan', 'Enzo', 'Théo', 'Mathis', 'Noah', 'Tom', 'Louis', 'Ethan', 'Jules', 'Maël', 'Rayan', 'Adam', 'Sacha', 'Evan', 'Nolan', 'Timéo', 'Axel', 'Baptiste', 'Kylian', 'Yanis', 'Gabin', 'Robin']
const LAST = ['Martin', 'Bernard', 'Robert', 'Richard', 'Durand', 'Moreau', 'Laurent', 'Simon', 'Michel', 'Lefebvre', 'Garcia', 'David', 'Bertrand', 'Roux', 'Vincent', 'Fournier', 'Morel', 'Girard', 'Andre', 'Mercier', 'Blanc', 'Guerin', 'Boyer', 'Faure']
const CLUBS = ['HBC Rhône Sud', 'Entente Drôme-Ardèche', 'AS Vallée Bleue', 'Handball Collines']

// Gabarit typique par poste : [taille min, taille max]
const HEIGHT: Record<HandballPosition, [number, number]> = {
  GB: [184, 196],
  AG: [171, 181],
  AD: [171, 181],
  ARG: [185, 197],
  ARD: [184, 195],
  DC: [176, 187],
  PIV: [187, 199],
}
// Répartition d'un effectif de 24
const ROSTER: HandballPosition[] = ['GB', 'GB', 'GB', 'AG', 'AG', 'AG', 'AD', 'AD', 'AD', 'ARG', 'ARG', 'ARG', 'ARG', 'ARD', 'ARD', 'ARD', 'DC', 'DC', 'DC', 'DC', 'PIV', 'PIV', 'PIV', 'PIV']

const OBSERVERS = [
  { name: 'Coach Paul', bias: 0, noise: 0.5 },
  { name: 'Julie (adjointe)', bias: 0.3, noise: 0.6 },
  { name: 'Marc (recruteur)', bias: -0.4, noise: 0.8 },
  { name: 'Sophie (CTF)', bias: 0.1, noise: 0.5 },
  { name: 'Karim (entr. gardiens)', bias: -0.1, noise: 0.6 },
]

const EVENTS: Omit<HBEvent, 'updatedAt'>[] = [
  { id: PREFIX + 'ev-1', name: 'Stage de rentrée', type: 'entrainement', date: '2026-08-28', place: 'Valence' },
  { id: PREFIX + 'ev-2', name: 'J1 — Rhône Sud vs Collines', type: 'match', date: '2026-09-13', place: 'Montélimar' },
  { id: PREFIX + 'ev-3', name: 'Tournoi de la Drôme', type: 'tournoi', date: '2026-09-20', place: 'Romans', teams: [PREFIX + 'staff-1'] },
  { id: PREFIX + 'ev-4', name: 'J3 — Vallée Bleue vs Rhône Sud', type: 'match', date: '2026-09-27', place: 'Privas' },
]

// Groupes de travail (ex-staffs, équipes d'encadrants) fictifs, avec des comptes fictifs : le choix des participants en mode local.
const STAFF_NAMES = ['Coach Paul', 'Julie Adjointe', 'Sophie Conseillère', 'Karim Gardiens', 'Marc Recruteur']
const staffId = (i: number) => `${PREFIX}compte-${i + 1}`
const TEAMS: Omit<Team, 'updatedAt'>[] = [
  { id: PREFIX + 'staff-1', name: 'ETD Drôme', description: 'Encadrement départemental', members: [0, 1, 2].map(staffId) },
  { id: PREFIX + 'staff-2', name: 'Entraîneurs des gardiens', members: [3, 0].map(staffId) },
].map((t) => ({ ...t, names: Object.fromEntries(t.members.map((u) => [u, STAFF_NAMES[Number(u.split('-').pop()) - 1]])) }))

const GAPS = ['Chaîne P. G ++ / RE hanche', 'Dorsiflexion cheville D limitée', 'Épaule RI G à travailler', 'Squat overhead : buste penché', '', '', '']
const STRENGTHS = ['Très bonne lecture du jeu', 'Puissant au tir de loin', 'Excellent sur le premier pas', 'Gros volume de course', 'Leader naturel, parle beaucoup', 'Bon jeu à deux avec le pivot', 'Solide en défense 1-1']
const IMPROVE = ['Repli défensif trop lent', 'Choix de tir précipité', 'Disparaît en fin de match', 'Communication défensive', 'Gestion des émotions après une erreur', 'Jeu sans ballon à développer']

// Super-pouvoirs observés (avis de match enrichi, src/avisMatch.ts) : quelques-uns, toujours positifs.
const SUPER_POWERS = ['Sa lecture du jeu', 'Son premier pas', 'Sa vision', 'Son volume de course', 'Son sang-froid', 'Sa voix sur le terrain']
const GB_SUPER_POWERS = ['Ses réflexes', 'Sa relance', 'Son placement']
/** Petit nombre tiré de l'identifiant (0 à n − 1) : n'utilise pas rand(), la suite des autres données de la démo ne change pas. */
const hashN = (s: string, n: number) => {
  let h = 7
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h % n
}

const GB_STRENGTHS = ['Réflexes impressionnants', 'Très bon placement sur les tirs à 9 m', 'Relance rapide et précise', 'Organise bien sa défense']
const GB_IMPROVE = ['Relance trop lente', 'Sorties sur les ailiers', 'Lecture des tirs en appui', 'Communication avec la défense']

const SUBJ_FIELD = ['vision', 'decision', 'lecture', 'sans_ballon', 'efficacite_tir', 'duel', 'passe', 'collectif', 'agressivite', 'placement_def', 'comm_def', 'interceptions', 'engagement', 'pression', 'leadership', 'attitude', 'concentration']
const SUBJ_GB = ['gb_placement', 'gb_reflexes', 'gb_lecture', 'gb_relance', 'gb_presence', 'gb_sorties', 'gb_appuis', 'gb_rebond', 'gb_9m', 'gb_ailes', 'gb_pivot', 'gb_7m', 'gb_ca', 'vision', 'decision', 'engagement', 'pression', 'leadership', 'attitude', 'concentration']
const QUICK = new Set(['vision', 'decision', 'efficacite_tir', 'agressivite', 'engagement', 'pression', 'gb_placement', 'gb_reflexes'])

export async function loadDemo() {
  if (currentSport().sport === 'volley') return loadVolleyDemo()
  await clearDemo()
  const criteria = await loadDemoCriteria()
  rand = rng(2026)
  const now = Date.now()
  const players: Player[] = []
  const measurements: Measurement[] = []
  const evaluations: Evaluation[] = []
  /** Niveau « réel » caché de chaque joueur par critère, dont les avis s'inspirent. */
  const level = new Map<string, Record<string, number>>()

  ROSTER.forEach((pos, i) => {
    const id = `${PREFIX}p-${i + 1}`
    const club = CLUBS[i % CLUBS.length]
    const lat = pos === 'AD' || (pos === 'ARD' && rand() < 0.7) ? 'gaucher' : rand() < 0.08 ? 'ambidextre' : 'droitier'
    const year = rand() < 0.5 ? 2009 : 2010
    players.push({
      id,
      firstName: FIRST[i],
      lastName: LAST[(i * 7) % LAST.length],
      birthDate: `${year}-${String(1 + Math.floor(rand() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rand() * 28)).padStart(2, '0')}`,
      sex: 'M',
      position: pos,
      team: 'U18 Nationale',
      license: String(5800000 + Math.floor(rand() * 99999)),
      category: '-18 nat',
      club,
      boarding: rand() < 0.35,
      laterality: lat,
      gaps: pick(GAPS) || undefined,
      notes: rand() < 0.3 ? 'Joueur fictif généré pour la démonstration.' : undefined,
      updatedAt: now,
    })

    // ----- Mesures factuelles : juin (fin de saison) puis septembre (rentrée) -----
    const [hMin, hMax] = HEIGHT[pos]
    const h = between(hMin, hMax)
    // Parents biologiques cohérents avec le gabarit du joueur ; la moitié des tailles sont déclarées.
    const father = Math.round(clamp(h - 2 + between(-6, 6), 165, 200))
    Object.assign(players[players.length - 1], {
      fatherHeight: father,
      fatherHeightSource: rand() < 0.5 ? 'mesuree' : 'declaree',
      motherHeight: Math.round(clamp(father - 13 + between(-7, 7), 150, 185)),
      motherHeightSource: rand() < 0.5 ? 'mesuree' : 'declaree',
    })
    const athletic = between(-1, 1) // qualité athlétique globale
    const t1 = {
      taille: round(h - between(0.5, 1.5), 1),
      poids: round(h - 100 + between(-12, 4) + (pos === 'PIV' ? 8 : 0), 1),
      taille_assise: round(h * between(0.505, 0.53), 1),
      empan: round(between(20, 25) + (h - 180) * 0.05, 1),
      envergure: Math.round(h + between(-1, 7)),
      sprint_10: round(1.82 - athletic * 0.08 + between(-0.03, 0.03), 2),
      sprint_30: round(4.35 - athletic * 0.18 + between(-0.05, 0.05), 2),
      t_test: round(9.2 - athletic * 0.4 + between(-0.15, 0.15), 2),
      vift: round(19 + athletic * 1.5 + between(-0.5, 0.5), 1),
      saut_bilateral: round(2.45 + athletic * 0.2 + between(-0.08, 0.08), 2),
      saut_largeur_g: round(2.2 + athletic * 0.15 + between(-0.08, 0.08), 2),
      saut_largeur_d: round(2.2 + athletic * 0.15 + between(-0.08, 0.08), 2),
      medball_conc: round(5.6 + athletic * 0.6 + (h - 185) * 0.03 + between(-0.3, 0.3), 2),
      medball_plio: round(5.4 + athletic * 0.6 + (h - 185) * 0.03 + between(-0.3, 0.3), 2),
      dorsi_g: Math.round(between(8, 15)),
      dorsi_d: Math.round(between(8, 15)),
    }
    const scores = {
      explosivite: clamp(Math.round(3 + athletic * 1.6 + between(-0.6, 0.6)), 1, 5),
      puissance: clamp(Math.round(3 + athletic * 1.2 + (h - 185) * 0.06 + between(-0.6, 0.6)), 1, 5),
      vitesse: clamp(Math.round(3 + athletic * 1.5 + between(-0.6, 0.6)), 1, 5),
      detente: clamp(Math.round(3 + athletic * 1.4 + between(-0.6, 0.6)), 1, 5),
      tir: clamp(Math.round(3 + between(-1.5, 1.8)), 1, 5),
      chaine_post_g: Math.round(between(0.5, 3.4)),
      chaine_post_d: Math.round(between(0.5, 3.4)),
      epaule_g: Math.round(between(0.8, 3.4)),
      epaule_d: Math.round(between(0.8, 3.4)),
      hanche_ri: Math.round(between(0, 2.4)),
      hanche_re: Math.round(between(0, 2.4)),
      ohs: Math.round(between(0.5, 3.4)),
      trunk_pu: Math.round(between(0.8, 3.4)),
      stab_rot: Math.round(between(0.8, 3.4)),
      adducteur: Math.round(between(0.8, 3.4)),
    }
    const add = (criterionId: string, value: number, date: string) =>
      measurements.push({ id: `${id}-${criterionId}-${date}`, playerId: id, criterionId, value, date, author: 'Encadrant (démo)', updatedAt: now })

    for (const [k, v] of Object.entries({ ...t1, ...scores })) add(k, v, '2026-06-15')
    // Rentrée : petite progression (croissance, travail estival)
    const prog = between(0, 1)
    const t2: Record<string, number> = {
      taille: round(t1.taille + between(0.3, 1.5), 1),
      poids: round(t1.poids + between(-0.5, 2.5), 1),
      sprint_10: round(t1.sprint_10 - prog * 0.04, 2),
      sprint_30: round(t1.sprint_30 - prog * 0.08, 2),
      t_test: round(t1.t_test - prog * 0.2, 2),
      vift: round(t1.vift + prog * 0.8, 1),
      saut_bilateral: round(t1.saut_bilateral + prog * 0.07, 2),
      medball_conc: round(t1.medball_conc + prog * 0.25, 2),
      dorsi_g: t1.dorsi_g + Math.round(prog),
      dorsi_d: t1.dorsi_d + Math.round(prog),
    }
    // Taille assise reprise le même jour que la taille (Mirwald et Fransen n'associent que des mesures du même jour).
    t2.taille_assise = round((t1.taille_assise * t2.taille) / t1.taille, 1)
    for (const [k, v] of Object.entries(t2)) add(k, v, '2026-09-21')

    // ----- Niveau « réel » pour les avis subjectifs -----
    const base = between(2.4, 4.2)
    const lv: Record<string, number> = {}
    for (const c of [...SUBJ_FIELD, ...SUBJ_GB]) lv[c] = base + between(-0.9, 0.9)
    level.set(id, lv)
  })

  // ----- Avis subjectifs -----
  for (const ev of EVENTS) {
    // Chaque événement : 3 ou 4 observateurs présents, ~12 joueurs vus
    const present = OBSERVERS.filter(() => rand() < 0.75).slice(0, 4)
    if (present.length < 2) present.push(OBSERVERS[0], OBSERVERS[1])
    const seen = players.filter(() => rand() < 0.55)
    for (const p of seen) {
      const crits = p.position === 'GB' ? SUBJ_GB : SUBJ_FIELD
      for (const o of present) {
        // L'entraîneur des gardiens ne note que les gardiens ; les autres ne voient pas tout.
        if (o.name.startsWith('Karim') && p.position !== 'GB') continue
        if (rand() < 0.2) continue
        const full = rand() < 0.4
        const sc: Record<string, number> = {}
        for (const c of crits) {
          if (!full && !QUICK.has(c)) continue
          if (rand() < 0.1) continue // critère non observé
          // Quelques désaccords marqués pour illustrer les divergences
          const disagree = rand() < 0.06 ? (rand() < 0.5 ? -1.8 : 1.8) : 0
          sc[c] = clamp(Math.round(level.get(p.id)![c] + o.bias + disagree + (rand() - 0.5) * 2 * o.noise), 1, 5)
        }
        const vals = Object.values(sc)
        if (!vals.length) continue
        const id = `${PREFIX}e-${ev.id}-${p.id}-${o.name.split(' ')[0]}`
        const sp = p.position === 'GB' ? GB_SUPER_POWERS : SUPER_POWERS
        evaluations.push({
          id,
          playerId: p.id,
          eventId: ev.id,
          observer: o.name,
          date: ev.date,
          scores: sc,
          minutesObserved: ev.type === 'tournoi' ? Math.round(between(40, 120)) : Math.round(between(15, 60)),
          strengths: rand() < 0.5 ? pick(p.position === 'GB' ? GB_STRENGTHS : STRENGTHS) : undefined,
          improvements: rand() < 0.45 ? pick(p.position === 'GB' ? GB_IMPROVE : IMPROVE) : undefined,
          // Un avis sur quatre environ : super-pouvoir ; match ou tournoi, un sur deux : temps de jeu (par pas de 5 min).
          superPower: hashN(id, 4) === 0 ? sp[hashN(id + 's', sp.length)] : undefined,
          playingTime: (ev.type === 'match' || ev.type === 'tournoi') && hashN(id + 't', 2) === 0 ? 10 + 5 * hashN(id + 'm', ev.type === 'tournoi' ? 15 : 9) : undefined,
          updatedAt: now,
        })
      }
    }
  }

  // Avis spontané donné en regardant une vidéo (mention « Vidéo » dans le détail des avis).
  evaluations.push({
    id: `${PREFIX}e-video-1`,
    playerId: `${PREFIX}p-4`,
    contextType: 'video',
    contextPlace: 'Rematch – temps forts J2',
    review: 'validated',
    observer: 'Marc (recruteur)',
    date: '2026-10-02',
    scores: { vision: 4, decision: 3, efficacite_tir: 4, engagement: 4 },
    strengths: 'Très rapide en contre-attaque',
    updatedAt: now,
  })

  // Liens vidéo fictifs (adresses génériques : rien de réel sur ces joueurs).
  const ago = (days: number) => new Date(now - days * 24 * 3600 * 1000).toISOString()
  const videos: Video[] = [
    { id: `${PREFIX}v-1`, targetKind: 'player', targetId: `${PREFIX}p-4`, url: 'https://www.rematch.tv/', title: 'Temps forts J2 — contre-attaques', at: 754, moments: [{ at: 754, dur: 20, note: 'contre-attaque' }], createdByName: 'Marc Recruteur', createdAtServer: ago(1), updatedAt: now },
    { id: `${PREFIX}v-2`, targetKind: 'player', targetId: `${PREFIX}p-4`, url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw', title: 'Exemple de lien YouTube (vidéo générique)', at: 5, moments: [{ at: 5, dur: 15, note: 'contre-attaque' }, { at: 12, note: 'défense' }], createdByName: 'Julie Adjointe', createdAtServer: ago(3), updatedAt: now },
    { id: `${PREFIX}v-3`, targetKind: 'event', targetId: `${PREFIX}ev-2`, url: 'https://www.handballtv.fr/', title: 'Match complet', createdByName: 'Coach Paul', createdAtServer: ago(2), updatedAt: now },
  ]

  // ----- Repérage en tournoi (supabase/041) : « Tournoi de l'Espenon » réparti en 4 équipes, « vu », « à revoir » -----
  const scout = buildScouting(players, now)
  evaluations.push(...scout.evaluations)

  // ----- Saison passée d'avis pour 4 joueurs de champ (vue « Progression » de l'onglet Avis, src/demoProgress.ts) -----
  const prog = buildProgressDemo(players, evaluations, (p) => (p.position === 'GB' ? SUBJ_GB : SUBJ_FIELD), ['Coach Paul', 'Sophie (CTF)'], now, (p) => p.position === 'GB', 'Julie (adjointe)')
  evaluations.push(...prog.evaluations)

  // ----- Objectifs de travail et auto-évaluations (vague 2 « Génération Bleue ») : quelques joueurs choisis par leur rang,
  // sans rand() (la suite des autres données de la démo ne change pas). -----
  const demoGoals = buildDemoGoals(now)
  // Wellness (supabase/073, src/demoWellness.ts) : un groupe « pôle » fictif qui le demande, 10 joueurs de champ, 5 semaines
  // de réponses et de séances fictives sur l'appareil (deux à 100 %, deux avec des douleurs à plusieurs endroits, un pas encore répondu).
  const wellnessIds = players.filter((p) => p.position !== 'GB').slice(0, 10).map((p) => p.id)
  const wellnessGroup: PlayerGroup = {
    id: PREFIX + 'g-wellness',
    name: 'Groupe pôle (démonstration)',
    description: 'Wellness quotidien activé : données fictives',
    playerIds: wellnessIds,
    wellness: true,
    wellnessSince: localDay(now - 35 * 24 * 3600 * 1000),
    updatedAt: now,
  }
  for (const [i, list] of Object.entries(demoGoals.objectives)) players[Number(i)].objectives = list
  // Niveaux (anneau autour des initiales, src/levels.ts) : France, Pôle, Ligue, Comité, seuls ou à deux, dans le groupe pôle.
  const levels = buildDemoLevels(wellnessIds, PREFIX, now)
  for (const p of players) Object.assign(p, levels.fiches[p.id] ?? {})
  const franceGroup = await db.groups.get(levels.france.id)
  // Objectif donné à toute la liste du « Tournoi de l'Espenon » (src/groupObjectives.ts) : une copie par fiche, identifiants
  // « demo-don-… », avancement tiré de l'identifiant (hashN, pas rand()) ; section « Objectifs donnés » de l'événement.
  for (const p of players) p.objectives = [...(p.objectives ?? []), demoGift(p.id, now)]

  // ----- Poule fictive (src/demoMatches.ts, maquette 61) : 12 matchs avec feuille, onglet « Matchs » des fiches ; les 3
  // derniers du premier club calés sur la vidéo d'essai (« Matchs filmés »). -----
  const pool = buildDemoMatches(players, CLUBS, essaiVideoUrl(), now)
  videos.push(...pool.videos)

  await db.transaction('rw', [db.players, db.measurements, db.events, db.evaluations, db.teams, db.videos, db.seen, db.rewatch, db.groups], async () => {
    await db.teams.bulkPut(TEAMS.map((t) => ({ ...t, updatedAt: now })))
    await db.events.bulkPut(pool.events)
    await db.events.bulkPut(scout.events)
    await db.seen.bulkPut(scout.seen)
    await db.rewatch.bulkPut(scout.rewatch)
    await db.groups.bulkPut(scout.groups)
    await db.groups.put(wellnessGroup)
    await db.groups.bulkPut(levels.groups)
    if (!franceGroup || franceGroup.deleted) await db.groups.put(levels.france)
    await db.players.bulkPut(players)
    await db.measurements.bulkPut(measurements)
    await db.events.bulkPut(EVENTS.map((e) => ({ ...e, updatedAt: now })))
    await db.events.bulkPut(prog.events)
    await db.evaluations.bulkPut(evaluations)
    await db.videos.bulkPut(videos)
  })
  // Auto-évaluations : sur l'appareil (fiches de démonstration, jamais envoyées), comme le mode essai (src/selfEvalApi.ts).
  // Lampe d'Aladin (supabase/074, src/demoLamp.ts) : le même wellness, prolongé jusqu'à la rentrée, plus cahiers du hand,
  // cahiers de match, points des encadrants et vœux (deux joueurs en route vers 100 %).
  // Plus la saison passée (jauges « même période l'an dernier » du tableau du groupe, src/demoWellness.ts), avant la rentrée.
  const demoLamp = buildDemoLamp(wellnessIds, localDay(now), buildDemoWellness(wellnessIds, localDay(now)))
  const lastYear = buildDemoWellnessLastYear(wellnessIds, localDay(now))
  for (const [pid, p] of Object.entries(demoLamp.players)) p.wellness.entries = [...(lastYear[pid] ?? []), ...p.wellness.entries]
  seedDemoLamp(demoLamp)
  seedDemoSelfEvals(Object.fromEntries(Object.entries(demoGoals.selfEvals).map(([i, list]) => [players[Number(i)].id, list])))
  // Objectifs « à moi » et coches du jeune : sur l'appareil aussi (src/myGoalsApi.ts) ; modèles d'objectifs de la démo.
  seedDemoGoals(Object.fromEntries(Object.entries(demoGoals.mine).map(([i, g]) => [players[Number(i)].id, g])))
  await seedDemoTemplates()
  // Organisateurs des événements (liseré de niveau, maquette 12 B) : Fédération, Ligue, Comité de démonstration.
  await applyDemoOrganizers()
  return { criteria, players: players.length, measurements: measurements.length, events: EVENTS.length + scout.events.length + prog.events.length + pool.events.length, evaluations: evaluations.length, videos: videos.length }
}

/** Copie, pour une fiche, de l'objectif donné à la liste du tournoi de la démo : étapes cochées par le staff selon l'identifiant. */
function demoGift(playerId: string, now: number): WorkObjective {
  const day = (n: number) => localDay(now + n * 24 * 3600 * 1000)
  const k = hashN(playerId, 4)
  const id = `${PREFIX}don-${playerId.replace(/[^A-Za-z0-9_-]/g, '').slice(-16)}`
  const steps: ObjectiveStep[] = [
    { id: `${id}-a`, text: 'Gainage 5 min chaque matin', ...(k >= 1 ? { done: day(-2) } : {}) },
    { id: `${id}-b`, text: 'Footing 20 min deux fois par semaine', ...(k >= 2 ? { done: day(-1) } : {}) },
    { id: `${id}-c`, text: 'Noter ses séances dans un carnet', ...(k >= 3 ? { done: day(-1) } : {}) },
  ]
  return {
    id,
    text: 'Garder la forme jusqu’au prochain stage',
    status: k >= 3 ? 'atteint' : 'en_cours',
    ...(k >= 3 ? { doneAt: day(-1) } : {}),
    eventId: PREFIX + 'ev-espenon',
    eventName: 'Tournoi de l’Espenon',
    date: day(-3),
    // Période : jusqu'au prochain stage (le « Stage de Toussaint », dans 14 jours : buildScouting).
    due: day(14),
    steps,
    source: { kind: 'evenement', id: PREFIX + 'ev-espenon', name: 'Tournoi de l’Espenon', batch: `${PREFIX}don-espenon`, at: day(-2) },
  }
}

/**
 * Objectifs de travail (src/objectives.ts) et auto-évaluations du jeune (src/selfEval.ts) de la démonstration, par rang de
 * joueur : textes fictifs, toujours positifs. Le « Tournoi de l'Espenon » (il y a 3 jours, tout le monde sur la liste) sert
 * d'origine et d'événement à évaluer : la page du jeune montre « Comment ça s'est passé ? » (remplie pour deux joueurs,
 * à remplir pour les autres).
 */
function buildDemoGoals(now: number) {
  const day = (n: number) => localDay(now + n * 24 * 3600 * 1000)
  const T = PREFIX + 'ev-espenon'
  const TN = 'Tournoi de l’Espenon'
  const o = (id: string, text: string, more: Partial<WorkObjective> = {}): WorkObjective => ({ id: `${PREFIX}obj-${id}`, text, status: 'en_cours', ...more })
  // Étapes (04/11) : identifiants « demo-obj-<objectif>-<lettre> » ; lien vidéo générique (le même que les vidéos de la démo).
  const st = (id: string, text: string, more: Partial<ObjectiveStep> = {}): ObjectiveStep => ({ id: `${PREFIX}obj-${id}`, text, ...more })
  const VIDEO = 'https://www.youtube.com/watch?v=jNQXAC9IVRw'
  const objectives: Record<number, WorkObjective[]> = {
    // Gardien (rang 0) : étapes, une cochée par le staff ; période en cours (« encore 12 jours »), et une période terminée
    // (neutre : l'objectif reste, le staff le passe « atteint » ou le prolonge).
    0: [
      o('1-1', 'Relancer vite après un arrêt', {
        eventId: T,
        eventName: TN,
        date: day(-3),
        due: day(12),
        steps: [
          st('1-1-a', 'Relances à la main sur 20 m : 10 par séance', { done: day(-1) }),
          st('1-1-b', 'Lever la tête avant de relancer'),
          st('1-1-c', 'Revoir les relances du tournoi', { video: VIDEO }),
        ],
      }),
      o('1-2', 'Parler à sa défense sur chaque attaque', { date: day(-30), due: day(-2) }),
    ],
    // Ailier gauche (rang 4) : un objectif déjà atteint ; ses objectifs à lui plus bas (mine).
    4: [
      o('5-1', 'Gagner en vitesse sur le premier pas', {
        eventId: T,
        eventName: TN,
        date: day(-3),
        steps: [
          st('5-1-a', 'Échelle de rythme 10 min avant chaque entraînement'),
          st('5-1-b', 'Départs arrêtés sur 10 m : 6 répétitions, 2 fois par semaine'),
          st('5-1-c', 'Refaire le sprint 10 m dans un mois'),
        ],
      }),
      o('5-2', 'Prendre la parole en défense', { eventId: PREFIX + 'ev-1', eventName: 'Stage de rentrée', date: '2026-08-28' }),
      o('5-3', 'Enchaîner repli et contre-attaque', { status: 'atteint', eventId: PREFIX + 'ev-1', eventName: 'Stage de rentrée', date: '2026-08-28', doneAt: day(-10) }),
    ],
    // Arrière gauche (rang 9) : un objectif qui commence plus tard (les vacances).
    9: [
      o('10-1', 'Oser le tir à 9 mètres', { date: day(-20) }),
      o('10-2', 'Entretenir ses appuis pendant les vacances', {
        date: day(-1),
        from: day(46),
        due: day(60),
        steps: [st('10-2-a', 'Corde à sauter 10 min, un jour sur deux'), st('10-2-b', 'Gainage 5 min chaque matin')],
      }),
    ],
  }
  const at = (n: number) => new Date(now + n * 3600 * 1000).toISOString()
  const selfEvals: Record<number, import('./selfEval').SelfEval[]> = {
    4: [
      {
        eventId: T,
        eventType: 'tournoi',
        eventDate: day(-3),
        eventName: TN,
        scores: { engagement: 5, plaisir: 4, concentration: 3, collectif: 4, progres: 4 },
        good: 'Mes courses en contre-attaque, j’ai marqué deux fois en début de match.',
        work: 'Ma communication en défense.',
        at: at(-50),
      },
    ],
    1: [{ eventId: T, eventType: 'tournoi', eventDate: day(-3), eventName: TN, scores: { engagement: 4, plaisir: 5, collectif: 5 }, good: 'Mon placement sur les tirs de loin.', at: at(-40) }],
  }
  // Objectifs « à moi » et coches du jeune (supabase/065, src/myGoals.ts) : l'ailier gauche (rang 4) a coché une étape du
  // staff et posé deux objectifs à lui, l'un avec ses étapes et une vidéo, l'autre déjà atteint.
  const mine: Record<number, MyGoals> = {
    4: {
      own: [
        o('5-m1', 'Le tir en suspension', {
          date: day(-6),
          due: day(25),
          video: VIDEO,
          steps: [st('5-m1-a', 'Regarder la vidéo du geste', { video: VIDEO, done: day(-5) }), st('5-m1-b', 'Trois appuis et lever le bras haut'), st('5-m1-c', '20 tirs après l’entraînement')],
        }),
        o('5-m2', 'Courir 20 minutes deux fois par semaine', { status: 'atteint', date: day(-30), doneAt: day(-8) }),
      ],
      checks: { [`${PREFIX}obj-5-1-a`]: day(-2) },
    },
  }
  return { objectives, selfEvals, mine }
}

/**
 * Modèles d'objectifs de la démonstration (src/goalTemplates.ts) : posés sur l'appareil, sans file d'envoi, seulement s'il
 * n'y a pas déjà des modèles ; marqués `demo` pour partir avec la démo (ceux qu'un administrateur enregistre deviennent les
 * siens).
 */
async function seedDemoTemplates() {
  const row = await db.config.get(GOAL_TEMPLATES_KEY)
  if (row && !row.deleted) return
  await db.config.put({ id: GOAL_TEMPLATES_KEY, key: GOAL_TEMPLATES_KEY, value: { demo: true, templates: DEMO_TEMPLATES }, updatedAt: Date.now() })
}

/** Démonstration du volley (src/demoVolley.ts) : joueurs, mesures, événements, avis, groupes, vidéos, repérage. */
async function loadVolleyDemo() {
  await clearDemo()
  const criteria = await loadDemoCriteria()
  const d = buildVolleyDemo(Date.now(), scoutId() ?? 'local', localDay)
  // Saison passée d'avis pour 4 joueuses / joueurs (vue « Progression » de l'onglet Avis, src/demoProgress.ts).
  const prog = buildProgressDemo(d.players, d.evaluations, (p) => [...(p.position === 'P' ? GRID_PASSEUR : GRID_CHAMP), ...GRID_MENTAL], ['Coach Paul', 'Sophie (CTS)'], Date.now(), (p) => p.position === 'L', 'Julie (adjointe)')
  d.events.push(...prog.events)
  d.evaluations.push(...prog.evaluations)
  await db.transaction('rw', [db.players, db.measurements, db.events, db.evaluations, db.teams, db.videos, db.seen, db.rewatch, db.groups], async () => {
    await db.teams.bulkPut(d.teams)
    await db.groups.bulkPut(d.groups)
    await db.players.bulkPut(d.players)
    await db.measurements.bulkPut(d.measurements)
    await db.events.bulkPut(d.events)
    await db.seen.bulkPut(d.seen)
    await db.rewatch.bulkPut(d.rewatch)
    await db.evaluations.bulkPut(d.evaluations)
    await db.videos.bulkPut(d.videos)
  })
  await seedDemoTemplates()
  return { criteria, players: d.players.length, measurements: d.measurements.length, events: d.events.length, evaluations: d.evaluations.length, videos: d.videos.length }
}

/**
 * Tournoi de démonstration (noms et joueurs fictifs) : 4 équipes de 6 avec leurs numéros, observateurs répartis (dont
 * moi : 2 équipes), « vu » de l'équipe d'observateurs (environ 3 joueurs sur 4), quelques avis, des « à revoir » vers un
 * stage à venir, un groupe et la liste générale, et un « à revoir » déjà revu au tournoi.
 */
function buildScouting(players: Player[], now: number) {
  const day = (n: number) => localDay(now + n * 24 * 3600 * 1000)
  const me = scoutId() ?? 'local'
  const T = PREFIX + 'ev-espenon'
  const STAGE = PREFIX + 'ev-stage'
  const teams = [
    { id: 'ta', name: 'HBC Rhône Sud' },
    { id: 'tb', name: 'Entente Drôme-Ardèche' },
    { id: 'tc', name: 'AS Vallée Bleue' },
    { id: 'td', name: 'Handball Collines' },
  ]
  // Joueurs fictifs répartis par club (6 par équipe), numéros de maillot.
  const tPlayers: Record<string, { team: string; num: string }> = {}
  players.forEach((p, i) => (tPlayers[p.id] = { team: teams[i % 4].id, num: String(2 + Math.floor(i / 4) * 3 + (i % 3)) }))
  const names = Object.fromEntries([0, 1, 2].map((i) => [staffId(i), STAFF_NAMES[i]]))
  const events: HBEvent[] = [
    {
      id: T,
      name: 'Tournoi de l’Espenon',
      type: 'tournoi',
      date: day(-3),
      place: 'Salle de l’Espenon',
      playerIds: players.map((p) => p.id),
      teams: [PREFIX + 'staff-1'],
      names,
      tournament: { teams, players: tPlayers, assign: { [me]: ['ta', 'tb'], [staffId(0)]: ['tc'], [staffId(1)]: ['td'], [staffId(2)]: ['tb'] } },
      updatedAt: now,
    },
    // Stage à venir, toute la liste du tournoi convoquée : « Jusqu'au prochain stage » (période d'un objectif, src/period.ts).
    { id: STAGE, name: 'Stage de Toussaint', type: 'entrainement', date: day(14), place: 'Valence', playerIds: players.map((p) => p.id), names, updatedAt: now },
  ]
  // « Vu » : chaque observateur du staff voit surtout ses équipes, un peu les autres ; moi, quelques joueurs.
  const ago = (h: number) => new Date(now - h * 3600 * 1000).toISOString()
  const seen: Seen[] = []
  const assign = events[0].tournament!.assign!
  players.forEach((p, i) => {
    const team = tPlayers[p.id].team
    for (const u of [staffId(0), staffId(1), staffId(2)]) {
      const mine = assign[u]?.includes(team)
      if (rand() < (mine ? 0.6 : 0.1))
        seen.push({ id: `${u}:${T}:${p.id}`, eventId: T, playerId: p.id, at: ago(70 - i), createdBy: u, createdByName: STAFF_NAMES[Number(u.split('-').pop()) - 1], createdAtServer: ago(70 - i), updatedAt: now })
    }
    if (assign[me].includes(team) && rand() < 0.35) seen.push({ id: `${me}:${T}:${p.id}`, eventId: T, playerId: p.id, at: ago(60 - i), updatedAt: now })
  })
  // Quelques avis au tournoi (le joueur compte alors comme vu par l'auteur).
  const evaluations: Evaluation[] = players
    .filter((_, i) => i % 5 === 1)
    .map((p, k) => ({
      id: `${PREFIX}e-espenon-${p.id}`,
      playerId: p.id,
      eventId: T,
      observer: STAFF_NAMES[k % 3],
      observerId: staffId(k % 3),
      createdBy: staffId(k % 3),
      createdByName: STAFF_NAMES[k % 3],
      createdAtServer: ago(66),
      date: day(-3),
      scores: (p.position === 'GB' ? { gb_placement: 4, gb_reflexes: 4 } : { vision: 4, decision: 3, engagement: 4 }) as Record<string, number>,
      minutesObserved: 10,
      strengths: p.position === 'GB' ? 'Très bon placement sur les tirs à 9 m' : 'Excellent sur le premier pas',
      updatedAt: now,
    }))
  // Groupe du staff qui reçoit les joueurs à revoir (sans créateur : visible et modifiable sur l'appareil de démonstration).
  const group: PlayerGroup = { id: PREFIX + 'g-reperes', name: 'Repérés en tournoi', description: 'Joueurs à revoir (démonstration)', playerIds: [players[8].id], updatedAt: now }
  const rw = (n: number, u: number, r: Omit<Rewatch, 'id' | 'updatedAt'>): Rewatch => ({
    id: `${PREFIX}rw-${n}`,
    createdBy: staffId(u),
    createdByName: STAFF_NAMES[u],
    createdAtServer: ago(60 - n),
    updatedAt: now,
    ...r,
  })
  const rewatch: Rewatch[] = [
    rw(1, 2, { playerId: players[4].id, originEventId: T, events: [STAGE], note: 'Gros volume de course, à voir sur un match entier' }),
    rw(2, 0, { playerId: players[4].id, originEventId: T, events: [STAGE], note: 'Bon jeu à deux avec le pivot' }),
    rw(3, 0, { playerId: players[8].id, originEventId: T, groups: [group.id], note: 'Gaucher, à suivre en club' }),
    rw(4, 1, { playerId: players[13].id, originEventId: T, note: 'Revoir en défense' }),
    // Repéré au Tournoi de la Drôme, revu à l'Espenon (vu là-bas) : « revu ✓ ».
    rw(5, 2, { playerId: players[1].id, originEventId: PREFIX + 'ev-3', events: [T], note: 'Lecture du jeu' }),
  ]
  // Repéré au tournoi : vu là-bas par son auteur.
  for (const r of rewatch)
    if (r.originEventId === T && !seen.some((s) => s.id === `${r.createdBy}:${T}:${r.playerId}`))
      seen.push({ id: `${r.createdBy}:${T}:${r.playerId}`, eventId: T, playerId: r.playerId, createdBy: r.createdBy, createdByName: r.createdByName, createdAtServer: ago(62), updatedAt: now })
  if (!seen.some((s) => s.playerId === players[1].id)) seen.push({ id: `${staffId(2)}:${T}:${players[1].id}`, eventId: T, playerId: players[1].id, createdBy: staffId(2), createdByName: STAFF_NAMES[2], createdAtServer: ago(50), updatedAt: now })
  return { events, seen, evaluations, rewatch, groups: [group] }
}

/**
 * Démo chargée avant les niveaux (11/12) : ajoute les niveaux (src/demoLevels.ts) sans tout recharger, une fois, au
 * démarrage du mode essai. Rien si la démo n'est pas là ou a déjà ses groupes Ligue et Comité.
 */
export async function upgradeDemoLevels() {
  const wellness = await db.groups.get(PREFIX + 'g-wellness')
  if (!wellness || wellness.deleted) return
  await applyDemoOrganizers()
  if (await db.groups.get(PREFIX + 'g-ligue')) return
  const now = Date.now()
  const levels = buildDemoLevels(wellness.playerIds, PREFIX, now)
  const players = (await db.players.bulkGet(Object.keys(levels.fiches))).filter((p): p is Player => !!p && !p.poles?.length && !p.selections?.length)
  const france = await db.groups.get(levels.france.id)
  await db.transaction('rw', [db.players, db.groups], async () => {
    await db.players.bulkPut(players.map((p) => ({ ...p, ...levels.fiches[p.id], updatedAt: now })))
    await db.groups.bulkPut(levels.groups)
    if (!france || france.deleted) await db.groups.put(levels.france)
  })
}

/**
 * Organisateurs de la démo (maquette 12 B, 11/12) : structure fictive Fédération → Ligue → Comité, le « Stage de
 * Toussaint » organisé par la Fédération (liseré bleu), un stage Ligue et une détection Comité à venir. Une fois : rien si
 * l'unité de la Fédération de démonstration est déjà là ; jamais sans le stage de la démo.
 */
async function applyDemoOrganizers() {
  const stage = await db.events.get(PREFIX + 'ev-stage')
  if (!stage || stage.deleted || (await db.units.get(PREFIX + 'u-federation'))) return
  const now = Date.now()
  const day = (n: number) => localDay(now + n * 24 * 3600 * 1000)
  const levelIds = (await db.levels.toArray()).filter((l) => !l.deleted).map((l) => l.id)
  const org = buildDemoOrganizers(PREFIX, now, levelIds, day, stage.playerIds ?? [])
  await db.transaction('rw', [db.levels, db.units, db.events], async () => {
    await db.levels.bulkPut(org.levels)
    await db.units.bulkPut(org.units)
    await db.events.put({ ...stage, organizerUnitId: org.stageUnitId, organizerName: org.units[0].name, updatedAt: now })
    await db.events.bulkPut(org.events)
  })
}

export async function clearDemo() {
  const isDemo = (x: { id: string }) => x.id.startsWith(PREFIX)
  clearDemoSelfEvals()
  clearDemoGoals()
  clearDemoWellness()
  clearDemoLamp()
  // Modèles d'objectifs de la démo (jamais ceux qu'un administrateur a enregistrés).
  const tpl = await db.config.get(GOAL_TEMPLATES_KEY)
  if (tpl && isDemoTemplatesValue(tpl.value)) await db.config.delete(GOAL_TEMPLATES_KEY)
  await db.transaction('rw', [db.players, db.measurements, db.events, db.evaluations, db.teams, db.videos, db.rewatch, db.groups, db.seen, db.outbox, db.units, db.levels], async () => {
    // Structure de la démo (organisateurs des événements, applyDemoOrganizers) : unités et niveaux « demo-… » seulement.
    for (const t of [db.players, db.measurements, db.events, db.evaluations, db.teams, db.videos, db.rewatch, db.groups, db.units, db.levels] as const) {
      const ids = (await t.toArray()).filter(isDemo).map((x) => x.id)
      await t.bulkDelete(ids)
    }
    // « Vu » : identifiant « <compte>:<événement>:<joueur> » ; ceux d'un événement de démonstration.
    const seen = (await db.seen.toArray()).filter((s) => s.eventId.startsWith(PREFIX)).map((s) => s.id)
    await db.seen.bulkDelete(seen)
    await db.outbox.filter((o) => o.rowId.startsWith(PREFIX) || seen.includes(o.rowId)).delete()
  })
}
