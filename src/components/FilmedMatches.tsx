import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import type { Player } from '../db'
import {
  actionLabel,
  isNew,
  matchLine,
  matchTitle,
  minuteOf,
  momentsFor,
  playable,
  scoreAfter,
  scoreText,
  summary,
  visibleFor,
  type FilmedAction,
  type FilmedMatch,
} from '../filmedMatches'
import { filmedSource } from '../filmedMatchesApi'
import { sorteOf } from '../actionFrise'
import { nomCourt, type Encart } from '../actionEncart'
import { useRole } from '../roles'
import { Icon, InfoButton } from './ui'
import type { PlayMode } from '../simplePlayer'
import type { CutTable } from '../videoCut'

// Chargé au premier « ▶ » seulement.
const SimplePlayer = lazy(() => import('./SimplePlayer'))

/*
 * « Matchs filmés » en tête de l'onglet Vidéos d'une fiche joueur (maquette 14, direction A) : une carte par match (qui
 * contre qui, catégorie, date, score, résumé factuel, « Nouveau »), la plus récente ouverte ; dedans, ses actions dans
 * l'ordre du match (minute, type, score). Toucher une action la joue dans le lecteur simple posé en tête du match
 * (maquette 62 v4 : ⏮ ⏭ et ralenti sur l'image, rien d'autre), « Tout enchaîner » les enchaîne, « Match entier » lit la
 * vidéo d'un bout à l'autre (⏮ ⏭ sautent alors d'une action du joueur à l'autre).
 * Calculs et règles de visibilité : src/filmedMatches.ts ; source : src/filmedMatchesApi.ts (rien en installation réelle
 * tant que le service de lecture n'est pas en ligne : la section ne s'affiche pas).
 */

/** Lecteur ouvert : match, adresse de la vidéo, action de départ, façon de lire ; n : ouverture (relance au même réglage). */
type Opened = { code: string; url: string; cut?: CutTable; fallback?: string; start: number; mode: PlayMode; n: number }

/**
 * `focus` : match à ouvrir et à montrer (identifiant de l'événement, ?match=… : « ▶ » d'un match de l'onglet Matchs).
 */
export function FilmedMatches({ player, focus }: { player: Player; focus?: string }) {
  const role = useRole()
  const [list, setList] = useState<FilmedMatch[]>()
  const [openCode, setOpenCode] = useState<string | null>()
  const [busy, setBusy] = useState<string>()
  const [note, setNote] = useState('')
  const [opened, setOpened] = useState<Opened>()
  // Action en cours dans le lecteur (ligne marquée dans la liste).
  const [cur, setCur] = useState<number>()

  useEffect(() => {
    let live = true
    setList(undefined)
    filmedSource
      .list(player)
      .then((l) => live && setList(l))
      .catch(() => live && setList([]))
    return () => {
      live = false
    }
  }, [player])

  const shown = list ? visibleFor(role, list) : []
  const focused = focus && shown.some((m) => m.code === focus) ? focus : undefined
  // Match visé (« ▶ » de l'onglet Matchs) : amené sous les onglets une fois la liste lue.
  useEffect(() => {
    if (!focused) return
    const el = document.getElementById(`filmed-card-${focused}`)
    if (!el) return
    // Sous les onglets collés de la fiche (sous l'en-tête de l'appli, ou en haut du panneau de droite sur ordinateur).
    const tabs = document.querySelector<HTMLElement>('[data-fiche-onglets]')
    const box = el.closest<HTMLElement>('.md-panel')
    const margin = (tabs ? Math.max(0, parseFloat(tabs.style.top) || 0) + tabs.offsetHeight : 60) + 12
    const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    if (box) box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - margin, behavior })
    else window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - margin, behavior })
  }, [focused, list])
  if (!shown.length) return null
  // Par défaut, le match visé, sinon le plus récent, est ouvert ; null : tous fermés.
  const current = openCode === undefined ? (focused ?? shown[0].code) : openCode

  const play = async (m: FilmedMatch, start: number, mode: PlayMode) => {
    if (!navigator.onLine) return setNote('Hors ligne : la vidéo pourra se lire une fois la connexion revenue.')
    setNote('')
    setBusy(m.code)
    try {
      const src = await filmedSource.videoUrl(m.code)
      if (!src) return setNote('Cette vidéo n’est pas lisible pour l’instant. Réessaie plus tard.')
      setCur(mode === 'whole' ? undefined : start)
      setOpened((o) => ({ code: m.code, url: src.url, cut: src.cut, fallback: src.fallback, start, mode, n: (o?.n ?? 0) + 1 }))
    } catch {
      setNote('La vidéo n’a pas pu être ouverte (connexion ?). Réessaie plus tard.')
    } finally {
      setBusy(undefined)
    }
  }

  const what = player.sex === 'F' ? 'cette joueuse' : 'ce joueur'
  return (
    <div className="card mb-3 p-4" data-voir="video:matchs">
      <div className="section-title flex items-center gap-2">
        <Icon name="video" className="h-3.5 w-3.5" />
        Matchs filmés<span className="text-muted">({shown.length})</span>
        <InfoButton title="Matchs filmés">
          <p>
            Les matchs filmés et découpés avec Studio où l’on voit {what}, du plus récent au plus ancien. Dans chaque match, ses actions dans l’ordre : toucher une
            action la joue, « Tout enchaîner » les montre l’une après l’autre.
          </p>
          <p>
            Seuls la vidéo et le découpage du match sont repris ici : jamais les conseils, dessins ni sélections des entraîneurs qui ont filmé. Les matchs contre
            l’équipe qui a filmé apparaissent aussi.
          </p>
          <p>{what === 'cette joueuse' ? 'Elle est reliée' : 'Il est relié'} à la feuille du match par son numéro de maillot. Une liaison pas encore confirmée par un encadrant est marquée « À confirmer ».</p>
        </InfoButton>
      </div>

      <div className="flex flex-col gap-2">
        {shown.map((m) => (
          <MatchCard
            key={m.code}
            m={m}
            open={current === m.code}
            busy={busy === m.code}
            canConfirm={role !== 'observateur'}
            onToggle={() => {
              // Fermer le match arrête son lecteur.
              if (current === m.code && opened?.code === m.code) setOpened(undefined)
              setOpenCode(current === m.code ? null : m.code)
            }}
            onPlay={(i, mode) => play(m, i, mode)}
            qui={nomCourt(player.firstName, player.lastName)}
            player={opened?.code === m.code ? opened : undefined}
            cur={opened?.code === m.code ? cur : undefined}
            onIndex={setCur}
          />
        ))}
      </div>
      {note && (
        <p className="mt-2 text-[11px] text-amber-200" role="status">
          {note}
        </p>
      )}
    </div>
  )
}

function MatchCard({
  m,
  open,
  busy,
  canConfirm,
  onToggle,
  onPlay,
  player,
  cur,
  onIndex,
  qui,
}: {
  m: FilmedMatch
  open: boolean
  busy: boolean
  canConfirm: boolean
  onToggle: () => void
  onPlay: (start: number, mode: PlayMode) => void
  /** Lecteur ouvert sur ce match. */
  player?: Opened
  cur?: number
  onIndex: (i: number) => void
  /** Nom court du joueur de la fiche (« Hugo M. ») pour l'encart. */
  qui?: string
}) {
  const actions = playable(m)
  const moments = useMemo(() => momentsFor(m), [m])
  // Frise du match entier (maquette 75) : ses actions, dans le même ordre que les moments.
  const frise = useMemo(() => {
    const as = playable(m)
    return { instants: as.map((a) => a.instant), sortes: as.map(sorteOf) }
  }, [m])
  // Encart de l'action en cours (maquette 76) : ses actions ; sur le match entier, tout le déroulé de la feuille.
  const siens = useMemo<Encart[]>(
    () =>
      playable(m).map((a) => ({
        instant: a.instant,
        texte: actionLabel(a),
        qui,
        minute: minuteOf(a.temps),
        score: scoreText(scoreAfter(a)) || undefined,
        teinte: sorteOf(a),
      })),
    [m, qui],
  )
  const encarts = player?.mode === 'whole' && m.deroule?.length ? m.deroule : siens
  // Ligne sous l'image : « Tir · 7′ · 3 – 3 » (mêmes mots que la liste).
  const caption = (i: number) => {
    const a = actions[i]
    if (!a) return null
    const min = minuteOf(a.temps)
    const s = scoreText(scoreAfter(a))
    // ’ plutôt que ′ : le ′ de Barlow laisse un blanc avant le « · » (même choix que la maquette 62).
    return [actionLabel(a), min ? `${min}’` : '', s].filter(Boolean).join(' · ')
  }
  const title = matchTitle(m)
  const fresh = isNew(m)
  const id = `filmed-${m.code}`
  return (
    <div id={`filmed-card-${m.code}`} className="rounded-md border border-line bg-panel-2">
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={id} className="flex w-full items-start gap-3 p-2.5 text-left">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-panel text-accent">
          <Icon name="ball" className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="min-w-0 text-sm leading-snug font-bold break-words">{title}</span>
            {fresh && <span className="rounded-full bg-accent px-1.5 py-px text-[9px] font-extrabold tracking-wide text-[var(--color-on-primary,white)] uppercase">Nouveau</span>}
            {!m.confirme && canConfirm && <span className="rounded-full border border-line px-1.5 py-px text-[9px] font-bold text-muted">À confirmer</span>}
          </span>
          <span className="mt-0.5 block text-[11px] text-muted">
            {matchLine(m)}
            {m.score && <> · {scoreText(m.score)}</>} · n° {m.numero}
          </span>
          <span className="mt-0.5 block text-[11px]">{summary(m)}</span>
        </span>
        <Icon name="chevron" className={`mt-1 h-4 w-4 shrink-0 text-muted transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>

      {open && (
        <div id={id} className="border-t border-line px-2.5 pt-2 pb-2.5">
          {player && (
            <Suspense fallback={<div className="mb-2 aspect-video w-full rounded-md bg-black" />}>
              <SimplePlayer key={player.n} url={player.url} cut={player.cut} fallback={player.fallback} moments={moments} start={player.start} mode={player.mode} caption={caption} onIndex={onIndex} frise={frise} encarts={encarts} />
            </Suspense>
          )}
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] whitespace-nowrap text-muted">
              {actions.length} action{actions.length > 1 ? 's' : ''}
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              <button type="button" disabled={busy} onClick={() => onPlay(0, 'chain')} className="btn btn-primary inline-flex items-center gap-1.5 px-3 py-1 text-xs whitespace-nowrap">
                <Icon name="play" className="h-3.5 w-3.5" filled />
                Tout enchaîner
              </button>
              <button type="button" disabled={busy} onClick={() => onPlay(0, 'whole')} className="btn inline-flex items-center gap-1.5 px-3 py-1 text-xs whitespace-nowrap" title="Toute la vidéo du match, d’un bout à l’autre">
                <Icon name="play" className="h-3.5 w-3.5" />
                Match entier
              </button>
            </span>
          </div>
          <ol className="flex flex-col gap-1" aria-label={`Actions du match ${title}`}>
            {actions.map((a, i) => (
              <li key={i}>
                <ActionRow a={a} disabled={busy} on={cur === i} onPlay={() => onPlay(i, 'one')} />
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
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
      title={`${label}${min ? ` à la ${min}e minute` : ''} — jouer ce passage`}
    >
      <span className="w-9 shrink-0 text-right font-bold text-muted tabular-nums">{min ? `${min}′` : ''}</span>
      <span className="min-w-0 flex-1 truncate font-bold">{label}</span>
      {s && <span className="shrink-0 text-muted tabular-nums">{s}</span>}
      <Icon name="play" className="h-3.5 w-3.5 shrink-0 text-accent" filled />
    </button>
  )
}
