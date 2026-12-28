// Test de l'onglet « Matchs » de la fiche joueur et des « Matchs filmés » tirés des événements (src/playerMatchStats.ts,
// maquette 61) : sens des actions de la feuille (but, tir non marqué, 7 m, arrêt), score de son équipe d'abord, V / N / D,
// un match importé deux fois compté une fois, archivés comptés, supprimés ignorés, tuiles de saison, % au tir glissant,
// début de saison → maintenant, rangs dans le club et dans la poule (gardiens aux arrêts), ▶ seulement avec une vidéo
// calée, matchs filmés (temps vidéo du calage, score avant l'action). Données FICTIVES.
//
//   npx jiti tools/test-stats-matchs.ts
import assert from 'node:assert/strict'
import { actionKeys, sheetMoments, type MatchSheet, type StoredAction, type StoredPlayer } from '../src/matchSheet'
import {
  countStats,
  filmedCounts,
  filmedFromEvent,
  filmedFromEvents,
  isKeeper,
  matchVideo,
  ordinal,
  pctText,
  perMatchText,
  playerMatchLines,
  poolRanks,
  rollingMean,
  rollingPct,
  sheetEvents,
  startVsNow,
  totals,
  type SheetEvent,
  type VideoLink,
} from '../src/playerMatchStats'
import { momentKind } from '../src/actionFilter'
import { buildDemoMatches, DEMO_COMPETITION } from '../src/demoMatches'
import { momentsFor, summary } from '../src/filmedMatches'

const A = 'HBC Rhône Sud'
const B = 'AS Vallée Bleue'
const C = 'Handball Collines'

// Joueurs : 0 = p-ail (Rhône Sud, n° 9), 1 = p-gb (Rhône Sud, gardien n° 1), 2 = p-adv (en face, n° 7), 3 = gardien d'en face
const players = (homeIsA: boolean, other = B): { players: StoredPlayer[]; home: string; away: string } => ({
  home: homeIsA ? A : other,
  away: homeIsA ? other : A,
  players: [
    { side: homeIsA ? 'home' : 'away', num: '9', playerId: 'p-ail' },
    { side: homeIsA ? 'home' : 'away', num: '1', playerId: 'p-gb', gk: true },
    { side: homeIsA ? 'away' : 'home', num: '7', playerId: other === B ? 'p-adv' : 'p-adv2' },
    { side: homeIsA ? 'away' : 'home', num: '12', playerId: other === B ? 'p-gb-adv' : undefined, gk: true },
    // Joueur sans fiche : jamais compté dans les rangs.
    { side: homeIsA ? 'away' : 'home', num: '22' },
  ],
})

const act = (t: number, s: [number, number], k: StoredAction['k'], pl?: number, side?: 'home' | 'away'): StoredAction => ({ t, p: t < 1500 ? 1 : 2, s, k, ...(pl !== undefined ? { pl } : {}), ...(side ? { side } : {}) })

function sheet(o: { homeIsA: boolean; other?: string; actions: StoredAction[]; score?: [number, number]; code?: string; comp?: string; sync?: MatchSheet['sync'] }): MatchSheet {
  const p = players(o.homeIsA, o.other)
  return { v: 1, code: o.code, competition: o.comp ?? 'U18 M · Poule fictive', home: p.home, away: p.away, score: o.score, halfMin: 25, players: p.players, actions: o.actions, importedAt: '2026-12-01T00:00:00Z', ...(o.sync ? { sync: o.sync } : {}) }
}

// ---------- Sens des actions ----------
const st = countStats([{ k: 'but' }, { k: 'but7' }, { k: 'tir' }, { k: 'tir7' }, { k: 'arret' }, { k: 'arret7' }, { k: '2mn' }, { k: 'avert' }, { k: 'tm' }])
assert.deepEqual(st, { buts: 2, tirs: 4, sept: 1, tirs7: 2, deux: 1, avert: 1, disq: 0, arrets: 2 })

// ---------- Matchs ----------
// M1 (13/09) : Rhône Sud reçoit Vallée Bleue, gagne 3-2. Ailier : 2 buts (dont 1 à 7 m) sur 3 tirs, 1 × 2′.
const m1 = sheet({
  homeIsA: true,
  code: 'FICTIF01',
  score: [3, 2],
  actions: [
    act(60, [1, 0], 'but', 0, 'home'),
    act(120, [1, 0], 'tir', 0, 'home'),
    act(200, [1, 0], 'arret', 3, 'away'),
    act(300, [1, 1], 'but', 2, 'away'),
    act(400, [2, 1], 'but7', 0, 'home'),
    act(500, [2, 1], '2mn', 0, 'home'),
    act(1600, [2, 1], 'arret', 1, 'home'),
    act(1700, [2, 2], 'but', 2, 'away'),
    act(1800, [3, 2], 'but', 4, 'home'),
  ],
})
// M2 (27/09) : à l'extérieur chez Vallée Bleue, 4-4 (nul). Ailier : 1 but sur 2 tirs.
const m2 = sheet({
  homeIsA: false,
  code: 'FICTIF02',
  score: [4, 4],
  actions: [act(100, [0, 1], 'but', 0, 'away'), act(200, [0, 1], 'tir7', 0, 'away'), act(300, [1, 1], 'but', 2, 'home'), act(400, [1, 1], 'arret', 1, 'away'), act(410, [1, 1], 'arret7', 1, 'away')],
})
// M3 (11/10) : Collines reçoit Rhône Sud, gagne 30-25 (défaite). Ailier : 0 but sur 1 tir. Pas de score sur la feuille :
// celui de la dernière action.
const m3 = sheet({ homeIsA: false, other: C, code: 'FICTIF03', actions: [act(100, [1, 0], 'but', 2, 'home'), act(200, [1, 0], 'tir', 0, 'away'), act(3000, [30, 25], 'but', 2, 'home')] })
// M4 (18/10) : match de la poule sans Rhône Sud (archivé) : compte pour les rangs de la poule.
const m4: MatchSheet = {
  v: 1,
  code: 'FICTIF04',
  competition: 'U18 M · Poule fictive',
  home: B,
  away: C,
  halfMin: 25,
  players: [
    { side: 'home', num: '7', playerId: 'p-adv' },
    { side: 'away', num: '7', playerId: 'p-adv2' },
  ],
  actions: [act(100, [1, 0], 'but', 0, 'home'), act(200, [2, 0], 'but', 0, 'home'), act(300, [3, 0], 'but', 0, 'home'), act(400, [3, 1], 'but', 1, 'away')],
  importedAt: '2026-12-01T00:00:00Z',
}
// Autre compétition (amical) : pas dans la poule.
const amical = sheet({ homeIsA: true, code: 'FICTIF09', comp: 'Amical fictif', score: [1, 0], actions: [act(100, [1, 0], 'but', 0, 'home')] })

const events: SheetEvent[] = [
  { id: 'ev-1', date: '2026-09-13', matchSheet: m1, updatedAt: 1 },
  { id: 'ev-2', date: '2026-09-27', matchSheet: m2, updatedAt: 1 },
  // Le même match importé une 2e fois (plus récent) : une seule ligne.
  { id: 'ev-2bis', date: '2026-09-27', matchSheet: m2, updatedAt: 5 },
  { id: 'ev-3', date: '2026-10-11', matchSheet: m3, updatedAt: 1 },
  { id: 'ev-4', date: '2026-10-18', matchSheet: m4, archived: true, updatedAt: 1 },
  { id: 'ev-9', date: '2026-08-30', matchSheet: amical, updatedAt: 1 },
  // Supprimé : ignoré.
  { id: 'ev-x', date: '2026-10-25', matchSheet: { ...m1, code: 'FICTIF0X' }, deleted: true },
  // Sans feuille : ignoré.
  { id: 'ev-y', date: '2026-10-26' },
]

assert.equal(sheetEvents(events).length, 5)
assert.equal(sheetEvents(events).find((e) => e.matchSheet!.code === 'FICTIF02')!.id, 'ev-2bis')

const lines = playerMatchLines(events, [], 'p-ail')
assert.deepEqual(
  lines.map((l) => l.eventId),
  ['ev-9', 'ev-1', 'ev-2bis', 'ev-3'],
)
const [l9, l1, l2, l3] = lines
assert.equal(l1.home, true)
assert.equal(l1.opponent, B)
assert.equal(l1.team, A)
assert.deepEqual(l1.score, [3, 2])
assert.equal(l1.result, 'V')
assert.equal(l1.buts, 2)
assert.equal(l1.tirs, 3)
assert.equal(l1.sept, 1)
assert.equal(l1.deux, 1)
assert.equal(l1.num, '9')
assert.equal(l1.gk, false)
assert.equal(l1.filmed, false)
// À l'extérieur : score de son équipe d'abord.
assert.equal(l2.home, false)
assert.deepEqual(l2.score, [4, 4])
assert.equal(l2.result, 'N')
assert.equal(l2.buts, 1)
assert.equal(l2.tirs, 2)
assert.equal(l2.tirs7, 1)
// Score de la dernière action, retourné : 25-30, défaite.
assert.deepEqual(l3.score, [25, 30])
assert.equal(l3.result, 'D')
assert.equal(l3.opponent, C)
assert.equal(l9.competition, 'Amical fictif')

// Gardien
const gl = playerMatchLines(events, [], 'p-gb')
assert.equal(gl.length, 4)
assert.equal(isKeeper(gl), true)
assert.equal(isKeeper(lines), false)
assert.equal(gl.find((l) => l.eventId === 'ev-1')!.arrets, 1)
assert.equal(gl.find((l) => l.eventId === 'ev-2bis')!.arrets, 2)

// Fiche fondue : l'ancienne fiche reliée sur la feuille compte pour l'actuelle.
assert.equal(playerMatchLines(events, [], 'p-nouvelle', (id) => (id === 'p-ail' ? 'p-nouvelle' : id)).length, 4)

// ---------- Tuiles de saison ----------
const t = totals(lines)
assert.equal(t.matchs, 4)
assert.equal(t.buts, 4)
assert.equal(t.tirs, 7)
assert.equal(pctText(t.pct), '57 %')
assert.equal(perMatchText(t.butsParMatch), '1')
assert.equal(perMatchText(2 / 3), '0,7')
assert.equal(pctText(undefined), '–')
assert.equal(perMatchText(undefined), '–')
assert.equal(totals([]).pct, undefined)

// ---------- Suivi ----------
// % au tir sur les 3 derniers matchs : 1/1, 3/4, 4/6, 3/6
assert.deepEqual(
  rollingPct(lines).map((p) => (p === undefined ? p : Math.round(p * 100))),
  [100, 75, 67, 50],
)
assert.deepEqual(rollingPct([{ buts: 0, tirs: 0 }]), [undefined])
assert.deepEqual(rollingMean([3, 1, 2, 6]), [3, 2, 2, 3])
const sv = startVsNow(lines)!
assert.equal(sv.k, 2)
assert.equal(sv.start.buts, 3)
assert.equal(sv.now.buts, 1)
assert.equal(sv.start.deux, 1)
assert.equal(startVsNow(lines.slice(0, 1)), undefined)
assert.equal(startVsNow([...lines, ...lines, ...lines])!.k, 3)

// ---------- Rangs dans la poule ----------
// Poule fictive (amical exclu) : p-ail 3 buts, p-adv 2 (M1) + 1 (M2) + 3 (M4) = 6, p-adv2 2 (M3) + 1 (M4) = 3, gardiens à part.
const r = poolRanks(events, 'p-ail')!
assert.equal(r.competition, 'U18 M · Poule fictive')
assert.equal(r.by, 'buts')
assert.deepEqual(r.pool, { rank: 2, of: 3, tie: true, value: 3 })
assert.deepEqual(r.club, { rank: 1, of: 1, tie: false, value: 3 })
// Club de la fiche plutôt que l'équipe écrite : p-adv2 mis dans le même club.
const r2 = poolRanks(events, 'p-ail', { clubOf: (id) => (id === 'p-ail' || id === 'p-adv2' ? 'Rhône Sud' : 'Autre') })!
assert.deepEqual(r2.club, { rank: 1, of: 2, tie: true, value: 3 })
// Gardien : aux arrêts, parmi les gardiens seulement.
const rg = poolRanks(events, 'p-gb')!
assert.equal(rg.by, 'arrets')
assert.deepEqual(rg.pool, { rank: 1, of: 2, tie: false, value: 3 })
assert.equal(poolRanks(events, 'personne'), undefined)
assert.equal(ordinal(1), '1er')
assert.equal(ordinal(1, true), '1re')
assert.equal(ordinal(3), '3e')

// ---------- Vidéo calée, matchs filmés ----------
const videos: VideoLink[] = [{ id: 'v-1', targetKind: 'event', targetId: 'ev-1', url: 'https://www.youtube.com/watch?v=FICTIF00001' }]
const synced: SheetEvent = { id: 'ev-1', date: '2026-09-13', matchSheet: { ...m1, sync: { videoId: 'v-1', url: videos[0].url, marks: { s1: 100 } } } }
assert.deepEqual(matchVideo(synced, videos), { id: 'v-1', url: videos[0].url })
// Calage sans repère : pas de vidéo.
assert.equal(matchVideo({ ...synced, matchSheet: { ...m1, sync: { videoId: 'v-1', marks: {} } } }, videos), undefined)
// Lien retiré : pas de vidéo (même si l'adresse est gardée avec le calage).
assert.equal(matchVideo(synced, [{ ...videos[0], deleted: true }]), undefined)
// Lien vidéo pas (encore) sur l'appareil : l'adresse du calage.
assert.deepEqual(matchVideo(synced, []), { id: undefined, url: videos[0].url })

const fm = filmedFromEvent(synced, videos, 'p-ail')!
assert.equal(fm.code, 'ev-1')
assert.deepEqual(fm.equipes, { R: A, V: B })
assert.equal(fm.cote, 'R')
assert.equal(fm.numero, 9)
assert.deepEqual(fm.score, [3, 2])
// Ses 4 actions (2 buts, 1 tir, 1 × 2′) ; le premier but à 60 s de jeu = 160 s de vidéo (coup d'envoi à 100 s).
assert.equal(fm.actions.length, 4)
assert.deepEqual(fm.actions[0], { instant: 160, debut: 152, fin: 164, temps: 60, type: 'but', role: 'buteur', scoreAvant: [0, 0], equipe: 'R' })
assert.equal(fm.actions[2].type, '7m')
assert.equal(fm.actions[2].role, 'buteur')
assert.deepEqual(fm.actions[2].scoreAvant, [1, 1])
assert.equal(summary(fm), '2 buts sur 3 tirs')
// Notes du lecteur : rangées sous la bonne pastille (BUT, TIR, 2 MIN).
assert.deepEqual(
  momentsFor(fm).map((m) => momentKind(m)),
  ['but', 'tir', 'but7', '2mn'],
)
// Action absente de la vidéo (sync.skip : filmé après le coup d'envoi) : ni passage à lire, ni encart ; toujours comptée.
{
  const key = actionKeys(m1.actions)[m1.actions.findIndex((a) => a.t === 60)]
  const cut: SheetEvent = { ...synced, matchSheet: { ...synced.matchSheet!, sync: { ...synced.matchSheet!.sync!, skip: { [key]: 1 } } } }
  const full = filmedFromEvent(synced, videos, 'p-ail', undefined, () => 'X')!
  const f2 = filmedFromEvent(cut, videos, 'p-ail', undefined, () => 'X')!
  assert.equal(f2.actions.length, full.actions.length - 1)
  assert.ok(!f2.actions.some((a) => a.temps === 60))
  assert.equal(f2.deroule!.length, full.deroule!.length - 1)
  // Écran vidéo de l'événement : même règle.
  const v1 = { id: 'v-1', url: videos[0].url }
  assert.equal(sheetMoments(cut.matchSheet!, v1).length, sheetMoments(synced.matchSheet!, v1).length - 1)
  assert.deepEqual(playerMatchLines([cut], videos, 'p-ail')[0].stats, playerMatchLines([synced], videos, 'p-ail')[0].stats)
}
// Le gardien : ses arrêts.
const fg = filmedFromEvent(synced, videos, 'p-gb')!
assert.deepEqual(
  fg.actions.map((a) => a.type),
  ['arret'],
)
// Pas relié, ou pas calé : rien.
assert.equal(filmedFromEvent(synced, videos, 'personne'), undefined)
assert.equal(filmedFromEvent(events[0], videos, 'p-ail'), undefined)
// ▶ sur la ligne du match calé.
const withVideo = playerMatchLines([synced, ...events.slice(1)], videos, 'p-ail')
assert.equal(withVideo.find((l) => l.eventId === 'ev-1')!.filmed, true)
assert.equal(withVideo.find((l) => l.eventId === 'ev-3')!.filmed, false)
assert.equal(filmedFromEvents([synced, ...events.slice(1)], videos, 'p-ail').length, 1)
// Pictogramme « vidéos » de la liste : les mêmes matchs, comptés par fiche (17/12) ; rien sans vidéo calée.
const fc = filmedCounts([synced, ...events.slice(1)], videos)
assert.equal(fc.get('p-ail'), 1)
assert.equal(filmedCounts(events, videos).get('p-ail'), undefined)
assert.equal(filmedCounts([synced], videos, (id) => (id === 'p-ail' ? 'p-neuf' : id)).get('p-neuf'), 1)

// ---------- Poule fictive de la démonstration (src/demoMatches.ts) ----------
const CLUBS = [A, 'Entente Fictive', B, C]
const POS = ['GB', 'AG', 'AD', 'ARG', 'DC', 'PIV'] as const
const demoPlayers = CLUBS.flatMap((club, c) => POS.map((position, k) => ({ id: `demo-p-${c}-${k}`, club: c === 3 && k === 0 ? undefined : club, position })))
const demo = buildDemoMatches(demoPlayers, CLUBS, 'https://exemple.invalid/essai.mp4', 0)
assert.equal(demo.events.length, 12)
assert.equal(demo.events.filter((e) => e.archived).length, 6)
assert.equal(demo.videos.length, 3)
assert.ok(demo.events.every((e) => e.id.startsWith('demo-') && e.matchSheet!.competition === DEMO_COMPETITION))
assert.ok(demo.videos.every((v) => v.id.startsWith('demo-') && v.targetKind === 'event'))
// Score final = score de la dernière action ; mêmes données à chaque chargement.
for (const e of demo.events) assert.deepEqual(e.matchSheet!.score, e.matchSheet!.actions.at(-1)!.s)
assert.deepEqual(buildDemoMatches(demoPlayers, CLUBS, 'https://exemple.invalid/essai.mp4', 0).events[4].matchSheet!.actions, demo.events[4].matchSheet!.actions)
const dl = playerMatchLines(demo.events, demo.videos, 'demo-p-0-1')
assert.equal(dl.length, 6)
assert.equal(dl.filter((l) => l.filmed).length, 3)
assert.ok(dl.slice(-3).every((l) => l.filmed))
assert.ok(totals(dl).tirs > totals(dl).buts && totals(dl).buts > 0)
const dg = playerMatchLines(demo.events, demo.videos, 'demo-p-0-0')
assert.equal(isKeeper(dg), true)
assert.ok(totals(dg).arrets > 0)
assert.equal(poolRanks(demo.events, 'demo-p-0-1')!.pool!.of, 20)
const dfm = filmedFromEvents(demo.events, demo.videos, 'demo-p-0-1')
assert.equal(dfm.length, 3)
// Actions placées dans la vidéo d'essai (3 minutes).
assert.ok(dfm.every((m) => m.actions.length > 0 && m.actions.every((x) => x.instant >= 0 && x.instant <= 178)))

console.log('test-stats-matchs : OK')
