import type { CSSProperties } from 'react'
import { pictoParts, type PictoId } from '../wellnessPictos'

/**
 * Picto maison du wellness (direction A de la charte, 06/12), à la place des émojis : trait fin de la couleur du texte
 * (currentColor), donc à colorer avec `className` ou `style.color`. Décoratif : le mot à côté porte le sens.
 */
export function WellnessPicto({ icon, size = 24, className = '', style }: { icon: PictoId | undefined; size?: number; className?: string; style?: CSSProperties }) {
  const parts = icon ? pictoParts(icon) : []
  if (!parts.length) return null
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={`inline-block shrink-0 align-middle ${className}`} style={style} data-picto={icon}>
      {parts.map(([kind, d], i) =>
        kind === 'p' ? (
          <path key={i} d={d} fill="currentColor" />
        ) : (
          <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        ),
      )}
    </svg>
  )
}
