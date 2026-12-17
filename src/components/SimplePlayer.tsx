import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { VideoMoment } from '../db'
import { embedOf } from '../videos'
import { atEnd, boundsOf, counter, FADE_AFTER, finished, indexAt, nextIndex, nextRate, prevIndex, rateLabel, reached, type PlayMode } from '../simplePlayer'
import { ADAPTERS, type Ctl } from './videoAdapters'
import { cutControls, toCopy, type CutTable } from '../videoCut'
import { Icon } from './ui'
import { lockLandscape, unlockOrientation } from '../orientation'

/*
 * Lecteur simple de la fiche joueur (maquette 62 v4, validée le 17/12), à l'allure de MyMove : la vidéo, et posés dessus
 * seulement ⏮ (bord gauche), ⏭ (bord droit) et le ralenti (coin bas gauche, ×1 → ×½ → ×¼), plus « 2 / 15 » en haut.
 * Pas de bouton lecture : toucher l'image met en pause ou relance, et fait revenir les boutons ; ils s'estompent après 2 s
 * sans geste pendant la lecture (souris : quand elle ne bouge plus). Au clavier : Espace, ← ↑ action précédente,
 * → ↓ action suivante, F plein écran. Plein écran (coin bas droit, 17/12, Geoffroy) : la vidéo et ses boutons sur tout
 * l'écran, téléphone passé en paysage (Android) ; sans plein écran du navigateur (iPhone) : bloc posé sur tout l'écran.
 * Aucun conseil, aucun dessin, aucune marge ajoutée autour des actions.
 * Calculs : src/simplePlayer.ts.
 */

export default function SimplePlayer({
  url,
  cut,
  fallback,
  moments,
  start,
  mode,
  caption,
  onIndex,
}: {
  /** Adresse de la vidéo (fichier direct, YouTube ou Vimeo). */
  url: string
  /** Table de la copie coupée servie à `url` (instants convertis : src/videoCut.ts) ; jamais pour le secours. */
  cut?: CutTable
  /** Adresse de secours si la vidéo ne se lit pas (copie Cloudflare absente : lien YouTube de l'événement). */
  fallback?: string
  /** Actions du joueur, triées par début (bornes : dur, sinon passage par défaut). */
  moments: VideoMoment[]
  /** Action jouée à l'ouverture (ignorée pour le match entier, lu depuis le début). */
  start: number
  mode: PlayMode
  /** Ligne sous l'image pour l'action i : « Tir · 7′ · 3 – 3 ». */
  caption: (i: number) => ReactNode
  /** L'action en cours a changé (liste en dessous : ligne marquée). */
  onIndex?: (i: number) => void
}) {
  const [src, setSrc] = useState(url)
  const embed = embedOf(src)
  const Adapter = embed ? ADAPTERS[embed.kind] : undefined
  const [ctl, setCtl] = useState<Ctl>()
  const [failed, setFailed] = useState(false)
  const [idx, setIdx] = useState(mode === 'whole' ? -1 : start)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState(1)
  const [shown, setShown] = useState(true)
  const [flash, setFlash] = useState<'play' | 'pause'>()
  // Plein écran : par le navigateur (apiFs) ou, s'il ne sait pas, bloc posé sur tout l'écran (cssFs).
  const [apiFs, setApiFs] = useState(false)
  const [cssFs, setCssFs] = useState(false)
  const fs = apiFs || cssFs
  const locked = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const idxRef = useRef(idx)
  const armed = useRef(false)
  const stopped = useRef(false)
  const hideTimer = useRef<number>(undefined)
  const flashTimer = useRef<number>(undefined)
  // Lecture demandée, image pas encore partie (chargement, saut) : pas de flèche « lecture » pendant ce temps (17/12,
  // Geoffroy : « pourquoi il affiche la flèche au début ? ») ; au-delà de 2 s sans lecture (lecture automatique refusée
  // par le navigateur…), la flèche revient pour inviter à toucher.
  const [waiting, setWaiting] = useState(true)
  const waitTimer = useRef<number>(undefined)
  const expect = () => {
    setWaiting(true)
    window.clearTimeout(waitTimer.current)
    waitTimer.current = window.setTimeout(() => setWaiting(false), 2000)
  }
  const onIndexRef = useRef(onIndex)
  onIndexRef.current = onIndex

  const setIndex = (i: number) => {
    idxRef.current = i
    setIdx(i)
    onIndexRef.current?.(i)
  }

  /** Aller à l'action i et la lire. */
  const go = (i: number, c = ctl) => {
    if (!c || !moments[i]) return
    setIndex(i)
    armed.current = false
    stopped.current = false
    c.seek(boundsOf(moments, i).at)
    expect()
    c.play()
  }

  /** Les boutons reviennent, puis s'estompent après 2 s si la vidéo tourne. */
  const wake = () => {
    setShown(true)
    window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setShown(false), FADE_AFTER)
  }

  // Prêt : l'action demandée (ou le début du match entier) se lance.
  const onCtl = (raw: Ctl) => {
    // Copie coupée : le lecteur parle en secondes de la vidéo entière (celle du calage).
    const c = cut && src === url ? cutControls(raw, cut) : raw
    setCtl(c)
    c.setRate(rate)
    // Après un passage au secours, on reprend où on en était.
    const i = idxRef.current
    if (mode === 'whole') {
      c.seek(i >= 0 ? boundsOf(moments, i).at : 0)
      expect()
      c.play()
    } else go(i >= 0 ? i : start, c)
  }
  // Position de départ posée sur la vidéo elle-même (avant le premier saut) : dans la copie si elle est coupée.
  const startAt = () => {
    const t = mode === 'whole' ? 0 : (moments[start]?.at ?? 0)
    return cut && src === url ? toCopy(cut, t) : t
  }
  const onFail = () => {
    if (fallback && src !== fallback) {
      setCtl(undefined)
      setSrc(fallback)
    } else setFailed(true)
  }

  // Suivi de la lecture : fin d'une action (arrêt ou suivante), action en cours du match entier.
  useEffect(() => {
    if (!ctl) return
    const tick = window.setInterval(() => {
      const t = ctl.time()
      setPlaying(ctl.playing())
      if (mode === 'whole') {
        if (t !== undefined) {
          const k = indexAt(moments, t)
          if (k !== idxRef.current) setIndex(k)
        }
        return
      }
      const i = idxRef.current
      if (!armed.current && reached(moments, i, t)) armed.current = true
      if (stopped.current || !finished(moments, i, t, armed.current)) return
      const what = atEnd(moments, mode, i)
      if (what === 'stop') {
        stopped.current = true
        setWaiting(false)
        ctl.pause()
      } else if (what !== 'continue') go(what.next, ctl)
    }, 200)
    return () => window.clearInterval(tick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctl, mode, moments])

  // En pause, les boutons restent ; en lecture, ils s'estompent.
  useEffect(() => {
    if (playing) wake()
    else {
      window.clearTimeout(hideTimer.current)
      setShown(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing])

  useEffect(
    () => () => {
      window.clearTimeout(hideTimer.current)
      window.clearTimeout(flashTimer.current)
      window.clearTimeout(waitTimer.current)
    },
    [],
  )

  // Sortie du plein écran par le téléphone (retour, geste) ; lecteur fermé en plein écran : on rend l'écran.
  useEffect(() => {
    const el = box.current
    const on = () => {
      const mine = !!el && document.fullscreenElement === el
      setApiFs(mine)
      if (!mine) unlockOrientation(locked)
    }
    document.addEventListener('fullscreenchange', on)
    return () => {
      document.removeEventListener('fullscreenchange', on)
      if (el && document.fullscreenElement === el) void document.exitFullscreen().catch(() => {})
      unlockOrientation(locked)
    }
  }, [])
  // Bloc posé sur l'écran : Échap en sort.
  useEffect(() => {
    if (!cssFs) return
    const esc = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setCssFs(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [cssFs])
  const toggleFs = () => {
    wake()
    const el = box.current
    if (!el) return
    if (document.fullscreenElement) return void document.exitFullscreen().catch(() => {})
    if (cssFs) return setCssFs(false)
    if (!el.requestFullscreen) return setCssFs(true)
    el.requestFullscreen({ navigationUI: 'hide' })
      .then(() => {
        if (matchMedia('(pointer: coarse) and (orientation: portrait)').matches) lockLandscape(locked)
      })
      .catch(() => setCssFs(true))
    el.focus()
  }

  // Ouvert sous une ligne touchée plus bas : le lecteur est amené à l'écran.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const r = el.getBoundingClientRect()
    if (r.top < 0 || r.bottom > window.innerHeight) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      el.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' })
    }
  }, [])

  const toggle = () => {
    if (!ctl) return
    wake()
    const on = ctl.playing()
    if (on) {
      ctl.pause()
      setWaiting(false)
    } else if (stopped.current && moments[idxRef.current]) go(idxRef.current) // action finie : on la revoit
    else {
      expect()
      ctl.play()
    }
    setPlaying(!on)
    setFlash(on ? 'pause' : 'play')
    window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFlash(undefined), 600)
  }
  const prev = () => {
    wake()
    const i = prevIndex(moments, idxRef.current, ctl?.time())
    if (i >= 0) go(i)
  }
  const next = () => {
    wake()
    const i = nextIndex(moments, idxRef.current)
    if (i !== undefined) go(i)
  }
  const slow = () => {
    wake()
    const r = nextRate(rate)
    setRate(r)
    ctl?.setRate(r)
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const k = e.key
    if (k === ' ' || k === 'k') toggle()
    else if (k === 'ArrowLeft' || k === 'ArrowUp') prev()
    else if (k === 'ArrowRight' || k === 'ArrowDown') next()
    else if (k === 'f' || k === 'F') toggleFs()
    else return
    e.preventDefault()
  }
  // Toucher ou clic sur l'image (pas sur un bouton) : pause / reprise.
  const onTap = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    toggle()
  }
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') wake()
  }

  // ⏮ sur la première action : la reprend à son début ; avant la première (match entier) : rien.
  const first = idx < 0
  const last = nextIndex(moments, idx) === undefined
  const count = counter(moments, idx)
  // Au centre : l'icône du geste un instant (pause / lecture), puis « lecture » tant que la vidéo est en pause.
  // Pendant le chargement : un petit anneau qui tourne, jamais la flèche.
  const center = flash ?? (ctl && !playing && !waiting ? 'play' : undefined)
  const loading = !center && !playing && waiting
  const fade = `transition-opacity duration-300 ${shown ? 'opacity-100' : 'pointer-events-none opacity-0'}`
  const round =
    'flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white shadow-md ring-1 ring-white/25 backdrop-blur-sm transition hover:bg-black/65 disabled:opacity-35'

  return (
    <div className="mb-2">
      <div
        ref={box}
        className={`overflow-hidden bg-black outline-none select-none focus-visible:ring-2 focus-visible:ring-accent ${
          cssFs ? 'fixed inset-0 z-50' : apiFs ? 'relative h-full w-full' : 'relative aspect-video w-full rounded-md'
        }`}
        tabIndex={0}
        role="region"
        aria-label="Lecteur vidéo : Espace pour la pause, flèches pour changer d’action, F pour le plein écran"
        onKeyDown={onKey}
      >
        {Adapter && !failed ? (
          <Adapter key={src} embed={embed!} start={startAt()} onCtl={onCtl} onFail={onFail} />
        ) : (
          <div className="flex h-full items-center justify-center p-4 text-center text-xs text-white/80">La vidéo n’a pas pu être lue ici. Réessaie plus tard.</div>
        )}

        {!failed && (
          <div className="absolute inset-0 cursor-pointer" onPointerUp={onTap} onPointerMove={onMove}>
            {count && <span className="absolute top-2 left-2 rounded bg-black/55 px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">{count}</span>}

            {loading && (
              <span className="pointer-events-none absolute top-1/2 left-1/2 h-9 w-9 -translate-x-1/2 -translate-y-1/2 animate-spin rounded-full border-[3px] border-white/25 border-t-white/90" aria-hidden />
            )}
            {center && (
              <span className="pointer-events-none absolute top-1/2 left-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white">
                <Icon name={center} className="h-6 w-6" filled />
              </span>
            )}

            <div className={fade}>
              <button type="button" onClick={prev} disabled={first} className={`${round} absolute top-1/2 left-2 -translate-y-1/2`} aria-label="Action précédente" title="Action précédente (←)">
                <Icon name="prev" className="h-5 w-5" filled />
              </button>
              <button type="button" onClick={next} disabled={last} className={`${round} absolute top-1/2 right-2 -translate-y-1/2`} aria-label="Action suivante" title="Action suivante (→)">
                <Icon name="next" className="h-5 w-5" filled />
              </button>
              <button
                type="button"
                onClick={slow}
                className={`absolute bottom-2 left-2 flex h-8 min-w-12 items-center justify-center gap-1 rounded-full px-2.5 text-xs font-extrabold shadow-md ring-1 ring-white/25 backdrop-blur-sm ${rate === 1 ? 'bg-black/50 text-white' : 'bg-accent text-[var(--color-on-primary,white)]'}`}
                aria-label={`Ralenti : ${rateLabel(rate)}`}
                title="Ralenti : ×1, ×½, ×¼"
              >
                {rateLabel(rate)}
              </button>
              <button
                type="button"
                onClick={toggleFs}
                className={`${round} absolute right-2 bottom-2 !h-8 !w-8`}
                aria-label={fs ? 'Quitter le plein écran' : 'Plein écran'}
                title={fs ? 'Quitter le plein écran (F)' : 'Plein écran (F)'}
              >
                <Icon name={fs ? 'shrink' : 'expand'} className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
      {idx >= 0 && <div className="mt-1.5 px-0.5 text-sm font-bold">{caption(idx)}</div>}
    </div>
  )
}
