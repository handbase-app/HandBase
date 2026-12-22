import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  APPLI,
  APPLIS,
  appareil,
  AUCUN_FILTRE,
  cleAttendue,
  fusionner,
  garde,
  lirePhrase,
  nbFiltres,
  nbOuvertes,
  ouverture,
  pastilles,
  qualite,
  quand,
  resume,
  ROLE_CLUB,
  ROLE_STAFF,
  type Appareil,
  type Appli,
  type CompteNextar,
  type DemandeStaff,
  type Filtres,
  type MonStaff,
  type Personne,
  type Reglages,
  type RoleClub,
  type RoleStaff,
  type StaffDe,
} from '../accesCore'
import { annulerCreation, deconnecter, ErreurAcces, lireAppareils, lireCompte, regler, relierCompte, relireListe, relirePersonne, texteErreur, traiterDemande, useListe, useMesStaffs, useMoi } from '../acces'
import { useBack } from '../backNav'
import { AjouterAuStaff, ChangerNom, Choix, CHOIX_MYMOVE, CHOIX_NIVEAU, CHOIX_ROLE, ChoisirStaff, CreerCompte, FicheStaff, Historique, OuvrirNextar, Retablir, RoleDansStaff } from '../components/AccessWindows'
import { ancre, Bulle, ChoixEquipes, Ecusson, Ecussons, Erreur, Etiquettes, Interrupteur } from '../components/AccessParts'
import { FenetreAcces } from '../components/AccesEquipes'
import { DemandesAcces } from '../components/CompteClub'
import { Demander } from '../components/Demander'
import { chipCount, FilterField, FiltersButton, FilterWindow, pillClass, useFilterWindow } from '../components/FilterWindow'
import { afterWindow } from '../components/FormWindow'
import { PanelClose, selectedCls, useSelected } from '../components/MasterDetail'
import { MoreActions } from '../components/PageHeader'
import { useSessionState } from '../components/PlayerFilter'
import { StickyQuery } from '../components/StickyQuery'
import { Icon, SectionTitle } from '../components/ui'
import type { AxisAnchor } from '../components/ZoneRadar'
import { MQ, useMedia } from '../layout'
import { supabase, syncNow } from '../sync'

/*
 * PAGE « ACCÈS » (22/12, maquette 80, section 8). Administrateur du club : les personnes, leurs six applis, leurs staffs, leur
 * connexion ; responsable d'un staff : son staff seulement. Tout est vérifié par la base (supabase/090) : cette page ne fait que
 * montrer et demander. Pas de bandeau de confirmation : chaque interrupteur agit tout de suite et se remet d'un toucher.
 */

const Titre = ({ children, sous }: { children: ReactNode; sous?: ReactNode }) => (
  <div className="min-w-0">
    <h1 className="font-cond text-[26px] leading-tight font-bold">{children}</h1>
    {sous && <p className="text-xs text-muted">{sous}</p>}
  </div>
)

const Message = ({ children }: { children: ReactNode }) => <div className="card mx-auto max-w-xl p-6 text-center text-sm text-muted">{children}</div>

export default function Access() {
  const moi = useMoi()
  if (moi === null) return <Message>{navigator.onLine ? 'Lecture des accès…' : 'La page Accès a besoin d’Internet.'}</Message>
  if (moi === 'absente') return <Message>La page Accès arrive bientôt sur ce serveur.</Message>
  if (moi.admin) return <Personnes />
  if (moi.responsable) return <Staffs />
  return <Message>Cette page est réservée à l’administrateur du club et aux responsables de staff.</Message>
}

// =====================================================================================================================
// Liste des personnes
// =====================================================================================================================

function Personnes() {
  const { valeur, erreur } = useListe()
  const choisi = useSelected('/acces')
  const large = useMedia(MQ.side)
  const nav = useNavigate()
  const [texte, setTexte] = useSessionState('nextar.acces.texte', '')
  const [filtres, setFiltres] = useSessionState<Filtres>('nextar.acces.filtres', AUCUN_FILTRE)
  const [creer, setCreer] = useState<DemandeStaff | true | null>(null)
  const [histo, setHisto] = useState<AxisAnchor | null>(null)
  const w = useFilterWindow()
  const phrase = useMemo(() => lirePhrase(texte), [texte])
  const actifs = useMemo(() => fusionner(filtres, phrase.filtres), [filtres, phrase])
  const personnes = valeur?.personnes ?? []
  const visibles = personnes.filter((p) => garde(p, actifs, phrase.mots))
  const compte = (f: Filtres) => personnes.filter((p) => garde(p, f)).length

  const nouveau = (
    <button type="button" className="btn-primary flex min-h-11 shrink-0 items-center gap-1.5 px-4 text-sm" onClick={() => setCreer(true)} data-testid="creer-compte">
      <Icon name="plus" className="h-4 w-4" /> Créer un compte
    </button>
  )
  // Fiche ouverte à côté : liste étroite, une colonne.
  const etroit = !!choisi

  return (
    <div className="flex flex-col gap-3">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2">
        <Titre sous={etroit ? undefined : 'Une personne, un compte, ses applis.'}>Accès</Titre>
        {nouveau}
      </div>
      <StickyQuery>
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
          <div className="flex items-center gap-2">
            <Demander
              page="joueurs"
              value={texte}
              onChange={setTexte}
              onSubmit={(t) => setTexte(t)}
              canAsk={false}
              nameMode
              placeholder={etroit || !large ? 'Un nom, une appli…' : 'Demander : « qui a Studio sans clé d’accès ? »'}
              hint="Un nom, une équipe, ou une phrase : « qui a Studio sans clé d’accès ? », « en attente », « avec Google »"
              label="Chercher une personne"
              trailing={<FiltersButton w={w} n={nbFiltres(filtres)} count={valeur ? chipCount(visibles.length, (n) => (n > 1 ? 'personnes' : 'personne')) : undefined} />}
            />
            <MoreActions
              title="Accès"
              items={[
                { label: 'Créer un compte', icon: 'userPlus', onSelect: () => setCreer(true) },
                { label: 'Les staffs', icon: 'users', hint: 'Responsables et membres', onSelect: () => nav('/acces/staffs') },
                { label: 'Historique', icon: 'clock', hint: 'Qui a changé quoi', onSelect: () => setHisto({ x: window.innerWidth / 2, top: 80, bottom: 80 }) },
              ]}
            />
          </div>
          {!etroit && (
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 [scrollbar-width:none]" role="group" aria-label="Par appli">
              <button type="button" aria-pressed={!filtres.avec.length} className={`${pillClass(!filtres.avec.length)} min-h-11 shrink-0`} onClick={() => setFiltres((f) => ({ ...f, avec: [] }))}>
                Tout le monde <span className="ml-0.5 font-normal opacity-75">{personnes.length}</span>
              </button>
              {APPLIS.map((a) => {
                const on = filtres.avec.includes(a)
                return (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={on}
                    className={`${pillClass(on)} flex min-h-11 shrink-0 items-center gap-1.5`}
                    onClick={() => setFiltres((f) => ({ ...f, avec: on ? f.avec.filter((x) => x !== a) : [...f.avec, a] }))}
                  >
                    <Ecusson appli={a} className="h-5 w-5" />
                    {APPLI[a].nom}
                    <span className="font-normal opacity-75">{compte({ ...AUCUN_FILTRE, avec: [a] })}</span>
                  </button>
                )
              })}
            </div>
          )}
          <Compris f={actifs} poses={filtres} setPoses={setFiltres} />
        </div>
      </StickyQuery>
      <FilterWindow w={w} count={visibles.length} onClear={nbFiltres(filtres) ? () => setFiltres(AUCUN_FILTRE) : undefined}>
        <PanneauFiltres f={filtres} setF={setFiltres} />
      </FilterWindow>

      <Erreur>{erreur}</Erreur>
      {valeur && !etroit && <DemandesAcces onChange={() => void relireListe()} />}
      {!!valeur?.demandes.length && <DemandesStaff liste={valeur.demandes} personnes={personnes} onCreer={setCreer} />}

      {!valeur && !erreur && <Message>Lecture des accès…</Message>}
      <ul className={`grid grid-cols-1 gap-2 ${etroit ? '' : 'side:grid-cols-2'}`}>
        {visibles.map((p) => (
          <li key={p.id} className="min-w-0">
            <CartePersonne p={p} on={choisi === p.id} etroit={etroit} />
          </li>
        ))}
      </ul>
      {valeur && !visibles.length && <Message>Personne ne répond à cette recherche.</Message>}

      {creer && (
        <CreerCompte
          equipes={valeur?.equipes ?? []}
          demande={creer === true ? undefined : creer}
          onClose={() => setCreer(null)}
          onCree={(id, aRefaire) => {
            setCreer(null)
            afterWindow(() => nav(`/acces/${id}`, { state: aRefaire ? { aRefaire } : undefined }))
          }}
        />
      )}
      {histo && <Historique at={histo} onClose={() => setHisto(null)} />}
    </div>
  )
}

/** Ce qui est compris (filtres posés et phrase tapée), en pastilles ; × retire un filtre posé. */
function Compris({ f, poses, setPoses }: { f: Filtres; poses: Filtres; setPoses: (f: Filtres) => void }) {
  // Les applis « avec » posées se voient déjà dans la rangée au-dessus.
  const la = new Set(pastilles(poses).map((x) => x.cle))
  const liste = pastilles(f).filter((x) => !(la.has(x.cle) && x.cle.startsWith('avec-')))
  if (!liste.length) return null
  return (
    <div className="flex flex-wrap gap-1.5" data-testid="compris">
      {liste.map((x) =>
        la.has(x.cle) ? (
          <button key={x.cle} type="button" className={`${pillClass(true)} min-h-11`} aria-label={`Retirer : ${x.texte}`} onClick={() => setPoses(x.retirer(poses))}>
            {x.texte} ×
          </button>
        ) : (
          <span key={x.cle} className="inline-flex min-h-8 items-center rounded-[12px] bg-marque-douce px-2.5 text-[12.5px] font-semibold text-marque-forte">
            {x.texte}
          </span>
        ),
      )}
    </div>
  )
}

function PanneauFiltres({ f, setF }: { f: Filtres; setF: (f: Filtres) => void }) {
  const un = <V extends string>(v: V, options: { value: V; label: string }[], mettre: (v: V) => void) => (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={v === o.value} className={`${pillClass(v === o.value)} min-h-11`} onClick={() => mettre(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
  return (
    <div className="flex flex-col gap-4">
      <FilterField label="Applis">
        <div className="flex flex-col gap-1.5">
          {APPLIS.map((a) => (
            <div key={a} className="flex items-center gap-2">
              <Ecusson appli={a} className="h-6 w-6" />
              <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{APPLI[a].nom}</span>
              {(['avec', 'sans'] as const).map((k) => {
                const on = f[k].includes(a)
                const autre = k === 'avec' ? 'sans' : 'avec'
                return (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={on}
                    className={`${pillClass(on)} min-h-11 min-w-14`}
                    onClick={() => setF({ ...f, [k]: on ? f[k].filter((x) => x !== a) : [...f[k], a], [autre]: f[autre].filter((x) => x !== a) })}
                  >
                    {k === 'avec' ? 'Avec' : 'Sans'}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </FilterField>
      <FilterField label="Clé d’accès">
        {un(f.cle, [{ value: '', label: 'Toutes' }, { value: 'avec', label: 'Avec' }, { value: 'sans', label: 'Sans' }], (cle) => setF({ ...f, cle }))}
      </FilterField>
      <FilterField label="Connexion">
        {un(f.connexion, [{ value: '', label: 'Toutes' }, { value: 'google', label: 'Google' }, { value: 'code', label: 'Code par e-mail' }], (connexion) => setF({ ...f, connexion }))}
      </FilterField>
      <FilterField label="Première connexion">
        {un(f.attente ? 'oui' : '', [{ value: '', label: 'Tout le monde' }, { value: 'oui', label: 'En attente' }], (v) => setF({ ...f, attente: v === 'oui' }))}
      </FilterField>
      <FilterField label="Rôle">
        {un(
          f.role,
          [
            { value: '', label: 'Tous' },
            { value: 'admin', label: 'Administrateur' },
            { value: 'responsable', label: 'Responsable de staff' },
            { value: 'staff', label: 'Dans un staff' },
          ],
          (role) => setF({ ...f, role }),
        )}
      </FilterField>
    </div>
  )
}

function CartePersonne({ p, on, etroit }: { p: Personne; on: boolean; etroit: boolean }) {
  return (
    <Link to={`/acces/${p.id}`} data-md={p.id} className={`card flex h-full items-center gap-3 p-3 ${selectedCls(on)}`}>
      <Bulle nom={p.nom} id={p.id} />
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-bold">{p.nom}</span>
          <span className="block truncate text-xs text-muted">{qualite(p)}</span>
        </span>
        {!etroit && (
          <span className="flex flex-wrap items-center gap-1.5">
            <Etiquettes p={p} />
          </span>
        )}
        <span className={etroit ? '' : 'side:hidden'}>
          <Ecussons p={p} />
        </span>
      </span>
      {!etroit && (
        <span className="hidden side:block">
          <Ecussons p={p} />
        </span>
      )}
    </Link>
  )
}

/** Demandes des responsables de staff : « il manque quelqu'un ». */
function DemandesStaff({ liste, personnes, onCreer }: { liste: DemandeStaff[]; personnes: Personne[]; onCreer: (d: DemandeStaff) => void }) {
  const [err, setErr] = useState('')
  const traiter = async (d: DemandeStaff, oui: boolean) => {
    setErr('')
    try {
      await traiterDemande(d.id, oui)
      await relireListe()
    } catch (e) {
      setErr(texteErreur(e))
    }
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-marque/40 bg-marque-douce p-3" data-testid="demandes-staff">
      <div className="text-xs font-extrabold">
        {liste.length} demande{liste.length > 1 ? 's' : ''} de compte
      </div>
      {liste.map((d) => {
        const deja = personnes.some((p) => p.email === d.email)
        return (
          <div key={d.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-panel px-3 py-2">
            <Bulle nom={d.nom} id={d.id} className="h-9 w-9 text-xs" />
            <div className="min-w-40 flex-1">
              <div className="truncate text-sm font-bold">{d.nom}</div>
              <div className="text-xs break-words text-muted">
                {d.email} · {d.staff}, {ROLE_STAFF[d.role].toLowerCase()} · demandé par {d.par ?? 'un responsable'} {quand(d.le)}
              </div>
            </div>
            <div className="ml-auto flex shrink-0 gap-2">
              <button type="button" className="btn-ghost min-h-11 px-3 text-xs" onClick={() => void traiter(d, false)}>
                Plus tard
              </button>
              <button type="button" className="btn-primary min-h-11 px-3 text-xs" onClick={() => (deja ? void traiter(d, true) : onCreer(d))}>
                {deja ? 'Ajouter au staff' : 'Créer son compte'}
              </button>
            </div>
          </div>
        )
      })}
      <Erreur>{err}</Erreur>
    </div>
  )
}

// =====================================================================================================================
// Fiche d'une personne
// =====================================================================================================================

type Fenetre = { k: 'nom' | 'ouvrir' | 'equipes' } | { k: 'retablir' | 'historique' | 'deconnecter' | 'staff'; at: AxisAnchor } | { k: 'role'; at: AxisAnchor; s: StaffDe }

export function AccessPerson() {
  const { id = '' } = useParams()
  const moi = useMoi()
  const admin = moi !== null && moi !== 'absente' && moi.admin
  const { valeur, erreur } = useListe(admin)
  const p = valeur?.personnes.find((x) => x.id === id)
  if (moi && !admin) return <Access />
  if (!p) return <Message>{erreur || (valeur ? 'Cette personne n’est plus dans la liste.' : 'Lecture…')}</Message>
  return <Fiche key={p.id} p={p} equipes={valeur!.equipes} staffs={valeur!.staffs} />
}

/** Compte Nextar : lu, pas encore relié (null), ou pourquoi on ne peut pas le lire. */
type EtatCompte = { c: CompteNextar | null } | { erreur: string; genre: string } | null

function Fiche({ p, equipes, staffs }: { p: Personne; equipes: string[]; staffs: { id: string; nom: string; equipes: string[] }[] }) {
  const [fen, setFen] = useState<Fenetre | null>(null)
  const [compte, setCompte] = useState<EtatCompte>(null)
  const [ici, setIci] = useState<Appareil[] | null>(null)
  const [err, setErr] = useState('')
  const [aRefaire] = useState(() => (window.history.state as { usr?: { aRefaire?: string } } | null)?.usr?.aRefaire ?? '')
  const back = useBack('/acces', '')
  const fermer = () => setFen(null)

  const relire = () => {
    lireCompte(p.id).then(
      (c) => {
        setCompte({ c })
        // Dernière connexion, façon et clés notées au passage : la carte de la liste suit.
        if (c) void relirePersonne(p.id).catch(() => {})
      },
      (e) => setCompte({ erreur: texteErreur(e), genre: e instanceof ErreurAcces ? e.genre : 'serveur' }),
    )
    lireAppareils(p.id).then(setIci, () => setIci([]))
  }
  useEffect(relire, [p.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const attente = !p.vue_le
  const geste = async (f: () => Promise<unknown>) => {
    setErr('')
    try {
      await f()
    } catch (e) {
      setErr(texteErreur(e))
    }
  }

  return (
    <div className="@container flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <PanelClose />
        <span className="surtitre text-xs text-muted">Accès</span>
        <MoreActions
          title={p.nom}
          items={[
            !p.administrateur && { label: 'Changer son nom', icon: 'pencil', hint: 'Un compte, un nom', onSelect: () => setFen({ k: 'nom' }) },
            { label: 'Historique', icon: 'clock', hint: 'Qui a changé quoi', onSelect: () => setFen({ k: 'historique', at: { x: window.innerWidth / 2, top: 120, bottom: 120 } }) },
            p.par_acces &&
              attente &&
              !p.user_id && {
                label: 'Annuler la création',
                icon: 'undo',
                hint: 'Tant qu’il ne s’est pas connecté',
                separated: true,
                onSelect: () =>
                  void geste(async () => {
                    await annulerCreation(p.id)
                    back.exit()
                    void relireListe()
                  }),
              },
          ]}
        />
      </div>

      <div className={`card flex items-center gap-3 p-4 ${attente ? 'border-marque!' : ''}`} data-testid="identite">
        <Bulle nom={p.nom} id={p.id} className="h-14 w-14 text-lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="text-lg leading-tight font-extrabold break-words">{p.nom}</div>
          <div className="text-xs text-muted">{qualite(p)}</div>
          <div className="flex flex-wrap gap-1.5">
            <Etiquettes p={p} />
          </div>
          {p.par_acces && attente && (
            <div className="text-xs text-muted">
              Invité · créé {quand(p.cree_le)}
              {p.cree_par ? ` par ${p.cree_par}` : ''}
            </div>
          )}
        </div>
      </div>
      <Erreur>{err || aRefaire}</Erreur>

      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_300px]">
        <section className="flex min-w-0 flex-col gap-2" aria-label="Ses applis">
          <SectionTitle
            info={
              <>
                <p>Un interrupteur coupé retire l’appli, jamais le compte : tout est retrouvé en le rallumant.</p>
                <p>« Comme avant » : cette appli n’a pas encore été réglée ici. Rien ne change pour lui tant que tu n’y touches pas.</p>
              </>
            }
          >
            Ses applis · {nbOuvertes(p)} sur 6
          </SectionTitle>
          {p.administrateur && <p className="rounded-xl bg-panel-2 px-3 py-2 text-xs">Un administrateur du club garde toujours ses six applis : personne ne peut s’enfermer dehors.</p>}
          <div className="grid items-start gap-2 @2xl:grid-cols-2">
            {APPLIS.map((a) => (
              <CarteAppli key={a} p={p} a={a} equipes={equipes} ouvrir={setFen} />
            ))}
          </div>
        </section>
        <aside className="flex min-w-0 flex-col gap-4">
          <Connexion p={p} compte={compte} onRelier={() => geste(async () => (await relierCompte(p.id), await relirePersonne(p.id), relire()))} />
          <Appareils p={p} compte={compte} ici={ici} onUn={(s) => geste(async () => (await deconnecter(p.id, s), relire()))} />
          {!p.administrateur && (
            <div className="flex flex-col gap-2">
              <button type="button" className="btn-soft flex min-h-12 items-center justify-center gap-2 text-sm" onClick={(e) => setFen({ k: 'retablir', at: ancre(e) })}>
                <Icon name="key" className="h-4 w-4" /> Rétablir l’accès
              </button>
              <p className="text-center text-xs text-muted">S’il a perdu son téléphone ou sa clé.</p>
            </div>
          )}
        </aside>
      </div>

      {fen?.k === 'nom' && <ChangerNom p={p} onClose={fermer} />}
      {fen?.k === 'ouvrir' && <OuvrirNextar p={p} equipes={equipes} onClose={fermer} />}
      {fen?.k === 'equipes' && p.user_id && (
        <FenetreAcces
          userId={p.user_id}
          name={p.nom}
          role={p.applis.nextar?.reglages.role === 'preparateur' ? 'preparateur' : 'observateur'}
          onClose={(fait) => {
            fermer()
            // L'affectation part d'abord au serveur : la fiche relit ensuite ce qu'il en dit.
            if (fait) void geste(async () => (supabase && (await syncNow()), await relirePersonne(p.id)))
          }}
        />
      )}
      {fen?.k === 'historique' && <Historique p={p} at={fen.at} onClose={fermer} />}
      {fen?.k === 'staff' && <ChoisirStaff p={p} staffs={staffs} at={fen.at} onClose={fermer} />}
      {fen?.k === 'role' && <RoleDansStaff staff={fen.s} personne={p.id} nom={p.nom} role={fen.s.role} at={fen.at} responsablePossible onClose={fermer} />}
      {fen?.k === 'retablir' && (
        <Retablir
          p={p}
          at={fen.at}
          onClose={fermer}
          onFait={() => {
            fermer()
            relire()
          }}
        />
      )}
    </div>
  )
}

function CarteAppli({ p, a, equipes, ouvrir }: { p: Personne; a: Appli; equipes: string[]; ouvrir: (f: Fenetre) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const o = ouverture(p, a)
  const on = o === 'ouvert'
  const r: Reglages = p.applis[a]?.reglages ?? {}
  const { nom, couleur } = APPLI[a]
  const poser = async (ouvert: boolean, reglages?: Reglages) => {
    setBusy(true)
    setErr('')
    try {
      await regler(p.id, a, ouvert, reglages)
    } catch (e) {
      setErr(texteErreur(e))
    }
    setBusy(false)
  }
  const basculer = (ouvert: boolean) => {
    // Pas encore membre de l'appli Nextar : ce qu'il voit se choisit d'abord.
    if (a === 'nextar' && ouvert && !p.user_id) return ouvrir({ k: 'ouvrir' })
    void poser(ouvert)
  }
  return (
    <div className={`card flex flex-col overflow-hidden ${on ? '' : 'opacity-80'}`} style={{ borderTop: `3px solid ${on ? couleur : 'var(--color-line)'}` }} data-testid={`appli-${a}`}>
      <div className="flex min-h-16 items-center gap-3 py-1 pr-1 pl-3">
        <Ecusson appli={a} className={`h-9 w-9 ${on ? '' : 'opacity-40 grayscale'}`} />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold">{nom}</div>
          <div className="text-xs text-muted">{resume(p, a)}</div>
        </div>
        {o === 'jamais' ? null : <Interrupteur on={on} couleur={couleur} label={`${nom} pour ${p.nom}`} occupe={busy} fige={p.administrateur} onChange={(v) => basculer(v)} />}
      </div>
      {o === 'jamais' && (
        <div className="grid grid-cols-2 gap-2 px-3 pb-3">
          <button type="button" className="btn-soft min-h-11 text-xs" disabled={busy} onClick={() => basculer(true)}>
            Ouvrir
          </button>
          <button type="button" className="btn-ghost min-h-11 text-xs" disabled={busy} onClick={() => basculer(false)}>
            Couper
          </button>
        </div>
      )}
      {on && !p.administrateur && (
        <div className="flex flex-col gap-2 border-t border-line px-3 py-3 empty:hidden">
          {a === 'nextar' && r.role !== 'joueur' && (
            <>
              <span className="label mb-0">Rôle dans le club</span>
              <Choix label="Rôle dans le club" value={r.role as 'preparateur' | 'observateur'} options={CHOIX_ROLE} onChange={(role) => void poser(true, { role })} />
              <button type="button" className="flex min-h-11 items-center gap-2 rounded-xl bg-panel-2 px-3 text-left text-[13px] font-semibold" onClick={() => ouvrir({ k: 'equipes' })}>
                <span className="min-w-0 flex-1">{r.equipes == null ? 'Toutes les équipes' : r.equipes.join(' · ') || 'Aucune équipe'}</span>
                <span className="shrink-0 text-xs text-marque-forte">Changer</span>
              </button>
            </>
          )}
          {a === 'nextar' && r.role === 'joueur' && <p className="text-xs text-muted">{ROLE_CLUB[r.role as RoleClub]} : son espace se règle depuis sa fiche joueur.</p>}
          {a === 'studio' && (
            <>
              <span className="label mb-0">Factuel commun</span>
              <Choix label="Factuel commun" value={r.niveau} options={CHOIX_NIVEAU} onChange={(niveau) => void poser(true, { niveau })} />
              <p className="text-xs text-muted">Buts, tirs, arrêts, pertes, 7 m, 2 min, temps morts.</p>
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 text-[13px]">
                  <span className="block font-semibold">Calque de travail</span>
                  <span className="block text-xs text-muted">Son travail à lui, par-dessus le match.</span>
                </span>
                <Interrupteur on={!!r.calque} couleur={couleur} label="Calque de travail" occupe={busy} onChange={(calque) => void poser(true, { calque })} />
              </div>
              <span className="label mb-0">Staffs</span>
              <PastillesStaff p={p} ouvrir={ouvrir} />
              <span className="label mb-0">Équipes</span>
              <ChoixEquipes value={r.equipes ?? null} options={equipes} disabled={busy} onChange={(e) => void poser(true, { equipes: e })} />
            </>
          )}
          {a === 'mymove' && (
            <>
              <Choix label="Joueur ou staff" value={r.role as 'joueur' | 'staff'} options={CHOIX_MYMOVE} onChange={(role) => void poser(true, { role })} />
              <span className="label mb-0">Équipe</span>
              <ChoixEquipes value={r.equipes ?? []} options={equipes} toutes={false} disabled={busy} onChange={(e) => void poser(true, { equipes: e })} />
            </>
          )}
          {a === 'training' && (
            <>
              <span className="label mb-0">Séances des équipes</span>
              <ChoixEquipes value={r.equipes ?? null} options={equipes} disabled={busy} onChange={(e) => void poser(true, { equipes: e })} />
            </>
          )}
          {a === 'live' && <p className="text-xs text-muted">Filmer reste libre ; l’envoi à Nextar demande cet accord.</p>}
          {a === 'partenaires' && <p className="text-xs text-muted">Les partenaires du club et leurs logos.</p>}
        </div>
      )}
      {/* Dans un staff sans Studio : ses staffs restent visibles et réglables. */}
      {a === 'studio' && !on && !!p.staffs.length && (
        <div className="flex flex-col gap-2 border-t border-line px-3 py-3">
          <span className="label mb-0">Staffs (sans Studio pour l’instant)</span>
          <PastillesStaff p={p} ouvrir={ouvrir} />
        </div>
      )}
      {err && (
        <div className="px-3 pb-3">
          <Erreur>{err}</Erreur>
        </div>
      )}
    </div>
  )
}

function PastillesStaff({ p, ouvrir }: { p: Personne; ouvrir: (f: Fenetre) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {p.staffs.map((s) => (
        <button key={s.id} type="button" className={`${pillClass(true)} min-h-11`} onClick={(e) => ouvrir({ k: 'role', at: ancre(e), s })}>
          {s.nom} · {ROLE_STAFF[s.role].toLowerCase()}
        </button>
      ))}
      <button type="button" className={`${pillClass(false)} min-h-11`} onClick={(e) => ouvrir({ k: 'staff', at: ancre(e) })}>
        + Staff
      </button>
    </div>
  )
}

const Ligne = ({ titre, sous, droite }: { titre: ReactNode; sous?: ReactNode; droite?: ReactNode }) => (
  <div className="flex min-h-12 items-center gap-2 border-b border-line px-3 py-1.5 last:border-0">
    <div className="min-w-0 flex-1">
      <div className="text-[13.5px] font-semibold break-words">{titre}</div>
      {sous && <div className="text-xs text-muted">{sous}</div>}
    </div>
    {droite && <div className="shrink-0 text-xs text-muted">{droite}</div>}
  </div>
)

function Connexion({ p, compte, onRelier }: { p: Personne; compte: EtatCompte; onRelier: () => Promise<void> }) {
  const c = compte && 'c' in compte ? compte.c : null
  const google = p.connexion === 'google' || !!c?.fournisseurs.includes('google')
  const code = p.connexion === 'code'
  const [busy, setBusy] = useState(false)
  return (
    <section className="flex flex-col gap-2" aria-label="Connexion">
      <SectionTitle>Connexion</SectionTitle>
      <div className="card overflow-hidden">
        <Ligne titre="Google" droite={google ? (p.connexion === 'google' ? 'utilisée' : 'reliée') : 'possible'} />
        <Ligne titre="Code par e-mail" sous={<span className="break-all">{p.email}</span>} droite={code ? 'utilisé' : 'possible'} />
        <Ligne titre="Apple" droite="bientôt" />
      </div>
      {!p.relie && compte && 'c' in compte && (
        <div className="flex flex-col gap-2 rounded-xl bg-panel-2 p-3 text-xs">
          <p>Son compte Nextar n’est pas encore relié à cette adresse.</p>
          <button
            type="button"
            className="btn-soft min-h-11 text-xs"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void onRelier().finally(() => setBusy(false))
            }}
          >
            {busy ? '…' : 'Préparer son compte Nextar'}
          </button>
        </div>
      )}
      {compte && 'erreur' in compte && <p className="text-xs text-muted">{compte.erreur}</p>}

      <SectionTitle
        className="mt-2"
        info={
          <>
            <p>L’empreinte, le visage ou le code du téléphone : une clé d’accès ne se devine pas et ne se donne pas.</p>
            <p>Elle est attendue pour l’administrateur du club et les responsables de staff. Chacun ajoute la sienne depuis son compte.</p>
          </>
        }
      >
        Clé d’accès
      </SectionTitle>
      <div className="card overflow-hidden" data-testid="cles">
        {c?.cles.map((k) => <Ligne key={k.id} titre={k.nom || 'Clé d’accès'} sous={`Ajoutée ${quand(k.cree_le)}${k.vue_le ? ` · utilisée ${quand(k.vue_le)}` : ''}`} droite={<Icon name="key" className="h-4 w-4 text-vert" />} />)}
        {!c?.cles.length && <Ligne titre="Pas encore de clé" sous={cleAttendue(p) ? 'Attendue : administrateur du club ou responsable de staff.' : 'Pas demandée : aucun rôle important.'} />}
      </div>
    </section>
  )
}

function Appareils({ p, compte, ici, onUn }: { p: Personne; compte: EtatCompte; ici: Appareil[] | null; onUn: (session?: string) => Promise<void> }) {
  const [busy, setBusy] = useState('')
  const c = compte && 'c' in compte ? compte.c : null
  const liste = [...(ici ?? []).map((x) => ({ ...x, ou: 'l’appli Nextar' })), ...(c?.appareils ?? []).map((x) => ({ ...x, ou: 'compte Nextar' }))]
  const faire = (s?: string) => {
    setBusy(s ?? 'tous')
    void onUn(s).finally(() => setBusy(''))
  }
  const autres = liste.filter((x) => !x.ici)
  return (
    <section className="flex flex-col gap-2" aria-label="Appareils connectés">
      <SectionTitle>Appareils connectés</SectionTitle>
      <div className="card overflow-hidden" data-testid="appareils">
        {ici === null && <Ligne titre="Lecture…" />}
        {ici !== null && !liste.length && <Ligne titre="Aucun appareil connecté" />}
        {liste.map((x) => (
          <Ligne
            key={x.ou + x.id}
            titre={appareil(x.agent)}
            sous={`${x.ou}${x.vu_le ? ` · ${quand(x.vu_le)}` : ''}`}
            droite={
              x.ici ? (
                'cet appareil'
              ) : p.administrateur && !p.moi ? null : (
                <button type="button" className="min-h-11 px-2 text-xs font-bold text-marque-forte" disabled={!!busy} onClick={() => faire(x.id)}>
                  {busy === x.id ? '…' : 'Déconnecter'}
                </button>
              )
            }
          />
        ))}
      </div>
      {autres.length > 1 && !p.administrateur && (
        <button type="button" className="btn-ghost min-h-11 text-xs" disabled={!!busy} onClick={() => faire()}>
          {busy === 'tous' ? '…' : 'Déconnecter tous ses appareils'}
        </button>
      )}
    </section>
  )
}

// =====================================================================================================================
// Staffs : l'administrateur les a tous, un responsable a le sien
// =====================================================================================================================

export function Staffs() {
  const moi = useMoi()
  const droits = moi === null || moi === 'absente' ? null : moi
  const admin = !!droits?.admin
  const { valeur, erreur } = useMesStaffs(!!droits)
  const liste = useListe(admin)
  const [fiche, setFiche] = useState<MonStaff | 'nouveau' | null>(null)
  const [ajout, setAjout] = useState<MonStaff | null>(null)
  const [role, setRole] = useState<{ s: MonStaff; id: string; nom: string; role: RoleStaff; at: AxisAnchor } | null>(null)
  const [info, setInfo] = useState<{ s: string; texte: string } | null>(null)
  if (!droits || (!droits.admin && !droits.responsable)) return <Access />
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Titre sous={admin ? 'Un staff partage un calque de travail dans Studio.' : 'Les personnes qui travaillent avec toi.'}>{admin ? 'Les staffs' : (valeur?.length ?? 0) > 1 ? 'Mes staffs' : 'Mon staff'}</Titre>
        {admin && (
          <button type="button" className="btn-primary flex min-h-11 items-center gap-1.5 px-4 text-sm" onClick={() => setFiche('nouveau')}>
            <Icon name="plus" className="h-4 w-4" /> Nouveau staff
          </button>
        )}
      </div>
      <Erreur>{erreur}</Erreur>
      {!valeur && !erreur && <Message>Lecture…</Message>}
      {valeur?.length === 0 && <Message>Pas encore de staff. Un staff, c’est un groupe d’entraîneurs ou d’analystes qui travaille ensemble sur les matchs.</Message>}
      <div className={`grid items-start gap-3 ${(valeur?.length ?? 0) > 1 ? 'side:grid-cols-2' : ''}`}>
        {valeur?.map((s) => (
          <section key={s.id} className="card flex flex-col overflow-hidden" style={{ borderTop: `3px solid ${APPLI.studio.couleur}` }} data-testid="staff">
            <div className="flex items-center gap-2 px-3 pt-2">
              <div className="min-w-0 flex-1">
                <div className="text-base font-extrabold">{s.nom}</div>
                <div className="text-xs text-muted">{s.equipes.join(' · ') || 'Aucune équipe choisie'}</div>
              </div>
              {admin && (
                <button type="button" className="grid h-11 w-11 place-items-center text-muted" aria-label={`Modifier ${s.nom}`} onClick={() => setFiche(s)}>
                  <Icon name="pencil" className="h-4 w-4" />
                </button>
              )}
            </div>
            <ul className="px-3 py-1">
              {s.membres.map((m) => {
                // Un responsable n'est changé que par l'administrateur.
                const reglable = admin || m.role !== 'responsable'
                return (
                  <li key={m.id} className="flex min-h-14 items-center gap-3 border-b border-line py-1.5">
                    <Bulle nom={m.nom} id={m.id} className="h-9 w-9 text-xs" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold">
                        {m.nom}
                        {m.moi && <span className="font-normal text-muted"> · toi</span>}
                      </div>
                      <div className="truncate text-xs text-muted">{[m.qualite, m.studio === 'coupe' ? 'Studio pas ouvert' : ''].filter(Boolean).join(' · ')}</div>
                    </div>
                    {reglable ? (
                      <button type="button" className={`${pillClass(false)} min-h-11`} onClick={(e) => setRole({ s, id: m.id, nom: m.nom, role: m.role, at: ancre(e) })}>
                        {ROLE_STAFF[m.role]} ▾
                      </button>
                    ) : (
                      <span className="px-2 text-xs font-semibold text-muted">{ROLE_STAFF[m.role]}</span>
                    )}
                  </li>
                )
              })}
              {s.demandes.map((d) => (
                <li key={d.id} className="flex min-h-12 items-center gap-3 border-b border-line py-1.5 text-muted">
                  <Icon name="clock" className="mx-2.5 h-4 w-4 shrink-0" />
                  <div className="min-w-0 flex-1 text-xs">
                    <b className="text-fg">{d.nom}</b> · demandé à l’administrateur {quand(d.le)}
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-2 px-3 pt-1 pb-3">
              {info?.s === s.id && <p className="text-xs text-vert">{info.texte}</p>}
              <button type="button" className="btn-soft min-h-11 text-sm" onClick={() => (setInfo(null), setAjout(s))}>
                + Ajouter quelqu’un
              </button>
            </div>
          </section>
        ))}
      </div>
      {fiche && <FicheStaff staff={fiche === 'nouveau' ? null : fiche} equipes={liste.valeur?.equipes ?? []} onClose={() => setFiche(null)} />}
      {ajout && (
        <AjouterAuStaff
          staff={ajout}
          admin={admin}
          onClose={(texte) => {
            if (texte) setInfo({ s: ajout.id, texte })
            setAjout(null)
          }}
        />
      )}
      {role && <RoleDansStaff staff={role.s} personne={role.id} nom={role.nom} role={role.role} at={role.at} responsablePossible={admin} onClose={() => setRole(null)} />}
    </div>
  )
}
