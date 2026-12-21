import { useEffect, useState } from 'react'
import { refreshRole, ROLE_HELP, ROLE_LABEL, type Role } from '../roles'
import { CHARGE_REGLES } from '../charge'
import { demanderPresence, supabase } from '../sync'
import { ask } from './Confirm'
import { fold } from './PlayerFilter'
import { Icon, SectionTitle, Segmented } from './ui'
import { ZonePicker } from './ZonePicker'
import { appName } from '../appBrand'
import { LoadMore } from './InfiniteList'
import { DemandesAcces } from './CompteClub'
import { AccessBadge, FenetreAcces, useAccessBadge } from './AccesEquipes'

/*
 * Membres du staff (administrateurs) : créer, modifier, supprimer des observateurs et des encadrants,
 * depuis n'importe quel appareil. Tout passe par le serveur (supabase/014_gestion_membres.sql) :
 * l'appli ne peut ni créer, ni nommer, ni modifier un administrateur.
 */

interface Profile {
  user_id: string
  email: string | null
  full_name: string | null
  role: Role | null
  departments: string[] | null
  phone: string | null
}

/** Accès à transmettre à un membre (après création, ou nouveau mot de passe). */
interface Access {
  name: string
  email: string
  phone: string
  password: string
  isNew: boolean
}

// « joueur » (espace joueur, supabase/051) : le compte d'un jeune, relié ensuite à sa fiche par un code donné depuis la fiche.
type StaffRole = 'observateur' | 'preparateur' | 'joueur'

/**
 * Connecté : dernier signe de vie de l'appli il y a moins de 1 min 30 (supabase/030 : un toutes les 30 s ; avec 061, tant que
 * cet écran est affiché, « qui est là ? » toutes les 45 s et chaque appareil affiché répond en moins de 10 s, src/presence.ts).
 */
const ONLINE_MS = 90_000
const DAY = (t: number) => new Date(t).toDateString()

function fmtDay(t: number) {
  const d = new Date(t)
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}
function fmtTime(t: number) {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')} h ${String(d.getMinutes()).padStart(2, '0')}`
}

/** « vu il y a 5 min », « vu il y a 2 h », « vu hier », « vu le 3 oct. ». */
function seenLabel(t: number) {
  const ago = Date.now() - t
  if (ago < 60 * 60_000) return `vu il y a ${Math.max(1, Math.floor(ago / 60_000))} min`
  if (DAY(t) === DAY(Date.now())) return `vu il y a ${Math.floor(ago / 3_600_000)} h`
  if (DAY(t) === DAY(Date.now() - 86_400_000)) return 'vu hier'
  return `vu le ${fmtDay(t)}`
}

/** Pastille verte si connecté, sinon dernière connexion (rien tant que le serveur n'a pas répondu). */
function Seen({ t }: { t: number | null | undefined }) {
  if (t === undefined) return null
  if (t && Date.now() - t < ONLINE_MS) return <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" title="Connecté en ce moment" />
  return <span className="text-[10px] text-muted">{t ? seenLabel(t) : 'jamais vu'}</span>
}

interface Connection {
  session_id: string
  device: string | null
  started_at: string
  last_seen_at: string
}

/** Journal des connexions d'un membre : une ligne par ouverture de l'appli, la plus récente d'abord. */
function ConnectionLog({ userId }: { userId: string }) {
  const PAGE = 30
  const [rows, setRows] = useState<Connection[]>([])
  const [more, setMore] = useState(false)
  const [state, setState] = useState<'…' | 'ok' | 'err'>('…')
  const [busy, setBusy] = useState(false)

  async function load(from: number) {
    setBusy(true)
    const { data, error } = await supabase!
      .from('hb_connections')
      .select('session_id, device, started_at, last_seen_at')
      .eq('user_id', userId)
      .order('started_at', { ascending: false })
      .range(from, from + PAGE) // une ligne de plus : y en a-t-il encore ?
    setBusy(false)
    if (error) return setState('err')
    setRows((r) => [...r.slice(0, from), ...(data as Connection[]).slice(0, PAGE)])
    setMore(data.length > PAGE)
    setState('ok')
  }
  useEffect(() => {
    void load(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  return (
    <div className="flex flex-col gap-0.5 text-[11px]">
      <span className="label">Connexions (6 derniers mois)</span>
      {state === 'err' && <p className="text-muted">Journal indisponible.</p>}
      {state === 'ok' && rows.length === 0 && <p className="text-muted">Aucune connexion enregistrée.</p>}
      {rows.map((c) => {
        const a = Date.parse(c.started_at)
        const b = Date.parse(c.last_seen_at)
        const end = Date.now() - b < ONLINE_MS ? 'en cours' : `${DAY(a) === DAY(b) ? '' : fmtDay(b) + ' '}${fmtTime(b)}`
        return (
          <div key={c.session_id} className="text-muted">
            <span className="text-fg">{fmtDay(a)}</span> · {fmtTime(a)} – {end}
            {c.device && ` · ${c.device}`}
          </div>
        )
      })}
      {/* Les connexions plus anciennes arrivent en descendant. */}
      <LoadMore more={more && state === 'ok'} busy={busy} at={rows.length} onMore={() => void load(rows.length)} label="voir plus" />
    </div>
  )
}

/** Mot de passe provisoire facile à dicter (sans 0/O, 1/l…) : « kq7m-x4tr-9b ». */
function generatePassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789'
  const r = crypto.getRandomValues(new Uint32Array(10))
  const s = Array.from(r, (n) => chars[n % chars.length]).join('')
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`
}

function accessMessage(a: Access) {
  const url = location.origin + import.meta.env.BASE_URL
  // Lien qui connecte en un clic (voir AuthGate) ; la partie après « # » ne quitte pas le téléphone.
  const link = `${url}#acces=${encodeURIComponent(a.email)}:${encodeURIComponent(a.password)}`
  const first = a.name.split(/\s+/)[0]
  return [
    `Bonjour ${first},`,
    '',
    a.isNew ? `Voici ton accès à ${appName()}, l’appli du staff.` : `Voici un lien pour changer ton mot de passe ${appName()}.`,
    a.isNew
      ? 'Clique sur ce lien pour te connecter (valable 24 h), puis choisis ton mot de passe :'
      : 'Clique dessus (valable 24 h), puis choisis ton nouveau mot de passe :',
    link,
    '',
    `Si le lien ne marche pas : ouvre ${url}`,
    `Identifiant : ${a.email}`,
    `Mot de passe provisoire : ${a.password}`,
    '',
    'Pour installer l’appli sur ton téléphone :',
    '- Android (Chrome) : menu ⋮ → « Installer l’application »',
    '- iPhone (Safari) : Partager → « Sur l’écran d’accueil »',
  ].join('\n')
}

/** Envoyer l'accès avec l'écran de partage du téléphone (le message part de l'appareil de l'administrateur). */
function AccessShare({ access, onClose }: { access: Access; onClose: () => void }) {
  const text = accessMessage(access)
  const subject = `Ton accès à ${appName()}`
  const canShare = typeof navigator.share === 'function'
  const phone = access.phone.replace(/[^\d+]/g, '')
  const [copied, setCopied] = useState(false)
  return (
    <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
      <div className="font-bold text-emerald-300">{access.isNew ? `Compte créé pour ${access.name}` : `Lien de changement de mot de passe pour ${access.name}`}</div>
      <div className="mt-1">
        Identifiant : <b>{access.email}</b>
        <br />
        Mot de passe provisoire : <b className="font-mono text-sm">{access.password}</b>
      </div>
      <div className="mt-1 text-[11px] text-muted">
        Envoie-lui maintenant : ce mot de passe ne sera plus affiché. Le message contient un lien qui le connecte en un clic, valable 24 h ; il
        choisira ensuite son mot de passe.
      </div>
      {canShare ? (
        <div className="mt-2 flex gap-2">
          {/* Écran de partage du téléphone : WhatsApp, Telegram, e-mail… et « Copier ». */}
          <button className="btn-primary flex-1 text-xs" onClick={() => void navigator.share({ title: subject, text }).catch(() => {})}>
            Partager…
          </button>
          {/* SMS : ouvre directement la conversation avec son numéro, message déjà écrit. */}
          {phone && (
            <a className="btn-ghost flex flex-1 items-center justify-center gap-1.5 text-xs" href={`sms:${phone}?&body=${encodeURIComponent(text)}`}>
              <Icon name="message" className="h-3.5 w-3.5" />
              SMS
            </a>
          )}
        </div>
      ) : (
        // Navigateur d'ordinateur sans partage : e-mail tout prêt, ou copier le message pour le coller où l'on veut.
        <div className="mt-2 grid grid-cols-2 gap-2">
          <a
            className="btn-primary flex items-center justify-center gap-1.5 text-xs"
            href={`mailto:${encodeURIComponent(access.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`}
          >
            <Icon name="mail" className="h-3.5 w-3.5" />
            E-mail
          </a>
          <button className="btn-ghost text-xs" onClick={() => void navigator.clipboard?.writeText(text).then(() => setCopied(true))}>
            {copied ? 'Message copié ✓' : 'Copier le message'}
          </button>
        </div>
      )}
      <div className="mt-2 flex justify-end">
        <button className="btn px-3 py-1 text-xs text-muted" onClick={onClose}>
          Terminé
        </button>
      </div>
    </div>
  )
}

export function Members() {
  const [list, setList] = useState<Profile[] | null>(null)
  const [me, setMe] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState<string | null>(null) // id du membre ouvert, ou 'nouveau'
  const [access, setAccess] = useState<Access | null>(null)
  // Dernière connexion de chaque membre (supabase/030 ; absent avant 030 : rien d'affiché).
  const [seen, setSeen] = useState<Record<string, number> | null>(null)
  // Comptes joueurs (espace joueur) : à part, repliés (un pôle entier, c'est des centaines de comptes).
  const [showPlayers, setShowPlayers] = useState(false)
  // Ce que voit chacun (maquette 74, écran D) : « Tout le club », « N1 seulement ».
  const badge = useAccessBadge()
  const [accesInfo, setAccesInfo] = useState('')

  async function load() {
    setErr('')
    const [{ data: s }, { data, error }] = await Promise.all([
      supabase!.auth.getSession(),
      // E-mail et téléphone : réservés aux administrateurs (supabase/029, hb_members) ; avant 029, lecture directe.
      supabase!.rpc('hb_members').then((r) =>
        r.error?.code === 'PGRST202' ? supabase!.from('hb_profiles').select('user_id, email, full_name, role, departments, phone').order('full_name') : r,
      ),
    ])
    setMe(s.session?.user.id ?? null)
    if (error) setErr(navigator.onLine ? `Liste indisponible : ${error.message}` : 'La gestion des membres se fait en ligne.')
    else setList(data as Profile[])
  }
  useEffect(() => {
    void load()
  }, [])
  useEffect(() => {
    const loadSeen = () =>
      void supabase!.rpc('hb_last_seen').then(({ data, error }) => {
        if (!error) setSeen(Object.fromEntries((data as { user_id: string; last_seen_at: string }[]).map((r) => [r.user_id, Date.parse(r.last_seen_at)])))
      })
    loadSeen()
    const t = setInterval(loadSeen, 20_000)
    // « Qui est là ? » (src/presence.ts) : tant que l'écran est affiché ; les réponses arrivent avant la relecture suivante.
    const quiEstLa = () => document.visibilityState === 'visible' && demanderPresence()
    quiEstLa()
    const q = setInterval(quiEstLa, CHARGE_REGLES.presenceDemandeMs)
    return () => {
      clearInterval(t)
      clearInterval(q)
    }
  }, [])
  const seenOf = (id: string) => (seen ? (seen[id] ?? null) : undefined)

  const admins = list?.filter((p) => p.role === 'admin') ?? []
  const [q, setQ] = useState('')
  // Recherche par nom, prénom ou email (tous les mots, sans accents) : des milliers de comptes à terme. Le membre ouvert reste affiché.
  const words = fold(q).split(/\s+/).filter(Boolean)
  const matches = (p: Profile) => p.user_id === open || words.every((w) => fold(`${p.full_name ?? ''} ${p.email ?? ''}`).includes(w))
  const allStaff = list?.filter((p) => p.role !== 'admin' && p.role !== 'joueur') ?? []
  const staff = allStaff.filter(matches)
  // Comptes joueurs : sous les membres du staff, dépliés à la demande ou par la recherche.
  const allPlayers = list?.filter((p) => p.role === 'joueur') ?? []
  const players = showPlayers || words.length > 0 ? allPlayers.filter(matches) : allPlayers.filter((p) => p.user_id === open)
  const total = allStaff.length + allPlayers.length

  return (
    <section className="card flex flex-col gap-2 p-4">
      <SectionTitle
        info={
          <>
            <ul className="flex flex-col gap-1">
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                <li key={r}>
                  <b>{ROLE_LABEL[r]}</b> : {ROLE_HELP[r]}
                </li>
              ))}
            </ul>
            <p>
              Ajouter quelqu’un : « + Membre », puis « Partager… » pour lui envoyer son accès (SMS, WhatsApp, e-mail…) : un lien qui le connecte en un clic,
              valable 24 h. Il choisit ensuite son propre mot de passe. Mot de passe oublié : il le récupère seul depuis l’écran de connexion.
            </p>
            <p>
              Par sécurité, l’appli ne peut ni créer ni nommer un administrateur : ça se fait uniquement depuis Supabase (SQL Editor). Un compte
              piraté ne peut donc pas s’en fabriquer d’autres.
            </p>
            <p>
              Secteur : départements dont l’encadrant valide les avis spontanés et fiches proposées. Sans département, il valide tout. Pour un
              observateur, c’est indicatif.
            </p>
          </>
        }
      >
        Membres du staff
      </SectionTitle>
      {err && <p className="text-[11px] text-red-300">{err}</p>}
      {accesInfo && <p className="text-[11px] text-emerald-300">{accesInfo}</p>}

      {/* Demandes d'accès par le compte Nextar (vraie base hand, supabase/087) : en haut ; rien sans elles. */}
      <DemandesAcces onChange={() => void load()} />

      {access && <AccessShare access={access} onClose={() => setAccess(null)} />}

      {open === 'nouveau' ? (
        <MemberForm
          onDone={async (res) => {
            setOpen(null)
            if (res) setAccess(res)
            await load()
          }}
        />
      ) : (
        list && (
          <button className="btn-soft" onClick={() => (setOpen('nouveau'), setAccess(null))}>
            + Membre (observateur ou encadrant)
          </button>
        )
      )}

      {list && total > 8 && (
        <input
          className="field min-h-11 py-1 text-xs"
          type="search"
          value={q}
          aria-label="Chercher un membre"
          placeholder={`Chercher parmi ${total} comptes (nom, prénom, email)…`}
          onChange={(e) => setQ(e.target.value)}
        />
      )}
      {list && words.length > 0 && !staff.length && !players.length && <p className="text-[11px] text-muted">Aucun compte ne correspond.</p>}
      {list && (
        <div className="divide-y divide-line rounded-lg border border-line">
          {[...staff, ...(allPlayers.length > 0 ? ['comptes-joueurs' as const] : []), ...players].map((p) =>
            p === 'comptes-joueurs' ? (
              <button
                key="comptes-joueurs"
                className="flex min-h-11 w-full items-center justify-between gap-2 bg-panel-2/60 px-3 py-2 text-left text-xs font-bold"
                aria-expanded={showPlayers || words.length > 0}
                onClick={() => setShowPlayers(!showPlayers)}
              >
                <span>
                  Comptes joueurs ({words.length > 0 ? `${players.length} / ${allPlayers.length}` : allPlayers.length})
                </span>
                <span className="text-[11px] font-normal text-muted">{showPlayers || words.length > 0 ? 'Replier' : 'Afficher'}</span>
              </button>
            ) : 
            open === p.user_id ? (
              <div key={p.user_id} className="flex flex-col gap-2 p-2">
                <MemberForm
                  member={p}
                  acces={badge(p.user_id, false)}
                  onAcces={setAccesInfo}
                  onDone={async (res) => {
                    setOpen(null)
                    if (res) setAccess(res)
                    await load()
                    if (p.user_id === me) await refreshRole()
                  }}
                />
                {seen && <ConnectionLog userId={p.user_id} />}
              </div>
            ) : (
              <button
                key={p.user_id}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-panel-2"
                onClick={() => (setOpen(p.user_id), setAccess(null))}
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold">{p.full_name || '(nom pas encore choisi)'}</div>
                  <div className="truncate text-[10px] text-muted">
                    {p.email}
                    {p.phone && ` · ${p.phone}`}
                    {(p.departments ?? []).length > 0 && ` · secteur ${(p.departments ?? []).join(', ')}`}
                  </div>
                  {p.role !== 'joueur' && badge(p.user_id, false) && <AccessBadge text={badge(p.user_id, false)!} />}
                </div>
                <span className="flex shrink-0 items-center gap-2 text-[11px]">
                  <Seen t={seenOf(p.user_id)} />
                  <span className={p.role === 'preparateur' ? 'font-bold text-accent' : 'text-muted'}>{p.role ? ROLE_LABEL[p.role] : 'En attente (aucun rôle)'}</span>
                  <span className="text-muted">✎</span>
                </span>
              </button>
            ),
          )}
          {admins.map((p) => (
            <div key={p.user_id}>
              {/* Administrateur : pas modifiable ici ; un appui montre seulement ses connexions. */}
              <button
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
                disabled={!seen}
                onClick={() => setOpen(open === p.user_id ? null : p.user_id)}
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold">
                    {p.full_name || p.email} {p.user_id === me && <span className="text-muted">— toi</span>}
                  </div>
                  <div className="truncate text-[10px] text-muted">{p.email}</div>
                  <AccessBadge text={badge(p.user_id, true)!} />
                </div>
                <span className="flex shrink-0 items-center gap-2 text-[11px] text-muted" title="Géré uniquement depuis Supabase (SQL Editor)">
                  <Seen t={seenOf(p.user_id)} />
                  Administrateur
                  <Icon name="lock" className="h-3 w-3" />
                </span>
              </button>
              {open === p.user_id && seen && (
                <div className="px-3 pb-2">
                  <ConnectionLog userId={p.user_id} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/** Création (sans `member`) ou modification d'un membre. `acces` : ce qu'il voit (pastille) ; onAcces : réglage changé. */
function MemberForm({
  member,
  onDone,
  acces,
  onAcces,
}: {
  member?: Profile
  onDone: (access?: Access) => void
  acces?: string | null
  onAcces?: (texte: string) => void
}) {
  const [accesOuvert, setAccesOuvert] = useState(false)
  const [name, setName] = useState(member?.full_name ?? '')
  const [email, setEmail] = useState(member?.email ?? '')
  const [phone, setPhone] = useState(member?.phone ?? '')
  const [role, setRole] = useState<StaffRole>(member?.role === 'preparateur' ? 'preparateur' : member?.role === 'joueur' ? 'joueur' : 'observateur')
  const [depts, setDepts] = useState<string[]>(member?.departments ?? [])
  const [password, setPassword] = useState(member ? '' : generatePassword())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const valid = name.trim() && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && (member ? !password || password.length >= 8 : password.length >= 8)

  /** Un membre du staff qui devient joueur : confirmation explicite (il perd tout ce que voit le staff, et son secteur). */
  async function pickRole(r: StaffRole) {
    if (r === 'joueur' && member && (member.role === 'preparateur' || member.role === 'observateur') && role !== 'joueur') {
      const who = member.full_name || member.email || 'Ce compte'
      const ok = await ask(
        `${who} ne sera plus membre du staff : il ne verra plus ni joueurs, ni avis, ni événements, et perd son secteur. Ses avis, mesures et groupes restent dans l’appli. Faire de ce compte un compte joueur ?`,
        { ok: 'En faire un compte joueur', danger: true, focusCancel: true },
      )
      if (!ok) return
    }
    setRole(r)
  }

  async function submit() {
    setBusy(true)
    setErr('')
    const { error } = member
      ? await supabase!.rpc('hb_update_member', {
          p_user: member.user_id,
          p_email: email.trim(),
          p_full_name: name.trim(),
          p_role: role,
          // Un compte joueur n'a pas de secteur (le serveur le retire aussi, 052).
          p_departments: role === 'joueur' ? [] : depts,
          p_password: password || null,
          p_phone: phone.trim(),
        })
      : await supabase!.rpc('hb_create_member', {
          p_email: email.trim(),
          p_password: password,
          p_full_name: name.trim(),
          p_role: role,
          p_departments: depts,
          p_phone: phone.trim() || null,
        })
    setBusy(false)
    if (error) return setErr(navigator.onLine ? error.message : 'Il faut être en ligne.')
    // Nouveau compte, ou nouveau mot de passe : proposer de lui envoyer son accès.
    onDone(password ? { name: name.trim(), email: email.trim().toLowerCase(), phone: phone.trim(), password, isNew: !member } : undefined)
  }

  /** Mot de passe perdu : nouveau mot de passe provisoire (24 h) et lien à lui renvoyer, en un clic. */
  async function resetLink() {
    if (!member) return
    if (
      !(await ask(
        `Envoyer à ${member.full_name || member.email} un lien pour changer son mot de passe ? Son mot de passe actuel ne marchera plus.`,
        { ok: 'Créer le lien', danger: false },
      ))
    )
      return
    const pw = generatePassword()
    setBusy(true)
    setErr('')
    const { error } = await supabase!.rpc('hb_update_member', { p_user: member.user_id, p_password: pw })
    setBusy(false)
    if (error) return setErr(navigator.onLine ? error.message : 'Il faut être en ligne.')
    onDone({ name: member.full_name || member.email || '', email: (member.email ?? '').toLowerCase(), phone: member.phone ?? '', password: pw, isNew: false })
  }

  async function del() {
    if (!member) return
    if (!(await ask(`Supprimer le compte de ${member.full_name || member.email} ? Il ne pourra plus se connecter. Ses avis et mesures restent.`, { ok: 'Supprimer' })))
      return
    setBusy(true)
    const { error } = await supabase!.rpc('hb_delete_member', { p_user: member.user_id })
    setBusy(false)
    if (error) return setErr(error.message)
    onDone()
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-accent/40 bg-panel-2 p-3">
      <div className="text-xs font-extrabold">{member ? `Modifier ${member.full_name || member.email}` : 'Nouveau membre'}</div>
      {member && (
        <button type="button" className="btn-ghost flex items-center justify-center gap-1.5 text-xs" disabled={busy} onClick={() => void resetLink()}>
          <Icon name="key" className="h-3.5 w-3.5" />
          Lui envoyer un lien pour changer son mot de passe
        </button>
      )}
      <div>
        <span className="label">Prénom Nom</span>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Stéphane Bascher" />
      </div>
      <div>
        <span className="label">E-mail (identifiant)</span>
        <input className="field" type="email" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <span className="label">Téléphone (pour lui envoyer son accès par SMS)</span>
        <input className="field" type="tel" inputMode="tel" placeholder="06 12 34 56 78" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div>
        <span className="label">Rôle</span>
        <Segmented<StaffRole>
          value={role}
          onChange={(r) => void pickRole(r)}
          options={[
            { value: 'observateur', label: 'Observateur' },
            { value: 'preparateur', label: 'Encadrant' },
            { value: 'joueur', label: 'Joueur' },
          ]}
        />
        {role === 'joueur' && <p className="mt-1 text-[11px] text-muted">Compte d’un jeune (ou de sa famille) : il ne verra que sa fiche, une fois relié par le code donné depuis la fiche (carte « Espace joueur »).</p>}
      </div>
      {member && (member.role === 'preparateur' || member.role === 'observateur') && role !== 'joueur' && (
        <div className="flex flex-wrap items-center gap-2" data-testid="ce-qu-il-voit-membre">
          <span className="label mb-0">Ce qu’il voit</span>
          <span className="min-w-0 flex-1 truncate text-xs font-bold">{acces ?? 'Rien pour l’instant (aucune affectation)'}</span>
          <button type="button" className="btn-ghost min-h-11 px-3 text-xs" onClick={() => setAccesOuvert(true)}>
            Modifier
          </button>
          {accesOuvert && (
            <FenetreAcces
              userId={member.user_id}
              name={member.full_name || member.email || 'ce compte'}
              role={member.role}
              onClose={(texte) => {
                setAccesOuvert(false)
                if (texte) onAcces?.(texte)
              }}
            />
          )}
        </div>
      )}
      {role !== 'joueur' && (
      <div>
        <ZonePicker
          label="Secteur"
          value={depts}
          onChange={(v) => setDepts(v ?? [])}
          emptyLabel={role === 'preparateur' ? 'Aucun : valide tous les départements' : 'Aucun département'}
        />
      </div>
      )}
      {/* Mot de passe provisoire : seulement à la création. Ensuite, le bouton « lien » s'en occupe. */}
      {!member && (
        <div>
          <span className="label">Mot de passe provisoire</span>
          <div className="flex gap-2">
            <input className="field font-mono" autoComplete="new-password" autoCapitalize="none" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="btn-ghost shrink-0 px-3 text-xs" onClick={() => setPassword(generatePassword())}>
              Générer
            </button>
          </div>
          {password && password.length < 8 && <p className="mt-1 text-[11px] text-amber-300">8 caractères minimum.</p>}
        </div>
      )}
      {err && <p className="text-[11px] text-red-300">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary flex-1 text-xs" disabled={!valid || busy} onClick={() => void submit()}>
          {busy ? '…' : member ? 'Enregistrer' : 'Créer le compte'}
        </button>
        <button className="btn text-xs text-muted" disabled={busy} onClick={() => onDone()}>
          Annuler
        </button>
        {member && (
          <button className="btn text-xs text-muted hover:text-red-400" disabled={busy} onClick={() => void del()}>
            Supprimer le compte
          </button>
        )}
      </div>
    </div>
  )
}
