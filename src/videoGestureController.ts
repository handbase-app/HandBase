import {
  ATTENTE_RECUL,
  borner,
  bulleGlisser,
  bulleRapide,
  contenuDe,
  coteDe,
  delaiToucher,
  DOUBLE_MS,
  ELAN_TAU,
  kDe,
  LONG,
  pasRecul,
  SEUIL_DOIGT,
  SEUIL_SOURIS,
  sensDuGeste,
  tempsGlisser,
  vitesse,
  VITE,
  ZOOM_MAX,
  zoomAutour,
  type Zoom,
} from './videoGestures'
import { FrameReserve } from './videoReserve'

/*
 * Gestes du lecteur simple de la fiche joueur, posés sur la zone de l'image (pointeurs, doigts, souris, molette) : les
 * mêmes que le lecteur de MyMove et le séquenceur de Studio. Règles et calculs : src/videoGestures.ts ; réserve d'images :
 * src/videoReserve.ts.
 *
 * Deux sortes de vidéo :
 *   - <video> (copie Cloudflare, vidéo d'essai) : tous les gestes, zoom et réserve compris ;
 *   - lecteur d'un autre site (YouTube en secours) : toucher, avance ×2 (vitesse du lecteur), image par image et retour
 *     rapide par sauts (un saut toutes les 200 ms au plus) ; ni réserve, ni zoom (l'image du cadre ne se lit pas).
 */

/** Ce que les gestes pilotent : la vidéo (temps en secondes de la vidéo elle-même). */
export interface GestureMedia {
  /** Élément vidéo : zoom et réserve d'images ; absent (YouTube) : sauts seulement. */
  video?: HTMLVideoElement
  time(): number
  duration(): number
  paused(): boolean
  play(): void
  pause(): void
  seek(t: number): void
  rate(): number
  setRate(r: number): void
}

export interface GestureOptions {
  /** Zone qui reçoit les touchers (posée sur l'image). */
  zone: HTMLElement
  media: GestureMedia
  /** Bloc agrandi par le zoom (vidéo + canvas) ; <video> seulement. */
  vz?: HTMLElement
  /** Canvas des images de la réserve, dans vz, à la même place que la vidéo. */
  toile?: HTMLCanvasElement
  /** Bulle montrée pendant un geste (« ×2 », « ◂◂ ×2 », temps). */
  bulle?: HTMLElement
  /** Touchers courts (côté -1 / 0 / 1 ; double : second toucher au même endroit). */
  toucher(cote: number, double: boolean): void
  /** Deux touchers sur un bord ont-ils un sens (∓ 5 s) ? Sinon un toucher sur un bord répond tout de suite. */
  doubleCote?: boolean
  /** Instant montré dans la bulle (vidéo coupée : temps du match entier). */
  montre?(t: number): number
  /** Un geste commence (vrai) ou finit (faux). */
  occupe?(b: boolean): void
  /** Le geste a calé la vidéo sur t (image par image, retour rapide). */
  fin?(t: number): void
  /** Molette seule = zoom (plein écran : pas de page à faire défiler). Sinon Ctrl + molette, ou image déjà agrandie. */
  moletteSeule?(): boolean
  /** Le zoom a changé (×1 : image entière). */
  zoom?(s: number): void
}

const IGNORER = 'button,a,input,select,textarea,[data-sans-geste]'

export function creerGestes(o: GestureOptions) {
  const { zone, media: m } = o
  const vid = m.video
  const vz = vid ? o.vz : undefined
  const ab = new AbortController()
  const sig = { signal: ab.signal }
  const res = vid ? new FrameReserve(vid) : null
  const dispo = () => !!res && res.dispo()
  const montre = o.montre ?? ((t: number) => t)

  /* ---------------------------------------------------------------- état */
  const ZM = {
    s: 1,
    ux: 0,
    uy: 0,
    pts: new Map<number, [number, number]>(),
    pince: null as null | { d0: number; s0: number; px: number; py: number; raf: number; ech: [number, number, number][] },
    pan: null as null | { id: number; x0: number; y0: number; ux0: number; uy0: number; bouge: boolean; ech: [number, number, number][] },
    geste: false,
    multi: false,
    stop: false,
    elan: null as null | { vx: number; vy: number; t: number; raf: number },
  }
  const FR = {
    id: null as number | null,
    x0: 0,
    y0: 0,
    lx: 0,
    dx: 0,
    t0: 0,
    jouait: false,
    tm: 0,
    actif: false,
    vert: false,
    cote: 0,
    rapide: 0,
    rate0: 1,
    iv: 0,
    pos: null as number | null,
    attR: 0,
    dern: 0,
    vise: null as number | null,
    cible: null as number | null,
    doigt: true,
    tapPossible: false,
    tapId: -1,
    tap: { dernier: 0, cote: 0, tm: 0 },
    montre: null as number | null,
    jeton: 0,
    dessine: 0,
    occupe: false,
    sautTm: 0,
  }
  const signaler = () => {
    const b = FR.actif || !!FR.rapide
    if (b !== FR.occupe) {
      FR.occupe = b
      o.occupe?.(b)
    }
  }

  /* ---------------------------------------------------------------- zoom (vidéo seulement) */
  const boite = () => {
    const r = zone.getBoundingClientRect()
    return { left: r.left, top: r.top, width: zone.clientWidth, height: zone.clientHeight }
  }
  const contenu = () => contenuDe(zone.clientWidth, zone.clientHeight, vid?.videoWidth ?? 16, vid?.videoHeight ?? 9)
  let zoomVu = 1
  function appliquer() {
    if (!vz) return
    const r = borner({ s: ZM.s, ux: ZM.ux, uy: ZM.uy }, contenu())
    Object.assign(ZM, r.z)
    if (ZM.s === 1) {
      vz.style.transform = ''
      vz.style.transformOrigin = ''
      zone.style.touchAction = ''
    } else {
      vz.style.transformOrigin = '0 0'
      vz.style.transform = `translate(${r.tx.toFixed(2)}px,${r.ty.toFixed(2)}px) scale(${ZM.s.toFixed(4)})`
      zone.style.touchAction = 'none'
    }
    if (ZM.s !== zoomVu) {
      zoomVu = ZM.s
      o.zoom?.(ZM.s)
    }
  }
  const poser = (z: Zoom) => {
    ZM.s = z.s
    ZM.ux = z.ux
    ZM.uy = z.uy
    appliquer()
  }
  function elanFin() {
    const E = ZM.elan
    if (!E) return
    cancelAnimationFrame(E.raf)
    ZM.elan = null
  }
  function elan(now: number) {
    const E = ZM.elan
    if (!E) return
    const dt = Math.max(0, Math.min(50, now - E.t))
    E.t = now
    const B = contenu()
    const ux = ZM.ux
    const uy = ZM.uy
    ZM.ux += (E.vx * dt) / B.W
    ZM.uy += (E.vy * dt) / B.H
    appliquer()
    const d = Math.hypot((ZM.ux - ux) * B.W, (ZM.uy - uy) * B.H)
    const f = Math.exp(-dt / ELAN_TAU)
    E.vx *= f
    E.vy *= f
    if (Math.hypot(E.vx, E.vy) < 0.02 || (dt > 0 && d < 0.01)) return elanFin()
    E.raf = requestAnimationFrame(elan)
  }
  const lancerElan = (v: [number, number] | null, now: number) => {
    if (v && Math.hypot(v[0], v[1]) > 0.3 && ZM.s > 1) ZM.elan = { vx: v[0], vy: v[1], t: now, raf: requestAnimationFrame(elan) }
  }
  function raz() {
    elanFin()
    pinceFin()
    ZM.pan = null
    ZM.s = 1
    appliquer()
  }
  function milieu() {
    const a = [...ZM.pts.values()].slice(0, 2)
    return { x: (a[0][0] + a[1][0]) / 2, y: (a[0][1] + a[1][1]) / 2, d: Math.max(20, Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1])) }
  }
  function panDebut(id: number, x: number, y: number) {
    ZM.pan = { id, x0: x, y0: y, ux0: ZM.ux, uy0: ZM.uy, bouge: false, ech: [[performance.now(), x, y]] }
  }
  /* pincement : le point de l'image sous le milieu des doigts reste sous ce milieu (zoom et déplacement d'un même geste),
     appliqué une fois par image d'écran avec les deux positions les plus récentes */
  function pinceDebut() {
    const mi = milieu()
    const b = boite()
    const B = contenu()
    ZM.pan = null
    ZM.geste = true
    ZM.multi = true
    elanFin()
    ZM.pince = { d0: mi.d, s0: ZM.s, px: (mi.x - b.left - ZM.ux * B.W) / ZM.s, py: (mi.y - b.top - ZM.uy * B.H) / ZM.s, raf: 0, ech: [[performance.now(), mi.x, mi.y]] }
  }
  function pinceAppliquer() {
    const P = ZM.pince
    if (!P) return
    P.raf = 0
    if (ZM.pts.size < 2) return
    const mi = milieu()
    const b = boite()
    const B = contenu()
    const s2 = Math.max(1, Math.min(ZOOM_MAX, (P.s0 * mi.d) / P.d0))
    P.ech.push([performance.now(), mi.x, mi.y])
    if (P.ech.length > 12) P.ech.shift()
    poser({ s: s2, ux: (mi.x - b.left - s2 * P.px) / B.W, uy: (mi.y - b.top - s2 * P.py) / B.H })
  }
  function pinceFin() {
    const P = ZM.pince
    if (!P) return
    if (P.raf) cancelAnimationFrame(P.raf)
    ZM.pince = null
  }

  /* ---------------------------------------------------------------- bulle et canvas de la réserve */
  function bulle(txt: string | null, ou = '50%') {
    const el = o.bulle
    if (!el) return
    if (txt == null) {
      el.hidden = true
      return
    }
    el.textContent = txt
    el.style.left = ou
    el.hidden = false
  }
  function cacher() {
    FR.montre = null
    FR.dessine = ++FR.jeton
    if (o.toile) o.toile.hidden = true
  }
  type Img = NonNullable<ReturnType<FrameReserve['get']>>
  function dessiner(x: Img) {
    const j = ++FR.jeton
    const c = o.toile
    if (!res || !c) return
    res
      .bitmap(x)
      .then((bm) => {
        if (j <= FR.dessine) return // une demande plus récente est déjà peinte
        FR.dessine = j
        if (c.width !== bm.width || c.height !== bm.height) {
          c.width = bm.width
          c.height = bm.height
        }
        c.getContext('2d')!.drawImage(bm, 0, 0)
        c.hidden = false
      })
      .catch(() => {})
  }
  /* image de t (réserve) : l'exacte, sinon la plus proche, remplacée dès que la bonne arrive */
  function montrerT(t: number) {
    if (!res) return
    const k = kDe(t)
    const x = res.get(k) ?? res.near(k, 1e9)
    if (!x) return
    FR.montre = x.k === k ? null : k
    dessiner(x)
  }
  res?.ecouter((k) => {
    if (FR.montre === k) {
      const x = res.get(k)
      if (x) {
        FR.montre = null
        dessiner(x)
      }
    }
  })
  const duree = () => {
    const d = m.duration()
    return Number.isFinite(d) && d > 0 ? d : 1e9
  }
  /* sans réserve : un saut de la vidéo à la fois (<video> : le suivant au « seeked » ; autre lecteur : 200 ms au plus) */
  function aller() {
    if (FR.cible == null) return
    if (vid ? vid.seeking : FR.sautTm) return
    const t = FR.cible
    FR.cible = null
    m.seek(t)
    if (!vid)
      FR.sautTm = window.setTimeout(() => {
        FR.sautTm = 0
        aller()
      }, 200)
  }
  vid?.addEventListener(
    'seeked',
    () => {
      if (FR.actif || FR.rapide < 0) aller()
    },
    sig,
  )
  vid?.addEventListener(
    'timeupdate',
    () => {
      if (FR.rapide > 0) rapideBulle()
    },
    sig,
  )
  const reprendre = () => (FR.jouait ? m.play() : m.pause())

  /* ---------------------------------------------------------------- glisser (image par image) */
  function activer(x: number | null) {
    if (FR.actif) return
    window.clearTimeout(FR.tm)
    FR.tm = 0
    FR.actif = true
    if (!m.paused()) m.pause()
    FR.t0 = m.time()
    FR.vise = null
    FR.dx = 0
    if (x != null) FR.lx = x
    res?.autour(FR.t0, -1)
    zone.style.cursor = 'ew-resize'
    bulle(bulleGlisser(FR.t0, FR.t0, montre))
    signaler()
  }
  function glisser(d: number) {
    FR.dx += d
    const t = tempsGlisser(FR.t0, FR.dx, boite().width, duree())
    FR.vise = t
    if (res && dispo()) {
      // jamais de sauts de la vidéo enchaînés : la réserve (la plus proche disponible, remplacée dès que la bonne arrive)
      montrerT(t)
      const k = kDe(t)
      const sn = d > 0 ? -1 : 1 // les suivantes dans le sens du geste, décodées d'avance
      for (let i = 1; i <= 3; i++) {
        const y = res.get(k + sn * i)
        if (y) void res.bitmap(y)
      }
      res.autour(t, d > 0 ? -1 : 1)
    } else {
      FR.cible = t
      aller()
    }
    bulle(bulleGlisser(t, FR.t0, montre))
  }
  /* la vidéo se cale une seule fois ; le canvas part quand elle y est */
  function caler(t: number | null) {
    if (t == null) return cacher()
    window.clearTimeout(FR.sautTm)
    FR.sautTm = 0
    FR.cible = null
    if (vid && o.toile && !o.toile.hidden) {
      vid.addEventListener('seeked', cacher, { once: true, signal: ab.signal })
      window.setTimeout(cacher, 1500)
    }
    if (Math.abs(m.time() - t) > 0.005) m.seek(t)
    else cacher()
    o.fin?.(t)
  }

  /* ---------------------------------------------------------------- avance / retour rapide (appui long sur un côté) */
  function rapideBulle() {
    const t = FR.rapide < 0 && FR.pos != null ? FR.pos : m.time()
    const b = bulleRapide(FR.rapide, t, montre)
    bulle(b.texte, b.gauche)
  }
  function rapide(c: number) {
    if (FR.id === null || FR.actif || FR.rapide) return
    FR.tm = 0
    FR.rapide = c
    if (c > 0) {
      FR.rate0 = m.rate() || 1
      m.setRate(VITE)
      if (m.paused()) m.play()
      // autre lecteur : pas d'événement de temps, la bulle suit à la main
      if (!vid) FR.iv = window.setInterval(rapideBulle, 200)
    } else {
      if (!m.paused()) m.pause()
      FR.pos = m.time()
      FR.attR = 0
      FR.dern = performance.now()
      FR.cible = null
      res?.autour(FR.pos, -1, 3, 3)
      FR.iv = window.setInterval(recule, 40)
    }
    rapideBulle()
    signaler()
  }
  function recule() {
    const now = performance.now()
    const ms = now - FR.dern
    FR.dern = now
    if (FR.pos == null || !Number.isFinite(FR.pos)) FR.pos = m.time()
    const t = pasRecul(FR.pos, ms)
    if (res && dispo()) {
      const k = kDe(t)
      const x = res.get(k) ?? res.near(k, 2)
      if (x) {
        dessiner(x)
        FR.pos = t
        FR.attR = 0
      } else {
        // bloc pas encore prêt : on attend au plus 250 ms, puis la plus proche à 1,5 s près
        if (!FR.attR) FR.attR = now
        if (now - FR.attR > ATTENTE_RECUL) {
          const y = res.near(k, 45)
          if (y) dessiner(y)
          FR.pos = t
        }
      }
      res.autour(FR.pos, -1, 3, 3)
    } else {
      FR.pos = t
      FR.cible = t
      aller()
    }
    rapideBulle()
  }
  function rapideStop() {
    window.clearInterval(FR.iv)
    FR.iv = 0
    const recul = FR.rapide < 0
    if (FR.rapide > 0) m.setRate(FR.rate0)
    FR.rapide = 0
    if (recul) caler(FR.pos != null && Number.isFinite(FR.pos) ? FR.pos : null)
    FR.pos = null
  }

  /* ---------------------------------------------------------------- pointeurs */
  zone.addEventListener(
    'pointerdown',
    (e) => {
      if ((e.target as Element).closest?.(IGNORER)) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const souris = e.pointerType === 'mouse'
      if (!souris && e.isPrimary && ZM.pts.size) {
        // premier doigt d'un geste : aucun autre n'est posé (doigts fantômes purgés)
        ZM.pts.clear()
        pinceFin()
        ZM.pan = null
        ZM.multi = false
        ZM.geste = false
      }
      if (ZM.elan) {
        elanFin()
        ZM.stop = true
      }
      ZM.pts.set(e.pointerId, [e.clientX, e.clientY])
      if (!souris) {
        try {
          zone.setPointerCapture(e.pointerId)
        } catch {
          /* rien */
        }
      }
      if (ZM.pts.size === 2) {
        // deuxième doigt : pincement / déplacement (le glisser s'arrête) ; <video> seulement
        if (FR.id !== null) annuler()
        if (vz) pinceDebut()
        else ZM.multi = true
        return
      }
      if (ZM.pts.size > 2) return
      if (souris && ZM.s > 1) {
        // souris sur une image agrandie : glisser la déplace
        panDebut(e.pointerId, e.clientX, e.clientY)
        FR.id = null
        FR.tapPossible = true
        FR.tapId = e.pointerId
        FR.x0 = e.clientX
        FR.y0 = e.clientY
        return
      }
      if (ZM.multi) return // doigt reposé pendant qu'un autre reste du pincement : rien
      const r = boite()
      const cote = coteDe(r.width ? (e.clientX - r.left) / r.width : 0.5)
      window.clearTimeout(FR.tm)
      Object.assign(FR, {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        lx: e.clientX,
        actif: false,
        vert: false,
        cible: null,
        pos: null,
        jouait: !m.paused(),
        cote,
        doigt: !souris,
        tapPossible: true,
        tapId: e.pointerId,
      })
      FR.tm = window.setTimeout(() => {
        if (FR.id === null || FR.actif || FR.vert) return
        if (cote) rapide(cote)
        else activer(null)
      }, LONG)
    },
    sig,
  )
  zone.addEventListener(
    'pointermove',
    (e) => {
      if (ZM.pts.has(e.pointerId)) ZM.pts.set(e.pointerId, [e.clientX, e.clientY])
      if (ZM.pince) {
        if (ZM.pts.has(e.pointerId) && !ZM.pince.raf) ZM.pince.raf = requestAnimationFrame(pinceAppliquer)
        e.preventDefault()
        return
      }
      const G = ZM.pan
      if (G && G.id === e.pointerId) {
        const dx = e.clientX - G.x0
        const dy = e.clientY - G.y0
        G.ech.push([performance.now(), e.clientX, e.clientY])
        if (G.ech.length > 12) G.ech.shift()
        if (!G.bouge) {
          if (Math.hypot(dx, dy) < (e.pointerType === 'mouse' ? SEUIL_SOURIS - 1 : SEUIL_DOIGT)) return
          G.bouge = true
          ZM.geste = true
          FR.tapPossible = false
        }
        const B = contenu()
        ZM.ux = G.ux0 + dx / B.W
        ZM.uy = G.uy0 + dy / B.H
        appliquer()
        return
      }
      if (FR.id !== e.pointerId) return
      if (FR.rapide) {
        // appui long sur un côté puis glisser : on passe au glisser
        if (Math.abs(e.clientX - FR.x0) < 10) return
        rapideStop()
        activer(e.clientX)
        FR.lx = e.clientX
        return
      }
      if (!FR.actif) {
        if (FR.vert) return
        const s = sensDuGeste(e.clientX - FR.x0, e.clientY - FR.y0, FR.doigt)
        if (s === 'vertical') {
          // la page défile : rien d'autre
          FR.vert = true
          FR.tapPossible = false
          window.clearTimeout(FR.tm)
          return
        }
        if (!s) return
        FR.tapPossible = false
        window.clearTimeout(FR.tm)
        try {
          zone.setPointerCapture(e.pointerId)
        } catch {
          /* rien */
        }
        activer(e.clientX)
        FR.lx = e.clientX
        return
      }
      const d = e.clientX - FR.lx
      FR.lx = e.clientX
      if (d) glisser(d)
      e.preventDefault()
    },
    sig,
  )
  /* geste interrompu (deuxième doigt, nouvelle action, fermeture) : l'état d'avant */
  function annuler() {
    window.clearTimeout(FR.tm)
    FR.tm = 0
    const jouait = FR.jouait
    if (FR.rapide) {
      const avance = FR.rapide > 0
      rapideStop()
      if (avance && !jouait) m.pause()
    }
    if (FR.actif) {
      FR.actif = false
      zone.style.cursor = ''
      caler(FR.vise)
      if (jouait) m.play()
    }
    FR.vise = null
    FR.id = null
    bulle(null)
    signaler()
  }
  function finPointeur(e: PointerEvent) {
    const now = performance.now()
    const etaitPince = !!ZM.pince || ZM.multi
    ZM.pts.delete(e.pointerId)
    if (ZM.pince) {
      if (ZM.pts.size < 2) {
        // un doigt levé : fin du pincement ; l'autre ne fait plus rien
        const P = ZM.pince
        pinceFin()
        lancerElan(e.type === 'pointerup' ? vitesse(P.ech, now) : null, now)
      }
    } else {
      const G = ZM.pan
      if (G && G.id === e.pointerId) {
        ZM.pan = null
        if (G.bouge) lancerElan(e.type === 'pointerup' ? vitesse(G.ech, now) : null, now)
      }
    }
    if (!ZM.pts.size) {
      ZM.geste = false
      ZM.multi = false
    }
    if (ZM.stop && !ZM.pts.size) {
      // toucher qui a arrêté l'élan : pas un toucher court
      ZM.stop = false
      FR.tapPossible = false
      if (FR.id === e.pointerId && !FR.actif && !FR.rapide && !FR.vert) {
        window.clearTimeout(FR.tm)
        FR.id = null
        return
      }
    }
    const tap = FR.tapPossible && FR.tapId === e.pointerId && !etaitPince && e.type === 'pointerup'
    if (FR.id === e.pointerId) {
      window.clearTimeout(FR.tm)
      FR.tm = 0
      FR.id = null
      if (FR.rapide) {
        // fin de l'avance / du retour rapide : l'état d'avant
        rapideStop()
        bulle(null)
        reprendre()
        signaler()
        return
      }
      if (FR.actif) {
        FR.actif = false
        zone.style.cursor = ''
        bulle(null)
        caler(FR.vise)
        if (FR.jouait) m.play()
        FR.vise = null
        signaler()
        return
      }
      if (FR.vert) {
        FR.vert = false
        return
      }
    }
    if (tap) toucherCourt(e)
    FR.tapPossible = false
  }
  zone.addEventListener('pointerup', finPointeur, sig)
  zone.addEventListener('pointercancel', finPointeur, sig)
  zone.addEventListener(
    'lostpointercapture',
    (e) => {
      if (ZM.pts.has(e.pointerId)) finPointeur(e)
    },
    sig,
  )
  /* touchers courts : ceux du lecteur ; deux touchers au centre d'une image agrandie = image entière */
  function toucherCourt(e: PointerEvent) {
    const r = boite()
    const cote = coteDe((e.clientX - r.left) / (r.width || 1))
    const now = performance.now()
    const T = FR.tap
    if (T.tm && T.cote === cote && now - T.dernier < DOUBLE_MS) {
      window.clearTimeout(T.tm)
      T.tm = 0
      T.dernier = 0
      if (!cote && ZM.s > 1) return raz()
      o.toucher(cote, true)
      return
    }
    T.dernier = now
    T.cote = cote
    window.clearTimeout(T.tm)
    T.tm = window.setTimeout(
      () => {
        T.tm = 0
        o.toucher(cote, false)
      },
      delaiToucher(cote, !!o.doubleCote, ZM.s > 1),
    )
  }
  /* ni menu du navigateur, ni sélection, ni zoom de la page sur la vidéo */
  zone.addEventListener('contextmenu', (e) => e.preventDefault(), sig)
  zone.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length >= 2) e.preventDefault()
    },
    { passive: false, signal: ab.signal },
  )
  zone.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length >= 2 || FR.actif || FR.rapide || ZM.s > 1 || ZM.geste) e.preventDefault()
    },
    { passive: false, signal: ab.signal },
  )
  zone.addEventListener('gesturestart', (e) => e.preventDefault(), sig)
  zone.addEventListener(
    'wheel',
    (e) => {
      if (!vz) return
      // molette seule : la page défile (sauf image agrandie ou plein écran) ; Ctrl + molette ou pincement du pavé : zoom
      if (!e.ctrlKey && ZM.s <= 1 && !o.moletteSeule?.()) return
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY
      if (!dy) return
      e.preventDefault()
      elanFin()
      const b = boite()
      poser(zoomAutour(ZM, contenu(), e.clientX - b.left, e.clientY - b.top, ZM.s * Math.exp(-dy * (e.ctrlKey && Math.abs(dy) < 40 ? 0.01 : 0.0015))))
    },
    { passive: false, signal: ab.signal },
  )
  vid?.addEventListener('loadedmetadata', appliquer, sig)
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => appliquer()) : null
  ro?.observe(zone)

  /* vidéo figée (pause) : la réserve se prépare autour, derrière d'abord */
  vid?.addEventListener(
    'pause',
    () => {
      if (FR.rapide) return
      window.setTimeout(() => {
        if (!ab.signal.aborted && vid.paused && !vid.seeking) res?.autour(vid.currentTime, -1)
      }, 250)
    },
    sig,
  )

  return {
    /** Image entière (nouvelle action, double toucher au centre). */
    raz,
    /** Geste en cours (image par image, avance ou retour rapide, pincement) ? */
    occupe: () => FR.actif || !!FR.rapide || ZM.geste,
    /** Interrompre le geste en cours (l'état d'avant). */
    annuler,
    zoom: () => ZM.s,
    detruire() {
      annuler()
      window.clearTimeout(FR.tap.tm)
      window.clearTimeout(FR.sautTm)
      elanFin()
      pinceFin()
      ab.abort()
      ro?.disconnect()
      raz()
      cacher()
      res?.detruire()
      zone.style.touchAction = ''
      zone.style.cursor = ''
    },
  }
}

export type Gestes = ReturnType<typeof creerGestes>
