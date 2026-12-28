import { applyUpdate, useUpdateReady } from './pwa'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { pushSupport, setIconBadge, syncSubscription } from './push'
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate, type NavLinkProps } from 'react-router-dom'
import { canLeave, ConfirmHost } from './components/Confirm'
import { GlobalCompareBar } from './components/ComparePick'
import { TRIAL, TRIAL_LABEL } from './db'
import { useDepartments } from './lists'
import { useSportConfig } from './installation'
import Evaluate from './pages/Evaluate'
import Home from './pages/Home'
import PlayerForm from './pages/PlayerForm'
import Players from './pages/Players'
import { usePendingCount } from './pending'
import { useDailyPurge } from './purge'
import Privacy from './pages/Privacy'
import MeasureSession from './pages/MeasureSession'
import Feed from './pages/Feed'
import { useAlertCount } from './alerts'
import { warmCoverage } from './coverageCache'
import { useFollowNewsCount } from './follows'
import { Icon } from './components/ui'
import { ProfileButton } from './components/ProfileMenu'
import { AccountBanner, AccountWindows } from './components/TestAccounts'
import { onTestAccount } from './comptes'
import { can, useRole } from './roles'
import { useThemeVersion } from './theme'
import { appName, useAppBrand } from './appBrand'
import { DEFAULT_APP_NAME } from './appBrandCore'
import { AppMark, NextarPictogram, NextarStar } from './components/Brand'
import { ItemMenu, type MenuAnchor, type MenuItem } from './components/ItemMenu'
import { TalkDialog } from './components/PlayerJournal'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import { myPlayerId } from './roles'
import { useSportProfile } from './installation'
import { meTabOf, withMeTab, type MeTab } from './tabQuery'
import { readMeTab, writeMeTab } from './meTab'
import { SyncProgressBar } from './components/SyncProgress'
import { BackTracker, useBack } from './backNav'
import { useShowBackArrow } from './backArrowPref'
import { useHeaderBack } from './headerBack'
import { useRatingFocus } from './focusMode'
import { STAFF } from './staffLabels'
import { SpyBanner } from './components/ViewAs'
import { spyTarget } from './spy'
import MasterDetail from './components/MasterDetail'
import VideoDock from './components/VideoDock'
import { MQ, useMedia } from './layout'
import { isPlayerRole } from './roles'
import { AskButton } from './components/Demander'
import { AskActionHost } from './components/AskAction'
import { openPropositions, PropositionsHost, PropositionsPill } from './components/Propositions'
import { usePendingPropositionCount } from './propositions'
import { useWellnessAlertCount, wellnessStaff, WellnessAlertsFeeder } from './wellnessAlertsStore'

// Écrans moins fréquents ou lourds (graphiques) : chargés à la demande, pour un démarrage plus rapide.
// Le service worker les garde tous en cache : ils restent disponibles hors ligne.
const JoueurFiche = lazy(() => import('./pages/JoueurFiche'))
const ReviewPage = lazy(() => import('./pages/Review'))
const Missed = lazy(() => import('./pages/Missed'))
const Settings = lazy(() => import('./pages/Settings'))
const Events = lazy(() => import('./pages/Events'))
const EventDetail = lazy(() => import('./pages/Events').then((m) => ({ default: m.EventDetail })))
const EventPlayers = lazy(() => import('./pages/EventPlayers'))
const EventPlayer = lazy(() => import('./pages/EventPlayers').then((m) => ({ default: m.EventPlayer })))
const Groups = lazy(() => import('./pages/Groups'))
const GroupDetail = lazy(() => import('./pages/Groups').then((m) => ({ default: m.GroupDetail })))
const GroupPlayers = lazy(() => import('./pages/GroupPlayers'))
const GroupPlayer = lazy(() => import('./pages/GroupPlayers').then((m) => ({ default: m.GroupPlayer })))
const NewGroup = lazy(() => import('./pages/Groups').then((m) => ({ default: m.NewGroup })))
const Access = lazy(() => import('./pages/Access'))
const AccessPerson = lazy(() => import('./pages/Access').then((m) => ({ default: m.AccessPerson })))
const AccessStaffs = lazy(() => import('./pages/Access').then((m) => ({ default: m.Staffs })))
const Alerts = lazy(() => import('./pages/Alerts'))
const AlertDetail = lazy(() => import('./pages/Alerts').then((m) => ({ default: m.AlertDetail })))
const NewAlert = lazy(() => import('./pages/Alerts').then((m) => ({ default: m.NewAlert })))
const Follows = lazy(() => import('./pages/Follows'))
const Teams = lazy(() => import('./pages/Teams'))
const Compare = lazy(() => import('./pages/Compare'))
const RewatchPage = lazy(() => import('./pages/Rewatch'))
const RewatchPlayers = lazy(() => import('./pages/Rewatch').then((m) => ({ default: m.RewatchPlayers })))
const RewatchPlayer = lazy(() => import('./pages/Rewatch').then((m) => ({ default: m.RewatchPlayer })))
const Coverage = lazy(() => import('./pages/Coverage'))
const CoveragePlayers = lazy(() => import('./pages/CoveragePlayers'))
const CoveragePlayer = lazy(() => import('./pages/CoveragePlayers').then((m) => ({ default: m.CoveragePlayer })))
const CoverageReport = lazy(() => import('./pages/Coverage').then((m) => ({ default: m.CoverageReport })))
const Question = lazy(() => import('./pages/Question'))
const QuestionPlayers = lazy(() => import('./pages/Question').then((m) => ({ default: m.QuestionPlayers })))
const QuestionPlayer = lazy(() => import('./pages/Question').then((m) => ({ default: m.QuestionPlayer })))
const GroupReport = lazy(() => import('./pages/GroupReport').then((m) => ({ default: m.GroupReport })))
// Wellness d'un groupe, côté staff (supabase/073_wellness.sql).
const GroupWellness = lazy(() => import('./pages/GroupWellness'))
// Vœux d'un groupe (« Mes vœux », ex-Lampe d'Aladin), côté staff (supabase/074_lampe.sql).
const GroupLamps = lazy(() => import('./pages/GroupLamps'))
// Serveur MCP Nextar : rapport en codes (noms remis sur l'appareil) et page d'autorisation OAuth (connecteur Claude).
const RapportPage = lazy(() => import('./pages/Rapport'))
const OAuthConsent = lazy(() => import('./pages/OAuthConsent'))
// Espace joueur (/moi) : la seule page d'un compte joueur ; aperçu pour un administrateur depuis une fiche.
const Me = lazy(() => import('./pages/Me'))
const PoleSeason = lazy(() => import('./pages/PoleSeason'))
const Expressions = lazy(() => import('./pages/Expressions'))
// Alertes wellness en cours sur mes suivis (supabase/080), ouvertes par le cœur de l'en-tête.
const WellnessAlertsPage = lazy(() => import('./pages/WellnessAlerts'))

/**
 * Raccourci de l'en-tête (à droite, avant la bulle de profil) : pictogramme dans un rond de 38 px (charte de la suite,
 * 06/12), le nombre de nouveautés en pastille de la marque posée sur le rond ; le nom en info-bulle et pour les lecteurs
 * d'écran. `compact` (menu de gauche, téléphone couché) : pictogramme seul.
 */
function HeaderShortcut({ to, icon, label, n, aria, compact }: { to: string; icon: 'star' | 'target'; label: string; n: number; aria: string; compact?: boolean }) {
  const count = n > 99 ? '99+' : String(n)
  if (compact)
    return (
      <GuardedLink to={to} aria-label={aria} title={label} className="relative inline-flex shrink-0 items-center rounded-full text-muted hover:text-fg">
        <Icon name={icon} className="h-6 w-6" />
        {n > 0 && <span className="absolute -top-1.5 -right-2 min-w-4 rounded-full bg-marque px-1 text-center text-[9px] leading-4 font-bold text-sur-marque">{count}</span>}
      </GuardedLink>
    )
  return (
    <GuardedLink to={to} aria-label={aria} title={label} className="relative flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-panel-2 text-fg hover:brightness-95">
      <Icon name={icon} className="h-[19px] w-[19px]" />
      {n > 0 && (
        <span aria-hidden className="absolute -top-[3px] -right-[3px] grid h-[17px] min-w-[17px] place-items-center rounded-[9px] bg-marque px-1 text-[10.5px] font-bold text-sur-marque">
          {count}
        </span>
      )}
    </GuardedLink>
  )
}

/** Profils recherchés (téléphone couché seulement : menu de gauche), avec le nombre de joueurs qui viennent d'y entrer. */
const AlertBell = ({ n }: { n: number }) => <HeaderShortcut to="/alertes" icon="target" label="Profils recherchés" n={n} aria={n ? `Profils recherchés : ${n} nouveau${n > 1 ? 'x' : ''}` : 'Profils recherchés'} compact />

/** Onglets du menu : pas de flèche de retour (l'onglet en surbrillance dit où l'on est, on y arrive par le menu). */
const TAB_ROOTS = ['/', '/joueurs', '/evenements', '/groupes', '/bilan']

/**
 * Flèche ← de l'en-tête (31/10) : sur les écrans qui ne sont pas un onglet du menu (fiche ouverte seule, Mes suivis, À revoir,
 * Changement de saison, Comparer, rapports…), retour à l'écran d'avant tel qu'on l'a laissé (useBack, src/backNav.tsx) ;
 * entrée directe (lien, rechargement) : l'onglet du menu dont l'écran dépend. Ordinateur : pas sur un élément ouvert à côté
 * de sa liste (le panneau a son « Fermer »). Zone de toucher de 44 px (gros doigts). Masquable dans Réglages → Apparence.
 */
function HeaderBack({ split }: { split: boolean }) {
  const { pathname } = useLocation()
  const on = useShowBackArrow()
  const root = `/${pathname.split('/')[1] ?? ''}`
  const fallback = TAB_ROOTS.includes(root) ? root : '/'
  const back = useBack(fallback, '')
  // Onglet qui pose son propre retour (bilan dans un lieu : remonter d'un étage, src/headerBack.ts).
  const own = useHeaderBack()
  const beside = split && /^\/(joueurs|evenements|groupes|acces(?!\/staffs))\/[^/]+$/.test(pathname)
  if (!on || beside || (TAB_ROOTS.includes(pathname) && !own)) return null
  const label = own ? own.label : back.label ? `Revenir à ${back.label.charAt(0) + back.label.slice(1).toLowerCase()}` : 'Revenir en arrière'
  return (
    <button type="button" onClick={() => (own ? own.go() : void back.go())} aria-label={label} title={label} className="-ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg hover:bg-panel-2 active:bg-panel-2">
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </button>
  )
}

/**
 * Alertes wellness (staff qui lit le wellness ; src/wellnessAlertsStore.ts) : le cœur seul, sans texte (tient sur téléphone),
 * entre le micro et « Mes suivis » ; gris au repos, rouge avec le nombre de suivis en alerte en pastille quand ça sonne.
 * Ouvre la page « Alertes wellness ». `n` null : pas de bouton.
 */
function WellnessHeart({ n, compact }: { n: number | null; compact?: boolean }) {
  if (n === null) return null
  return (
    <GuardedLink
      to="/alertes-wellness"
      aria-label={n ? `Alertes wellness (${n})` : 'Alertes wellness'}
      title="Alertes wellness"
      data-testid="coeur-alertes-wellness"
      className={`relative flex shrink-0 items-center justify-center rounded-full ${compact ? 'h-11 w-11' : 'h-[38px] w-[38px] bg-panel-2'} ${n ? 'text-red-400 hover:text-red-300' : compact ? 'text-muted hover:text-fg' : 'text-fg hover:brightness-95'}`}
    >
      <Icon name="heartAlert" className={compact ? 'h-6 w-6' : 'h-5 w-5'} />
      {n > 0 && (
        <span aria-hidden className="absolute top-0 right-0 min-w-4 rounded-full bg-red-500 px-1 text-center text-[9px] leading-4 font-bold text-white">
          {n > 99 ? '99+' : n}
        </span>
      )}
    </GuardedLink>
  )
}

/** « Mes suivis », avec le nombre de nouveautés pas encore vues. */
const FollowStar = ({ n, compact }: { n: number; compact?: boolean }) => <HeaderShortcut to="/suivis" icon="star" label="Mes suivis" n={n} aria={n ? `Mes suivis : ${n} nouveauté${n > 1 ? 's' : ''}` : 'Mes suivis'} compact={compact} />

/**
 * Onglets (barre du bas sur téléphone, menu de gauche sur ordinateur). Réglages et Confidentialité sont dans le menu de la
 * bulle de profil de l'en-tête (src/components/ProfileMenu.tsx). Bilan : comptes qui voient le bilan de détection
 * (can.viewCoverage), actif sur /bilan et ses sous-pages.
 */
type NavItem = { to: string; label: string; icon: string; tab?: MeTab }

/** Pictogrammes de la charte de la suite (maquette 01, trait de 1,8 px). */
const PICTO = {
  accueil: 'M4 11l8-7 8 7v9H4zM10 20v-5h4v5',
  joueurs: 'M8 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0M4 21c0-4 4-6 8-6s8 2 8 6',
  cal: 'M7 5h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM4 10h16M9 3v4M15 3v4',
  groupes: 'M6 8a3 3 0 1 0 6 0a3 3 0 1 0-6 0M14.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M3.5 19a5.5 5.5 0 0 1 11 0M14.5 19a4 4 0 0 1 6 0',
  bilan: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  coeur: 'M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z',
  chrono: 'M4.5 13.5a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0-15 0M12 13.5V10M10 3h4M18.2 7.3l1.3-1.3',
  ballon: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M12 7.5l3.4 2.5-1.3 4H9.9l-1.3-4zM12 3.5v4M15.4 10l4-1.3M14.1 14l2.4 3.6M9.9 14l-2.4 3.6M8.6 10l-4-1.3',
  livre: 'M5 5a2 2 0 0 1 2-2h12v15H7a2 2 0 0 0-2 2zM5 20a1 1 0 0 0 1 1h13v-3',
  lampe: 'M3 14.5c3.5 0 4.5-3 9-3 3 0 5.5 1.5 9 0-1 3.8-4.5 5.5-9 5.5H7zM12 11.5V9M10 9h4M9 20h6',
}

/**
 * Onglets du staff (charte de la suite, 06/12/2026). Téléphone tenu droit : barre du bas à 5 places, Accueil, Joueurs, le
 * gros rond « Demander » au milieu, Événements, Groupes ; le Bilan devient une tuile de l'accueil. Ordinateur : menu de
 * gauche, le rond « Demander » en haut puis les cinq onglets (Bilan compris). Téléphone couché : colonne d'icônes, comme
 * avant. Réglages et Confidentialité sont dans le menu de la bulle de profil (src/components/ProfileMenu.tsx). Bilan :
 * comptes qui voient le bilan de détection (can.viewCoverage), actif sur /bilan et ses sous-pages.
 */
const NAV: NavItem[] = [
  { to: '/', label: 'Accueil', icon: PICTO.accueil },
  { to: '/joueurs', label: 'Joueurs', icon: PICTO.joueurs },
  { to: '/evenements', label: 'Événements', icon: PICTO.cal },
  { to: '/groupes', label: 'Groupes', icon: PICTO.groupes },
  { to: '/bilan', label: 'Bilan', icon: PICTO.bilan },
]

/**
 * Compte joueur (espace joueur, supabase/051) : les onglets de sa page (src/pages/Me.tsx, ?onglet=…). Barre du bas :
 * Aujourd'hui, Mes tests, le rond « Demander » (Mon cahier, Mes vœux, « J'ai besoin d'en parler »), Mes matchs, Moi ;
 * ordinateur et téléphone couché : les six onglets. Réglages : bulle de profil.
 */
const NAV_PLAYER: NavItem[] = [
  { to: '/moi', tab: 'aujourdhui', label: 'Aujourd’hui', icon: PICTO.coeur },
  { to: '/moi', tab: 'tests', label: 'Mes tests', icon: PICTO.chrono },
  { to: '/moi', tab: 'matchs', label: 'Mes matchs', icon: PICTO.ballon },
  { to: '/moi', tab: 'moi', label: 'Moi', icon: PICTO.joueurs },
  { to: '/moi', tab: 'cahier', label: 'Mon cahier', icon: PICTO.livre },
  { to: '/moi', tab: 'lampe', label: 'Mes vœux', icon: PICTO.lampe },
]

/** Pictogramme d'un onglet. */
const NavPicto = ({ d, className = 'h-[21px] w-[21px]' }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
    <path d={d} />
  </svg>
)

/**
 * Nom de l'appli dans l'en-tête (charte de la suite, 06/12) : l'écusson mère de Nextar et « Nextar » en gros (Barlow
 * Condensed), sans deuxième ligne. Un toucher ramène à l'accueil (compte joueur : à sa page). Autre appli (nom réglé par
 * l'administrateur) : son pictogramme et son nom.
 */
function AppTitle({ home }: { home: string }) {
  const brand = useAppBrand()
  const nextar = brand.name.toLowerCase() === DEFAULT_APP_NAME.toLowerCase()
  return (
    <GuardedLink to={home} aria-label={`${brand.name} : accueil`} className="flex min-w-0 shrink items-center gap-2.5 rounded-lg active:opacity-70">
      {nextar ? <NextarPictogram className="h-9 w-[30px]" /> : <AppMark className="h-8 w-8" />}
      <span className="truncate font-cond text-[27px] leading-none font-extrabold tracking-[0.2px] text-fg">{brand.name}</span>
    </GuardedLink>
  )
}

/**
 * Rond « Demander » du compte joueur : une bulle accrochée au rond (fond flouté) avec ce qui n'a pas d'onglet dans la barre
 * du bas (Mon cahier, Mes vœux) et « J'ai besoin d'en parler ».
 */
function PlayerRound({ side, goTab }: { side: boolean; goTab: (t: MeTab, push?: boolean) => void }) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null)
  const [talk, setTalk] = useState(false)
  const pid = myPlayerId()
  const sex = useLiveQuery(async () => (pid ? (await db.players.get(pid))?.sex : undefined), [pid])
  const items: MenuItem[] = [
    { label: 'J’ai besoin d’en parler', icon: 'heartAlert', onSelect: () => setTalk(true) },
    { label: 'Mon cahier', icon: 'book', separated: true, onSelect: () => goTab('cahier', true) },
    { label: 'Mes vœux', icon: 'wish', onSelect: () => goTab('lampe', true) },
  ]
  return (
    <div className={`flex flex-col items-center ${side ? 'gap-1' : 'gap-0.5'}`}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        aria-label="Demander : mon cahier, mes vœux, j’ai besoin d’en parler"
        onClick={(e) => {
          if (anchor) return setAnchor(null)
          const r = e.currentTarget.getBoundingClientRect()
          setAnchor(side ? { x: r.right + 12, y: r.top, top: r.bottom } : { x: r.left + r.width / 2 - 120, y: r.top - 8, top: r.top - 8 })
        }}
        className={`flex shrink-0 items-center justify-center rounded-full bg-marque text-sur-marque shadow-[0_6px_16px_color-mix(in_srgb,var(--marque)_38%,transparent)] transition hover:brightness-110 active:scale-95 ${side ? 'h-[52px] w-[52px]' : 'h-[60px] w-[60px] border-4 border-bg'}`}
      >
        <NextarStar className={side ? 'h-6 w-6' : 'h-[27px] w-[27px]'} />
      </button>
      <span aria-hidden className="text-[11px] leading-tight font-bold whitespace-nowrap text-marque-forte">
        Demander
      </span>
      {anchor && <ItemMenu anchor={anchor} title="Demander" items={items} onClose={() => setAnchor(null)} />}
      {talk && <TalkDialog sex={sex} onClose={() => setTalk(false)} />}
    </div>
  )
}

/**
 * Menu principal. `portrait` : barre du bas à 5 places (rond « Demander » au milieu) ; `side` : menu de gauche de 92 px
 * (rond en haut, pictogramme au-dessus du nom, onglet ouvert sur la marque douce) ; sinon (téléphone couché) : colonne
 * d'icônes. `items` : les onglets (dans l'ordre de la barre), `active` : l'onglet ouvert.
 */
function MainNav({
  mode,
  items,
  active,
  onGo,
  round,
  hidden,
  badge,
  top,
  bottom,
}: {
  mode: 'portrait' | 'side' | 'rail'
  items: NavItem[]
  active: (n: NavItem) => boolean
  onGo: (n: NavItem) => void
  round: ReactNode
  hidden: boolean
  badge: (n: NavItem) => number
  top?: ReactNode
  bottom?: ReactNode
}) {
  const link = (n: NavItem) => {
    const on = active(n)
    const b = badge(n)
    const href = n.tab ? `${n.to}?onglet=${n.tab}` : n.to
    return (
      <a
        key={href}
        href={href}
        aria-current={on ? 'page' : undefined}
        title={n.label}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
          e.preventDefault()
          onGo(n)
        }}
        className={
          mode === 'portrait'
            ? `relative flex w-[68px] min-w-0 flex-col items-center gap-[3px] text-center text-[11.5px] leading-[1.1] font-semibold ${on ? 'text-marque-forte' : 'text-muted'}`
            : mode === 'side'
              ? `relative flex w-[76px] flex-col items-center gap-1 rounded-[14px] py-2 text-center text-[11.5px] leading-tight font-semibold transition ${on ? 'bg-marque-douce text-marque-forte' : 'text-muted hover:bg-panel-2 hover:text-fg'}`
              : `relative flex items-center justify-center py-2 ${on ? 'text-marque-forte' : 'text-muted'}`
        }
      >
        <span className="relative">
          <NavPicto d={n.icon} className={mode === 'rail' ? 'h-6 w-6' : 'h-[21px] w-[21px]'} />
          {b > 0 && <span className="absolute -top-1.5 -right-2.5 rounded-full bg-amber-400 px-1 text-[9px] leading-tight font-bold text-black">{b}</span>}
        </span>
        <span className={mode === 'rail' ? 'sr-only' : 'max-w-full truncate'}>{n.label}</span>
      </a>
    )
  }
  if (mode === 'portrait') {
    const half = Math.ceil(items.length / 2)
    return (
      <nav aria-label="Menu principal" hidden={hidden} className="no-print fixed inset-x-0 bottom-0 z-20 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex h-[74px] max-w-2xl items-center justify-around px-1.5 pb-2">
          {items.slice(0, half).map(link)}
          <div className="-mt-[30px] flex w-[68px] justify-center">{round}</div>
          {items.slice(half).map(link)}
        </div>
      </nav>
    )
  }
  if (mode === 'side')
    return (
      <nav
        aria-label="Menu principal"
        className="no-print fixed top-[var(--hdr)] bottom-0 left-0 z-20 flex w-[var(--nav-l)] flex-col items-center gap-1.5 overflow-y-auto border-r border-line bg-panel pt-4 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mb-2.5">{round}</div>
        {items.map(link)}
      </nav>
    )
  return (
    <nav aria-label="Menu principal" className="no-print fixed top-0 bottom-0 left-0 z-20 flex w-[var(--nav-l)] flex-col border-r border-line bg-bg/95 pl-[env(safe-area-inset-left)]">
      <div className="flex shrink-0 flex-col items-center pt-2">{top}</div>
      <div className="flex min-h-0 w-full flex-1 flex-col items-stretch justify-center gap-0.5">{items.map(link)}</div>
      {bottom}
    </nav>
  )
}

/** Téléphone couché trop bas pour l'étoile et la cible dans le menu de gauche : elles passent dans le menu de la bulle de profil. */
const RAIL_SHORT = '(orientation: landscape) and (max-height: 379px)'

/**
 * Version d'essai ou démonstration, téléphone couché (plus de bande orange : plus d'en-tête) : un petit repère orange en
 * haut du menu de gauche, qui garde le texte en bulle d'aide et pour les lecteurs d'écran.
 */
function TrialMark() {
  if (!TRIAL) return null
  return (
    <span role="note" aria-label={TRIAL_LABEL} title={TRIAL_LABEL} className="mx-auto mb-1.5 block h-1.5 w-7 shrink-0 rounded-full bg-amber-500" />
  )
}

/** Lien du menu qui vérifie d'abord qu'aucune saisie en cours ne sera perdue. */
function GuardedLink(props: NavLinkProps & { to: string }) {
  const navigate = useNavigate()
  return (
    <NavLink
      {...props}
      onClick={async (e) => {
        e.preventDefault()
        if (await canLeave()) navigate(props.to)
      }}
    />
  )
}

/**
 * Largeur du contenu en paysage et sur ordinateur, selon l'écran (sur téléphone tenu droit, tout reste
 * dans la colonne de 42rem). Listes et tableaux de bord s'élargissent ; les formulaires restent étroits.
 */
const PAGE_W: [RegExp, string][] = [
  [/^\/(joueurs\/nouveau|joueurs\/[^/]+\/(modifier|mesures)|groupes\/nouveau|alertes\/nouvelle|confidentialite|moi|expressions)$/, ''],
  // Notation : joueur (ou liste de l'événement) à gauche, grille à droite ; téléphone couché : pleine largeur pour la liste,
  // l'écran garde sa colonne étroite sans elle (Evaluate.tsx).
  [/^\/evaluer$/, 'side:max-w-6xl rail:max-w-none'],
  [/^\/(joueurs|(evenements|groupes)\/[^/]+\/joueurs|bilan(\/question)?\/joueurs|a-revoir\/joueurs)\/[^/]+$/, 'wide:max-w-4xl'],
  [/^\/(actualite|avis-spontanes|rates)$/, 'wide:max-w-4xl'],
  // Comparaison de deux joueurs : radar à gauche, tableau à droite sur ordinateur.
  [/^\/comparer$/, 'wide:max-w-6xl'],
  // Rapport chiffré du bilan, export d'un groupe en PDF : une feuille à imprimer.
  [/^\/(bilan|groupes\/[^/]+)\/rapport$/, 'wide:max-w-4xl'],
  // Changement de saison d'un pôle : deux colonnes.
  [/^\/groupes\/[^/]+\/saison$/, 'wide:max-w-6xl'],
  // Staffs de la page Accès : deux colonnes au plus.
  [/^\/acces\/staffs$/, 'wide:max-w-5xl'],
  // Wellness d'un groupe : tableau du staff, deux colonnes au plus.
  [/^\/groupes\/[^/]+\/wellness$/, 'wide:max-w-5xl'],
  [/^\/groupes\/[^/]+\/lampes$/, 'wide:max-w-5xl'],
  [/^\//, 'wide:max-w-7xl'],
]

/** Listes en maître-détail (liste + panneau sur ordinateur) : même largeur, liste seule ou fiche ouverte. */
const MASTER = /^\/((joueurs|groupes|evenements|acces(?!\/staffs))(\/[^/]+)?|((evenements|groupes)\/[^/]+|bilan(\/question)?|a-revoir)\/joueurs\/[^/]+)$/

function PageWidth({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const split = useMedia(MQ.split)
  const md = split && MASTER.test(pathname) && !/\/(nouveau)$/.test(pathname)
  const w = md ? 'wide:max-w-7xl page-md' : (PAGE_W.find(([re]) => re.test(pathname))?.[1] ?? '')
  return <div className={`mx-auto w-full max-w-2xl ${w}`}>{children}</div>
}

/** Hauteur de l'en-tête dans --hdr (panneaux et colonnes collés juste dessous). */
function useHeaderHeight() {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--hdr', `${el.offsetHeight}px`))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return ref
}

/** Colonne de la liste des joueurs, fiche ouverte (filtres repliés) : un tiers de la largeur, une carte de large (--players-col). */
const PLAYERS_COL = 'minmax(0, var(--players-col))'

/** Nouvelle version prête : un appui pour la prendre, sans fermer l'appli. */
function UpdateBanner() {
  const ready = useUpdateReady()
  if (!ready) return null
  return (
    <div className="no-print fixed inset-x-0 bottom-[calc(var(--nav-b)+var(--nav-r)+0.75rem)] z-30 mx-auto flex max-w-2xl px-4 wide:bottom-4 wide:left-[var(--nav-l)]">
      <div className="flex w-full items-center gap-3 rounded-win border border-accent bg-panel px-3 py-2 text-xs shadow-lg">
        <span className="min-w-0 flex-1">Nouvelle version de {appName()} disponible.</span>
        <button className="btn-primary shrink-0 px-3 py-1.5 text-xs" onClick={async () => (await canLeave()) && applyUpdate()}>
          Mettre à jour
        </button>
      </div>
    </div>
  )
}

export default function App() {
  // Avis spontanés à valider : pastille sur « Évaluer ».
  const toReview = usePendingCount()
  const alerts = useAlertCount()
  const followNews = useFollowNewsCount()
  // Boîte « À valider » (propositions de mesures en attente) : repère de l'en-tête, entrée du menu de profil, icône de l'appli.
  const toValidate = usePendingPropositionCount()
  // Alertes wellness en cours sur mes suivis (staff qui lit le wellness) : null = pas de cœur dans l'en-tête.
  const wellnessAlerts = useWellnessAlertCount()
  // Pastille sur l'icône de l'appli : tout ce qui attend (propositions à valider, nouvelles alertes, mesures à valider).
  useEffect(() => {
    void setIconBadge(toReview + alerts + toValidate)
  }, [toReview, alerts, toValidate])
  // Mode essai : une démo chargée avant les niveaux (11/12) reçoit ses niveaux France, Pôle, Ligue, Comité sans tout recharger.
  useEffect(() => {
    if (TRIAL) void import('./demo').then((m) => m.upgradeDemoLevels()).catch(() => undefined)
  }, [])
  // Noms des départements (liste modifiable) : toute l'appli se redessine quand ils changent.
  useDepartments()
  // Sport et postes de l'installation (table hb_config, handball par défaut) : redessin quand ils changent.
  useSportConfig()
  // Expiration RGPD des fiches proposées jamais traitées (si le serveur ne le fait pas la nuit).
  useDailyPurge()
  // Compte joueur : une seule page (/moi), menu réduit, pas de notifications ni de pictogrammes du staff dans l'en-tête.
  const player = isPlayerRole(useRole())
  // Notifications : l'abonnement de ce téléphone est réenregistré sur le serveur à chaque ouverture.
  useEffect(() => {
    // Compte de test actif (« Changer de compte ») : l'abonnement reste au compte administrateur de l'appareil.
    if (pushSupport() === 'ok' && !player && !onTestAccount()) void syncSubscription()
  }, [player])
  // Changement de thème : tout se redessine (les graphiques relisent les couleurs).
  useThemeVersion()
  const header = useHeaderHeight()
  const role = useRole()
  // Bilan de détection préparé quand l'appli ne fait rien, quelques secondes après l'ouverture (src/coverageCache.ts) :
  // son premier passage s'affiche sans relire la base.
  useEffect(() => (player || !can.viewCoverage(role) ? undefined : warmCoverage(can.nationalView(role))), [player, role])
  // Téléphone couché : plus d'en-tête ; « Demander » en haut du menu de gauche, suivis, cible et profil en bas.
  const rail = useMedia(MQ.rail)
  const railShort = useMedia(RAIL_SHORT)
  // Téléphone tenu droit (ni colonne, ni menu à gauche) : capsule d'onglets flottante en bas.
  const side = useMedia(MQ.side)
  const split = useMedia(MQ.split)
  const portrait = !rail && !side
  // Notation d'un joueur sur téléphone tenu droit : pas de menu du bas (on note, on ne change pas d'onglet ; une ligne de
  // critères de plus, « Enregistrer » et le micro tout en bas, sous le pouce). On en sort par la flèche ‹ ou le retour
  // du téléphone (31/10). data-nonav sur <html> remet --nav-b à zéro (src/index.css).
  const ratingFocus = useRatingFocus()
  const noNav = portrait && ratingFocus
  useLayoutEffect(() => {
    if (!noNav) return
    document.documentElement.setAttribute('data-nonav', '')
    return () => document.documentElement.removeAttribute('data-nonav')
  }, [noNav])
  const navigate = useNavigate()
  const goGuarded = (to: string) => async () => {
    if (await canLeave()) navigate(to)
  }
  // Trop peu de hauteur : l'étoile et la cible deviennent des entrées du menu de profil (nouveautés en pastille sur la bulle).
  const railExtra =
    rail && railShort && !player
      ? [
          { label: followNews ? `Mes suivis · ${followNews} nouveauté${followNews > 1 ? 's' : ''}` : 'Mes suivis', icon: 'star' as const, onSelect: goGuarded('/suivis') },
          { label: alerts ? `Profils recherchés · ${alerts}` : 'Profils recherchés', icon: 'target' as const, onSelect: goGuarded('/alertes') },
          ...(wellnessAlerts !== null
            ? [{ label: wellnessAlerts ? `Alertes wellness · ${wellnessAlerts}` : 'Alertes wellness', icon: 'heartAlert' as const, onSelect: goGuarded('/alertes-wellness') }]
            : []),
          ...(toValidate ? [{ label: `À valider · ${toValidate}`, icon: 'check' as const, onSelect: openPropositions }] : []),
        ]
      : []
  // Compte joueur : les onglets de sa page ; staff : le Bilan seulement pour qui a le droit de le voir (téléphone tenu droit :
  // plus d'onglet Bilan, il est en tuile sur l'accueil).
  const loc = useLocation()
  const sport = useSportProfile()
  const meHidden: MeTab[] = sport.features.includes('feuilleMatchFFHB') ? [] : ['matchs']
  const meTab = loc.pathname === '/moi' ? meTabOf(loc.search, readMeTab(), meHidden) : null
  const staffNav = NAV.filter((n) => n.to !== '/bilan' || can.viewCoverage(role))
  const playerNav = NAV_PLAYER.filter((n) => !n.tab || !meHidden.includes(n.tab))
  // Barre du bas du compte joueur : 4 places autour du rond (sans Mes matchs : Mon cahier à sa place).
  const playerBar = ['aujourdhui', 'tests', meHidden.includes('matchs') ? 'cahier' : 'matchs', 'moi'].map((t) => playerNav.find((n) => n.tab === t)!)
  const nav = player ? (portrait ? playerBar : playerNav) : portrait ? staffNav.filter((n) => n.to !== '/bilan') : staffNav
  /** Onglet de « Ma page » (compte joueur) : même adresse que ses propres onglets ; `push` : nouvelle entrée d'historique. */
  const goMeTab = async (t: MeTab, push = false) => {
    if (!(await canLeave())) return
    writeMeTab(t)
    const here = loc.pathname === '/moi'
    navigate(`/moi${withMeTab(here ? loc.search : '', t)}`, { replace: here && !push, state: here ? loc.state : undefined })
    window.scrollTo({ top: 0 })
  }
  const navActive = (n: NavItem) =>
    n.tab ? meTab === n.tab : n.to === '/' ? loc.pathname === '/' : loc.pathname === n.to || loc.pathname.startsWith(n.to + '/')
  const navGo = (n: NavItem) => (n.tab ? void goMeTab(n.tab) : void goGuarded(n.to)())
  const navMode = portrait ? 'portrait' : side ? 'side' : 'rail'
  const navRound = rail ? null : player ? <PlayerRound side={side} goTab={(t, push) => void goMeTab(t, push)} /> : <AskButton round side={side} />
  return (
    // Téléphone tenu droit : colonne étroite, onglets en bas. Paysage / ordinateur : navigation à gauche
    // (--nav-l, index.css), contenu élargi selon la page (PAGE_W).
    // Tenu droit, même sur un écran plus large (tablette, fenêtre zoomée) : les bandes de l'en-tête vont d'un bord à l'autre,
    // tout le reste (contenu de l'en-tête, pages, capsule d'onglets) suit la même colonne centrée de 42rem (31/10).
    <div className="flex min-h-dvh flex-col wide:pl-[var(--nav-l)]">
      {/* Avant l'en-tête : l'entrée d'historique de l'écran est notée avant que la flèche de retour (HeaderBack) ne calcule
          l'écran d'avant ; sinon, sur un écran qui ne se redessine pas (notation), elle croyait n'en avoir aucun → Accueil. */}
      <BackTracker />
      <header
        ref={header}
        // Téléphone couché : pas d'en-tête (toute la hauteur pour la page) ; son contenu est dans le menu de gauche (plus bas).
        // Fond uni de la page (charte : fond des écrans ; ordinateur : surface, comme le menu de gauche).
        // Ordinateur : d'un bord à l'autre, au-dessus du menu de gauche (qui commence sous lui, top: --hdr).
        className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur rail:hidden side:z-30 side:ml-[calc(var(--nav-l)*-1)] side:bg-panel/95"
      >
        {/* Version d'essai ou démonstration : une bande orange tout en haut, sur toute la largeur, qui porte son texte (plus
            de badge à côté du nom de l'appli, qu'il coupait sur téléphone). Dans l'en-tête : sa hauteur compte dans --hdr. */}
        {TRIAL && <div className="bg-amber-500 text-center text-[10px] leading-[18px] font-extrabold tracking-wider text-black">{TRIAL_LABEL}</div>}
        {/* Charte de la suite (06/12/2026) : l'écusson et « Nextar » en gros à gauche ; à droite la boîte « À valider » (si des
            mesures attendent), le cœur des alertes wellness, « Mes suivis » et la bulle de profil. « Demander » est le rond de
            la barre du bas (téléphone) ou du menu de gauche (ordinateur). Ordinateur : l'en-tête va d'un bord à l'autre, au-dessus
            du menu de gauche. Compte joueur : l'écusson, le nom et la bulle de profil. Flèche ← sur les écrans qui ne sont
            pas un onglet. */}
        {!rail && (
          <div className={`mx-auto flex h-[54px] max-w-2xl items-center gap-2.5 px-4 wide:max-w-none side:h-[62px] side:px-[22px]`}>
            {!player && <HeaderBack split={split} />}
            <AppTitle home={player ? '/moi' : '/'} />
            <span aria-hidden className="flex-1" />
            {!player && <PropositionsPill />}
            {!player && <WellnessHeart n={wellnessAlerts} />}
            {!player && <FollowStar n={followNews} />}
            <ProfileButton />
          </div>
        )}
        {!rail && <SyncProgressBar />}
        {/* Compte de test actif (« Changer de compte ») : lequel, et « Revenir sur … » (src/components/TestAccounts.tsx). */}
        {!rail && <AccountBanner />}
        {/* « Voir comme… » (outil administrateur) : bandeau sous l'en-tête. */}
        {!rail && <SpyBanner />}
      </header>
      {/* Téléphone couché (pas d'en-tête) : barre de téléchargement et bandeau « Voir comme… » tout en haut de la page. */}
      {rail && (
        <div className="no-print fixed top-0 right-0 left-[var(--nav-l)] z-20">
          <div className="relative">
            <SyncProgressBar />
            <AccountBanner />
            <SpyBanner />
          </div>
        </div>
      )}

      <main
        className={`flex-1 px-4 pb-28 wide:pb-10 rail:pr-[max(1rem,env(safe-area-inset-right))] side:px-6 ${spyTarget() ? 'pt-14' : 'pt-4 rail:pt-3 side:pt-5'}`}
      >
        <Suspense fallback={<div className="py-20 text-center text-sm text-muted">Chargement…</div>}>
        <PageWidth>
        {player ? (
          // Espace joueur : sa page, des réglages réduits, la confidentialité ; toute autre adresse ramène à sa page.
          <Routes>
            <Route path="/moi" element={<Me />} />
            <Route path="/parametres" element={<Settings />} />
            <Route path="/confidentialite" element={<Privacy />} />
            <Route path="/oauth/consent" element={<OAuthConsent />} />
            <Route path="*" element={<Navigate to="/moi" replace />} />
          </Routes>
        ) : (
        <Routes>
          <Route path="/" element={<Home toReview={toReview} alerts={alerts} />} />
          {/* Aperçu de l'espace joueur (?joueur=<id>) : administrateurs, mode essai. */}
          <Route path="/moi" element={<Me />} />
          <Route path="/suivis" element={<Follows />} />
          <Route path="/alertes-wellness" element={<WellnessAlertsPage />} />
          {/* Listes en maître-détail : /joueurs/:id = liste + fiche sur ordinateur, fiche seule sur téléphone. */}
          <Route path="/joueurs" element={<MasterDetail base="/joueurs" list={<Players />} listCol={PLAYERS_COL} />}>
            <Route index element={null} />
            <Route path=":id" element={<JoueurFiche />} />
          </Route>
          <Route path="/joueurs/nouveau" element={<PlayerForm />} />
          <Route path="/joueurs/:id/modifier" element={<PlayerForm />} />
          <Route path="/joueurs/:id/mesures" element={<MeasureSession />} />
          <Route path="/evaluer" element={<Evaluate />} />
          <Route path="/avis-spontanes" element={<ReviewPage />} />
          <Route path="/rates" element={<Missed />} />
          <Route path="/evenements" element={<MasterDetail base="/evenements" list={<Events />} listCol="minmax(0, var(--md-col))" />}>
            <Route index element={null} />
            <Route path=":id" element={<EventDetail />} />
          </Route>
          {/* Fiche ouverte depuis un événement : ses joueurs à gauche (ordinateur), ‹ › sur téléphone (EventPlayers.tsx). */}
          <Route path="/evenements/:id/joueurs" element={<EventPlayers />}>
            <Route path=":pid" element={<EventPlayer />} />
          </Route>
          <Route path="/groupes" element={<MasterDetail base="/groupes" list={<Groups />} listCol="minmax(0, var(--md-col))" />}>
            <Route index element={null} />
            <Route path=":id" element={<GroupDetail />} />
          </Route>
          {/* Fiche ouverte depuis un groupe : ses joueurs à gauche (ordinateur), ‹ › sur téléphone (GroupPlayers.tsx). */}
          <Route path="/groupes/:id/joueurs" element={<GroupPlayers />}>
            <Route path=":pid" element={<GroupPlayer />} />
          </Route>
          <Route path="/groupes/nouveau" element={<NewGroup />} />
          <Route path="/groupes/:id/rapport" element={<GroupReport />} />
          <Route path="/groupes/:id/wellness" element={<GroupWellness />} />
          <Route path="/groupes/:id/lampes" element={<GroupLamps />} />
          {/* Serveur MCP Nextar : rapport rédigé par Claude avec des codes, noms remis sur l'appareil ; autorisation OAuth. */}
          <Route path="/rapport/:id" element={<RapportPage />} />
          <Route path="/oauth/consent" element={<OAuthConsent />} />
          {/* Changement de saison d'un groupe Pôle (src/pages/PoleSeason.tsx). */}
          <Route path="/groupes/:id/saison" element={<PoleSeason />} />
          <Route path={STAFF.route} element={<Teams />} />
          <Route path="/parametres" element={<Settings />} />
          <Route path="/confidentialite" element={<Privacy />} />
          {/* Page « Accès » (maquette 80) : administrateur du club ; un responsable de staff n'y voit que son staff. */}
          <Route path="/acces" element={<MasterDetail base="/acces" list={<Access />} listCol="minmax(0, 300px)" />}>
            <Route index element={null} />
            <Route path=":id" element={<AccessPerson />} />
          </Route>
          <Route path="/acces/staffs" element={<AccessStaffs />} />
          <Route path="/actualite" element={<Feed />} />
          <Route path="/alertes" element={<Alerts />} />
          <Route path="/alertes/nouvelle" element={<NewAlert />} />
          <Route path="/alertes/:id" element={<AlertDetail />} />
          {/* Ancienne vue nationale : onglets du bilan de détection (liens et favoris gardés). */}
          <Route path="/national" element={<Navigate to="/bilan?onglet=licencies" replace />} />
          <Route path="/comparer" element={<Compare />} />
          {/* « Mes expressions » : vocabulaire de l'entraîneur pour l'avis vocal (src/pages/Expressions.tsx). */}
          <Route path="/expressions" element={<Expressions />} />
          <Route path="/a-revoir" element={<RewatchPage />} />
          {/* Fiche ouverte depuis « À revoir » : ses joueurs à gauche (ordinateur), ‹ › sur téléphone (Rewatch.tsx). */}
          <Route path="/a-revoir/joueurs" element={<RewatchPlayers />}>
            <Route path=":pid" element={<RewatchPlayer />} />
          </Route>
          <Route path="/bilan" element={<Coverage />} />
          <Route path="/bilan/rapport" element={<CoverageReport />} />
          {/* Fiche ouverte depuis le bilan : les joueurs du club choisi à gauche (ordinateur), ‹ › sur téléphone (CoveragePlayers.tsx). */}
          <Route path="/bilan/joueurs" element={<CoveragePlayers />}>
            <Route path=":pid" element={<CoveragePlayer />} />
          </Route>
          {/* « Poser une question » au bilan : réponse (recette dans l'adresse), fiche dans le contexte de la réponse (Question.tsx). */}
          <Route path="/bilan/question" element={<Question />} />
          <Route path="/bilan/question/joueurs" element={<QuestionPlayers />}>
            <Route path=":pid" element={<QuestionPlayer />} />
          </Route>
        </Routes>
        )}
        </PageWidth>
        </Suspense>
      </main>

      {/* Onglets (charte de la suite, 06/12/2026) : barre du bas à 5 places et rond « Demander » au milieu (téléphone tenu
          droit), menu de gauche de 92 px avec le rond en haut (ordinateur), colonne d'icônes (téléphone couché). */}
      <MainNav
        mode={navMode}
        items={nav}
        active={navActive}
        onGo={navGo}
        round={navRound}
        hidden={noNav}
        badge={(n) => (n.to === '/' && !n.tab ? toReview : 0)}
        top={
          <>
            <TrialMark />
            {!player && <AskButton rail />}
          </>
        }
        bottom={
          <div className="flex shrink-0 flex-col items-center gap-3.5 pt-1 pb-2.5">
            {!player && !railShort && <PropositionsPill compact />}
            {!player && !railShort && <WellnessHeart n={wellnessAlerts} compact />}
            {!player && !railShort && <FollowStar n={followNews} compact />}
            {!player && !railShort && <AlertBell n={alerts} />}
            <ProfileButton rail extra={railExtra} badge={railShort && !player ? followNews + alerts + toValidate + (wellnessAlerts ?? 0) : 0} />
          </div>
        }
      />
      <UpdateBanner />
      {/* Lecteur vidéo, hors des pages : il reste ouvert quand la mise en page change (téléphone tourné). */}
      {!player && <VideoDock />}
      {!player && <GlobalCompareBar />}
      <ConfirmHost />
      {/* Alertes wellness : un seul calcul pour le cœur et la page (au démarrage, au retour sur l'appli), staff seulement. */}
      {!player && wellnessStaff(role) && <WellnessAlertsFeeder />}
      <AccountWindows />
      <AskActionHost />
      {!player && <PropositionsHost />}
    </div>
  )
}
