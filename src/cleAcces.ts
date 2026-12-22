import { appareil } from './accesCore'
import { serverConfig, supabase } from './sync'

/*
 * Clés d'accès du compte connecté (WebAuthn, serveur des comptes : GoTrue ≥ 2.197 avec GOTRUE_PASSKEY_ENABLED).
 * Chacun ajoute et retire LES SIENNES ; un administrateur ne peut que toutes les retirer (« Rétablir l'accès »).
 * La clé s'ajoute aux autres façons d'entrer, elle n'en ferme aucune : Google et le code par e-mail marchent toujours.
 */

export interface CleAcces {
  id: string
  nom: string
  creeLe: string
  vueLe: string | null
}

/** Le serveur propose-t-il les clés d'accès, et cet appareil sait-il en faire ? */
export async function clesPossibles(): Promise<'oui' | 'bientot' | 'appareil'> {
  if (!serverConfig) return 'bientot'
  const r = await fetch(`${serverConfig.url}/auth/v1/settings`, { headers: { apikey: serverConfig.key } })
  if (!r.ok) throw new Error('settings')
  const s = (await r.json()) as { passkeys_enabled?: boolean }
  if (s.passkeys_enabled !== true) return 'bientot'
  return typeof window.PublicKeyCredential === 'function' && window.isSecureContext ? 'oui' : 'appareil'
}

export async function mesCles(): Promise<CleAcces[]> {
  const { data, error } = await supabase!.auth.passkey.list()
  if (error) throw error
  return data.map((c) => ({ id: c.id, nom: c.friendly_name || 'Clé d’accès', creeLe: c.created_at, vueLe: c.last_used_at ?? null }))
}

/** Ajoute une clé sur cet appareil. Rend faux si la personne a fermé la fenêtre du téléphone ou de l'ordinateur. */
export async function ajouterCle(): Promise<boolean> {
  const { data, error } = await supabase!.auth.registerPasskey()
  if (error) {
    const e = error as { code?: string; name?: string; cause?: { name?: string } }
    if (e.name === 'NotAllowedError' || e.cause?.name === 'NotAllowedError' || e.code === 'ERROR_CEREMONY_ABORTED') return false
    throw error
  }
  // Nom lisible (« iPhone · Safari ») ; s'il ne passe pas, la clé est quand même ajoutée.
  await supabase!.auth.passkey.update({ passkeyId: data.id, friendlyName: appareil(navigator.userAgent) }).catch(() => undefined)
  return true
}

export async function retirerCle(id: string): Promise<void> {
  const { error } = await supabase!.auth.passkey.delete({ passkeyId: id })
  if (error) throw error
}

/** Message simple pour une erreur du serveur ou de l'appareil. */
export function texteErreurCle(e: unknown): string {
  const code = (e as { code?: string }).code ?? ''
  const nom = (e as { cause?: { name?: string } }).cause?.name ?? ''
  if (nom === 'InvalidStateError' || code === 'webauthn_credential_exists' || code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return 'Cet appareil a déjà sa clé.'
  if (code === 'too_many_passkeys') return 'Le nombre de clés est au maximum : retire celle que tu n’utilises plus.'
  if (code === 'reauthentication_needed' || code === 'session_expired') return 'Reconnecte-toi, puis ajoute ta clé.'
  return navigator.onLine ? 'La clé n’a pas pu être enregistrée. Réessaie dans un moment.' : 'Pas de réseau : réessaie une fois connecté.'
}
