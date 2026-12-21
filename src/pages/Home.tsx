import { Link } from 'react-router-dom'
import { useThrottledQuery } from '../live'
import { HomeFeed } from './Feed'
import { countOpenRewatch } from '../scouting'
import { usePerimeter, useUnits } from '../installation'
import { installationAppearance, useThemeVersion } from '../theme'
import { appName } from '../appBrand'
import { can, useRole } from '../roles'
import { InstallCard } from '../components/InstallCard'

// Actions rapides, dans cet ordre (choix du 26/10) : À revoir, Propositions, Profils recherchés, puis Bilan (charte de la
// suite, 06/12/2026 : le rond « Demander » a pris sa place dans la barre du bas ; tuile pour qui voit le bilan). Pas de tuile
// « Événements » : il est déjà dans la barre de navigation. « Propositions » n'a pas d'onglet : c'est ici qu'on la trouve.
// Plus de tuile « Mes suivis » (31/10) : l'étoile de l'en-tête y mène déjà, avec le nombre de nouveautés.
const BILAN: { to: string; title: string; icon: string; tone?: string } = { to: '/bilan', title: 'Bilan', icon: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14' }
const ACTIONS: { to: string; title: string; icon: string; tone?: string }[] = [
  // Section « À revoir » (src/pages/Rewatch.tsx) : qui, quand, d'où ; le nombre de joueurs pas encore revus en pastille.
  // Horloge bleu ciel, comme partout ailleurs pour « à revoir » (l'œil veut dire « vu »).
  // Charte : l'horloge sur la marque douce.
  { to: '/a-revoir', title: 'À revoir', icon: 'M12 7.5V12l3 2M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0', tone: 'bg-marque-douce text-marque-forte' },
  { to: '/avis-spontanes', title: 'Propositions', icon: 'M4 4h16v12H8l-4 4zM9 10l2 2 4-4' },
  // Profils recherchés (src/pages/Alerts.tsx) : cible ; les joueurs qui viennent d'y entrer en pastille.
  { to: '/alertes', title: 'Profils recherchés', icon: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0M7.5 12a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M11.2 12a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0' },
]

/**
 * `toReview` : propositions à valider ; `alerts` : joueurs qui viennent d'entrer dans mes profils recherchés (comptés une
 * seule fois, dans App).
 */
export default function Home({ toReview, alerts }: { toReview: number; alerts: number }) {
  const rewatch = useThrottledQuery(countOpenRewatch, [], ['rewatch', 'seen', 'evaluations', 'teams'], undefined, 0)
  const role = useRole()
  // Bilan : tuile pour qui voit le bilan de détection (can.viewCoverage) ; sur ordinateur, il est aussi dans le menu de gauche.
  const actions = can.viewCoverage(role) ? [...ACTIONS, BILAN] : ACTIONS
  const pill = (n: number, cls: string) => (
    <span className={`absolute top-[7px] right-2 grid h-[19px] min-w-[19px] place-items-center rounded-[9px] px-[5px] text-[11px] font-bold ${cls}`}>{n > 99 ? '99+' : n}</span>
  )
  return (
    // Téléphone couché : actions à gauche, fil « Quoi de neuf » à droite. Ordinateur : en-tête et actions sur toute
    // la largeur (tuiles sur une rangée), fil en dessous. Plus de barre « Demander » ici : le rond du bas l'ouvre.
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 pt-0.5 rail:grid rail:max-w-5xl rail:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] rail:items-start rail:gap-6 rail:pt-0 side:max-w-6xl side:gap-5">
      <div className="flex flex-col gap-3 side:grid side:grid-cols-5 side:gap-x-4 side:gap-y-5">
      {/* « Installe Nextar sur ton téléphone » (maquette 60) : en haut de l'accueil, tant que l'appli est ouverte dans le
          navigateur d'un téléphone (jamais sur ordinateur ni depuis l'icône ; src/installCore.ts). */}
      <InstallCard className="side:col-span-full" />
      <OrgHeader />

      {/* Tuiles de la charte sur une rangée (3 ou 4) : picto dans un carré arrondi, nom dessous, nombre en pastille. */}
      <div className={`grid gap-2 side:col-span-full side:gap-4 ${actions.length > 3 ? 'grid-cols-4' : 'grid-cols-3'}`}>
        {actions.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className="card relative flex flex-col items-center justify-start gap-1.5 px-1.5 pt-3 pb-2.5 text-center transition hover:border-marque/60 side:py-4"
          >
            <div className={`flex h-10 w-10 items-center justify-center rounded-[13px] ${t.tone ?? 'bg-panel-2 text-muted'}`}>
              <svg viewBox="0 0 24 24" className="h-[21px] w-[21px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={t.icon} />
              </svg>
            </div>
            <span className="text-[13px] leading-[1.15] font-bold">{t.title}</span>
            {t.to === '/avis-spontanes' && toReview > 0 && pill(toReview, 'bg-ambre-doux text-ambre')}
            {t.to === '/a-revoir' && rewatch > 0 && pill(rewatch, 'bg-marque text-sur-marque')}
            {t.to === '/alertes' && alerts > 0 && pill(alerts, 'bg-marque-douce text-marque-forte')}
          </Link>
        ))}
      </div>

      </div>

      <HomeFeed />
    </div>
  )
}

/** Nom de l'appli saisi comme nom d'organisation (anciennes installations : « NEXTAR », « HANDBASE ») : pas un nom d'organisation. */
const isAppName = (s: string) => /^\s*(nextar|handbase)\s*$/i.test(s) || s.trim().toLowerCase() === appName().toLowerCase()

/**
 * En-tête de l'accueil : l'organisation mise en avant (la fédération, la ligue…). Logo et nom : ceux réglés par les
 * administrateurs (Réglages → Style de l'installation, « Organisation : nom et logo ») ; sans nom réglé, l'unité au sommet
 * de la structure. Le logo est montré tel quel (fond transparent), ou sur une tuile blanche si l'organisation l'a choisi (logo foncé en mode sombre) ;
 * sans logo, l'initiale du nom. L'appli (Nextar par défaut) signe dans l'en-tête de l'appli juste au-dessus (téléphone) ou à côté
 * (menu de gauche, ordinateur) : présent sur chaque écran sans concurrencer l'organisation, d'où aucune autre signature ici.
 */
function OrgHeader() {
  useThemeVersion()
  const units = useUnits()
  const per = usePerimeter()
  const look = installationAppearance()
  const roots = units.filter((u) => !u.parentId || !units.some((x) => x.id === u.parentId))
  const top = roots.find((u) => u.levelId === 'niveau-federation') ?? (roots.length === 1 ? roots[0] : undefined)
  const own = look.name && !isAppName(look.name) ? look.name : ''
  const name = own || top?.name || 'Mon organisation'
  const where = !per
    ? ''
    : per.all
      ? 'Toute la France'
      : per.units.length || per.teams.length
        ? // Équipes (089) : « N1 Club seulement » (compte limité), ou en plus des unités.
          [per.units.map((u) => u.name).join(' · '), per.teams.length ? `${per.teams.join(' · ')}${per.limited ? ' seulement' : ''}` : ''].filter(Boolean).join(' · ')
        : 'Aucune affectation pour l’instant'
  // Charte : logo dans une tuile de 58 px (surface, bordure fine), nom en Barlow Condensed.
  const tile = 'flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-[16px] side:h-20 side:w-20'
  return (
    <div className="flex items-center gap-3.5 px-0.5 py-1 side:col-span-full side:gap-5">
      {look.logo ? (
        <span className={look.logoBg === 'white' ? `${tile} bg-white p-1.5 shadow-sm ring-1 ring-black/[0.07] side:p-2` : `${tile} border border-line bg-panel p-1.5`}>
          <img src={look.logo} alt="" className="h-full w-full object-contain" />
        </span>
      ) : (
        <span aria-hidden className={`${tile} border border-line bg-panel font-cond text-[28px] font-extrabold text-marque-forte side:text-4xl`}>
          {name.trim().charAt(0).toUpperCase()}
        </span>
      )}
      <div className="min-w-0">
        <h1 className="font-cond text-2xl leading-[1.05] font-extrabold text-balance side:text-[28px]">{name}</h1>
        {where && <p className="mt-[3px] text-[13px] text-muted side:text-sm">Ton périmètre : {where}</p>}
      </div>
    </div>
  )
}
