import { blocAutour, FrameIndex, IPS, kDe, RESERVE_MAX } from './videoGestures'

/*
 * Réserve d'images du lecteur simple (gestes : src/videoGestures.ts), reprise de MyMove (et du séquenceur de Studio).
 *
 * Reculer dans une vidéo H.264 oblige le navigateur à repartir de l'image clé précédente ; si on lui redemande une position
 * avant la fin, on ne voit que des images clés. Ici : une vidéo cachée (même adresse, muette) se cale UNE fois au début
 * d'un bloc et lit vers l'avant (requestVideoFrameCallback) ; chaque image est gardée en JPEG 0,85 en pleine définition ;
 * pendant le glisser et le retour rapide, le lecteur dessine l'image de la réserve sur un canvas posé sur la vidéo, et la
 * vidéo ne se cale qu'au relâché. Plafond ≈ 60 Mo (les images les plus loin de la position partent d'abord).
 *
 * Les instants sont ceux de la vidéo elle-même (copie coupée comprise : ses parties coupées n'y sont pas, il n'y a donc
 * aucun trou à sauter). Navigateur sans requestVideoFrameCallback, vidéo d'un autre site qui refuse la lecture des images
 * (CORS), panne : dispo() est faux et le lecteur saute dans la vidéo elle-même, un saut à la fois.
 */

interface Image {
  k: number
  size: number
  b: Blob
}
interface Decodee {
  vu: number
  bm: ImageBitmap | null
  p: Promise<ImageBitmap>
}

/** Remplissage en cours : il s'arrête dès qu'un autre est demandé (cede). */
interface Options {
  cede?: boolean
}

const RVFC = typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype

function lacher(h: HTMLVideoElement | null) {
  if (!h) return
  try {
    h.removeAttribute('src')
    h.load()
    h.remove()
  } catch {
    /* déjà partie */
  }
}

export class FrameReserve {
  private video: HTMLVideoElement
  private idx: FrameIndex<Image>
  private h: HTMLVideoElement | null = null
  private src = ''
  private busy = false
  private cedant = false
  private cede = false
  private suite: (() => void) | null = null
  private panneAct = false
  private nPanne = 0
  /** Vidéo d'un autre site sans autorisation de lire ses images : plus d'essai. */
  private interdite = false
  private dec = new Map<number, Decodee>()
  private enCours = 0
  private foyerT = 0
  private toile: HTMLCanvasElement | null = null
  private ecouteurs = new Set<(k: number) => void>()
  private timers = new Set<number>()
  private fini = false

  constructor(video: HTMLVideoElement, max = RESERVE_MAX) {
    this.video = video
    this.idx = new FrameIndex<Image>(max)
  }

  /** La réserve peut-elle servir (sinon : sauts dans la vidéo elle-même) ? */
  dispo(): boolean {
    return RVFC && !this.panneAct && !this.interdite && !this.fini
  }
  get(k: number): Image | undefined {
    return this.idx.get(k)
  }
  near(k: number, tol: number): Image | undefined {
    return this.idx.near(k, tol)
  }
  /** Prévenu à chaque image ajoutée (numéro). */
  ecouter(f: (k: number) => void): () => void {
    this.ecouteurs.add(f)
    return () => this.ecouteurs.delete(f)
  }

  private minuterie(f: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      this.timers.delete(id)
      f()
    }, ms)
    this.timers.add(id)
    return id
  }
  private annulerMinuterie(id: number) {
    window.clearTimeout(id)
    this.timers.delete(id)
  }

  private verifierSource() {
    const s = this.video.currentSrc || this.video.src || ''
    if (s !== this.src) {
      this.vider()
      this.src = s
    }
  }

  private ajouter(k: number, b: Blob) {
    for (const x of this.idx.add({ k, size: b.size, b }, kDe(this.foyerT))) {
      const d = this.dec.get(x.k)
      d?.bm?.close()
      this.dec.delete(x.k)
    }
    for (const f of this.ecouteurs) {
      try {
        f(k)
      } catch {
        /* un écouteur en panne n'arrête pas les autres */
      }
    }
  }

  vider() {
    for (const d of this.dec.values()) d.bm?.close()
    this.idx.clear()
    this.dec.clear()
    lacher(this.h)
    this.h = null
    this.busy = false
    this.panneAct = false
  }

  /** Fin du lecteur : tout part (vidéo cachée, images, minuteries). */
  detruire() {
    this.fini = true
    for (const id of this.timers) window.clearTimeout(id)
    this.timers.clear()
    this.suite = null
    this.ecouteurs.clear()
    this.vider()
  }

  /** Image décodée, gardée pour les 12 dernières demandées (≈ 45 Mo en 720p). */
  bitmap(x: Image): Promise<ImageBitmap> {
    let d = this.dec.get(x.k)
    if (d) {
      d.vu = performance.now()
      return d.p
    }
    const nd: Decodee = { vu: performance.now(), bm: null, p: Promise.resolve(null as unknown as ImageBitmap) }
    nd.p = createImageBitmap(x.b).then((bm) => {
      nd.bm = bm
      return bm
    })
    d = nd
    this.dec.set(x.k, d)
    if (this.dec.size > 12) {
      const L = [...this.dec.entries()].sort((p, q) => p[1].vu - q[1].vu)
      for (const [k, v] of L.slice(0, this.dec.size - 12)) {
        v.bm?.close()
        this.dec.delete(k)
      }
    }
    return d.p
  }

  /** Vidéo cachée : même adresse, muette, hors de la vue. */
  private aide(): HTMLVideoElement {
    if (this.h && this.h.src === this.src) return this.h
    lacher(this.h)
    const h = document.createElement('video')
    h.muted = true
    h.playsInline = true
    h.preload = 'auto'
    h.disablePictureInPicture = true
    h.setAttribute('aria-hidden', 'true')
    h.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1'
    // Vidéo d'un autre site (copie Cloudflare) : demandée avec CORS, sinon ses images ne pourraient pas être lues.
    try {
      if (new URL(this.src, location.href).origin !== location.origin) h.crossOrigin = 'anonymous'
    } catch {
      /* adresse illisible : même site */
    }
    h.src = this.src
    document.body.appendChild(h)
    this.h = h
    return h
  }

  /** Capture de l'image montrée par la vidéo cachée ; au plus 6 encodages en cours (au-delà, l'image est lâchée). */
  private prendre(h: HTMLVideoElement, k: number): boolean {
    if (this.idx.get(k)) return true
    if (this.enCours >= 6) return false
    const W = h.videoWidth
    const H = h.videoHeight
    if (!W || !H) return false
    if (!this.toile || this.toile.width !== W || this.toile.height !== H) {
      this.toile = document.createElement('canvas')
      this.toile.width = W
      this.toile.height = H
    }
    const c = this.toile
    const src0 = this.src
    try {
      c.getContext('2d')!.drawImage(h, 0, 0, W, H)
      this.enCours++
      c.toBlob(
        (b) => {
          this.enCours--
          if (b && this.src === src0 && !this.fini) this.ajouter(k, b)
        },
        'image/jpeg',
        0.85,
      )
    } catch {
      // Images illisibles (vidéo d'un autre site sans autorisation) : la réserve s'arrête pour de bon.
      this.interdite = true
      return false
    }
    return true
  }

  /**
   * Remplir les images [a, b] (s) : un saut de la vidéo cachée, puis lecture vers l'avant ×vite. Rend vrai si le bloc a
   * été lu.
   */
  remplir(a: number, b: number, vite = 1.5, o: Options = {}): Promise<boolean> {
    this.verifierSource()
    if (!this.dispo() || this.busy || !this.src || b - a < 0.1) return Promise.resolve(false)
    this.busy = true
    this.cedant = !!o.cede
    this.cede = false
    const h = this.aide()
    const neuve = h.readyState < 1
    return new Promise<boolean>((fin) => {
      let fini = false
      let vu = false
      const stop = (ok: boolean) => {
        if (fini) return
        fini = true
        this.annulerMinuterie(garde)
        this.annulerMinuterie(muet)
        h.removeEventListener('error', erreur)
        try {
          h.pause()
        } catch {
          /* rien */
        }
        this.busy = false
        this.cedant = false
        this.cede = false
        if (!ok && !vu) this.panne()
        fin(ok)
        if (this.suite) {
          const s = this.suite
          this.suite = null
          this.minuterie(s, 0)
        }
      }
      const erreur = () => stop(false)
      h.addEventListener('error', erreur)
      const garde = this.minuterie(() => stop(false), 20000)
      const muet = this.minuterie(() => !vu && stop(false), neuve ? 10000 : 5000)
      const image = (_now: number, m: VideoFrameCallbackMetadata) => {
        if (fini) return
        vu = true
        const t = m.mediaTime
        if (t >= a - 0.02) this.prendre(h, Math.round(t * IPS))
        if (t >= b || (this.cedant && this.cede) || this.fini || this.interdite) stop(true)
        else h.requestVideoFrameCallback(image)
      }
      const go = () => {
        h.playbackRate = vite
        h.requestVideoFrameCallback(image)
        h.play().catch(() => stop(false))
      }
      const cale = () => {
        h.addEventListener('seeked', go, { once: true })
        h.currentTime = Math.max(0, a)
      }
      if (h.readyState >= 1) cale()
      else h.addEventListener('loadedmetadata', cale, { once: true })
    })
  }

  /** Panne de la vidéo cachée : nouvel essai après 20 s, 40 s… (2 min au plus). */
  private panne() {
    this.panneAct = true
    this.nPanne++
    lacher(this.h)
    this.h = null
    this.minuterie(() => (this.panneAct = false), Math.min(120, 20 * Math.pow(2, this.nPanne - 1)) * 1000)
  }

  /** Garder ±marge s remplies autour de t, le côté « sens » d'abord (-1 derrière, +1 devant) ; blocs enchaînés. */
  autour(t: number, sens: number, marge = 3, vite = 1.5) {
    this.verifierSource()
    this.foyerT = t
    const pas = () => {
      if (!this.dispo() || Math.abs(this.foyerT - t) > marge) return // dépassé : n'interrompt rien
      if (this.busy) {
        if (this.cedant) this.cede = true
        this.suite = pas
        return
      }
      const v = this.video
      const duree = Number.isFinite(v.duration) ? v.duration : 1e9
      const bloc = blocAutour(this.idx, t, sens, marge, duree)
      if (bloc) void this.remplir(bloc.a, bloc.b, vite).then((ok) => ok && pas())
    }
    pas()
  }
}
