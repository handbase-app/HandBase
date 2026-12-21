import { useEffect, useMemo, useState } from 'react'
import { appName } from '../appBrand'
import { adresseCourte, libelleDemander, texteErreurClub } from '../compteClubCore'
import { changerDeCompte, compteClubRegle, compteReconnu, entrer, jetonValable, partirVersLaPorte, traiterRetour, appelerClub, type EtatClub } from '../compteClub'
import { useLevels, useUnits } from '../installation'
import { ROLE_HELP } from '../roles'
import { buildTree, flatten } from '../structureTree'
import { supabase } from '../sync'
import { FormActions, FormWindow } from './FormWindow'
import { fold } from './PlayerFilter'
import { AppMark } from './Brand'
import { ChoixAcces, serverReadsTeams, useAdminIds, useTeamOptions, useTeamsSupported, type ModeAcces } from './AccesEquipes'
import { Segmented } from './ui'
import { ZonePicker } from './ZonePicker'

/*
 * ENTRER AVEC SON COMPTE NEXTAR dans la vraie base hand (17/12, maquette 70 « Qui a accès à quoi »). Branchement :
 * src/compteClub.ts ; textes et décisions : src/compteClubCore.ts. Rien de tout cela sans les réglages de construction
 * (VITE_COMPTE_NEXTAR_URL, VITE_COMPTE_NEXTAR_CLIENT) : hand-démo et volley-démo ne changent pas.
 *  - BoutonCompteNextar : en haut de l'écran de connexion (les autres façons de se connecter restent dessous) ;
 *  - EntreeClub : au retour de la porte (« Connexion… »), puis, sans accès, l'écran C de la maquette (« Tu n'as pas encore
 *    accès », « Demander l'accès à … », « Changer de compte ») et « Demande envoyée » ;
 *  - DemandesAcces : en haut de Réglages → Utilisateurs (administrateurs), écran A : « Accepter » ouvre une fenêtre au fond
 *    flouté (rôle encadrant ou observateur, « Ce qu'il voit » : tout le club ou certaines équipes (maquette 74,
 *    supabase/089), unités de la structure, secteur) ; « Plus tard » met la demande de côté.
 */

/** Bouton principal de l'écran de connexion. */
export function BoutonCompteNextar() {
  const [busy, setBusy] = useState(false)
  if (!compteClubRegle) return null
  return (
    <div className="flex flex-col gap-2" data-testid="bouton-compte-nextar">
      <button
        type="button"
        className="btn-primary flex min-h-12 items-center justify-center gap-2 text-sm"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          void partirVersLaPorte().catch(() => setBusy(false))
        }}
      >
        <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-[13px] font-extrabold text-[#0b5e85]">
          N
        </span>
        {busy ? 'Ouverture…' : 'Continuer avec ton compte Nextar'}
      </button>
      <p className="text-center text-[11px] text-muted">Google ou code par e-mail : le même compte pour toute la suite Nextar.</p>
      <div className="flex items-center gap-2 text-[11px] text-muted" aria-hidden>
        <span className="h-px flex-1 bg-line" />
        ou
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  )
}

/** Retour de la porte, puis l'écran sans accès. `onAutre` : revenir aux autres façons de se connecter. */
export function EntreeClub({ onAutre }: { onAutre: () => void }) {
  const [etat, setEtat] = useState<EtatClub | { k: 'travail' }>({ k: 'travail' })
  const [busy, setBusy] = useState(false)
  // Prénom de qui ouvre les accès, gardé d'une réponse à l'autre.
  const [responsable, setResponsable] = useState('')

  const montrer = (e: EtatClub) => {
    if ('responsable' in e && e.responsable) setResponsable(e.responsable)
    setEtat(e)
  }
  useEffect(() => {
    void traiterRetour().then(montrer)
  }, [])

  const compte = compteReconnu()
  const qui = responsable || 'un administrateur'

  async function demander() {
    if (!jetonValable()) return void partirVersLaPorte()
    setBusy(true)
    const r = await appelerClub('demander')
    setBusy(false)
    if (r.k === 'deja_acces') return void verifier()
    if (r.k === 'session') return // impossible pour « demander »
    montrer(r)
  }
  async function verifier() {
    if (!jetonValable()) return void partirVersLaPorte()
    setBusy(true)
    const r = await entrer()
    setBusy(false)
    montrer(r)
  }

  const ligneCompte = compte.email ? (
    <p className="text-center text-[11px] text-muted">
      Connecté : <b className="text-fg">{adresseCourte(compte.email)}</b> ·{' '}
      <button type="button" className="font-bold text-accent underline" onClick={changerDeCompte}>
        Changer de compte
      </button>
    </p>
  ) : null

  if (etat.k === 'travail' || etat.k === 'ouvert')
    return (
      <div className="card flex flex-col items-center gap-3 p-5 text-center" data-testid="entree-club" aria-live="polite">
        <AppMark className="h-11 w-11" />
        <div className="text-sm font-extrabold">Connexion…</div>
        <p className="text-[11px] text-muted">On vérifie ton compte Nextar.</p>
      </div>
    )

  if (etat.k === 'pas_acces' && !etat.demandeEnvoyee)
    return (
      <div className="card flex flex-col gap-3 p-5" data-testid="club-pas-acces">
        <div className="flex items-center gap-3">
          <AppMark className="h-11 w-11" />
          <h1 className="text-base leading-snug font-extrabold">Tu n’as pas encore accès à {appName()}</h1>
        </div>
        <p className="text-xs">Ton compte Nextar est bien reconnu. Il reste à {qui} de t’ouvrir l’accès.</p>
        <button type="button" className="btn-primary min-h-11" disabled={busy} onClick={() => void demander()}>
          {busy ? 'Envoi…' : libelleDemander(responsable)}
        </button>
        {ligneCompte}
        <button type="button" className="text-[11px] font-bold text-muted underline" onClick={onAutre}>
          Autres façons de se connecter
        </button>
      </div>
    )

  if (etat.k === 'demande_envoyee' || (etat.k === 'pas_acces' && etat.demandeEnvoyee))
    return (
      <div className="card flex flex-col gap-3 p-5" data-testid="club-demande-envoyee">
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-xl font-extrabold text-emerald-400">
            ✓
          </span>
          <h1 className="text-base leading-snug font-extrabold">Demande envoyée</h1>
        </div>
        <p className="text-xs">
          {responsable ? `${responsable} a reçu ta demande.` : 'Ta demande est bien arrivée.'} Dès que ton accès est ouvert, touche « Entrer » : {appName()} s’ouvrira
          avec ton compte Nextar.
        </p>
        <button type="button" className="btn-primary min-h-11" disabled={busy} onClick={() => void verifier()}>
          {busy ? 'Vérification…' : 'Entrer'}
        </button>
        {ligneCompte}
        <button type="button" className="text-[11px] font-bold text-muted underline" onClick={onAutre}>
          Autres façons de se connecter
        </button>
      </div>
    )

  // Erreur (porte, réseau, jeton, serveur).
  const texte = etat.k === 'porte' ? etat.texte : etat.k === 'erreur' ? texteErreurClub(etat.genre, responsable) : texteErreurClub('serveur')
  const reessayer = etat.k === 'erreur' && (etat.genre === 'reseau' || etat.genre === 'session' || etat.genre === 'serveur') && jetonValable()
  // Connecté à la porte par mot de passe : la porte fait quitter le compte puis propose Google ou le code par e-mail.
  const preuve = etat.k === 'erreur' && etat.genre === 'preuve'
  return (
    <div className="card flex flex-col gap-3 p-5" data-testid="club-erreur">
      <div className="text-sm font-extrabold">{preuve ? 'Encore une étape' : 'Connexion pas encore faite'}</div>
      <p className="text-xs">{texte}</p>
      <button
        type="button"
        className="btn-primary min-h-11"
        disabled={busy}
        onClick={() => (preuve ? changerDeCompte() : reessayer ? void verifier() : void partirVersLaPorte())}
      >
        {preuve ? 'Me reconnecter' : reessayer ? 'Réessayer' : 'Continuer avec ton compte Nextar'}
      </button>
      <button type="button" className="text-[11px] font-bold text-muted underline" onClick={onAutre}>
        Autres façons de se connecter
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Administrateurs : demandes d'accès (Réglages → Utilisateurs)
// ---------------------------------------------------------------------------------------------------------------------

interface Demande {
  id: string
  email: string
  nom: string | null
  demandee_le: string
}

const initiales = (s: string) =>
  s
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((m) => m[0]!.toUpperCase())
    .join('') || '?'
const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })

/** Demandes en attente, lues en ligne (null : pas encore lues ; table absente du serveur : liste vide, rien d'affiché). */
async function lireDemandes(): Promise<Demande[]> {
  const { data, error } = await supabase!
    .from('hb_demandes_acces')
    .select('id, email, nom, demandee_le')
    .eq('statut', 'en_attente')
    .order('demandee_le', { ascending: true })
    .limit(200)
  return error ? [] : ((data ?? []) as Demande[])
}

/** Nombre de demandes en attente (résumé de la rubrique « Utilisateurs ») ; 0 sans réglage, hors ligne ou avant 087. */
export function useNombreDemandes(actif: boolean): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!actif || !compteClubRegle || !supabase) return
    let vivant = true
    void lireDemandes().then((l) => vivant && setN(l.length))
    return () => {
      vivant = false
    }
  }, [actif])
  return n
}

/** « Demandes d'accès » en haut de la liste des membres. `onChange` : un membre a été créé (relire la liste). */
export function DemandesAcces({ onChange }: { onChange: () => void }) {
  const [liste, setListe] = useState<Demande[] | null>(null)
  const [ouverte, setOuverte] = useState<Demande | null>(null)
  const [info, setInfo] = useState('')
  const [err, setErr] = useState('')
  const charger = () => void lireDemandes().then(setListe)
  useEffect(() => {
    if (compteClubRegle && supabase) charger()
  }, [])
  if (!compteClubRegle || !supabase || (!liste?.length && !info)) return null

  async function plusTard(d: Demande) {
    setErr('')
    const { error } = await supabase!.rpc('hb_ignorer_demande', { p_id: d.id })
    if (error) return setErr(navigator.onLine ? error.message : 'Il faut être en ligne.')
    setInfo(`Demande de ${d.nom || d.email} mise de côté. Si la personne redemande, elle reviendra ici.`)
    charger()
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-accent/40 bg-accent/5 p-3" data-testid="demandes-acces">
      {!!liste?.length && (
        <div className="text-xs font-extrabold">
          {liste.length} demande{liste.length > 1 ? 's' : ''} d’accès
        </div>
      )}
      {liste?.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-panel px-3 py-2">
          <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-extrabold text-accent">
            {initiales(d.nom || d.email)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-bold">{d.nom || d.email}</div>
            <div className="truncate text-[10px] text-muted">
              {d.nom ? `${d.email} · ` : ''}compte Nextar · le {jour(d.demandee_le)}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" className="btn-ghost min-h-11 px-3 text-xs" onClick={() => void plusTard(d)}>
              Plus tard
            </button>
            <button type="button" className="btn-primary min-h-11 px-3 text-xs" onClick={() => (setOuverte(d), setInfo(''))}>
              Accepter
            </button>
          </div>
        </div>
      ))}
      {info && <p className="text-[11px] text-emerald-300">{info}</p>}
      {err && <p className="text-[11px] text-red-300">{err}</p>}
      {ouverte && (
        <FenetreAccepter
          demande={ouverte}
          onClose={() => setOuverte(null)}
          onDone={(texte) => {
            setOuverte(null)
            setInfo(texte)
            charger()
            onChange()
          }}
        />
      )}
    </div>
  )
}

type RoleOuvert = 'preparateur' | 'observateur'

/** Fenêtre « Ouvrir l'accès » (fond flouté) : rôle, ce qu'il voit (tout le club ou certaines équipes), unités vues, secteur. */
function FenetreAccepter({ demande, onClose, onDone }: { demande: Demande; onClose: () => void; onDone: (texte: string) => void }) {
  const units = useUnits()
  const levels = useLevels()
  const arbre = useMemo(() => flatten(buildTree(units, levels)), [units, levels])
  const [nom, setNom] = useState(demande.nom ?? '')
  const [role, setRole] = useState<RoleOuvert>('preparateur')
  const [choix, setChoix] = useState<string[] | null>(null)
  const [depts, setDepts] = useState<string[]>([])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // « Ce qu'il voit » (maquette 74) : tout le club (les unités cochées) ou certaines équipes.
  const [mode, setMode] = useState<ModeAcces>('club')
  const [equipes, setEquipes] = useState<string[]>([])
  const options = useTeamOptions(useAdminIds())
  // Serveur sans 089 : « Certaines équipes » n'est pas proposé (les équipes y donneraient tout le club).
  const equipesOk = useTeamsSupported()
  // Une seule unité dans la structure (un club) : cochée d'office.
  const coches = choix ?? (arbre.length === 1 ? [arbre[0].unit.id] : [])
  const mots = fold(q).split(/\s+/).filter(Boolean)
  const visibles = mots.length ? arbre.filter((x) => mots.every((m) => fold(x.unit.name).includes(m))) : arbre
  const basculer = (id: string) => setChoix(coches.includes(id) ? coches.filter((x) => x !== id) : [...coches, id])
  const qui = nom.trim() || demande.email

  async function ouvrir() {
    setBusy(true)
    setErr('')
    if (mode === 'equipes' && !(await serverReadsTeams())) {
      setBusy(false)
      return setErr('Le serveur ne sait pas encore limiter un accès à certaines équipes : rien n’a été créé.')
    }
    const { data, error } = await supabase!.rpc('hb_accepter_demande', {
      p_id: demande.id,
      p_role: role,
      p_unites: coches,
      p_departements: role === 'preparateur' ? depts : [],
      p_nom: nom.trim() || null,
      // Certaines équipes (089) : l'affectation les porte dès sa création. Tout le club : paramètre absent (appel d'avant).
      ...(mode === 'equipes' ? { p_equipes: equipes } : {}),
    })
    setBusy(false)
    // 089 : compte qui existe déjà + équipes : refusé par le serveur (jamais « tout le club » en silence).
    if (error && (error as { hint?: string }).hint === 'compte_existe')
      return setErr(`${qui} a déjà un compte : règle « Ce qu’il voit » sur sa carte (Réglages → Utilisateurs), puis accepte la demande avec « Tout le club » pour la relier (rien ne change sur son compte).`)
    if (error) return setErr(navigator.onLine ? error.message : 'Il faut être en ligne.')
    const deja = !!(data as { deja?: boolean } | null)?.deja
    onDone(
      deja
        ? `${qui} avait déjà un compte : son compte Nextar ouvre maintenant ${appName()}.`
        : `Accès ouvert pour ${qui} : son compte Nextar ouvre maintenant ${appName()}${mode === 'equipes' ? ` (${equipes.join(' · ')} seulement)` : ''}.`,
    )
  }

  return (
    <FormWindow title={`Ouvrir l’accès à ${qui}`} onClose={onClose} width={520}>
      <p className="text-[11px] text-muted">
        {demande.email} · compte Nextar · demande du {jour(demande.demandee_le)}
      </p>
      <div>
        <span className="label">Prénom Nom</span>
        <input className="field" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Prénom Nom" />
      </div>
      <div>
        <span className="label">Rôle</span>
        <Segmented<RoleOuvert>
          value={role}
          onChange={setRole}
          label="Rôle"
          options={[
            { value: 'preparateur', label: 'Encadrant' },
            { value: 'observateur', label: 'Observateur' },
          ]}
        />
        <p className="mt-1 text-[11px] text-muted">{ROLE_HELP[role]}</p>
      </div>
      <ChoixAcces mode={mode} onMode={setMode} teams={equipes} onTeams={setEquipes} options={options} supported={equipesOk} />
      {mode === 'club' && (
      <div className="flex flex-col gap-1.5">
        <span className="label mb-0">Joueurs visibles</span>
        {arbre.length === 0 ? (
          <p className="text-[11px] text-muted">
            La structure n’a pas encore d’unité : tu pourras en choisir une plus tard (Réglages → Structure et sport). Jusque-là, sa liste de
            joueurs reste vide.
          </p>
        ) : (
          <>
            <p className="text-[11px] text-muted">Les unités cochées, et tout ce qu’elles contiennent.</p>
            {arbre.length > 12 && (
              <input className="field min-h-11 py-1 text-xs" type="search" value={q} placeholder="Chercher une unité…" aria-label="Chercher une unité" onChange={(e) => setQ(e.target.value)} />
            )}
            <div className="max-h-56 overflow-y-auto rounded-md border border-line">
              {visibles.slice(0, 200).map(({ unit, depth }) => (
                <label key={unit.id} className="flex min-h-11 cursor-pointer items-center gap-2 px-2 text-xs hover:bg-panel-2" style={{ paddingLeft: 8 + Math.min(depth, 6) * 14 }}>
                  <input type="checkbox" checked={coches.includes(unit.id)} onChange={() => basculer(unit.id)} />
                  <span className="min-w-0 flex-1 truncate">{unit.name}</span>
                </label>
              ))}
            </div>
          </>
        )}
      </div>
      )}
      {role === 'preparateur' && (
        <ZonePicker label="Secteur (avis et fiches à valider)" value={depts} onChange={(v) => setDepts(v ?? [])} emptyLabel="Aucun : valide tous les départements" />
      )}
      <p className="text-[11px] text-muted">Entrée avec son compte Nextar (Google ou code par e-mail) : aucun mot de passe à envoyer.</p>
      {err && <p className="text-[11px] text-red-300">{err}</p>}
      <FormActions>
        <button type="button" className="btn-primary text-xs" disabled={busy || (mode === 'equipes' && !equipes.length)} onClick={() => void ouvrir()}>
          {busy ? '…' : 'Ouvrir l’accès'}
        </button>
        <button type="button" className="btn text-xs text-muted" disabled={busy} onClick={onClose}>
          Annuler
        </button>
      </FormActions>
    </FormWindow>
  )
}
