import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchGroupLamps } from '../lampApi'
import { fetchGroupWellness } from '../wellnessApi'
import { today } from '../db'
import { lampTileText, wellnessTileText } from '../groupTiles'
import { Icon, type IconName } from './ui'

/*
 * Tuiles d'accès d'un groupe, sous son titre (src/pages/Groups.tsx) : Wellness et Vœux. Maquette 09b, variante A2 validée
 * par Geoffroy le 11/12 (les cartes à dégradé rose et jaune du 23/11 étaient « hors thème ») : même carte que les tuiles de
 * l'accueil (fond de carte, bord fin, picto au trait dans un carré doux), cœur du Wellness en corail adouci, étoile des
 * Vœux en or (src/index.css : --coeur, --or et leurs fonds doux). `compact` : petite capsule (lien « Vœux » de
 * src/pages/GroupWellness.tsx).
 */
export type TileTone = 'wellness' | 'lamp'

const TONES: Record<TileTone, string> = {
  wellness: 'bg-coeur-doux text-coeur',
  lamp: 'bg-or-doux text-or',
}

export function GroupTile({ to, icon, title, sub, tone, testId, compact }: { to: string; icon: IconName; title: string; sub?: string; tone: TileTone; testId?: string; compact?: boolean }) {
  const dot = TONES[tone]
  if (compact)
    return (
      <Link to={to} className="card inline-flex min-h-9 w-fit items-center gap-2 rounded-full! py-1 pr-3 pl-1 text-xs font-bold transition hover:border-marque/60 active:scale-[.98]" data-testid={testId}>
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${dot}`}>
          <Icon name={icon} className="h-4 w-4" />
        </span>
        {title} <span className="text-doux">›</span>
      </Link>
    )
  return (
    <Link to={to} className="card flex min-h-14 min-w-0 items-center gap-2.5 p-2.5 transition hover:border-marque/60 active:scale-[.98] sm:pr-3" data-testid={testId}>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-[13px] ${dot}`}>
        <Icon name={icon} className="h-[21px] w-[21px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm leading-tight font-bold">{title}</span>
        {sub && <span className="mt-0.5 block truncate text-[11.5px] leading-tight text-doux">{sub}</span>}
      </span>
      <span className="shrink-0 text-lg leading-none text-doux" aria-hidden>
        ›
      </span>
    </Link>
  )
}

/** Chiffres des deux tuiles du groupe, lus comme les pages Wellness et Vœux (serveur, ou l'appareil en mode essai). */
export function useGroupTileStats(groupId: string | undefined, playerIds: readonly string[], wellness: boolean, lamp: boolean) {
  const [stats, setStats] = useState<{ wellness?: string; lamp?: string }>({})
  const key = playerIds.join(',')
  useEffect(() => {
    let live = true
    setStats({})
    if (!groupId || !playerIds.length) return
    const day = today()
    if (wellness)
      void fetchGroupWellness(groupId, playerIds, 1).then((r) => {
        if (!live || !r.ok) return
        const answered = [...r.value.accounts].filter((id) => r.value.entries.get(id)?.some((e) => e.day === day)).length
        setStats((s) => ({ ...s, wellness: wellnessTileText(answered, r.value.accounts.size, day) }))
      })
    if (lamp)
      void fetchGroupLamps(groupId, playerIds).then((r) => {
        if (!live || !r.ok) return
        const rows = [...r.value.rows.values()]
        setStats((s) => ({ ...s, lamp: lampTileText(rows.filter((x) => x.wishes.length).length, rows.filter((x) => x.granted).length) }))
      })
    return () => {
      live = false
    }
  }, [groupId, key, wellness, lamp]) // eslint-disable-line react-hooks/exhaustive-deps
  return stats
}
