import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { VideoMoment } from '../db'
import { embedOf } from '../videos'
import { PAS_LUE, whyFailed } from '../clubVideo'
import { atEnd, boundsOf, counter, FADE_AFTER, finished, indexAt, nextIndex, nextRate, prevIndex, rateLabel, reached, type PlayMode } from '../simplePlayer'
import { ADAPTERS, type Ctl } from './videoAdapters'
import { cutActive, cutControls, toCopy, toFull, type CutTable } from '../videoCut'
import { Icon } from './ui'
import { lockLandscape, unlockOrientation } from '../orientation'
import { holdLayout, requestFullscreenKeepLayout } from '../layout'
import { creerGestes, type GestureMedia, type Gestes } from '../videoGestureController'
import { SAUT_S } from '../videoGestures'
import { echelle, plusProche, SORTE_LABEL, SORTES, type Sorte } from '../actionFrise'
import { encartAt, type Encart, type Teinte } from '../actionEncart'

/** Couleur de chaque sorte de trait de la frise (maquette 75). */
const SORTE_BG: Record<Sorte, string> = {
  but: 'bg-[#4CC3F5]',
  tir: 'bg-white/85',
  passe: 'bg-[#FFC857]',
  arret: 'bg-[#7FE3A8]',
  defense: 'bg-[#7FE3A8]',
  autre: 'bg-white/45',
  // Volley : une couleur par geste.
  attaque: 'bg-[#4CC3F5]',
  service: 'bg-[#FFC857]',
  contre: 'bg-[#7FE3A8]',
  reception: 'bg-white/85',
  passeur: 'bg-[#C9A7FF]',
  defense_volley: 'bg-[#FF9F68]',
}
/** Point de l'encart (maquette 76) : couleurs de la frise, sanctions en rouge. */
const TEINTE_BG: Record<Teinte, string> = { ...SORTE_BG, sanction: 'bg-[#FF6B6B]' }

/** Deux touchers sur un bord = ∓ 5 s : retirés de MyMove et de Studio le 16/12 (un toucher sur un bord répond tout de suite). */
const DOUBLE_COTE = false

/*
 * Lecteur simple de la fiche joueur (maquette 62 v4, validée le 17/12), à l'allure de MyMove : la vidéo, et posés dessus
 * seulement ⏮ (bord gauche), ⏭ (bord droit) et le ralenti (coin bas gauche, ×1 → ×½ → ×¼), plus « 2 / 15 » en haut.
 * Pas de bouton lecture : toucher l'image met en pause ou relance, et fait revenir les boutons ; ils s'estompent après 2 s
 * sans geste pendant la lecture (souris : quand elle ne bouge plus). Au clavier : Espace, ← ↑ action précédente,
 * → ↓ action suivante, F plein écran. Plein écran (coin bas droit, 17/12, Geoffroy) : la vidéo et ses boutons sur tout
 * l'écran, téléphone passé en paysage (Android) ; sans plein écran du navigateur (iPhone) : bloc posé sur tout l'écran.
 * Aucun conseil, aucun dessin, aucune marge ajoutée autour des actions.
 * Gestes sur l'image (17/12, Geoffroy : « je veux les mêmes mouvements que dans MyMove et dans Studio ») : toucher =
 * pause / reprise ; un doigt qui glisse à droite ou à gauche = image par image ; appui long à droite = ×2, à gauche = retour
 * rapide, au centre = image figée puis glisser ; pincer = zoom (×1 à ×6), double toucher au centre = image entière ;
 * souris : mêmes gestes au clic, Ctrl + molette = zoom (molette seule en plein écran). YouTube (secours) : toucher, ×2 et
 * image par image / retour rapide par sauts, sans zoom.
 * Calculs : src/simplePlayer.ts ; gestes : src/videoGestures.ts, src/videoGestureController.ts, src/videoReserve.ts.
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
  frise,
  encarts,
  colle = false,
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
  /**
   * Frise du match entier (maquette 75) : instant (s, vidéo entière) et sorte de chaque action, dans l'ordre des moments.
   * Absente : pas de frise.
   */
  frise?: { instants: number[]; sortes: Sorte[] }
  /** Encart de l'action en cours (maquette 76), en bas au milieu de l'image : instants en secondes de la vidéo entière. */
  encarts?: Encart[]
  /** Posé dans un cadre collé (onglet Matchs) : la ligne de l'action est écrite par le cadre, toujours à l'écran. */
  colle?: boolean
}) {
  const [src, setSrc] = useState(url)
  const embed = embedOf(src)
  const Adapter = embed ? ADAPTERS[embed.kind] : undefined
  const [ctl, setCtl] = useState<Ctl>()
  const [failed, setFailed] = useState(false)
  const [why, setWhy] = useState('')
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
  const fsRef = useRef(fs)
  fsRef.current = fs
  // Gestes : zone touchée, bloc agrandi (vidéo + canvas de la réserve d'images), bulle du geste.
  const zone = useRef<HTMLDivElement>(null)
  const vz = useRef<HTMLDivElement>(null)
  const toile = useRef<HTMLCanvasElement>(null)
  const bulle = useRef<HTMLSpanElement>(null)
  const gestes = useRef<Gestes>(undefined)
  const [gesturing, setGesturing] = useState(false)
  const rateRef = useRef(rate)
  rateRef.current = rate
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
  // Frise du match entier : instant lu, durée de la vidéo chargée (échelle), action visée pendant qu'on glisse dessus.
  const [pos, setPos] = useState(0)
  const [dureeVue, setDureeVue] = useState<number>()
  const [vise, setVise] = useState<number>()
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
    // Nouvelle action : geste en cours interrompu, image entière.
    gestes.current?.annuler()
    gestes.current?.raz()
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
    } else {
      setFailed(true)
      // Copie du match absente, ou réseau : pas le même message.
      void whyFailed(url).then(setWhy)
    }
  }

  // Suivi de la lecture : fin d'une action (arrêt ou suivante), action en cours du match entier.
  useEffect(() => {
    if (!ctl) return
    const tick = window.setInterval(() => {
      // Pendant un geste, la vidéo est figée ou poussée à la main : rien ne s'enchaîne avant le relâché.
      if (gestes.current?.occupe()) return
      const t = ctl.time()
      const on = ctl.playing()
      setPlaying(on)
      if (t !== undefined) setPos(t)
      if (mode === 'whole') {
        if (t !== undefined) {
          const k = indexAt(moments, t)
          if (k !== idxRef.current) setIndex(k)
        }
        const d = ctl.duration()
        if (d !== undefined && isFinite(d)) setDureeVue(d)
        return
      }
      const i = idxRef.current
      if (!armed.current && reached(moments, i, t)) armed.current = true
      // Fin d'une action pendant la lecture seulement (image posée après sa fin par un geste : rien avant « lecture »).
      if (!on || stopped.current || !finished(moments, i, t, armed.current)) return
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

  // Gestes sur l'image (mêmes que MyMove et Studio).
  useEffect(() => {
    const z = zone.current
    if (!ctl || !z) return
    const v = ctl.video
    const media: GestureMedia = v
      ? {
          // <video> : temps de la vidéo elle-même (copie coupée comprise : aucune partie coupée à sauter).
          video: v,
          time: () => v.currentTime,
          duration: () => v.duration,
          paused: () => v.paused,
          play: () => void v.play().catch(() => {}),
          pause: () => v.pause(),
          seek: (t) => (v.currentTime = t),
          rate: () => v.playbackRate,
          setRate: (r) => (v.playbackRate = r),
        }
      : {
          time: () => ctl.time() ?? 0,
          duration: () => ctl.duration() ?? NaN,
          paused: () => !ctl.playing(),
          play: () => ctl.play(),
          pause: () => ctl.pause(),
          seek: (t) => ctl.seek(t),
          rate: () => rateRef.current,
          setRate: (r) => ctl.setRate(r),
        }
    const T = v && cut && src === url ? cut : undefined
    const g = creerGestes({
      zone: z,
      media,
      vz: vz.current ?? undefined,
      toile: toile.current ?? undefined,
      bulle: bulle.current ?? undefined,
      doubleCote: DOUBLE_COTE,
      // Bulle : temps du match entier (copie coupée).
      montre: T ? (t) => (cutActive(T, v!.duration) ? toFull(T, t) : t) : undefined,
      toucher: (cote, double) => (double && cote ? actions.current.skip(cote * SAUT_S) : actions.current.toggle()),
      occupe: setGesturing,
      fin: () => {
        // Image choisie à la main : « lecture » repart d'ici, même après la fin de l'action.
        stopped.current = false
      },
      moletteSeule: () => fsRef.current,
    })
    gestes.current = g
    return () => {
      g.detruire()
      gestes.current = undefined
      setGesturing(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctl])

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
  // Bloc posé sur l'écran : la page derrière ne change pas de disposition si l'on tourne le téléphone (sinon le lecteur
  // serait refait, donc fermé) ; Échap en sort.
  useEffect(() => {
    if (!cssFs) return
    holdLayout(true)
    return () => holdLayout(false)
  }, [cssFs])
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
    requestFullscreenKeepLayout(el)
      .then(() => {
        if (matchMedia('(pointer: coarse) and (orientation: portrait)').matches) lockLandscape(locked)
      })
      .catch(() => setCssFs(true))
    el.focus()
  }

  // Ouvert sous une ligne touchée plus bas : le lecteur est amené à l'écran.
  useEffect(() => {
    const el = box.current
    if (!el || colle) return
    const r = el.getBoundingClientRect()
    if (r.top < 0 || r.bottom > window.innerHeight) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      el.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const skip = (d: number) => {
    const t = ctl?.time()
    if (!ctl || t === undefined) return
    wake()
    stopped.current = false
    ctl.seek(Math.max(0, t + d))
  }
  // Gestes : toujours les fonctions du dernier rendu.
  const actions = useRef({ toggle, skip })
  actions.current = { toggle, skip }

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
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') wake()
  }

  // ⏮ sur la première action : la reprend à son début ; avant la première (match entier) : rien.
  const first = idx < 0
  const last = nextIndex(moments, idx) === undefined
  const count = counter(moments, idx)
  // Au centre : l'icône du geste un instant (pause / lecture), puis « lecture » tant que la vidéo est en pause.
  // Pendant le chargement : un petit anneau qui tourne, jamais la flèche.
  // Pendant un geste : rien au centre (la bulle du geste suffit).
  const center = gesturing ? undefined : (flash ?? (ctl && !playing && !waiting ? 'play' : undefined))
  const loading = !gesturing && !center && !playing && waiting
  const fade = `transition-opacity duration-300 ${shown ? 'opacity-100' : 'pointer-events-none opacity-0'}`
  // Frise : seulement en lecture du match entier, durée connue.
  const E = mode === 'whole' && frise && frise.instants.length ? echelle(dureeVue, cut && src === url ? cut : undefined, ctl?.video?.duration) : undefined
  const xs = E && frise ? frise.instants.map((t) => E.x(t)) : []
  const surFrise = (e: PointerEvent<HTMLDivElement>) => {
    const piste = e.currentTarget.querySelector<HTMLElement>('[data-piste]')
    if (!piste) return -1
    const r = piste.getBoundingClientRect()
    return plusProche(xs, (e.clientX - r.left) / Math.max(1, r.width))
  }
  // Les boutons du bas montent au-dessus de la frise.
  const bas = E ? 'bottom-10' : 'bottom-2'
  // Encart de l'action en cours : le dernier montré reste le temps de s'effacer.
  const enc = encarts && ctl ? encartAt(encarts, pos) : undefined
  const lastEnc = useRef<Encart>(undefined)
  if (enc) lastEnc.current = enc
  const encVu = lastEnc.current
  const round =
    'flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-white shadow-md ring-1 ring-white/25 backdrop-blur-sm transition hover:bg-black/65 disabled:opacity-35'

  return (
    <div className={colle ? '' : 'mb-2'} data-lecteur-plein={cssFs || undefined}>
      <div
        ref={box}
        className={`overflow-hidden bg-black outline-none select-none focus-visible:ring-2 focus-visible:ring-accent ${
          cssFs ? 'fixed inset-0 z-50' : apiFs ? 'relative h-full w-full' : `relative aspect-video w-full ${colle ? '@2xl:rounded-md' : 'rounded-md'}`
        }`}
        tabIndex={0}
        role="region"
        aria-label="Lecteur vidéo : Espace pour la pause, flèches pour changer d’action, F pour le plein écran"
        onKeyDown={onKey}
      >
        {Adapter && !failed ? (
          // Bloc agrandi par le zoom : la vidéo et, posé dessus à la même place, le canvas des images de la réserve.
          <div ref={vz} className="absolute inset-0">
            <Adapter key={src} embed={embed!} start={startAt()} onCtl={onCtl} onFail={onFail} />
            <canvas ref={toile} hidden className="pointer-events-none absolute inset-0 h-full w-full object-contain" aria-hidden />
          </div>
        ) : (
          <div className="flex h-full items-center justify-center p-4 text-center text-xs text-white/80" role="status">{Adapter && failed ? why : PAS_LUE}</div>
        )}

        {!failed && (
          <div
            ref={zone}
            className={`absolute inset-0 cursor-pointer [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] ${fs ? 'touch-none' : 'touch-pan-y'}`}
            onPointerMove={onMove}
          >
            <span
              ref={bulle}
              hidden
              aria-live="polite"
              className="pointer-events-none absolute top-2.5 z-10 -translate-x-1/2 rounded-full bg-black/70 px-3.5 py-1.5 text-[15px] leading-tight font-semibold whitespace-pre text-white tabular-nums backdrop-blur-sm"
            />
            {count && <span className="absolute top-2 left-2 rounded bg-black/55 px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">{count}</span>}

            {loading && (
              <span className="pointer-events-none absolute top-1/2 left-1/2 h-9 w-9 -translate-x-1/2 -translate-y-1/2 animate-spin rounded-full border-[3px] border-white/25 border-t-white/90" aria-hidden />
            )}
            {center && (
              <span className="pointer-events-none absolute top-1/2 left-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white">
                <Icon name={center} className="h-6 w-6" filled />
              </span>
            )}

            {encVu && (
              // Encart de l'action en cours (maquette 76) : en bas au milieu, au-dessus de la frise, entre ralenti et plein écran ;
              // deuxième ligne seulement si l'on en sait plus (maquette 99, idée B).
              <div
                aria-live="polite"
                className={`pointer-events-none absolute left-1/2 max-w-[calc(100%-7rem)] -translate-x-1/2 rounded-2xl bg-[rgba(10,18,32,0.82)] py-1 pr-2 pl-1.5 whitespace-nowrap text-white shadow-lg backdrop-blur-sm transition-opacity duration-300 ${E ? 'bottom-11' : 'bottom-3'} ${fs ? 'text-base' : 'text-xs'} ${enc ? 'opacity-100' : 'opacity-0'}`}
              >
                <div className="flex items-center gap-1">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${TEINTE_BG[encVu.teinte]}`} aria-hidden />
                  {/* Place comptée : le club se raccourcit d'abord, puis l'action ; le nom du joueur reste entier. */}
                  <span className="flex min-w-0 font-bold whitespace-pre">
                    <span className="truncate">{encVu.texte}</span>
                    {encVu.qui && <span className="shrink-0"> · {encVu.qui}</span>}
                  </span>
                  {encVu.club && <span className="min-w-9 shrink-[9999] truncate rounded-md bg-white/15 px-1.5 text-[0.8em] font-bold">{encVu.club}</span>}
                  {(encVu.set || encVu.minute || encVu.score) && (
                    <span className="shrink-0 text-[0.9em] font-semibold text-white/70 tabular-nums">{[encVu.set ? `Set ${encVu.set}` : encVu.minute ? `${encVu.minute}’` : '', encVu.score].filter(Boolean).join(' · ')}</span>
                  )}
                </div>
                {encVu.plus && <div className="truncate pl-3.5 text-[0.92em] font-semibold text-[#cfe6f7]">{encVu.plus}</div>}
              </div>
            )}
            {E && frise && (
              // Frise du match entier : en fin trait quand les boutons s'effacent, plus épaisse avec eux ; toucher ou glisser
              // choisit une action (bulle), le relâché la joue depuis le début de son passage.
              <div
                data-sans-geste
                className={`absolute inset-x-0 bottom-0 cursor-pointer touch-none bg-gradient-to-t from-black/70 to-transparent transition-[height] duration-300 ${shown || vise !== undefined ? 'h-9' : 'h-4'}`}
                aria-label="Frise de ses actions dans le match"
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' && e.button !== 0) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  wake()
                  setVise(surFrise(e))
                }}
                onPointerMove={(e) => {
                  if (vise === undefined) return
                  const k = surFrise(e)
                  if (k !== vise) setVise(k)
                }}
                onPointerUp={(e) => {
                  const k = vise === undefined ? -1 : surFrise(e)
                  setVise(undefined)
                  if (k >= 0) go(k)
                }}
                onPointerCancel={() => setVise(undefined)}
              >
                <div data-piste className={`absolute inset-x-3 rounded-full bg-white/25 transition-all duration-300 ${shown || vise !== undefined ? 'bottom-3 h-1.5' : 'bottom-1.5 h-1'}`}>
                  <div className="absolute inset-y-0 left-0 rounded-full bg-white/55" style={{ width: `${E.x(pos) * 100}%` }} />
                  {E.coupures.map((c) => (
                    <span key={c} className="absolute -top-1 -bottom-1 border-l-2 border-dashed border-white/55" style={{ left: `${c * 100}%` }} />
                  ))}
                  {xs.map((x, i) => (
                    <span
                      key={i}
                      className={`absolute bottom-0 w-1 -translate-x-1/2 rounded-sm ${SORTE_BG[frise.sortes[i] ?? 'autre']} ${shown || vise !== undefined ? 'h-3.5' : 'h-2'} ${vise === i ? 'outline-2 outline-offset-1 outline-white' : ''}`}
                      style={{ left: `${x * 100}%` }}
                    />
                  ))}
                  {(shown || vise !== undefined) && (
                    <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow ring-2 ring-[#4CC3F5]/60" style={{ left: `${E.x(pos) * 100}%` }} />
                  )}
                </div>
                {vise !== undefined && vise >= 0 && (
                  <span
                    className="pointer-events-none absolute bottom-9 -translate-x-1/2 rounded-full bg-black/80 px-3 py-1 text-[13px] font-semibold whitespace-nowrap text-white backdrop-blur-sm"
                    style={{ left: `clamp(70px, calc(12px + (100% - 24px) * ${xs[vise]}), calc(100% - 70px))` }}
                  >
                    {caption(vise)}
                  </span>
                )}
              </div>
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
                className={`absolute ${bas} left-2 flex h-8 min-w-12 items-center justify-center gap-1 rounded-full px-2.5 text-xs font-extrabold shadow-md ring-1 ring-white/25 backdrop-blur-sm ${rate === 1 ? 'bg-black/50 text-white' : 'bg-accent text-[var(--color-on-primary,white)]'}`}
                aria-label={`Ralenti : ${rateLabel(rate)}`}
                title="Ralenti : ×1, ×½, ×¼"
              >
                {rateLabel(rate)}
              </button>
              <button
                type="button"
                onClick={toggleFs}
                className={`${round} absolute right-2 ${bas} !h-8 !w-8`}
                aria-label={fs ? 'Quitter le plein écran' : 'Plein écran'}
                title={fs ? 'Quitter le plein écran (F)' : 'Plein écran (F)'}
              >
                <Icon name={fs ? 'shrink' : 'expand'} className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
      {!colle && idx >= 0 && <div className="mt-1.5 px-0.5 text-sm font-bold">{caption(idx)}</div>}
      {E && frise && (
        <div className={`mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted ${colle ? 'px-4 @2xl:px-0.5' : 'px-0.5'}`}>
          {SORTES.filter((k) => frise.sortes.includes(k)).map((k) => (
            <span key={k} className="flex items-center gap-1">
              <i className={`inline-block h-3 w-1 rounded-sm ${SORTE_BG[k]} ${k === 'tir' || k === 'reception' || k === 'autre' ? 'ring-1 ring-black/25' : ''}`} />
              {SORTE_LABEL[k]}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
