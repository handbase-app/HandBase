// Pictos maison du wellness (direction A de la charte de la suite Nextar, 06/12) : trait fin à la couleur de la marque, à la
// place des émojis. Une série par question (batterie, jambes, mood, nuit), une pour « Ma séance » (intensité ressentie) et
// l'invite « Touche ta jauge ». 5 tranches par série (1-2, 3-4, 5-6, 7-8, 9-10) : le dessin se « remplit » d'une tranche à
// l'autre, jamais de signe négatif. Fonctions pures (testées par tools/test-pictos-wellness.ts), dessin : WellnessPicto.tsx.

/** Morceau d'un picto dans un carré 24 × 24 : c = contour fermé, l = ligne, p = plein. */
export type PictoPart = readonly ['c' | 'l' | 'p', string]
export type PictoSet = 'energie' | 'fraicheur' | 'humeur' | 'sommeil' | 'rpe' | 'invite'
/** « energie-3 », « rpe-0 », « invite-0 »… */
export type PictoId = `${PictoSet}-${number}`

export const PICTO_SETS: readonly PictoSet[] = ['energie', 'fraicheur', 'humeur', 'sommeil', 'rpe', 'invite']

const etoile4 = (x: number, y: number, r: number) =>
  `M${x} ${y - r}L${x + r * 0.32} ${y - r * 0.32}L${x + r} ${y}L${x + r * 0.32} ${y + r * 0.32}L${x} ${y + r}L${x - r * 0.32} ${y + r * 0.32}L${x - r} ${y}L${x - r * 0.32} ${y - r * 0.32}Z`
const rond = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
const r2 = (n: number) => Math.round(n * 100) / 100

/** Les morceaux du picto `id` (vide si l'id est inconnu). */
export function pictoParts(id: PictoId | string): PictoPart[] {
  const m = /^([a-z]+)-(\d)$/.exec(id)
  if (!m) return []
  const k = m[1] as PictoSet
  const t = Number(m[2])
  if (!PICTO_SETS.includes(k) || t < 0 || t > 4) return []
  const P: PictoPart[] = []
  if (k === 'energie') {
    P.push(['c', 'M4 7.5h14a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 15V9A1.5 1.5 0 0 1 4 7.5z'], ['p', 'M20.5 10.2h1.3v3.6h-1.3z'])
    if (t === 0) P.push(['p', 'M4.6 9.6h1.5v4.8H4.6z'])
    else for (let i = 0; i < [0, 2, 3, 4, 4][t]; i++) P.push(['p', `M${r2(4.6 + i * 3.5)} 9.6h2.5v4.8h-2.5z`])
    if (t === 4) P.push(['l', 'M7 4.9l-.9-1.6M11 4.3V2.4M15 4.9l.9-1.6'])
  }
  if (k === 'fraicheur') {
    P.push(['c', 'M7 17.5v-4l2-4 2.6 1.6 2-1.6 2.7 3.1 3.7 1c1.4.4 2.5 1.3 2.5 2.6v1.3z'], ['l', 'M10.8 12.3l1-.8M12.6 13.8l1-.8'])
    const L = ['M.9 13.5h4.3', 'M1.8 10.5h3.4', 'M1.8 16.5h3.4']
    for (let i = 0; i < [0, 1, 2, 3, 3][t]; i++) P.push(['l', L[i]])
    if (t === 0) P.push(['l', 'M5 20.5h18'])
    if (t === 4) P.push(['p', etoile4(18.6, 5.4, 2.7)])
  }
  if (k === 'humeur') {
    P.push(['c', rond(12, 12, 9)])
    P.push(t < 4 ? ['p', rond(9, 10, 1.15) + rond(15, 10, 1.15)] : ['l', 'M7.6 10.6l1.4-1.4 1.4 1.4M13.6 10.6l1.4-1.4 1.4 1.4'])
    P.push(t === 0 ? ['l', 'M8.6 15h6.8'] : t === 1 ? ['l', 'M8.5 14.6q3.5 1.6 7 0'] : t === 2 ? ['l', 'M8 14q4 3.2 8 0'] : ['c', 'M7.8 13.6h8.4a4.2 4.2 0 0 1-8.4 0z'])
  }
  if (k === 'sommeil') {
    P.push(['c', 'M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z'])
    const g = t === 4 ? 1.4 : 1
    const S = [etoile4(17.2, 4.8, 2 * g), etoile4(21, 9, 1.5 * g), etoile4(13.4, 2.9, 1.2 * g)]
    for (let i = 0; i < [0, 1, 2, 3, 3][t]; i++) P.push(['p', S[i]])
  }
  if (k === 'rpe') {
    // Compteur : l'arc, puis l'aiguille qui monte d'une tranche à l'autre (de -70° à +70° autour de la verticale) ; 9-10 : éclats.
    P.push(['l', 'M3.5 17a8.5 8.5 0 0 1 17 0'], ['l', 'M6 17h12'])
    const a = ((-70 + t * 35) * Math.PI) / 180
    P.push(['l', `M12 17L${r2(12 + 6.2 * Math.sin(a))} ${r2(17 - 6.2 * Math.cos(a))}`], ['p', rond(12, 17, 1.4)])
    if (t === 4) P.push(['l', 'M17.6 5.2l1-1.6M20.4 8l1.6-1M14.6 4.2l.2-1.8'])
  }
  if (k === 'invite') P.push(['l', 'M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3'], ['c', rond(12, 12, 3.2)])
  return P
}
