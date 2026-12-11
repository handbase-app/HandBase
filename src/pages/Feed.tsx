import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useSessionState } from '../components/PlayerFilter'
import { Link } from 'react-router-dom'
import { useEntryState } from '../backNav'
import { buildFeed, FEED_KINDS, FEED_TABLES, feedSeen, markFeedSeen, upcomingEvents, type FeedItem, type FeedKind } from '../feed'
import { myDepartments } from '../roles'
import { useAlerts } from '../alerts'
import { useFollows } from '../follows'
import { useThrottledQuery } from '../live'
import { localDay } from '../db'
import { EVENT_TYPES } from './Evaluate'
import { Icon } from '../components/ui'
import { LoadMore, useGrowth } from '../components/InfiniteList'
import { olderDays } from '../listWindow'
import { useLevels, useUnits } from '../installation'
import { eventLevelOrStage } from '../eventLevels'
import { LevelStripe } from '../components/LevelRing'

/** Période la plus longue lue en descendant (le fil s'arrête là : trois ans). */
const OLDEST_DAYS = 3 * 365

const PREFS_KEY = 'handbase.feedPrefs'
type Prefs = { kinds: FeedKind[]; hideMine: boolean; sector: boolean; follows: boolean }
const DEFAULT_PREFS: Prefs = { kinds: [], hideMine: false, sector: false, follows: false }
const readPrefs = (): Prefs => {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }
  } catch {
    return DEFAULT_PREFS
  }
}

/** Aucun joueur suivi (même objet à chaque rendu : le fil n'est pas relancé pour rien). */
const NO_ONE = new Set<string>()

const icon = (k: FeedKind) => FEED_KINDS.find((x) => x.value === k)!.icon
const time = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

function dayLabel(day: string) {
  const now = Date.now()
  if (day === localDay(now)) return 'Aujourd’hui'
  if (day === localDay(now - 24 * 3600 * 1000)) return 'Hier'
  const d = new Date(day + 'T00:00:00')
  const s = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** `withDay` : l'heure seule aujourd'hui, sinon « hier » ou la date (encadré de l'accueil). */
function Row({ it, seen, withDay = false }: { it: FeedItem; seen: number; withDay?: boolean }) {
  const today = it.day === localDay(Date.now())
  // Groupe ou événement : liseré de son niveau à gauche (maquette 13), le contenu un peu en retrait pour ne pas le toucher.
  const body = (
    <div className={`relative flex items-start gap-[11px] overflow-hidden py-[9px] ${it.level ? 'pl-3' : ''}`}>
      <LevelStripe level={it.level} />
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-panel-2 text-muted">
        <Icon name={icon(it.kind)} className="h-[17px] w-[17px]" />
      </span>
      <div className="min-w-0 flex-1 text-[13.5px] leading-[1.3]">
        <div>
          {it.author && <b>{it.author} · </b>}
          {it.author ? it.text : it.text.charAt(0).toUpperCase() + it.text.slice(1)}
          {it.time > seen && !it.mine && <span className="ml-[5px] inline-block h-[7px] w-[7px] rounded-full bg-marque align-middle" title="Nouveau" />}
        </div>
        {it.detail && <div className="mt-px truncate text-xs text-muted">{it.detail}</div>}
      </div>
      <span className="shrink-0 pt-0.5 text-[11px] text-muted">
        {!withDay || today ? time(it.time) : dayLabel(it.day) === 'Hier' ? 'hier' : new Date(it.time).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
      </span>
    </div>
  )
  return it.to ? (
    <Link to={it.to} className="block hover:bg-panel-2/60">
      {body}
    </Link>
  ) : (
    body
  )
}

function Upcoming({ n, className = '' }: { n: number; className?: string }) {
  const evs = useLiveQuery(() => upcomingEvents(n), [n], [])
  // Niveau de l'organisateur : liseré de la carte (maquette 13), comme la liste des événements.
  const units = useUnits()
  const levels = useLevels()
  const today = localDay(Date.now())
  if (!evs.length) return null
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {evs.map((e) => {
        const d = new Date(e.date + 'T00:00:00')
        const isToday = e.date === today
        return (
          // Charte de la suite (06/12/2026) : carte d'événement sur le fond de l'écran, le jour en gros (Barlow Condensed),
          // « auj. » et la marque le jour même ; « Évaluer » sur la carte du jour (plus d'onglet Évaluer).
          <div key={e.id} className="relative flex items-center gap-2 overflow-hidden rounded-[14px] border border-line bg-bg pr-3 transition hover:border-marque/60">
            <LevelStripe level={eventLevelOrStage(e, units, levels)} />
            <Link to={`/evenements/${e.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3">
              <div className={`w-[46px] shrink-0 text-center leading-none ${isToday ? 'text-marque-forte' : ''}`}>
                <b className="block font-cond text-2xl leading-none font-extrabold">{d.getDate()}</b>
                <small className={`text-[10.5px] font-bold tracking-[0.6px] uppercase ${isToday ? '' : 'text-muted'}`}>
                  {isToday ? 'auj.' : d.toLocaleDateString('fr-FR', { month: 'short' })}
                </small>
              </div>
              <div className="min-w-0">
                <div className="truncate text-[14.5px] font-bold">{e.name}</div>
                <div className="truncate text-[13px] text-muted">
                  {[isToday ? null : d.toLocaleDateString('fr-FR', { weekday: 'long' }).replace(/^./, (c) => c.toUpperCase()), EVENT_TYPES.find((t) => t.value === e.type)?.label, e.place].filter(Boolean).join(' · ')}
                </div>
              </div>
            </Link>
            {isToday && (
              <Link to={`/evaluer?evenement=${e.id}`} className="btn-primary min-h-[34px] shrink-0 rounded-[11px] px-3 text-[13.5px]">
                Évaluer
              </Link>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Encadré de l'accueil : prochains événements et dernières nouveautés. */
export function HomeFeed() {
  const [seen] = useState(feedSeen)
  const alerts = useAlerts()
  const items = useThrottledQuery(() => buildFeed({ days: 14, alerts }), [alerts], FEED_TABLES, undefined, [])
  const fresh = items.filter((i) => i.time > seen && !i.mine).length
  return (
    <div className="card flex w-full flex-col gap-2 p-3.5">
      <div className="flex items-center justify-between">
        {/* Sur-titre de la charte : petites capitales espacées, éclair devant, pastille « n nouveaux ». */}
        <div className="surtitre">
          <Icon name="famBolt" className="h-[15px] w-[15px]" />
          Quoi de neuf
          {fresh > 0 && <span className="chip-m px-[7px] py-px text-[11.5px] tracking-normal normal-case">{fresh > 99 ? '99+' : fresh} nouveau{fresh > 1 ? 'x' : ''}</span>}
        </div>
        <Link to="/actualite" className="text-[13px] font-bold text-marque-forte">
          Tout voir
        </Link>
      </div>
      {/* Ordinateur : prochains événements à gauche, nouveautés à droite (le cadre prend toute la largeur). */}
      <div className="flex flex-col gap-3 side:flex-row side:items-start side:gap-5">
        <Upcoming n={2} className="side:w-80 side:shrink-0" />
        {items.length ? (
          <div className="divide-y divide-line side:min-w-0 side:flex-1">
            {items.slice(0, 6).map((it) => (
              <Row key={it.key} it={it} seen={seen} withDay />
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-muted side:flex-1">Rien de nouveau ces deux dernières semaines.</p>
        )}
      </div>
    </div>
  )
}

/** Page « Quoi de neuf » : tout le fil, jour par jour. */
export default function Feed() {
  // La pastille compte ce qui est arrivé depuis la visite précédente.
  // Gardée avec l'entrée de l'historique : au retour d'une fiche, les mêmes nouveautés restent marquées.
  const [seen] = useEntryState('actualite.vu', feedSeen)
  useEffect(() => markFeedSeen(), [])
  // Période affichée : retrouvée au retour d'une fiche (pendant la session).
  const [days, setDays] = useSessionState('handbase.actualite.days', 30)
  const [prefs, setPrefs] = useState(readPrefs)
  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
    } catch {
      /* stockage indisponible */
    }
  }, [prefs])
  const hasSector = myDepartments().length > 0
  const alerts = useAlerts()
  // « Mes suivis » : seulement les joueurs suivis (un par un ou par leurs groupes).
  const follows = useFollows()
  const only = prefs.follows ? (follows?.followed ?? NO_ONE) : undefined
  // Période lue avec son résultat : tant que la nouvelle n'est pas là, on n'en demande pas une autre.
  const feed = useThrottledQuery(
    async () => ({ days, items: await buildFeed({ days, sector: hasSector && prefs.sector, alerts, only }) }),
    [days, prefs.sector, hasSector, alerts, only],
    FEED_TABLES,
  )
  const items = feed?.items
  const grew = useGrowth()
  const shown = (items ?? []).filter((i) => (!prefs.kinds.length || prefs.kinds.includes(i.kind)) && !(prefs.hideMine && i.mine))
  const byDay = new Map<string, FeedItem[]>()
  for (const it of shown) byDay.set(it.day, [...(byDay.get(it.day) ?? []), it])
  const toggle = (k: FeedKind) => setPrefs((p) => ({ ...p, kinds: p.kinds.includes(k) ? p.kinds.filter((x) => x !== k) : [...p.kinds, k] }))
  const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-[11px] font-bold ${on ? 'border-accent bg-accent/15 text-fg' : 'border-line text-muted'}`

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-extrabold">Quoi de neuf</h1>

      <section className="flex flex-col gap-2">
        <div className="section-title mb-0">À venir</div>
        <Upcoming n={3} />
      </section>

      <div className="flex flex-wrap gap-1.5">
        <button className={chip(!prefs.kinds.length)} onClick={() => setPrefs((p) => ({ ...p, kinds: [] }))}>
          Tout
        </button>
        {FEED_KINDS.map((k) => (
          <button key={k.value} className={chip(prefs.kinds.includes(k.value))} onClick={() => toggle(k.value)}>
            <Icon name={k.icon} className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
            {k.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {hasSector && (
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={prefs.sector} onChange={(e) => setPrefs((p) => ({ ...p, sector: e.target.checked }))} />
            Mon secteur seulement
          </label>
        )}
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={prefs.follows} onChange={(e) => setPrefs((p) => ({ ...p, follows: e.target.checked }))} />
          <Icon name="star" filled={prefs.follows} className="h-3.5 w-3.5 text-accent" />
          Mes suivis
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={prefs.hideMine} onChange={(e) => setPrefs((p) => ({ ...p, hideMine: e.target.checked }))} />
          Masquer mes actions
        </label>
      </div>

      {items === undefined ? (
        <p className="py-10 text-center text-sm text-muted">Chargement…</p>
      ) : (
        <>
          {[...byDay].map(([day, its]) => (
            <section key={day} className="card px-4 py-2">
              <div className="section-title mt-1 mb-0">{dayLabel(day)}</div>
              <div className="divide-y divide-line">
                {its.map((it) => (
                  <Row key={it.key} it={it} seen={seen} />
                ))}
              </div>
            </section>
          ))}
          {!shown.length && (
            <p className="py-6 text-center text-xs text-muted">
              {prefs.follows && !follows?.followed.size ? (
                <>
                  Tu ne suis encore personne : <Link to="/suivis" className="font-bold text-accent">Mes suivis</Link>.
                </>
              ) : (
                <>Rien de nouveau sur les {days} derniers jours{prefs.follows ? ' pour tes suivis' : ''}.</>
              )}
            </p>
          )}
          {/* Plus ancien en descendant : 60 jours de plus à l'approche du bas (jusqu'à OLDEST_DAYS). */}
          <LoadMore more={days < OLDEST_DAYS} busy={feed?.days !== days} at={feed?.days} onMore={() => setDays((d) => olderDays(d, grew(items?.length ?? 0), OLDEST_DAYS))} label="Voir plus ancien" />
        </>
      )}
    </div>
  )
}
