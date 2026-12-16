import { StickyQuery } from '../components/StickyQuery'
import { CapsuleTabs } from '../components/CapsuleTabs'
import { useLiveQuery } from 'dexie-react-hooks'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { BackButton, useBack, useOrigin } from '../backNav'
import { Empty, Icon, QuarterBadge, Segmented } from '../components/ui'
import { PlayerRow } from '../components/PlayerRow'
import { PlayerList } from '../components/Pictos'
import { LoadMore, Windowed } from '../components/InfiniteList'
import { PlayerMenuScope } from '../components/PlayerMenu'
import { copyLink, ItemMenu, MENU_ROW, MenuButton, useRowMenu, type MenuItem } from '../components/ItemMenu'
import { type Role } from '../roles'
import { HiddenPlayers } from '../components/HiddenPlayers'
import { VeillePrep } from '../components/VeillePrep'
import { alive, counts, db, fmtDate, POSITIONS, remove, save, type Criterion, type Evaluation, type EventMode, type HBEvent, type Player, type Position, type Rewatch } from '../db'
import { modeBadge } from '../eventMode'
import { EVENT_TYPES, NewEventForm } from './Evaluate'
import { ask, inform } from '../components/Confirm'
import { can, currentUserId, isParticipant, teamMembersOf, useRole } from '../roles'
import { useLevels, usePerimeter, useSportHas, useUnits } from '../installation'
import { type Level } from '../levels'
import { LevelStripe, LevelTag } from '../components/LevelRing'
import { eventLevelOrStage } from '../eventLevels'
import { DEFAULT_TERRITORY_FILTER, inMyTerritories, organizerLabel, seenThroughMyPlayers, type TerritoryFilter, type TerritoryPlayer } from '../eventOrganizer'
import { arrowNav, department, useSessionState } from '../components/PlayerFilter'
import { useEventsQuery, type EventStats } from '../components/EventsQuery'
import { RosterQueryBar, usePlayersQuery, type OwnFilters } from '../components/PlayersQuery'
import { usePlayersByName } from '../playersCache'
import { AvisCard, DIVERGENCE, EventAvis } from '../components/Opinions'
import { stampOf, StampWindow } from '../components/ActivityLog'
import { Participants } from '../components/Participants'
import { VideoSection } from '../components/Videos'
import { useTeams } from '../teams'
import { filterRoster, isMine, ROSTER_GROUPS, rosterPositions, rosterSections, sortRoster, teamGroups, type RosterSection, useRosterFilter, useRosterGroup } from '../rosterOrder'
import { RosterSectionList } from '../components/PositionRoster'
import { ChoicePills, FilterField, pillClass } from '../components/FilterWindow'
import { courtTag } from '../courtSpots'
import { PanelClose, selectedCls, usePanel, useSelected } from '../components/MasterDetail'
import { BarActions, HeaderMenu, MoreActions, PageHeader } from '../components/PageHeader'
import { PlayerMarksCard, ProposalBar, ProposedBadge } from '../components/PlayerProposed'
import { MQ, useMedia, useWidth } from '../layout'
import { playerScore } from '../compare'
import { CompareBar, CompareToggle, PickBox, useComparePick, type ComparePick } from '../components/ComparePick'
import { AskFilterBanner, useAskListFilter } from '../components/AskAction'
import { rememberScroll, useRestoreScroll } from '../components/ContextRoster'
import { coverageLabels, RewatchButton, RewatchInEvent, RewatchToggle, SeenBy, SeenEye, tournamentSummary, TournamentWindow, type CoverageFilter } from '../components/Scouting'
import { EventMosaic, useEventView, ViewSwitch } from '../components/EventMosaic'
import { accord, genderOf, pluralG, setGender, w, type Gender } from '../gender'
import { numOf, personName, saveTournament, sheetPlayersWithoutTeam, sightings, teamObservers, teamOf, teamsFromSheet, tournamentTeams, type Sighting } from '../scouting'
import { FoldSection } from '../components/FoldSection'
import { afterWindow, FormWindow } from '../components/FormWindow'
import { useGiveObjective } from '../components/GroupObjectives'
import { DuplicateEvent } from '../components/DuplicateEvent'
import { ImportMesures } from '../components/ImportMesures'
import { eventNumbers } from '../importMesures'
import { foldKey, startsOpen } from '../fold'
import { eventToAgenda } from '../agendaFile'
import { fixtureHeading, itineraryUrl } from '../rencontres'
import { goingStaff, staffGoingLabel, staffName } from '../rencontreEvent'

// Feuille de match (import, calage, moments) : module chargé à la demande ; pdf.js seulement à la lecture d'un PDF.
const loadSheet = () => import('../components/MatchSheet')
const MatchImport = lazy(() => loadSheet().then((m) => ({ default: m.MatchImport })))
const MatchSheetCard = lazy(() => loadSheet().then((m) => ({ default: m.MatchSheetCard })))
const MatchSyncTools = lazy(() => loadSheet().then((m) => ({ default: m.MatchSyncTools })))
// Frise du match sous la vidéo (repères des actions, « C'est ici ! ») : chargée avec le lecteur.
const MatchTimeline = lazy(() => import('../components/MatchTimeline'))
// Onglet « Autour de moi » (rencontres autour d'un lieu, carte) : chargé quand on l'ouvre.
const AroundMe = lazy(() => import('../components/AroundMe'))

const typeLabel = (t: string) => EVENT_TYPES.find((x) => x.value === t)?.label ?? t

const NO_STATS = new Map<string, EventStats>()

/**
 * Onglets de la page Événements (?vue=autour ; « Mes événements » par défaut, sans paramètre). Pas ?onglet= : l'événement
 * ouvert à droite (ordinateur) a déjà le sien dans la même adresse.
 */
type EventsView = 'mes' | 'autour'
const EVENTS_VIEW_KEY = 'vue'

/** Onglets de la page d'un événement (?onglet=… ; « joueurs » par défaut, sans paramètre). */
const EVENT_TABS = ['joueurs', 'classement', 'video'] as const
type EventTab = (typeof EVENT_TABS)[number]

export default function Events() {
  const role = useRole()
  const allEvents = useLiveQuery(() => db.events.orderBy('date').reverse().toArray().then(alive))
  // Unité organisatrice (src/eventOrganizer.ts) : petite ligne « Organisé par » sur chaque événement, et filtre
  // « Mes territoires » / « Tous ». Par défaut « Tous » tant que supabase/048 n'est pas passé (DEFAULT_TERRITORY_FILTER) :
  // rien ne disparaît de la liste par surprise. Filtre proposé seulement à un compte qui ne voit pas tout et a une affectation.
  const units = useUnits()
  // Niveau de l'organisateur : liseré de couleur sur la carte (maquette 12 B).
  const levels = useLevels()
  const per = usePerimeter()
  const territoryOn = !!per && !per.all && per.units.length > 0
  const [territory, setTerritory] = useSessionState<TerritoryFilter>('nextar.evenements.territoires', DEFAULT_TERRITORY_FILTER)
  const territoryActive = !!per && territoryOn && territory === 'mes'
  // « Mes territoires » compte aussi les événements où est inscrit un de mes joueurs (048, règle (d)) : fiches des joueurs
  // inscrits, lues seulement quand le filtre est actif.
  const eventPlayers = useLiveQuery(async () => {
    if (!territoryActive || !allEvents) return undefined
    const ids = [...new Set(allEvents.flatMap((e) => e.playerIds ?? []))]
    const m = new Map<string, TerritoryPlayer>()
    for (const p of await db.players.bulkGet(ids)) if (p) m.set(p.id, p)
    return m
  }, [territoryActive, allEvents])
  const events = useMemo(() => {
    if (!allEvents || !per || !territoryActive) return allEvents
    const cache = new Map<string, { depts: string[]; clubs: string[] }>()
    const ctx = {
      per,
      userId: currentUserId(),
      units,
      participant: (x: { editors?: string[]; teams?: string[] }) => isParticipant(x),
      player: (pid: string) => eventPlayers?.get(pid),
    }
    return allEvents.filter((e) => inMyTerritories(e, ctx, cache))
  }, [allEvents, per, territoryActive, units, eventPlayers])
  // Accord de la ligne (src/gender.ts) : événement sans sexe déclaré dont les joueurs de la liste (fiches sur l'appareil)
  // sont toutes des filles → « 12 joueuses ». Une seule lecture groupée des fiches de ces listes (sexe seulement).
  const rosterSex = useLiveQuery(async () => {
    if (!allEvents) return undefined
    const ids = [...new Set(allEvents.filter((e) => !e.sex).flatMap((e) => e.playerIds ?? []))]
    const m = new Map<string, string | undefined>()
    for (const p of await db.players.bulkGet(ids)) if (p && !p.deleted) m.set(p.id, p.sex)
    return m
  }, [allEvents])
  const genderOfEvent = (ev: HBEvent): Gender =>
    setGender(ev.sex, rosterSex ? (ev.playerIds ?? []).filter((id) => rosterSex.has(id)).map((id) => ({ sex: rosterSex.get(id) })) : [])
  // Avis comptés une fois par événement (et non pour chaque ligne de la liste).
  const stats = useLiveQuery(async () => {
    const m = new Map<string, EventStats>()
    await db.evaluations.orderBy('eventId').each((e) => {
      if (e.deleted || !e.eventId) return
      let s = m.get(e.eventId)
      if (!s) m.set(e.eventId, (s = { avis: 0, players: new Set() }))
      s.avis++
      s.players.add(e.playerId)
    })
    return m
  }, [], NO_STATS)
  // « + Événement » : fenêtre « Nouvel événement » par-dessus la liste (src/components/FormWindow.tsx). Depuis un groupe
  // (?groupe=…, « Créer un événement ») : la même, avec ses joueurs ; le paramètre est retiré de l'adresse avant
  // l'ouverture (un retour depuis l'événement créé ne rouvre pas la fenêtre).
  const [params, setParams] = useSearchParams()
  const fromGroup = params.get('groupe') ?? undefined
  const [creating, setCreating] = useState<{ groupId?: string } | null>(null)
  useEffect(() => {
    if (!fromGroup) return
    const next = new URLSearchParams(params)
    next.delete('groupe')
    setParams(next, { replace: true })
    setCreating({ groupId: fromGroup })
  }, [fromGroup]) // eslint-disable-line react-hooks/exhaustive-deps
  const [fromSheet, setFromSheet] = useState(false)
  const sheets = useSportHas('feuilleMatchFFHB')
  const nav = useNavigate()
  // Onglets « Mes événements » | « Autour de moi », sous la barre et à sa largeur (comme la page Groupes) ; l'onglet est
  // dans l'adresse (retour, lien partagé) ; changer d'onglet remplace l'adresse.
  const view: EventsView = params.get(EVENTS_VIEW_KEY) === 'autour' ? 'autour' : 'mes'
  const bar = useMedia(MQ.side)
  const setView = (v: EventsView) => {
    if (v === view) return
    const next = new URLSearchParams(params)
    if (v === 'autour') next.set(EVENTS_VIEW_KEY, 'autour')
    else next.delete(EVENTS_VIEW_KEY)
    setParams(next, { replace: true })
  }
  const tabs = (
    <CapsuleTabs
      label="Événements"
      value={view}
      onChange={setView}
      compact={bar}
      className="w-full"
      items={[
        { value: 'mes', label: 'Mes événements' },
        { value: 'autour', label: 'Autour de moi' },
      ]}
    />
  )
  // Passés : les 10 plus récents, puis la suite en descendant (par 20) ; nombre montré retrouvé au retour (pendant la session).
  const [pastShown, setPastShown] = useSessionState('nextar.evenements.passes', 10)
  // Filtres = recette « événements » (même expérience que la liste Joueurs) : champ « Filtrer ou poser une question… »,
  // micro ✨, pastilles, panneau Filtres, calcul sur la sélection ; gardés pendant la session (src/components/EventsQuery.tsx).
  const { filtered: results, active: searching, ui: filterUi, top: filterTop, loading: filterLoading } = useEventsQuery(events, stats)

  if (view === 'autour')
    return (
      <div className="flex flex-col gap-3">
        <h1 className="sr-only">Événements</h1>
        <Suspense fallback={<div className="py-20 text-center text-sm text-muted">Chargement…</div>}>
          <AroundMe tabs={tabs} />
        </Suspense>
      </div>
    )
  if (!events || !allEvents) return <div className="py-20 text-center text-sm text-muted">Chargement…</div>
  const canCreate = !creating && can.manageEvents(role)
  // Toutes les actions de la liste dans « ⋯ » (la création d'abord) ; la feuille de match FFHB (PDF, handball seulement :
  // src/sportConfig.ts, sportHas) ensuite.
  const actions = canCreate && (
    <MoreActions
      title="Événements"
      items={[
        { label: 'Nouvel événement', icon: 'plus', hint: 'Match, tournoi, journée de sélection…', onSelect: () => setCreating({}) },
        sheets && { label: 'Feuille de match (PDF)', icon: 'list', hint: 'Nouveau match depuis la feuille FFHB', onSelect: () => setFromSheet(true) },
      ]}
    />
  )
  const orgOf = (ev: HBEvent) => organizerLabel(ev, units)
  const hiddenByTerritory = allEvents.length - events.length

  // À venir (aujourd'hui compris) du plus proche au plus lointain ; passés du plus récent au plus ancien.
  // Matchs à aller voir (événements ajoutés depuis une rencontre d'« Autour de moi ») : à part, au-dessus d'« À venir » ;
  // une fois passés, dans « Passés » comme les autres.
  const todayIso = new Date().toLocaleDateString('sv')
  const comingAll = events.filter((e) => !e.archived && e.date >= todayIso).reverse()
  const toSee = comingAll.filter((e) => !!e.rencontreId)
  const upcoming = comingAll.filter((e) => !e.rencontreId)
  const past = events.filter((e) => !e.archived && e.date < todayIso)
  const archived = events.filter((e) => e.archived)

  return (
    <div className="flex flex-col gap-3">
      {/* Titre pour les lecteurs d'écran seulement : l'onglet du menu, en surbrillance, dit déjà où l'on est (30/10). Les
          actions (« ⋯ » : Nouvel événement, Depuis une feuille de match) sont au bout de la barre « Demander ». Liste vide
          (pas de barre) : le bouton de création, seul en haut. */}
      <h1 className="sr-only">Événements</h1>
      {events.length === 0 && canCreate && (
        <button className="btn-primary self-start px-3 py-1.5 text-xs whitespace-nowrap" onClick={() => setCreating({})}>
          + Événement
        </button>
      )}
      {fromSheet && (
        <Suspense fallback={null}>
          <MatchImport
            onClose={(id) => {
              setFromSheet(false)
              if (id) nav(`/evenements/${id}`)
            }}
          />
        </Suspense>
      )}
      {creating && (
        <FormWindow title="Nouvel événement" onClose={() => setCreating(null)}>
          <NewEventForm
            groupId={creating.groupId}
            onDone={(ev) => {
              setCreating(null)
              // Ouvre l'événement créé : il prend la place de l'entrée d'historique de la fenêtre.
              if (ev) nav(`/evenements/${ev.id}`)
            }}
          />
        </FormWindow>
      )}
      {territoryOn && allEvents.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
          {/* Style commun des choix (Segmented, pastille teintée : 31/10). */}
          <Segmented
            label="Événements affichés"
            value={territory}
            onChange={setTerritory}
            options={[
              { value: 'mes', label: 'Mes territoires' },
              { value: 'tous', label: 'Tous' },
            ]}
          />
          {territory === 'mes' && hiddenByTerritory > 0 && (
            <span>
              {hiddenByTerritory > 1 ? `${hiddenByTerritory} autres événements` : '1 autre événement'} dans « Tous »
            </span>
          )}
        </div>
      )}
      {events.length > 0 ? (
        <StickyQuery>
          <BarActions actions={actions} below={tabs}>
            {filterUi}
          </BarActions>
        </StickyQuery>
      ) : (
        <div className="mx-auto w-full max-w-3xl">{tabs}</div>
      )}
      {filterTop}
      {searching ? (
        <>
          <div className="section-title mt-1 mb-0">
            {filterLoading ? 'Chargement…' : `${results.length} résultat${results.length > 1 ? 's' : ''}`} <span className="text-muted normal-case">(archivés compris)</span>
          </div>
          <div className="cols flex flex-col gap-3">
            {results.map((ev) => (
              <EventRow key={ev.id} ev={ev} g={genderOfEvent(ev)} organizer={orgOf(ev)} level={eventLevelOrStage(ev, units, levels)} stats={stats.get(ev.id)} upcoming={!ev.archived && ev.date >= todayIso} />
            ))}
          </div>
          {!results.length && !filterLoading && <Empty>Aucun événement ne correspond.</Empty>}
        </>
      ) : events.length === 0 && hiddenByTerritory > 0 ? (
        <Empty>Aucun événement organisé dans tes territoires, ni où tu es participant. « Tous » affiche les autres.</Empty>
      ) : events.length === 0 ? (
        <Empty>{can.manageEvents(role) ? 'Crée un match, un tournoi ou une journée de sélection pour que plusieurs personnes puissent y donner leur avis sur les joueurs.' : 'Aucun événement pour l’instant.'}</Empty>
      ) : (
        <>
          {/* Sections repliables (src/components/FoldSection.tsx) : « Matchs à aller voir » et « À venir » dépliées, « Passés »
              et « Archivés » repliées au départ ; le choix est gardé pendant la session. */}
          {toSee.length > 0 && (
            <FoldSection storeKey={foldKey('evenements', 'matchs')} defaultOpen={startsOpen('current')} title="Matchs à aller voir" count={toSee.length}>
              <div className="cols flex flex-col gap-3">
                {toSee.map((ev) => (
                  <EventRow key={ev.id} ev={ev} g={genderOfEvent(ev)} organizer={orgOf(ev)} level={eventLevelOrStage(ev, units, levels)} stats={stats.get(ev.id)} upcoming />
                ))}
              </div>
            </FoldSection>
          )}
          <FoldSection storeKey={foldKey('evenements', 'avenir')} defaultOpen={startsOpen('current')} title="À venir" count={upcoming.length} className={toSee.length ? 'mt-2' : undefined}>
            {upcoming.length ? (
              <div className="cols flex flex-col gap-3">
                {upcoming.map((ev) => (
                  <EventRow key={ev.id} ev={ev} g={genderOfEvent(ev)} organizer={orgOf(ev)} level={eventLevelOrStage(ev, units, levels)} stats={stats.get(ev.id)} upcoming />
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-muted">{toSee.length ? 'Aucun autre événement prévu.' : 'Aucun événement prévu.'}</p>
            )}
          </FoldSection>
          {past.length > 0 && (
            <FoldSection storeKey={foldKey('evenements', 'passes')} defaultOpen={startsOpen('past')} title="Passés" count={past.length} className="mt-2">
              <div className="cols flex flex-col gap-3">
                {past.slice(0, pastShown).map((ev) => (
                  <EventRow key={ev.id} ev={ev} g={genderOfEvent(ev)} organizer={orgOf(ev)} level={eventLevelOrStage(ev, units, levels)} stats={stats.get(ev.id)} />
                ))}
                <LoadMore more={past.length > pastShown} at={pastShown} onMore={() => setPastShown(pastShown + 20)} label={`Afficher les ${past.length - pastShown} plus anciens`} />
              </div>
            </FoldSection>
          )}
          {archived.length > 0 && (
            // Même clé de session qu'avant (« Archivés » ouvert ou fermé) : le choix déjà fait reste.
            <FoldSection storeKey="nextar.evenements.archived" defaultOpen={startsOpen('archived')} title="Archivés" count={archived.length} muted className="mt-2">
              <div className="cols flex flex-col gap-3">
                {archived.map((ev) => (
                  <EventRow key={ev.id} ev={ev} g={genderOfEvent(ev)} organizer={orgOf(ev)} level={eventLevelOrStage(ev, units, levels)} stats={stats.get(ev.id)} />
                ))}
              </div>
            </FoldSection>
          )}
        </>
      )}
    </div>
  )
}

/**
 * Tournoi réparti (supabase/041) : liste découpée par équipe, mes équipes d'abord, puis les autres, puis « Sans équipe » ;
 * dans chaque équipe, par poste (sous-titres, ordre du terrain) puis numéro de maillot, ou par numéro seulement.
 * Titre : progression (vus / total) et observateurs qui en ont la charge. Même ordre que la notation (groupRoster).
 */
function teamSections(list: Player[], ev: HBEvent, sight: Map<string, Sighting[]>, name: (uid: string) => string, byPosition: boolean, g?: Gender) {
  const out: RosterSection[] = []
  let start = 0
  for (const { team: t, mine, players } of teamGroups(list, ev, byPosition)) {
    const seen = players.filter((p) => (sight.get(p.id) ?? []).length).length
    const obs = t.id ? teamObservers(ev, t.id) : []
    const head = {
      heading: t.name,
      team: true,
      mine,
      info: [`${seen} sur ${players.length} ${accord('vu', g, players.length)}`, obs.length ? `suivie par ${obs.map(name).join(', ')}` : ''].filter(Boolean).join(' · '),
    }
    if (byPosition)
      rosterSections(players, true).forEach((s, k) =>
        out.push({ ...(k === 0 ? head : { heading: null }), sub: s.heading ?? undefined, start: start + s.start, players: s.players }),
      )
    else out.push({ ...head, start, players })
    start += players.length
  }
  return out
}

/** Dans combien de jours : « aujourd'hui », « demain », « dans 5 jours ». */
function inDays(date: string) {
  const n = Math.round((new Date(date + 'T00:00:00').getTime() - new Date(new Date().toDateString()).getTime()) / 86400000)
  return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : `dans ${n} jours`
}


/** Archiver (après confirmation : retiré des listes, avis gardés) ou désarchiver. Renvoie false si on renonce. */
async function toggleArchiveEvent(ev: HBEvent) {
  if (!ev.archived && !(await ask(`Archiver « ${ev.name} » ? Il n’apparaîtra plus dans Évaluer ni dans la liste ; ses avis sont gardés et comptent toujours.`, { ok: 'Archiver' })))
    return false
  await save<HBEvent>('events', { ...ev, archived: !ev.archived })
  return true
}

/**
 * Supprimer un événement, après confirmation. Chaque avis appartient à un événement : supprimer l'événement supprime
 * ses avis ; les avis des autres évaluateurs ne peuvent être supprimés que par un administrateur. Renvoie true si supprimé.
 */
async function deleteEvent(ev: HBEvent, role: Role) {
  const evals = alive(await db.evaluations.where('eventId').equals(ev.id).toArray())
  const n = evals.length
  if (n && role !== 'admin') {
    await inform(`« ${ev.name} » contient ${n} avis : seul un administrateur peut le supprimer.`)
    return false
  }
  const msg = n
    ? `Supprimer l’événement « ${ev.name} » ? ${n > 1 ? `Ses ${n} avis seront supprimés aussi.` : 'Son avis sera supprimé aussi.'}`
    : `Supprimer l’événement « ${ev.name} » ? Les fiches des ${w(ev.sex).joueurs} ne sont pas touchées.`
  if (!(await ask(msg, { ok: 'Supprimer', focusCancel: true }))) return false
  for (const e of evals) await remove('evaluations', e.id)
  await remove('events', ev.id)
  return true
}

/** Menu d'une ligne d'événement (appui long, clic droit, « ⋮ ») : seulement ce que les droits permettent. */
function EventMenu({ ev, menu, onDuplicate }: { ev: HBEvent; menu: ReturnType<typeof useRowMenu>; onDuplicate: () => void }) {
  const role = useRole()
  const nav = useNavigate()
  const { pathname } = useLocation()
  if (!menu.anchor) return null
  const manage = can.editEvent(role, ev)
  const items: (MenuItem | false)[] = [
    { label: 'Ouvrir', icon: 'calendar', onSelect: () => nav(`/evenements/${ev.id}`) },
    { label: `Évaluer des ${w(ev.sex).joueurs}`, icon: 'check', onSelect: () => nav(`/evaluer?evenement=${ev.id}`) },
    (manage || can.contributeEvent(role, ev)) && { label: `Ajouter des ${w(ev.sex).joueurs}`, icon: 'userPlus', onSelect: () => nav(`/evenements/${ev.id}?ajout=1`) },
    manage && { label: 'Modifier', icon: 'pencil', onSelect: () => nav(`/evenements/${ev.id}?modifier=1`) },
    // Copie à compléter (« Dupliquer l'événement ») : rien n'est écrit avant « Créer ».
    can.manageEvents(role) && { label: 'Dupliquer…', icon: 'list', hint: 'choisir ce qui est copié', onSelect: onDuplicate },
    manage && { label: ev.archived ? 'Désarchiver' : 'Archiver', icon: 'archive', onSelect: () => void toggleArchiveEvent(ev) },
    { label: 'Copier le lien', icon: 'copy', onSelect: () => copyLink(`/evenements/${ev.id}`) },
    manage && {
      label: 'Supprimer',
      icon: 'trash',
      danger: true,
      onSelect: async () => {
        if ((await deleteEvent(ev, role)) && pathname.startsWith(`/evenements/${ev.id}`)) nav('/evenements', { replace: true })
      },
    },
  ]
  return (
    <ItemMenu
      anchor={menu.anchor}
      title={ev.name}
      subtitle={[typeLabel(ev.type), fmtDate(ev.date), ev.place].filter(Boolean).join(' · ')}
      items={items.filter((x): x is MenuItem => !!x)}
      onClose={menu.close}
    />
  )
}

function EventRow({ ev, stats, upcoming = false, organizer, level, g = ev.sex }: { ev: HBEvent; stats?: EventStats; upcoming?: boolean; organizer?: string; level?: Level; g?: Gender }) {
  const d = new Date(ev.date + 'T00:00:00')
  const today = upcoming && inDays(ev.date) === 'aujourd’hui'
  // Match ajouté depuis une rencontre : qui du staff y va (« Toi et Stef y allez »).
  const going = ev.rencontreId ? staffGoingLabel(goingStaff(ev, teamMembersOf), currentUserId(), (u) => staffName(ev, u)) : ''
  // Ordinateur : événement ouvert dans le panneau de droite.
  const on = useSelected('/evenements') === ev.id
  const menu = useRowMenu()
  const [duplicating, setDuplicating] = useState(false)
  // Ordinateur, un événement déjà ouvert à droite : on passe à un autre en gardant l'onglet choisi (Classement, Vidéo).
  const { search } = useLocation()
  const keep = new URLSearchParams(search).get('onglet')
  const tabQuery = keep && EVENT_TABS.some((t) => t === keep) ? `?onglet=${keep}` : ''
  return (
    <>
    <Link
      to={`/evenements/${ev.id}${tabQuery}`}
      data-md={ev.id}
      aria-current={on || undefined}
      className={`card relative flex items-center gap-3 overflow-hidden p-3 outline-none hover:border-accent focus-visible:border-accent ${MENU_ROW} ${today ? 'border-accent/70' : ''} ${selectedCls(on)}`}
      {...menu.bind}
    >
      <LevelStripe level={level} />
      <div className={`w-11 shrink-0 rounded-md py-1 text-center leading-tight ${upcoming ? 'bg-accent/15' : 'bg-panel-2'}`}>
        <div className="text-[9px] font-bold text-muted uppercase">{d.toLocaleDateString('fr-FR', { weekday: 'short' })}</div>
        <div className={`text-base font-extrabold ${upcoming ? 'text-accent' : ''}`}>{d.getDate()}</div>
        <div className="text-[9px] text-muted">{d.toLocaleDateString('fr-FR', { month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: '2-digit' }) })}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-sm font-bold">
          {ev.name}
          {ev.archived && <span className="ml-1.5 rounded bg-panel-2 px-1 py-px align-middle text-[9px] text-muted">ARCHIVÉ</span>}
          <ProposedBadge row={ev} className="ml-1.5" />
        </div>
        <div className="truncate text-[11px] text-muted">
          <ModeBadge mode={ev.mode} className="mr-1.5 align-[1px]" />
          {typeLabel(ev.type)}
          {ev.place ? ` · ${ev.place}` : ''}
        </div>
        {organizer && <div className="truncate text-[10px] text-muted">Organisé par : {organizer}</div>}
        {going && (
          <div className="flex min-w-0 items-center gap-1 text-[11px] text-muted">
            <Icon name="users" className="h-3 w-3 shrink-0" />
            <span className="truncate">{going}</span>
          </div>
        )}
        {upcoming && (
          <div className="text-[11px] font-bold text-accent">
            {inDays(ev.date)}
            {ev.rencontreId && ev.time ? ` · ${ev.time}` : ''}
          </div>
        )}
      </div>
      <div className="shrink-0 text-right text-[11px] text-muted">
        {/* Avant l'événement : les convoqués ; dès qu'il y a des avis : joueurs notés et nombre d'avis. */}
        {stats ? (
          <>
            <div>
              <b className="text-fg">{stats.players.size}</b> {accord('joueur', g, stats.players.size)}
            </div>
            <div>
              <b className="text-fg">{stats.avis}</b> avis
            </div>
          </>
        ) : (
          (ev.playerIds ?? []).length > 0 && (
            <div>
              <b className="text-fg">{(ev.playerIds ?? []).length}</b> {accord('convoqué', g, (ev.playerIds ?? []).length)}
            </div>
          )
        )}
      </div>
      <MenuButton onOpen={menu.open} open={!!menu.anchor} inLink label={`Actions pour « ${ev.name} »`} className="-mr-1.5" />
    </Link>
    <EventMenu ev={ev} menu={menu} onDuplicate={() => setDuplicating(true)} />
    {duplicating && <DuplicateEvent ev={ev} onClose={() => setDuplicating(false)} />}
    </>
  )
}

/**
 * Pastille du mode d'un événement (src/eventMode.ts) : « En direct » (point plein) ou « À revoir » (▶) ; rien sur place.
 */
function ModeBadge({ mode, className = '' }: { mode?: EventMode; className?: string }) {
  const label = modeBadge(mode)
  if (!label) return null
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-marque-douce px-1.5 py-px text-[9.5px] font-extrabold tracking-wide whitespace-nowrap text-marque-forte uppercase ${className}`}>
      {mode === 'direct' ? <i className="inline-block h-1.5 w-1.5 rounded-full bg-current" aria-hidden /> : <Icon name="play" className="h-2.5 w-2.5" filled />}
      {label}
    </span>
  )
}

export function EventDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const role = useRole()
  const teams = useTeams() ?? []
  const units = useUnits()
  // Niveau de l'événement (organisateur, sinon type de stage) : bande et mot du niveau en haut de la page (maquette 13).
  const levels = useLevels()
  const per = usePerimeter()
  // « Ajouter des joueurs », « Modifier » depuis le menu d'une ligne de la liste : ?ajout=1, ?modifier=1 (comme les groupes).
  const [params, setParams] = useSearchParams()
  const loc = useLocation()
  // Onglet dans l'adresse (?onglet=classement, ?onglet=video ; Joueurs par défaut) : « Retour » depuis une fiche ouverte
  // ici ramène sur le même onglet, et un lien vers la vidéo d'un événement ouvre directement l'onglet Vidéo.
  const tab: EventTab = EVENT_TABS.find((t) => t === params.get('onglet')) ?? 'joueurs'
  const setTab = (t: EventTab) => {
    if (t === tab) return
    const next = new URLSearchParams(params)
    if (t === 'joueurs') next.delete('onglet')
    else next.set('onglet', t)
    setParams(next, { replace: true, state: loc.state })
  }
  // Infos secondaires (organisateur, avis donnés par, participants, création) : repliées, dépliées pendant la session.
  const [infos, setInfos] = useSessionState('nextar.evenement.infos', false)
  const [adding, setAdding] = useState(params.has('ajout'))
  // « Modifier » : fenêtre par-dessus la page (ouverte aussi par ?modifier=1, une fois le paramètre retiré de l'adresse).
  const [editing, setEditing] = useState(false)
  const [duplicating, setDuplicating] = useState(false)
  // « Coller un tableau de mesures » (src/components/ImportMesures.tsx) : joueurs recherchés parmi ceux de l'événement.
  const [pasting, setPasting] = useState(false)
  // « Infos de l'événement » (création, dernière modification) : fenêtre ouverte depuis le ⋮ (31/10).
  const [stampOpen, setStampOpen] = useState(false)
  // Après Supprimer : l'écran d'origine, par l'historique (même état) ; entrée directe : la liste.
  const leave = useBack('/evenements', 'ÉVÉNEMENTS')
  // « Modifier » choisi depuis un autre écran (menu d'une ligne de la liste) : Enregistrer ou Annuler y ramène.
  const origin = useOrigin()
  const editOutside = useRef(params.has('modifier'))
  useEffect(() => {
    const add = params.has('ajout')
    const edit = params.has('modifier')
    if (!add && !edit) return
    setAdding(add)
    setEditing(edit)
    if (edit) editOutside.current = true
    const next = new URLSearchParams(params)
    next.delete('ajout')
    next.delete('modifier')
    setParams(next, { replace: true })
  }, [id, params, setParams])
  // « Retirer des joueurs » : les croix n'apparaissent qu'en mode retrait (sinon, l'étoile pour suivre).
  const [removing, setRemoving] = useState(false)
  const [importing, setImporting] = useState(false)
  // Feuille de match FFHB : handball seulement ; une feuille déjà importée reste affichée.
  const sheets = useSportHas('feuilleMatchFFHB')
  // Liste des joueurs : toujours par poste, et par nom dans chaque poste (31/10 : plus de choix du tri ; même ordre pour la
  // notation et la fiche ouverte d'ici). Filtres (fenêtre « Filtres » de la barre) : un poste, masquer ceux que j'ai notés,
  // partagés avec la notation : elle ne propose que les joueurs affichés ici.
  const { pos: posFilter, setPos: setPosFilter, hideNoted, setHideNoted } = useRosterFilter(id)
  // Couverture de l'équipe d'observateurs (supabase/041) : filtre de la liste (gardé pendant la session) ;
  // événement réparti en équipes : liste par équipe et poste (par défaut), par équipe et numéro, ou par poste.
  const [cover, setCover] = useSessionState<CoverageFilter>(`nextar.couverture.${id}`, 'tous')
  const [groupBy, setGroupBy] = useRosterGroup(id)
  // « Répartir par équipe » (⋮, ou la ligne de résumé sous la liste) : fenêtre de la répartition d'un tournoi.
  const [splitOpen, setSplitOpen] = useState(false)
  const panel = usePanel()
  // Ordinateur : boutons en barre d'actions compacte ; et liste des joueurs à gauche, avis du joueur choisi à droite
  // (dans le panneau, qui passe alors en pleine largeur ; sur téléphone, les avis se déplient sous la ligne).
  const bar = useMedia(MQ.side)
  const [boxRef, boxW] = useWidth<HTMLDivElement>()
  const duo = bar && (!!panel || boxW >= 680)
  // Joueur dont les avis sont ouverts (un seul à la fois). Téléphone : dépliés sous sa ligne, retenus pendant la session.
  // Ordinateur : dans l'adresse (?avis=<id>) : le retour du navigateur les ferme, et revenir d'une fiche les retrouve.
  const [avis, setAvis] = useSessionState<{ ev?: string; pid: string } | null>('nextar.evenement.avis', null)
  const urlAvis = params.get('avis')
  const openAvis = duo ? urlAvis : avis && avis.ev === id ? avis.pid : null
  function showAvis(pid: string | null) {
    if (!duo) return setAvis(pid ? { ev: id, pid } : null)
    const state = (loc.state ?? {}) as Record<string, unknown>
    // Fermer des avis ouverts ici : retour à l'entrée d'avant (liste des événements, à sa position).
    if (!pid && state.avis) return void nav(-1)
    const next = new URLSearchParams(params)
    if (pid) next.set('avis', pid)
    else next.delete('avis')
    // Premiers avis ouverts : nouvelle entrée d'historique ; d'un joueur à l'autre, on remplace.
    if (pid && !urlAvis) setParams(next, { state: { ...state, avis: true } })
    else setParams(next, { replace: true, state })
  }
  const toggleAvis = (pid: string) => showAvis(openAvis === pid ? null : pid)
  // « Comparer » : cases à cocher sur les joueurs (liste et classement), deux à comparer.
  const pick = useComparePick()
  // Joueurs en Liste (lignes) ou en Mosaïque (vignettes, src/components/EventMosaic.tsx), retenu sur l'appareil.
  const [view, setView] = useEventView()
  // « Les gauchers de l'événement X » (Demander, src/components/AskAction.tsx) : la liste ne montre que ces joueurs.
  const askFilter = useAskListFilter('evenement', id)
  const data = useLiveQuery(async () => {
    const ev = await db.events.get(id!)
    const evals = alive(await db.evaluations.where('eventId').equals(id!).toArray())
    const ids = [...new Set([...(ev?.playerIds ?? []), ...evals.map((e) => e.playerId)])]
    const got = (await db.players.bulkGet(ids)).filter((p): p is Player => !!p)
    const players = alive(got)
    // Joueurs de la liste absents de l'appareil : hors du périmètre du compte (supabase/046), comptés sans leur nom.
    const onDevice = new Set(got.map((p) => p.id))
    const hidden = (ev?.playerIds ?? []).filter((pid) => !onDevice.has(pid))
    // Critères (libellés à jour) pour détailler les notes des avis.
    const criteria = alive(await db.criteria.orderBy('order').toArray())
    // Repérage (supabase/041) : « vu » de l'équipe ; « à revoir » repérés ici (origine) ou qui visent cet événement.
    const seen = alive(await db.seen.where('eventId').equals(id!).toArray())
    const rewatch = alive(await db.rewatch.toArray()).filter((r) => r.originEventId === id || r.events?.includes(id!))
    const known = new Set(players.map((p) => p.id))
    const extra = alive((await db.players.bulkGet([...new Set(rewatch.map((r) => r.playerId))].filter((x) => !known.has(x)))).filter((p): p is Player => !!p))
    const origins = (await db.events.bulkGet([...new Set(rewatch.map((r) => r.originEventId).filter((x): x is string => !!x))])).filter((e): e is HBEvent => !!e)
    // Vidéos de l'événement (même filtre que la section Vidéos) : nombre affiché sur l'onglet Vidéo.
    const nVideos = (await db.videos.where('targetId').equals(id!).toArray()).filter((v) => !v.deleted && v.targetKind === 'event' && v.url).length
    return { ev, evals, players, criteria, seen, rewatch, extra, origins, hidden, nVideos }
  }, [id])

  // Retour d'une fiche ouverte depuis la liste : même position qu'avant.
  useRestoreScroll(`evenement.${id}`, !!data)
  // « Donner un objectif au groupe » (⋮ du titre ; src/components/GroupObjectives.tsx) : les joueurs de la liste (par nom),
  // ou la sélection en cours ; l'événement est relié d'office à chaque copie. « Objectifs donnés » : onglet Joueurs.
  const selRef = useRef<(() => readonly string[]) | null>(null)
  const giftPlayers = useMemo(() => {
    if (!data?.ev) return []
    const m = new Map(data.players.map((p) => [p.id, p]))
    return sortRoster((data.ev.playerIds ?? []).map((pid) => m.get(pid)).filter((p): p is Player => !!p), 'nom')
  }, [data])
  const give = useGiveObjective({
    players: giftPlayers,
    from: { kind: 'evenement', id: id ?? '', name: data?.ev?.name ?? '' },
    event: data?.ev ? { id: data.ev.id, name: data.ev.name, date: data.ev.date } : undefined,
    gender: setGender(data?.ev?.sex, giftPlayers),
    selected: () => selRef.current?.() ?? [],
  })

  // Avis affichés à côté de la liste des joueurs : le panneau prend toute la largeur (liste des événements masquée),
  // joueurs sur un tiers, avis sur deux tiers. Échap ferme les avis (la liste revient) ; ↑ ↓ changent de joueur.
  const avisShown = duo && tab === 'joueurs' && !adding && !!openAvis && !!data?.players.some((p) => p.id === openAvis)
  const setFocus = panel?.setFocus
  useEffect(() => {
    if (!setFocus) return
    setFocus(avisShown)
    return () => {
      setFocus(false)
    }
  }, [setFocus, avisShown])
  // Joueurs dont on peut lire les avis, dans l'ordre affiché (rempli au rendu).
  const avisOrder = useRef<string[]>([])
  const avisKeys = useRef({ openAvis, showAvis })
  avisKeys.current = { openAvis, showAvis }
  useEffect(() => {
    if (!avisShown) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      if (document.querySelector('[aria-modal="true"], .fixed.inset-0')) return
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return
      const { openAvis: cur, showAvis: go } = avisKeys.current
      if (e.key === 'Escape') {
        e.preventDefault()
        go(null)
        return
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (t === document.body || t === document.documentElement || !!t.closest('[data-avis-nav]'))) {
        e.preventDefault()
        const order = avisOrder.current
        const next = order[order.indexOf(cur ?? '') + (e.key === 'ArrowDown' ? 1 : -1)]
        if (!next) return
        go(next)
        // La ligne du joueur reste visible dans la liste.
        requestAnimationFrame(() => {
          document.querySelector(`[data-avis-row="${CSS.escape(next)}"]`)?.scrollIntoView({ block: 'nearest' })
        })
      }
    }
    // Capture : avant le panneau, qui sinon fermerait l'événement (Échap) ou parcourrait la liste masquée (↑ ↓).
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
    }
  }, [avisShown])

  // Match importé d'une feuille avant la répartition en équipes : l'organisateur ou un participant qui l'ouvre
  // range une fois (par appareil) les joueurs dans les deux équipes de la feuille. Retirer ces équipes ensuite ne les
  // fait pas revenir ; « Reprendre les deux équipes de la feuille de match » reste dans la répartition.
  const autoEv = data?.ev
  const autoEdit = !!autoEv && (can.editEvent(role, autoEv) || can.contributeEvent(role, autoEv))
  useEffect(() => {
    if (!autoEv || !autoEdit || !autoEv.matchSheet || autoEv.tournament || autoEv.deleted) return
    if (!sheetPlayersWithoutTeam(undefined, autoEv.matchSheet, autoEv.playerIds ?? [])) return
    const k = `nextar.equipesFeuille.${autoEv.id}`
    try {
      if (localStorage.getItem(k)) return
      localStorage.setItem(k, '1')
    } catch {
      return
    }
    void saveTournament(autoEv, (t) => (t.teams.length ? t : teamsFromSheet(t, autoEv.matchSheet!, autoEv.playerIds ?? [])))
  }, [autoEv, autoEdit])

  if (!data) return <div className="py-20 text-center text-sm text-muted">Chargement…</div>
  const { ev, evals, players, criteria, seen, rewatch, extra, origins, hidden, nVideos } = data
  if (!ev || ev.deleted) return <div className="py-20 text-center text-sm text-muted">Événement introuvable.</div>

  const byId = new Map(players.map((p) => [p.id, p]))
  // Mes avis sur cet événement : ✓ dans la liste, filtre « Masquer ceux que j'ai notés ».
  const notedByMe = new Set(evals.filter(isMine).map((e) => e.playerId))
  const roster = sortRoster(
    (ev.playerIds ?? []).map((pid) => byId.get(pid)).filter((p): p is Player => !!p),
    'nom',
  )
  const shownRoster = filterRoster(roster, { pos: posFilter, hideNoted }, notedByMe)
  // Accord au genre (src/gender.ts) : sexe déclaré de l'événement, sinon déduit de la liste (toutes des filles → féminin).
  const eg = setGender(ev.sex, roster)
  const ew = w(eg)
  // Couverture de l'équipe : vu (« vu » ou avis), noté, à revoir (repéré ici). Uniquement des marques positives.
  const sight = sightings(seen, evals)
  const notedSet = new Set(evals.map((e) => e.playerId))
  const rewatchFrom = new Map<string, Rewatch[]>()
  for (const r of rewatch) if (r.originEventId === ev.id) rewatchFrom.set(r.playerId, [...(rewatchFrom.get(r.playerId) ?? []), r])
  const isSeen = (p: Player) => (sight.get(p.id) ?? []).length > 0
  const coverOk = (p: Player) =>
    cover === 'pasvus' ? !isSeen(p) : cover === 'vus' ? isSeen(p) : cover === 'notes' ? notedSet.has(p.id) : cover === 'arevoir' ? rewatchFrom.has(p.id) : true
  const askIds = askFilter ? new Set(askFilter.ids) : null
  // Avant la barre « Demander » (ses filtres : RosterQueryBar, au rendu de la liste).
  const listed = shownRoster.filter((p) => coverOk(p) && (!askIds || askIds.has(p.id)))
  // Tournoi réparti : équipes, mes équipes et leur progression.
  const tTeams = tournamentTeams(ev)
  const byTeam = tTeams.length > 0 && groupBy !== 'poste'
  const teamName = (pid: string) => tTeams.find((t) => t.id === teamOf(ev, pid))?.name
  const nameOf = (uid: string) => personName(uid, ev, teams)
  // Titres de poste, sauf si aucun joueur n'a de poste (un seul titre « Sans poste » n'apporterait rien).
  const withHeadings = roster.some((p) => p.position)
  const nNotedInRoster = roster.filter((p) => notedByMe.has(p.id)).length
  // Joueurs notés sur l'événement sans être dans la liste (ex. avis d'un observateur).
  const inRoster = new Set(ev.playerIds ?? [])
  const offList = players.filter((p) => !inRoster.has(p.id) && evals.some((e) => e.playerId === p.id))
  const observers = [...new Set(evals.map((e) => e.observer))].sort()
  // Hors liste : avis en attente (à décider) et joueurs dont aucun avis n'attend (à ajouter, ou anciens).
  const pendingOff = evals.filter((e) => e.review === 'pending' && offList.some((p) => p.id === e.playerId))
  const settled = offList.filter((p) => !pendingOff.some((e) => e.playerId === p.id) && evals.some((e) => e.playerId === p.id && counts(e)))
  const manage = can.editEvent(role, ev)
  const organizerName = organizerLabel(ev, units)
  const level = eventLevelOrStage(ev, units, levels)
  // Vu seulement grâce à mes joueurs (048, règle (d) : organisateur hors de mes territoires, ni créateur ni participant) :
  // lecture seule, mention discrète sous « Organisé par ».
  const viaMyPlayers = per
    ? seenThroughMyPlayers(ev, { per, userId: currentUserId(), units, participant: (x) => isParticipant(x), player: (pid) => byId.get(pid) })
    : 0
  // Participant (supabase/024) : ajoute des joueurs, retire les siens, co-organise les avis hors liste.
  const contribute = can.contributeEvent(role, ev)
  const who = (uid?: string) => (uid ? (ev.names?.[uid] ?? (uid === ev.createdBy ? ev.createdByName : undefined)) : undefined)
  const addedByOf = (pid: string) => who(ev.addedBy?.[pid] ?? ev.createdBy)

  async function setRoster(ids: string[]) {
    // « Ajouté par » des nouveaux joueurs : posé ici pour l'affichage ; le serveur le refait (024).
    const me = currentUserId()
    const added = ids.filter((id) => !(ev!.playerIds ?? []).includes(id))
    await save<HBEvent>('events', {
      ...ev!,
      playerIds: ids,
      ...(me && added.length && { addedBy: { ...ev!.addedBy, ...Object.fromEntries(added.map((id) => [id, me])) } }),
    })
  }

  const canAdd = manage || contribute
  const addButton = (cls: string, label = `+ Ajouter des ${ew.joueurs}`) => (
    <button className={cls} onClick={() => setAdding(true)}>
      {label}
    </button>
  )
  // Répartition par équipe : tournoi, événement déjà réparti ou match importé d'une feuille (lecture pour tous, réglage
  // pour l'organisateur et les participants).
  const showSplit = ev.type === 'tournoi' || tTeams.length > 0 || !!ev.matchSheet
  const canRemove = roster.some((p) => can.removeFromEvent(role, ev, p.id))
  // Actions de la liste des joueurs, en tête du ⋮ du titre (31/10) : la page garde « Évaluer » et la liste.
  const toPlayers = () => setTab('joueurs')
  const listActions = ([
    canAdd && !adding && { label: `Ajouter des ${ew.joueurs}`, icon: 'userPlus', hint: `par groupe ou ${ew.un} par ${ew.un}`, onSelect: () => (toPlayers(), setAdding(true)) },
    roster.length > 1 && !removing && { label: pick.on ? 'Arrêter de comparer' : 'Comparer', icon: 'target', onSelect: () => pick.setOn(!pick.on) },
    canRemove && !pick.on && !removing && { label: `Retirer des ${ew.joueurs}`, icon: 'close', onSelect: () => (toPlayers(), setAdding(false), setRemoving(true)) },
    // Résultats de tests notés sur papier, mis en tableau par l'IA du préparateur : collés ici, validés, enregistrés.
    can.editMeasurements(role) && roster.length > 0 && { label: 'Coller un tableau de mesures', icon: 'ruler', hint: 'résultats de tests (IA, tableur, CSV)', onSelect: () => setPasting(true) },
    showSplit && { label: 'Répartir par équipe', icon: 'users', hint: 'observateurs par équipe (tournoi)', onSelect: () => setSplitOpen(true) },
    !removing && !pick.on && give.item && { ...give.item, onSelect: () => (toPlayers(), setAdding(false), (give.item as MenuItem).onSelect()) },
  ] as (MenuItem | false)[]).filter((x): x is MenuItem => !!x)
  // Un trait entre ces actions et celles de l'événement (Modifier, Dupliquer…).
  const afterListActions = (items: (MenuItem | false | undefined | null)[]) => {
    const rest = items.filter((x): x is MenuItem => !!x)
    if (listActions.length && rest[0]) rest[0] = { ...rest[0], separated: true }
    return [...listActions, ...rest]
  }
  const split = showSplit ? tournamentSummary(ev, roster, sight, eg) : null
  // Mosaïque choisie : pas pendant un retrait ou une comparaison (cases et croix sont sur les lignes de la liste).
  const mosaic = view === 'mosaique' && !removing && !pick.on

  // Couverture de l'équipe (ligne de chiffres sous la barre, pastilles « Où j'en suis » de la fenêtre « Filtres »).
  const nSeen = roster.filter(isSeen).length
  const nNoted = roster.filter((p) => notedSet.has(p.id)).length
  const nRewatch = roster.filter((p) => rewatchFrom.has(p.id)).length
  const coverCounts: Record<string, number> = { pasvus: roster.length - nSeen, vus: nSeen, notes: nNoted, arevoir: nRewatch }
  const coverLabels = coverageLabels(eg)
  const positions = rosterPositions(roster)
  const posLabel = positions.find((x) => x.id === posFilter)?.label
  const notedLabel = `${ew.ceux} que j’ai ${accord('noté', eg, 2)}`
  // Filtres de la page dans la fenêtre « Filtres » de la barre, avant ceux de la liste Joueurs : où j'en suis (un seul à la
  // fois, comme avant), postes (un seul : partagé avec la notation), rangement d'un tournoi réparti. Posés : une pastille.
  const ownFilters: OwnFilters = {
    panel: (
      <>
        <ChoicePills<CoverageFilter>
          k="evt-cover evt-hide"
          label="Où j’en suis"
          allLabel={ew.Tous}
          total={roster.length}
          value={cover === 'tous' ? [] : [cover]}
          options={coverLabels.map(([value, label]) => ({ value, label }))}
          counts={coverCounts}
          onChange={(vs) => setCover(vs.find((v) => v !== cover) ?? 'tous')}
          extra={
            (nNotedInRoster > 0 || hideNoted) && (
              <button type="button" aria-pressed={hideNoted} className={pillClass(hideNoted)} onClick={() => setHideNoted(!hideNoted)}>
                Masquer {notedLabel}
                <span className="ml-1 text-[10px] font-normal tabular-nums opacity-75">{nNotedInRoster}</span>
              </button>
            )
          }
        />
        {positions.length > 1 && (
          <ChoicePills<Position>
            k="evt-pos"
            label="Postes"
            total={roster.length}
            value={posFilter ? [posFilter] : []}
            options={positions.map((x) => ({ value: x.id, label: x.label, short: courtTag(x.id) }))}
            counts={Object.fromEntries(positions.map((x) => [x.id, x.n]))}
            onChange={(vs) => setPosFilter(vs.find((v) => v !== posFilter) ?? '')}
          />
        )}
        {tTeams.length > 0 && (
          <FilterField label="Ranger la liste" k="evt-group">
            <div role="radiogroup" aria-label="Ranger la liste" className="flex flex-wrap gap-1.5">
              {ROSTER_GROUPS.map(({ value: v, label }) => (
                <button key={v} type="button" role="radio" aria-checked={groupBy === v} className={pillClass(groupBy === v)} onClick={() => setGroupBy(v)}>
                  {label}
                </button>
              ))}
            </div>
          </FilterField>
        )}
      </>
    ),
    chips: [
      ...(cover !== 'tous' ? [{ key: 'evt-cover', label: coverLabels.find(([v]) => v === cover)?.[1] ?? '', onRemove: () => setCover('tous') }] : []),
      ...(hideNoted ? [{ key: 'evt-hide', label: `Sans ${notedLabel}`, onRemove: () => setHideNoted(false) }] : []),
      ...(posFilter ? [{ key: 'evt-pos', label: posLabel ?? courtTag(posFilter), onRemove: () => setPosFilter('') }] : []),
    ],
    onReset: () => {
      setCover('tous')
      setHideNoted(false)
      setPosFilter('')
    },
    // Dans la fenêtre : les joueurs que la page affichera (ses filtres et ceux de la barre).
    count: (f) => {
      const ids = new Set(f.map((p) => p.id))
      return listed.filter((p) => ids.has(p.id)).length
    },
  }
  // Feuille de match : importée depuis le formulaire « Modifier », ou depuis l'onglet Vidéo tant qu'il n'y en a pas.
  const importSheet = !ev.matchSheet && manage && sheets && (
    <button
      type="button"
      className="btn-ghost w-full py-1.5 text-xs"
      onClick={() => {
        setEditing(false)
        setImporting(true)
      }}
    >
      + Importer une feuille de match (PDF)
    </button>
  )

  // Onglets : Joueurs, Classement, Vidéo (vidéos et feuille de match). Tout le monde peut ajouter une vidéo : l'onglet
  // Vidéo est toujours là ; son nombre de vidéos, ou un point discret s'il n'y a qu'une feuille de match.
  const tabs = (cls = '') => (
    <CapsuleTabs
      label="Contenu de l’événement"
      value={tab}
      onChange={setTab}
      compact={bar}
      className={cls}
      items={[
        { value: 'joueurs', label: `${ew.Joueurs} (${roster.length})` },
        { value: 'classement', label: 'Classement' },
        {
          value: 'video',
          label: (
            <>
              {nVideos ? `Vidéo (${nVideos})` : 'Vidéo'}
              {!nVideos && ev.matchSheet && (
                <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle" title="Feuille de match importée" />
              )}
            </>
          ),
        },
      ]}
    />
  )
  // Liste affichée : après les filtres de la page, ceux de la barre « Demander » (`inBar` : null tant qu'elle se prépare).
  const sectionsFor = (displayed: Player[]) =>
    byTeam ? teamSections(displayed, ev, sight, nameOf, groupBy === 'equipe-poste' && withHeadings, eg) : rosterSections(displayed, withHeadings)
  // Joueur dont les avis sont affichés dans la colonne de droite (mode « duo »).
  const avisPlayer = avisShown ? players.find((p) => p.id === openAvis) : undefined
  // ↑ ↓ : joueurs de la liste affichée puis hors liste, ceux qui ont des avis (liste affichée : reprise au rendu de la liste).
  const withAvis = new Set(evals.map((e) => e.playerId))
  const setAvisOrder = (sections: RosterSection[]) => {
    avisOrder.current = [...sections.flatMap((sec) => sec.players), ...settled].map((p) => p.id).filter((pid) => withAvis.has(pid))
  }
  setAvisOrder([])

  // Fin de « Modifier » (fenêtre) : Enregistrer, Annuler ou ✕. Ouvert depuis un autre écran (menu d'une ligne de la
  // liste) : retour à cet écran, une fois l'entrée d'historique de la fenêtre retirée.
  function doneEditing() {
    setEditing(false)
    if (editOutside.current && origin.known) afterWindow(origin.go)
    editOutside.current = false
  }

  // Retirer un joueur depuis le menu de sa ligne : toujours après confirmation.
  async function removeOne(p: Player) {
    const n = evals.filter((e) => e.playerId === p.id).length
    const msg = `Retirer ${p.lastName.toUpperCase()} ${p.firstName} de « ${ev!.name} » ? ${n ? `Ses ${n > 1 ? `${n} avis` : 'avis'} sur cet événement ${n > 1 ? 'sont conservés' : 'est conservé'}.` : 'Sa fiche n’est pas touchée.'}`
    if (await ask(msg, { ok: 'Retirer', focusCancel: true })) await setRoster((ev!.playerIds ?? []).filter((x) => x !== p.id))
  }

  const stamp = stampOf(ev)
  return (
    <PlayerMenuScope.Provider value={{ pick, eventId: ev.id }}>
    <div ref={boxRef} className="flex flex-col gap-4">
      {/* Ordinateur : fermer le panneau ; sinon pas de rangée (le ⋮ est au bout du nom, comme la fiche joueur, 31/10). */}
      <PageHeader
        back={
          // Avis ouverts en pleine largeur : Échap (ou « avis » sur la ligne du joueur) les referme ; plus de « ← » (26/10).
          avisPlayer && panel ? null : panel ? (
            <PanelClose />
          ) : (
            <BackButton fallback="/evenements" label="ÉVÉNEMENTS" />
          )
        }
      />
      {editing && (
        <FormWindow title="Modifier l’événement" onClose={doneEditing}>
          <NewEventForm key={ev.id} event={ev} onDone={doneEditing} extra={importSheet} />
        </FormWindow>
      )}
      {duplicating && <DuplicateEvent ev={ev} onClose={() => setDuplicating(false)} />}
      {pasting && <ImportMesures scope={{ kind: 'evenement', id: ev.id, name: ev.name, players: roster, nums: eventNumbers(ev) }} onClose={() => setPasting(false)} />}
      {stampOpen && stamp && <StampWindow stamp={stamp} title="Infos de l’événement" onClose={() => setStampOpen(false)} />}
        <div>
          {ev.archived && <div className="mb-1 w-fit rounded bg-panel-2 px-1.5 py-0.5 text-[10px] font-bold text-muted">ARCHIVÉ</div>}
          {/* Bloc du titre : bande du niveau à gauche (petit retrait) et le niveau écrit au-dessus du nom, dans sa couleur
              (maquette 13, endroit 4) ; club ou sans niveau : rien. */}
          <div className={level ? 'relative pl-3.5' : undefined}>
          <LevelStripe level={level} className="rounded-full" />
          <LevelTag level={level} />
          {/* Le nom, et au bout de la rangée le ⋮ (actions de l'événement, Supprimer en dernier, avec confirmation) ; pas de
              suivi pour les événements. */}
          <div className="flex items-start justify-between gap-2">
            <h1 className="min-w-0 text-lg font-extrabold">{ev.name}</h1>
            <div className="flex shrink-0 items-center gap-1">
              <HeaderMenu
                title={ev.name}
                subtitle={[typeLabel(ev.type), fmtDate(ev.date), ev.place].filter(Boolean).join(' · ')}
                items={afterListActions([
                  manage && !editing && { label: 'Modifier', icon: 'pencil', onSelect: () => setEditing(true) },
                  // Copie à compléter (« Dupliquer l'événement ») : rien n'est écrit avant « Créer ».
                  can.manageEvents(role) && { label: 'Dupliquer…', icon: 'list', hint: 'choisir ce qui est copié', onSelect: () => setDuplicating(true) },
                  // Archiver : retiré des listes (Évaluer, événements), avis conservés.
                  manage && { label: ev.archived ? 'Désarchiver' : 'Archiver', icon: 'archive', hint: ev.archived ? undefined : 'avis conservés', onSelect: () => void toggleArchiveEvent(ev) },
                  { label: 'Copier le lien', icon: 'copy', onSelect: () => copyLink(`/evenements/${ev.id}`) },
                  // Fichier .ics fait sur l'appareil (src/agenda.ts) : jour, heure, lieu, nombre de jeunes ; jamais leurs noms.
                  /^\d{4}-\d{2}-\d{2}$/.test(ev.date) && { label: 'Ajouter à mon agenda', icon: 'calendar', hint: 'fichier pour ton agenda', onSelect: () => void eventToAgenda(ev) },
                  // Créé par…, modifié par… : plus dans « Infos » (31/10), ici seulement s'il y a quelque chose à dire.
                  stamp && { label: 'Infos de l’événement', icon: 'clock', hint: 'création, dernière modification', onSelect: () => setStampOpen(true) },
                  manage && {
                    label: 'Supprimer',
                    icon: 'trash',
                    danger: true,
                    onSelect: async () => {
                      if (await deleteEvent(ev, role)) leave.exit()
                    },
                  },
                ])}
              />
            </div>
          </div>
          <div className="text-xs text-muted">
            <ModeBadge mode={ev.mode} className="mr-1.5 align-[1px]" />
            {typeLabel(ev.type)} · {fmtDate(ev.date)}
            {ev.time ? ` · ${ev.time}` : ''}
            {ev.place ? ` · ${ev.place}` : ''}
          </div>
          {/* Match ajouté depuis une rencontre : compétition et niveau, « Itinéraire » (coordonnées de la salle seulement). */}
          {ev.rencontre && (
            <div className="text-[11px] text-muted" data-testid="rencontre-evenement">
              {fixtureHeading(ev.rencontre)}
              {Number.isFinite(ev.rencontre.lat) && Number.isFinite(ev.rencontre.lng) && (
                <>
                  {' · '}
                  <a href={itineraryUrl(ev.rencontre.lat, ev.rencontre.lng)} target="_blank" rel="noopener noreferrer" className="font-bold text-accent underline">
                    Itinéraire
                  </a>
                </>
              )}
            </div>
          )}
          </div>
          <ProposalBar table="events" row={ev} />
          {/* Push de la veille (src/components/VeillePrep.tsx) : pour l'organisateur, les participants et le staff, avant l'événement. */}
          {!ev.archived && ev.date >= new Date().toLocaleDateString('sv') && (ev.createdBy === currentUserId() || isParticipant(ev)) && <VeillePrep compact />}
          {/* Infos secondaires repliées en une ligne : l'entrée de l'événement va droit aux onglets. */}
          <button
            type="button"
            className="mt-1 flex max-w-full items-center gap-1 text-left text-[11px] text-muted hover:text-fg"
            aria-expanded={infos}
            onClick={() => setInfos(!infos)}
          >
            <span className="shrink-0 font-bold">Infos</span>
            {!infos && <span className="min-w-0 truncate">· {organizerName ? `Organisé par : ${organizerName}` : 'organisateur, participants'}</span>}
            <span className={`shrink-0 transition-transform ${infos ? 'rotate-90' : ''}`} aria-hidden>
              ›
            </span>
          </button>
          {infos && (
            <div className="mt-0.5 border-l-2 border-line pl-2" data-testid="infos-evenement">
              <div className="text-[11px] text-muted">{organizerName ? `Organisé par : ${organizerName}` : 'Organisateur non précisé'}</div>
              {observers.length > 0 && <div className="mt-1 text-[11px] text-muted">Avis donnés par : {observers.join(', ')}</div>}
              <Participants
                x={ev}
                teams={teams}
                who={who}
                onLeave={
                  contribute
                    ? async () => {
                        if (!(await ask(`Te retirer des participants de « ${ev.name} » ? Les ${ew.joueurs} que tu as ${accord('ajouté', eg, 2)} restent dans la liste.`, { ok: 'Me retirer' }))) return
                        const me = currentUserId()
                        await save<HBEvent>('events', { ...ev, editors: (ev.editors ?? []).filter((u) => u !== me) })
                      }
                    : undefined
                }
              />
            </div>
          )}
          {viaMyPlayers > 0 && (
            <div className="text-[11px] italic text-muted" data-testid="vu-par-mes-joueurs">
              Tu vois cet événement parce que {viaMyPlayers === 1 ? `1 de tes ${ew.joueurs} y est ${ew.inscrit}` : `${viaMyPlayers} de tes ${ew.joueurs} y sont ${ew.inscrits}`}
            </div>
          )}
        </div>

      {importing && (
        <Suspense fallback={null}>
          <MatchImport event={ev} onClose={() => setImporting(false)} />
        </Suspense>
      )}

      {/* Les onglets (ordinateur : à droite) ; plus de bouton « Évaluer » (31/10) : toucher une ligne ouvre déjà la notation de
          ce joueur ; les autres actions de la liste sont dans le ⋮. */}
      {bar ? (
        <div className="flex flex-wrap items-center gap-2">
          {tabs('ml-auto min-w-64 max-w-80 flex-1')}
        </div>
      ) : (
        tabs()
      )}

      {splitOpen && <TournamentWindow ev={ev} roster={roster} sight={sight} edit={manage || contribute} manage={manage} teams={teams} g={eg} onClose={() => setSplitOpen(false)} />}

      {/* Vidéo : vidéos, feuille de match (calage, moments, déroulé) et son import. Toujours monté, seulement masqué sur
          les autres onglets : le lecteur (VideoDock), le mode édition du séquençage et l'état des cartes (déroulé ouvert…)
          ne se ferment ni ne se rechargent en changeant d'onglet. */}
        <div role="tabpanel" data-testid="onglet-video" aria-hidden={tab !== 'video'} className={tab === 'video' ? 'flex flex-col gap-4' : 'hidden'}>
          <VideoSection
            kind="event"
            targetId={ev.id}
            sheet={ev.matchSheet ? { ms: ev.matchSheet, canEdit: can.calibrateMatch(role, { eventId: ev.id }) } : undefined}
            tools={
              ev.matchSheet
                ? (v, api) => (
                    <Suspense fallback={null}>
                      <MatchSyncTools eventId={ev.id} video={v} api={api} />
                    </Suspense>
                  )
                : undefined
            }
            bar={
              ev.matchSheet
                ? (v, api) => (
                    <Suspense fallback={null}>
                      <MatchTimeline eventId={ev.id} video={v} eventVideo api={api} />
                    </Suspense>
                  )
                : undefined
            }
          />
          {ev.matchSheet ? (
            <Suspense fallback={null}>
              <MatchSheetCard ev={ev} manage={manage} />
              <PlayerMarksCard ev={ev} />
            </Suspense>
          ) : (
            manage &&
            sheets && (
              <div className="card flex flex-col gap-2 p-4">
                <div className="section-title flex items-center gap-2">
                  <Icon name="list" className="h-3.5 w-3.5" />
                  Feuille de match
                </div>
                <p className="text-[11px] text-muted">
                  Feuille de match électronique FFHB (PDF lu sur l’appareil, jamais gardé) : score, {ew.joueurs} {accord('relié', eg, 2)} aux fiches et déroulé, à caler ensuite sur
                  la vidéo du match.
                </p>
                {importSheet}
              </div>
            )
          )}
        </div>

      {tab === 'video' ? null : tab === 'joueurs' ? (
        adding ? (
          <AddPlayers g={eg} current={ev.playerIds ?? []} onCancel={() => setAdding(false)} onAdd={async (ids) => (await setRoster([...(ev.playerIds ?? []), ...ids]), setAdding(false))} />
        ) : (
          // Deux colonnes seulement quand un joueur est choisi : sinon la liste (et « Notés hors liste ») prend toute la largeur.
          // Panneau en pleine largeur : joueurs sur un tiers (une colonne de cartes), avis sur deux tiers.
          <div
            className={avisPlayer ? 'grid items-start gap-4' : ''}
            style={avisPlayer ? { gridTemplateColumns: panel ? 'clamp(19rem, 33%, 34rem) minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)' } : undefined}
          >
          <div className={`flex flex-col gap-2 ${duo ? 'md-box' : ''}`}>
            {give.ui}
            {duo && !avisPlayer && !mosaic && (
              <p className="text-[11px] text-muted">
                {evals.length ? `Choisis « avis » sur la ligne d’${ew.unJoueur} : ses avis et son radar s’affichent à droite.` : 'Aucun avis pour l’instant sur cet événement.'}
              </p>
            )}
            <RewatchInEvent
              ev={ev}
              rows={rewatch.filter((r) => r.events?.includes(ev.id))}
              players={new Map([...players, ...extra].map((p) => [p.id, p]))}
              events={new Map(origins.map((e) => [e.id, e]))}
              sight={sight}
              canAdd={manage || contribute}
              g={eg}
              onAdd={(ids) => void setRoster([...(ev.playerIds ?? []), ...ids.filter((x) => !inRoster.has(x))])}
            />
            {offList.length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-amber-200">{accord('Noté', genderOf(offList), 2)} hors liste ({offList.length})</div>
                  {(manage || contribute) && settled.length > 0 && (
                    <button className="btn-ghost px-3 py-1 text-xs" onClick={() => void setRoster([...(ev.playerIds ?? []), ...settled.map((p) => p.id)])}>
                      Ajouter {settled.length > 1 ? `les ${settled.length}` : w(settled[0]?.sex).leJoueur} à la liste
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-muted">
                  {w(genderOf(offList)).Joueurs} {accord('repéré', genderOf(offList), 2)} sur place. Un avis en attente validé compte dans les moyennes et ajoute {w(genderOf(offList)).leJoueur} à la liste ; hors cadre, il est gardé
                  sans compter.
                </p>
                {/* Avis à valider : en grand, avec les boutons de décision. */}
                {pendingOff.length > 0 && (
                  <div className="cols mt-2 flex flex-col gap-2">
                    {pendingOff.map((e) => {
                      const p = offList.find((x) => x.id === e.playerId)!
                      return <AvisCard key={e.id} e={e} where={ev.name} role={role} player={p} dept={department(p)} event={ev} criteria={criteria} />
                    })}
                  </div>
                )}
                {/* Joueurs hors liste dont les avis ne sont pas en attente (anciens avis, organisateur…) : en bref. */}
                {settled.length > 0 && (
                  <div className="cols mt-2 flex flex-col gap-1 gap-x-6">
                    {settled.map((p) => (
                      <div key={p.id} data-avis-row={p.id} className={`flex flex-col gap-1 ${openAvis === p.id && !duo ? 'col-span-full' : ''}`}>
                        <div className={`flex items-center justify-between gap-2 rounded text-xs ${duo && openAvis === p.id ? 'bg-accent/10' : ''}`}>
                          <Link to={`/joueurs/${p.id}`} className="truncate">
                            <b>
                              {p.lastName.toUpperCase()} {p.firstName}
                            </b>
                            <span className="text-muted"> · {[p.birthDate?.slice(0, 4), p.club].filter(Boolean).join(' · ')}</span>
                          </Link>
                          <AvisToggle n={evals.filter((e) => e.playerId === p.id).length} open={openAvis === p.id} side={duo} onClick={() => toggleAvis(p.id)} />
                        </div>
                        {openAvis === p.id && !duo && <EventAvis player={p} evals={evals} criteria={criteria} event={ev} />}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <HiddenPlayers count={hidden.length} />
            {roster.length === 0 ? (
              // Liste vide : « + Ajouter des joueurs » reste à portée (pas seulement dans le ⋮).
              <>
                {!(offList.length || hidden.length) && (
                  <Empty>
                    {ew.AucunJoueur} dans la liste. {canAdd ? `Ajoute un groupe (club + année…) ou des ${ew.joueurs} ${ew.un} par ${ew.un}.` : ''}
                  </Empty>
                )}
                {canAdd && addButton('btn-soft')}
              </>
            ) : (
              <RosterQueryBar scope={`evenement.${ev.id}`} players={roster} own={ownFilters}>
                {(inBar) => {
                const displayed = inBar ? listed.filter((p) => inBar.has(p.id)) : listed
                const sections = sectionsFor(displayed)
                setAvisOrder(sections)
                return (
              <>
                {/* Une ligne de chiffres sous la barre (les filtres « où j'en suis » sont dans « Filtres ») ; à son bout, la bascule
                    Liste / Mosaïque (pas de seconde barre ; cachée en mode retrait ou comparaison, qui se font sur la liste). */}
                <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 text-xs text-muted" data-testid="bilan-evenement">
                  {displayed.length < roster.length && (
                    <>
                      <b className="text-fg">{displayed.length}</b> sur{' '}
                    </>
                  )}
                  <b className="text-fg">{roster.length}</b> {roster.length > 1 ? ew.joueurs : ew.joueur} · <b className="text-fg">{nSeen}</b> {accord('vu', eg, nSeen)} ·{' '}
                  <b className="text-fg">{nNoted}</b> {accord('noté', eg, nNoted)} · <b className="text-fg">{nRewatch}</b> à revoir
                </p>
                {!removing && !pick.on && <ViewSwitch value={view} onChange={setView} />}
                </div>
                {/* Tournoi réparti : le résumé de la répartition, qui l'ouvre ; rien sans équipe déclarée. */}
                {split && (
                  <button type="button" className="flex max-w-full items-baseline gap-1 self-start text-left text-[11px] text-muted hover:text-fg" onClick={() => setSplitOpen(true)}>
                    <Icon name="users" className="h-3 w-3 shrink-0 translate-y-0.5" />
                    <span className="min-w-0">
                      Répartition : {split} <span aria-hidden>›</span>
                    </span>
                  </button>
                )}
                {/* Mode retrait ou comparaison (lancé depuis le ⋮) : de quoi en sortir, au-dessus de la liste. */}
                {(removing || pick.on) && (
                  <div className="flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 py-1 pr-1 pl-3 text-xs" data-testid="mode-liste">
                    <b className="min-w-0 flex-1 leading-tight">{removing ? `Retirer des ${ew.joueurs}` : 'Comparer'}</b>
                    {removing && manage && roster.length > 1 && (
                      <button
                        className="shrink-0 px-1 text-[11px] font-bold text-muted underline"
                        onClick={async () => (await ask(`Retirer les ${pluralG(roster.length, eg)} de la liste ? Les avis déjà donnés sont conservés.`, { ok: 'Vider la liste' })) && void setRoster(hidden)}
                      >
                        Vider la liste
                      </button>
                    )}
                    <button className="btn-primary shrink-0 px-3 py-1 text-xs" onClick={() => (removing ? setRemoving(false) : pick.setOn(false))}>
                      {removing ? 'Terminé' : 'Annuler'}
                    </button>
                  </div>
                )}
                {askFilter && <AskFilterBanner kind="evenement" id={ev.id} f={askFilter} shown={displayed.length} />}
                {shownRoster.length === 0 && (
                  <Empty>{hideNoted ? `Tu as ${accord('noté', eg, 2)} ${ew.tousLesJoueurs} ${accord('affiché', eg, 2)}.` : `${ew.AucunJoueur} à ce poste.`}</Empty>
                )}
                {shownRoster.length > 0 && displayed.length === 0 && (
                  <Empty>{cover === 'pasvus' && listed.length === 0 ? `L’équipe a ${accord('vu', eg, 2)} ${ew.tousLesJoueurs} ${accord('affiché', eg, 2)}.` : `${ew.AucunJoueur} pour ce filtre.`}</Empty>
                )}
                {/* Mosaïque : tous les joueurs affichés en vignettes, dans le même ordre, sans titres (un seul écran). */}
                {mosaic ? (
                  <EventMosaic
                    ev={ev}
                    players={sections.flatMap((sec) => sec.players)}
                    evals={evals}
                    number={byTeam ? (p) => numOf(ev, p.id) : undefined}
                    notedByMe={notedByMe}
                  />
                ) : (
                /* Un titre à chaque nouveau poste (ou équipe) ; sous chaque titre, les joueurs (en colonnes sur grand écran). */
                <PlayerList
                  ids={sections.flatMap((sec) => sec.players.map((p) => p.id))}
                  context={{ eventId: ev.id }}
                  select={!removing && !pick.on}
                  selRef={selRef}
                  className="flex flex-col gap-2"
                >
                <RosterSectionList
                  sections={sections}
                  row={(p, i) => {
                  const n = evals.filter((e) => e.playerId === p.id).length
                  return (
                    // Avis ouverts : le joueur prend toute la ligne.
                    // Élément de la liste (cadre des lignes, src/index.css [data-pitem]) : la ligne et, ouverts, ses avis dessous.
                    <div key={p.id} data-avis-row={p.id} data-pitem="" className={`flex flex-col gap-2 ${openAvis === p.id && !duo ? 'col-span-full pb-2' : ''}`}>
                    {/* La photo ouvre la fiche dans l'événement (ses joueurs seulement autour, EventPlayers.tsx ; le retour revient
                        ici, à la même position) ; le reste de la ligne mène à l'évaluation. */}
                    <PlayerRow
                      p={p}
                      item={false}
                      selected={duo && openAvis === p.id}
                      marked={pick.picked.includes(p.id)}
                      lead={
                        <>
                          <PickBox pick={pick} p={p} />
                          <span className="w-6 shrink-0 text-center text-[11px] text-muted" title={byTeam ? 'Numéro de maillot' : undefined}>
                            {byTeam ? (numOf(ev, p.id) ?? '–') : i + 1}
                          </span>
                        </>
                      }
                      avatarLink={{ to: `/evenements/${ev.id}/joueurs/${p.id}`, state: { md: true }, onClick: () => rememberScroll(`evenement.${ev.id}`) }}
                      link={{ to: `/evaluer?evenement=${ev.id}&joueur=${p.id}` }}
                      pre={[!byTeam && numOf(ev, p.id) && `n° ${numOf(ev, p.id)}`, !byTeam && teamName(p.id)]}
                      lines={
                        <>
                          {!!ev.editors?.length && addedByOf(p.id) && <span className="truncate text-[10px] text-muted">{w(p.sex).ajoute} par {addedByOf(p.id)}</span>}
                          {!removing && (
                            <span className="mt-0.5 flex min-w-0 items-center gap-2 empty:hidden">
                              <SeenBy list={sight.get(p.id) ?? []} sex={p.sex} />
                              <RewatchButton playerId={p.id} originEventId={ev.id} rows={rewatchFrom.get(p.id)} compact={!bar} hideEmpty />
                            </span>
                          )}
                          {(n > 0 || notedByMe.has(p.id)) && (
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] font-bold">
                              {n ? <AvisToggle n={n} open={openAvis === p.id} side={duo} onClick={() => toggleAvis(p.id)} /> : null}
                              {notedByMe.has(p.id) && <span className="text-[9px] text-emerald-300">✓ {w(p.sex).note} par moi</span>}
                            </span>
                          )}
                        </>
                      }
                      menuExtras={can.removeFromEvent(role, ev, p.id) ? [{ label: 'Retirer de cet événement', icon: 'close', onSelect: () => void removeOne(p) }] : undefined}
                      pictos={!removing}
                      seen={<SeenEye eventId={ev.id} playerId={p.id} list={sight.get(p.id)} sex={p.sex} />}
                      rewatch={<RewatchToggle playerId={p.id} originEventId={ev.id} rows={rewatchFrom.get(p.id)} />}
                      actions={
                        removing &&
                        can.removeFromEvent(role, ev, p.id) && (
                          <button
                            className="flex h-8 w-8 shrink-0 items-center justify-center text-muted hover:text-red-400"
                            title="Retirer de la liste"
                            onClick={() => void setRoster((ev.playerIds ?? []).filter((x) => x !== p.id))}
                          >
                            ✕
                          </button>
                        )
                      }
                    />
                    {openAvis === p.id && !duo && <div className="px-2"><EventAvis player={p} evals={evals} criteria={criteria} event={ev} /></div>}
                    </div>
                  )
                  }}
                />
                </PlayerList>
                )}
              </>
                )
                }}
              </RosterQueryBar>
            )}
          </div>
          {avisPlayer && (
            // Avis du joueur choisi : colonne collée en haut du panneau, qui défile seule.
            <aside key={avisPlayer.id} data-avis-nav className="md-box sticky top-0 z-10 flex max-h-[calc(100dvh-var(--hdr)-2.5rem)] flex-col gap-2 overflow-y-auto overscroll-contain">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-bold">
                  {avisPlayer.lastName.toUpperCase()} {avisPlayer.firstName}
                </span>
                <span className="hidden shrink-0 text-[10px] text-muted wide:inline">↑ ↓ {ew.joueur} {accord('précédent', eg)} / {accord('suivant', eg)} · Échap ferme</span>
                <button className="shrink-0 text-muted hover:text-fg" title="Fermer les avis (Échap)" aria-label="Fermer les avis" onClick={() => showAvis(null)}>
                  <Icon name="close" className="h-4 w-4" />
                </button>
              </div>
              <EventAvis player={avisPlayer} evals={evals} criteria={criteria} event={ev} wide={!!panel} />
            </aside>
          )}
          </div>
        )
      ) : (
        <Ranking players={players} evals={evals.filter(counts)} rosterIds={new Set(ev.playerIds ?? [])} eventName={ev.name} details={{ evals, criteria, event: ev }} pick={pick} />
      )}
      <CompareBar pick={pick} players={players} eventId={ev.id} />
    </div>
    </PlayerMenuScope.Provider>
  )
}

/**
 * Ajout de joueurs à une liste (événement, groupe) : par groupe de filtres ou un par un. Filtres = même éditeur de recette
 * que la liste Joueurs (src/components/PlayersQuery.tsx : champ « Filtrer ou poser une question… », micro ✨, pastilles,
 * panneau Filtres ; une phrase AJOUTE aux filtres posés), avec son propre état de session (scope).
 */
export function AddPlayers({
  current,
  onAdd,
  onCancel,
  scope = 'ajout-evenement',
  g,
}: {
  /** Genre de la liste où l'on ajoute (src/gender.ts) : « Ajouter des joueuses » pour un groupe ou un événement de filles. */
  g?: Gender
  current: string[]
  onAdd: (ids: string[]) => void
  onCancel: () => void
  scope?: string
}) {
  // Fiches par nom, gardées en mémoire (src/playersCache.ts : lues sans le suivi fiche par fiche de useLiveQuery).
  const all = usePlayersByName()
  const { filtered, ui, top } = usePlayersQuery(all, { scope })
  // Dans le panneau de droite (ordinateur), la barre se colle en haut du panneau, qui défile seul.
  const inPanel = !!usePanel()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const inList = new Set(current)
  const available = filtered.filter((p) => !inList.has(p.id))
  const allPicked = available.length > 0 && available.every((p) => picked.has(p.id))

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  async function pickAll() {
    if (allPicked) {
      setPicked((s) => new Set([...s].filter((id) => !available.some((p) => p.id === id))))
      return
    }
    if (available.length > 300 && !(await ask(`Sélectionner ${pluralG(available.length, genderOf(available))} ? Affine les filtres pour un groupe plus précis.`, { ok: 'Tout sélectionner', danger: false }))) return
    setPicked((s) => new Set([...s, ...available.map((p) => p.id)]))
  }

  if (!all) return <div className="py-10 text-center text-sm text-muted">Chargement…</div>
  return (
    <div className="flex flex-col gap-3" onKeyDown={(e) => arrowNav(e, 'button[data-player]')}>
      <div className="card flex flex-col gap-2 p-3">
        <div className="text-xs font-extrabold">Ajouter des {w(g).joueurs}</div>
        {ui}
      </div>
      {top}

      <div className={`sticky z-10 flex items-center justify-between gap-2 rounded-lg border border-line bg-bg/95 p-2 backdrop-blur ${inPanel ? 'top-0' : 'top-14 rail:top-11'}`}>
        <button className="btn-ghost px-3 py-1.5 text-xs" disabled={!available.length} onClick={() => void pickAll()}>
          {allPicked ? 'Tout désélectionner' : `Tout sélectionner (${available.length.toLocaleString('fr-FR')})`}
        </button>
        <div className="flex gap-2">
          <button className="btn px-3 py-1.5 text-xs text-muted" onClick={onCancel}>
            Annuler
          </button>
          <button className="btn-primary px-3 py-1.5 text-xs" disabled={!picked.size} onClick={() => onAdd([...picked])}>
            Ajouter {picked.size || ''}
          </button>
        </div>
      </div>

      {/* Toute la base peut être là (40 000 fiches) : la liste défile d'un trait, seules les lignes autour de l'écran sont
          dessinées (components/InfiniteList.tsx). */}
      <Windowed
        items={filtered}
        keyOf={idOf}
        className="cols flex flex-col gap-1"
        estimate={44}
        render={(p) => {
          const already = inList.has(p.id)
          const on = already || picked.has(p.id)
          return (
            <button
              key={p.id}
              data-player
              disabled={already}
              onClick={() => toggle(p.id)}
              className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-left text-xs outline-none focus:ring-2 focus:ring-accent ${on ? 'border-accent bg-accent-soft' : 'border-line bg-panel'} ${already ? 'opacity-50' : ''}`}
            >
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-[11px] font-bold ${on ? 'border-accent bg-accent text-white' : 'border-line'}`}>
                {on ? '✓' : ''}
              </span>
              <span className="min-w-0 flex-1 truncate">
                <b>
                  {p.lastName.toUpperCase()} {p.firstName}
                </b>
                <span className="text-muted"> · {[p.birthDate?.slice(0, 4), p.club].filter(Boolean).join(' · ')}</span> <QuarterBadge birthDate={p.birthDate} />
              </span>
              {already && <span className="shrink-0 text-[10px] text-muted">déjà dans la liste</span>}
            </button>
          )
        }}
        tail={!filtered.length && <Empty>{w(g).AucunJoueur} ne correspond aux filtres.</Empty>}
      />
    </div>
  )
}

const idOf = (p: Player) => p.id

/** Bouton « N avis » : déplie ou replie les avis du joueur sous sa ligne. */
function AvisToggle({ n, open, side = false, onClick }: { n: number; open: boolean; side?: boolean; onClick: () => void }) {
  // Peut se trouver dans le lien de la ligne (téléphone) : n'ouvre pas l'évaluation.
  const tap = (e: { preventDefault(): void; stopPropagation(): void }) => {
    e.preventDefault()
    e.stopPropagation()
    onClick()
  }
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={tap}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && tap(e)}
      aria-expanded={open}
      className={`inline-flex shrink-0 cursor-pointer items-center rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-emerald-300 ${open ? 'border-accent bg-accent/15' : 'border-emerald-500/40'}`}
      title={open ? 'Masquer les avis' : 'Lire les avis'}
    >
      {n} avis {side ? '›' : open ? '▴' : '▾'}
    </span>
  )
}

/** Avis de l'événement (tous ceux visibles, pas seulement ceux comptés), pour les déplier sous une ligne. */
type AvisDetails = { evals: Evaluation[]; criteria: Criterion[]; event: HBEvent }

function Ranking({
  players,
  evals,
  rosterIds,
  eventName,
  details,
  pick,
}: {
  players: Player[]
  evals: Evaluation[]
  rosterIds: Set<string>
  eventName: string
  details: AvisDetails
  pick: ComparePick
}) {
  // Joueur dont les avis sont dépliés (un seul à la fois).
  const [open, setOpen] = useState<string | null>(null)
  const toggle = (pid: string) => setOpen((o) => (o === pid ? null : pid))
  const rows = players
    .map((p) => ({ p, s: playerScore(evals.filter((e) => e.playerId === p.id)) }))
    .sort((a, b) => (b.s?.avg ?? -1) - (a.s?.avg ?? -1))
  const groups = [...POSITIONS.map((x) => ({ id: x.id as string, label: x.label })), { id: 'none', label: 'Poste non renseigné' }]
    .map((g) => ({
      ...g,
      rows: rows.filter((r) => (r.p.position ?? 'none') === g.id),
      // Joueurs qui ont ce poste en secondaire : affichés en grisé, hors classement.
      extra: rows.filter((r) => r.p.position !== g.id && r.p.secondaryPositions?.includes(g.id as Position)),
    }))
    .filter((g) => g.rows.length || g.extra.length)
  const f1 = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

  function exportRanking() {
    const lines = [['Poste', 'Rang', 'Nom', 'Prénom', 'Année', 'Club', 'Licence', 'Note moyenne', 'Évaluateurs', 'Écart entre évaluateurs', 'Dans la liste', 'Postes secondaires']]
    for (const g of groups)
      g.rows.forEach((r, i) =>
        lines.push([
          g.label,
          String(r.s ? i + 1 : ''),
          r.p.lastName,
          r.p.firstName,
          r.p.birthDate?.slice(0, 4) ?? '',
          r.p.club ?? '',
          r.p.license ?? '',
          r.s ? f1(r.s.avg) : '',
          r.s ? String(r.s.observers) : '0',
          r.s && r.s.observers > 1 ? f1(r.s.spread) : '',
          rosterIds.has(r.p.id) ? 'oui' : 'non',
          (r.p.secondaryPositions ?? []).map((x) => POSITIONS.find((q) => q.id === x)?.short ?? x).join(', '),
        ]),
      )
    const csv = '﻿' + lines.map((l) => l.map((v) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(';')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `classement-${eventName.replace(/[^\p{L}\d]+/gu, '-').toLowerCase()}.csv`
    a.click()
  }

  if (!evals.length) return <Empty>Le classement apparaîtra dès les premiers avis.</Empty>
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-[11px] text-muted">Note = moyenne des évaluateurs (chacun : moyenne de ses critères). <Icon name="alert" className="inline h-3 w-3 -translate-y-px" /> = avis très partagés.</p>
        <div className="flex shrink-0 items-center gap-2">
          {rows.length > 1 && <CompareToggle pick={pick} />}
          <button className="btn-ghost shrink-0 px-3 py-1 text-xs" onClick={exportRanking}>
            Exporter
          </button>
        </div>
      </div>
      {groups.map((g) => (
        <div key={g.id} className="card p-3">
          <div className="section-title">
            {g.label} ({g.rows.length}
            {g.extra.length ? ` + ${g.extra.length} en secondaire` : ''})
          </div>
          <div className="divide-y divide-line">
            {g.rows.map((r, i) => (
              <RankRow key={r.p.id} r={r} rank={r.s ? String(i + 1) : '–'} f1={f1} open={open === r.p.id} onToggle={() => toggle(r.p.id)} details={details} pick={pick} />
            ))}
            {g.extra.map((r) => (
              <RankRow key={r.p.id} r={r} rank="" f1={f1} secondary open={open === r.p.id} onToggle={() => toggle(r.p.id)} details={details} pick={pick} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Ligne du classement ; en grisé pour un joueur affiché à son poste secondaire (hors classement). */
function RankRow({
  r,
  rank,
  f1,
  secondary,
  open,
  onToggle,
  details,
  pick,
}: {
  r: { p: Player; s: ReturnType<typeof playerScore> }
  rank: string
  f1: (n: number) => string
  secondary?: boolean
  open: boolean
  onToggle: () => void
  details: AvisDetails
  pick: ComparePick
}) {
  // Toucher la ligne déplie les avis du joueur (note de chaque évaluateur, détail) ; la fiche est un lien dedans.
  return (
    <div>
      <div className="flex items-center gap-3">
      <PickBox pick={pick} p={r.p} />
      <button
        onClick={onToggle}
        aria-expanded={open}
        className={`flex min-w-0 flex-1 items-center gap-3 py-1.5 text-left text-xs ${secondary && !open ? 'opacity-45' : ''}`}
        title={secondary ? 'Poste secondaire' : undefined}
      >
        <span className="w-5 text-center font-extrabold text-muted">{secondary ? '○' : rank}</span>
        {/* Nom seul sur sa ligne (à la ligne plutôt que coupé) ; année · club · trimestre dessous, sans couper un mot ni un nombre. */}
        <span className="flex min-w-0 flex-1 flex-col">
          <b className="break-words">
            {r.p.lastName.toUpperCase()} {r.p.firstName}
          </b>
          <span className="text-[11px] break-words text-muted">
            {r.p.birthDate && <span className="whitespace-nowrap">{r.p.birthDate.slice(0, 4)}</span>}
            {r.p.birthDate && r.p.club && ' · '}
            {r.p.club} <QuarterBadge birthDate={r.p.birthDate} />
            {secondary && <span className="text-[10px]"> · poste principal : {POSITIONS.find((q) => q.id === r.p.position)?.short ?? '—'}</span>}
          </span>
        </span>
        {r.s && r.s.observers > 1 && r.s.spread >= DIVERGENCE && <Icon name="alert" className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
        <span className="w-16 shrink-0 text-right text-[10px] text-muted">{r.s ? `${r.s.observers} éval.` : `pas ${w(r.p.sex).note}`}</span>
        <span className={`w-9 shrink-0 text-right text-sm font-extrabold ${secondary ? 'text-muted' : 'text-accent'}`}>{r.s ? f1(r.s.avg) : ''}</span>
        <span className="w-3 shrink-0 text-[10px] text-muted">{open ? '▴' : '▾'}</span>
      </button>
      </div>
      {open && (
        <div className="pb-2">
          <EventAvis player={r.p} evals={details.evals} criteria={details.criteria} event={details.event} />
        </div>
      )}
    </div>
  )
}
