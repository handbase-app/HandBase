/*
 * PAGE « ACCÈS » (22/12, maquette 80, section 8) : une personne = un compte Nextar = un nom, et ses droits dans chaque appli de
 * la suite. Cœur pur : ni React, ni navigateur, ni réseau (test : npx jiti tools/test-acces.ts). Les droits vivent et se
 * vérifient dans la base (supabase/090) ; ici, seulement ce qu'il faut pour les lire, les chercher et les dire avec des mots
 * simples. Branchement : src/acces.ts ; écrans : src/pages/Access.tsx.
 */

export const APPLIS = ['nextar', 'studio', 'mymove', 'training', 'live', 'partenaires'] as const
export type Appli = (typeof APPLIS)[number]

/** Nom, couleur de la charte (écusson, liseré), couleur de l'interrupteur, lettre de l'écusson, ce que fait l'appli. */
export const APPLI: Record<Appli, { nom: string; couleur: string; lettre: string; quoi: string }> = {
  nextar: { nom: 'Nextar', couleur: '#4CC3F5', lettre: 'N', quoi: 'L’appli du club : joueurs, avis, groupes' },
  studio: { nom: 'Studio', couleur: '#6A4EEB', lettre: 'S', quoi: 'Regarder et séquencer les matchs' },
  mymove: { nom: 'MyMove', couleur: '#F8922A', lettre: 'M', quoi: 'Les vidéos des joueurs' },
  training: { nom: 'Training', couleur: '#1FAA64', lettre: 'T', quoi: 'Les séances' },
  live: { nom: 'NEXTAR LIVE', couleur: '#E6374F', lettre: 'L', quoi: 'Filmer et diffuser un match' },
  partenaires: { nom: 'Partenaires', couleur: '#26A9AB', lettre: 'P', quoi: 'Les partenaires du club' },
}

export type RoleClub = 'admin' | 'preparateur' | 'observateur' | 'joueur'
export type RoleStaff = 'responsable' | 'sequenceur' | 'lecteur'
export const ROLE_STAFF: Record<RoleStaff, string> = { responsable: 'Responsable', sequenceur: 'Séquenceur', lecteur: 'Lecteur' }
export const ROLE_STAFF_AIDE: Record<RoleStaff, string> = {
  responsable: 'Il gère les membres de son staff et leur travail commun.',
  sequenceur: 'Il écrit dans le calque du staff.',
  lecteur: 'Il lit le calque du staff.',
}

export interface Reglages {
  role?: string | null
  /** null : toutes les équipes. */
  equipes?: string[] | null
  niveau?: 'regarder' | 'modifier'
  calque?: boolean
}
export interface EtatAppli {
  ouvert: boolean
  reglages: Reglages
}
export interface StaffDe {
  id: string
  nom: string
  role: RoleStaff
  equipes: string[]
}
/** Une personne telle que la rend la base (hb_acces_vue). */
export interface Personne {
  id: string
  nom: string
  email: string
  qualite: string | null
  user_id: string | null
  /** Son compte Nextar est relié. */
  relie: boolean
  moi: boolean
  administrateur: boolean
  cree_le: string
  cree_par: string | null
  par_acces: boolean
  vue_le: string | null
  connexion: 'google' | 'code' | null
  /** Clés d'accès connues ; null : pas encore lues. */
  cles: number | null
  applis: Partial<Record<Appli, EtatAppli>>
  staffs: StaffDe[]
}
export interface Staff {
  id: string
  nom: string
  equipes: string[]
}
export interface DemandeStaff {
  id: string
  nom: string
  email: string
  role: RoleStaff
  staff_id: string
  staff: string
  par: string | null
  le: string
}
export interface Liste {
  personnes: Personne[]
  staffs: Staff[]
  equipes: string[]
  demandes: DemandeStaff[]
}

/** Un membre de staff vu par son responsable : ni adresse, ni autres applis. */
export interface MembreStaff {
  id: string
  nom: string
  qualite: string | null
  role: RoleStaff
  moi: boolean
  studio: 'ouvert' | 'coupe' | 'jamais'
}
export interface MonStaff extends Staff {
  membres: MembreStaff[]
  demandes: { id: string; nom: string; role: RoleStaff; le: string }[]
}

export interface Appareil {
  id: string
  agent: string | null
  vu_le: string | null
  /** L'appareil d'où l'on regarde. */
  ici?: boolean
}
/** Compte Nextar d'une personne (fonction « acces », action etat). */
export interface CompteNextar {
  cree_le: string
  vue_le: string | null
  fournisseurs: string[]
  derniere: 'google' | 'code' | 'mot_de_passe' | null
  cles: { id: string; nom: string | null; cree_le: string; vue_le: string | null }[]
  appareils: Appareil[]
}

export type Ouverture = 'ouvert' | 'coupe' | 'jamais'

/** Où en est une appli pour cette personne. Un administrateur a toujours tout ; pas de réglage : « jamais ». */
export function ouverture(p: Pick<Personne, 'administrateur' | 'applis'>, a: Appli): Ouverture {
  if (p.administrateur) return 'ouvert'
  const x = p.applis[a]
  return !x ? 'jamais' : x.ouvert ? 'ouvert' : 'coupe'
}
export const nbOuvertes = (p: Pick<Personne, 'administrateur' | 'applis'>) => APPLIS.filter((a) => ouverture(p, a) === 'ouvert').length

export const estResponsable = (p: Pick<Personne, 'staffs'>) => p.staffs.some((s) => s.role === 'responsable')
/** Clé d'accès attendue : administrateur du club ou responsable d'un staff. */
export const cleAttendue = (p: Pick<Personne, 'administrateur' | 'staffs'>) => p.administrateur || estResponsable(p)

/** « à l'administrateur », « Analyste vidéo »… : ce que fait la personne, sinon son rôle le plus parlant. */
export function qualite(p: Personne): string {
  const morceaux: string[] = []
  if (p.administrateur) morceaux.push('Administrateur du club')
  if (p.qualite) morceaux.push(p.qualite)
  const r = p.staffs.filter((s) => s.role === 'responsable')
  if (r.length) morceaux.push(`responsable de ${r.map((s) => s.nom).join(', ')}`)
  if (morceaux.length) return morceaux.join(' · ')
  if (p.staffs.length) return p.staffs.map((s) => s.nom).join(', ')
  const role = p.applis.nextar?.ouvert ? p.applis.nextar.reglages.role : null
  return role ? (ROLE_CLUB[role as RoleClub] ?? '') : 'Compte Nextar'
}
export const ROLE_CLUB: Record<RoleClub, string> = { admin: 'Administrateur', preparateur: 'Encadrant', observateur: 'Observateur', joueur: 'Joueur' }

export const listeEquipes = (e: string[] | null | undefined) => (e == null ? 'Toutes les équipes' : e.length ? e.join(' · ') : 'Aucune équipe')

/** Une ligne qui dit l'accès d'une appli (« Modifier · calque de travail · U18 »). */
export function resume(p: Personne, a: Appli): string {
  const o = ouverture(p, a)
  if (p.administrateur) return 'Tout, comme administrateur du club'
  if (o === 'jamais') return 'Comme avant : pas encore réglée ici'
  if (o === 'coupe') return a === 'nextar' && !p.applis.nextar?.reglages.role ? 'Pas ouverte' : 'Pas d’accès · rien n’est supprimé'
  const r = p.applis[a]!.reglages
  if (a === 'nextar') return `${ROLE_CLUB[(r.role ?? 'observateur') as RoleClub] ?? 'Membre'} · ${listeEquipes(r.equipes)}`
  if (a === 'studio') return [r.niveau === 'modifier' ? 'Modifier' : 'Regarder', r.calque ? 'calque de travail' : '', listeEquipes(r.equipes)].filter(Boolean).join(' · ')
  if (a === 'mymove') return `${r.role === 'staff' ? 'Staff' : 'Joueur'} · ${r.equipes?.length ? listeEquipes(r.equipes) : 'équipe à choisir'}`
  if (a === 'training') return listeEquipes(r.equipes)
  if (a === 'live') return 'Envoi à Nextar autorisé'
  return 'Ouvert'
}

// ---------- Noms ----------

/** « Marc Dupont » → « Marc D. » ; un pseudo ou un nom déjà court : inchangé. */
export function nomCourt(nom: string): string {
  const mots = nom.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean)
  if (mots.length < 2) return mots.join('')
  const dernier = mots[mots.length - 1]
  if (/^.\.?$/u.test(dernier)) return `${mots.slice(0, -1).join(' ')} ${dernier[0].toUpperCase()}.`
  const casse = (m: string) => (m.length > 1 && m === m.toUpperCase() ? m[0] + m.slice(1).toLowerCase() : m)
  return `${casse(mots[0])} ${mots[1][0].toUpperCase()}.`
}
export const adresseValable = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim()) && s.trim().length <= 254

/** « d'Achille M. », « de Marc D. ». */
export const de = (nom: string) => (/^[aeiouyhàâéèêëîïôöûüœæ]/i.test(nom.trim()) ? `d’${nom}` : `de ${nom}`)

// ---------- Dates et appareils ----------

const JOUR = 86_400_000
/** « à l'instant », « il y a 12 min », « aujourd'hui », « hier », « il y a 3 jours », « le 12/10 ». */
export function quand(iso: string | null | undefined, maintenant = Date.now()): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const ago = maintenant - t
  if (ago < 60_000) return 'à l’instant'
  if (ago < 3_600_000) return `il y a ${Math.floor(ago / 60_000)} min`
  const jour = (x: number) => new Date(x).setHours(0, 0, 0, 0)
  const n = Math.round((jour(maintenant) - jour(t)) / JOUR)
  if (n <= 0) return 'aujourd’hui'
  if (n === 1) return 'hier'
  if (n < 7) return `il y a ${n} jours`
  const d = new Date(t)
  const p = (x: number) => String(x).padStart(2, '0')
  return `le ${p(d.getDate())}/${p(d.getMonth() + 1)}${d.getFullYear() === new Date(maintenant).getFullYear() ? '' : `/${d.getFullYear()}`}`
}

/** « Téléphone Android · Chrome », « iPhone · Safari », « Ordinateur Windows · Firefox ». */
export function appareil(agent: string | null | undefined): string {
  const a = agent ?? ''
  if (!a) return 'Appareil'
  const quoi = /iphone/i.test(a)
    ? 'iPhone'
    : /ipad/i.test(a)
      ? 'iPad'
      : /android/i.test(a)
        ? /mobile/i.test(a)
          ? 'Téléphone Android'
          : 'Tablette Android'
        : /windows/i.test(a)
          ? 'Ordinateur Windows'
          : /mac os|macintosh/i.test(a)
            ? 'Mac'
            : /cros/i.test(a)
              ? 'Chromebook'
              : /linux/i.test(a)
                ? 'Ordinateur Linux'
                : ''
  const nav = /edg/i.test(a) ? 'Edge' : /firefox|fxios/i.test(a) ? 'Firefox' : /samsungbrowser/i.test(a) ? 'Samsung Internet' : /chrome|crios/i.test(a) ? 'Chrome' : /safari/i.test(a) ? 'Safari' : ''
  return [quoi || (nav ? '' : 'Une appli Nextar'), nav].filter(Boolean).join(' · ')
}

// ---------- Filtres et barre « Demander » ----------

export interface Filtres {
  /** Applis ouvertes (toutes à la fois). */
  avec: Appli[]
  /** Applis pas ouvertes. */
  sans: Appli[]
  cle: '' | 'avec' | 'sans'
  connexion: '' | 'google' | 'code'
  /** En attente de sa 1re connexion. */
  attente: boolean
  /** Administrateur, responsable d'un staff, membre d'un staff. */
  role: '' | 'admin' | 'responsable' | 'staff'
}
export const AUCUN_FILTRE: Filtres = { avec: [], sans: [], cle: '', connexion: '', attente: false, role: '' }
export const nbFiltres = (f: Filtres) => f.avec.length + f.sans.length + (f.cle ? 1 : 0) + (f.connexion ? 1 : 0) + (f.attente ? 1 : 0) + (f.role ? 1 : 0)

const plie = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']/g, ' ')
    .replace(/[^a-z0-9@._+-]+/g, ' ')
    .trim()

const MOTS_APPLI: [Appli, RegExp][] = [
  ['studio', /^studio$/],
  ['mymove', /^(mymove|my-move)$/],
  ['training', /^trainings?$/],
  ['live', /^live$/],
  ['partenaires', /^(partenaires?|sponsors?)$/],
  ['nextar', /^nextar$/],
]
/** Mots de liaison d'une phrase : jamais cherchés dans les noms. */
const LIAISON = new Set(
  'qui quels quelles quel quelle est sont a as ont ai l la le les un une des du de d avec et ou pas n ne sa son ses leur appli applis application acces d ouvert ouverte ouverts compte comptes personne personnes gens tous toutes tout monde montre moi voir en par dans pour encore jamais seulement club cle cles staff s y c ce'.split(' '),
)

/**
 * « qui a Studio sans clé d'accès ? » → filtres + ce qui reste (un nom, une équipe, un staff). « sans » et « pas » portent sur
 * le mot d'après. Une phrase sans mot connu reste une simple recherche de nom.
 */
export function lirePhrase(texte: string): { filtres: Filtres; mots: string[] } {
  const f: Filtres = { ...AUCUN_FILTRE, avec: [], sans: [] }
  const mots: string[] = []
  // « nextar live » : une seule appli ; « my move » en deux mots aussi.
  const jetons = plie(texte).replace(/\bnextar live\b/g, 'live').replace(/\bmy move\b/g, 'mymove').split(' ').filter(Boolean)
  let non = false
  jetons.forEach((m, i) => {
    if (m === 'sans' || m === 'pas') return void (non = true)
    const appli = MOTS_APPLI.find(([, re]) => re.test(m))?.[0]
    if (appli) {
      // « l'appli Nextar », « a Nextar » : l'appli ; « compte Nextar » : le compte, tout le monde en a un.
      if (!(appli === 'nextar' && (jetons[i - 1] === 'compte' || jetons[i - 1] === 'comptes'))) (non ? f.sans : f.avec).push(appli)
      non = false
    } else if (m === 'cle' || m === 'cles' || m === 'passkey') {
      f.cle = non ? 'sans' : 'avec'
      non = false
    } else if (m === 'google') f.connexion = 'google'
    else if (m === 'code' || m === 'codes') f.connexion = 'code'
    else if (m === 'attente' || m === 'connecte' || m === 'connectes' || m === 'connexion') {
      // « en attente », « jamais connecté », « pas encore connecté », « 1re connexion ».
      if (m === 'attente' || non || jetons.includes('jamais') || jetons.includes('premiere') || jetons.includes('1re')) f.attente = true
      non = false
    } else if (m === 'responsable' || m === 'responsables') f.role = 'responsable'
    else if (m === 'administrateur' || m === 'administrateurs' || m === 'admin' || m === 'admins') f.role = 'admin'
    else if (m === 'premiere' || m === '1re') return
    else if (!LIAISON.has(m)) mots.push(m)
  })
  return { filtres: f, mots }
}

const ajouter = <T,>(a: readonly T[], b: readonly T[]) => [...new Set([...a, ...b])]
/** Filtres posés + ceux de la phrase. */
export const fusionner = (a: Filtres, b: Filtres): Filtres => ({
  avec: ajouter(a.avec, b.avec),
  sans: ajouter(a.sans, b.sans),
  cle: b.cle || a.cle,
  connexion: b.connexion || a.connexion,
  attente: a.attente || b.attente,
  role: b.role || a.role,
})

export function garde(p: Personne, f: Filtres, mots: readonly string[] = []): boolean {
  if (f.avec.some((a) => ouverture(p, a) !== 'ouvert')) return false
  if (f.sans.some((a) => ouverture(p, a) === 'ouvert')) return false
  if (f.cle === 'avec' && !p.cles) return false
  if (f.cle === 'sans' && p.cles) return false
  if (f.connexion && p.connexion !== f.connexion) return false
  if (f.attente && p.vue_le) return false
  if (f.role === 'admin' && !p.administrateur) return false
  if (f.role === 'responsable' && !estResponsable(p)) return false
  if (f.role === 'staff' && !p.staffs.length) return false
  if (!mots.length) return true
  const foin = plie([p.nom, p.email, p.qualite ?? '', ...p.staffs.map((s) => s.nom), ...APPLIS.flatMap((a) => p.applis[a]?.reglages.equipes ?? [])].join(' '))
  return mots.every((m) => foin.includes(m))
}

/** Ce que les filtres disent, en pastilles à retirer. */
export function pastilles(f: Filtres): { cle: string; texte: string; retirer: (f: Filtres) => Filtres }[] {
  return [
    ...f.avec.map((a) => ({ cle: `avec-${a}`, texte: `A ${APPLI[a].nom}`, retirer: (x: Filtres) => ({ ...x, avec: x.avec.filter((y) => y !== a) }) })),
    ...f.sans.map((a) => ({ cle: `sans-${a}`, texte: `Sans ${APPLI[a].nom}`, retirer: (x: Filtres) => ({ ...x, sans: x.sans.filter((y) => y !== a) }) })),
    ...(f.cle ? [{ cle: 'cle', texte: f.cle === 'avec' ? 'Avec clé d’accès' : 'Sans clé d’accès', retirer: (x: Filtres) => ({ ...x, cle: '' as const }) }] : []),
    ...(f.connexion ? [{ cle: 'connexion', texte: f.connexion === 'google' ? 'Avec Google' : 'Par code e-mail', retirer: (x: Filtres) => ({ ...x, connexion: '' as const }) }] : []),
    ...(f.attente ? [{ cle: 'attente', texte: 'En attente de sa 1re connexion', retirer: (x: Filtres) => ({ ...x, attente: false }) }] : []),
    ...(f.role
      ? [{ cle: 'role', texte: { admin: 'Administrateur', responsable: 'Responsable de staff', staff: 'Dans un staff' }[f.role], retirer: (x: Filtres) => ({ ...x, role: '' as const }) }]
      : []),
  ]
}

// ---------- Historique ----------

export interface LigneJournal {
  le: string
  qui: string | null
  action: string
  resume: string | null
  changements: Record<string, unknown> | null
}
const dit = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return ''
  if (Array.isArray(v)) return v.length ? v.join(', ') : 'aucune équipe'
  if (typeof v === 'object') {
    const o = v as Reglages & { ouvert?: boolean }
    if (o.ouvert === false) return 'coupé'
    return ['ouvert', o.niveau === 'modifier' ? 'modifier' : o.niveau === 'regarder' ? 'regarder' : '', o.role ?? '', 'equipes' in o ? listeEquipes(o.equipes).toLowerCase() : '', o.calque === false ? 'sans calque' : ''].filter(Boolean).join(', ')
  }
  return ROLE_STAFF[v as RoleStaff]?.toLowerCase() ?? ROLE_CLUB[v as RoleClub]?.toLowerCase() ?? String(v)
}
/** Une ligne du journal en français : « Studio : regarder → modifier ». */
export function phraseJournal(j: LigneJournal): string {
  const paires = Object.entries(j.changements ?? {}).filter((x): x is [string, [unknown, unknown]] => Array.isArray(x[1]) && x[1].length === 2)
  const suite = (avant: unknown, apres: unknown) => {
    const a = dit(avant)
    const b = dit(apres)
    return a && b ? (a === b ? b : `${a} → ${b}`) : b || (a ? `${a} → retiré` : '')
  }
  const appli = /^(\w+) : (ouvert|coupé|réglé)$/.exec(j.action)
  if (appli && appli[1] in APPLI) return `${APPLI[appli[1] as Appli].nom} : ${paires[0] ? suite(paires[0][1][0], paires[0][1][1]) || appli[2] : appli[2]}`
  if (j.action === 'staff' && paires[0]) return `${paires[0][0]} : ${suite(paires[0][1][0], paires[0][1][1])}`
  if (j.action === 'création') return 'Compte ou staff créé'
  if (j.action === 'suppression') return 'Création annulée'
  const noms: Record<string, string> = { nom: 'Nom', qualite: 'Ce qu’il fait', equipes: 'Équipes', role: 'Rôle dans l’appli Nextar', full_name: 'Nom', email: 'Adresse e-mail' }
  const lus = paires.map(([k, [a, b]]) => `${noms[k] ?? k} : ${suite(a, b)}`)
  return lus.join(' · ') || j.action.charAt(0).toUpperCase() + j.action.slice(1)
}
