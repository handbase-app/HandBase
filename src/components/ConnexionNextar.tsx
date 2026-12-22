import { useEffect, useRef, type CSSProperties } from 'react'
import { adresseRetour } from '../../partage/compte-nextar/noyau.js'
import { monterConnexion, monterFacons } from '../../partage/compte-nextar/ecran.js'
import '../../partage/compte-nextar/compte-nextar.css'
import { baseAppli, compte, ouvrirSession, parcoursConnexion } from '../compteNextar'
import { supabase } from '../sync'
import { MesCles } from './MesCles'

/*
 * Écrans du compte Nextar (module commun partage/compte-nextar, sans React : monté dans un <div>) :
 *  - ConnexionNextar : « Se connecter à Nextar » (Google, Apple, code par e-mail ; mot de passe en lien discret) ;
 *  - FaconsConnexion : « Mes façons de me connecter » (Réglages → Mon compte, et l'écran d'un compte sans accès).
 * Branchement sur supabase-js : src/compteNextar.ts.
 */

/** Couleurs de l'appli pour le module (variables --cn-*). */
const couleurs = {
  '--cn-accent': 'var(--color-primary, var(--color-accent))',
  '--cn-sur-accent': 'var(--color-on-primary, #fff)',
  '--cn-carte': 'var(--color-panel)',
  '--cn-texte': 'var(--color-fg)',
  '--cn-doux': 'var(--color-muted)',
  '--cn-trait': 'var(--color-line)',
} as CSSProperties // erreur / ok : classe cn-appli (src/index.css), qui suit le thème clair ou sombre

/** Écran « Se connecter à Nextar » (Google, Apple, code par e-mail ; « Se connecter avec un mot de passe » en lien discret). */
export function ConnexionNextar({ onMotDePasse }: { onMotDePasse: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const motDePasse = useRef(onMotDePasse)
  useEffect(() => {
    motDePasse.current = onMotDePasse
  })
  useEffect(() => {
    if (!compte || !ref.current) return
    const ecran = monterConnexion(ref.current, { parcours: parcoursConnexion(), surMotDePasse: () => motDePasse.current() })
    return () => ecran.detruire()
  }, [])
  return <div ref={ref} className="cn-appli" style={couleurs} data-testid="connexion-nextar" />
}

/** « Mes façons de me connecter » (compte connecté). */
export function FaconsConnexion() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!compte || !ref.current) return
    const bloc = monterFacons(ref.current, {
      client: compte,
      jeton: async () => (await supabase!.auth.getSession()).data.session?.access_token ?? '',
      surSession: ouvrirSession,
      // Retour sur les réglages : AuthGate termine la liaison, cet écran affiche le message.
      retour: adresseRetour(baseAppli() + 'parametres', 'relier'),
    })
    return () => bloc.detruire()
  }, [])
  if (!compte) return null
  return (
    <section className="card flex flex-col gap-2 p-4" data-testid="facons-connexion">
      <div className="section-title mb-0">Mes façons de me connecter</div>
      <div ref={ref} className="cn-appli" style={couleurs} />
      <MesCles />
    </section>
  )
}
