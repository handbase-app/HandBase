/*
 * Néon de l'appli : liseré + halo de la capsule « Nextar » de l'en-tête et du bouton « Avis vocal », pastille micro, notes
 * proposées par l'avis vocal, étiquette « proposé ». Il s'accorde au thème (src/theme.ts : Nuit, Océan, Charbon, Clair,
 * Sable, Ciel) ou au style de l'installation (src/uiStyle.ts : Sport, Officiel, Salle — le style l'emporte, comme pour les
 * autres couleurs). Aucun réglage pour l'utilisateur. La marque (icône de l'appli, écusson, écran d'ouverture) garde
 * toujours son bleu ciel #9BDCFA → #4CC3F5 (menthe jusqu’au 11/12) : elle n'utilise pas ces variables. Le mot « Nextar » (en-tête, connexion) les suit.
 *
 * Variables posées sur <html> (src/theme.ts, applyTheme) ; dégradé, halo et fond « soft » en sont tirés dans src/index.css.
 * Fichier pur : testé par tools/test-capsule-notes.ts (chaque thème et style a son néon, contrastes).
 */

export interface Neon {
  /** Début du dégradé (120°) : le plus lumineux. */
  a: string
  /** Fin du dégradé. */
  b: string
  /** Texte posé sur le néon (note proposée, « proposé », « Tout valider ») : contraste ≥ 4,5 sur a et sur b. */
  ink: string
  /** Néon écrit en texte sur les cartes (« ✦ Proposé : 4 ») : contraste ≥ 4,5 sur le fond des cartes. */
  text: string
}

/** Le bleu ciel du logo (thème Nuit de l'ancien style ; menthe jusqu'au 12/12, « logo bleu partout » de Geoffroy). */
export const BRAND_NEON: Neon = { a: '#9bdcfa', b: '#4cc3f5', ink: '#04192a', text: '#9bdcfa' }

/** Variables CSS d'un néon. */
export const neonVars = (n: Neon): Record<string, string> => ({ '--neon-a': n.a, '--neon-b': n.b, '--neon-ink': n.ink, '--neon-text': n.text })
