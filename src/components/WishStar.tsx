import { useEffect, useId, useRef, useState } from 'react'
import type { LampWish } from '../lamp'
import {
  backgroundStars,
  glide,
  headSize,
  pathAhead,
  SKY_H,
  SKY_W,
  sparkles,
  star,
  star4,
  starK,
  starPose,
  trailLength,
  trailWidth,
  WISH_AT,
  WISH_PATHS,
  wishHalo,
  wishIcon,
  wishSkyLabel,
  wishSlots,
} from '../wishStar'

/*
 * « Mes vœux » dessinés (maquette 08 du 08/12/2026, à la place de la Lampe d'Aladin) : un ciel de nuit, une étoile filante
 * dont la place sur le chemin et la longueur de traînée suivent le pourcentage de la saison, des paillettes derrière elle ;
 * au bout du chemin, les 3 vœux du jeune (dans son ordre) grandissent et s'éclairent ensemble ; à 100 %, l'étoile les
 * rejoint (éclat d'étoiles). `granted` : vœu réalisé, au centre en or (aucune donnée ne le tient encore : voir src/wishStar.ts).
 * Calculs purs : src/wishStar.ts (tools/test-etoile-voeux.ts). Couleurs fixes (ciel de nuit), lisibles en clair et en sombre.
 * Mouvement : la traînée, la tête, les paillettes et le fond scintillent (CSS, .ws-* de src/index.css) ; quand le pourcentage
 * change, l'étoile glisse vers sa nouvelle place (requestAnimationFrame). Réduire les animations : image fixe.
 * Utilisé par l'onglet « Mes vœux » (src/components/PlayerLamp.tsx), la fiche (src/components/LampStaff.tsx) et la page
 * « Vœux du groupe » (src/pages/GroupLamps.tsx, `still` : une image fixe par ligne).
 */

const C = { ciel: '#0B2540', ciel2: '#12385E', eteinte: '#6F93B5', or: '#FFC23A', orClair: '#FFE7A3', tete: '#FFF6D8' }
const BG = backgroundStars()
const f1 = (v: number) => (Math.round(v * 10) / 10).toString()
const GLIDE_MS = 1100

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Avancée affichée : glisse de l'ancienne vers la nouvelle quand `k` change (immédiat si les animations sont réduites). */
function useGlide(k: number, still: boolean): number {
  const [shown, setShown] = useState(k)
  const shownRef = useRef(k)
  useEffect(() => {
    const from = shownRef.current
    if (from === k) return
    if (still || reducedMotion()) {
      shownRef.current = k
      setShown(k)
      return
    }
    let raf = 0
    const t0 = performance.now()
    const step = (t: number) => {
      const v = glide(from, k, (t - t0) / GLIDE_MS)
      shownRef.current = v
      setShown(v)
      if (t - t0 < GLIDE_MS) raf = requestAnimationFrame(step)
      else {
        shownRef.current = k
        setShown(k)
      }
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [k, still])
  return shown
}

export function WishSky({
  pct,
  wishes,
  granted,
  size = 240,
  label,
  still = false,
}: {
  pct: number
  /** Vœux choisis, dans l'ordre (3 au plus). */
  wishes: readonly LampWish[]
  granted?: string | null
  size?: number
  label?: string
  /** Image fixe (listes) : ni scintillement ni glissement. */
  still?: boolean
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const k = useGlide(starK(pct), still)
  const end = k >= 1
  const slots = wishSlots(
    wishes.map((w) => w.id),
    k,
    granted,
  )
  const halo = wishHalo(k)
  const pose = starPose(k)
  const L = trailLength(k)
  const w = trailWidth(k)
  const head = headSize(k)
  const ahead = pathAhead(k)
  const sp = sparkles(k)
  const [vx, vy] = WISH_AT
  return (
    <svg
      viewBox={`0 0 ${SKY_W} ${SKY_H}`}
      width={size}
      style={{ maxWidth: '100%', height: 'auto' }}
      className={`wish-sky${still ? ' ws-still' : ''}`}
      role="img"
      aria-label={label ?? wishSkyLabel(pct, wishes, granted)}
    >
      <defs>
        <radialGradient id={`${uid}-ciel`} cx="0.6" cy="0.1" r="1.2">
          <stop offset="0" stopColor={C.ciel2} />
          <stop offset="1" stopColor={C.ciel} />
        </radialGradient>
        <radialGradient id={`${uid}-halo`}>
          <stop offset="0" stopColor={C.orClair} stopOpacity="0.9" />
          <stop offset="0.45" stopColor={C.or} stopOpacity="0.35" />
          <stop offset="1" stopColor={C.or} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-trainee`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={f1(L)} y2="0">
          <stop offset="0" stopColor={C.orClair} stopOpacity="0.95" />
          <stop offset="0.35" stopColor={C.or} stopOpacity="0.55" />
          <stop offset="1" stopColor={C.or} stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width={SKY_W} height={SKY_H} rx="12" fill={`url(#${uid}-ciel)`} />
      {/* Étoiles du fond (graine fixe), en 3 groupes qui scintillent à tour de rôle. */}
      {[0, 1, 2].map((gi) => (
        <g key={gi} className={`ws-bg ws-bg-${gi}`}>
          {BG.filter((_, i) => i % 3 === gi).map(([x, y, o], i) => (
            <circle key={i} cx={f1(x)} cy={f1(y)} r="0.8" fill="#fff" opacity={(o * 0.5).toFixed(2)} />
          ))}
        </g>
      ))}
      {/* Chemin qui reste, en pointillés discrets. */}
      {ahead.length > 0 && <polyline points={ahead.map(([x, y]) => `${f1(x)},${f1(y)}`).join(' ')} fill="none" stroke={C.eteinte} strokeWidth="1" strokeDasharray="2 4" opacity="0.5" />}
      {/* Les 3 vœux, ensemble ; places libres : étoiles éteintes. */}
      <circle className="ws-halo" cx={vx} cy={vy} r={f1(halo.r)} fill={`url(#${uid}-halo)`} opacity={halo.opacity.toFixed(2)} />
      {slots.map((s, i) => {
        const wish = s.id ? wishes.find((x) => x.id === s.id) : undefined
        const tr = `translate(${f1(vx + s.dx)} ${f1(vy + s.dy)}) scale(${s.scale.toFixed(3)})`
        if (!s.id)
          return (
            <g key={`vide-${i}`} transform={tr}>
              <path d={star(0, 0, 13, 5.2, 5)} fill="none" stroke={C.eteinte} strokeWidth={(1.8 / s.scale).toFixed(2)} strokeLinejoin="round" opacity={(0.35 + 0.25 * k).toFixed(2)} />
            </g>
          )
        return (
          <g key={s.id} transform={tr}>
            {s.granted && <circle r="30" fill={`url(#${uid}-halo)`} />}
            <path
              d={WISH_PATHS[wishIcon(wish ?? { id: s.id })]}
              fill={s.filled ? C.or : 'none'}
              fillOpacity="0.9"
              stroke={s.filled ? C.tete : C.orClair}
              strokeWidth={(2.2 / s.scale).toFixed(2)}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={s.opacity.toFixed(2)}
            />
          </g>
        )
      })}
      {/* Paillettes laissées sur le chemin déjà fait. */}
      {sp.map(([x, y, age], i) => (
        <path key={i} className="ws-spark" style={{ animationDelay: `${((i * 0.37) % 1.6).toFixed(2)}s` }} d={star4(x, y, 2.1)} fill={C.orClair} opacity={(0.25 + 0.4 * age).toFixed(2)} />
      ))}
      {end ? (
        // Arrivée : l'étoile a rejoint les vœux, éclat d'étoiles autour.
        <g transform={`translate(${vx} ${vy})`}>
          <g className="ws-burst">
            {Array.from({ length: 10 }, (_, i) => {
              const a = (i * Math.PI) / 5 + 0.3
              return <path key={i} d={star4(38 * Math.cos(a), 38 * Math.sin(a), i % 2 ? 2.4 : 3.6)} fill={C.orClair} />
            })}
          </g>
        </g>
      ) : (
        // L'étoile filante : traînée vers l'arrière du chemin (repère local : tête en 0,0, traînée vers +x).
        <g transform={`translate(${f1(pose.x)} ${f1(pose.y)}) rotate(${f1((pose.angle * 180) / Math.PI)})`}>
          <path className="ws-trail" d={`M0 ${f1(w)}L${f1(L)} 0L0 ${f1(-w)}Z`} fill={`url(#${uid}-trainee)`} />
          <circle r={f1(head * 3)} fill={`url(#${uid}-halo)`} />
          <path className="ws-head" d={star4(0, 0, head)} fill={C.tete} />
        </g>
      )}
    </svg>
  )
}
