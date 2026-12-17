import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState, type CSSProperties, type MouseEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { BackButton, useEntryState } from '../backNav'
import { AnchoredBubble } from '../components/AnchoredBubble'
import { ask } from '../components/Confirm'
import { FilterField, pillClass } from '../components/FilterWindow'
import { RosterQueryBar, type OwnFilters } from '../components/PlayersQuery'
import { usePoleMembers, usePoleRef } from '../components/PoleGroup'
import { canReadWellness, canToggleWellness, ChargeLine, PainLines, shortDay, ToneDot, TONE_MARK, useWellnessEnabled } from '../components/Wellness'
import { noteTone, TONE_DOT, toneLabel, toneStyle } from '../wellnessTone'
import { Empty, Icon, playerName } from '../components/ui'
import { PlayerAvatar } from '../components/LevelRing'
import type { AxisAnchor } from '../components/ZoneRadar'
import { useGroupZone } from '../components/LampStaff'
import { isRequestedDay } from '../lamp'
import { alive, db, positionLabel, save, today, type Player, type PlayerGroup } from '../db'
import { pluralG, setGender, w } from '../gender'
import { can, useRole } from '../roles'
import {
  addDays,
  daysBetween,
  fmt1,
  formeTrend,
  groupSeries,
  seriesOf,
  showCurve,
  gapText,
  gaugeGap,
  groupPeriod,
  isDay,
  nextStaffDay,
  PERIOD_KEYS,
  PERIOD_LABEL,
  periodBounds,
  prevStaffDay,
  type Gauge,
  type GroupPeriod,
  type PeriodKey,
  formeDuJour,
  formeTitle,
  formeWord,
  FORME_HOW,
  groupDay,
  isWeekday,
  TONE_WORDS,
  type Forme,
  type Tone,
  painLine,
  painMax,
  sessionLoad,
  staffDay,
  staffRank,
  staffRow,
  WELLNESS_ITEMS,
  WELLNESS_KEYS,
  type StaffRow,
  type WellnessKey,
  type WellnessEntry,
  type WellnessSession,
} from '../wellness'
import { fetchGroupAverages, fetchGroupWellness, type GroupWellness as GW } from '../wellnessApi'
import {
  ALERT_DAYS_CHOICES,
  ALERT_MAX_CHOICES,
  alertSettingsOf,
  alertText,
  askMatch,
  criterionParam,
  criterionText,
  lowAlert,
  lowStreak,
  notesText,
  parseCriterionParam,
  wellnessAsk,
  WELLNESS_ASK_FRESH_DAYS,
  type AlertSettings,
  type AskHit,
} from '../wellnessAlert'
import { WellnessPicto } from '../components/WellnessPicto'
import type { PictoId } from '../wellnessPictos'

/*
 * Wellness d'un groupe, côté STAFF (/groupes/:id/wellness ; supabase/073_wellness.sql, src/wellness.ts) :
 *  - « Wellness quotidien » : activé / désactivé par le créateur du groupe ou un administrateur (clé `wellness` du groupe,
 *    écrite comme le reste : hb_upsert). Réglage de l'installation fermé : « Réservé aux essais pour l'instant », rien d'autre.
 *  - Tableau du jour : une ligne par joueur, les quatre notes comparées à SA PROPRE moyenne (28 jours d’avant :
 *    repère ▾ un peu en dessous, ▾▾ nettement en dessous), gênes signalées (une ligne par
 *    endroit : « Ischio-jambiers droits · Contracture · 6/10 », pastille colorée par l'intensité la plus forte), charge
 *    des 7 derniers jours comparée à sa moyenne par semaine sur 28 jours ; « pas encore répondu aujourd'hui » neutre. Barre
 *    « Demander » commune (RosterQueryBar) et deux filtres de la page. Toucher les notes : bulle accrochée au doigt (fond
 *    flouté) avec ses 14 derniers jours et ses séances ; toucher le nom : sa fiche, sur l'onglet Wellness
 *    (src/components/PlayerWellness.tsx ; « Retour » revient ici). Notes et charge : composants communs (components/Wellness.tsx).
 *  - Depuis le 23/11 (« trop austère ») : en-tête pêche → corail avec le résumé du jour (forme moyenne, réponses, moyenne de
 *    chaque note), cartes aérées liserées selon la « forme du jour » du joueur (pastille ronde sur 10 : moyenne des notes
 *    moins un quart de la gêne la plus forte, src/wellness.ts : formeDuJour), notes avec picto, colorées selon la note (rouge
 *    doux → turquoise) ; « ▾ » / « ▾▾ » : en dessous de SA propre moyenne. Légende repliée « Comment lire le tableau ».
 *  - Alerte (src/wellnessAlert.ts) : 5 ou moins (moyenne des notes, ou une note réglée) pendant 3 jours demandés de suite :
 *    bandeau au-dessus du tableau (noms, « Voir seulement eux »), pastille sur la ligne, filtre, série dans la bulle, le
 *    joueur remonte dans le tableau. Seuil, durée et note réglables (bulle « Régler », ceux qui activent le wellness).
 *  - « Demander » (barre de la page, ou l'en-tête : ?wl=… dans l'adresse) : « les joueurs en dessous de 6 dans le
 *    wellness », « sommeil sous 5 » : compris sur l'appareil (rien ne part), sur la dernière réponse de chacun (7 jours au
 *    plus), dont la ligne dit la valeur et le jour.
 *  - Depuis le 23/11 (« changer de jour », « comparer dans le temps », « les cases ne sautent pas aux yeux ») :
 *    · ‹ jour › dans l'en-tête (jours de semaine) et une bulle accrochée (derniers jours demandés, il y a 1 semaine / 1 mois
 *      / 1 an, une date) ; le jour choisi est gardé dans l'entrée d'historique (useEntryState : « Retour » y revient). Un jour
 *      passé : hb_wellness_groupe_au (082 ; absent : hb_wellness_groupe sur 120 jours au plus) ; l'alerte reste au jour présent.
 *    · « Le groupe dans le temps » : une jauge par note (forme, énergie, fraîcheur, humeur, sommeil) remplie jusqu'à la
 *      moyenne du groupe ce jour-là, repères « 7 j », « 30 j » (lus avec le tableau) et « 1 an » (mêmes semaines l'an dernier :
 *      hb_wellness_groupe_moyennes, 082, moyennes du groupe seulement ; absent : le repère se tait) ; un mot court quand
 *      l'écart atteint un point (src/wellness.ts : periodBounds, groupPeriod, gaugeGap ; test : tools/test-wellness-periodes.ts).
 *    · Cartes regroupées (à regarder, ont répondu, pas encore répondu, sans espace joueur) ; sans réponse ce jour-là : sa
 *      dernière réponse, atténuée et datée, avec ses couleurs ; petites barres de sa forme des 10 derniers jours demandés.
 *  - Depuis le 11/12 (maquette 10, direction A validée par Geoffroy ; « c'est pas joli joli ») : tout dans la charte de la
 *    suite. Haut de page en carte normale (cœur corail de la tuile du groupe, capsule « Vœux »), ‹ jour › en pilule avec
 *    un calendrier au trait, forme moyenne en grand chiffre condensé coloré (--jauge-texte-N), barre des réponses couleur
 *    marque, puces gênes / en attente. Plus aucun émoji : pictos maison (WellnessPicto) et icônes au trait (Icon). Un seul
 *    style de titre de section (section-title). « Le groupe dans le temps » : une ligne par critère, barre 0 → 10 remplie
 *    jusqu'au jour (--jauge-N), trois repères discrets sur la même barre (rond creux 7 j, losange 30 j, trait l'an dernier)
 *    et leurs valeurs écrites dessous en trois colonnes. Aucune réponse ce jour-là : résumé sur une ligne (anneau 0/N, et la
 *    forme du dernier jour avec réponses). Grand écran : résumé et « dans le temps » à gauche, les jeunes à droite.
 *  - Depuis le 12/12 (Geoffroy et Steph : « vert si c'est bien, rouge si c'est pas bien, orange si c'est moyen ») : code
 *    couleur sur chaque note écrite d'un jeune (src/wellnessTone.ts : noteTone ; test : tools/test-wellness-couleurs.ts) :
 *    fond léger et petit rond, vert 7 à 10, orange 5 et 6, rouge 1 à 4 ; gêne inversée, vert 1 à 3, orange 4 à 6, rouge 7
 *    à 10 ; une moyenne est arrondie avant. Cartes (notes du jour et dernière réponse), gêne de la carte, bulle (sa
 *    moyenne, 14 jours, endroits), ligne « Demander ». Pas de couleur sur l'intensité des séances ni sur la charge (sa
 *    logique), ni sur les courbes ; forme et moyennes du groupe gardent les couleurs des jauges. Aucun mot : la couleur seule.
 * Lu à la demande (jamais gardé sur l'appareil, dans aucun export, jamais envoyé à une IA). Staff du groupe seulement : son
 * créateur et ses participants encadrants, les administrateurs (le serveur vérifie, hb_wellness_groupe).
 */

type Filter = 'pain' | 'missing' | 'alert'

export default function GroupWellnessPage() {
  const { id } = useParams()
  const role = useRole()
  const enabled = useWellnessEnabled()
  const data = useLiveQuery(async () => {
    const g = await db.groups.get(id!)
    const got = (await db.players.bulkGet(g?.playerIds ?? [])).filter((p): p is Player => !!p)
    return { g, players: alive(got) }
  }, [id])
  const pole = !!data?.g?.poleUnitId
  const ref = usePoleRef(data?.g?.poleUnitId)
  const pm = usePoleMembers(pole ? ref : null)
  const players = useMemo(() => (pole ? (pm?.shown ?? []) : (data?.players ?? [])), [pole, pm, data])
  // Réponse lue pour un jour (jamais gardée sur l'appareil : en mémoire, le temps de la page).
  const [res, setRes] = useState<{ day: string; r: { ok: true; value: GW } | { ok: false; error: string; missing?: boolean } } | null>(null)
  // Moyennes du groupe « même période l'an dernier » (082 ; absent : le repère se tait).
  const [lastYear, setLastYear] = useState<{ day: string; p: GroupPeriod | null } | null>(null)
  // Jour choisi (‹ ›, une date) : gardé dans l'entrée d'historique (« Retour » revient sur ce jour) ; null : le jour présent.
  const [picked, setPicked] = useEntryState<string | null>(`wellness.${id}.jour`, null)
  const [pickAt, setPickAt] = useState<AxisAnchor | null>(null)
  const [bubble, setBubble] = useState<{ p: Player; at: AxisAnchor } | null>(null)
  const [filter, setFilter] = useState<Filter | ''>('')
  const [settingsAt, setSettingsAt] = useState<AxisAnchor | null>(null)
  // Critère dit à « Demander » (dans l'adresse : retrouvé au « Retour » d'une fiche ; jamais une donnée).
  const [sp, setSp] = useSearchParams()
  const crit = parseCriterionParam(sp.get('wl'))
  const setCrit = (c: ReturnType<typeof parseCriterionParam>) =>
    setSp(
      (prev) => {
        const n = new URLSearchParams(prev)
        if (c) n.set('wl', criterionParam(c))
        else n.delete('wl')
        return n
      },
      { replace: true },
    )
  const g = data?.g
  const zone = useGroupZone(g)
  const active = !!g?.wellness && enabled
  const ids = players.map((p) => p.id).join(',')
  const t = today()
  // Le week-end, rien n'est demandé : le jour présent du tableau est le dernier jour demandé (vendredi).
  const last = staffDay(t)
  const day = picked && isDay(picked) && picked < last ? picked : last
  const isCurrent = day === last
  useEffect(() => {
    if (!g || !active || !canReadWellness(role, g)) return
    let live = true
    const list = ids ? ids.split(',') : []
    void fetchGroupWellness(g.id, list, 35, isCurrent ? undefined : day).then((r) => live && setRes({ day, r }))
    const an = periodBounds(day).an
    void fetchGroupAverages(g.id, list, [{ key: 'an', ...an }]).then((r) => live && setLastYear({ day, p: r.ok ? (r.value.get('an') ?? null) : null }))
    return () => {
      live = false
    }
  }, [g?.id, active, ids, role, day]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || (pole && !pm)) return <div className="py-20 text-center text-sm text-muted">Chargement…</div>
  if (!g || g.deleted || !can.seeGroup(g)) return <div className="py-20 text-center text-sm text-muted">Groupe introuvable.</div>
  const gw = w(setGender(ref?.sex ?? g.sex, players))
  const toggle = canToggleWellness(role, g)
  const readable = canReadWellness(role, g)
  const gender = setGender(ref?.sex ?? g.sex, players)
  // Jours demandés de l'alerte : lundi → vendredi ; zone du pôle connue : sans vacances scolaires ni jours fériés (src/lamp.ts).
  const requestedDay = zone ? (d: string) => isRequestedDay(d, zone) : isWeekday
  const alertCfg = alertSettingsOf(g.wellnessAlert)

  async function setWellness(on: boolean) {
    if (!g) return
    if (!on && !(await ask(`Arrêter le wellness quotidien de « ${g.name} » ? Plus rien ne sera demandé aux ${gw.joueurs} ; leurs réponses déjà données restent lisibles par eux.`, { ok: 'Arrêter', focusCancel: true }))) return
    const next: PlayerGroup = { ...g, wellness: on }
    if (on) next.wellnessSince = t
    else delete next.wellnessSince
    await save<PlayerGroup>('groups', next)
  }

  const cur = res?.day === day ? res.r : null
  const value = cur?.ok ? cur.value : null
  const rows = new Map<string, StaffRow>()
  if (value) for (const p of players) rows.set(p.id, staffRow(value.entries.get(p.id) ?? [], value.sessions.get(p.id) ?? [], day))
  const withAccount = (p: Player) => !!value?.accounts.has(p.id)
  // Alerte : la série en cours de chacun (jours demandés de suite à `max` ou moins), levée à `days` jours. Jour présent seulement.
  const streaks = new Map<string, string[]>()
  if (value && isCurrent) for (const p of players) if (withAccount(p)) streaks.set(p.id, lowStreak(value.entries.get(p.id) ?? [], t, alertCfg, requestedDay))
  const alertOf = (p: Player) => {
    const st = streaks.get(p.id)
    return st && lowAlert(st, alertCfg) ? st : null
  }
  const alerted = players.filter((p) => !!alertOf(p))
  // « Demander » : dernière réponse de chacun comparée au critère dit.
  const hits = new Map<string, AskHit>()
  if (value && crit) for (const p of players) if (withAccount(p)) {
    const h = askMatch(value.entries.get(p.id) ?? [], day, crit)
    if (h) hits.set(p.id, h)
  }
  const pains = players.filter((p) => rows.get(p.id)?.today?.pain).length
  const concerned = players.filter(withAccount).length
  const sorted = [...players].sort((a, b) => {
    const ra = rows.get(a.id)
    const rb = rows.get(b.id)
    const ka = !withAccount(a) ? 2000 : (ra ? staffRank(ra) : 1000) - (alertOf(a) ? 200 : 0)
    const kb = !withAccount(b) ? 2000 : (rb ? staffRank(rb) : 1000) - (alertOf(b) ? 200 : 0)
    return ka - kb || playerName(a).localeCompare(playerName(b), 'fr')
  })
  const keep = (p: Player) =>
    (!crit || hits.has(p.id)) &&
    (filter === 'pain' ? !!rows.get(p.id)?.today?.pain : filter === 'missing' ? withAccount(p) && !rows.get(p.id)?.today : filter === 'alert' ? !!alertOf(p) : true)
  const FILTER_LABEL: Record<Filter, string> = { pain: 'Gêne signalée', missing: isCurrent && day === t ? 'Pas encore répondu' : 'Pas de réponse ce jour-là', alert: `Alerte : ${alertCfg.days} jours à ${alertCfg.max} ou moins` }
  const own: OwnFilters = {
    panel: (
      <FilterField label="Wellness du jour" k="wl-filtre">
        <div role="radiogroup" aria-label="Wellness du jour" className="flex flex-wrap gap-1.5">
          {(['pain', 'missing', 'alert'] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={filter === v} className={pillClass(filter === v)} onClick={() => setFilter(filter === v ? '' : v)}>
              {FILTER_LABEL[v]}
            </button>
          ))}
        </div>
      </FilterField>
    ),
    chips: [
      ...(filter ? [{ key: 'wl-filtre', label: FILTER_LABEL[filter], onRemove: () => setFilter('') }] : []),
      ...(crit ? [{ key: 'wl-demande', label: `Wellness : ${criterionText(crit)}`, onRemove: () => setCrit(null) }] : []),
    ],
    onReset: () => {
      setFilter('')
      setCrit(null)
    },
    count: (f) => f.filter(keep).length,
    // « Les joueurs en dessous de 6 dans le wellness », « sommeil sous 5 » : compris ici (src/wellnessAlert.ts), rien ne part.
    ask: (phrase) => {
      const c = wellnessAsk(phrase)
      if (!c) return false
      setCrit(c)
      return true
    },
  }
  async function saveAlert(next: AlertSettings) {
    if (!g) return
    const v: NonNullable<PlayerGroup['wellnessAlert']> = { max: next.max, days: next.days, ...(next.note ? { note: next.note } : {}) }
    await save<PlayerGroup>('groups', { ...g, wellnessAlert: v })
  }

  // Le groupe ce jour-là (en-tête) : réponses, forme moyenne, moyenne de chaque note.
  const roster = players.filter(withAccount)
  const gday = value ? groupDay(roster.map((p) => rows.get(p.id)?.today)) : null
  // Aucune réponse ce jour-là : la forme moyenne du dernier jour demandé d'avant qui en a (réponses déjà lues, 2 semaines au plus).
  const before = (() => {
    if (!value || !gday || gday.answered > 0) return null
    let d = prevStaffDay(day)
    for (let i = 0; i < 10; i++, d = prevStaffDay(d)) {
      const gd = groupDay(roster.map((p) => (value.entries.get(p.id) ?? []).find((x) => x.day === d)))
      if (gd.forme !== null) return { day: d, forme: gd.forme }
    }
    return null
  })()
  const board = active && readable
  const showTable = board && !!value
  // Jauges : le jour face aux 7 et 30 derniers jours (lus avec le tableau) et à la même période l'an dernier (082 ; essai : ici).
  const gauges = (() => {
    if (!value || !gday) return null
    const lists = roster.map((p) => value.entries.get(p.id) ?? [])
    const b = periodBounds(day)
    const per: Record<PeriodKey, GroupPeriod | null> = {
      semaine: groupPeriod(lists, b.semaine.from, b.semaine.to),
      mois: groupPeriod(lists, b.mois.from, b.mois.to),
      an: lastYear?.day === day ? lastYear.p : null,
    }
    const refs = (pick: (x: GroupPeriod) => number | null) => {
      const out = {} as Gauge['refs']
      for (const k of PERIOD_KEYS) {
        const x = per[k]
        out[k] = x && x.answers ? pick(x) : null
      }
      return out
    }
    // Mini-courbes : la moyenne du groupe jour par jour sur la fenêtre du repère « 30 j » (jours de semaine avec réponses).
    const series = groupSeries(lists, b.mois.from, b.mois.to)
    return {
      forme: { value: gday.forme, refs: refs((x) => x.forme), points: seriesOf(series, 'forme') },
      notes: WELLNESS_ITEMS.map((it) => ({ it, g: { value: gday.avg[it.key], refs: refs((x) => x.avg[it.key]), points: seriesOf(series, it.key) } })),
      lastYearKnown: !!per.an?.answers,
    }
  })()
  const pickDay = (d: string | null) => setPicked(d && d < last ? d : null)
  const settingsCard = !enabled ? (
    <div className="card p-4 text-sm" data-testid="wellness-ferme">
      <b>Réservé aux essais pour l’instant.</b>
      <p className="mt-1 text-xs text-muted">
        Le questionnaire du matin touche à la santé de mineurs : il s’ouvrira sur l’installation après la décision sur le consentement des familles et l’hébergement. Rien n’est demandé aux {gw.joueurs} d’ici là.
      </p>
    </div>
  ) : (
    <section className="card flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-bold">Wellness quotidien</div>
          <div className="text-xs text-muted">{g.wellness ? `Activé${g.wellnessSince ? ` depuis le ${shortDay(g.wellnessSince)}` : ''}` : 'Désactivé'}</div>
        </div>
        {toggle && (
          <button className={g.wellness ? 'btn-ghost min-h-11 px-4 text-sm' : 'btn-primary min-h-11 px-4 text-sm'} onClick={() => void setWellness(!g.wellness)} aria-pressed={!!g.wellness}>
            {g.wellness ? 'Désactiver' : 'Activer'}
          </button>
        )}
      </div>
      <p className="text-[11px] text-muted">
        Du lundi au vendredi, le matin, les {gw.joueurs} du groupe qui ont un espace joueur disent leur énergie, leur fraîcheur musculaire, leur humeur et leur
        sommeil (1 à 10), et s’ils ont une douleur ou une gêne (pour chaque endroit : ce que c’est et son intensité) ; après une séance,
        l’intensité ressentie et la durée. Seuls le staff du groupe et les administrateurs le lisent.
        Rien n’est envoyé à une IA ni mis dans les exports.
      </p>
    </section>
  )

  return (
    <div className="flex flex-col gap-4" data-testid="wellness-groupe">
      <BackButton fallback={`/groupes/${g.id}`} label="GROUPE" className="self-start" />
      {/* Grand écran (tableau lisible) : résumé et « dans le temps » à gauche, les jeunes à droite (maquette 10). */}
      <div className={`flex flex-col gap-4 ${board ? 'wide:grid wide:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] wide:items-start wide:gap-5' : ''}`}>
      <div className="flex min-w-0 flex-col gap-4">
      {/* Haut de page dans la charte (maquette 10, 11/12) : carte normale, cœur corail de la tuile du groupe, jour, résumé. */}
      <header className="card flex flex-col gap-3 p-3.5" data-testid="wellness-entete">
        <div className="flex items-center gap-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-coeur-doux text-coeur">
            <Icon name="wellness" className="h-[21px] w-[21px]" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-base leading-tight font-bold" style={{ fontFamily: 'var(--font-body)' }}>
              Wellness
            </h1>
            <div className="truncate text-xs text-doux">{g.name}</div>
          </div>
          {/* Plus de raccourci « Vœux » ici (11/12, Geoffroy) : on y va par la tuile de la page du groupe. */}
        </div>
        {board && <DayNav day={day} last={last} today={t} onPick={pickDay} onOpenPicker={setPickAt} />}
        {showTable && gday && (gday.answered > 0 ? <DaySummary gday={gday} concerned={concerned} pains={pains} waiting={day === t} /> : <DayWaiting concerned={concerned} waiting={day === t} before={before} today={t} />)}
      </header>

      {!board && settingsCard}

      {active && !readable && <Empty>Le tableau est réservé au staff du groupe (créateur, participants) et aux administrateurs.</Empty>}
      {board && value && gauges && (
        <GroupGauges day={day} today={t} forme={gauges.forme} notes={gauges.notes} lastYearKnown={gauges.lastYearKnown} lastYearLoading={lastYear?.day !== day} />
      )}
      {board && value && <Legend />}
      </div>
      {board && (
      <div className="flex min-w-0 flex-col gap-4">
      {!cur && <div className="py-10 text-center text-sm text-muted">Chargement…</div>}
      {cur && !cur.ok && <Empty>{cur.error}</Empty>}
      {value && (
        <>
          {isCurrent ? (
            <AlertBanner
              cfg={alertCfg}
              alerted={alerted}
              gender={gender}
              canSet={toggle}
              filterOn={filter === 'alert'}
              onFilter={() => setFilter(filter === 'alert' ? '' : 'alert')}
              onSettings={setSettingsAt}
            />
          ) : (
            <p className="-my-1 flex items-center gap-1.5 text-[11px] text-doux">
              <WellnessPicto icon="energie-1" size={15} className="text-marque" /> L’alerte se lit sur le jour présent.
            </p>
          )}
          {crit && (
            <p className="text-[11px] text-muted" data-testid="wellness-demande">
              Wellness : <b className="text-fg">{criterionText(crit)}</b>, sur la dernière réponse de chacun ({WELLNESS_ASK_FRESH_DAYS} jours au plus) :{' '}
              <b className="text-fg">{pluralG(hits.size, gender)}</b>.
            </p>
          )}
          {players.length === 0 ? (
            <Empty>{gw.AucunJoueur} dans ce groupe.</Empty>
          ) : (
            <RosterQueryBar scope={`wellness.${g.id}`} players={sorted} own={own}>
              {(inBar) => {
                const shown = sorted.filter((p) => (!inBar || inBar.has(p.id)) && keep(p))
                // Regroupés : ce qui demande un regard d'abord (gêne, notes sous son habitude, alerte), puis les réponses du jour,
                // puis ceux qui n'ont pas répondu (leur dernière réponse, atténuée), puis les fiches sans espace joueur.
                const sectionOf = (p: Player): Section => {
                  if (!withAccount(p)) return 'none'
                  const r = rows.get(p.id)
                  if (!r?.today) return 'wait'
                  const below = WELLNESS_KEYS.some((k) => r.tones[k] === 'below' || r.tones[k] === 'wellBelow')
                  return r.today.pain || below || alertOf(p) ? 'look' : 'ok'
                }
                const bySection = new Map<Section, Player[]>()
                for (const p of shown) {
                  const k = sectionOf(p)
                  bySection.set(k, [...(bySection.get(k) ?? []), p])
                }
                return (
                  <div className="flex flex-col gap-4">
                    {shown.length === 0 && <Empty>{gw.AucunJoueur} pour ce filtre.</Empty>}
                    {SECTIONS.filter((k) => bySection.has(k)).map((k) => (
                      <section key={k} className="flex flex-col gap-2" data-testid={`wellness-section-${k}`}>
                        <h2 className="section-title mx-0.5 mb-0 flex min-w-0 items-center gap-1.5 uppercase">
                          {k === 'wait' && day !== t ? 'Pas de réponse ce jour-là' : SECTION_LABEL[k].label}
                          <span className="shrink-0 rounded-full bg-puce px-[7px] py-px text-[11px] font-bold tracking-normal text-doux">{bySection.get(k)!.length}</span>
                          {SECTION_LABEL[k].hint && <span className="min-w-0 truncate text-[11px] font-medium tracking-normal text-doux normal-case">{SECTION_LABEL[k].hint}</span>}
                        </h2>
                        <div className="card flex flex-col divide-y divide-trait overflow-hidden p-0">
                          {bySection.get(k)!.map((p) => (
                            <WellnessRow
                              key={p.id}
                              p={p}
                              groupId={g.id}
                              row={rows.get(p.id) ?? null}
                              entries={value.entries.get(p.id) ?? []}
                              day={day}
                              isToday={day === t}
                              account={withAccount(p)}
                              alert={alertOf(p)}
                              alertCfg={alertCfg}
                              hit={hits.get(p.id) ?? null}
                              onOpen={(at) => setBubble({ p, at })}
                            />
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                )
              }}
            </RosterQueryBar>
          )}
          {settingsCard}
        </>
      )}
      </div>
      )}
      </div>
      {bubble && value && (
        <PlayerBubble
          p={bubble.p}
          at={bubble.at}
          day={day}
          entries={value.entries.get(bubble.p.id) ?? []}
          sessions={value.sessions.get(bubble.p.id) ?? []}
          row={rows.get(bubble.p.id) ?? null}
          alert={alertOf(bubble.p)}
          alertCfg={alertCfg}
          onClose={() => setBubble(null)}
        />
      )}
      {settingsAt && <AlertSettingsBubble at={settingsAt} cfg={alertCfg} onSave={(c) => void saveAlert(c)} onClose={() => setSettingsAt(null)} />}
      {pickAt && (
        <DayPickerBubble
          at={pickAt}
          day={day}
          last={last}
          today={t}
          onPick={(d) => {
            pickDay(d)
            setPickAt(null)
          }}
          onClose={() => setPickAt(null)}
        />
      )}
    </div>
  )
}

type Section = 'look' | 'ok' | 'wait' | 'none'
const SECTIONS: readonly Section[] = ['look', 'ok', 'wait', 'none']
const SECTION_LABEL: Record<Section, { label: string; hint?: string }> = {
  look: { label: 'À regarder', hint: 'gêne, ou note sous son habitude' },
  ok: { label: 'Ont répondu' },
  wait: { label: 'Pas encore répondu' },
  none: { label: 'Sans espace joueur' },
}

// ---------- Jour choisi : ‹ jour › et la bulle du choix ----------

/** « lun. 9 nov. » (avec l'année si ce n'est pas celle d'aujourd'hui). */
const longDay = (day: string, t: string) => `${shortDay(day)}${day.slice(0, 4) !== t.slice(0, 4) ? ` ${day.slice(0, 4)}` : ''}`
/** « Aujourd’hui », « Hier », « Avant-hier », sinon null. */
function nearName(day: string, t: string): string | null {
  const n = daysBetween(day, t)
  return n === 0 ? 'Aujourd’hui' : n === 1 ? 'Hier' : n === 2 ? 'Avant-hier' : null
}

/** ‹ jour › : jour de semaine d'avant / d'après (jamais après le jour présent) ; toucher le jour ouvre le choix. */
function DayNav({ day, last, today: t, onPick, onOpenPicker }: { day: string; last: string; today: string; onPick: (d: string | null) => void; onOpenPicker: (at: AxisAnchor) => void }) {
  const next = nextStaffDay(day, last)
  const near = nearName(day, t)
  const name = near ?? longDay(day, t)
  const ago = daysBetween(day, t)
  const sub = !isWeekday(day)
    ? `${longDay(day, t)} · week-end, rien n’est demandé`
    : day === last && day !== t
      ? `${longDay(day, t)} · week-end : dernier jour demandé`
      : near
        ? longDay(day, t)
        : ago >= 360
          ? `il y a ${Math.round(ago / 365) > 1 ? `${Math.round(ago / 365)} ans` : 'un an'}`
          : ago >= 28
            ? `il y a ${Math.round(ago / 7)} semaines`
            : `il y a ${ago} jours`
  const arrow =
    'grid h-9 w-9 shrink-0 place-items-center rounded-full border border-trait bg-surface text-base leading-none font-bold text-encre transition hover:border-marque/60 disabled:opacity-35'
  return (
    <div className="flex items-center gap-1.5" data-testid="wellness-jour">
      <button type="button" className={arrow} aria-label="Jour demandé d’avant" title="Jour d’avant" onClick={() => onPick(prevStaffDay(day))}>
        ‹
      </button>
      <button
        type="button"
        className="flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full bg-puce px-3 text-[13px] font-bold transition hover:bg-marque-douce"
        aria-label={`Jour montré : ${name} ; choisir un autre jour`}
        data-testid="wellness-jour-choix"
        onClick={(ev) => {
          const r = ev.currentTarget.getBoundingClientRect()
          onOpenPicker({ x: r.left + r.width / 2, top: r.top, bottom: r.bottom })
        }}
      >
        <Icon name="day" className="h-[15px] w-[15px] shrink-0" />
        <span className="shrink-0 leading-tight">{name}</span>
        <small className="min-w-0 truncate text-[11.5px] font-semibold text-doux">{sub}</small>
      </button>
      <button type="button" className={arrow} aria-label="Jour demandé d’après" title="Jour d’après" disabled={!next} onClick={() => next && onPick(next)}>
        ›
      </button>
    </div>
  )
}

/** Bulle du choix du jour (accrochée, fond flouté) : les derniers jours demandés, une semaine, un mois, un an, une date. */
function DayPickerBubble({ at, day, last, today: t, onPick, onClose }: { at: AxisAnchor; day: string; last: string; today: string; onPick: (d: string | null) => void; onClose: () => void }) {
  const recent: string[] = [last]
  while (recent.length < 6) recent.push(prevStaffDay(recent[recent.length - 1]))
  const far: [string, string][] = [
    ['Il y a 1 semaine', addDays(last, -7)],
    ['Il y a 1 mois', addDays(last, -28)],
    ['Il y a 1 an', addDays(last, -364)],
  ]
  const [typed, setTyped] = useState(day)
  // Une date entière (pas l'année en cours de frappe), pas à venir, pas avant 2000.
  const typedOk = isDay(typed) && typed <= t && typed >= '2000-01-01'
  return (
    <AnchoredBubble at={at} label="Choisir le jour du tableau" title="Quel jour ?" sub={`Montré : ${longDay(day, t)}`} onClose={onClose} testId="bulle-jour">
      <div className="mt-1 flex w-full min-w-0 flex-col gap-3 text-xs">
        <div>
          <div className="mb-1 text-[10px] font-bold text-muted">Derniers jours demandés</div>
          <div className="grid grid-cols-3 gap-1.5">
            {recent.map((d) => {
              const [wd, ...rest] = shortDay(d).split(' ')
              return (
                <button key={d} type="button" className={`${pillClass(d === day)} min-h-11 justify-center`} aria-pressed={d === day} onClick={() => onPick(d)}>
                  <span className="flex flex-col items-center leading-tight">
                    <b>{nearName(d, t) ?? wd}</b>
                    <span className="text-[10px] opacity-80">{nearName(d, t) ? shortDay(d) : rest.join(' ')}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <div>
          <div className="mb-1 text-[10px] font-bold text-muted">Plus loin (même jour de la semaine)</div>
          <div className="flex flex-wrap gap-1.5">
            {far.map(([label, d]) => (
              <button key={label} type="button" className={pillClass(d === day)} aria-pressed={d === day} onClick={() => onPick(d)} title={longDay(d, t)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <form
          className="flex flex-col gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            if (typedOk) onPick(typed)
          }}
        >
          <label htmlFor="wellness-jour-date" className="text-[10px] font-bold text-muted">
            Une date précise
          </label>
          <div className="flex gap-1.5">
            <input id="wellness-jour-date" type="date" className="input min-h-11 min-w-0 flex-1" max={t} value={typed} data-testid="wellness-jour-date" onChange={(e) => setTyped(e.currentTarget.value)} />
            <button type="submit" className="btn-primary min-h-11 shrink-0 px-3 text-xs" disabled={!typedOk}>
              Voir ce jour
            </button>
          </div>
        </form>
      </div>
    </AnchoredBubble>
  )
}

// ---------- Couleurs, chiffres et pictos (maquette 10 du 11/12 : charte de la suite, plus d'émojis) ----------

/** Case de la jauge (1 → 10) d'une note ou d'une forme (décimale permise : arrondie). */
const cran = (v: number) => Math.min(10, Math.max(1, Math.round(v)))
/**
 * Couleur de remplissage (barres, courbes) et du texte (grand chiffre de forme) : depuis le 12/12 (Geoffroy : « aligne »),
 * les TROIS couleurs du code des notes (vert / orange / rouge, src/wellnessTone.ts ; mêmes seuils : 1-4 / 5-6 / 7-10,
 * arrondi), au lieu des dix crans de la jauge du matin (--jauge-*, gardés pour l'écran de saisie du jeune).
 */
const jauge = (v: number) => TONE_DOT[noteTone('moyenne', cran(v)) ?? 'moyen']
const jaugeTexte = jauge
/** Petite case teintée (bulle du joueur, légende) : texte de la jauge sur un fond léger de sa couleur. */
const tint = (v: number): CSSProperties => ({ color: jaugeTexte(v), background: `color-mix(in srgb, ${jauge(v)} 20%, transparent)` })
/** Chiffre condensé à chasse fixe (la classe tabular-nums changerait la police dans les styles de l'installation). */
const NUM = 'font-cond font-extrabold [font-variant-numeric:tabular-nums]'
/** Picto maison de chaque critère (forme : la batterie de la jauge « énergie »). */
const CRIT_PICTO: Record<WellnessKey | 'forme', PictoId> = { forme: 'energie-3', energie: 'energie-4', fraicheur: 'fraicheur-3', humeur: 'humeur-3', sommeil: 'sommeil-3' }

/**
 * Une note du jour (carte d'un jeune) : picto maison et valeur ; code couleur du staff (12/12, remarque de Geoffroy et
 * Steph : fond léger et petit rond, vert 7 à 10, orange 5 et 6, rouge 1 à 4 ; src/wellnessTone.ts), chiffre en encre ;
 * petite flèche (liseré) si en dessous de sa propre moyenne.
 */
function NoteChip({ item, value, tone }: { item: (typeof WELLNESS_ITEMS)[number]; value?: number; tone: Tone }) {
  const mark = TONE_MARK[tone]
  const color = noteTone(item.key, value)
  return (
    <span
      className={`flex min-w-0 items-center gap-1 rounded-[9px] px-1.5 py-1 text-[13px] font-bold [font-variant-numeric:tabular-nums] ${color ? '' : 'bg-puce'} ${mark ? 'ring-1 ring-trait ring-inset' : ''}`}
      style={color ? toneStyle(color) : undefined}
      title={`${item.label} : ${value ?? '—'}/10${color ? ` (${toneLabel(color)})` : ''} · ${TONE_WORDS[tone]}`}
    >
      <WellnessPicto icon={CRIT_PICTO[item.key]} size={16} className="text-doux" />
      <ToneDot tone={color} />
      <span className={typeof value === 'number' ? '' : 'text-doux'}>{value ?? '—'}</span>
      {mark && <span className="ml-auto text-[10px] leading-none text-doux">{mark}</span>}
    </span>
  )
}

/** Forme du jour d'un jeune : grand chiffre condensé dans la couleur de sa jauge, « /10 » ; le title dit le calcul. `faded` : dernière réponse connue. */
function FormeBadge({ f, title, faded = false }: { f: Forme | null; title?: string; faded?: boolean }) {
  if (!f)
    return (
      <span className={`${NUM} text-2xl leading-none text-doux`} title={FORME_HOW}>
        —
      </span>
    )
  return (
    <span className={`whitespace-nowrap ${faded ? 'opacity-60' : ''}`} title={title ?? formeTitle(f)} data-testid={faded ? 'forme-derniere' : 'forme'}>
      <span className={`${NUM} text-2xl leading-none`} style={{ color: jaugeTexte(f.value) }}>
        {fmt1(f.value)}
      </span>
      <small className="text-[11px] font-bold text-doux">/10</small>
    </span>
  )
}

/** Gêne d'une réponse (carte d'un jeune) : pansement corail, « Gêne jusqu'à 6/10 » et son rond (code couleur, gêne inversée : vert 1 à 3, orange 4 à 6, rouge 7 à 10), puis chaque endroit. */
function PainNote({ entry, className = '' }: { entry: WellnessEntry; className?: string }) {
  const max = painMax(entry)
  if (max === null) return null
  return (
    <div className={`flex min-w-0 items-start gap-1.5 text-xs ${className}`} data-testid="douleurs">
      <Icon name="bandage" className="mt-px h-[15px] w-[15px] shrink-0 text-coeur" />
      <span className="min-w-0">
        <b className="text-coeur">Gêne jusqu’à {max}/10</b>
        <ToneDot tone={noteTone('douleur', max)} className="mx-1 align-[1px]" />
        {(entry.pains ?? []).length > 0 && <span className="font-semibold text-doux"> · {(entry.pains ?? []).map(painLine).join(' ; ')}</span>}
      </span>
    </div>
  )
}

/** Résumé du jour dans le haut de page : forme moyenne en grand, réponses (barre couleur marque), gênes et attente. */
function DaySummary({ gday, concerned, pains, waiting }: { gday: ReturnType<typeof groupDay>; concerned: number; pains: number; waiting: boolean }) {
  const pct = concerned ? Math.round((gday.answered / concerned) * 100) : 0
  const word = gday.forme !== null ? formeWord(gday.forme) : null
  const rest = concerned - gday.answered
  const chip = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold'
  return (
    <div className="flex flex-col gap-2.5" data-testid="wellness-bilan">
      <div className="flex items-center gap-3">
        <span className="shrink-0 whitespace-nowrap" title={`Forme moyenne du groupe : moyenne des formes du jour de ceux qui ont répondu. ${FORME_HOW}`} data-testid="forme">
          <span className={`${NUM} text-[40px] leading-[.9]`} style={gday.forme !== null ? { color: jaugeTexte(gday.forme) } : undefined}>
            {gday.forme !== null ? fmt1(gday.forme) : '—'}
          </span>
          <small className="text-[13px] font-bold text-doux">/10</small>
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[15px] font-bold">
            {word ? (
              <>
                <WellnessPicto icon={word.icon} size={18} className="text-marque" /> {word.word}
              </>
            ) : (
              'Forme pas encore calculable'
            )}
          </div>
          <div className="text-xs text-doux">forme moyenne du groupe</div>
        </div>
      </div>
      <div>
        <div className="flex justify-between text-xs text-doux">
          <span>Réponses</span>
          <span>
            <b className="text-encre">{gday.answered}</b> sur {concerned}
          </span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-puce" role="progressbar" aria-valuemin={0} aria-valuemax={concerned} aria-valuenow={gday.answered} aria-label="Réponses du jour">
          <div className="h-full rounded-full bg-marque transition-[width]" style={{ width: `${pct}%` }} data-testid="jauge-reponses" />
        </div>
      </div>
      {(pains > 0 || (waiting && rest > 0)) && (
        <div className="flex flex-wrap gap-1.5">
          {pains > 0 && (
            <span className={`${chip} bg-coeur-doux text-coeur`}>
              <Icon name="bandage" className="h-3.5 w-3.5" />
              {pains} gêne{pains > 1 ? 's' : ''} signalée{pains > 1 ? 's' : ''}
            </span>
          )}
          {waiting && rest > 0 && (
            <span className={`${chip} bg-puce`}>
              <Icon name="clock" className="h-3.5 w-3.5" />
              {rest} en attente
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Aucune réponse ce jour-là : le résumé tient sur une ligne (maquette 10) : petit anneau « 0/N », ce qu'on attend, et à
 * droite la forme moyenne du dernier jour demandé qui a des réponses (déjà lues ; sinon rien).
 */
function DayWaiting({ concerned, waiting, before, today: t }: { concerned: number; waiting: boolean; before: { day: string; forme: number } | null; today: string }) {
  const when = before ? (nearName(before.day, t)?.toLowerCase() ?? shortDay(before.day)) : ''
  return (
    <div className="flex items-center gap-3" data-testid="wellness-bilan">
      <svg viewBox="0 0 46 46" className="h-[46px] w-[46px] shrink-0" role="img" aria-label={`0 réponse sur ${concerned}`}>
        <circle cx="23" cy="23" r="19" fill="none" stroke="var(--color-panel-2)" strokeWidth="5" />
        <text x="23" y="27.5" textAnchor="middle" fontFamily="var(--font-cond)" fontWeight="800" fontSize={concerned >= 10 ? 14 : 15} fill="currentColor">
          0/{concerned}
        </text>
      </svg>
      <div className="min-w-0 flex-1">
        <div className="text-sm leading-tight font-bold">{waiting ? 'En attente des réponses' : 'Pas de réponse ce jour-là'}</div>
        <div className="text-xs text-doux">{waiting ? 'Les jeunes répondent le matin' : 'rien à montrer pour ce jour'}</div>
      </div>
      {before && (
        <div className="shrink-0 text-right text-[11px] leading-tight text-doux" data-testid="wellness-avant">
          {when}
          <b className={`${NUM} block text-xl leading-none`} style={{ color: jaugeTexte(before.forme) }}>
            {fmt1(before.forme)}
          </b>
          forme moyenne
        </div>
      )}
    </div>
  )
}

// ---------- Le groupe dans le temps (maquette 10, direction C avec les chiffres de la A, choix de Geoffroy du 11/12) ----------

/** Position (en %) d'une valeur 0 → 10 sur la barre simple (moins de CURVE_MIN_DAYS jours avec réponses). */
const gaugePct = (v: number) => Math.max(0, Math.min(100, v * 10))
/** Libellé des chiffres sous la courbe (« an dernier » en clair plutôt que « 1 an »). */
const MARK_LABEL: Record<PeriodKey, string> = { semaine: PERIOD_LABEL.semaine.short, mois: PERIOD_LABEL.mois.short, an: 'an dernier' }
/** Jauge d'un critère et sa courbe : moyenne du groupe jour par jour (jours de semaine avec réponses, src/wellness.ts : groupSeries). */
type CurveGauge = Gauge & { points: { day: string; v: number }[] }
/** Hauteur de la courbe (px) ; la largeur suit sa colonne (118 px au téléphone, 150 px au grand écran). */
const CURVE_H = 34
/** Petits traits de la légende : plein (courbe, couleur marque) ou pointillé (an dernier), comme sur la courbe. */
function Dash({ dotted = false }: { dotted?: boolean }) {
  return (
    <svg width="14" height="4" viewBox="0 0 14 4" className="shrink-0" aria-hidden>
      <line x1="0" x2="14" y1="2" y2="2" stroke={dotted ? 'var(--color-muted)' : 'var(--marque)'} strokeWidth="2" strokeDasharray={dotted ? '3 2.5' : undefined} />
    </svg>
  )
}

/**
 * Mini-courbe sur 30 jours : trait couleur marque, ligne pointillée à la moyenne de l'an dernier, point au dernier jour dans
 * la couleur de sa jauge, cerclé de la couleur de la carte. Abscisse : un pas par jour avec réponses (week-ends et jours
 * sans réponse sautés). Ordonnée : 3 → 10 (plus bas si une moyenne descend sous 3), comme la maquette.
 */
function Curve({ points, an, label, when }: { points: { day: string; v: number }[]; an: number | null; label: string; when: string }) {
  const vs = points.map((x) => x.v)
  const lo = Math.min(3, Math.floor(Math.min(...vs, an ?? 10)))
  const y = (v: number) => 3 + (1 - (v - lo) / (10 - lo)) * (CURVE_H - 6)
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * 100 : 100)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(p.v).toFixed(2)}`).join('')
  const lastV = vs[vs.length - 1]
  return (
    <span className="relative block h-[34px] w-full overflow-visible">
      <svg
        viewBox={`0 0 100 ${CURVE_H}`}
        preserveAspectRatio="none"
        className="block h-full w-full overflow-visible"
        role="img"
        aria-label={`${label}, 30 derniers jours, de ${fmt1(Math.min(...vs))} à ${fmt1(Math.max(...vs))}, ${when} ${fmt1(lastV)}`}
      >
        {an !== null && <line x1="0" x2="100" y1={y(an)} y2={y(an)} stroke="var(--color-muted)" strokeWidth="1.2" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
        <path d={d} fill="none" stroke="var(--marque)" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Le point en HTML (l'échelle du SVG est étirée en largeur : un cercle y deviendrait ovale). */}
      <span
        className="absolute h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-surface"
        style={{ left: '100%', top: `${y(lastV)}px`, background: jauge(lastV), boxSizing: 'content-box' }}
        aria-hidden
      />
    </span>
  )
}

/** Une ligne : picto, nom, courbe (ou barre simple s'il y a trop peu de jours), valeur du jour ; chiffres 7 j / 30 j / an dernier ; un mot si l'écart est net. */
function GaugeRow({ picto, label, g, anLoading, when }: { picto: PictoId; label: string; g: CurveGauge; anLoading: boolean; when: string }) {
  const gap = gaugeGap(g)
  const gapNum = gap ? fmt1(Math.abs(gap.diff)) : ''
  return (
    <div className="flex min-w-0 flex-col py-2" data-testid="jauge">
      <div className="grid h-[34px] grid-cols-[minmax(0,1fr)_118px_44px] items-center gap-2 wide:grid-cols-[minmax(0,1fr)_150px_48px]">
        <span className="flex min-w-0 items-center gap-2">
          <WellnessPicto icon={picto} size={18} className="text-marque" />
          <span className="min-w-0 truncate text-[13.5px] font-bold">{label}</span>
        </span>
        {showCurve(g.points) ? (
          <Curve points={g.points} an={g.refs.an} label={label} when={when} />
        ) : (
          <span className="relative block h-2.5 rounded-full bg-puce" role="img" aria-label={`${label} : ${g.value !== null ? fmt1(g.value) : 'pas de réponse'} sur 10 (trop peu de jours pour une courbe)`} data-testid="jauge-barre">
            {g.value !== null && <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${gaugePct(g.value)}%`, background: jauge(g.value) }} />}
          </span>
        )}
        <span className={`${NUM} text-right text-xl leading-none`} style={g.value !== null ? { color: jaugeTexte(g.value) } : undefined} data-testid="jauge-valeur">
          {g.value !== null ? fmt1(g.value) : '—'}
        </span>
      </div>
      <div className="mt-1 grid grid-cols-3 gap-1 text-[11.5px] text-doux">
        {PERIOD_KEYS.map((k) => (
          <span key={k} className="flex min-w-0 items-center gap-1 whitespace-nowrap" title={PERIOD_LABEL[k].long}>
            {k === 'an' && <Dash dotted />}
            {MARK_LABEL[k]}{' '}
            <b className="text-encre [font-variant-numeric:tabular-nums]">{g.refs[k] !== null ? fmt1(g.refs[k]!) : k === 'an' && anLoading ? '…' : '—'}</b>
          </span>
        ))}
      </div>
      {gap && (
        <span className="mt-0.5 text-[11.5px] text-doux" data-testid="jauge-ecart">
          {gap.diff < 0 ? '↓' : '↑'} <b className="text-encre">{gapNum}</b>
          {gapText(gap, g.refs[gap.ref]!).slice(gapNum.length)}
        </span>
      )}
    </div>
  )
}

/** « Le groupe dans le temps » : forme et quatre notes, courbe des 30 derniers jours, chiffres 7 j / 30 j / an dernier. */
function GroupGauges({
  day,
  today: t,
  forme,
  notes,
  lastYearKnown,
  lastYearLoading,
}: {
  day: string
  today: string
  forme: CurveGauge
  notes: { it: (typeof WELLNESS_ITEMS)[number]; g: CurveGauge }[]
  lastYearKnown: boolean
  lastYearLoading: boolean
}) {
  const when = day === t ? 'aujourd’hui' : `le ${shortDay(day)}`
  return (
    <section className="card flex flex-col p-3.5" data-testid="wellness-jauges">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className="section-title mb-0">Le groupe dans le temps</h2>
        <span className="text-[11.5px] text-doux">moyennes du groupe · {day === t ? 'aujourd’hui' : longDay(day, t)}</span>
      </div>
      <div className="flex flex-col divide-y divide-trait">
        <GaugeRow picto={CRIT_PICTO.forme} label="Forme" g={forme} anLoading={lastYearLoading} when={when} />
        {notes.map(({ it, g }) => (
          <GaugeRow key={it.key} picto={CRIT_PICTO[it.key]} label={it.short} g={g} anLoading={lastYearLoading} when={when} />
        ))}
      </div>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-doux" data-testid="jauges-legende">
        <span className="inline-flex items-center gap-1">
          <Dash /> 30 derniers jours
        </span>
        <span className="inline-flex items-center gap-1">
          <Dash dotted /> an dernier
          {lastYearLoading ? ' (lecture…)' : lastYearKnown ? ' (mêmes semaines)' : ' (pas de réponses connues)'}
        </span>
      </p>
    </section>
  )
}

/** « Comment lire le tableau » : forme, couleurs, repères, gêne, charge (ouvert à la demande). */
function Legend() {
  return (
    <details className="group -my-1 text-[11px] text-doux">
      <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1.5 font-bold text-encre/80">
        <Icon name="info" className="h-4 w-4" /> Comment lire le tableau
        <span className="transition group-open:rotate-90">›</span>
      </summary>
      <div className="card mt-1 flex flex-col gap-1.5 p-3">
        <p>
          <b className="text-encre">Forme du jour</b> (le chiffre en grand) : moyenne de ses notes du matin, moins un quart de sa gêne la plus forte (gêne 8/10 : −2). Sur 10.
        </p>
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1" data-testid="legende-code-couleur">
          <b className="text-encre">Rond de couleur</b> sur chaque note : <ToneDot tone="bien" /> 7 à 10 <ToneDot tone="moyen" /> 5 et 6 <ToneDot tone="pasbien" /> 1 à 4 ; sur la gêne :{' '}
          <ToneDot tone="bien" /> 1 à 3 <ToneDot tone="moyen" /> 4 à 6 <ToneDot tone="pasbien" /> 7 à 10. Une moyenne est arrondie avant (6,6 : comme 7).
        </p>
        <p className="flex flex-wrap items-center gap-1">
          Couleur de la forme (et des moyennes du groupe) :
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((x) => (
            <span key={x} className="min-w-5 rounded-md px-1 text-center font-bold [font-variant-numeric:tabular-nums]" style={tint(x)}>
              {x}
            </span>
          ))}
        </p>
        <p>
          <b className="text-encre">▾</b> un peu en dessous de <b>sa propre moyenne</b> (28 jours d’avant), <b className="text-encre">▾▾</b> nettement ; sans repère : comme d’habitude ou mieux.
        </p>
        <p>
          Pas de réponse ce jour-là : sa <b className="text-encre">dernière réponse</b>, atténuée et datée. Petites barres : sa forme des 10 derniers jours demandés (un point : pas de réponse).
        </p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {WELLNESS_ITEMS.map((it) => (
            <span key={it.key} className="inline-flex items-center gap-1">
              <WellnessPicto icon={CRIT_PICTO[it.key]} size={15} className="text-marque" /> {it.short.toLowerCase()}
            </span>
          ))}
        </p>
        <p>
          Gêne : <Icon name="bandage" className="inline h-3.5 w-3.5 align-[-2px] text-coeur" /> l’intensité la plus forte, puis une ligne par endroit. Charge = intensité × durée ; 7 jours comparés à sa
          moyenne par semaine (28 jours).
        </p>
      </div>
    </details>
  )
}

/** Petites barres : sa forme des 10 derniers jours demandés jusqu'au jour choisi (hauteur et couleur selon la forme). */
function FormeBars({ entries, day }: { entries: readonly WellnessEntry[]; day: string }) {
  const trend = formeTrend(entries, day)
  const n = trend.filter((x) => x.forme !== null).length
  return (
    <span className="flex items-end gap-[3px]" role="img" aria-label={`Forme des 10 derniers jours demandés : ${n} réponse${n > 1 ? 's' : ''}`} data-testid="forme-barres">
      {trend.map((x) =>
        x.forme !== null ? (
          <span
            key={x.day}
            className={`w-1.5 rounded-sm ${x.day === day ? '' : 'opacity-75'}`}
            style={{ height: `${6 + (x.forme / 10) * 18}px`, background: jauge(x.forme) }}
            title={`${shortDay(x.day)} : forme ${fmt1(x.forme)}`}
          />
        ) : (
          <span key={x.day} className="h-1.5 w-1.5 rounded-full bg-encre/15" title={`${shortDay(x.day)} : pas de réponse`} />
        ),
      )}
    </span>
  )
}

/**
 * Une ligne du tableau (maquette 10) : avatar et nom (vers la fiche, dans le groupe), poste · mot de la forme, forme du jour
 * en grand, quatre notes avec picto maison, gêne en corail, petites barres de forme, charge. Pas de réponse ce jour-là : sa
 * dernière réponse connue, atténuée et datée.
 */
function WellnessRow({
  p,
  groupId,
  row,
  entries,
  day,
  account,
  isToday,
  alert,
  alertCfg,
  hit,
  onOpen,
}: {
  p: Player
  groupId: string
  row: StaffRow | null
  entries: readonly WellnessEntry[]
  day: string
  account: boolean
  isToday: boolean
  alert: string[] | null
  alertCfg: AlertSettings
  hit: AskHit | null
  onOpen: (at: AxisAnchor) => void
}) {
  const e = row?.today
  const f = formeDuJour(e)
  // Pas de réponse ce jour-là : la dernière connue (avant ce jour), ses notes et leurs repères à ce jour-là.
  const lastEntry = !e && row?.lastDay ? (entries.find((x) => x.day === row.lastDay) ?? null) : null
  const lastRow = lastEntry ? staffRow(entries, [], lastEntry.day) : null
  const lastF = formeDuJour(lastEntry)
  const open = (ev: MouseEvent<HTMLElement>) => {
    const r = ev.currentTarget.getBoundingClientRect()
    onOpen({ x: r.left + r.width / 2, top: r.top, bottom: r.bottom })
  }
  const word = f ? formeWord(f.value) : null
  const sub = [p.position ? positionLabel(p.position) : '', word?.word ?? ''].filter(Boolean).join(' · ')
  return (
    <div className={`flex min-w-0 flex-col gap-2 px-3 py-2.5 ${account ? '' : 'opacity-70'}`} data-testid="wellness-ligne">
      <div className="flex min-w-0 items-center gap-2.5">
        <Link to={`/groupes/${groupId}/joueurs/${p.id}?onglet=wellness`} state={{ md: true }} className="flex min-w-0 flex-1 items-center gap-2.5">
          <PlayerAvatar p={p} size={36} />
          <span className="min-w-0">
            <span className="block truncate text-sm leading-tight font-bold">{playerName(p)}</span>
            {sub && <span className="block truncate text-[11.5px] text-doux">{sub}</span>}
          </span>
        </Link>
        {account && (
          <button type="button" className="shrink-0 rounded-lg" aria-label={`Forme du jour et détail du wellness de ${playerName(p)}`} onClick={open}>
            {f || !lastF ? <FormeBadge f={f} /> : <FormeBadge f={lastF} faded title={`Dernière réponse (${shortDay(lastEntry!.day)}) : ${formeTitle(lastF)}`} />}
          </button>
        )}
      </div>
      {account && e && (
        <button type="button" className="grid grid-cols-4 gap-1" aria-label={`Détail du wellness de ${playerName(p)}`} onClick={open}>
          {WELLNESS_ITEMS.map((it) => (
            <NoteChip key={it.key} item={it} value={e.scores[it.key]} tone={row!.tones[it.key]} />
          ))}
        </button>
      )}
      {!account ? (
        <span className="text-[11px] text-muted">Pas d’espace joueur : rien ne lui est demandé.</span>
      ) : !e ? (
        <button type="button" className="flex min-w-0 flex-col gap-1.5 text-left" onClick={open} aria-label={`Dernière réponse et détail du wellness de ${playerName(p)}`}>
          <span className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-puce px-2.5 py-1 font-bold">
              <Icon name="clock" className="h-3.5 w-3.5" />
              {isToday ? 'Pas encore répondu aujourd’hui' : 'Pas de réponse ce jour-là'}
            </span>
            {lastEntry && <span className="text-doux">dernière réponse : {shortDay(lastEntry.day)}</span>}
          </span>
          {lastEntry && lastRow && (
            <span className="grid grid-cols-4 gap-1 opacity-60" data-testid="derniere-reponse">
              {WELLNESS_ITEMS.map((it) => (
                <NoteChip key={it.key} item={it} value={lastEntry.scores[it.key]} tone={lastRow.tones[it.key]} />
              ))}
            </span>
          )}
          {lastEntry && <PainNote entry={lastEntry} className="opacity-60" />}
          {!lastEntry && <span className="text-[11px] text-doux">Aucune réponse sur les 5 dernières semaines.</span>}
        </button>
      ) : (
        <PainNote entry={e} />
      )}
      {alert && (
        <span className="inline-flex w-fit items-center gap-1 rounded-full border border-spread-lo/50 bg-spread-lo/10 px-2 py-0.5 text-[10px] font-bold text-spread-lo" data-testid="wellness-alerte-ligne">
          <WellnessPicto icon="energie-1" size={14} /> {alert.length} jours de suite à {alertCfg.max} ou moins ({notesText(alertCfg.note ? [alertCfg.note] : [])})
        </span>
      )}
      {hit && (
        <span className="text-[11px] text-doux" data-testid="wellness-demande-ligne">
          {/* Notes du matin (ou leur moyenne) : même sens pour toutes, rond selon le code couleur après arrondi. */}
          {hit.values.map((v) => (
            <span key={v.label} className="whitespace-nowrap">
              {`${v.label[0].toUpperCase()}${v.label.slice(1)} `}
              <ToneDot tone={noteTone('moyenne', v.value)} size={7} className="mr-0.5 align-[0px]" />
              {fmt1(v.value)} ·{' '}
            </span>
          ))}
          {hit.day === day ? 'réponse du jour' : `réponse du ${shortDay(hit.day)}`}
        </span>
      )}
      {account && row && (
        <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-3 gap-y-1">
          <FormeBars entries={entries} day={day} />
          <ChargeLine charge={row.charge} className="min-w-0 text-right text-[11px] text-doux" />
        </div>
      )}
    </div>
  )
}

/** Bulle accrochée au doigt : ses 14 derniers jours, ses moyennes, ses séances de la semaine. */
function PlayerBubble({
  p,
  at,
  day,
  entries,
  sessions,
  row,
  alert,
  alertCfg,
  onClose,
}: {
  p: Player
  at: AxisAnchor
  day: string
  entries: WellnessEntry[]
  sessions: WellnessSession[]
  row: StaffRow | null
  alert: string[] | null
  alertCfg: AlertSettings
  onClose: () => void
}) {
  const days = [...entries].filter((e) => e.day <= day).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 14)
  const week = [...sessions].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 8)
  const withPain = days.filter((e) => painMax(e) !== null)
  const forme = formeDuJour(row?.today)
  return (
    <AnchoredBubble at={at} label={`Wellness de ${playerName(p)}`} title={playerName(p)} sub={day === today() ? '14 derniers jours' : `14 jours jusqu’au ${shortDay(day)}`} onClose={onClose} testId="bulle-wellness">
      <div className="flex max-h-[42vh] w-full min-w-0 flex-col gap-2 overflow-y-auto">
        {alert && (
          <p className="rounded-md border border-spread-lo/50 px-2 py-1 text-[11px]" data-testid="bulle-alerte">
            <b className="inline-flex items-center gap-1 text-spread-lo">
              <WellnessPicto icon="energie-1" size={15} /> {alertText({ ...alertCfg, days: alert.length })}
            </b>
            <span className="block text-muted">{[...alert].reverse().map(shortDay).join(' · ')}</span>
          </p>
        )}
        {forme && (
          <div className="flex items-center gap-2 rounded-lg px-2 py-1.5" style={{ background: `color-mix(in srgb, ${jauge(forme.value)} 14%, transparent)` }} data-testid="bulle-forme">
            <span className={`${NUM} text-2xl leading-none`} style={{ color: jaugeTexte(forme.value) }}>
              {fmt1(forme.value)}
            </span>
            <span className="min-w-0 text-[11px] leading-tight">
              <b>
                Forme du jour · <WellnessPicto icon={formeWord(forme.value).icon} size={15} className="-mt-0.5" /> {formeWord(forme.value).word}
              </b>
              <span className="block text-fg/80">
                Notes {fmt1(forme.notes)} de moyenne{forme.pain !== null ? `, gêne ${forme.pain}/10 : −${fmt1(forme.minus)}` : ', pas de gêne'}.
              </span>
              <span className="block text-muted">{FORME_HOW}</span>
            </span>
          </div>
        )}
        {row && (
          <div className="grid grid-cols-4 gap-1 text-center">
            {WELLNESS_ITEMS.map((it) => (
              <div key={it.key} className="rounded-md border border-line px-1 py-1">
                <div className="flex items-center justify-center gap-0.5 text-[9px] text-doux">
                  <WellnessPicto icon={CRIT_PICTO[it.key]} size={12} /> {it.short}
                </div>
                <div className="flex items-center justify-center gap-1 text-[11px] font-bold tabular-nums">
                  <ToneDot tone={noteTone(it.key, row.avg[it.key])} size={7} />
                  {row.avg[it.key] !== null ? fmt1(row.avg[it.key] as number) : '—'}
                </div>
                <div className="text-[8px] text-muted">sa moyenne</div>
              </div>
            ))}
          </div>
        )}
        {days.length === 0 ? (
          <p className="text-xs text-muted">Aucune réponse ces derniers jours.</p>
        ) : (
          <table className="w-full table-fixed text-center text-[11px] tabular-nums">
            <thead className="text-[9px] text-muted">
              <tr>
                <th className="w-[28%] text-left font-normal">Jour</th>
                <th className="font-normal" title={FORME_HOW}>
                  Forme
                </th>
                {WELLNESS_ITEMS.map((it) => (
                  <th key={it.key} className="font-normal">
                    {it.abbr}
                  </th>
                ))}
                <th className="font-normal">Gêne</th>
              </tr>
            </thead>
            <tbody>
              {days.map((e) => {
                const max = painMax(e)
                const fe = formeDuJour(e)
                return (
                  <tr key={e.day} className="border-t border-line">
                    <td className="truncate py-1 text-left">{shortDay(e.day)}</td>
                    <td>{fe ? <span className="rounded px-1 font-bold" style={tint(fe.value)}>{fmt1(fe.value)}</span> : '—'}</td>
                    {WELLNESS_ITEMS.map((it) => {
                      const c = noteTone(it.key, e.scores[it.key])
                      return (
                        <td key={it.key}>
                          <span className="inline-flex items-center justify-center gap-[3px] rounded px-1" style={c ? toneStyle(c, 1.5) : undefined}>
                            <ToneDot tone={c} size={6} />
                            {e.scores[it.key] ?? '—'}
                          </span>
                        </td>
                      )
                    })}
                    <td className="whitespace-nowrap" title={e.pains?.map(painLine).join(' ; ')}>
                      {max !== null && (
                        <span className="inline-flex items-center justify-center gap-[2px] rounded px-0.5 font-bold" style={toneStyle(noteTone('douleur', max) ?? 'moyen', 1.5)}>
                          <ToneDot tone={noteTone('douleur', max)} size={6} />
                          {max}/10
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        {withPain.length > 0 && (
          <div data-testid="bulle-douleurs">
            <div className="text-[10px] font-bold text-muted">Gênes signalées</div>
            <ul className="flex flex-col gap-1 text-[11px]">
              {withPain.map((e) => (
                <li key={e.day}>
                  <span className="text-muted">{shortDay(e.day)}</span>
                  <PainLines pains={e.pains ?? []} toned />
                </li>
              ))}
            </ul>
          </div>
        )}
        {week.length > 0 && (
          <div>
            <div className="text-[10px] font-bold text-muted">Séances récentes</div>
            <ul className="text-[11px]">
              {week.map((s) => (
                <li key={s.id}>
                  {shortDay(s.day)} · intensité {s.rpe}/10 · {s.minutes} min · charge {sessionLoad(s)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </AnchoredBubble>
  )
}

const noteShort = (k: WellnessKey) => WELLNESS_ITEMS.find((x) => x.key === k)?.short.toLowerCase() ?? k

/**
 * Bandeau de l'alerte, au-dessus du tableau : les joueurs à `max` ou moins depuis `days` jours demandés de suite (noms, puis
 * « Voir seulement eux ») ; personne : une petite ligne neutre. « Régler » : ceux qui activent le wellness du groupe.
 */
function AlertBanner({
  cfg,
  alerted,
  gender,
  canSet,
  filterOn,
  onFilter,
  onSettings,
}: {
  cfg: AlertSettings
  alerted: Player[]
  gender: ReturnType<typeof setGender>
  canSet: boolean
  filterOn: boolean
  onFilter: () => void
  onSettings: (at: AxisAnchor) => void
}) {
  const settings = canSet && (
    <button
      type="button"
      className="min-h-9 shrink-0 px-2 text-[11px] font-bold text-accent"
      data-testid="alerte-regler"
      onClick={(ev) => {
        const r = ev.currentTarget.getBoundingClientRect()
        onSettings({ x: r.left + r.width / 2, top: r.top, bottom: r.bottom })
      }}
    >
      Régler
    </button>
  )
  if (!alerted.length)
    return (
      <div className="-my-1 flex items-center justify-between gap-2 text-[11px] text-muted" data-testid="wellness-alerte-vide">
        <span>
          <WellnessPicto icon="energie-1" size={15} className="-mt-0.5 mr-1 text-marque" />
          Alerte : {alertText(cfg)} · {w(gender).aucunJoueur} pour l’instant.
        </span>
        {settings}
      </div>
    )
  return (
    <section className="card flex flex-col gap-1.5 border-spread-lo/60 p-3" data-testid="wellness-alerte">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 text-sm">
          <b className="text-spread-lo">
            <WellnessPicto icon="energie-1" size={16} className="-mt-0.5 mr-1" />À recharger
          </b> · {pluralG(alerted.length, gender)} {alerted.length > 1 ? 'sont' : 'est'} à {cfg.max} ou moins depuis au moins {cfg.days} jours demandés de suite
          <span className="text-muted"> ({notesText(cfg.note ? [cfg.note] : [])})</span>
        </div>
        {settings}
      </div>
      <div className="flex flex-wrap gap-1 text-xs">
        {alerted.map((p) => (
          <span key={p.id} className="rounded-full border border-line px-2 py-0.5 font-bold">
            {playerName(p)}
          </span>
        ))}
      </div>
      <button type="button" className={`${pillClass(filterOn)} self-start`} aria-pressed={filterOn} onClick={onFilter}>
        {filterOn ? 'Voir tout le groupe' : 'Voir seulement l’alerte'}
      </button>
      <p className="text-[10px] text-muted">Jours demandés : du lundi au vendredi (sans les vacances scolaires ni les jours fériés quand la zone est connue) ; un jour demandé sans réponse remet le compte à zéro.</p>
    </section>
  )
}

/** Réglage de l'alerte (bulle accrochée, fond flouté) : seuil, jours de suite, note suivie. Écrit sur le groupe. */
function AlertSettingsBubble({ at, cfg, onSave, onClose }: { at: AxisAnchor; cfg: AlertSettings; onSave: (c: AlertSettings) => void; onClose: () => void }) {
  const set = (patch: Partial<AlertSettings>) => onSave({ ...cfg, ...patch })
  return (
    <AnchoredBubble at={at} label="Régler l’alerte du wellness" title="Alerte du wellness" sub={alertText(cfg)} onClose={onClose} testId="bulle-alerte-reglage">
      <div className="flex w-full min-w-0 flex-col gap-2 text-xs">
        <div>
          <div className="mb-1 text-[10px] font-bold text-muted">Note suivie</div>
          <div className="flex flex-wrap gap-1">
            {([null, ...WELLNESS_ITEMS.map((x) => x.key)] as (WellnessKey | null)[]).map((k) => (
              <button key={k ?? 'moyenne'} type="button" className={pillClass(cfg.note === k)} aria-pressed={cfg.note === k} onClick={() => set({ note: k })}>
                {k ? noteShort(k) : 'moyenne des notes'}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 text-[10px] font-bold text-muted">À … ou moins</div>
          <div className="flex flex-wrap gap-1">
            {ALERT_MAX_CHOICES.map((n) => (
              <button key={n} type="button" className={pillClass(cfg.max === n)} aria-pressed={cfg.max === n} onClick={() => set({ max: n })}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 text-[10px] font-bold text-muted">Jours demandés de suite</div>
          <div className="flex flex-wrap gap-1">
            {ALERT_DAYS_CHOICES.map((n) => (
              <button key={n} type="button" className={pillClass(cfg.days === n)} aria-pressed={cfg.days === n} onClick={() => set({ days: n })}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <p className="text-[10px] text-muted">Pour tout le staff du groupe.</p>
      </div>
    </AnchoredBubble>
  )
}
