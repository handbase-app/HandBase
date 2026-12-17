/** Orientation du téléphone en plein écran : partagé par les lecteurs (components/VideoPlayer.tsx, SimplePlayer.tsx). */

type Orientation = ScreenOrientation & { lock?: (o: string) => Promise<void> }

/** Orientation bloquée en paysage (Android, plein écran) ; refusée sans bruit ailleurs. */
export function lockLandscape(locked: { current: boolean }) {
  try {
    const o = screen.orientation as Orientation | undefined
    o?.lock?.('landscape')
      .then(() => (locked.current = true))
      .catch(() => {})
  } catch {
    /* non pris en charge */
  }
}

export function unlockOrientation(locked: { current: boolean }) {
  if (!locked.current) return
  locked.current = false
  try {
    screen.orientation?.unlock()
  } catch {
    /* non pris en charge */
  }
}
