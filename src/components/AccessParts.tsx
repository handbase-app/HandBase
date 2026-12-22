import { useId, type MouseEvent, type ReactNode } from 'react'
import { APPLI, APPLIS, listeEquipes, ouverture, type Appli, type Ouverture, type Personne } from '../accesCore'
import { NextarPictogram } from './Brand'
import { pillClass } from './FilterWindow'
import { initials } from './ProfileMenu'
import { Icon, type IconName } from './ui'

/* Petites pièces de la page « Accès » (maquette 80, section 8) : écussons, interrupteur, pastilles, équipes. */

const BOUCLIER =
  'M-146.08,-165.77 Q-146.08,-176 -135.85,-176 H135.85 Q146.08,-176 146.08,-165.77 V-10.56 C146.08,88 70.12,140.8 0,176 C-70.12,140.8 -146.08,88 -146.08,-10.56 Z'

/** Écusson d'une appli : sa couleur, son bandeau, sa lettre (l'appli Nextar garde le sien). */
export function Ecusson({ appli, className = 'h-7 w-7' }: { appli: Appli; className?: string }) {
  const id = useId().replace(/:/g, '')
  if (appli === 'nextar') return <NextarPictogram className={className} />
  const { couleur, lettre } = APPLI[appli]
  return (
    <svg viewBox="-161.08 -191 322.16 382" className={`shrink-0 ${className}`} aria-hidden>
      <clipPath id={id}>
        <path d={BOUCLIER} />
      </clipPath>
      <path d={BOUCLIER} fill="#0F2238" />
      <path d="M-151,-181 H151 V-92 H-151 Z" fill={couleur} clipPath={`url(#${id})`} />
      <path d={BOUCLIER} fill="none" stroke={couleur} strokeWidth="24" clipPath={`url(#${id})`} />
      <text x="0" y="92" textAnchor="middle" fontFamily='"Barlow Condensed", sans-serif' fontWeight="800" fontSize="210" fill="#fff">
        {lettre}
      </text>
    </svg>
  )
}

const ETAT: Record<Ouverture, string> = { ouvert: 'ouverte', coupe: 'pas ouverte', jamais: 'comme avant, pas encore réglée ici' }

/** Les six écussons d'une personne ; une appli pas ouverte (ou pas encore réglée ici) est grisée. */
export function Ecussons({ p }: { p: Personne }) {
  const ouvertes = APPLIS.filter((a) => ouverture(p, a) === 'ouvert').map((a) => APPLI[a].nom)
  return (
    <span className="flex shrink-0 gap-1" role="img" aria-label={ouvertes.length ? `Applis ouvertes : ${ouvertes.join(', ')}` : 'Aucune appli ouverte'}>
      {APPLIS.map((a) => {
        const o = ouverture(p, a)
        return (
          <span key={a} title={`${APPLI[a].nom} : ${ETAT[o]}`} className={o === 'ouvert' ? '' : 'opacity-25 grayscale'}>
            <Ecusson appli={a} className="h-6 w-6" />
          </span>
        )
      })}
    </span>
  )
}

const TEINTES = ['#4CC3F5', '#F8922A', '#8B73F2', '#1FAA64', '#E6374F', '#26A9AB', '#D4A72C', '#E06CB0']
/** Bulle aux initiales, d'une couleur propre à la personne. */
export function Bulle({ nom, id, className = 'h-11 w-11 text-sm' }: { nom: string; id: string; className?: string }) {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const teinte = TEINTES[h % TEINTES.length]
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-extrabold text-fg ${className}`} style={{ background: `color-mix(in srgb, ${teinte} 32%, transparent)` }}>
      {initials(nom.replace(/\.$/, '')) || '?'}
    </span>
  )
}

/** Petite étiquette (façon de se connecter, clé d'accès, attente). */
export function Etiquette({ children, ton = 'neutre', icone }: { children: ReactNode; ton?: 'neutre' | 'vert' | 'ambre'; icone?: IconName }) {
  const c = ton === 'vert' ? 'bg-vert-doux text-vert' : ton === 'ambre' ? 'bg-ambre-doux text-ambre' : 'bg-panel-2 text-muted'
  return (
    <span className={`inline-flex min-h-6 items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold whitespace-nowrap ${c}`}>
      {icone && <Icon name={icone} className="h-3 w-3" />}
      {children}
    </span>
  )
}

/** Comment la personne se connecte, sa clé d'accès, ou l'attente de sa 1re connexion. */
export function Etiquettes({ p }: { p: Personne }) {
  if (!p.vue_le) return <Etiquette ton="ambre" icone="clock">En attente de sa 1re connexion</Etiquette>
  return (
    <>
      {p.connexion === 'google' && <Etiquette>G&nbsp; Google</Etiquette>}
      {p.connexion === 'code' && <Etiquette icone="mail">Code par e-mail</Etiquette>}
      {!!p.cles && (
        <Etiquette ton="vert" icone="key">
          Clé d’accès
        </Etiquette>
      )}
    </>
  )
}

/** Interrupteur (44 px de haut au doigt), à la couleur de l'appli. */
export function Interrupteur({ on, couleur, label, occupe, fige, onChange }: { on: boolean; couleur: string; label: string; occupe?: boolean; fige?: boolean; onChange: (on: boolean, e: MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      aria-busy={occupe}
      disabled={occupe || fige}
      onClick={(e) => onChange(!on, e)}
      className={`grid h-11 w-14 shrink-0 place-items-center ${occupe ? 'animate-pulse' : ''} ${fige ? 'cursor-default opacity-60' : ''}`}
    >
      <span className="flex h-7 w-12 items-center rounded-full border border-line p-0.5 transition-colors" style={{ background: on ? couleur : 'var(--color-panel-2)' }}>
        <span className={`h-[22px] w-[22px] rounded-full shadow transition-transform ${on ? 'translate-x-5 bg-white' : 'bg-muted'}`} />
      </span>
    </button>
  )
}

/** Choix d'équipes en pastilles. `toutes` : « Toutes les équipes » (null) proposé en premier. */
export function ChoixEquipes({ value, options, onChange, toutes = true, disabled }: { value: string[] | null; options: string[]; onChange: (v: string[] | null) => void; toutes?: boolean; disabled?: boolean }) {
  // Une équipe déjà réglée dont le groupe n'existe plus : gardée, à retirer d'un toucher.
  const noms = [...options, ...(value ?? []).filter((v) => !options.includes(v))]
  const choisi = new Set(value ?? [])
  const pastille = (on: boolean) => `${pillClass(on)} min-h-11`
  if (!noms.length && !toutes) return <p className="text-xs text-muted">Aucune équipe pour l’instant : une équipe, c’est un groupe créé par l’administrateur.</p>
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Équipes" title={listeEquipes(value)}>
      {toutes && (
        <button type="button" aria-pressed={value === null} disabled={disabled} className={pastille(value === null)} onClick={() => onChange(null)}>
          Toutes les équipes
        </button>
      )}
      {noms.map((n) => {
        const on = choisi.has(n)
        return (
          <button
            key={n}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            className={pastille(on)}
            // La dernière équipe retirée : aucune équipe, jamais « toutes » sans le dire.
            onClick={() => onChange(on ? [...choisi].filter((x) => x !== n) : [...choisi, n])}
          >
            {n}
          </button>
        )
      })}
    </div>
  )
}

/** Point d'ancrage d'une bulle : là où l'on a touché. */
export const ancre = (e: MouseEvent<HTMLElement>) => {
  const r = e.currentTarget.getBoundingClientRect()
  return { x: r.left + r.width / 2, top: r.top, bottom: r.bottom }
}

export const Erreur = ({ children }: { children?: ReactNode }) =>
  children ? (
    <p role="alert" className="rounded-xl bg-ambre-doux px-3 py-2 text-xs text-ambre">
      {children}
    </p>
  ) : null
