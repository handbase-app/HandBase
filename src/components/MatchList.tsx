import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Player } from '../db'
import { actionLabel, isNew, matchTitle, minuteOf, momentsFor, playable, scoreAfter, scoreText, shortDate, whenOf, type FilmedAction, type FilmedMatch } from '../filmedMatches'
import { filmedSource } from '../filmedMatchesApi'
import { sorteOf } from '../actionFrise'
import { nomCourt, type Encart } from '../actionEncart'
import { entryFacts, entryHead, entryScore, entrySets, type MatchEntry } from '../matchEntries'
import type { Result } from '../playerMatchStats'
import type { PlayMode } from '../simplePlayer'
import type { CutTable } from '../videoCut'
import { useRole } from '../roles'
import { Icon } from './ui'

// Chargé au premier « ▶ » seulement.
const SimplePlayer = lazy(() => import('./SimplePlayer'))

/*
 * Onglet « Matchs » d'une fiche joueur, vue « Matchs » (maquette 98 bis, 28/12, Geoffroy : « le lecteur est fixe et la
 * liste bouge ») : le lecteur reste collé sous les onglets, seule la liste défile dessous. Une ligne par match (chiffres de
 * la feuille ; ▶ s'il est filmé) ; la toucher ouvre ses actions, toucher une action la joue dans le lecteur du haut.
 * Lecteur simple (maquette 62 v4) : « Tout enchaîner » et « Match entier » à sa droite, ou dessous sur téléphone.
 * Rien n'est téléchargé avant le premier geste. Écran bas (téléphone couché) : le lecteur n'est pas collé, il prendrait
 * toute la hauteur (src/index.css, .lecteur-fixe).
 * Calculs : src/matchEntries.ts, src/filmedMatches.ts ; source des vidéos : src/filmedMatchesApi.ts.
 */

/** Lecteur ouvert : match, adresse de la vidéo, action de départ, façon de lire ; n : ouverture (relance au même réglage). */
type Opened = { code: string; url: string; cut?: CutTable; fallback?: string; start: number; mode: PlayMode; n: number }

const RESULT: Record<Result, { cls: string; label: string }> = {
  V: { cls: 'text-vert-fort', label: 'Victoire' },
  N: { cls: 'text-ambre', label: 'Match nul' },
  D: { cls: 'text-muted', label: 'Défaite' },
}

/** Bas des onglets collés de la fiche (px) : le lecteur se colle dessous (en-tête de l'appli compris sur téléphone). */
function useUnderTabs() {
  const [top, setTop] = useState(105)
  useLayoutEffect(() => {
    const tabs = document.querySelector<HTMLElement>('[data-fiche-onglets]')
    if (!tabs) return
    const measure = () => setTop((parseFloat(getComputedStyle(tabs).top) || 0) + tabs.offsetHeight - 1)
    measure()
    // L'en-tête se remesure de son côté (rotation, bandeau) : lu une fois qu'il l'a fait.
    const later = () => requestAnimationFrame(measure)
    later()
    const ro = new ResizeObserver(later)
    ro.observe(tabs)
    const mo = new MutationObserver(later)
    mo.observe(tabs, { attributes: true, attributeFilter: ['style'] })
    return () => {
      ro.disconnect()
      mo.disconnect()
    }
  }, [])
  return top
}

/** `focus` : match à ouvrir et à montrer (identifiant de l'événement, ?match=…). */
export function MatchList({ player, entries, keeper, focus, children }: { player: Player; entries: MatchEntry[]; keeper: boolean; focus?: string; children?: ReactNode }) {
  const role = useRole()
  const [openId, setOpenId] = useState<string | null>()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [opened, setOpened] = useState<Opened>()
  // Action en cours dans le lecteur (ligne marquée dans la liste ; -1 : avant la première, match entier).
  const [cur, setCur] = useState<number>()
  const top = useUnderTabs()
  const zone = useRef<HTMLDivElement>(null)

  const focused = focus && entries.some((e) => e.id === focus) ? focus : undefined
  // Match visé : amené sous le lecteur collé.
  useEffect(() => {
    if (!focused) return
    const el = document.getElementById(`match-${focused}`)
    if (!el) return
    const box = el.closest<HTMLElement>('.md-panel')
    const fixe = zone.current && getComputedStyle(zone.current).position === 'sticky' ? zone.current.offsetHeight : 0
    const margin = Math.max(0, top) + fixe + 12
    const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    if (box) box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - margin, behavior })
    else window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - margin, behavior })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused])

  const filmed = entries.filter((e) => e.filmed)
  // Par défaut, le match visé, sinon le dernier match filmé, est ouvert ; null : tous fermés.
  const current = openId === undefined ? (focused ?? filmed[0]?.id ?? null) : openId
  // Match du lecteur : celui qui se lit ; avant le premier geste, le match ouvert dans la liste.
  const shown = (opened && filmed.find((e) => e.id === opened.code)) ?? filmed.find((e) => e.id === current) ?? filmed[0]

  const play = async (m: FilmedMatch, start: number, mode: PlayMode) => {
    if (!navigator.onLine) return setNote('Hors ligne : la vidéo pourra se lire une fois la connexion revenue.')
    setNote('')
    setBusy(true)
    try {
      const src = await filmedSource.videoUrl(m.code)
      if (!src) return setNote('Cette vidéo n’est pas lisible pour l’instant. Réessaie plus tard.')
      setCur(mode === 'whole' ? undefined : start)
      setOpened((o) => ({ code: m.code, url: src.url, cut: src.cut, fallback: src.fallback, start, mode, n: (o?.n ?? 0) + 1 }))
    } catch {
      setNote('La vidéo n’a pas pu être ouverte (connexion ?). Réessaie plus tard.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {shown?.filmed && (
        <div ref={zone} data-lecteur-fixe className="lecteur-fixe -mx-4 border-b border-line bg-bg" style={{ top }}>
          <PlayerZone key={shown.id} e={shown} m={shown.filmed} qui={nomCourt(player.firstName, player.lastName)} opened={opened} busy={busy} note={note} cur={opened ? cur : undefined} onIndex={setCur} onPlay={(i, mode) => play(shown.filmed!, i, mode)} />
        </div>
      )}
      {children}
      <ul className="flex flex-col gap-2" aria-label="Matchs, du plus récent au plus ancien">
        {entries.map((e) => (
          <MatchRow
            key={e.id}
            e={e}
            keeper={keeper}
            open={current === e.id}
            busy={busy}
            canConfirm={role !== 'observateur'}
            cur={opened?.code === e.id ? cur : undefined}
            onToggle={() => setOpenId(current === e.id ? null : e.id)}
            onPlay={(i, mode) => {
              setOpenId(e.id)
              void play(e.filmed!, i, mode)
            }}
          />
        ))}
      </ul>
    </>
  )
}

/** Lecteur collé : la vidéo (case noire à sa taille avant le premier geste), le match, l'action en cours, les deux boutons. */
function PlayerZone({
  e,
  m,
  qui,
  opened,
  busy,
  note,
  cur,
  onIndex,
  onPlay,
}: {
  e: MatchEntry
  m: FilmedMatch
  /** Nom court du joueur de la fiche (« Hugo M. ») pour l'encart. */
  qui?: string
  opened?: Opened
  busy: boolean
  note: string
  cur?: number
  onIndex: (i: number) => void
  onPlay: (start: number, mode: PlayMode) => void
}) {
  const actions = useMemo(() => playable(m), [m])
  const moments = useMemo(() => momentsFor(m), [m])
  // Frise du match entier (maquette 75) : ses actions, dans le même ordre que les moments.
  const frise = useMemo(() => ({ instants: actions.map((a) => a.instant), sortes: actions.map(sorteOf) }), [actions])
  // Encart de l'action en cours (maquette 76) : ses actions ; sur le match entier, tout le déroulé de la feuille.
  const siens = useMemo<Encart[]>(
    () =>
      actions.map((a) => ({
        instant: a.instant,
        texte: actionLabel(a),
        qui,
        minute: minuteOf(a.temps),
        set: a.set,
        score: scoreText(scoreAfter(a)) || undefined,
        plus: a.plus,
        teinte: sorteOf(a),
      })),
    [actions, qui],
  )
  const encarts = opened?.mode === 'whole' && m.deroule?.length ? m.deroule : siens
  // « Tir · 7’ · 3–3 », volley « Attaque réussie · Set 2 · 14–11 » (mêmes mots que la liste).
  const caption = (i: number) => {
    const a = actions[i]
    if (!a) return null
    // ’ plutôt que ′ : le ′ de Barlow laisse un blanc avant le « · » (même choix que la maquette 62).
    return [actionLabel(a), whenOf(a, '’'), scoreText(scoreAfter(a))].filter(Boolean).join(' · ')
  }
  const now = (cur !== undefined && caption(cur)) || (opened?.mode === 'whole' ? 'Match entier' : `${actions.length} action${actions.length > 1 ? 's' : ''}`)
  const noir = 'aspect-video w-full bg-black @2xl:rounded-md'
  return (
    <div className="flex flex-col @2xl:px-4 @2xl:pt-3">
      {/* Toute la largeur (29/12, Geoffroy) ; bornée seulement si l'écran est bas : la liste garde sa place dessous. */}
      <div className="lecteur-fixe-video mx-auto w-full shrink-0">
        {opened ? (
          <Suspense fallback={<div className={noir} />}>
            <SimplePlayer key={opened.n} url={opened.url} cut={opened.cut} fallback={opened.fallback} moments={moments} start={opened.start} mode={opened.mode} caption={caption} onIndex={onIndex} frise={frise} encarts={encarts} colle />
          </Suspense>
        ) : (
          <button type="button" disabled={busy} onClick={() => onPlay(0, 'chain')} className={`${noir} flex items-center justify-center`} aria-label={`Regarder ses actions : ${matchTitle(m)}`}>
            {busy ? (
              <span className="h-9 w-9 animate-spin rounded-full border-[3px] border-white/25 border-t-white/90" aria-hidden />
            ) : (
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/20 text-white">
                <Icon name="play" className="h-6 w-6" filled />
              </span>
            )}
          </button>
        )}
      </div>
      {/* Sous la vidéo : l'action en cours, puis les boutons (à droite sur la même ligne quand il y a la place). */}
      <div className="px-4 py-2 @2xl:px-0">
        <div className="flex min-w-0 flex-col @2xl:flex-row @2xl:items-center @2xl:gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[11.5px] text-muted" title={matchTitle(m)}>
              Contre {entryHead(e).opponent} · {shortDate(m.date)}
            </div>
            <div className="truncate text-sm font-bold @2xl:text-base" aria-live="polite">
              {now}
            </div>
          </div>
          <div className="mt-1.5 flex shrink-0 gap-1.5 @2xl:mt-0">
            <button type="button" disabled={busy} onClick={() => onPlay(0, 'chain')} className="btn btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap">
              <Icon name="play" className="h-3.5 w-3.5" filled />
              Tout enchaîner
            </button>
            <button type="button" disabled={busy} onClick={() => onPlay(0, 'whole')} className="btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap" title="Toute la vidéo du match, d’un bout à l’autre">
              Match entier
            </button>
          </div>
        </div>
        {note && (
          <p className="mt-1.5 text-[11px] text-amber-200" role="status">
            {note}
          </p>
        )}
      </div>
    </div>
  )
}

/** Un match : filmé, la ligne ouvre ses actions et ▶ les enchaîne ; pas filmé, elle mène à la page du match. */
function MatchRow({
  e,
  keeper,
  open,
  busy,
  canConfirm,
  cur,
  onToggle,
  onPlay,
}: {
  e: MatchEntry
  keeper: boolean
  open: boolean
  busy: boolean
  canConfirm: boolean
  cur?: number
  onToggle: () => void
  onPlay: (start: number, mode: PlayMode) => void
}) {
  const m = e.filmed
  const h = entryHead(e)
  const r = h.result ? RESULT[h.result] : undefined
  const facts = entryFacts(e, keeper)
  const sets = entrySets(e)
  const where = [shortDate(e.date), h.home ? 'dom.' : 'ext.', h.competition, h.num ? `n° ${h.num}` : ''].filter(Boolean).join(' · ')
  const head = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="min-w-0 text-sm leading-snug font-bold break-words">{h.opponent}</span>
          {m && isNew(m) && <span className="rounded-full bg-accent px-1.5 py-px text-[9px] font-extrabold tracking-wide text-[var(--color-on-primary,white)] uppercase">Nouveau</span>}
          {m && !m.confirme && canConfirm && <span className="rounded-full border border-line px-1.5 py-px text-[9px] font-bold text-muted">À confirmer</span>}
        </span>
        <span className="mt-0.5 block text-[11px] text-muted">{where}</span>
        {sets && <span className="mt-0.5 block text-[11px] text-muted tabular-nums">{sets}</span>}
        {facts && <span className="mt-0.5 block text-[11.5px]">{facts}</span>}
      </span>
      <span className={`shrink-0 text-[13px] font-bold whitespace-nowrap tabular-nums ${r?.cls ?? ''}`} title={r && h.score ? `${r.label} ${scoreText(h.score)}` : undefined}>
        {entryScore(h)}
      </span>
    </>
  )
  const id = `match-actions-${e.id}`
  if (!m)
    return (
      <li id={`match-${e.id}`} className="rounded-md border border-line bg-panel">
        <Link to={`/evenements/${e.id}`} className="flex min-h-[44px] items-start gap-3 p-2.5 pr-3 hover:bg-panel-2" title={`Voir le match contre ${h.opponent} (pas filmé)`}>
          {head}
          {/* Même place que ▶ : les scores restent alignés. */}
          <span className="w-8 shrink-0" aria-hidden />
        </Link>
      </li>
    )
  const actions = playable(m)
  return (
    <li id={`match-${e.id}`} className="rounded-md border border-line bg-panel-2">
      <div className="flex items-start gap-3 pr-3">
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={id} className="flex min-w-0 flex-1 items-start gap-3 py-2.5 pl-2.5 text-left">
          {head}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onPlay(0, 'chain')}
          className="mt-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-marque-douce text-marque-forte hover:brightness-95"
          aria-label={`Enchaîner ses actions du match contre ${h.opponent}`}
          title="Enchaîner ses actions de ce match"
        >
          <Icon name="play" className="h-3.5 w-3.5" filled />
        </button>
      </div>
      {open && (
        <div id={id} className="border-t border-line px-2.5 pt-2 pb-2.5">
          <ol className="flex flex-col gap-1" aria-label={`Ses actions : ${matchTitle(m)}`}>
            {actions.map((a, i) => (
              <li key={i}>
                <ActionRow a={a} disabled={busy} on={cur === i} onPlay={() => onPlay(i, 'one')} />
              </li>
            ))}
          </ol>
          {e.line && (
            <Link to={`/evenements/${e.id}`} className="mt-1.5 inline-flex min-h-[32px] items-center gap-1 px-1 text-[11.5px] font-bold text-accent hover:underline">
              Page du match
              <Icon name="chevron" className="h-3 w-3" />
            </Link>
          )}
        </div>
      )}
    </li>
  )
}

function ActionRow({ a, disabled, on, onPlay }: { a: FilmedAction; disabled: boolean; on: boolean; onPlay: () => void }) {
  const min = minuteOf(a.temps)
  const label = actionLabel(a)
  const s = scoreText(scoreAfter(a))
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPlay}
      aria-current={on || undefined}
      className={`flex min-h-[40px] w-full items-center gap-2.5 rounded border bg-panel px-2 py-1.5 text-left text-xs hover:border-accent ${on ? 'border-accent bg-accent/10' : 'border-transparent'}`}
      title={`${label}${a.set ? ` au set ${a.set}` : min ? ` à la ${min}e minute` : ''} — jouer ce passage`}
    >
      <span className="w-9 shrink-0 text-right font-bold text-muted whitespace-nowrap tabular-nums">{whenOf(a)}</span>
      <span className="min-w-0 flex-1 truncate font-bold">{label}</span>
      {s && <span className="shrink-0 text-muted tabular-nums">{s}</span>}
      <Icon name="play" className="h-3.5 w-3.5 shrink-0 text-accent" filled />
    </button>
  )
}
