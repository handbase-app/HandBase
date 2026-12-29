// Test de l'encart de l'action en cours (maquette 76) : npx jiti tools/test-encart-actions.ts
import { APRES, AVANT, derouleOf, encartAt, nomCourt, type Encart } from '../src/actionEncart'
import { toStored, type MatchSheet } from '../src/matchSheet'
import { filmedFromEvent, matchLineOf } from '../src/playerMatchStats'

let fail = 0
const eq = (what: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    fail++
    console.error(`ÉCHEC ${what} : ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`)
  }
}

eq('nom court', nomCourt('Hugo', 'martin'), 'Hugo M.')
eq('nom court sans nom', nomCourt('Hugo', ''), 'Hugo')
eq('nom court vide', nomCourt(' ', ''), undefined)

const es: Encart[] = [
  { instant: 100, texte: 'But', teinte: 'but' },
  { instant: 102, texte: 'Arrêt', teinte: 'arret' },
  { instant: 200, texte: 'Tir', teinte: 'tir' },
]
eq('avant la fenêtre', encartAt(es, 100 - AVANT - 0.1), undefined)
eq('1 s avant', encartAt(es, 99)?.texte, 'But')
eq('la plus récente', encartAt(es, 102.5)?.texte, 'Arrêt')
eq('3 s après', encartAt(es, 102 + APRES)?.texte, 'Arrêt')
eq('effacé ensuite', encartAt(es, 106), undefined)
eq('sans temps', encartAt(es, undefined), undefined)

// Feuille : Lorgues (visiteur) contre le joueur de la fiche (recevant, n° 9 relié).
const ms: Pick<MatchSheet, 'actions' | 'players' | 'home' | 'away'> = {
  home: 'Saint-Raphaël',
  away: 'Lorgues',
  players: [
    { side: 'home', num: '9', playerId: 'p-hugo' },
    { side: 'away', num: '7', playerId: 'p-leo' },
    { side: 'away', num: '11' },
  ],
  actions: [
    { t: 125, p: 1, s: [1, 0], k: 'but', side: 'home', pl: 0 },
    { t: 2270, p: 2, s: [18, 17], k: '2mn', side: 'away', pl: 1 },
    { t: 2400, p: 2, s: [18, 18], k: 'but7', side: 'away', pl: 2 },
    { t: 2500, p: 2, s: [18, 18], k: 'tm', side: 'away' },
    { t: 2600, p: 2, s: [18, 18], k: 'autre', side: 'away', pl: 2, l: 'Commotion' },
    { t: 2700, p: 2, s: [18, 18], k: 'tir', side: 'home', pl: 0 },
  ],
}
const names: Record<string, string> = { 'p-hugo': 'Hugo M.', 'p-leo': 'Léo R.' }
const instants = [300, 2600, 2750, 2860, 2960, undefined]
const d = derouleOf(ms, (i) => instants[i], 'home', (id) => names[id])
eq('déroulé : lignes gardées', d.map((e) => e.texte), ['But', '2 minutes', 'But 7 m', 'Temps mort'])
eq('son but', d[0], { instant: 300, texte: 'But', qui: 'Hugo M.', minute: 3, score: '1–0', teinte: 'but' })
eq('adversaire avec club', d[1], { instant: 2600, texte: '2 minutes', qui: 'Léo R.', club: 'Lorgues', minute: 38, score: '18–17', teinte: 'sanction' })
eq('sans fiche : numéro', d[2].qui, 'n° 11')
eq('temps mort : équipe', [d[3].qui, d[3].club], [undefined, 'Lorgues'])

// Actions pointées dans Studio (maquette 99, idée B) : deuxième ligne, actions absentes de la feuille, tir et arrêt réunis.
const ms2: MatchSheet = {
  v: 1,
  halfMin: 30,
  importedAt: '',
  home: 'Saint-Raphaël',
  away: 'Lorgues',
  players: [...ms.players, { side: 'home', num: '16', playerId: 'p-sacha', gk: true }, { side: 'home', num: '4', playerId: 'p-adam' }],
  actions: [
    { t: 60, p: 1, s: [1, 0], k: 'but', side: 'home', pl: 0 },
    { t: 200, p: 1, s: [1, 0], k: 'tir', side: 'away', pl: 1 },
    { t: 202, p: 1, s: [1, 0], k: 'arret', side: 'home', pl: 3 },
    { t: 300, p: 1, s: [1, 0], k: 'tir', side: 'away', pl: 2 },
    { t: 301, p: 1, s: [1, 0], k: 'arret', side: 'home', pl: 3 },
    { t: 400, p: 1, s: [1, 1], k: 'but', side: 'away', pl: 2 },
  ],
  sync: {
    url: 'https://exemple.fr/v.mp4',
    marks: { s1: 0 },
    studio: {
      a: [
        { v: 330.4, t: 330, k: 'defense', s: 'int', e: 'home', n: 9 },
        { v: 310, t: 310, k: 'perte', s: 'marcher', e: 'away', n: 7 },
        { v: 350, t: 350, k: 'perte', e: 'home' },
        { v: 360, t: 360, k: 'type_futur', e: 'home', n: 9 },
      ],
      d: { '1:60:1-0:but:0': { p: 4, z: '9m_c' }, '1:200:1-0:tir:0': { z: 'aile_g' }, '1:300:1-0:tir:0': { r: 'pot' }, '1:400:1-1:but:0': { p: 99, z: 'ca' } },
    },
  },
}
Object.assign(names, { 'p-sacha': 'Sacha P.', 'p-adam': 'Adam B.' })
const nom = (id: string) => names[id]
const d2 = derouleOf(ms2, (i) => ms2.actions[i].t, 'home', nom)
eq('déroulé avec Studio', d2.map((e) => [e.texte, e.qui, e.club, e.plus].filter(Boolean).join(' | ')), [
  'But | Hugo M. | Passe d’Adam B. · tir à 9 m',
  'Tir | Léo R. | Lorgues | Arrêté par Sacha P. · aile gauche',
  'Tir | n° 11 | Lorgues | Sur le poteau',
  'Arrêt | Sacha P.',
  'Marcher | Léo R. | Lorgues',
  'Interception | Hugo M.',
  'Possession perdue | Saint-Raphaël',
  'But | n° 11 | Lorgues | Contre-attaque',
])
eq('action pointée : minute, pas de score', d2[5], { instant: 330, texte: 'Interception', qui: 'Hugo M.', minute: 6, teinte: 'defense' })

const ev = { id: 'ev1', date: '2026-11-28', matchSheet: ms2 }
const de = (id: string, avecNoms = true) => filmedFromEvent(ev, [], id, undefined, avecNoms ? nom : undefined)!.actions
eq('ses passages : but et interception', de('p-hugo').map((a) => [a.type, a.sous, a.plus]), [['but', undefined, 'Passe d’Adam B. · tir à 9 m'], ['defense', 'int', undefined]])
eq('passeur', de('p-adam').map((a) => [a.type, a.role, a.instant, a.plus]), [['passe_decisive', 'passeur', 60, 'But de Hugo M.']])
eq('gardien : ses deux arrêts', de('p-sacha').map((a) => [a.type, a.plus]), [['arret', 'Tir de Léo R. · aile gauche'], ['arret', undefined]])
eq('adversaire', de('p-leo').map((a) => a.type), ['tir', 'perte'])
eq('sans noms : pas de deuxième ligne', de('p-hugo', false).map((a) => a.plus), [undefined, undefined])
eq('chiffres du match : ceux de la feuille', matchLineOf(ev, [], 'p-hugo')?.tirs, 1)
eq('réimport de la feuille : gardées', toStored({ home: '', away: '', roster: [], actions: [], warnings: [] }, [], ms2).sync?.studio, ms2.sync!.studio)

if (fail) {
  console.error(`test-encart-actions : ${fail} échec(s)`)
  process.exit(1)
}
console.log('test-encart-actions : OK')
