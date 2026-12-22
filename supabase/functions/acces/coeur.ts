// Cœur de la fonction « acces » (index.ts) : la page Accès (22/12, maquette 80) et LE CONTRAT des droits pour les autres
// applis de la suite. Pur (aucune dépendance) : utilisé par la fonction (Deno) et par le test (npx jiti tools/test-acces.ts).
//
// Les droits sont dans la vraie base (supabase/090) ; les comptes Nextar, sur le serveur des comptes (supabase/091). Cette
// fonction est le seul lien entre les deux. Trois façons de l'appeler, toujours en POST :
//
// 1. L'ADMINISTRATEUR, depuis la page Accès (Authorization : sa session de l'appli) : { action, … }. C'est la BASE qui vérifie
//    qu'il est administrateur (fonctions hb_acces_* appelées avec SA session), avant tout geste sur le serveur des comptes.
//      creer       { nom, email, qualite? }   fiche, puis compte Nextar ouvert et relié  → { personne, relie }
//      relier      { personne }               ouvre ou retrouve le compte Nextar d'une fiche → { relie }
//      etat        { personne }               façons de se connecter, clés d'accès, appareils → { compte }
//      nommer      { personne, nom, qualite? } le même nom dans la base et sur le compte → { nom }
//      deconnecter { personne, session? }     un appareil ou tous, des deux côtés → { ok }
//      retablir    { personne }               clés d'accès retirées, tous les appareils déconnectés → { ok }
//      annuler     { personne }               création toute neuve effacée → { ok }
//
// 2. UNE PERSONNE, depuis une autre appli : { action: 'droits', appli, jeton } ; jeton = jeton d'accès de son compte Nextar.
//    Vérifié comme dans « compte-nextar » (verifierJeton : signature, durée, émetteur, session encore ouverte) ; un jeton délivré
//    pour une appli (client_id) ne lit que les droits de CETTE appli (réglage ACCES_CLIENTS). → droits (voir Droits).
//
// 3. LE SERVEUR D'UNE APPLI (Studio sur le PC, Training…) : { action: 'registre', appli } et l'en-tête X-Nextar-Cle : sa clé, dont
//    seule l'empreinte SHA-256 est en réglage (ACCES_CLES). → { appli, le, personnes: [Droits + sub] }. Jamais d'adresse.
//
// Réponses d'erreur : { error, message? } ; 503 « non_configure » tant qu'un réglage manque. Rien n'est journalisé ici (le
// journal de qui change quoi est dans la base).
import { verifierJeton, type Compte, type Confirmer, type Preuve, type Prouver, type Reglages, PREUVES_BOITE } from '../compte-nextar/coeur.ts'

export const APPLIS = ['nextar', 'studio', 'mymove', 'training', 'live', 'partenaires'] as const
export type Appli = (typeof APPLIS)[number]

/** Droits d'un compte dans une appli. `regle: false` : jamais réglé → l'appli garde son comportement d'avant. */
export interface Droits {
  regle: boolean
  /** Présent quand `regle` : l'appli est ouverte (true) ou coupée (false). */
  acces?: boolean
  /** Coupé faute d'avoir prouvé la boîte mail (première fois) : inviter à passer par Google ou le code reçu par e-mail. */
  raison?: 'preuve_requise'
  personne?: string
  /** LE nom affiché, le même dans toutes les applis. */
  nom?: string
  administrateur?: boolean
  /** Studio : regarder ou modifier le factuel commun ; calque : il a son calque de travail. */
  niveau?: 'regarder' | 'modifier'
  calque?: boolean
  /** l'appli Nextar : rôle dans le club ; MyMove : joueur ou staff. */
  role?: string
  /** Équipes ouvertes ; null : toutes. */
  equipes?: string[] | null
  staffs?: { id: string; nom: string; role: 'responsable' | 'sequenceur' | 'lecteur'; equipes: string[] }[]
  /** Clé d'accès attendue (administrateur, responsable) et nombre connu (null : pas encore lu). */
  cle?: { exigee: boolean; enregistrees: number | null }
}

/** Réglages de cette fonction, en plus de ceux de « compte-nextar ». */
export interface ReglagesAcces {
  /** Gestion des comptes (supabase/091) : API du serveur des comptes, sa clé publique, et la clé de gestion ; null : pas réglée. */
  comptes: { url: string; apikey: string; cle: string } | null
  /** appli → identifiants OAuth autorisés à lire ses droits. */
  clients: Partial<Record<Appli, string[]>>
  /** appli → empreintes SHA-256 des clés de son serveur. */
  cles: Partial<Record<Appli, string[]>>
}

const estAppli = (v: unknown): v is Appli => APPLIS.includes(v as Appli)
const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** « studio=…,training=…;… » → par appli ; ce qui n'a pas la bonne forme est ignoré. */
function parAppli(texte: string | undefined, forme: RegExp): Partial<Record<Appli, string[]>> {
  const r: Partial<Record<Appli, string[]>> = {}
  for (const morceau of (texte ?? '').split(/[\s,;]+/)) {
    const i = morceau.indexOf('=')
    const appli = morceau.slice(0, i)
    const v = morceau.slice(i + 1).toLowerCase()
    if (i > 0 && estAppli(appli) && forme.test(v)) (r[appli] ??= []).push(v)
  }
  return r
}

export function lireReglagesAcces(env: (cle: string) => string | undefined, base: Reglages | null): ReglagesAcces {
  const cle = (env('ACCES_COMPTES_CLE') ?? '').trim()
  return {
    comptes: base && cle.length >= 32 ? { ...base.preuve, cle } : null,
    clients: parAppli(env('ACCES_CLIENTS'), /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
    cles: parAppli(env('ACCES_CLES'), /^[0-9a-f]{64}$/),
  }
}

/** Une erreur de la base, avec son genre (hint) : message écrit pour être lu. */
export class Refus extends Error {
  genre: string
  /** Fiche déjà là (création). */
  personne?: string
  constructor(genre: string, message: string, personne?: string) {
    super(message)
    this.genre = genre
    this.personne = personne
  }
}

export interface Cible {
  sub: string | null
  nom: string
  email: string
  administrateur: boolean
}

/** La base et le serveur des comptes, vus d'ici (index.ts ; faux dans le test). */
export interface Outils {
  /** Fonction de la base appelée AVEC LA SESSION DE L'APPELANT (elle vérifie qu'il est administrateur) ; lève Refus. */
  admin(fonction: string, args: Record<string, unknown>): Promise<unknown>
  /** Fonction de la base réservée au service ; lève Refus. */
  service(fonction: string, args: Record<string, unknown>): Promise<unknown>
  /** hb_comptes_gestion sur le serveur des comptes ; null : pas de réponse. */
  comptes(r: NonNullable<ReglagesAcces['comptes']>, action: string, p: Record<string, unknown>): Promise<Record<string, unknown> | null>
  confirmer?: Confirmer
  prouver?: Prouver
}

export type Reponse = { status: number; body: Record<string, unknown> }
const dit = (status: number, body: Record<string, unknown>): Reponse => ({ status, body })
const NON_REGLE = dit(503, { error: 'non_configure' })
const INJOIGNABLE = dit(502, { error: 'comptes' })
const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Empreinte SHA-256, en hexadécimal. */
export async function empreinte(s: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  return [...h].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/** client_id lu dans un jeton PAS ENCORE vérifié : sert seulement à choisir l'appli attendue par la vérification. */
function clientAnnonce(jeton: string): string {
  try {
    const p = jeton.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const v = JSON.parse(atob(p + '='.repeat((4 - (p.length % 4)) % 4))) as { client_id?: unknown }
    return typeof v.client_id === 'string' ? v.client_id.trim().toLowerCase() : ''
  } catch {
    return ''
  }
}

async function droits(corps: Record<string, unknown>, base: Reglages | null, r: ReglagesAcces, o: Outils, maintenant: number): Promise<Reponse> {
  const { appli, jeton } = corps
  if (!estAppli(appli) || typeof jeton !== 'string') return dit(400, { error: 'demande' })
  if (!base) return NON_REGLE
  // L'appli Nextar elle-même : son identifiant est déjà réglé (CLUB_COMPTE_CLIENT_ID).
  const permis = [...(r.clients[appli] ?? []), ...(appli === 'nextar' ? [base.client] : [])]
  const client = clientAnnonce(jeton)
  if (client && !permis.includes(client)) return dit(401, { error: 'jeton', raison: 'client' })
  const v = await verifierJeton(jeton, { ...base, client: client || base.client }, maintenant, o.confirmer)
  if (!v.ok) return v.raison === 'injoignable' ? INJOIGNABLE : dit(401, { error: 'jeton', raison: v.raison })
  const c: Compte = v.compte
  // Sans réponse, la boîte mail n'est pas prouvée : seul le PREMIER lien par l'adresse en dépend.
  const p = o.prouver ? await o.prouver(base.preuve, jeton) : 'injoignable'
  const prouve = p !== 'injoignable' && p.sub.trim().toLowerCase() === c.sub && PREUVES_BOITE.includes(p.preuve as Preuve)
  const d = (await o.service('hb_acces_droits', { p_sub: c.sub, p_email: c.email, p_preuve: prouve, p_appli: appli })) as Record<string, unknown>
  return dit(200, d)
}

async function registre(corps: Record<string, unknown>, cle: string, r: ReglagesAcces, o: Outils): Promise<Reponse> {
  const { appli } = corps
  if (!estAppli(appli)) return dit(400, { error: 'demande' })
  const attendues = r.cles[appli]
  if (!attendues?.length) return NON_REGLE
  if (cle.length < 32 || cle.length > 512 || !attendues.includes(await empreinte(cle))) return dit(401, { error: 'cle' })
  return dit(200, (await o.service('hb_acces_registre', { p_appli: appli })) as Record<string, unknown>)
}

/** Ouvre (ou retrouve) le compte Nextar de cette fiche et le relie. */
async function relier(personne: string, cible: Cible, r: NonNullable<ReglagesAcces['comptes']>, o: Outils): Promise<boolean> {
  if (cible.sub) return true
  const c = await o.comptes(r, 'ouvrir', { email: cible.email, nom: cible.nom })
  if (!c || typeof c.sub !== 'string') return false
  await o.service('hb_acces_relier', { p_personne: personne, p_sub: c.sub })
  // Compte ouvert avant la fiche : il prend lui aussi LE nom de la fiche (sans effet sur un administrateur de là-bas).
  if (c.neuf === false) await o.comptes(r, 'nommer', { sub: c.sub, nom: cible.nom })
  return true
}

async function gerer(action: string, corps: Record<string, unknown>, r: ReglagesAcces, o: Outils): Promise<Reponse> {
  if (action === 'creer') {
    // La base vérifie l'administrateur, l'adresse et le nom AVANT qu'un compte soit ouvert.
    const args = { p_email: texte(corps.email, 254), p_nom: texte(corps.nom, 80) }
    const v = (await o.admin('hb_acces_verifier', args)) as { existe?: string; nom?: string; email?: string }
    if (v.existe) return dit(409, { error: 'existe', message: 'Cette personne est déjà dans la liste', personne: v.existe })
    if (!r.comptes) return NON_REGLE
    const personne = (await o.admin('hb_acces_creer', { ...args, p_qualite: texte(corps.qualite, 60) })) as string
    let relie = false
    try {
      relie = await relier(personne, { sub: null, nom: v.nom!, email: v.email!, administrateur: false }, r.comptes, o)
    } catch {
      relie = false // la fiche est là ; « relier » refait ce pas depuis la fiche
    }
    return dit(200, { personne, relie })
  }

  const personne = texte(corps.personne, 40)
  if (!UUID.test(personne)) return dit(400, { error: 'demande' })
  // Réservé à l'administrateur, contrôlé par la base AVANT toute lecture par le service.
  if ((await o.admin('hb_acces_fiche', { p_personne: personne })) === null) return dit(404, { error: 'introuvable', message: 'Personne introuvable' })
  const cible = (await o.service('hb_acces_cible', { p_personne: personne })) as Cible

  switch (action) {
    case 'relier':
      if (!r.comptes) return NON_REGLE
      return (await relier(personne, cible, r.comptes, o)) ? dit(200, { relie: true }) : INJOIGNABLE
    case 'etat': {
      if (!r.comptes) return NON_REGLE
      if (!cible.sub) return dit(200, { compte: null })
      const e = await o.comptes(r.comptes, 'etat', { sub: cible.sub })
      if (!e) return INJOIGNABLE
      if (e.existe !== true) return dit(200, { compte: null })
      await o.service('hb_acces_noter_vue', {
        p_personne: personne,
        p_vue: typeof e.vue_le === 'string' ? e.vue_le : null,
        p_connexion: e.derniere === 'google' || e.derniere === 'code' ? e.derniere : null,
        p_cles: Array.isArray(e.cles) ? e.cles.length : null,
      })
      return dit(200, { compte: e })
    }
    case 'nommer': {
      const n = (await o.admin('hb_acces_renommer', { p_personne: personne, p_nom: texte(corps.nom, 80), p_qualite: texte(corps.qualite, 60) })) as { nom: string }
      const partout = r.comptes && cible.sub ? !!(await o.comptes(r.comptes, 'nommer', { sub: cible.sub, nom: n.nom })) : false
      return dit(200, { nom: n.nom, partout })
    }
    case 'deconnecter': {
      const session = texte(corps.session, 40)
      if (session && !UUID.test(session)) return dit(400, { error: 'demande' })
      await o.admin('hb_acces_deconnecter', { p_personne: personne, p_session: session || null })
      if (!r.comptes || !cible.sub) return dit(200, { ok: true, compte: false })
      return (await o.comptes(r.comptes, 'deconnecter', { sub: cible.sub, ...(session ? { session } : {}) })) ? dit(200, { ok: true, compte: true }) : INJOIGNABLE
    }
    case 'retablir': {
      // Sans le serveur des comptes, la moitié seulement serait faite (clés gardées) : rien n'est fait, et on le dit.
      if (!r.comptes) return NON_REGLE
      await o.admin('hb_acces_retablir', { p_personne: personne })
      if (!cible.sub) return dit(200, { ok: true, compte: false })
      return (await o.comptes(r.comptes, 'retablir', { sub: cible.sub })) ? dit(200, { ok: true, compte: true }) : INJOIGNABLE
    }
    case 'annuler':
      await o.admin('hb_acces_annuler', { p_personne: personne })
      if (r.comptes && cible.sub) await o.comptes(r.comptes, 'annuler', { sub: cible.sub })
      return dit(200, { ok: true })
  }
  return dit(400, { error: 'demande' })
}

/** Une demande complète. `cle` : en-tête X-Nextar-Cle ; `session` : l'appelant a présenté une session de l'appli. */
export async function traiter(
  corps: unknown,
  qui: { cle: string; session: boolean },
  base: Reglages | null,
  r: ReglagesAcces,
  o: Outils,
  maintenant: number,
): Promise<Reponse> {
  if (!objet(corps) || typeof corps.action !== 'string') return dit(400, { error: 'demande' })
  try {
    if (corps.action === 'droits') return await droits(corps, base, r, o, maintenant)
    if (corps.action === 'registre') return await registre(corps, qui.cle, r, o)
    if (!qui.session) return dit(401, { error: 'session' })
    return await gerer(corps.action, corps, r, o)
  } catch (e) {
    if (!(e instanceof Refus)) throw e
    if (e.genre === 'reserve') return dit(403, { error: 'reserve', message: e.message })
    return dit(409, { error: e.genre, message: e.message, ...(e.personne ? { personne: e.personne } : {}) })
  }
}
