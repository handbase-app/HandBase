import { useEffect, useRef, useState } from 'react'
import type { Embed } from '../videos'

/*
 * Pilotes des lecteurs vidéo (aller à un moment, lire, pause, temps courant, vitesse), communs au grand lecteur
 * (VideoPlayer.tsx) et au lecteur simple de la fiche joueur (SimplePlayer.tsx) :
 *   - YouTube : lecteur officiel (IFrame Player API) sur youtube-nocookie.com ;
 *   - Vimeo : player.vimeo.com piloté par messages (postMessage), sans bibliothèque ;
 *   - fichier vidéo direct : balise <video>.
 * Cadres : domaines de la liste blanche seulement, sandbox et permissions minimales, référent limité à l'origine.
 */

/** Commandes communes aux lecteurs. */
export interface Ctl {
  seek(t: number): void
  play(): void
  pause(): void
  /** Temps courant (secondes), undefined si inconnu. */
  time(): number | undefined
  /** En lecture (ou en chargement après un « lire »). */
  playing(): boolean
  ended(): boolean
  /** Durée de la vidéo (s), undefined tant qu'elle n'est pas connue. */
  duration(): number | undefined
  /** Vitesse de lecture (0,25 à 2). */
  setRate(r: number): void
  /** Couper ou remettre le son. */
  setMuted(m: boolean): void
  /** Élément <video> (fichier direct) : gestes complets du lecteur simple (zoom, réserve d'images), en temps de la vidéo. */
  video?: HTMLVideoElement
}

export type AdapterProps = { embed: Embed; start: number; onCtl: (c: Ctl) => void; onFail: () => void }

const SANDBOX = 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox'
const ALLOW = 'autoplay; encrypted-media; fullscreen; picture-in-picture'

/* ---------- YouTube : IFrame Player API ---------- */

interface YTPlayer {
  seekTo(t: number, allowSeekAhead: boolean): void
  playVideo(): void
  pauseVideo(): void
  getCurrentTime(): number
  getPlayerState(): number
  getDuration(): number
  setPlaybackRate(r: number): void
  mute(): void
  unMute(): void
}
interface YTNamespace {
  Player: new (el: HTMLIFrameElement, opts: { events: { onReady?: () => void; onError?: (e: { data: number }) => void } }) => YTPlayer
}
declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let ytApi: Promise<YTNamespace> | undefined
/** Script de l'API YouTube, chargé une seule fois et seulement à la première lecture. */
function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  ytApi ??= new Promise<YTNamespace>((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prev?.()
      if (window.YT) resolve(window.YT)
    }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.async = true
    s.referrerPolicy = 'strict-origin-when-cross-origin'
    s.onerror = () => {
      ytApi = undefined
      s.remove()
      reject(new Error('API YouTube indisponible'))
    }
    document.head.appendChild(s)
  })
  return ytApi
}

function YouTubeAdapter({ embed, start, onCtl, onFail }: AdapterProps) {
  const ref = useRef<HTMLIFrameElement>(null)
  const id = embed.kind === 'youtube' ? embed.id : ''
  // Adresse figée au premier rendu (le cadre ne doit pas se recharger).
  const [src] = useState(() => {
    // controls=0 : les commandes sont les nôtres, sous la vidéo (rien n'est posé sur le cadre YouTube : son logo et ses
    // écrans restent visibles, comme le demandent ses conditions). Seule exception : plein écran au doigt, où elles
    // apparaissent par-dessus le temps d'un toucher, comme dans l'appli YouTube.
    const q = new URLSearchParams({ enablejsapi: '1', origin: location.origin, playsinline: '1', rel: '0', controls: '0' })
    if (start) q.set('start', String(Math.floor(start)))
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${q}`
  })
  useEffect(() => {
    let alive = true
    loadYouTubeApi()
      .then((YT) => {
        if (!alive || !ref.current) return
        const p: YTPlayer = new YT.Player(ref.current, {
          events: {
            onReady: () =>
              alive &&
              onCtl({
                seek: (t) => p.seekTo(t, true),
                play: () => p.playVideo(),
                pause: () => p.pauseVideo(),
                time: () => p.getCurrentTime(),
                playing: () => [1, 3].includes(p.getPlayerState()),
                ended: () => p.getPlayerState() === 0,
                duration: () => p.getDuration() || undefined,
                setRate: (r) => p.setPlaybackRate(r),
                setMuted: (m) => (m ? p.mute() : p.unMute()),
              }),
            // 100/101/150/153 : vidéo introuvable, privée ou intégration interdite par son auteur.
            onError: () => alive && onFail(),
          },
        })
      })
      .catch(() => alive && onFail())
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <iframe
      ref={ref}
      src={src}
      title="Lecteur YouTube"
      className="h-full w-full"
      sandbox={SANDBOX}
      allow={ALLOW}
      referrerPolicy="strict-origin-when-cross-origin"
    />
  )
}

/* ---------- Vimeo : messages postMessage (sans bibliothèque) ---------- */

const VIMEO = 'https://player.vimeo.com'

function VimeoAdapter({ embed, start, onCtl, onFail }: AdapterProps) {
  const ref = useRef<HTMLIFrameElement>(null)
  const [src] = useState(() => {
    if (embed.kind !== 'vimeo') return ''
    const q = new URLSearchParams({ dnt: '1', playsinline: '1' })
    if (embed.hash) q.set('h', embed.hash)
    return `${VIMEO}/video/${encodeURIComponent(embed.id)}?${q}${start ? `#t=${Math.floor(start)}s` : ''}`
  })
  useEffect(() => {
    const st = { t: undefined as number | undefined, d: undefined as number | undefined, playing: false, ended: false }
    const send = (method: string, value?: unknown) => ref.current?.contentWindow?.postMessage(value === undefined ? { method } : { method, value }, VIMEO)
    let ready = false
    const failTimer = window.setTimeout(() => !ready && onFail(), 20000)
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== VIMEO || e.source !== ref.current?.contentWindow) return
      let d: { event?: string; data?: { seconds?: number; duration?: number } } | undefined
      try {
        d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data
      } catch {
        return
      }
      if (!d || typeof d !== 'object') return
      if (d.event === 'ready' && !ready) {
        ready = true
        window.clearTimeout(failTimer)
        for (const ev of ['timeupdate', 'play', 'pause', 'ended', 'error']) send('addEventListener', ev)
        onCtl({
          seek: (t) => {
            st.t = undefined
            st.ended = false
            send('setCurrentTime', t)
          },
          play: () => {
            st.ended = false
            send('play')
          },
          pause: () => send('pause'),
          time: () => st.t,
          playing: () => st.playing,
          ended: () => st.ended,
          duration: () => st.d,
          setRate: (r) => send('setPlaybackRate', r),
          setMuted: (m) => send('setVolume', m ? 0 : 1),
        })
      } else if (d.event === 'timeupdate' && typeof d.data?.seconds === 'number') {
        st.t = d.data.seconds
        if (typeof d.data.duration === 'number') st.d = d.data.duration
      }
      else if (d.event === 'play') st.playing = true
      else if (d.event === 'pause') st.playing = false
      else if (d.event === 'ended') {
        st.playing = false
        st.ended = true
      } else if (d.event === 'error') onFail() // vidéo privée, lecture refusée ou impossible dans ce navigateur
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.clearTimeout(failTimer)
      window.removeEventListener('message', onMessage)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <iframe
      ref={ref}
      src={src}
      title="Lecteur Vimeo"
      className="h-full w-full"
      sandbox={SANDBOX}
      allow={ALLOW}
      referrerPolicy="strict-origin-when-cross-origin"
    />
  )
}

/* ---------- Fichier vidéo direct : <video> ---------- */

function FileAdapter({ embed, start, onCtl, onFail }: AdapterProps) {
  const ref = useRef<HTMLVideoElement>(null)
  const src = embed.kind === 'file' ? embed.src : ''
  // Pilotable tout de suite (sur mobile, le navigateur peut ne rien précharger avant « lire »).
  useEffect(() => {
    const v = ref.current
    if (!v) return
    onCtl({
      seek: (t) => (v.currentTime = t),
      play: () => void v.play().catch(() => {}),
      pause: () => v.pause(),
      time: () => v.currentTime,
      playing: () => !v.paused,
      ended: () => v.ended,
      duration: () => (Number.isFinite(v.duration) ? v.duration : undefined),
      setRate: (r) => (v.playbackRate = r),
      setMuted: (m) => (v.muted = m),
      video: v,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <video
      ref={ref}
      // #t= : position de départ sans lecture automatique ; preload metadata : seul l'en-tête est chargé avant « lire ».
      src={start ? `${src}#t=${Math.floor(start)}` : src}
      className="h-full w-full bg-black"
      playsInline
      onClick={(e) => (e.currentTarget.paused ? void e.currentTarget.play().catch(() => {}) : e.currentTarget.pause())}
      preload="metadata"
      onError={onFail}
    />
  )
}

export const ADAPTERS = { youtube: YouTubeAdapter, vimeo: VimeoAdapter, file: FileAdapter }
