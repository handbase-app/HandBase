import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { db, type HBEvent, type Player, type Video } from '../db'
import { shortDate, visibleFor, type FilmedMatch } from '../filmedMatches'
import { filmedSource } from '../filmedMatchesApi'
import { useSportConfig, useSportHas } from '../installation'
import { matchEntries } from '../matchEntries'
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
} from '../playerMatchStats'
import type { MatchsView } from '../tabQuery'
import { useRole } from '../roles'
import { MatchList } from './MatchList'
import { InfoButton, Segmented } from './ui'

/*
 * Onglet « Matchs » de la fiche d'un joueur : ses matchs, chiffres et vidéos ensemble (maquette 98 bis, 28/12 ; avant :
 * onglets « Matchs » et « Vidéos »). Segment « Matchs | Suivi | Autres vidéos » (?matchs=suivi, ?matchs=autres) :
 * - Matchs (src/components/MatchList.tsx) : le lecteur collé en haut, puis les tuiles de la saison (buts, tirs, % au tir,
 *   buts par match ; gardien : arrêts, arrêts par match) et un match par ligne, feuilles FFHB importées (archivées
 *   comprises) et matchs filmés réunis ;
 * - Suivi : buts sur tirs match par match et % au tir sur les 3 derniers matchs (gardien : arrêts), « Début de saison →
 *   maintenant », « Dans la poule » (rang dans son club et dans la compétition) ;
 * - Autres vidéos : les liens ajoutés à la main (`videos`, src/components/Videos.tsx). Sans aucun match : eux seuls.
 * Seulement des faits des feuilles, jamais d'étiquette de jugement. Calculs : src/playerMatchStats.ts, src/matchEntries.ts.
 */

const NO_VIDEOS: Video[] = []

export function PlayerMatchesTab({
  player: p,
  events,
  resolve,
  view: asked,
  onView,
  focus,
  links,
  videos: others,
}: {
  player: Player
  events: HBEvent[]
  resolve: Resolve
  view: MatchsView
  onView: (v: MatchsView) => void
  /** Match à ouvrir dans la liste (?match=<événement>). */
  focus?: string
  /** Nombre de liens vidéo de la fiche (« Autres vidéos »). */
  links: number
  /** Section des liens vidéo de la fiche. */
  videos: ReactNode
}) {
  const role = useRole()
  // Bulle d'aide : la feuille FFHB et les 7 m n'existent qu'au handball (une feuille déjà importée garde ses explications).
  const sportSheets = useSportHas('feuilleMatchFFHB')
  const volley = useSportConfig().sport === 'volley'
  // Liens vidéo des événements calés (▶).
  const synced = useMemo(() => events.filter((e) => !e.deleted && e.matchSheet?.sync).map((e) => e.id), [events])
  const videos = useLiveQuery(() => db.videos.where('targetId').anyOf(synced).toArray(), [synced.join(',')], NO_VIDEOS)
  const lines = useMemo(() => playerMatchLines(events, videos, p.id, resolve), [events, videos, p.id, resolve])
  const [films, setFilms] = useState<FilmedMatch[]>()
  useEffect(() => {
    let live = true
    filmedSource
      .list(p)
      .then((l) => live && setFilms(l))
      .catch(() => live && setFilms([]))
    return () => {
      live = false
    }
  }, [p, events, videos])
  const filmed = useMemo(() => visibleFor(role, films ?? []), [role, films])
  const entries = useMemo(() => matchEntries(lines, filmed), [lines, filmed])
  const sheets = sportSheets || lines.length > 0
  const keeper = lines.length ? isKeeper(lines) : p.position === 'GB'
  // Matchs filmés pas encore lus : rien plutôt qu'un lecteur qui pousserait la liste.
  if (!films) return <div className="py-10 text-center text-sm text-muted">Chargement…</div>
  if (!entries.length) return <>{others}</>
  const view: MatchsView = asked === 'suivi' && !lines.length ? 'liste' : asked
  return (
    <div className="flex flex-col gap-3" data-testid="onglet-matchs">
      <div className={lines.length ? 'w-full max-w-sm' : 'w-full max-w-64'}>
        <Segmented<MatchsView>
          label="Affichage des matchs"
          value={view}
          onChange={onView}
          options={[
            { value: 'liste', label: 'Matchs' },
            ...(lines.length ? [{ value: 'suivi' as const, label: 'Suivi' }] : []),
            { value: 'autres', label: links ? `Autres vidéos (${links})` : 'Autres vidéos' },
          ]}
        />
      </div>
      {view === 'autres' ? (
        others
      ) : view === 'suivi' ? (
        <Follow player={p} events={events} resolve={resolve} lines={lines} keeper={keeper} />
      ) : (
        <MatchList key={p.id} player={p} entries={entries} keeper={keeper} focus={focus}>
          {lines.length > 0 && <Season lines={lines} keeper={keeper} />}
          <div className="section-title -mb-1 flex items-center gap-2">
            Matchs<span className="text-muted">({entries.length})</span>
            <InfoButton title="Matchs">
              {sheets ? (
                <>
                  <p>Chaque match où la fiche est reliée à la feuille de match FFHB importée, du plus récent au plus ancien, y compris les autres matchs de la poule archivés.</p>
                  <p>
                    Score : son équipe d’abord (V victoire, N nul, D défaite). Tirs : buts et tirs non marqués, 7 m compris. 2′ : exclusions de 2 minutes.
                  </p>
                </>
              ) : (
                <>
                  <p>Chaque match filmé où la fiche est reliée, du plus récent au plus ancien.</p>
                  <p>
                    {volley
                      ? 'Score : les sets, son équipe d’abord (V victoire, D défaite), puis chaque set. Chiffres : ses gestes réussis sur ses gestes notés dans la vidéo (service, réception, passe, attaque, contre, défense).'
                      : 'Score : son équipe d’abord (V victoire, N nul, D défaite).'}
                  </p>
                </>
              )}
              <p>
                ▶ : le match est filmé. Toucher la ligne montre ses actions dans l’ordre ; toucher une action la joue en haut, ▶ les enchaîne.
                {sheets && ' Un match sans ▶ mène à sa page.'}
              </p>
              <p>
                Seuls la vidéo et le découpage du match sont repris ici : jamais les conseils, dessins ni sélections des entraîneurs qui ont filmé. {p.sex === 'F' ? 'Elle est reliée' : 'Il est relié'} {sheets ? 'à la feuille du match' : 'au match'}{' '}
                par son numéro de maillot ; une liaison pas encore confirmée par un encadrant est marquée « À confirmer ».
              </p>
            </InfoButton>
          </div>
        </MatchList>
      )}
      {view === 'liste' && lines.length > 0 && <p className="text-[10.5px] text-muted">Source : feuilles de match FFHB.{filmed.length ? ' ▶ = match filmé.' : ''}</p>}
    </div>
  )
}

// ---------- Matchs : tuiles de la saison ----------

function Season({ lines, keeper }: { lines: MatchLine[]; keeper: boolean }) {
  const t = totals(lines)
  const items: [string, string][] = keeper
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
