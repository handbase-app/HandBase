import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { db, type HBEvent, type Player, type Video } from '../db'
import { shortDate } from '../filmedMatches'
import {
  isKeeper,
  ordinal,
  pctText,
  perMatchText,
  playerMatchLines,
  poolRanks,
  rollingMean,
  rollingPct,
  startVsNow,
  totals,
  type MatchLine,
  type Rank,
  type Resolve,
  type Result,
} from '../playerMatchStats'
import type { MatchsView } from '../tabQuery'
import { Icon, InfoButton, Segmented } from './ui'

/*
 * Onglet « Matchs » de la fiche d'un joueur (maquette 61, écrans 2 et 2b) : ses matchs d'après les feuilles FFHB importées
 * avec les événements (archivés compris), segment « Liste | Suivi » (?matchs=suivi).
 * - Liste : tuiles de la saison (buts, tirs, % au tir, buts par match ; gardien : arrêts, arrêts par match), puis un match
 *   par ligne, du plus récent au plus ancien : date, adversaire, dom. / ext., score de son équipe d'abord (V vert, N ambre,
 *   D gris), buts / tirs (gardien : arrêts), 2′, ▶ si la vidéo du match est calée (mène à l'onglet Vidéos sur ce match).
 * - Suivi : buts sur tirs match par match et % au tir sur les 3 derniers matchs (gardien : arrêts), « Début de saison →
 *   maintenant », « Dans la poule » (rang dans son club et dans la compétition).
 * Seulement des faits des feuilles, jamais d'étiquette de jugement. Calculs : src/playerMatchStats.ts.
 */

const NO_VIDEOS: Video[] = []

export function PlayerMatchesTab({
  player: p,
  events,
  resolve,
  view,
  onView,
  onPlay,
}: {
  player: Player
  events: HBEvent[]
  resolve: Resolve
  view: MatchsView
  onView: (v: MatchsView) => void
  /** « ▶ » d'un match filmé : onglet Vidéos sur ce match. */
  onPlay: (eventId: string) => void
}) {
  // Liens vidéo des événements calés (▶).
  const synced = useMemo(() => events.filter((e) => !e.deleted && e.matchSheet?.sync).map((e) => e.id), [events])
  const videos = useLiveQuery(() => db.videos.where('targetId').anyOf(synced).toArray(), [synced.join(',')], NO_VIDEOS)
  const lines = useMemo(() => playerMatchLines(events, videos, p.id, resolve), [events, videos, p.id, resolve])
  const keeper = isKeeper(lines)
  if (!lines.length) return <div className="card p-4 text-center text-xs text-muted">Aucune feuille de match ne {p.sex === 'F' ? 'la' : 'le'} relie pour l’instant.</div>
  return (
    <div className="flex flex-col gap-3">
      <div className="w-44">
        <Segmented<MatchsView>
          label="Affichage des matchs"
          value={view}
          onChange={onView}
          options={[
            { value: 'liste', label: 'Liste' },
            { value: 'suivi', label: 'Suivi' },
          ]}
        />
      </div>
      {view === 'liste' ? <MatchList lines={lines} keeper={keeper} onPlay={onPlay} /> : <Follow player={p} events={events} resolve={resolve} lines={lines} keeper={keeper} />}
    </div>
  )
}

// ---------- Liste ----------

function Tiles({ items }: { items: [string, string][] }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {items.map(([v, l]) => (
        <div key={l} className="card flex flex-col items-center justify-center px-1 py-2.5 text-center">
          <span className="font-cond text-[24px] leading-none font-extrabold text-marque-forte tabular-nums">{v}</span>
          <span className="mt-1 text-[10.5px] leading-tight text-muted">{l}</span>
        </div>
      ))}
    </div>
  )
}

const RESULT: Record<Result, { cls: string; label: string }> = {
  V: { cls: 'text-vert-fort', label: 'Victoire' },
  N: { cls: 'text-ambre', label: 'Match nul' },
  D: { cls: 'text-muted', label: 'Défaite' },
}

function MatchList({ lines, keeper, onPlay }: { lines: MatchLine[]; keeper: boolean; onPlay: (id: string) => void }) {
  const t = totals(lines)
  const recent = [...lines].reverse()
  const anyFilmed = lines.some((l) => l.filmed)
  const cols = 'grid grid-cols-[2.4rem_minmax(0,1fr)_4.1rem_2.9rem_1.1rem_1.75rem] items-center gap-x-1.5'
  return (
    <>
      <Tiles
        items={
          keeper
            ? [
                [String(t.matchs), t.matchs > 1 ? 'matchs' : 'match'],
                [String(t.arrets), t.arrets > 1 ? 'arrêts' : 'arrêt'],
                [perMatchText(t.arretsParMatch), 'arrêts / match'],
                [String(t.buts), t.buts > 1 ? 'buts' : 'but'],
              ]
            : [
                [String(t.buts), t.buts > 1 ? 'buts' : 'but'],
                [String(t.tirs), t.tirs > 1 ? 'tirs' : 'tir'],
                [pctText(t.pct), 'au tir'],
                [perMatchText(t.butsParMatch), 'buts / match'],
              ]
        }
      />
      <div className="card px-3 py-2.5">
        <div className="section-title flex items-center gap-2">
          Matchs de la saison · feuilles FFHB
          <InfoButton title="Matchs de la saison">
            <p>Chaque match où la fiche est reliée à la feuille de match FFHB importée, du plus récent au plus ancien, y compris les autres matchs de la poule archivés.</p>
            <p>
              Score : son équipe d’abord (V victoire, N nul, D défaite). Tirs : buts et tirs non marqués, 7 m compris. 2′ : exclusions de 2 minutes. ▶ : la vidéo
              du match est calée, ses actions sont dans l’onglet Vidéos.
            </p>
          </InfoButton>
        </div>
        <div className={`${cols} border-b border-line pb-1 text-[10px] font-bold text-muted`}>
          <span>Date</span>
          <span>Contre</span>
          <span className="text-right">Score</span>
          <span className="text-right">{keeper ? 'Arrêts' : 'Buts/tirs'}</span>
          <span className="text-right">2′</span>
          <span />
        </div>
        <ul className="divide-y divide-line">
          {recent.map((l) => {
            const r = l.result ? RESULT[l.result] : undefined
            const extra = [
              l.home ? 'dom.' : 'ext.',
              keeper && l.buts ? `${l.buts} ${l.buts > 1 ? 'buts' : 'but'}` : '',
              l.sept ? `${l.sept} à 7 m` : '',
              l.avert ? `${l.avert} avert.` : '',
              l.disq ? 'disq.' : '',
            ].filter(Boolean)
            return (
              <li key={l.eventId} className={`${cols} min-h-[44px] py-1.5 text-[12.5px]`}>
                <span className="text-[11.5px] text-muted tabular-nums">{shortDate(l.date)}</span>
                <Link to={`/evenements/${l.eventId}`} className="min-w-0 hover:underline" title={`Voir le match contre ${l.opponent}`}>
                  <span className="block truncate font-bold">{l.opponent}</span>
                  <span className="block truncate text-[10.5px] text-muted">{extra.join(' · ')}</span>
                </Link>
                <span className={`text-right font-bold whitespace-nowrap tabular-nums ${r?.cls ?? ''}`} title={r && l.score ? `${r.label} ${l.score[0]}–${l.score[1]}` : undefined}>
                  {l.result && <span className="mr-1 text-[10px]">{l.result}</span>}
                  {l.score ? `${l.score[0]}-${l.score[1]}` : '–'}
                </span>
                <span className="text-right font-bold tabular-nums">{keeper ? l.arrets : `${l.buts}/${l.tirs}`}</span>
                <span className="text-right tabular-nums">{l.deux || ''}</span>
                {l.filmed ? (
                  <button
                    type="button"
                    onClick={() => onPlay(l.eventId)}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-marque-douce text-marque-forte hover:brightness-95"
                    aria-label={`Voir les actions filmées du match contre ${l.opponent}`}
                    title="Match filmé : ses actions dans l’onglet Vidéos"
                  >
                    <Icon name="play" className="h-3.5 w-3.5" filled />
                  </button>
                ) : (
                  <span />
                )}
              </li>
            )
          })}
        </ul>
        <p className="mt-2 text-[10.5px] text-muted">Source : feuilles de match FFHB.{anyFilmed ? ' ▶ = match filmé, ses actions sont dans l’onglet Vidéos.' : ''}</p>
      </div>
    </>
  )
}

// ---------- Suivi ----------

function Follow({ player: p, events, resolve, lines, keeper }: { player: Player; events: HBEvent[]; resolve: Resolve; lines: MatchLine[]; keeper: boolean }) {
  // Clubs des fiches reliées (rang « dans son club ») : lus seulement ici.
  const ids = useMemo(() => [...new Set(events.flatMap((e) => (e.deleted ? [] : (e.matchSheet?.players ?? []).flatMap((sp) => (sp.playerId ? [resolve(sp.playerId)] : [])))))], [events, resolve])
  const clubs = useLiveQuery(async () => new Map((await db.players.bulkGet(ids)).flatMap((x) => (x?.club ? [[x.id, x.club] as const] : []))), [ids.join(',')])
  const ranks = useMemo(() => (clubs ? poolRanks(events, p.id, { resolve, clubOf: (id) => clubs.get(id) }) : undefined), [events, p.id, resolve, clubs])
  const sv = startVsNow(lines)
  const fem = p.sex === 'F'
  const club = p.club || lines.at(-1)?.team
  const unit = keeper ? 'Arrêts' : 'Buts'
  return (
    <>
      <div className="card px-3 py-3">
        <div className="section-title">{keeper ? 'Arrêts, match par match' : 'Buts et tirs, match par match'}</div>
        <FollowChart lines={lines} keeper={keeper} />
      </div>

      {sv && (
        <div>
          <div className="section-title">Début de saison → maintenant</div>
          <div className="grid grid-cols-2 gap-2">
            {keeper ? (
              <Trend label="Arrêts / match" a={perMatchText(sv.start.arretsParMatch)} b={perMatchText(sv.now.arretsParMatch)} />
            ) : (
              <>
                <Trend label="Buts / match" a={perMatchText(sv.start.butsParMatch)} b={perMatchText(sv.now.butsParMatch)} />
                <Trend label="% au tir" a={pctText(sv.start.pct)} b={pctText(sv.now.pct)} />
              </>
            )}
            <Trend label="Exclusions 2′" a={String(sv.start.deux)} b={String(sv.now.deux)} />
          </div>
          <p className="mt-1.5 text-[10.5px] text-muted">
            {sv.k > 1 ? `${sv.k} premiers matchs → ${sv.k} derniers` : 'Premier match → dernier'} ({lines.length} matchs).
          </p>
        </div>
      )}

      {ranks && (ranks.club || ranks.pool) && (
        <div>
          <div className="section-title">Dans la poule</div>
          <div className="grid grid-cols-2 gap-2">
            {ranks.club && <RankTile label={`${unit} · ${club ?? 'son club'}`} r={ranks.club} fem={fem} by={ranks.by} />}
            {ranks.pool && <RankTile label={`${unit} · ${keeper ? (fem ? 'gardiennes' : 'gardiens') : 'la poule'}`} r={ranks.pool} fem={fem} by={ranks.by} />}
          </div>
          {ranks.competition && <p className="mt-1.5 text-[10.5px] text-muted">{ranks.competition} · joueurs reliés à leur fiche.</p>}
        </div>
      )}

      <p className="text-[10.5px] text-muted">
        Seulement des faits des feuilles de match : buts, tirs, 7 m{keeper ? ', arrêts' : ''} et exclusions de 2 minutes. Mis à jour à chaque nouvelle feuille importée.
      </p>
    </>
  )
}

function Trend({ label, a, b }: { label: string; a: string; b: string }) {
  return (
    <div className="card px-3 py-2">
      <div className="text-[10.5px] text-muted">{label}</div>
      <div className="font-cond text-[20px] leading-tight font-extrabold tabular-nums">
        {a} <span className="text-muted">→</span> {b}
      </div>
    </div>
  )
}

function RankTile({ label, r, fem, by }: { label: string; r: Rank; fem: boolean; by: 'buts' | 'arrets' }) {
  return (
    <div className="card px-3 py-2">
      <div className="truncate text-[10.5px] text-muted" title={label}>
        {label}
      </div>
      <div className="font-cond text-[20px] leading-tight font-extrabold tabular-nums">
        {ordinal(r.rank, fem)}
        <span className="text-[13px] font-bold text-muted">
          {' '}
          sur {r.of}
          {r.tie ? ' (ex æquo)' : ''}
        </span>
      </div>
      <div className="text-[10.5px] text-muted">
        {r.value.toLocaleString('fr-FR')} {by === 'arrets' ? (r.value > 1 ? 'arrêts' : 'arrêt') : r.value > 1 ? 'buts' : 'but'}
      </div>
    </div>
  )
}

/**
 * Graphique du Suivi (SVG maison) : une colonne par match, dans l'ordre. Joueur de champ : tirs (barre claire) et buts
 * (barre pleine, devant), « buts/tirs » au-dessus, courbe du % au tir sur les 3 derniers matchs (0 à 100 %, échelle à
 * part). Gardien : arrêts (barre pleine) et courbe de la moyenne des arrêts sur les 3 derniers matchs (même échelle).
 */
export function FollowChart({ lines, keeper }: { lines: MatchLine[]; keeper: boolean }) {
  const n = lines.length
  const W = Math.max(300, n * 30 + 26)
  const H = 150
  const top = 16
  const bottom = 22
  const left = 8
  const right = 8
  const ch = H - top - bottom
  const gw = (W - left - right) / n
  const bw = Math.min(16, gw * 0.56)
  const max = Math.max(1, ...lines.map((l) => (keeper ? l.arrets : l.tirs)))
  const y = (v: number) => top + ch * (1 - v / max)
  const cx = (i: number) => left + gw * (i + 0.5)
  const curve = keeper ? rollingMean(lines.map((l) => l.arrets)).map((v) => y(v)) : rollingPct(lines).map((p) => (p === undefined ? undefined : top + ch * (1 - p)))
  const pts = curve.flatMap((v, i) => (v === undefined ? [] : [[cx(i), v] as const]))
  const last = keeper ? rollingMean(lines.map((l) => l.arrets)).at(-1) : rollingPct(lines).at(-1)
  const label = keeper
    ? `Arrêts par match : ${lines.map((l) => `${shortDate(l.date)} ${l.arrets}`).join(', ')}`
    : `Buts sur tirs par match : ${lines.map((l) => `${shortDate(l.date)} ${l.buts} sur ${l.tirs}`).join(', ')}`
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" style={{ minWidth: Math.min(W, 520) }} role="img" aria-label={label}>
        <line x1={left} x2={W - right} y1={top + ch} y2={top + ch} stroke="var(--color-line)" strokeWidth="1" />
        {lines.map((l, i) => {
          const x = cx(i) - bw / 2
          const main = keeper ? l.arrets : l.buts
          return (
            <g key={l.eventId}>
              <title>{keeper ? `${shortDate(l.date)} · ${l.opponent} : ${l.arrets} arrêt${l.arrets > 1 ? 's' : ''}` : `${shortDate(l.date)} · ${l.opponent} : ${l.buts} but${l.buts > 1 ? 's' : ''} sur ${l.tirs} tir${l.tirs > 1 ? 's' : ''}`}</title>
              {!keeper && l.tirs > 0 && <rect x={x} y={y(l.tirs)} width={bw} height={top + ch - y(l.tirs)} rx="2" fill="var(--marque)" opacity="0.25" />}
              {main > 0 && <rect x={x} y={y(main)} width={bw} height={top + ch - y(main)} rx="2" fill="var(--marque)" />}
              <text x={cx(i)} y={y(keeper ? l.arrets : l.tirs) - 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="var(--color-fg)">
                {keeper ? l.arrets : `${l.buts}/${l.tirs}`}
              </text>
              <text x={cx(i)} y={H - 8} textAnchor="middle" fontSize="7.5" fill="var(--color-muted)">
                {shortDate(l.date).slice(0, 5)}
              </text>
            </g>
          )
        })}
        {pts.length > 1 && <polyline points={pts.map(([a, b]) => `${a},${b}`).join(' ')} fill="none" stroke="var(--vert)" strokeWidth="1.8" strokeLinejoin="round" />}
        {pts.map(([a, b], i) => (
          <circle key={i} cx={a} cy={b} r="2.4" fill="var(--color-panel)" stroke="var(--vert)" strokeWidth="1.5" />
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted">
        <span className="inline-flex items-center gap-1">
          <i className="inline-block h-2.5 w-2.5 rounded-sm bg-marque" /> {keeper ? 'arrêts' : 'buts'}
        </span>
        {!keeper && (
          <span className="inline-flex items-center gap-1">
            <i className="inline-block h-2.5 w-2.5 rounded-sm bg-marque opacity-25" /> tirs
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <i className="inline-block h-0.5 w-3 bg-vert" /> {keeper ? 'arrêts / match' : '% au tir'} (3 derniers matchs)
          {last !== undefined && <b className="text-fg">{keeper ? ` : ${perMatchText(last)}` : ` : ${pctText(last)}`}</b>}
        </span>
      </div>
    </div>
  )
}
