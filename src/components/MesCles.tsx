import { useEffect, useState } from 'react'
import { quand } from '../accesCore'
import { ajouterCle, clesPossibles, mesCles, retirerCle, texteErreurCle, type CleAcces } from '../cleAcces'
import { adresseMonCompte } from '../compteClub'
import { ask } from './Confirm'
import { Icon } from './ui'

/**
 * « Clé d'accès » du compte connecté (dans « Mes façons de me connecter ») : ajouter, retirer les siennes. « Bientôt » tant que
 * le serveur ne les propose pas. Sur l'appli d'un club, la clé vit dans le compte Nextar : un lien y mène.
 */
export function MesCles() {
  const [etat, setEtat] = useState<'oui' | 'bientot' | 'appareil' | null>(null)
  const [cles, setCles] = useState<CleAcces[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const ailleurs = adresseMonCompte()
  useEffect(() => {
    if (ailleurs) return
    let la = true
    void (async () => {
      try {
        const p = await clesPossibles()
        const l = p === 'bientot' ? [] : await mesCles()
        if (la) {
          setCles(l)
          setEtat(p)
        }
      } catch {
        /* serveur muet : rien n'est affiché, le reste de l'écran marche */
      }
    })()
    return () => {
      la = false
    }
  }, [ailleurs])

  async function faire(f: () => Promise<unknown>) {
    setBusy(true)
    setErr('')
    try {
      await f()
      setCles(await mesCles())
    } catch (e) {
      setErr(texteErreurCle(e))
    } finally {
      setBusy(false)
    }
  }
  const titre = (sous: string) => (
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-semibold">Clé d’accès</span>
      <span className="block text-xs text-muted">{sous}</span>
    </span>
  )
  if (ailleurs)
    return (
      <a href={ailleurs} className="flex min-h-12 items-center gap-3 border-t border-line pt-2">
        {titre('L’empreinte, le visage ou le code du téléphone. Elle vit dans ton compte Nextar.')}
        <span className="shrink-0 text-xs font-semibold text-primary">Ouvrir</span>
      </a>
    )
  if (!etat) return null
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-2" data-testid="mes-cles">
      <div className="flex min-h-12 items-center gap-3">
        {titre(etat === 'appareil' ? 'Ce navigateur ne sait pas en faire : essaie sur ton téléphone.' : 'L’empreinte, le visage ou le code du téléphone.')}
        {etat === 'bientot' && <span className="shrink-0 text-xs text-muted">bientôt</span>}
        {etat === 'oui' && (
          <button type="button" className="btn-soft min-h-11 w-auto shrink-0 px-4 text-xs" disabled={busy} onClick={() => void faire(ajouterCle)}>
            {busy ? '…' : 'Ajouter'}
          </button>
        )}
      </div>
      {cles.map((c) => (
        <div key={c.id} className="flex min-h-12 items-center gap-3 rounded-xl bg-panel-2 px-3">
          <Icon name="key" className="h-4 w-4 shrink-0 text-vert" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{c.nom}</span>
            <span className="block text-xs text-muted">
              Ajoutée {quand(c.creeLe)}
              {c.vueLe && ` · utilisée ${quand(c.vueLe)}`}
            </span>
          </span>
          <button
            type="button"
            className="min-h-11 shrink-0 px-2 text-xs font-semibold text-primary"
            disabled={busy}
            aria-label={`Retirer la clé ${c.nom}`}
            onClick={() => void (async () => (await ask(`Retirer la clé « ${c.nom} » ? Google et le code par e-mail marchent toujours.`, { ok: 'Retirer' })) && faire(() => retirerCle(c.id)))()}
          >
            Retirer
          </button>
        </div>
      ))}
      {err && <p className="text-xs text-red-700" role="alert">{err}</p>}
    </div>
  )
}
