// Test de l'encart de l'action en cours (maquette 76) : npx jiti tools/test-encart-actions.ts
import { APRES, AVANT, derouleOf, encartAt, nomCourt, type Encart } from '../src/actionEncart'
import type { MatchSheet } from '../src/matchSheet'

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

if (fail) {
  console.error(`test-encart-actions : ${fail} échec(s)`)
  process.exit(1)
}
console.log('test-encart-actions : OK')
