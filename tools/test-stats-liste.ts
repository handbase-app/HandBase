// Test des stats de match dans la liste des joueurs (maquette 72, décisions de Geoffroy du 18/12, A à I) :
// src/matchConditions.ts (matchs de chaque fiche, période, valeur, condition, chiffre de la carte), et leur place dans la
// recette (src/recipe.ts : relecture de la réponse du modèle, filtre, tri, pastilles, retrait) et dans la liste
// (src/playerQuery.ts : fusion d'une phrase, clés des filtres). Données FICTIVES.
//
//   npx jiti tools/test-stats-liste.ts
import assert from 'node:assert/strict'
import type { MatchSheet, StoredAction, StoredPlayer } from '../src/matchSheet'
import type { SheetEvent } from '../src/playerMatchStats'
import {
  cleanMatchRules,
  matchFigure,
  matchOk,
  matchRowsByPlayer,
  matchStatOfWord,
  matchValue,
  ruleText,
  spanRows,
  type MatchRow,
} from '../src/matchConditions'
import { addMatchRule, buildQuestionSchema, checkQuantities, removeMatchRule, cleanRecipe, decodeRecipe, encodeRecipe, interpretRecipe, recipeChips, removeChip, runRecipe, type Names, type QData, type QPlayer, type QuestionContext, type Recipe } from '../src/recipe'
import { activeKeys, buildPlayersIndex, EMPTY_QUERY, keysForModel, listRecipe, mergeQuery, removeKeys, selectPlayers } from '../src/playerQuery'

import { POSITIONS } from '../src/db'

const TODAY = '2026-12-18'
const A = 'HBC Fictif'
const B = 'AS Exemple'

// ---------- Feuilles fictives ----------
// Lignes : 0 = p-ail (A, n° 9), 1 = p-gb (A, gardien), 2 = p-gb2 (A, 2e gardien), 3 = p-adv (B), 4 = gardien de B sans fiche
const sp = (side: 'home' | 'away', num: string, playerId?: string, gk?: boolean): StoredPlayer => ({ side, num, ...(playerId ? { playerId } : {}), ...(gk ? { gk } : {}) })
const act = (k: StoredAction['k'], pl: number, side: 'home' | 'away', t = 100): StoredAction => ({ t, p: 1, s: [0, 0], k, pl, side })
const many = (n: number, k: StoredAction['k'], pl: number, side: 'home' | 'away') => Array.from({ length: n }, (_, i) => act(k, pl, side, 100 + i))

function ev(id: string, date: string, o: { ail?: [number, number]; gb?: number; gb2?: number; adv?: number; score: [number, number]; withGb2?: boolean; deleted?: boolean }): SheetEvent {
  const players: StoredPlayer[] = [sp('home', '9', 'p-ail'), sp('home', '1', 'p-gb', true), sp('home', '16', o.withGb2 ? 'p-gb2' : undefined, true), sp('away', '7', 'p-adv'), sp('away', '12', undefined, true)]
  const actions: StoredAction[] = [
    ...(o.ail ? [...many(o.ail[0], 'but', 0, 'home'), ...many(o.ail[1] - o.ail[0], 'tir', 0, 'home')] : []),
    ...many(o.gb ?? 0, 'arret', 1, 'home'),
    ...many(o.gb2 ?? 0, 'arret', 2, 'home'),
    ...many(o.adv ?? 0, 'but', 3, 'away'),
    act('arret', 4, 'away'),
  ]
  const ms: MatchSheet = { v: 1, code: `FICTIF${id}`, competition: 'U18 M · Poule fictive', home: A, away: B, score: o.score, halfMin: 30, players, actions, importedAt: '2026-12-01T00:00:00Z' }
  return { id, date, matchSheet: ms, ...(o.deleted ? { deleted: true } : {}) }
}

const events: SheetEvent[] = [
  // Saison passée : pas dans « saison », mais dans « derniers matchs ».
  ev('e0', '2026-06-10', { ail: [4, 6], gb: 10, score: [25, 20], adv: 3 }),
  ev('e1', '2026-11-28', { ail: [5, 7], gb: 12, score: [30, 24], adv: 6 }),
  // Deux gardiens avec des arrêts : pas compté dans l'estimation du % d'arrêts (E).
  ev('e2', '2026-12-05', { ail: [9, 12], gb: 8, gb2: 4, withGb2: true, score: [28, 26], adv: 9 }),
  ev('e3', '2026-12-13', { ail: [13, 16], gb: 14, score: [32, 21], adv: 5 }),
  // Supprimé : jamais compté.
  ev('e4', '2026-12-14', { ail: [20, 20], score: [40, 10] }),
  // Le même match importé deux fois (même code) : compté une fois.
  { ...ev('e3', '2026-12-13', { ail: [13, 16], gb: 14, score: [32, 21], adv: 5 }), id: 'e3bis', updatedAt: 1 },
]
events[4].deleted = true

const rows = matchRowsByPlayer(events)
const ail = rows.get('p-ail')!
assert.equal(ail.length, 4, 'e0, e1, e2, e3 (supprimé et doublon écartés)')
assert.deepEqual(
  ail.map((r) => r.date),
  ['2026-06-10', '2026-11-28', '2026-12-05', '2026-12-13'],
  'du plus ancien au plus récent',
)
assert.equal(ail[3].opponent, B)
assert.equal(ail[3].buts, 13)
assert.equal(ail[3].tirs, 16)
const gb = rows.get('p-gb')!
assert.deepEqual(
  gb.map((r) => [r.arrets, r.encaisses, r.soloGk]),
  [
    [10, 20, true],
    [12, 24, true],
    [8, 26, false],
    [14, 21, true],
  ],
)
assert.ok(!rows.has('p-sans'), 'sans feuille : aucune ligne')

// ---------- Période (A, B, F) ----------
assert.deepEqual(
  spanRows(ail, { kind: 'last', n: 1 }, TODAY).map((r) => r.eventId),
  ['e3bis'],
  'A : son dernier match (la copie la plus récente du doublon)',
)
assert.equal(spanRows(ail, { kind: 'last', n: 3 }, TODAY).length, 3)
assert.equal(spanRows(ail, { kind: 'season' }, TODAY).length, 3, 'B : depuis le 1er septembre')
assert.equal(spanRows(ail, { kind: 'since', since: '2026-12-01' }, TODAY).length, 2)
assert.equal(spanRows(ail, { kind: 'last', n: 1 }, '2026-12-01')[0].date, '2026-11-28', 'jamais un match après aujourd’hui')

// ---------- Valeurs ----------
const v = (stat: Parameters<typeof matchValue>[1]['stat'], span: Parameters<typeof matchValue>[1]['span'], minTirs?: number, r: MatchRow[] = ail) => matchValue(r, { stat, span, minTirs }, TODAY).value
assert.equal(v('buts', { kind: 'last', n: 1 }), 13)
assert.equal(v('buts', { kind: 'last', n: 3 }), 27)
assert.equal(v('buts', { kind: 'season' }), 27)
assert.equal(v('matchs', { kind: 'season' }), 3)
// D : % au tir à partir de 10 tirs (16 tirs au dernier match : 81 %) ; moins de tirs : pas de valeur.
assert.equal(Math.round(v('pct', { kind: 'last', n: 1 })!), 81)
assert.equal(v('pct', { kind: 'last', n: 1 }, 20), undefined, 'seuil de tirs réglable')
assert.equal(Math.round(v('pct', { kind: 'last', n: 1 }, 0)!), 81)
assert.equal(v('pct', { kind: 'since', since: '2026-11-20' }, 10), (100 * 27) / 35)
// E : % d'arrêts estimé sur les matchs où il est le seul gardien avec des arrêts (e1, e3 cette saison).
assert.equal(v('pctArrets', { kind: 'season' }, undefined, gb), (100 * 26) / (26 + 45))
assert.equal(v('arrets', { kind: 'season' }, undefined, gb), 34)
// 2e gardien jamais seul : pas d'estimation.
assert.equal(v('pctArrets', { kind: 'season' }, undefined, rows.get('p-gb2')!), undefined)
// I : sans feuille, pas de valeur (même « matchs joués »).
assert.equal(matchValue(undefined, { stat: 'matchs', span: { kind: 'season' } }, TODAY).value, undefined)
assert.equal(matchValue(ail, { stat: 'matchs', span: { kind: 'since', since: '2026-12-15' } }, TODAY).value, 0, 'avec des feuilles : 0 match')

// C : ≥ garde le seuil ; % comparés arrondis.
assert.ok(matchOk({ stat: 'buts', op: 'gte', n: 13 }, 13))
assert.ok(!matchOk({ stat: 'buts', op: 'gte', n: 14 }, 13))
assert.ok(matchOk({ stat: 'buts', op: 'lte', n: 13 }, 13))
assert.ok(matchOk({ stat: 'pct', op: 'eq', n: 81 }, 81.25))
assert.ok(!matchOk({ stat: 'buts', op: 'gte', n: 0 }, undefined))

// ---------- Mots ----------
for (const [w, s] of [
  ['buts', 'buts'],
  ['buteurs', 'buts'],
  ['pct_tir', 'pct'],
  ['% au tir', 'pct'],
  ['réussite au tir', 'pct'],
  ['arrêts', 'arrets'],
  ['pct_arrets', 'pctArrets'],
  ['% d’arrêts', 'pctArrets'],
  ['matchs_joues', 'matchs'],
  ['matchs joués', 'matchs'],
  ['taille', undefined],
] as const)
  assert.equal(matchStatOfWord(w), s, w)

// ---------- Textes ----------
assert.equal(ruleText({ stat: 'buts', span: { kind: 'last', n: 1 }, op: 'gte', n: 10 }), '≥ 10 buts au dernier match')
assert.equal(ruleText({ stat: 'buts', span: { kind: 'last', n: 3 }, op: 'gte', n: 20 }), '≥ 20 buts sur ses 3 derniers matchs')
assert.equal(ruleText({ stat: 'pct', span: { kind: 'since', since: '2026-11-01' }, op: 'gte', n: 70 }), '≥ 70 % au tir depuis le 01/11')
assert.equal(ruleText({ stat: 'matchs', span: { kind: 'season' }, op: 'gte', n: 8 }), '≥ 8 matchs joués sur la saison')

// Carte (H) : chiffre trié en gros ; petite ligne.
let f = matchFigure(ail, { stat: 'buts', span: { kind: 'last', n: 1 } }, [], TODAY)!
assert.equal(f.big, '13')
assert.equal(f.unit, 'buts')
assert.deepEqual(
  f.segs.map((s) => s.t),
  ['dernier match dim. 13/12', `contre ${B}`, '13/16 au tir'],
)
assert.equal(f.segs[0].old, false, '5 jours : pas en couleur')
f = matchFigure(ail, { stat: 'buts', span: { kind: 'last', n: 1 } }, [], '2026-12-30')!
assert.equal(f.segs[0].old, true, 'A : plus de 10 jours : en couleur')
f = matchFigure(ail, { stat: 'buts', span: { kind: 'last', n: 3 } }, [], TODAY)!
assert.deepEqual(
  f.segs.map((s) => s.t),
  ['3 matchs : 5 · 9 · 13', '27/35 au tir'],
)
f = matchFigure(ail, { stat: 'buts', span: { kind: 'season' } }, [], TODAY)!
assert.deepEqual(
  f.segs.map((s) => s.t),
  ['3 matchs · 9 par match'],
)
f = matchFigure(gb, { stat: 'arrets', span: { kind: 'season' } }, [], TODAY)!
assert.equal(f.big, '34')
assert.deepEqual(
  f.segs.map((s) => s.t),
  ['3 matchs · 11,3 par match', '≈ 37 % d’arrêts, estimé sur 2 matchs'],
)
f = matchFigure(rows.get('p-gb2')!, { stat: 'pctArrets', span: { kind: 'season' } }, [], TODAY)!
assert.equal(f.big, '–')
assert.ok(f.segs.some((s) => s.t === '% d’arrêts : – (jamais seul gardien avec arrêts)'))
f = matchFigure(ail, { stat: 'matchs', span: { kind: 'season' } }, [], TODAY)!
assert.deepEqual(
  f.segs.map((s) => s.t),
  ['dernier : dim. 13/12'],
)
// L'autre chiffre (une 2e condition) sur la petite ligne.
f = matchFigure(ail, { stat: 'buts', span: { kind: 'season' } }, [{ stat: 'pct', span: { kind: 'season' }, minTirs: 10 }], TODAY)!
assert.ok(f.segs.some((s) => s.t === '77 % au tir sur la saison'), JSON.stringify(f.segs))
assert.equal(matchFigure(undefined, { stat: 'buts', span: { kind: 'season' } }, [], TODAY), undefined)

// Relecture (adresse, stockage).
assert.deepEqual(cleanMatchRules([{ stat: 'buts', span: { kind: 'last', n: 1 }, op: 'gte', n: 10 }, { stat: 'x' }, { stat: 'pct', span: { kind: 'season' }, op: 'gte', n: 140 }]), [
  { stat: 'buts', span: { kind: 'last', n: 1 }, op: 'gte', n: 10 },
])

// ---------- Recette ----------
type P = QPlayer
const players: P[] = ['p-ail', 'p-gb', 'p-gb2', 'p-adv', 'p-sans'].map((id, i) => ({ id, firstName: `Prénom${i}`, lastName: `Fictif${i}`, birthDate: '2009-05-01', sex: 'M' }))
const data: QData<P> = { players, sights: [], evals: [], measures: [], criteria: [], groups: [], events: [], deptOf: () => undefined, regionOf: () => undefined, today: TODAY, matchRows: rows }
const ix = buildPlayersIndex(data)
const ctx: QuestionContext = { regions: [], depts: [], regionOfDept: () => undefined, positions: POSITIONS, clubs: [], groups: [], events: [], criteria: [], today: TODAY, matchs: true }
// Pastilles de la liste (sans « liste » ni « 50 premiers », comme la barre).
const listChips = (x: Recipe) => recipeChips(x, names).filter((c) => c.key !== 'out' && c.key !== 'limit')
const names: Names = { region: (x) => x, dept: (x) => x, club: (x) => x, group: () => 'groupe', event: () => 'événement', criterion: () => 'critère', position: (x) => x, today: TODAY }

// Schéma : la clé « matchs » seulement si la liste la comprend.
assert.ok('matchs' in buildQuestionSchema({ ...ctx }), 'schéma : matchs')
assert.ok(!('matchs' in buildQuestionSchema({ ...ctx, matchs: false })))

// « plus de 10 buts au dernier match » : ≥ 10 (C), tri par buts posé tout seul (G).
let it = interpretRecipe({ matchs: [{ compter: 'buts', sur: 'dernier_match', op: '>', valeur: 10 }] }, [], ctx)
assert.deepEqual(it.notes, [])
assert.deepEqual(it.recipe.matchs, [{ stat: 'buts', span: { kind: 'last', n: 1 }, op: 'gte', n: 10 }])
assert.deepEqual(it.recipe.out, { type: 'list', sort: { by: 'match', dir: 'desc' }, match: { stat: 'buts', span: { kind: 'last', n: 1 } } })
let r = it.recipe
let ans = runRecipe(ix, r, { all: true })
assert.deepEqual(
  ans.rows?.map((x) => x.p.id),
  ['p-ail'],
  'I : seuls ceux qui passent ; sans feuille : hors liste',
)
assert.deepEqual(
  listChips(r).map((c) => [c.label, c.look]),
  [
    ['≥ 10 buts au dernier match', 'stat'],
    ['buts, du plus au moins', 'tri'],
  ],
)
// Adresse : aller-retour.
assert.deepEqual(decodeRecipe(encodeRecipe(r)), r)
// Retirer la condition retire le tri posé avec elle.
const r2 = removeChip(r, 'match.0')
assert.equal(r2.matchs, undefined)
assert.equal(r2.out.sort, undefined)

// F : « ses derniers matchs » sans nombre = 3 ; « 0,7 » = 70 %.
it = interpretRecipe({ matchs: [{ compter: 'pct_tir', sur: 'derniers', op: '>=', valeur: 0.7 }] }, [], ctx)
assert.deepEqual(it.recipe.matchs, [{ stat: 'pct', span: { kind: 'last', n: 3 }, op: 'gte', n: 70 }])
assert.deepEqual(
  listChips(it.recipe).map((c) => [c.label, c.look, c.removable]),
  [
    ['≥ 70 % au tir sur ses 3 derniers matchs', 'stat', true],
    ['au moins 10 tirs', 'auto', false],
    ['% au tir, du plus au moins', 'tri', true],
  ],
)
// Seuil de tirs mis à 0 : la pastille pointillée disparaît.
assert.ok(!listChips(removeChip(it.recipe, 'matchMin.0')).some((c) => c.look === 'auto'))

// B : période non dite = saison ; « depuis novembre ».
it = interpretRecipe({ matchs: [{ compter: 'matchs_joues', op: '>=', valeur: 3 }] }, [], ctx)
assert.deepEqual(it.recipe.matchs?.[0].span, { kind: 'season' })
it = interpretRecipe({ matchs: [{ compter: 'buts', sur: 'depuis', depuis: '2026-11-01', op: '>=', valeur: 20 }] }, [], ctx)
assert.deepEqual(it.recipe.matchs?.[0].span, { kind: 'since', since: '2026-11-01' })

// « les 5 meilleurs buteurs de la saison » : tri seul (pas de condition) ; sans feuille : en fin de liste (I).
it = interpretRecipe({ sortie: { type: 'liste', tri: 'buts', sur: 'saison', ordre: 'decroissant', limite: 5 } }, [], ctx)
assert.deepEqual(it.notes, [])
assert.deepEqual(it.recipe.out.match, { stat: 'buts', span: { kind: 'season' } })
const sel = selectPlayers(ix, { ...EMPTY_QUERY, recipe: it.recipe }, () => '', () => [])
assert.equal(sel.list[0].id, 'p-ail')
assert.equal(sel.list.at(-1)!.id !== 'p-ail', true)
assert.equal(sel.list.length, 5, 'tri seul : personne n’est retiré')
assert.ok(
  ['p-sans', 'p-adv'].includes(sel.list.at(-1)!.id) || sel.list.indexOf(sel.list.find((p) => p.id === 'p-sans')!) > sel.list.indexOf(sel.list.find((p) => p.id === 'p-ail')!),
)
assert.deepEqual(
  listChips(it.recipe).map((c) => c.label),
  ['buts sur la saison, du plus au moins'],
)

// Sans la clé « matchs » dans la liste (autre page) : noté, rien d'appliqué.
it = interpretRecipe({ matchs: [{ compter: 'buts', op: '>=', valeur: 3 }] }, [], { ...ctx, matchs: false })
assert.equal(it.recipe.matchs, undefined)
assert.equal(it.notes.length, 1)
// « buts » dits sans condition ni tri de match : dit, jamais approximé.
assert.deepEqual(checkQuantities('les gauchers avec beaucoup de buts', cleanRecipe({}), ctx), ['stats de match : pas dans la recette'])
assert.deepEqual(checkQuantities('plus de 10 buts au dernier match', r, ctx), [])

// ---------- Liste Joueurs : fusion, clés ----------
let qy = mergeQuery(EMPTY_QUERY, r, 'ajouter', [], () => undefined)
assert.deepEqual(activeKeys(qy), ['matchs', 'sort'])
assert.ok(keysForModel(qy).includes('matchs'))
// Une 2e phrase sur le même chiffre et la même période remplace ; une autre s'ajoute ; le tri ne change pas tout seul.
const r15 = interpretRecipe({ matchs: [{ compter: 'buts', sur: 'dernier_match', op: '>=', valeur: 15 }] }, [], ctx).recipe
qy = mergeQuery(qy, r15, 'ajouter', [], () => undefined)
assert.deepEqual(
  qy.recipe.matchs?.map((m) => m.n),
  [15],
)
const rM = interpretRecipe({ matchs: [{ compter: 'matchs_joues', op: '>=', valeur: 2 }] }, [], ctx).recipe
qy = mergeQuery(qy, rM, 'ajouter', [], () => undefined)
assert.equal(qy.recipe.matchs?.length, 2)
// Tri automatique : ne remplace pas un autre tri choisi avant (taille) ; remplace un tri de match.
const withHeight = { ...EMPTY_QUERY, recipe: cleanRecipe({ pop: {}, avis: [], measures: [], out: { type: 'list', sort: { by: 'height', dir: 'desc' } } }) }
assert.equal(mergeQuery(withHeight, r, 'ajouter', [], () => undefined).recipe.out.sort?.by, 'height')
assert.deepEqual(listRecipe(qy.recipe).out.match, { stat: 'matchs', span: { kind: 'season' } })
// Retirer « matchs » : conditions et tri de match.
const cleared = removeKeys(qy, ['matchs'])
assert.equal(cleared.recipe.matchs, undefined)
assert.equal(cleared.recipe.out.sort, undefined)

// ---------- Fenêtre Filtres : ajout et retrait ----------
let w: Recipe = addMatchRule(cleanRecipe({}), 'buts')
assert.deepEqual(w.matchs, [{ stat: 'buts', span: { kind: 'last', n: 1 }, op: 'gte', n: 5 }])
assert.equal(w.out.sort?.by, 'match', 'G : tri posé avec la condition')
w = removeMatchRule(w, 0)
assert.equal(w.matchs, undefined)
assert.equal(w.out.sort, undefined)

// Jamais un nom ni un chiffre de joueur dans ce qui part vers le modèle : les noms des filtres seulement.
assert.ok(keysForModel(qy).every((k) => /^[a-z ]+$/.test(k)))
const schemaText = JSON.stringify(buildQuestionSchema(ctx))
for (const p of players) assert.ok(!schemaText.includes(p.lastName))

console.log('test-stats-liste : OK')
