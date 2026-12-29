import type { Player } from './db'
import type { FilmedAction, FilmedMatch, Side } from './filmedMatches'
import { volleyKind, type VolleyOutcome, type VolleySkill } from './volleyActions'

/*
 * Trois matchs filmés FICTIFS de volley pour une fiche (démonstration et version d'essai ; demande de Geoffroy, 29/12 :
 * « mets des matchs de volley dans volley-démo »). Clubs fictifs de src/demoVolley.ts, score en sets, gestes selon le poste
 * (un libéro ne sert, n'attaque ni ne contre ; un central ne reçoit pas). Aucune personne, aucun match réel.
 *
 * Vidéo d'essai : public/essai/match-essai-volley.mp4 (tools/video-essai-volley.py), 20 échanges dessinés de 9 s. Un échange
 * sur deux, l'équipe de gauche (recevante) reçoit et attaque ; l'autre sert, contre et défend. Chaque geste est placé dans
 * un échange où son équipe le fait vraiment, à son moment (GESTE_A).
 */

const CLUBS = ['Entente Volley Villeurbanne', 'Académie Volley Saint-Étienne', 'Volley Isère Grenoble Sud', 'Ain Volley Bourg Ouest']

/** Vidéo d'essai : durée d'un échange et nombre d'échanges (mêmes valeurs dans tools/video-essai-volley.py). */
export const ECHANGE = 9
export const ECHANGES = 20
/** Moment de chaque geste dans un échange (s). */
export const GESTE_A: Record<VolleySkill, number> = { service: 1, reception: 2, passe: 3, attaque: 4, contre: 4, defense: 5 }
/** Gestes de l'équipe qui reçoit le service (les autres : de l'équipe qui sert). */
const RECOIT: readonly VolleySkill[] = ['reception', 'passe', 'attaque']

const GESTE: Record<string, VolleySkill> = { S: 'service', R: 'reception', P: 'passe', A: 'attaque', B: 'contre', D: 'defense' }
const RESULTAT: Record<string, VolleyOutcome> = { '+': 'reussi', '=': 'neutre', '-': 'retravailler' }

/** Gestes notés, set par set (S R P A B D ; + réussi, = neutre, - à retravailler), pour les trois matchs. Dix au plus. */
type Plan = [string[], string[], string[]]
const PLANS: Record<string, Plan> = {
  P: [
    ['P+ S+ P+', 'P= D+', 'P+ B+ P+', 'S= P+'],
    ['P+', 'P-', 'P+ D+', 'S+', 'P='],
    ['S+ P+', 'P+', 'P='],
  ],
  R4: [
    ['R+ A+ A+', 'R= A-', 'S+ A+', 'D+ A+ B='],
    ['A+', 'R-', 'R+ A+', 'D+', 'A='],
    ['R+ A+', 'S=', 'A+'],
  ],
  C: [
    ['A+ B+', 'B= A+', 'S+ B+ A+', 'A- B+'],
    ['B+', 'A=', 'A+ B+', 'B-', 'A+'],
    ['A+', 'B+ S=', 'A+'],
  ],
  PT: [
    ['A+ S+', 'A= B+', 'A+ A+ D+', 'A- A+'],
    ['A+', 'S-', 'A+ B+', 'A=', 'A+'],
    ['S+ A+', 'B=', 'A+'],
  ],
  L: [
    ['R+ D+ R+', 'R= D+', 'R+ D=', 'R+ D+'],
    ['R+', 'R- D+', 'R+', 'D=', 'R+'],
    ['R+ D+', 'R=', 'D+'],
  ],
}
/** Numéro de maillot par poste. */
const NUMERO: Record<string, number> = { P: 4, R4: 9, C: 12, PT: 10, L: 2 }

type Spec = { days: number; home: boolean; sets: [number, number][]; confirme: boolean; publie: number }
/** Sets : son équipe d'abord. */
const SPECS: Spec[] = [
  { days: 6, home: true, sets: [[25, 21], [22, 25], [25, 18], [25, 20]], confirme: true, publie: 1 },
  { days: 13, home: false, sets: [[25, 22], [19, 25], [25, 23], [21, 25], [12, 15]], confirme: true, publie: 10 },
  { days: 19, home: true, sets: [[25, 19], [25, 23], [25, 16]], confirme: false, publie: 17 },
]

const isoDaysAgo = (n: number, now: number) => new Date(now - n * 86400_000).toISOString()

/** Catégorie du volley, saison en cours (à partir de septembre) : M13, M15, M18, M21 ; « Seniors » au-delà. */
export function volleyCategory(birthDate: string | undefined, now: number): string {
  const y = Number(birthDate?.slice(0, 4))
  if (!y) return 'M15'
  const d = new Date(now)
  const season = d.getMonth() >= 8 ? d.getFullYear() + 1 : d.getFullYear()
  const age = season - y
  return age <= 13 ? 'M13' : age <= 15 ? 'M15' : age <= 18 ? 'M18' : age <= 21 ? 'M21' : 'Seniors'
}

export function demoVolleyMatches(p: Pick<Player, 'id' | 'club' | 'position' | 'sex' | 'birthDate'>, now = Date.now()): FilmedMatch[] {
  const mine = p.club || CLUBS[0]
  const others = CLUBS.filter((c) => c !== mine)
  const poste = p.position && PLANS[p.position] ? p.position : 'R4'
  const competition = `${volleyCategory(p.birthDate, now)} ${p.sex === 'F' ? 'féminines' : 'masculins'}`
  return SPECS.map((s, k) => {
    const cote: Side = s.home ? 'R' : 'V'
    const orient = ([a, b]: [number, number]): [number, number] => (s.home ? [a, b] : [b, a])
    const gestes = PLANS[poste][k].flatMap((line, set) => line.split(' ').map((g, j, all) => ({ g, set: set + 1, part: (j + 1) / (all.length + 1) })))
    let echange = -1
    const actions: FilmedAction[] = gestes.map(({ g, set, part }, i) => {
      const skill = GESTE[g[0]]
      // Échange où son équipe fait ce geste : pairs, la recevante reçoit ; impairs, la visiteuse.
      const pair = RECOIT.includes(skill) === s.home
      echange = Math.max(echange + 1, Math.floor((i * ECHANGES) / gestes.length))
      if ((echange % 2 === 0) !== pair) echange++
      const [a, b] = s.sets[set - 1]
      return {
        instant: echange * ECHANGE + GESTE_A[skill],
        type: 'geste',
        geste: volleyKind(skill, RESULTAT[g[1]]),
        set,
        scoreSet: orient([Math.round(a * part), Math.round(b * part)]),
        equipe: cote,
      }
    })
    const gagnes = s.sets.filter(([a, b]) => a > b).length
    const opp = others[k % others.length]
    return {
      code: `ESSAI${k + 1}-${p.id.slice(-6)}`,
      date: isoDaysAgo(s.days, now).slice(0, 10),
      competition,
      equipes: s.home ? { R: mine, V: opp } : { R: opp, V: mine },
      score: orient([gagnes, s.sets.length - gagnes]),
      sets: s.sets.map(orient),
      cote,
      numero: NUMERO[poste],
      confirme: s.confirme,
      publie: isoDaysAgo(s.publie, now),
      actions,
    }
  })
}
