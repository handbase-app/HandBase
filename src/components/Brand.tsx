import { useId } from 'react'
import { useAppBrand } from '../appBrand'
import type { SportWord } from '../sportWordmark'

/*
 * Identité de l'appli à l'écran : Nextar par défaut, réglable par les administrateurs (Réglages → Administration → « Appli :
 * nom et logo » ; src/appBrandCore.ts). Distincte de celle de l'organisation qui l'utilise (fédération, ligue… : nom et
 * logo de Réglages → Style de l'installation, affichés sur l'accueil).
 *
 * Logo Nextar (30/11/2026) : l'ÉCUSSON, forme classique à pointe, bande bleu ciel portant « NEXTAR » (menthe jusqu’au 11/12, passée au bleu de la charte), X à l'étoile filante
 * sur le bleu nuit. Fichiers : public/brand/nextar-pictogramme.svg (l'écusson seul, détouré), public/brand/nextar.svg et
 * nextar-sombre.svg (écusson + mot « Nextar », fond clair / sombre), icônes de l'appli et favicons (public/, tools/icones-sport.py).
 * L'écusson a son propre fond bleu nuit et son liseré : lisible dans tous les styles, en clair comme en sombre.
 *
 * Le sport (« proposition A » du 25/10/2026) : écrit sous le mot « Nextar » de l'écran d'ouverture (index.html) et de
 * l'écran de connexion (NextarLogo), en tracés (src/sportWordmark.ts). Icônes, favicons et écusson : les mêmes pour tous les
 * sports (le nom sous l'icône dit le sport : « Nextar Hand », « Nextar Volley », vite.config.ts).
 */

/**
 * Police du nom de l'appli : une linéale du système, la même dans tous les styles d'installation (le nom fait partie de
 * l'identité de l'appli, proche du mot dessiné dans le logo), pas la police de l'interface (chasse fixe dans Actuel).
 */
export const BRAND_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

/** Pictogramme de l'appli (décoratif : le nom est toujours écrit à côté). */
export function AppMark({ className = 'h-7 w-7' }: { className?: string }) {
  const { mark } = useAppBrand()
  return <img src={mark} alt="" width={28} height={28} className={`shrink-0 object-contain select-none ${className}`} draggable={false} />
}

/** Lockup horizontal : pictogramme + nom de l'appli écrit à côté (taille du texte selon le parent, du pictogramme selon mark). */
export function AppLockup({ mark = 'h-7 w-7', className = '' }: { mark?: string; className?: string }) {
  const { name } = useAppBrand()
  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <AppMark className={mark} />
      <span className="truncate font-extrabold tracking-[-0.01em]" style={{ fontFamily: BRAND_FONT }}>
        {name}
      </span>
    </span>
  )
}

/** Étoile filante du logo Nextar (celle du X de l'écusson et du mot), seule : bouton « Demander » de l'en-tête. Couleur : currentColor. */
export function NextarStar({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="250 86 164 166" className={`shrink-0 ${className}`} aria-hidden fill="currentColor">
      <path d="M407.71,131.10 L351.49,137.70 L318.78,91.51 L307.70,147.01 L253.65,163.85 L303.01,191.54 L302.32,248.14 L343.92,209.76 L397.53,227.90 L373.88,176.48Z" stroke="currentColor" strokeWidth="6.9" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Le mot « Nextar » du logo (le X est une étoile filante), en ligne : bouton « Demander » de l'en-tête. Lettres en
 * currentColor (suivent le thème), traînée et étoile au néon du thème (src/neon.ts : le bleu ciel dans le style de la charte, la menthe en thème Nuit). En-tête
 * (après l'écusson) et écran de connexion (NextarLogo, `sport` : nom du sport dessous). `spin` : l'étoile tourne.
 */
export function NextarWordmark({ className = 'h-5', spin = false, sport }: { className?: string; spin?: boolean; sport?: SportWord }) {
  const id = useId().replace(/:/g, '')
  // Nom du sport dessous (connexion) : viewBox agrandi vers le bas pour le contenir, comme l'écran d'ouverture (vite.config.ts).
  const box = sport ? `50 60 870 ${Math.ceil(sport.bottom + 10 - 60)}` : '50 60 870 215'
  return (
    <svg viewBox={box} className={`w-auto shrink-0 ${className}`} aria-hidden>
      <defs>
        <linearGradient id={`c${id}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" style={{ stopColor: 'var(--neon-b, #4CC3F5)' }} stopOpacity="0" />
          <stop offset="0.6" style={{ stopColor: 'var(--neon-b, #4CC3F5)' }} stopOpacity="0.85" />
          <stop offset="1" style={{ stopColor: 'var(--neon-a, #9BDCFA)' }} />
        </linearGradient>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--neon-a, #9BDCFA)' }} />
          <stop offset="1" style={{ stopColor: 'var(--neon-b, #4CC3F5)' }} />
        </linearGradient>
      </defs>
      <path
        fill="currentColor"
        d="M61.68 262H97.3V122.38L177.64 262H217.42V69.86H181.8V209.74L102.24 69.86H61.68Z M393.18 205.32C394.22 200.12 394.48 197 394.48 191.8C394.48 147.34 363.02 114.58 320.12 114.58C277.74 114.58 244.2 148.12 244.2 190.5C244.2 232.62 278.26 265.38 322.2 265.38C345.86 265.38 364.32 256.8 379.4 239.38C384.86 232.62 388.5 226.64 390.84 219.36H353.14C344.3 229.76 335.72 233.66 321.42 233.66C300.88 233.66 285.8 222.74 281.64 205.32ZM280.6 174.9C286.06 156.18 300.1 146.3 320.64 146.3C341.96 146.3 356 156.44 360.42 174.9Z M598.32 262H632.9V149.42H653.7V117.96H632.9V69.86H598.32V117.96H581.42V149.42H598.32Z M816.98 117.96H785.26V137.2C773.3 121.34 759 114.58 738.2 114.58C695.56 114.58 664.88 146.56 664.88 190.5C664.88 233.92 695.3 265.38 737.42 265.38C757.7 265.38 771.48 259.14 785.26 243.28V262H816.98ZM741.84 146.3C766.54 146.3 784.22 164.76 784.22 191.02C784.22 201.42 780.06 213.38 773.82 220.66C766.8 229.24 755.62 233.66 742.36 233.66C717.14 233.66 699.72 216.5 699.72 191.28C699.72 165.02 717.14 146.3 741.84 146.3Z M842.72 262H877.3V181.92C876.52 160.6 887.44 148.64 908.24 147.86V114.58H905.64C890.82 114.58 883.54 118.74 874.44 132V117.96H842.72Z M403.1,118.0 h43.2 L559.1,262.0 h-43.2 Z"
      />
      <path d="M406.66,260.20 L557.88,138.67 A18.91,18.91 0 0 0 531.43,111.65 L406.66,260.20Z" fill={`url(#c${id})`} />
      <path
        className={spin ? 'wait-spin' : undefined}
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        d="M589.56,99.23 L554.36,103.37 L533.87,74.44 L526.93,109.20 L493.09,119.74 L524.00,137.09 L523.56,172.53 L549.62,148.49 L583.19,159.86 L568.38,127.66Z"
        fill={`url(#s${id})`}
        stroke={`url(#s${id})`}
        strokeWidth="4.3"
        strokeLinejoin="round"
      />
      {/* Néon écrit du thème (src/neon.ts : bleu ciel dans la charte, menthe en thème Nuit, plus soutenu en thème clair). */}
      {sport && <path d={sport.d} style={{ fill: 'var(--neon-text, #9BDCFA)' }} />}
    </svg>
  )
}

/** « NEXTAR » de la bande de l'écusson, en tracés (public/brand/nextar-pictogramme.svg). */
const SHIELD_BAND_WORD =
  'M-120.6 -99.4V-136.4H-114.8L-112.4 -129V-99.4ZM-95.1 -99.4 -116.9 -127.4 -114.8 -136.4 -93 -108.5ZM-95.1 -99.4 -97.3 -106.8V-136.4H-89V-99.4ZM-75.1 -99.4V-136.4H-66.9V-99.4ZM-68.8 -99.4V-106.5H-48.5V-99.4ZM-68.8 -114.9V-121.7H-50.4V-114.9ZM-68.8 -129.3V-136.4H-48.8V-129.3ZM-12.6 -99.4 -22.9 -115.9H-23.9L-38.2 -136.4H-28.4L-18.2 -120.9H-17.2L-2.9 -99.4ZM-38.8 -99.4 -25.2 -119.2 -18.8 -115.7 -29.5 -99.4ZM-16.9 -116.9 -23.2 -120.4 -12.9 -136.4H-3.6ZM17.3 -99.4V-135.9H25.5V-99.4ZM5.7 -129.2V-136.4H37.1V-129.2ZM45.8 -99.4 60.4 -136.4H67.9L82.4 -99.4H73.7L62.6 -130.1H65.6L54.3 -99.4ZM54.1 -106.1V-112.8H74.3V-106.1ZM99.8 -114.7V-120.8H107.6Q110.1 -120.8 111.4 -122Q112.8 -123.3 112.8 -125.4Q112.8 -127.4 111.5 -128.7Q110.2 -130 107.7 -130H99.8V-136.4H108.6Q112.3 -136.4 115.1 -135Q117.9 -133.6 119.4 -131.2Q121 -128.7 121 -125.5Q121 -122.3 119.4 -119.8Q117.9 -117.4 115 -116Q112.2 -114.7 108.4 -114.7ZM93.5 -99.4V-136.4H101.8V-99.4ZM113.7 -99.4 102.1 -115.4 109.7 -117.4 123.4 -99.4Z'

/**
 * Écusson Nextar en ligne (public/brand/nextar-pictogramme.svg, détouré : bande bleu ciel « NEXTAR », X et étoile filante sur
 * le bleu nuit, liseré blanc) : en-tête, avant le mot « Nextar » ; bouton « Demander » du menu de gauche sur téléphone
 * couché (AskButton, src/components/Demander.tsx) ; écran de connexion (NextarLogo). `spin` : l'étoile tourne (demande en
 * cours), l'écusson reste immobile. Proportions 322 × 382 : dans une boîte carrée, il est centré.
 */
export function NextarPictogram({ className = 'h-9 w-9', spin = false }: { className?: string; spin?: boolean }) {
  const id = useId().replace(/:/g, '')
  const shield =
    'M-146.08,-165.77 Q-146.08,-176 -135.85,-176 H135.85 Q146.08,-176 146.08,-165.77 V-10.56 C146.08,88 70.12,140.8 0,176 C-70.12,140.8 -146.08,88 -146.08,-10.56 Z'
  return (
    <svg viewBox="-161.08 -191 322.16 382" className={`shrink-0 ${className}`} aria-hidden>
      <defs>
        <linearGradient id={`n${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#14304A" />
          <stop offset="1" stopColor="#0A182D" />
        </linearGradient>
        <linearGradient id={`m${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9BDCFA" />
          <stop offset="1" stopColor="#4CC3F5" />
        </linearGradient>
        <linearGradient id={`c${id}`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#4CC3F5" stopOpacity="0" />
          <stop offset="0.6" stopColor="#4CC3F5" stopOpacity="0.85" />
          <stop offset="1" stopColor="#9BDCFA" />
        </linearGradient>
        <clipPath id={`k${id}`}>
          <path d={shield} />
        </clipPath>
      </defs>
      <path d={shield} fill="#F9F9FA" stroke="#F9F9FA" strokeWidth="26" strokeLinejoin="round" />
      <path d={shield} fill={`url(#n${id})`} />
      <g clipPath={`url(#k${id})`}>
        <path d="M-151.08,-181 H151.08 V-77.44 H-151.08 Z" fill={`url(#m${id})`} />
        <path d={shield} fill="none" stroke={`url(#m${id})`} strokeWidth="42" />
        <path d={shield} fill="none" stroke={`url(#n${id})`} strokeWidth="30" />
      </g>
      <path d={SHIELD_BAND_WORD} fill="#0A182D" />
      <g transform="translate(-4 29.92) scale(0.6) translate(-268 -241)">
        <path d="M129,161 h69 L359,391 h-69 Z" fill="#F9F9FA" />
        <path d="M134.75,388.12 L358.07,193.10 A30.19,30.19 0 0 0 313.93,151.90 L134.75,388.12Z" fill={`url(#c${id})`} />
        <path
          className={spin ? 'wait-spin' : undefined}
          style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
          d="M407.71,131.10 L351.49,137.70 L318.78,91.51 L307.70,147.01 L253.65,163.85 L303.01,191.54 L302.32,248.14 L343.92,209.76 L397.53,227.90 L373.88,176.48Z"
          fill={`url(#m${id})`}
          stroke={`url(#m${id})`}
          strokeWidth="6.9"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  )
}

/**
 * Logo complet de l'écran de connexion : l'écusson, le mot « Nextar » dessous (lettres aux couleurs du thème), et le nom du
 * sport de l'installation (`sport`, src/sportWordmark.ts) comme sur l'écran d'ouverture qui le précède.
 */
export function NextarLogo({ sport, className = '' }: { sport?: SportWord; className?: string }) {
  return (
    <span className={`flex flex-col items-center gap-4 ${className}`}>
      <NextarPictogram className="h-32 w-28" />
      <NextarWordmark className={sport ? 'h-[74px]' : 'h-10'} sport={sport} />
    </span>
  )
}
