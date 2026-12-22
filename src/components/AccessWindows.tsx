import { useEffect, useState, type ReactNode } from 'react'
import {
  adresseValable,
  APPLI,
  APPLIS,
  de,
  nomCourt,
  phraseJournal,
  quand,
  ROLE_STAFF,
  ROLE_STAFF_AIDE,
  type Appli,
  type DemandeStaff,
  type LigneJournal,
  type Personne,
  type Reglages,
  type RoleStaff,
  type Staff,
} from '../accesCore'
import { ajouterAuStaff, creerCompte, demanderCompte, ErreurAcces, lireJournal, nommer, poserStaff, regler, relireListe, relireStaffs, retablir, roleStaff, texteErreur, traiterDemande } from '../acces'
import type { AxisAnchor } from './ZoneRadar'
import { ChoixEquipes, Ecusson, Erreur, Interrupteur } from './AccessParts'
import { AnchoredBubble } from './AnchoredBubble'
import { FormActions, FormWindow } from './FormWindow'
import { Icon, Segmented } from './ui'

/* Fenêtres de la page « Accès » (maquette 80). Une saisie : fenêtre de formulaire ; un geste ou une lecture : bulle ancrée là où
   l'on a touché. Fond toujours flouté. */

/** Choix en capsule, à hauteur de doigt. */
export const Choix = <T extends string>(p: { value: T | undefined; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) => (
  <div className="[&_button]:min-h-11 [&_button]:text-[13px]">
    <Segmented<T> {...p} />
  </div>
)

export const CHOIX_ROLE = [
  { value: 'preparateur' as const, label: 'Encadrant' },
  { value: 'observateur' as const, label: 'Observateur' },
]
export const CHOIX_NIVEAU = [
  { value: 'regarder' as const, label: 'Regarder' },
  { value: 'modifier' as const, label: 'Modifier' },
]
export const CHOIX_MYMOVE = [
  { value: 'joueur' as const, label: 'Joueur' },
  { value: 'staff' as const, label: 'Staff' },
]

/** Réglages de départ d'une appli qu'on ouvre. */
export const depart = (a: Appli): Reglages =>
  a === 'nextar' ? { role: 'observateur', equipes: [] } : a === 'studio' ? { niveau: 'regarder', calque: true, equipes: null } : a === 'mymove' ? { role: 'joueur', equipes: [] } : a === 'training' ? { equipes: null } : {}

/** Ce qu'il manque avant d'ouvrir (texte), ou ''. */
export const manque = (a: Appli, r: Reglages) => (a === 'nextar' && r.equipes && !r.equipes.length ? 'Choisis ce qu’il voit : toutes les équipes, ou au moins une.' : '')

/** Réglages d'une appli (création d'un compte, première ouverture de l'appli Nextar). */
export function ReglagesAppli({ appli, value, onChange, equipes }: { appli: Appli; value: Reglages; onChange: (r: Reglages) => void; equipes: string[] }) {
  const mettre = (r: Reglages) => onChange({ ...value, ...r })
  if (appli === 'nextar')
    return (
      <>
        <Choix label="Rôle dans le club" value={value.role as 'preparateur' | 'observateur'} options={CHOIX_ROLE} onChange={(role) => mettre({ role })} />
        <p className="text-xs text-muted">{value.role === 'preparateur' ? 'Tient les fiches, les tests et les événements.' : 'Consulte et donne ses avis.'}</p>
        <span className="label mb-0">Ce qu’il voit</span>
        <ChoixEquipes value={value.equipes ?? null} options={equipes} onChange={(e) => mettre({ equipes: e })} />
      </>
    )
  if (appli === 'studio')
    return (
      <>
        <Choix label="Factuel commun" value={value.niveau} options={CHOIX_NIVEAU} onChange={(niveau) => mettre({ niveau })} />
        <p className="text-xs text-muted">Le factuel commun : buts, tirs, arrêts, pertes, 7 m, 2 min, temps morts.</p>
        <span className="label mb-0">Équipes</span>
        <ChoixEquipes value={value.equipes ?? null} options={equipes} onChange={(e) => mettre({ equipes: e })} />
      </>
    )
  if (appli === 'mymove')
    return (
      <>
        <Choix label="Joueur ou staff" value={value.role as 'joueur' | 'staff'} options={CHOIX_MYMOVE} onChange={(role) => mettre({ role })} />
        <span className="label mb-0">Équipe</span>
        <ChoixEquipes value={value.equipes ?? []} options={equipes} toutes={false} onChange={(e) => mettre({ equipes: e })} />
      </>
    )
  if (appli === 'training')
    return (
      <>
        <span className="label mb-0">Séances des équipes</span>
        <ChoixEquipes value={value.equipes ?? null} options={equipes} onChange={(e) => mettre({ equipes: e })} />
      </>
    )
  return <p className="text-xs text-muted">{appli === 'live' ? 'Filmer reste libre pour tous ; ceci autorise l’envoi à Nextar.' : 'Les partenaires du club et leurs logos.'}</p>
}

const Champ = ({ label, children, aide }: { label: string; children: ReactNode; aide?: ReactNode }) => (
  <label className="flex flex-col gap-1">
    <span className="label mb-0">{label}</span>
    {children}
    {aide && <span className="text-xs text-muted">{aide}</span>}
  </label>
)
const CHAMP = 'field min-h-11 text-base'

/** Ce qui bloque, dans le pied de la fenêtre au-dessus du bouton : toujours visible, même quand le formulaire défile. */
const Souci = ({ children }: { children: ReactNode }) => <div className="order-first flex min-h-0! basis-full flex-col gap-2 empty:hidden">{children}</div>

/** Un seul nom par compte : proposé court (prénom + initiale) si l'on a tapé un nom entier. */
function ChampNom({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const court = nomCourt(value)
  return (
    <div className="flex flex-col gap-1">
      <Champ label="Nom affiché" aide="Prénom et initiale, ou un pseudo : le même partout.">
        <input className={CHAMP} value={value} maxLength={40} autoComplete="off" placeholder="Achille M." onChange={(e) => onChange(e.target.value)} />
      </Champ>
      {value.trim().includes(' ') && court !== value.trim() && (
        <button type="button" className="btn-soft min-h-11 self-start px-3 text-xs" onClick={() => onChange(court)}>
          Écrire « {court} »
        </button>
      )}
    </div>
  )
}

// ---------- Créer un compte (administrateur) ----------

export function CreerCompte({ equipes, demande, onClose, onCree }: { equipes: string[]; demande?: DemandeStaff; onClose: () => void; onCree: (id: string, aRefaire: string) => void }) {
  const [nom, setNom] = useState(demande?.nom ?? '')
  const [email, setEmail] = useState(demande?.email ?? '')
  const [qualite, setQualite] = useState('')
  const [applis, setApplis] = useState<Partial<Record<Appli, Reglages>>>(demande ? { studio: depart('studio') } : {})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [existe, setExiste] = useState('')
  const choisies = APPLIS.filter((a) => applis[a])
  const bloque = choisies.map((a) => manque(a, applis[a]!)).find(Boolean) ?? ''
  const pret = !!nom.trim() && adresseValable(email) && !bloque

  async function creer() {
    setBusy(true)
    setErr('')
    setExiste('')
    try {
      const { personne, relie } = await creerCompte(nom.trim(), email.trim(), qualite.trim())
      // La fiche existe : ce qui ne passerait pas ensuite se refait depuis elle, rien n'est perdu.
      const rates: string[] = relie ? [] : ['son compte Nextar']
      for (const a of choisies)
        try {
          await regler(personne, a, true, applis[a])
        } catch {
          rates.push(APPLI[a].nom)
        }
      if (demande)
        try {
          await traiterDemande(demande.id, true)
        } catch {
          rates.push(demande.staff)
        }
      await relireListe()
      onCree(personne, rates.length ? `À refaire depuis cette fiche : ${rates.join(', ')}.` : '')
    } catch (e) {
      setErr(texteErreur(e))
      if (e instanceof ErreurAcces && e.personne) setExiste(e.personne)
      setBusy(false)
    }
  }

  return (
    <FormWindow title="Créer un compte" onClose={onClose} width={560}>
      {demande && (
        <p className="rounded-xl bg-marque-douce px-3 py-2 text-xs">
          Demandé par <b>{demande.par ?? 'un responsable'}</b> pour {demande.staff} ({ROLE_STAFF[demande.role].toLowerCase()}) : l’entrée se fait à la création.
        </p>
      )}
      <ChampNom value={nom} onChange={setNom} />
      <Champ label="Adresse e-mail" aide="Connexion avec Google ou un code reçu à cette adresse. Apple : bientôt.">
        <input className={CHAMP} type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={email} placeholder="achille@exemple.fr" onChange={(e) => setEmail(e.target.value)} />
      </Champ>
      <Champ label="Fonction (facultatif)">
        <input className={CHAMP} value={qualite} maxLength={60} autoComplete="off" placeholder="Analyste vidéo, joueur U18…" onChange={(e) => setQualite(e.target.value)} />
      </Champ>
      <div className="flex flex-col gap-2">
        <span className="label mb-0">Ses applis</span>
        {APPLIS.map((a) => (
          <div key={a} className="rounded-xl border border-line bg-panel">
            <div className="flex min-h-14 items-center gap-3 pr-1 pl-3">
              <Ecusson appli={a} className="h-8 w-8" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold">{APPLI[a].nom}</div>
                <div className="truncate text-xs text-muted">{APPLI[a].quoi}</div>
              </div>
              <Interrupteur
                on={!!applis[a]}
                couleur={APPLI[a].couleur}
                label={`Ouvrir ${APPLI[a].nom}`}
                onChange={(on) =>
                  setApplis((x) => {
                    const { [a]: _, ...reste } = x
                    return on ? { ...reste, [a]: depart(a) } : reste
                  })
                }
              />
            </div>
            {applis[a] && (
              <div className="flex flex-col gap-2 border-t border-line px-3 py-3">
                <ReglagesAppli appli={a} value={applis[a]!} equipes={equipes} onChange={(r) => setApplis((x) => ({ ...x, [a]: r }))} />
              </div>
            )}
          </div>
        ))}
      </div>
      <FormActions>
        <Souci>
          {bloque && <p className="text-xs text-ambre">{bloque}</p>}
          <Erreur>{err}</Erreur>
          {existe && (
            <button type="button" className="btn-soft min-h-11 text-xs" onClick={() => onCree(existe, '')}>
              Ouvrir sa fiche
            </button>
          )}
        </Souci>
        <button type="button" className="btn-primary min-h-11! flex-1 text-sm" disabled={!pret || busy} onClick={() => void creer()}>
          {busy ? 'Création…' : nom.trim() ? `Créer le compte ${de(nom.trim())}` : 'Créer le compte'}
        </button>
      </FormActions>
    </FormWindow>
  )
}

/** Première ouverture de l'appli Nextar pour quelqu'un qui n'y a pas encore de compte : ce qu'il voit se choisit AVANT. */
export function OuvrirNextar({ p, equipes, onClose }: { p: Personne; equipes: string[]; onClose: () => void }) {
  const [r, setR] = useState<Reglages>(depart('nextar'))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function ouvrir() {
    setBusy(true)
    setErr('')
    try {
      await regler(p.id, 'nextar', true, r)
      onClose()
    } catch (e) {
      setErr(texteErreur(e))
      setBusy(false)
    }
  }
  return (
    <FormWindow title={`Ouvrir l’appli Nextar à ${p.nom}`} onClose={onClose} width={520} guard={false}>
      <ReglagesAppli appli="nextar" value={r} onChange={setR} equipes={equipes} />
      {manque('nextar', r) && <p className="text-xs text-muted">{manque('nextar', r)}</p>}
      <FormActions>
        <Souci>
          <Erreur>{err}</Erreur>
        </Souci>
        <button type="button" className="btn-primary min-h-11! flex-1 text-sm" disabled={busy || !!manque('nextar', r)} onClick={() => void ouvrir()}>
          {busy ? 'Ouverture…' : 'Ouvrir'}
        </button>
      </FormActions>
    </FormWindow>
  )
}

export function ChangerNom({ p, onClose }: { p: Personne; onClose: () => void }) {
  const [nom, setNom] = useState(p.nom)
  const [qualite, setQualite] = useState(p.qualite ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function enregistrer() {
    setBusy(true)
    setErr('')
    try {
      await nommer(p.id, nom.trim(), qualite.trim())
      onClose()
    } catch (e) {
      setErr(texteErreur(e))
      setBusy(false)
    }
  }
  return (
    <FormWindow title="Son nom affiché" onClose={onClose} width={460}>
      <ChampNom value={nom} onChange={setNom} />
      <Champ label="Fonction (facultatif)">
        <input className={CHAMP} value={qualite} maxLength={60} autoComplete="off" onChange={(e) => setQualite(e.target.value)} />
      </Champ>
      <p className="text-xs text-muted">Un compte, un nom : l’appli Nextar le reprend tout de suite (ses avis compris), les autres applis à sa prochaine connexion.</p>
      <FormActions>
        <Souci>
          <Erreur>{err}</Erreur>
        </Souci>
        <button type="button" className="btn-primary min-h-11! flex-1 text-sm" disabled={busy || !nom.trim()} onClick={() => void enregistrer()}>
          {busy ? '…' : 'Enregistrer'}
        </button>
      </FormActions>
    </FormWindow>
  )
}

// ---------- Rétablir l'accès ----------

export function Retablir({ p, at, onClose, onFait }: { p: Personne; at: AxisAnchor; onClose: () => void; onFait: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const etapes = [
    'Ses clés d’accès sont retirées et tous ses appareils sont déconnectés.',
    'Reconnexion avec Google ou un code reçu par mail.',
    'Nouvelle clé d’accès à ajouter depuis son compte, dès qu’elles sont ouvertes.',
  ]
  async function faire() {
    setBusy(true)
    setErr('')
    try {
      await retablir(p.id)
      onFait()
    } catch (e) {
      setErr(texteErreur(e))
      setBusy(false)
    }
  }
  return (
    <AnchoredBubble at={at} wide label={`Rétablir l’accès ${de(p.nom)}`} title={`Rétablir l’accès ${de(p.nom)}`} sub="Téléphone ou clé d’accès perdus." onClose={onClose} testId="retablir">
      <div className="mt-3 flex flex-col gap-3 overflow-y-auto">
        <ol className="flex flex-col gap-2.5">
          {etapes.map((t, i) => (
            <li key={t} className="flex items-start gap-3 text-[13.5px] leading-snug">
              <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-marque-douce text-xs font-extrabold text-marque-forte">
                {i + 1}
              </span>
              {t}
            </li>
          ))}
        </ol>
        <p className="rounded-xl bg-panel-2 px-3 py-2 text-xs">Ses applis, ses staffs et son travail ne changent pas.</p>
        <Erreur>{err}</Erreur>
        <button type="button" className="btn-primary min-h-11 text-sm" disabled={busy} onClick={() => void faire()}>
          {busy ? '…' : 'Rétablir l’accès'}
        </button>
      </div>
    </AnchoredBubble>
  )
}

// ---------- Historique ----------

export function Historique({ p, at, onClose }: { p?: Personne; at: AxisAnchor; onClose: () => void }) {
  const [lignes, setLignes] = useState<LigneJournal[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let la = true
    lireJournal(p?.id).then(
      (l) => la && setLignes(l),
      (e) => la && setErr(texteErreur(e)),
    )
    return () => {
      la = false
    }
  }, [p?.id])
  return (
    <AnchoredBubble at={at} wide label="Historique des accès" title="Historique" sub={p ? p.nom : 'Qui a changé quoi'} onClose={onClose} testId="historique">
      <div className="mt-2 max-h-[60dvh] overflow-y-auto">
        <Erreur>{err}</Erreur>
        {!lignes && !err && <p className="py-4 text-xs text-muted">Lecture…</p>}
        {lignes?.length === 0 && <p className="py-4 text-xs text-muted">Rien n’a encore été changé ici.</p>}
        {lignes?.map((j, i) => (
          <div key={i} className="border-b border-line py-2 last:border-0">
            <div className="text-[13px]">
              {!p && j.resume && <b>{j.resume} · </b>}
              {phraseJournal(j)}
            </div>
            <div className="text-xs text-muted">
              {j.qui ?? 'Le serveur'} · {quand(j.le)}
            </div>
          </div>
        ))}
      </div>
    </AnchoredBubble>
  )
}

// ---------- Staffs ----------

/** Rôle d'un membre dans un staff, ou le retirer. `responsablePossible` : administrateur seulement. */
export function RoleDansStaff({ staff, personne, nom, role, at, responsablePossible, onClose }: { staff: Staff; personne: string; nom: string; role: RoleStaff; at: AxisAnchor; responsablePossible: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const roles = (['responsable', 'sequenceur', 'lecteur'] as const).filter((r) => responsablePossible || r !== 'responsable')
  async function mettre(r: RoleStaff | null) {
    if (r === role) return onClose()
    setBusy(true)
    try {
      await roleStaff(staff.id, personne, r)
      await Promise.all([relireStaffs(), responsablePossible ? relireListe() : null])
      onClose()
    } catch (e) {
      setErr(texteErreur(e))
      setBusy(false)
    }
  }
  return (
    <AnchoredBubble at={at} label={`${nom} dans ${staff.nom}`} title={nom} sub={staff.nom} onClose={onClose} testId="role-staff">
      <div className="mt-2 flex flex-col">
        {roles.map((r) => (
          <button key={r} type="button" disabled={busy} aria-pressed={r === role} onClick={() => void mettre(r)} className="flex min-h-12 items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-panel-2">
            <Icon name="check" className={`h-4 w-4 shrink-0 text-marque-forte ${r === role ? '' : 'invisible'}`} />
            <span>
              <span className="block text-sm font-bold">{ROLE_STAFF[r]}</span>
              <span className="block text-xs text-muted">{ROLE_STAFF_AIDE[r]}</span>
            </span>
          </button>
        ))}
        <button type="button" disabled={busy} onClick={() => void mettre(null)} className="mt-1 min-h-11 border-t border-line px-2 pt-1 text-left text-sm font-semibold">
          Retirer de ce staff
        </button>
        <Erreur>{err}</Erreur>
      </div>
    </AnchoredBubble>
  )
}

/** Ajouter la personne de la fiche à un staff (administrateur). */
export function ChoisirStaff({ p, staffs, at, onClose }: { p: Personne; staffs: Staff[]; at: AxisAnchor; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [role, setRole] = useState<RoleStaff>('sequenceur')
  const libres = staffs.filter((s) => !p.staffs.some((x) => x.id === s.id))
  async function ajouter(s: Staff) {
    setBusy(true)
    try {
      await roleStaff(s.id, p.id, role)
      await Promise.all([relireListe(), relireStaffs()])
      onClose()
    } catch (e) {
      setErr(texteErreur(e))
      setBusy(false)
    }
  }
  return (
    <AnchoredBubble at={at} label="Ajouter à un staff" title="Ajouter à un staff" sub={ROLE_STAFF_AIDE[role]} onClose={onClose}>
      <div className="mt-2 flex flex-col gap-2">
        <Choix<RoleStaff> label="Son rôle" value={role} onChange={setRole} options={(['responsable', 'sequenceur', 'lecteur'] as const).map((r) => ({ value: r, label: ROLE_STAFF[r] }))} />
        {libres.map((s) => (
          <button key={s.id} type="button" disabled={busy} className="btn-soft min-h-11 text-left text-sm" onClick={() => void ajouter(s)}>
            {s.nom}
          </button>
        ))}
        {!libres.length && <p className="text-xs text-muted">{staffs.length ? 'Déjà dans tous les staffs.' : 'Crée d’abord un staff : page Accès, ⋮, « Les staffs ».'}</p>}
        <Erreur>{err}</Erreur>
      </div>
    </AnchoredBubble>
  )
}

/** Un staff : son nom et ses équipes (administrateur). */
export function FicheStaff({ staff, equipes, onClose }: { staff: Staff | null; equipes: string[]; onClose: () => void }) {
  const [nom, setNom] = useState(staff?.nom ?? '')
  const [eq, setEq] = useState<string[]>(staff?.equipes ?? [])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function enregistrer() {
    setBusy(true)
    setErr('')
    try {
      await poserStaff(staff?.id ?? null, nom.trim(), eq)
      onClose()
    } catch (e) {
      setErr(texteErreur(e))
      setBusy(false)
    }
  }
  return (
    <FormWindow title={staff ? staff.nom : 'Nouveau staff'} onClose={onClose} width={460}>
      <Champ label="Nom du staff">
        <input className={CHAMP} value={nom} maxLength={60} autoComplete="off" placeholder="Staff U18" onChange={(e) => setNom(e.target.value)} />
      </Champ>
      <div className="flex flex-col gap-1.5">
        <span className="label mb-0">Ses équipes</span>
        <ChoixEquipes value={eq} options={equipes} toutes={false} onChange={(v) => setEq(v ?? [])} />
      </div>
      <FormActions>
        <Souci>
          <Erreur>{err}</Erreur>
        </Souci>
        <button type="button" className="btn-primary min-h-11! flex-1 text-sm" disabled={busy || !nom.trim()} onClick={() => void enregistrer()}>
          {busy ? '…' : staff ? 'Enregistrer' : 'Créer le staff'}
        </button>
      </FormActions>
    </FormWindow>
  )
}

/** Ajouter à un staff une personne qui a déjà un compte ; sinon, la demander à l'administrateur. */
export function AjouterAuStaff({ staff, admin, onClose }: { staff: Staff; admin: boolean; onClose: (texte?: string) => void }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<RoleStaff>('sequenceur')
  const [nom, setNom] = useState('')
  const [inconnu, setInconnu] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function faire() {
    setBusy(true)
    setErr('')
    try {
      if (inconnu) {
        await demanderCompte(staff.id, nom.trim(), email.trim(), role)
        await relireStaffs()
        return onClose(`Demande envoyée à l’administrateur pour ${nom.trim()}.`)
      }
      const r = await ajouterAuStaff(staff.id, email.trim(), role)
      if (r.statut === 'inconnu') {
        setInconnu(true)
        setBusy(false)
        return
      }
      if (r.statut === 'deja') {
        setErr(`${r.nom} est déjà dans ce staff.`)
        setBusy(false)
        return
      }
      await Promise.all([relireStaffs(), admin ? relireListe() : null])
      onClose(`${r.nom} est dans ${staff.nom}.`)
    } catch (e) {
      setErr(texteErreur(e))
      setBusy(false)
    }
  }
  return (
    <FormWindow title={`Ajouter à ${staff.nom}`} onClose={() => onClose()} width={460}>
      <Champ label="Son adresse e-mail" aide="Celle de son compte Nextar.">
        <input
          className={CHAMP}
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          value={email}
          placeholder="nina@exemple.fr"
          onChange={(e) => {
            setEmail(e.target.value)
            setInconnu(false)
          }}
        />
      </Champ>
      <div className="flex flex-col gap-1.5">
        <span className="label mb-0">Son rôle dans le staff</span>
        <Choix<RoleStaff> label="Son rôle dans le staff" value={role} onChange={setRole} options={(['sequenceur', 'lecteur'] as const).map((r) => ({ value: r, label: ROLE_STAFF[r] }))} />
        <p className="text-xs text-muted">{ROLE_STAFF_AIDE[role]}</p>
      </div>
      {inconnu && !admin && (
        <div className="flex flex-col gap-2 rounded-xl bg-marque-douce p-3">
          <p className="text-[13px]">Pas encore de compte à cette adresse. L’administrateur du club peut le créer : envoie-lui la demande.</p>
          <ChampNom value={nom} onChange={setNom} />
        </div>
      )}
      {inconnu && admin && <p className="rounded-xl bg-marque-douce px-3 py-2 text-[13px]">Pas encore de compte à cette adresse : crée-le depuis la page Accès, puis ajoute-le ici.</p>}
      <FormActions>
        <Souci>
          <Erreur>{err}</Erreur>
        </Souci>
        <button type="button" className="btn-primary min-h-11! flex-1 text-sm" disabled={busy || !adresseValable(email) || (inconnu && (admin || !nom.trim()))} onClick={() => void faire()}>
          {busy ? '…' : inconnu && !admin ? 'Envoyer la demande' : 'Ajouter'}
        </button>
      </FormActions>
    </FormWindow>
  )
}
