// Types de ecran.js (compte Nextar).
import type { ClientCompte, SessionGoTrue } from './noyau.js'
import type { Parcours } from './parcours.js'

export function ouvrirFenetre(o: {
  titre: string
  texte?: string | (string | Node)[]
  contenu?: Node | null
  boutons: { texte: string; principal?: boolean; action?: () => void }[]
  parent?: HTMLElement
  surFermer?: (() => void) | null
  fermable?: boolean
}): { detruire(): void }
export function monterConnexion(
  racine: HTMLElement,
  o: { parcours: Parcours; surMotDePasse?: () => void; enFenetre?: boolean; moyensFermes?: 'griser' | 'cacher'; titre?: string },
): { detruire(): void }
export function monterFacons(
  racine: HTMLElement,
  o: {
    client: ClientCompte
    jeton: () => Promise<string>
    surSession: (session: SessionGoTrue) => void | Promise<void>
    retour: string
    aller?: (url: string) => void
  },
): { detruire(): void; recharger(): Promise<void> }
