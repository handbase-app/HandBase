import { useEffect, useSyncExternalStore } from 'react'
import type { Appareil, Appli, CompteNextar, LigneJournal, Liste, MonStaff, Personne, Reglages, RoleStaff } from './accesCore'
import { TRIAL } from './db'
import { supabase } from './sync'

/*
 * Page « Accès » (maquette 80) : lecture et gestes. Droits : fonctions hb_acces_* et hb_staff_* de la base (supabase/090), appelées
 * avec la session de la personne ; c'est la base qui vérifie, jamais la page. Comptes Nextar (ouvrir, nommer, appareils, clés
 * d'accès) : fonction « acces » (supabase/functions/acces). Rien n'est gardé sur l'appareil. Version d'essai sans serveur
 * (VITE_TRIAL) : données inventées, en mémoire (src/accesEssai.ts, absent d'une construction normale).
 */

export class ErreurAcces extends Error {
  genre: string
  personne?: string
  constructor(genre: string, message: string, personne?: string) {
    super(message)
    this.genre = genre
    this.personne = personne
  }
}

/** Ce que la page demande ; deux façons de répondre : le serveur, ou l'essai en mémoire. */
export interface SourceAcces {
  rpc(fonction: string, args?: Record<string, unknown>): Promise<unknown>
  fonction(corps: Record<string, unknown>): Promise<Record<string, unknown>>
}

const HORS_LIGNE = 'Il faut être en ligne.'
const serveur: SourceAcces = {
  async rpc(fonction, args) {
    if (!navigator.onLine) throw new ErreurAcces('hors_ligne', HORS_LIGNE)
    const { data, error } = await supabase!.rpc(fonction, args)
    if (!error) return data
    if (error.code === 'PGRST202' || error.code === '42883') throw new ErreurAcces('absente', 'La page Accès n’est pas encore posée sur ce serveur.')
    if (error.code === '42501') throw new ErreurAcces('reserve', error.message.startsWith('permission') ? 'Réservé à l’administrateur du club' : error.message)
    // Les erreurs de 090 portent un genre et une phrase écrite pour être lue.
    throw new ErreurAcces(error.hint || 'serveur', error.hint ? error.message : 'Le serveur n’a pas répondu comme prévu. Réessaie dans un instant.')
  },
  async fonction(corps) {
    if (!navigator.onLine) throw new ErreurAcces('hors_ligne', HORS_LIGNE)
    const { data, error } = await supabase!.functions.invoke('acces', { body: corps })
    if (!error) return (data ?? {}) as Record<string, unknown>
    let r: { error?: string; message?: string; personne?: string } = {}
    let status = 0
    const ctx = (error as { context?: unknown }).context
    if (ctx instanceof Response) {
      status = ctx.status
      r = (await ctx.json().catch(() => ({}))) as typeof r
    }
    // La fonction répond toujours un genre (`error`) ; sans lui, elle n'est pas (encore) posée.
    if (r.error === 'non_configure' || (!r.error && (status === 404 || status === 500)))
      throw new ErreurAcces('non_configure', 'La gestion des comptes Nextar n’est pas encore réglée sur ce serveur.')
    if (r.error === 'comptes') throw new ErreurAcces('comptes', 'Le serveur des comptes Nextar n’a pas répondu. Réessaie dans un instant.')
    throw new ErreurAcces(r.error || 'serveur', r.message || 'Le serveur n’a pas répondu. Réessaie dans un instant.', r.personne)
  },
}

let source: Promise<SourceAcces> | null = null
/** null : ni serveur, ni version d'essai (appareil seul) : la page n'existe pas. */
function prendre(): Promise<SourceAcces> | null {
  if (source) return source
  if (supabase) source = Promise.resolve(serveur)
  else if (import.meta.env.VITE_TRIAL && TRIAL) source = import('./accesEssai').then((m) => m.creerEssai())
  return source
}
const rpc = async <T>(f: string, args?: Record<string, unknown>) => {
  const s = prendre()
  if (!s) throw new ErreurAcces('absente', 'La page Accès demande une connexion au serveur du club.')
  return (await (await s).rpc(f, args)) as T
}
const fonction = async <T>(corps: Record<string, unknown>) => {
  const s = prendre()
  if (!s) throw new ErreurAcces('absente', 'La page Accès demande une connexion au serveur du club.')
  return (await (await s).fonction(corps)) as T
}

// ---------- Ce que je peux faire ici ----------

export type Moi = { admin: boolean; responsable: boolean }
let moi: Moi | 'absente' | null = null
let moiEnCours = false
const abonnes = new Set<() => void>()
const prevenir = () => {
  for (const f of abonnes) f()
}
const abonner = (f: () => void) => {
  abonnes.add(f)
  return () => void abonnes.delete(f)
}
function lireMoi() {
  if (moi || moiEnCours || !prendre() || !navigator.onLine) return
  moiEnCours = true
  void rpc<Moi>('hb_acces_moi')
    .then((m) => (moi = m && typeof m.admin === 'boolean' ? m : 'absente'))
    .catch((e) => {
      if (e instanceof ErreurAcces && e.genre === 'absente') moi = 'absente'
    })
    .finally(() => {
      moiEnCours = false
      prevenir()
    })
}
if (supabase)
  // Autre compte sur cet appareil : tout relire.
  supabase.auth.onAuthStateChange((ev) => {
    if (ev !== 'SIGNED_OUT') return
    moi = null
    liste = null
    mesStaffs = null
    prevenir()
  })

/** Droits du compte connecté sur la page Accès ; null : pas encore su, 'absente' : pas posée sur ce serveur. */
export function useMoi(actif = true): Moi | 'absente' | null {
  useEffect(() => {
    if (actif) lireMoi()
  }, [actif])
  return useSyncExternalStore(abonner, () => moi)
}

// ---------- Liste des personnes (administrateur) et staffs (responsable), partagées par la liste et la fiche ----------

export interface Lu<T> {
  valeur: T | null
  erreur: string
}
let liste: Lu<Liste> | null = null
let mesStaffs: Lu<MonStaff[]> | null = null
const VIDE_LISTE: Lu<Liste> = { valeur: null, erreur: '' }
const VIDE_STAFFS: Lu<MonStaff[]> = { valeur: null, erreur: '' }
const texteErreur = (e: unknown) => (e instanceof ErreurAcces ? e.message : 'Quelque chose n’a pas marché. Réessaie dans un instant.')

export async function relireListe() {
  try {
    liste = { valeur: await rpc<Liste>('hb_acces_liste'), erreur: '' }
  } catch (e) {
    liste = { valeur: liste?.valeur ?? null, erreur: texteErreur(e) }
  }
  prevenir()
}
export async function relireStaffs() {
  try {
    mesStaffs = { valeur: await rpc<MonStaff[]>('hb_staff_mes'), erreur: '' }
  } catch (e) {
    mesStaffs = { valeur: mesStaffs?.valeur ?? null, erreur: texteErreur(e) }
  }
  prevenir()
}
/** Lue à chaque ouverture de la page ; ce qui était déjà là reste affiché en attendant. */
export function useListe(actif = true): Lu<Liste> {
  useEffect(() => {
    if (actif) void relireListe()
  }, [actif])
  return useSyncExternalStore(abonner, () => liste ?? VIDE_LISTE)
}
export function useMesStaffs(actif = true): Lu<MonStaff[]> {
  useEffect(() => {
    if (actif) void relireStaffs()
  }, [actif])
  return useSyncExternalStore(abonner, () => mesStaffs ?? VIDE_STAFFS)
}
/** Une personne vient de changer : la liste et la fiche la montrent aussitôt. */
function poser(p: Personne) {
  if (!liste?.valeur) return
  liste = { valeur: { ...liste.valeur, personnes: liste.valeur.personnes.map((x) => (x.id === p.id ? p : x)) }, erreur: '' }
  prevenir()
}

// ---------- Gestes ----------

export { texteErreur }

export async function relirePersonne(id: string): Promise<void> {
  const p = await rpc<Personne | null>('hb_acces_fiche', { p_personne: id })
  if (p) poser(p)
}
export async function regler(id: string, appli: Appli, ouvert: boolean, reglages?: Reglages): Promise<void> {
  poser(await rpc<Personne>('hb_acces_regler', { p_personne: id, p_appli: appli, p_ouvert: ouvert, p_reglages: reglages ?? null }))
}
export const creerCompte = (nom: string, email: string, qualite: string) =>
  fonction<{ personne: string; relie: boolean }>({ action: 'creer', nom, email, qualite })
export const relierCompte = (id: string) => fonction<{ relie: boolean }>({ action: 'relier', personne: id })
export const lireCompte = async (id: string) => (await fonction<{ compte: CompteNextar | null }>({ action: 'etat', personne: id })).compte
export const annulerCreation = (id: string) => fonction<{ ok: boolean }>({ action: 'annuler', personne: id })

/** Le nom, dans la base et sur le compte Nextar ; sans serveur des comptes réglé, dans la base (il suivra à la connexion). */
export async function nommer(id: string, nom: string, qualite: string): Promise<void> {
  try {
    await fonction({ action: 'nommer', personne: id, nom, qualite })
  } catch (e) {
    if (!(e instanceof ErreurAcces) || e.genre !== 'non_configure') throw e
    await rpc('hb_acces_renommer', { p_personne: id, p_nom: nom, p_qualite: qualite })
  }
  await relirePersonne(id)
}
export async function deconnecter(id: string, session?: string): Promise<void> {
  try {
    await fonction({ action: 'deconnecter', personne: id, ...(session ? { session } : {}) })
  } catch (e) {
    if (!(e instanceof ErreurAcces) || e.genre !== 'non_configure') throw e
    await rpc('hb_acces_deconnecter', { p_personne: id, p_session: session ?? null })
  }
}
export async function retablir(id: string): Promise<void> {
  await fonction({ action: 'retablir', personne: id })
  await relirePersonne(id)
}
/** Appareils connectés à l'appli Nextar (cette base). */
export const lireAppareils = (id: string) => rpc<Appareil[]>('hb_acces_appareils', { p_personne: id })
export const lireJournal = (id?: string) => rpc<LigneJournal[]>('hb_acces_journal', { p_personne: id ?? null, p_limite: 100 })

export async function poserStaff(id: string | null, nom: string, equipes: string[]): Promise<string> {
  const r = await rpc<string>('hb_staff_poser', { p_staff: id, p_nom: nom, p_equipes: equipes })
  void relireListe()
  await relireStaffs()
  return r
}
export async function roleStaff(staff: string, personne: string, role: RoleStaff | null): Promise<void> {
  await rpc('hb_staff_role', { p_staff: staff, p_personne: personne, p_role: role })
}
export const ajouterAuStaff = (staff: string, email: string, role: RoleStaff) =>
  rpc<{ statut: 'ajoute' | 'deja' | 'inconnu'; nom?: string }>('hb_staff_ajouter', { p_staff: staff, p_email: email, p_role: role })
export const demanderCompte = (staff: string, nom: string, email: string, role: RoleStaff) =>
  rpc<string>('hb_staff_demander', { p_staff: staff, p_nom: nom, p_email: email, p_role: role })
export const traiterDemande = (id: string, accepter: boolean) => rpc('hb_staff_demande_traiter', { p_id: id, p_accepter: accepter })
