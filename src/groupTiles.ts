/** Petite info des tuiles (maquette 09b, oui de Geoffroy le 11/12) : réponses du matin et vœux. Courte (≈ 16 signes : la
 * tuile coupe au-delà sur téléphone). Fichier pur (src/components/GroupTile.tsx les affiche), testé par tools/test-tuiles-groupe.ts. */
export function wellnessTileText(answered: number, accounts: number, day: string): string | undefined {
  if (!accounts) return undefined
  const dow = new Date(`${day}T12:00:00`).getDay()
  // Week-end : pas de questionnaire, rien à compter.
  if (!answered && (dow === 0 || dow === 6)) return undefined
  return `${answered}/${accounts} ce matin`
}

export function lampTileText(chosen: number, granted: number): string | undefined {
  if (granted) return `${granted} ${granted > 1 ? 'vœux réalisés' : 'vœu réalisé'}`
  if (chosen) return `${chosen} ${chosen > 1 ? 'ont choisi' : 'a choisi'}`
  return undefined
}

