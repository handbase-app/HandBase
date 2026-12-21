import { useCallback, useState, useSyncExternalStore, type RefCallback } from 'react'

/** Formats d'écran (mêmes seuils que les variants rail / side / wide de index.css). */
export const MQ = {
  /** Téléphone couché : peu de hauteur. */
  rail: '(orientation: landscape) and (max-height: 520px)',
  /** Ordinateur / tablette : menu à gauche. */
  side: '(min-width: 1024px) and (min-height: 521px)',
  /** Grand écran : assez de place pour une colonne de filtres à côté de la liste. */
  xl: '(min-width: 1280px) and (min-height: 521px)',
  /** Maître-détail (liste à gauche, fiche à droite) : ordinateur, et téléphone couché assez large (liste étroite,
   *  voir --md-col dans index.css). */
  split: '(min-width: 1024px) and (min-height: 521px), (orientation: landscape) and (max-height: 520px) and (min-width: 640px)',
}

/*
 * Plein écran d'un lecteur : la disposition de la page est figée tant qu'il dure (21/12, Geoffroy : « quand j'appuie sur
 * le bouton plein écran, ça ferme la vidéo »). L'écran entier change la taille de la fenêtre (et le téléphone passe en
 * paysage) : sans ce gel, la page passait d'une disposition à l'autre (fiche seule ↔ liste + fiche, MasterDetail) et
 * refaisait la fiche à neuf, lecteur compris. Le gel est posé AVANT la demande (les changements de taille arrivent avant
 * l'événement fullscreenchange) et levé quand plus rien n'est en plein écran.
 */
// Deux raisons de figer : plein écran du navigateur en cours (api), ou lecteur posé sur tout l'écran sans plein écran du
// navigateur (iPhone : on tourne le téléphone pendant qu'il couvre l'écran ; css).
let apiHold = false
let cssHold = false
let frozen = false
const lastSeen = new Map<string, boolean>()
const frozenSubs = new Set<() => void>()
function refreeze() {
  const on = apiHold || cssHold
  if (frozen === on) return
  frozen = on
  for (const f of frozenSubs) f()
}
function setFrozen(on: boolean) {
  apiHold = on
  refreeze()
}
/** Lecteur posé sur tout l'écran (sans plein écran du navigateur) : la page derrière garde sa disposition. */
export function holdLayout(on: boolean) {
  cssHold = on
  refreeze()
}
if (typeof document !== 'undefined')
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) setFrozen(false)
  })

/** Met `el` en plein écran sans que la page change de disposition derrière lui (voir plus haut). */
export function requestFullscreenKeepLayout(el: HTMLElement): Promise<void> {
  setFrozen(true)
  // Demande restée sans réponse (navigateur intégré, webview…) : la page ne reste pas figée pour rien.
  const lapse = window.setTimeout(() => !document.fullscreenElement && setFrozen(false), 2000)
  return el.requestFullscreen({ navigationUI: 'hide' }).then(
    () => window.clearTimeout(lapse),
    (e: unknown) => {
      window.clearTimeout(lapse)
      if (!document.fullscreenElement) setFrozen(false)
      throw e
    },
  )
}

function readMedia(query: string) {
  if (frozen && lastSeen.has(query)) return lastSeen.get(query)!
  const v = window.matchMedia(query).matches
  lastSeen.set(query, v)
  return v
}

/** Vrai tant que la requête média correspond (suit les rotations et redimensionnements ; figé pendant un plein écran). */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', cb)
      frozenSubs.add(cb)
      return () => {
        m.removeEventListener('change', cb)
        frozenSubs.delete(cb)
      }
    },
    () => readMedia(query),
    () => false,
  )
}

/** Largeur d'un élément, suivie (ResizeObserver) : à poser avec `ref={…}`. 0 tant qu'il n'est pas affiché. */
export function useWidth<T extends HTMLElement>(): [RefCallback<T>, number] {
  const [w, setW] = useState(0)
  const ref = useCallback<RefCallback<T>>((el) => {
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    ro.observe(el)
    // React 19 : la fonction renvoyée est appelée au démontage.
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}
