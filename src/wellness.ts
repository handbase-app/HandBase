/*
 * Wellness du matin et « Ma séance » (espace joueur, supabase/073_wellness.sql) : partie pure (ni Dexie ni React), testée par
 * tools/test-wellness.ts. Écrans : src/components/Wellness.tsx (le jeune, page /moi), src/pages/GroupWellness.tsx (le staff
 * du groupe) ; accès aux données : src/wellnessApi.ts.
 *
 * Champs (responsable du pôle, 08/11) : énergie générale, fraîcheur musculaire, humeur, qualité du sommeil (1 à 10) ;
 * « Douleurs, gênes » oui / non, et si oui : UNE LIGNE PAR ENDROIT (1 à 8 ; nom anatomique et côté du jeune, choisi sur une
 * silhouette face / dos, dans une liste, ou écrit), avec pour chacune ce que c'est (courbatures, gêne, douleur, contracture,
 * coup / choc, autre) et son intensité 1 à 10.
 * Demandé du lundi au vendredi, le matin ; le week-end n'est jamais un jour « demandé » (taux : completionRate).
 * « Ma séance » : intensité ressentie (RPE, 1 à 10) ET durée (obligatoire, le pôle note les deux) après une séance, plusieurs
 * par jour ; charge = RPE × durée.
 * Mots toujours positifs ou neutres (jamais d'étiquette négative sur un jeune) ; couleurs du staff par rapport à SA PROPRE
 * moyenne (jamais celle des autres). Données de santé de mineurs : fermé par défaut à l'échelle de l'installation (hb_config
 * « wellness » : { actif }), ouvert seulement en mode essai (données fictives) ; jamais envoyé à une IA.
 */
import type { PictoId, PictoSet } from './wellnessPictos'

// ---------- Constantes ----------

/** Réglage de l'installation (hb_config, clé « wellness » : { actif }) : fermé par défaut (décision juridique attendue). */
export const WELLNESS_KEY = 'wellness'
/** Mois du début de saison (9 = septembre) : un seul endroit à changer ; même valeur que hb_wellness_mois_saison() (073). */
export const SEASON_START_MONTH = 9
/** Jours gardés après la fin d'une saison avant la purge ; même valeur que hb_wellness_garde_jours() (073). */
export const WELLNESS_GRACE_DAYS = 30
/** Séances par jour au plus (même borne que le serveur). */
export const SESSIONS_PER_DAY = 6
/** Durée d'une séance : minutes, de 1 à 600. */
export const SESSION_MINUTES_MAX = 600
/** Précision d'une douleur (endroit écrit, ou « Autre ») : 80 caractères. */
export const PAIN_TEXT_MAX = 80
/** Endroits douloureux d'un jour : 8 au plus (une ligne chacun). */
export const PAIN_ENTRIES_MAX = 8
/** Moyenne personnelle : sur les 28 jours d'avant, avec au moins 3 réponses (sinon pas de couleur). */
export const OWN_AVERAGE_DAYS = 28
export const OWN_AVERAGE_MIN = 3
/** Écart à sa moyenne (sur 10) : jusqu'à −1, « comme d'habitude » ; jusqu'à −2,5, un peu en dessous ; au-delà, nettement. */
export const TONE_USUAL = 1
export const TONE_WELL_BELOW = 2.5
/** Charge : aiguë sur 7 jours, chronique = moyenne par semaine sur 28 jours ; zone habituelle du rapport 0,8 – 1,3. */
export const ACUTE_DAYS = 7
export const CHRONIC_DAYS = 28
export const RATIO_LOW = 0.8
export const RATIO_HIGH = 1.3
export const RATIO_VERY_HIGH = 1.5

// ---------- Questions ----------

export type WellnessKey = 'energie' | 'fraicheur' | 'humeur' | 'sommeil'

/** Les quatre notes du matin, dans l'ordre de l'écran (mêmes clés que hb_wl_scores, 073). */
export const WELLNESS_ITEMS: readonly { key: WellnessKey; label: string; short: string; abbr: string; hint: string }[] = [
  { key: 'energie', label: 'Énergie générale', short: 'Énergie', abbr: 'Éne.', hint: 'Ce matin' },
  { key: 'fraicheur', label: 'Fraîcheur musculaire', short: 'Fraîcheur', abbr: 'Fra.', hint: 'Jambes, muscles' },
  { key: 'humeur', label: 'Humeur', short: 'Humeur', abbr: 'Hum.', hint: 'Ton moral du jour' },
  { key: 'sommeil', label: 'Qualité du sommeil', short: 'Sommeil', abbr: 'Som.', hint: 'Ta nuit' },
]
export const WELLNESS_KEYS = WELLNESS_ITEMS.map((x) => x.key)

/** Mot (et émoji) d'une note de 1 à 10 : toujours positif ou neutre. */
export function scaleWord(v: number | undefined | null): { emoji: string; word: string } | null {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 10) return null
  if (v <= 2) return { emoji: '🔋', word: 'À recharger' }
  if (v <= 4) return { emoji: '🌱', word: 'Doucement' }
  if (v <= 6) return { emoji: '🙂', word: 'Correct' }
  if (v <= 8) return { emoji: '😊', word: 'Bien' }
  return { emoji: '🤩', word: 'Au top' }
}

// ---------- Mots du « tableau de bord de jeu » (Ma page du jeune, maquette du 09/11) ----------

/** Un niveau de jauge : gros émoji, mot en gros (toujours positif ou neutre). */
export interface LevelWord {
  emoji: string
  word: string
  /** Picto maison (direction A, 06/12) affiché à la place de l'émoji (src/components/WellnessPicto.tsx). */
  icon?: PictoId
}
/** Tranche d'une note de 1 à 10 : 0 (1-2), 1 (3-4), 2 (5-6), 3 (7-8), 4 (9-10) ; hors échelle : -1. */
export const levelBand = (v: number | undefined | null): number => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 10 ? Math.floor((v - 1) / 2) : -1)
const lw = (set: PictoSet, rows: readonly (readonly [string, string])[]): readonly LevelWord[] => rows.map(([emoji, word], i) => ({ emoji, word, icon: `${set}-${i}` as PictoId }))

/** Les 4 notes du matin, en jauge : petite question fun au-dessus, mot et émoji par tranche (1-2, 3-4, 5-6, 7-8, 9-10). */
export const LEVEL_WORDS: Record<WellnessKey, { question: string; levels: readonly LevelWord[] }> = {
  energie: {
    question: 'Ta batterie ce matin ?',
    levels: lw('energie', [
      ['🪫', 'À recharger'],
      ['🔋', 'En charge'],
      ['🔋', 'Batterie OK'],
      ['💪', 'Pleine forme'],
      ['⚡', 'Full charge'],
    ]),
  },
  fraicheur: {
    question: 'Tes jambes, elles disent quoi ?',
    levels: lw('fraicheur', [
      ['🦵', 'Jambes à reposer'],
      ['🦵', 'Ça tourne doucement'],
      ['🦵', 'Jambes OK'],
      ['💨', 'Jambes légères'],
      ['🔥', 'Jambes de feu'],
    ]),
  },
  humeur: {
    question: 'Ton mood du jour ?',
    levels: lw('humeur', [
      ['😐', 'Mood tranquille'],
      ['🙂', 'Ça va'],
      ['😄', 'Good vibes'],
      ['😁', 'Le sourire'],
      ['🤩', 'Au max'],
    ]),
  },
  sommeil: {
    question: 'Ta nuit, c’était comment ?',
    levels: lw('sommeil', [
      ['🌙', 'Nuit courte'],
      ['🌙', 'Nuit moyenne'],
      ['😴', 'Bonne nuit'],
      ['😴', 'Belle nuit'],
      ['👑', 'Nuit de champion'],
    ]),
  },
}
/** Jauge pas encore touchée : le mot invite. */
export const LEVEL_INVITE: LevelWord = { emoji: '👆', word: 'Touche ta jauge', icon: 'invite-0' }

/** Mot et émoji d'une note du matin (null : pas de note, ou hors échelle). */
export function levelWord(key: WellnessKey, v: number | undefined | null): LevelWord | null {
  const b = levelBand(v)
  return b < 0 ? null : LEVEL_WORDS[key].levels[b]
}

/** « Ma séance » en jauge : la question, puis le mot de l'intensité ressentie (RPE) par tranche. */
export const RPE_QUESTION = 'Ta séance, ça a chauffé comment ?'
export const RPE_LEVELS: readonly LevelWord[] = lw('rpe', [
  ['🛋️', 'Chill'],
  ['🚶', 'Tranquille'],
  ['🏃', 'Ça chauffe'],
  ['🔥', 'Grosse séance'],
  ['⚡', 'Hardcore'],
])
export function rpeLevel(v: number | undefined | null): LevelWord | null {
  const b = levelBand(v)
  return b < 0 ? null : RPE_LEVELS[b]
}
/** Note « top » de la jauge (9 ou 10) : segments en menthe. */
export const isTopLevel = (v: number | undefined | null) => levelBand(v) === 4

/** Intensité de la douleur (1 à 10) en mots. */
export function painWord(v: number | undefined | null): string | null {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 10) return null
  return v <= 3 ? 'Légère' : v <= 6 ? 'Moyenne' : 'Forte'
}
/** Niveau d'une intensité de douleur (couleur du staff, mêmes seuils que painWord). */
export type PainTone = 'light' | 'medium' | 'strong'
export const painTone = (v: number): PainTone => (v <= 3 ? 'light' : v <= 6 ? 'medium' : 'strong')

/** Intensité ressentie d'une séance (RPE 1 à 10) en mots, comme l'échelle CR-10 simplifiée. */
export function rpeWord(v: number | undefined | null): string | null {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 10) return null
  return v <= 2 ? 'Très facile' : v <= 4 ? 'Facile' : v <= 6 ? 'Moyenne' : v <= 8 ? 'Difficile' : 'Maximale'
}

// ---------- Endroits (noms anatomiques) et silhouette ----------

export type PainSide = 'g' | 'd'
export type BodyView = 'face' | 'dos'

/**
 * Endroits d'une douleur, du haut vers le bas (mêmes identifiants que hb_wl_zones_connues, 073). `sides` : endroit pair, le
 * côté (gauche / droite DU JEUNE) est alors obligatoire, avec l'accord du nom ; sinon, pas de côté. `aka` : mots de la
 * recherche (« cuisse », « talon »…). « autre » : endroit écrit par le jeune (texte obligatoire), en dernier recours.
 */
export interface BodyArea {
  id: string
  label: string
  sides?: { d: string; g: string }
  aka?: string
}
const pair = (d: string, g: string) => ({ d, g })
export const AREA_OTHER = 'autre'
export const BODY_AREAS: readonly BodyArea[] = [
  { id: 'tete', label: 'Tête', aka: 'crane visage machoire' },
  { id: 'nuque', label: 'Nuque / cou', aka: 'cervicales trapeze' },
  { id: 'epaule', label: 'Épaule', sides: pair('Épaule droite', 'Épaule gauche'), aka: 'clavicule coiffe' },
  { id: 'bras', label: 'Bras', sides: pair('Bras droit', 'Bras gauche'), aka: 'biceps triceps' },
  { id: 'coude', label: 'Coude', sides: pair('Coude droit', 'Coude gauche'), aka: 'avant bras' },
  { id: 'poignet', label: 'Poignet', sides: pair('Poignet droit', 'Poignet gauche'), aka: 'avant bras' },
  { id: 'main', label: 'Main / doigts', sides: pair('Main / doigts, côté droit', 'Main / doigts, côté gauche'), aka: 'doigt pouce' },
  { id: 'poitrine', label: 'Poitrine', aka: 'pectoraux cotes thorax' },
  { id: 'dos-haut', label: 'Dos (haut)', aka: 'omoplate dorsales' },
  { id: 'abdos', label: 'Abdominaux', aka: 'ventre abdos obliques' },
  { id: 'lombaires', label: 'Lombaires (bas du dos)', aka: 'reins lombalgie' },
  { id: 'hanche', label: 'Hanche', sides: pair('Hanche droite', 'Hanche gauche'), aka: 'bassin' },
  { id: 'aine', label: 'Aine / pubis', sides: pair('Aine / pubis, côté droit', 'Aine / pubis, côté gauche'), aka: 'pubalgie bassin' },
  { id: 'fessiers', label: 'Fessiers', sides: pair('Fessier droit', 'Fessier gauche'), aka: 'fesse' },
  { id: 'quadriceps', label: 'Quadriceps', sides: pair('Quadriceps droit', 'Quadriceps gauche'), aka: 'cuisse avant' },
  { id: 'ischios', label: 'Ischio-jambiers', sides: pair('Ischio-jambiers droits', 'Ischio-jambiers gauches'), aka: 'cuisse arriere ischios' },
  { id: 'adducteurs', label: 'Adducteurs', sides: pair('Adducteurs droits', 'Adducteurs gauches'), aka: 'cuisse interieur' },
  { id: 'genou', label: 'Genou', sides: pair('Genou droit', 'Genou gauche'), aka: 'rotule menisque' },
  { id: 'tibia', label: 'Tibia', sides: pair('Tibia droit', 'Tibia gauche'), aka: 'jambe periostite' },
  { id: 'mollet', label: 'Mollet', sides: pair('Mollet droit', 'Mollet gauche'), aka: 'jambe' },
  { id: 'achille', label: 'Tendon d’Achille', sides: pair('Tendon d’Achille droit', 'Tendon d’Achille gauche'), aka: 'talon' },
  { id: 'cheville', label: 'Cheville', sides: pair('Cheville droite', 'Cheville gauche'), aka: 'entorse' },
  { id: 'pied', label: 'Pied', sides: pair('Pied droit', 'Pied gauche'), aka: 'orteil talon voute plante' },
  { id: AREA_OTHER, label: 'Autre endroit' },
]
const AREA_BY_ID = new Map(BODY_AREAS.map((a) => [a.id, a]))
export const areaOf = (id: string) => AREA_BY_ID.get(id)
export const isPairedArea = (id: string) => !!AREA_BY_ID.get(id)?.sides

/** Minuscules sans accents (recherche). */
export const foldText = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Recherche dans la liste des endroits (nom, mots voisins, début de mot) ; vide : tous. « autre » toujours au bout. */
export function searchAreas(q: string): BodyArea[] {
  const words = foldText(q).split(' ').filter(Boolean)
  const hit = (a: BodyArea) => {
    const hay = foldText(`${a.label} ${a.aka ?? ''}`).split(' ')
    return words.every((w) => hay.some((h) => h.startsWith(w)))
  }
  return [...BODY_AREAS.filter((a) => a.id !== AREA_OTHER && hit(a)), AREA_BY_ID.get(AREA_OTHER)!]
}

/**
 * Points de la silhouette (repère 120 × 240), un par endroit et par côté. Toucher la silhouette choisit le point le plus
 * proche (zone de toucher bien plus large que le point). De face, la droite du jeune est à GAUCHE de l'écran ; de dos, à
 * droite. Le devant de la cuisse est le quadriceps, l'arrière l'ischio-jambiers, l'intérieur les adducteurs.
 */
export interface SilhouettePoint {
  area: string
  cote?: PainSide
  view: BodyView
  x: number
  y: number
}
/** Un endroit pair : `x` est l'abscisse de la droite du jeune vue DE FACE (moitié gauche de l'écran) ; de dos, elle passe de l'autre côté. */
const both = (area: string, view: BodyView, x: number, y: number): SilhouettePoint[] => {
  const xr = view === 'face' ? x : 120 - x
  return [
    { area, cote: 'd', view, x: xr, y },
    { area, cote: 'g', view, x: 120 - xr, y },
  ]
}
export const SILHOUETTE_POINTS: readonly SilhouettePoint[] = [
  { area: 'tete', view: 'face', x: 60, y: 15 },
  { area: 'nuque', view: 'face', x: 60, y: 32 },
  ...both('epaule', 'face', 38, 45),
  { area: 'poitrine', view: 'face', x: 60, y: 55 },
  ...both('bras', 'face', 28, 62),
  ...both('coude', 'face', 23, 80),
  ...both('poignet', 'face', 18, 103),
  ...both('main', 'face', 16, 122),
  { area: 'abdos', view: 'face', x: 60, y: 81 },
  ...both('hanche', 'face', 41, 99),
  ...both('aine', 'face', 54, 110),
  ...both('quadriceps', 'face', 45, 133),
  ...both('adducteurs', 'face', 55, 144),
  ...both('genou', 'face', 49, 166),
  ...both('tibia', 'face', 50, 192),
  ...both('cheville', 'face', 50, 213),
  ...both('pied', 'face', 48, 228),
  { area: 'tete', view: 'dos', x: 60, y: 15 },
  { area: 'nuque', view: 'dos', x: 60, y: 32 },
  ...both('epaule', 'dos', 38, 45),
  { area: 'dos-haut', view: 'dos', x: 60, y: 60 },
  ...both('bras', 'dos', 28, 62),
  ...both('coude', 'dos', 23, 80),
  ...both('poignet', 'dos', 18, 103),
  ...both('main', 'dos', 16, 122),
  { area: 'lombaires', view: 'dos', x: 60, y: 90 },
  ...both('fessiers', 'dos', 49, 113),
  ...both('ischios', 'dos', 49, 140),
  ...both('genou', 'dos', 49, 166),
  ...both('mollet', 'dos', 50, 189),
  ...both('achille', 'dos', 50, 210),
  ...both('pied', 'dos', 48, 228),
]
/** Point le plus proche de (x, y) sur une vue, à moins de `max` unités ; sinon null (toucher hors du corps). */
export function nearestPoint(view: BodyView, x: number, y: number, max = 20): SilhouettePoint | null {
  let best: SilhouettePoint | null = null
  let bd = max * max
  for (const p of SILHOUETTE_POINTS) {
    if (p.view !== view) continue
    const d = (p.x - x) ** 2 + (p.y - y) ** 2
    if (d <= bd) {
      bd = d
      best = p
    }
  }
  return best
}

// ---------- Douleurs : une ligne par endroit ----------

export type PainType = 'courbatures' | 'gene' | 'douleur' | 'contracture' | 'coup' | 'autre'
/** Ce que c'est (mots neutres ; mêmes identifiants que hb_wl_types, 073). */
export const PAIN_TYPES: readonly { id: PainType; label: string }[] = [
  { id: 'courbatures', label: 'Courbatures' },
  { id: 'gene', label: 'Gêne' },
  { id: 'douleur', label: 'Douleur' },
  { id: 'contracture', label: 'Contracture' },
  { id: 'coup', label: 'Coup / choc' },
  { id: 'autre', label: 'Autre' },
]
const TYPE_BY_ID = new Map(PAIN_TYPES.map((x) => [x.id, x]))
export const painTypeLabel = (id: string) => TYPE_BY_ID.get(id as PainType)?.label ?? id

/** Une douleur : un endroit (et son côté), ce que c'est, son intensité 1 à 10, une précision facultative. */
export interface PainEntry {
  zone: string
  cote?: PainSide
  type: PainType
  texte?: string
  intensite: number
}

/** « Ischio-jambiers droits » ; endroit écrit : son texte. */
export function painPlace(p: Pick<PainEntry, 'zone' | 'cote' | 'texte'>): string {
  if (p.zone === AREA_OTHER) return p.texte || 'Autre endroit'
  const a = AREA_BY_ID.get(p.zone)
  if (!a) return p.zone
  return a.sides && p.cote ? a.sides[p.cote] : a.label
}
/** « Ischio-jambiers droits · Contracture · 6/10 » (précision d'un « Autre » : « Autre : tiraillement »). */
export function painLine(p: PainEntry): string {
  const type = p.type === 'autre' && p.texte && p.zone !== AREA_OTHER ? `Autre : ${p.texte}` : painTypeLabel(p.type)
  return `${painPlace(p)} · ${type} · ${p.intensite}/10`
}
/** Clé d'un endroit (une seule ligne par endroit et par côté). */
export const painKey = (p: Pick<PainEntry, 'zone' | 'cote'>) => `${p.zone}:${p.cote ?? ''}`

// ---------- Ce que le jeune enregistre ----------

export type Scores = Partial<Record<WellnessKey, number>>

/** Le wellness d'un jour (une ligne par jeune et par jour). */
export interface WellnessEntry {
  playerId?: string
  day: string
  scores: Scores
  pain: boolean
  /** Douleur : une ligne par endroit (1 à 8), dans l'ordre choisi. */
  pains?: PainEntry[]
  /** Dernier enregistrement (ISO). */
  at?: string
}

/** Intensité la plus forte des douleurs du jour (null : pas de douleur). */
export const painMax = (e: Pick<WellnessEntry, 'pain' | 'pains'> | null | undefined): number | null =>
  e?.pain && e.pains?.length ? Math.max(...e.pains.map((p) => p.intensite)) : null

/** « Ma séance » : intensité ressentie ET durée (obligatoire : le pôle note les deux). */
export interface WellnessSession {
  id: string
  playerId?: string
  day: string
  rpe: number
  minutes: number
  at?: string
}

/** Ce que le formulaire envoie (avant nettoyage). */
export interface WellnessInput {
  scores?: Record<string, unknown>
  pain?: unknown
  pains?: unknown
}

const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi

/** Précision d'une douleur (une ligne) : caractères de contrôle, retours à la ligne et espaces répétés → une espace, 80 caractères. */
export function cleanPainText(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim().slice(0, PAIN_TEXT_MAX).trim()
  return s || undefined
}

/**
 * Une douleur valable (même règle que hb_wl_douleurs, 073) : endroit connu ; côté « g » / « d » obligatoire pour un endroit
 * pair, absent sinon ; type connu ; intensité entière 1 à 10 ; précision nettoyée (obligatoire pour « autre endroit ») ; les
 * autres clés sont ignorées. Illisible : null.
 */
export function cleanPain(v: unknown): PainEntry | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const r = v as Record<string, unknown>
  if (typeof r.zone !== 'string' || !AREA_BY_ID.has(r.zone)) return null
  const paired = isPairedArea(r.zone)
  if (paired ? r.cote !== 'g' && r.cote !== 'd' : r.cote !== undefined && r.cote !== null) return null
  if (typeof r.type !== 'string' || !TYPE_BY_ID.has(r.type as PainType)) return null
  if (!isInt(r.intensite, 1, 10)) return null
  if (r.texte !== undefined && r.texte !== null && typeof r.texte !== 'string') return null
  const texte = cleanPainText(r.texte)
  if (r.zone === AREA_OTHER && !texte) return null
  return { zone: r.zone, ...(paired ? { cote: r.cote as PainSide } : {}), type: r.type as PainType, ...(texte ? { texte } : {}), intensite: r.intensite }
}

/** Les douleurs d'un jour : 1 à 8, toutes valables, un endroit (et côté) une seule fois ; sinon null (refus « douleurs »). */
export function cleanPains(v: unknown): PainEntry[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > PAIN_ENTRIES_MAX) return null
  const out: PainEntry[] = []
  for (const x of v) {
    const p = cleanPain(x)
    if (!p || out.some((o) => painKey(o) === painKey(p))) return null
    out.push(p)
  }
  return out
}

/**
 * Nettoyage d'un wellness (même règle que hb_wellness_enregistrer, 073) : notes entières de 1 à 10 sur les clés connues ;
 * douleur : 1 à 8 lignes valables (sinon « douleurs ») ; sans douleur, aucune ligne ; au moins une note ou une douleur
 * (sinon « valeurs »).
 */
export function cleanEntry(input: WellnessInput, day: string): { ok: true; entry: WellnessEntry } | { ok: false; error: 'valeurs' | 'douleurs' } {
  const scores: Scores = {}
  for (const k of WELLNESS_KEYS) {
    const v = input.scores?.[k]
    if (isInt(v, 1, 10)) scores[k] = v
  }
  const pain = input.pain === true
  const entry: WellnessEntry = { day, scores, pain }
  if (pain) {
    const pains = cleanPains(input.pains)
    if (!pains) return { ok: false, error: 'douleurs' }
    entry.pains = pains
  }
  if (!Object.keys(scores).length && !pain) return { ok: false, error: 'valeurs' }
  return { ok: true, entry }
}

/** Une séance valable ? RPE entier 1 à 10 ET durée entière de 1 à 600 minutes. */
export function sessionOk(rpe: unknown, minutes: unknown): boolean {
  return isInt(rpe, 1, 10) && isInt(minutes, 1, SESSION_MINUTES_MAX)
}

/** Charge d'une séance : RPE × minutes. */
export const sessionLoad = (s: Pick<WellnessSession, 'rpe' | 'minutes'>) => s.rpe * s.minutes

/** Ce que le serveur (ou l'appareil) renvoie → un wellness ; ligne illisible : null. */
export function entryFromRow(r: Record<string, unknown> | null | undefined): WellnessEntry | null {
  if (!r || typeof r.day !== 'string' || !isDay(r.day)) return null
  const c = cleanEntry({ scores: (r.scores ?? {}) as Record<string, unknown>, pain: r.pain, pains: r.pains }, r.day)
  if (!c.ok) return null
  return { ...c.entry, ...(typeof r.playerId === 'string' ? { playerId: r.playerId } : {}), ...(typeof r.at === 'string' ? { at: r.at } : {}) }
}

/** Ce que le serveur (ou l'appareil) renvoie → une séance ; ligne illisible (sans durée comprise) : null. */
export function sessionFromRow(r: Record<string, unknown> | null | undefined): WellnessSession | null {
  if (!r || typeof r.id !== 'string' || typeof r.day !== 'string' || !isDay(r.day) || !sessionOk(r.rpe, r.minutes)) return null
  return {
    id: r.id,
    day: r.day,
    rpe: r.rpe as number,
    minutes: r.minutes as number,
    ...(typeof r.playerId === 'string' ? { playerId: r.playerId } : {}),
    ...(typeof r.at === 'string' ? { at: r.at } : {}),
  }
}

// ---------- Jours ----------

export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'))
const toUtc = (day: string) => Date.parse(day + 'T00:00:00Z')
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10)
/** Jour décalé de n jours (calendrier, sans fuseau). */
export const addDays = (day: string, n: number) => fromUtc(toUtc(day) + n * 86400000)
/** Nombre de jours de a à b (b − a). */
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / 86400000)
/** Jour de semaine (lundi → vendredi) ? */
export const isWeekday = (day: string) => {
  const d = new Date(toUtc(day)).getUTCDay()
  return d >= 1 && d <= 5
}

/** Jour du tableau du staff : aujourd'hui en semaine ; le week-end (rien n'est demandé), le dernier vendredi. */
export function staffDay(day: string): string {
  let d = day
  while (!isWeekday(d)) d = addDays(d, -1)
  return d
}

/** Début de la saison qui contient ce jour (1er septembre par défaut ; SEASON_START_MONTH). */
export function seasonStart(day: string, month = SEASON_START_MONTH): string {
  const y = Number(day.slice(0, 4))
  const m = Number(day.slice(5, 7))
  return `${m >= month ? y : y - 1}-${String(month).padStart(2, '0')}-01`
}

/** Premier jour gardé par la purge (même calcul que hb_wellness_purger, 073). */
export const purgeBefore = (today: string) => seasonStart(addDays(today, -WELLNESS_GRACE_DAYS))

/**
 * Taux de réponse sur les JOURS DE SEMAINE d'une période [from, to] (bornes comprises) : jours demandés (lundi → vendredi),
 * jours répondus (jours de semaine distincts de la période), taux (null s'il n'y a aucun jour demandé). Pur et réutilisable
 * (jauge de la saison plus tard) ; aucun écran de récompense ici.
 */
export function completionRate(
  answeredDays: Iterable<string>,
  from: string,
  to: string,
  /** Jour demandé (par défaut lundi → vendredi) ; la lampe passe isRequestedDay (src/lamp.ts : vacances scolaires et fériés retirés). */
  requestedDay: (day: string) => boolean = isWeekday,
): { requested: number; answered: number; rate: number | null } {
  if (!isDay(from) || !isDay(to) || to < from) return { requested: 0, answered: 0, rate: null }
  let requested = 0
  for (let d = from; d <= to; d = addDays(d, 1)) if (requestedDay(d)) requested++
  const seen = new Set<string>()
  for (const d of answeredDays) if (isDay(d) && d >= from && d <= to && requestedDay(d)) seen.add(d)
  return { requested, answered: seen.size, rate: requested ? seen.size / requested : null }
}

// ---------- Moyenne personnelle et couleurs ----------

/** Moyenne d'une note sur les `days` jours AVANT `day` (sans lui) ; moins de `min` réponses : null. */
export function ownAverage(entries: readonly WellnessEntry[], key: WellnessKey, day: string, days = OWN_AVERAGE_DAYS, min = OWN_AVERAGE_MIN): number | null {
  const from = addDays(day, -days)
  const vs = entries.filter((e) => e.day < day && e.day >= from && typeof e.scores[key] === 'number').map((e) => e.scores[key] as number)
  return vs.length >= min ? vs.reduce((a, b) => a + b, 0) / vs.length : null
}

/** Ton d'une note par rapport à SA moyenne : « usual » (vert : comme d'habitude ou mieux), « below » (ambre), « wellBelow » (rouge doux), « none ». */
export type Tone = 'usual' | 'below' | 'wellBelow' | 'none'
export function toneVsAverage(value: number | undefined | null, avg: number | null | undefined): Tone {
  if (typeof value !== 'number' || typeof avg !== 'number') return 'none'
  const d = value - avg
  if (d >= -TONE_USUAL) return 'usual'
  if (d > -TONE_WELL_BELOW) return 'below'
  return 'wellBelow'
}
/** Mots du staff pour un ton (jamais une étiquette dure). */
export const TONE_WORDS: Record<Tone, string> = {
  usual: 'comme d’habitude ou mieux',
  below: 'un peu en dessous de sa moyenne',
  wellBelow: 'nettement en dessous de sa moyenne',
  none: 'pas encore de moyenne (moins de 3 réponses)',
}

/** « 7,2 » : une décimale, virgule. */
export const fmt1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('fr-FR', { maximumFractionDigits: 1 })

// ---------- Charge (RPE × durée) ----------

export type ChargeTone = 'usual' | 'more' | 'muchMore' | 'less' | 'none'
export interface ChargeSummary {
  /** Charge des 7 derniers jours (aujourd'hui compris). */
  acute: number
  /** Moyenne par semaine sur les 28 derniers jours. */
  chronicWeekly: number
  /** Rapport aiguë / chronique (null : pas assez d'historique). */
  ratio: number | null
  tone: ChargeTone
  /** Séances des 7 derniers jours. */
  sessions7: number
}
export function chargeSummary(sessions: readonly WellnessSession[], today: string): ChargeSummary {
  const fromA = addDays(today, -(ACUTE_DAYS - 1))
  const fromC = addDays(today, -(CHRONIC_DAYS - 1))
  let acute = 0
  let chronic = 0
  let sessions7 = 0
  for (const s of sessions) {
    if (s.day > today || s.day < fromC) continue
    const l = sessionLoad(s)
    chronic += l
    if (s.day >= fromA) {
      sessions7++
      acute += l
    }
  }
  const chronicWeekly = chronic / (CHRONIC_DAYS / 7)
  const ratio = chronicWeekly > 0 ? acute / chronicWeekly : null
  return { acute, chronicWeekly, ratio, tone: chargeTone(ratio), sessions7 }
}
export function chargeTone(ratio: number | null): ChargeTone {
  if (ratio === null || !Number.isFinite(ratio)) return 'none'
  if (ratio > RATIO_VERY_HIGH) return 'muchMore'
  if (ratio > RATIO_HIGH) return 'more'
  if (ratio < RATIO_LOW) return 'less'
  return 'usual'
}
export const CHARGE_WORDS: Record<ChargeTone, string> = {
  usual: 'habituelle',
  more: 'plus élevée que d’habitude',
  muchMore: 'nettement plus élevée que d’habitude',
  less: 'plus légère que d’habitude',
  none: 'pas encore assez de séances',
}

// ---------- Tableau du staff ----------

export interface StaffRow {
  /** Réponse du jour (absente : pas encore répondu aujourd'hui). */
  today: WellnessEntry | null
  avg: Record<WellnessKey, number | null>
  tones: Record<WellnessKey, Tone>
  charge: ChargeSummary
  /** Dernière réponse (jour), pour « dernière réponse le … ». */
  lastDay: string | null
}
export function staffRow(entries: readonly WellnessEntry[], sessions: readonly WellnessSession[], today: string): StaffRow {
  const t = entries.find((e) => e.day === today) ?? null
  const avg = {} as Record<WellnessKey, number | null>
  const tones = {} as Record<WellnessKey, Tone>
  for (const k of WELLNESS_KEYS) {
    avg[k] = ownAverage(entries, k, today)
    tones[k] = toneVsAverage(t?.scores[k], avg[k])
  }
  const lastDay = entries.reduce<string | null>((m, e) => (e.day <= today && (!m || e.day > m) ? e.day : m), null)
  return { today: t, avg, tones, charge: chargeSummary(sessions, today), lastDay }
}

/**
 * Ordre du tableau : douleur signalée d'abord (la plus forte intensité en premier), puis le plus de notes nettement en
 * dessous, puis un peu, puis répondu, puis le nom (pas encore répondu : 1000).
 */
export function staffRank(r: StaffRow): number {
  if (!r.today) return 1000
  const n = (x: Tone) => WELLNESS_KEYS.filter((k) => r.tones[k] === x).length
  const max = painMax(r.today)
  return (max !== null ? -100 - max * 50 : 100) - n('wellBelow') * 10 - n('below')
}

// ---------- Forme du jour (tableau du groupe, src/pages/GroupWellness.tsx ; test : tools/test-forme.ts) ----------

/** Picto de chaque note du matin (tableau du staff) : énergie, fraîcheur musculaire, humeur, sommeil. */
export const WELLNESS_PICTO: Record<WellnessKey, string> = { energie: '⚡', fraicheur: '🦵', humeur: '😊', sommeil: '🌙' }

/** Poids de la gêne dans la forme du jour : on retire un quart de l'intensité la plus forte (gêne 8/10 : −2). */
export const FORME_PAIN_WEIGHT = 0.25

/** Forme du jour d'un joueur, sur 10 (une décimale). */
export interface Forme {
  /** 1 à 10, une décimale. */
  value: number
  /** Moyenne des notes données (sans la gêne). */
  notes: number
  /** Nombre de notes données (1 à 4). */
  count: number
  /** Gêne la plus forte du jour (null : aucune). */
  pain: number | null
  /** Ce que la gêne retire (0 sans gêne). */
  minus: number
}

const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * « Forme du jour », sur 10 : moyenne des notes du matin données (énergie, fraîcheur, humeur, sommeil ; toutes dans le même
 * sens : plus haut = mieux), moins un quart de la gêne la plus forte du jour (FORME_PAIN_WEIGHT), bornée à 1 … 10, une
 * décimale. Aucune note ce jour-là (pas de réponse, ou une gêne seule) : null.
 */
export function formeDuJour(e: Pick<WellnessEntry, 'scores' | 'pain' | 'pains'> | null | undefined): Forme | null {
  if (!e) return null
  const vs = WELLNESS_KEYS.map((k) => e.scores[k]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (!vs.length) return null
  const notes = vs.reduce((a, b) => a + b, 0) / vs.length
  const pain = painMax(e)
  const minus = pain !== null ? pain * FORME_PAIN_WEIGHT : 0
  return { value: round1(Math.max(1, Math.min(10, notes - minus))), notes: round1(notes), count: vs.length, pain, minus }
}

/** Tranche d'une forme (décimale permise) : 0 (moins de 3), 1 (3 à 4,9), 2 (5 à 6,9), 3 (7 à 8,9), 4 (9 et plus). */
export const formeBand = (v: number): number => Math.max(0, Math.min(4, Math.floor((v - 1) / 2)))

/** Mot (et émoji) d'une forme : ceux de la jauge « énergie » du jeune (LEVEL_WORDS), toujours positifs ou neutres. */
export const formeWord = (v: number): LevelWord => LEVEL_WORDS.energie.levels[formeBand(v)]

/** Comment la forme est calculée (bulle, title, légende). */
export const FORME_HOW =
  'Forme du jour, sur 10 : moyenne de ses notes du matin (énergie, fraîcheur, humeur, sommeil), moins un quart de sa gêne la plus forte (gêne 8/10 : −2).'

/** « Forme du jour 6,8/10 · Batterie OK — notes 7,5 de moyenne, gêne 3/10 : −0,8. » (title de la pastille). */
export function formeTitle(f: Forme): string {
  const parts = [`notes ${fmt1(f.notes)} de moyenne${f.count < WELLNESS_KEYS.length ? ` (${f.count} sur ${WELLNESS_KEYS.length})` : ''}`]
  if (f.pain !== null) parts.push(`gêne ${f.pain}/10 : −${fmt1(f.minus)}`)
  return `Forme du jour ${fmt1(f.value)}/10 · ${formeWord(f.value).word} — ${parts.join(', ')}. ${FORME_HOW}`
}

/** Le groupe ce jour-là : réponses, forme moyenne, moyenne de chaque note (null : personne ne l'a donnée). */
export interface GroupDay {
  answered: number
  forme: number | null
  avg: Record<WellnessKey, number | null>
}
export function groupDay(entries: readonly (WellnessEntry | null | undefined)[]): GroupDay {
  const got = entries.filter((e): e is WellnessEntry => !!e)
  const formes = got.map(formeDuJour).filter((f): f is Forme => !!f)
  const avg = {} as Record<WellnessKey, number | null>
  for (const k of WELLNESS_KEYS) {
    const vs = got.map((e) => e.scores[k]).filter((v): v is number => typeof v === 'number')
    avg[k] = vs.length ? round1(vs.reduce((a, b) => a + b, 0) / vs.length) : null
  }
  return { answered: got.length, forme: formes.length ? round1(formes.reduce((a, f) => a + f.value, 0) / formes.length) : null, avg }
}

// ---------- Le groupe dans le temps (jauges du tableau du staff ; test : tools/test-wellness-periodes.ts) ----------
//
// La moyenne du groupe le jour choisi, face à la moyenne des 7 derniers jours, des 30 derniers jours et de la même période
// l'année d'avant (4 semaines autour du même jour, 52 semaines plus tôt : même jour de la semaine). Moyennes de TOUTES les
// réponses de la période (chaque réponse compte une fois), forme : moyenne des formes du jour (formeDuJour, inchangée).
// Serveur : supabase/082_wellness_groupe_moyennes.sql (hb_wellness_groupe_moyennes), même calcul ; mode essai : ici.

/** Repères de la jauge : 7 derniers jours, 30 derniers jours, même période l'an dernier. */
export type PeriodKey = 'semaine' | 'mois' | 'an'
export const PERIOD_KEYS: readonly PeriodKey[] = ['semaine', 'mois', 'an']
/** Libellé court du repère (sous la jauge) et libellé long (bulle, légende). */
export const PERIOD_LABEL: Record<PeriodKey, { short: string; long: string; vs: string }> = {
  semaine: { short: '7 j', long: '7 derniers jours', vs: 'les 7 derniers jours' },
  mois: { short: '30 j', long: '30 derniers jours', vs: 'les 30 derniers jours' },
  an: { short: '1 an', long: 'même période l’an dernier', vs: 'l’an dernier' },
}
/** Même période l'an dernier : 52 semaines plus tôt (même jour de la semaine), 14 jours de part et d'autre. */
export const LAST_YEAR_SHIFT = 364
export const LAST_YEAR_HALF = 14
/** Écart « net » entre le jour et un repère (sur 10) : un point, comme TONE_USUAL. */
export const PERIOD_GAP = 1

/** Bornes (comprises) de chaque repère pour un jour. */
export function periodBounds(day: string): Record<PeriodKey, { from: string; to: string }> {
  const ly = addDays(day, -LAST_YEAR_SHIFT)
  return {
    semaine: { from: addDays(day, -6), to: day },
    mois: { from: addDays(day, -29), to: day },
    an: { from: addDays(ly, -LAST_YEAR_HALF), to: addDays(ly, LAST_YEAR_HALF) },
  }
}

/** Le groupe sur une période : réponses, joueurs qui ont répondu, moyenne de chaque note et de la forme (null : aucune). */
export interface GroupPeriod {
  from: string
  to: string
  answers: number
  players: number
  avg: Record<WellnessKey, number | null>
  forme: number | null
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Moyennes du groupe sur [from, to] (bornes comprises), à partir des réponses de chacun (deux décimales). Pur. */
export function groupPeriod(byPlayer: Iterable<readonly WellnessEntry[]>, from: string, to: string): GroupPeriod {
  const sums = {} as Record<WellnessKey, { s: number; n: number }>
  for (const k of WELLNESS_KEYS) sums[k] = { s: 0, n: 0 }
  let answers = 0
  let players = 0
  let fs = 0
  let fn = 0
  for (const list of byPlayer) {
    let mine = 0
    for (const e of list) {
      if (e.day < from || e.day > to) continue
      mine++
      for (const k of WELLNESS_KEYS) {
        const v = e.scores[k]
        if (typeof v === 'number') {
          sums[k].s += v
          sums[k].n++
        }
      }
      const f = formeDuJour(e)
      if (f) {
        fs += f.value
        fn++
      }
    }
    answers += mine
    if (mine) players++
  }
  const avg = {} as Record<WellnessKey, number | null>
  for (const k of WELLNESS_KEYS) avg[k] = sums[k].n ? round2(sums[k].s / sums[k].n) : null
  return { from, to, answers, players, avg, forme: fn ? round2(fs / fn) : null }
}

/**
 * Mini-courbes de « Le groupe dans le temps » (maquette 10, direction C, choix de Geoffroy du 11/12) : la moyenne du groupe
 * jour par jour sur [from, to], même calcul que les repères (groupPeriod sur un seul jour). Jours de semaine seulement
 * (les jeunes répondent du lundi au vendredi) ; un jour sans réponse est sauté : la courbe relie les jours qui en ont, sans
 * trou ni chute à zéro. Pur (test : tools/test-wellness-courbes.ts).
 */
export function groupSeries(byPlayer: readonly (readonly WellnessEntry[])[], from: string, to: string): { day: string; p: GroupPeriod }[] {
  const out: { day: string; p: GroupPeriod }[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!isWeekday(d)) continue
    const p = groupPeriod(byPlayer, d, d)
    if (p.answers) out.push({ day: d, p })
  }
  return out
}
/** Valeurs d'un critère dans une série (forme, ou une note), jours sans cette valeur sautés. */
export function seriesOf(series: readonly { day: string; p: GroupPeriod }[], key: WellnessKey | 'forme'): { day: string; v: number }[] {
  return series.flatMap(({ day, p }) => {
    const v = key === 'forme' ? p.forme : p.avg[key]
    return v === null ? [] : [{ day, v }]
  })
}
/** Moins de jours avec des réponses dans la fenêtre : pas de courbe (elle ne dirait rien), une barre simple à la place. */
export const CURVE_MIN_DAYS = 7
export const showCurve = (points: readonly unknown[]) => points.length >= CURVE_MIN_DAYS

/** Une jauge : la valeur du jour et ses repères (null : pas de réponse sur la période, ou repère pas lisible). */
export interface Gauge {
  value: number | null
  refs: Record<PeriodKey, number | null>
}

/** Ce qui ressort d'une jauge : le repère le plus parlant (l'an dernier d'abord, puis le mois, puis la semaine) à un point ou plus. */
export interface GaugeGap {
  ref: PeriodKey
  /** Jour − repère (positif : plus haut). */
  diff: number
}
export function gaugeGap(g: Gauge): GaugeGap | null {
  if (g.value === null) return null
  for (const ref of ['an', 'mois', 'semaine'] as const) {
    const r = g.refs[ref]
    if (r === null) continue
    const diff = round1(g.value - r)
    if (Math.abs(diff) >= PERIOD_GAP) return { ref, diff }
  }
  return null
}

/** « 1,5 de moins que l’an dernier (7,4) » / « 1,2 de plus que les 30 derniers jours (5,9) » : mots neutres. */
export function gapText(gap: GaugeGap, refValue: number): string {
  return `${fmt1(Math.abs(gap.diff))} de ${gap.diff < 0 ? 'moins' : 'plus'} que ${PERIOD_LABEL[gap.ref].vs} (${fmt1(refValue)})`
}

/** Petites barres de la carte d'un joueur : sa forme des `n` derniers jours de semaine jusqu'à `day` (null : pas de réponse). */
export function formeTrend(entries: readonly WellnessEntry[], day: string, n = 10): { day: string; forme: number | null }[] {
  const byDay = new Map(entries.map((e) => [e.day, e]))
  const out: { day: string; forme: number | null }[] = []
  for (let d = staffDay(day); out.length < n; d = staffDay(addDays(d, -1))) out.push({ day: d, forme: formeDuJour(byDay.get(d))?.value ?? null })
  return out.reverse()
}

/** Jour de semaine d'avant (‹) et d'après (›, jamais après `last`) dans le choix du jour du tableau. */
export const prevStaffDay = (day: string) => staffDay(addDays(day, -1))
export function nextStaffDay(day: string, last: string): string | null {
  let d = addDays(day, 1)
  while (!isWeekday(d)) d = addDays(d, 1)
  return d <= last ? d : null
}

// ---------- Fiche du joueur, côté staff (onglet Wellness, src/components/PlayerWellness.tsx) ----------

/** Jours montrés dans l'onglet Wellness de la fiche (4 semaines). */
export const FICHE_DAYS = 28

export interface FicheDay {
  day: string
  /** Lundi → vendredi (le week-end, rien n'est demandé : jamais « manquant »). */
  weekday: boolean
  entry: WellnessEntry | null
  /** Intensité la plus forte d'une douleur ce jour-là (null : aucune). */
  pain: number | null
}

export interface PlayerWellnessView {
  /** Réponse mise en avant : celle d'aujourd'hui, sinon la dernière (null : aucune sur la période lue). */
  focus: { day: string; isToday: boolean; entry: WellnessEntry; tones: Record<WellnessKey, Tone>; avg: Record<WellnessKey, number | null> } | null
  /** Les `days` derniers jours, du plus ancien à aujourd'hui (tous les jours du calendrier). */
  days: FicheDay[]
  /** Sa moyenne de chaque note sur ces jours (null : aucune réponse). */
  avg: Record<WellnessKey, number | null>
  /**
   * Taux de réponse sur les jours de semaine de la période (completionRate) : depuis le début de la période ou l'activation
   * du wellness (`since`) ; jusqu'à aujourd'hui s'il a déjà répondu (ou le week-end), sinon hier (la matinée n'est pas finie).
   */
  rate: { requested: number; answered: number; rate: number | null; from: string; to: string }
  /** Ses séances de la période, la plus récente en premier. */
  sessions: WellnessSession[]
  /** Charge des 7 derniers jours comparée à sa moyenne par semaine sur 28 jours (mêmes mots que le tableau du groupe). */
  charge: ChargeSummary
}

/** Onglet Wellness de la fiche : réponse du jour (ou la dernière), 4 semaines, séances, charge, taux de réponse. Pur. */
export function playerWellnessView(
  entries: readonly WellnessEntry[],
  sessions: readonly WellnessSession[],
  today: string,
  /** `requestedDay` : jours demandés du taux (par défaut lundi → vendredi ; la fiche passe aussi les vacances scolaires et
   *  les jours fériés de la zone du pôle, src/lamp.ts : isRequestedDay). */
  opts: { days?: number; since?: string; requestedDay?: (day: string) => boolean } = {},
): PlayerWellnessView {
  const n = Math.max(1, opts.days ?? FICHE_DAYS)
  const from = addDays(today, -(n - 1))
  const known = entries.filter((e) => e.day <= today)
  const byDay = new Map(known.map((e) => [e.day, e]))
  const days: FicheDay[] = []
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const entry = byDay.get(d) ?? null
    days.push({ day: d, weekday: isWeekday(d), entry, pain: painMax(entry) })
  }
  const avg = {} as Record<WellnessKey, number | null>
  for (const k of WELLNESS_KEYS) {
    const vs = days.map((x) => x.entry?.scores[k]).filter((v): v is number => typeof v === 'number')
    avg[k] = vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null
  }
  const row = staffRow(known, [], today)
  const focusDay = row.today ? today : row.lastDay
  let focus: PlayerWellnessView['focus'] = null
  if (focusDay) {
    const r = focusDay === today ? row : staffRow(known, [], focusDay)
    focus = { day: focusDay, isToday: focusDay === today, entry: r.today!, tones: r.tones, avg: r.avg }
  }
  const rFrom = opts.since && isDay(opts.since) && opts.since > from ? opts.since : from
  const rTo = byDay.has(today) || !isWeekday(today) ? today : addDays(today, -1)
  const rate = { ...completionRate(byDay.keys(), rFrom, rTo, opts.requestedDay), from: rFrom, to: rTo }
  const list = sessions.filter((s) => s.day >= from && s.day <= today).sort((a, b) => b.day.localeCompare(a.day) || (b.at ?? '').localeCompare(a.at ?? ''))
  return { focus, days, avg, rate, sessions: list, charge: chargeSummary(sessions, today) }
}

/** Groupes du wellness d'une fiche, dans l'ordre de l'onglet : le groupe Pôle d'abord, puis par nom. */
export function orderWellnessGroups<G extends { name: string; poleUnitId?: string }>(groups: readonly G[]): G[] {
  return [...groups].sort((a, b) => Number(!a.poleUnitId) - Number(!b.poleUnitId) || a.name.localeCompare(b.name, 'fr'))
}

/** Phrase neutre du taux de réponse : « 18 jours sur 20 demandés (lundi → vendredi) ». */
export function rateLine(r: Pick<PlayerWellnessView['rate'], 'requested' | 'answered'>, schoolDays = false): string {
  if (!r.requested) return 'Aucun jour demandé sur la période.'
  return `${r.answered} jour${r.answered > 1 ? 's' : ''} sur ${r.requested} demandé${r.requested > 1 ? 's' : ''} (${schoolDays ? 'jours de classe, hors vacances et jours fériés' : 'lundi → vendredi'})`
}

// ---------- Historique du jeune (14 jours) ----------

export interface MyHistory {
  /** Ses réponses des 14 derniers jours, la plus récente en premier. */
  days: WellnessEntry[]
  /** Moyenne des 14 jours et moyenne de tout ce qui est connu (28 jours), par note. */
  recent: Record<WellnessKey, number | null>
  usual: Record<WellnessKey, number | null>
  /** Une phrase positive. */
  line: string
}
export function myHistory(entries: readonly WellnessEntry[], today: string, days = 14): MyHistory {
  const from = addDays(today, -(days - 1))
  const mine = entries.filter((e) => e.day <= today).sort((a, b) => b.day.localeCompare(a.day))
  const recentList = mine.filter((e) => e.day >= from)
  const mean = (list: readonly WellnessEntry[], k: WellnessKey) => {
    const vs = list.map((e) => e.scores[k]).filter((v): v is number => typeof v === 'number')
    return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null
  }
  const recent = {} as Record<WellnessKey, number | null>
  const usual = {} as Record<WellnessKey, number | null>
  for (const k of WELLNESS_KEYS) {
    recent[k] = mean(recentList, k)
    usual[k] = mean(mine, k)
  }
  let line: string
  if (!recentList.length) line = 'Tes réponses apparaîtront ici, jour après jour.'
  else if (mine.length < OWN_AVERAGE_MIN) line = 'Merci ! Après quelques matins, tu verras ici tes habitudes.'
  else {
    const lower = WELLNESS_KEYS.filter((k) => recent[k] !== null && usual[k] !== null && (recent[k] as number) < (usual[k] as number) - TONE_USUAL)
    line = lower.length
      ? 'Quelques jours plus doux que d’habitude : écoute ton corps, et parles-en à ton encadrant si tu en as besoin.'
      : 'Belle régularité : tes derniers jours sont au niveau de tes habitudes, ou au-dessus.'
  }
  return { days: recentList, recent, usual, line }
}

// ---------- Réglage de l'installation ----------

type ConfigRow = { id: string; key?: string; value: unknown; deleted?: boolean }
/** Wellness ouvert sur l'installation ? Mode essai ou sans serveur : toujours (données fictives) ; sinon hb_config « wellness ». */
export function wellnessEnabledOf(rows: readonly ConfigRow[] = [], opts: { trial?: boolean; local?: boolean } = {}): boolean {
  if (opts.trial || opts.local) return true
  const row = rows.find((r) => !r.deleted && (r.key ?? r.id) === WELLNESS_KEY)
  const v = row?.value
  return !!v && typeof v === 'object' && (v as Record<string, unknown>).actif === true
}

// ---------- Refus du serveur ----------

export const WELLNESS_ERRORS: Record<string, string> = {
  wellness_ferme: 'Réservé aux essais pour l’instant.',
  pas_demande: 'Le wellness n’est pas demandé dans ton groupe.',
  valeurs: 'Choisis au moins une réponse.',
  douleurs: `Pour chaque endroit, dis ce que c’est et son intensité (${PAIN_ENTRIES_MAX} endroits au plus).`,
  jour_ferme: 'Ce jour-là ne se modifie plus.',
  trop: `${SESSIONS_PER_DAY} séances par jour au plus.`,
  seance_inconnue: 'Séance introuvable (déjà retirée ?).',
  trop_long: 'Réponse trop longue.',
  groupe_inconnu: 'Groupe introuvable, ou tu n’en es pas l’encadrant.',
  pas_joueur: 'Réservé au compte du jeune.',
  sans_fiche: 'Ton compte n’est pas encore relié à ta fiche.',
  periode: 'Ce jour-là n’est pas lisible (trop ancien, ou à venir).',
}
/** Fonction ou table absente (script 073 pas passé) : la section se tait. */
export const wellnessMissing = (code?: string) => code === 'PGRST202' || code === 'PGRST205' || code === '42P01' || code === '42883'
export function wellnessErrorText(message?: string | null, code?: string): string {
  if (wellnessMissing(code)) return 'Le wellness n’est pas encore en place sur ce serveur.'
  const k = (message ?? '').trim()
  return WELLNESS_ERRORS[k] ?? (k ? `Impossible : ${k}` : 'Impossible (connexion internet ?).')
}

// ---------- Sur l'appareil (mode essai, fiches de démonstration) ----------

/** Enregistre le wellness du jour dans une liste (un par jour, aujourd'hui seulement : même règle que le serveur). */
export function saveEntryLocal(list: readonly WellnessEntry[], input: WellnessInput, today: string, at: string): { ok: true; list: WellnessEntry[]; saved: WellnessEntry } | { ok: false; error: string } {
  const c = cleanEntry(input, today)
  if (!c.ok) return { ok: false, error: c.error }
  const saved = { ...c.entry, at }
  return { ok: true, saved, list: [saved, ...list.filter((e) => e.day !== today)].sort((a, b) => b.day.localeCompare(a.day)) }
}

/** Ajoute ou modifie une séance d'aujourd'hui ou d'hier (6 par jour au plus). */
export function saveSessionLocal(
  list: readonly WellnessSession[],
  s: { id?: string; day: string; rpe: number; minutes: number },
  today: string,
  newId: () => string,
  at: string,
): { ok: true; list: WellnessSession[]; saved: WellnessSession } | { ok: false; error: string } {
  if (s.day !== today && s.day !== addDays(today, -1)) return { ok: false, error: 'jour_ferme' }
  if (!sessionOk(s.rpe, s.minutes)) return { ok: false, error: 'valeurs' }
  const open = (x: WellnessSession) => x.day === today || x.day === addDays(today, -1)
  if (s.id && !list.some((x) => x.id === s.id && open(x))) return { ok: false, error: 'seance_inconnue' }
  if (!s.id && list.filter((x) => x.day === s.day).length >= SESSIONS_PER_DAY) return { ok: false, error: 'trop' }
  const saved: WellnessSession = { id: s.id ?? newId(), day: s.day, rpe: s.rpe, minutes: s.minutes, at }
  return { ok: true, saved, list: [saved, ...list.filter((x) => x.id !== saved.id)].sort((a, b) => b.day.localeCompare(a.day) || (b.at ?? '').localeCompare(a.at ?? '')) }
}

/** Retire une séance d'aujourd'hui ou d'hier. */
export function removeSessionLocal(list: readonly WellnessSession[], id: string, today: string): { ok: true; list: WellnessSession[] } | { ok: false; error: string } {
  const s = list.find((x) => x.id === id)
  if (!s) return { ok: false, error: 'seance_inconnue' }
  if (s.day !== today && s.day !== addDays(today, -1)) return { ok: false, error: 'jour_ferme' }
  return { ok: true, list: list.filter((x) => x.id !== id) }
}

// ---------- Copie RGPD du jeune ----------

/** Son wellness et ses séances, dans « Télécharger mes données » (jamais dans un export du staff). */
export function myWellnessExport(entries: readonly WellnessEntry[], sessions: readonly WellnessSession[]) {
  return {
    wellness: [...entries]
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((e) => ({
        jour: e.day,
        energieGenerale: e.scores.energie ?? null,
        fraicheurMusculaire: e.scores.fraicheur ?? null,
        humeur: e.scores.humeur ?? null,
        qualiteDuSommeil: e.scores.sommeil ?? null,
        douleursGenes: e.pain,
        ...(e.pain
          ? {
              douleurs: (e.pains ?? []).map((p) => ({
                endroit: painPlace(p),
                ceQueCEst: painTypeLabel(p.type),
                ...(p.texte && p.zone !== AREA_OTHER ? { precision: p.texte } : {}),
                intensite: p.intensite,
              })),
            }
          : {}),
      })),
    mesSeances: [...sessions]
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((s) => ({ jour: s.day, intensiteRessentie: s.rpe, dureeEnMinutes: s.minutes, charge: sessionLoad(s) })),
  }
}
