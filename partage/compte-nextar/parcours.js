/*
 * COMPTE NEXTAR : le parcours « Se connecter à Nextar » (états, sans écran). ecran.js l'affiche ; une autre appli peut
 * l'afficher à sa façon (mêmes états, mêmes actions).
 *
 * Écrans (etat.ecran) :
 *  - « choix »      : Continuer avec Google / Continuer avec Apple / Recevoir un code par e-mail (et mot de passe) ;
 *  - « adresse »    : saisie de l'adresse e-mail ;
 *  - « code »       : saisie du code à 6 chiffres (le lien du mail marche aussi) ;
 *  - « question »   : « Tu as déjà un compte Nextar ? » (moyen qui ne correspond à aucun compte) ;
 *  - « relier »     : connecté par l'ancien moyen : « Relier Apple à ton compte ? » ;
 *  - « code-adresse » : code envoyé à l'adresse ajoutée au compte (relier un e-mail) ;
 *  - « depart »     : on part chez Google / Apple ;
 *  - « fini »       : session remise à l'appli (surSession).
 * Règle : jamais deux comptes pour la même personne par accident. Un moyen inconnu ne crée un compte qu'après « Non, je
 * n'ai pas de compte » (et seulement si le serveur accepte les inscriptions) ; sinon on se connecte par l'ancien moyen et
 * on relie.
 */
import { DELAI_RENVOI_S, ErreurCompte, ESSAIS_MAX, estCompteNeuf, adresseValable, genreErreur, nettoyerCode, texteErreur } from './noyau.js'

/**
 * @param {object} o
 * @param {ReturnType<typeof import('./noyau.js').creerClient>} o.client
 * @param {string} o.retour         adresse de retour de l'appli (adresseRetour(base, 'connexion'))
 * @param {(session: object, info: {moyen: string}) => (void|Promise<void>)} o.surSession  la session, à ranger par l'appli
 * @param {(url: string) => void} [o.aller]  départ chez le fournisseur (location.assign par défaut)
 * @param {() => number} [o.maintenant]
 * @param {boolean} [o.motDePasse]  proposer « Se connecter avec un mot de passe » (anciens comptes)
 */
export function creerParcours({ client, retour, surSession, aller = (u) => globalThis.location.assign(u), maintenant = () => Date.now(), motDePasse = false }) {
  /** @type {any} */
  let etat = { ecran: 'choix', occupe: false, erreur: '', info: '', reglages: null, motDePasse }
  const ecouteurs = new Set()
  const poser = (maj) => {
    etat = { ...etat, ...maj }
    for (const f of ecouteurs) f(etat)
  }
  const erreurDe = (e, moyen) => (e instanceof ErreurCompte ? texteErreur(e.genre, { moyen }) : texteErreur('serveur'))
  const genre = (e) => (e instanceof ErreurCompte ? e.genre : 'serveur')

  async function remettre(session, moyen) {
    poser({ ecran: 'fini', occupe: false, erreur: '', info: '' })
    await surSession(session, { moyen })
  }

  /** Après toute connexion réussie : moyen à relier ? compte neuf ? sinon la session part à l'appli. */
  async function apresConnexion(session, moyen) {
    const aRelier = client.aRelier()
    if (aRelier && aRelier.moyen !== moyen) return poser({ ecran: 'relier', occupe: false, erreur: '', info: '', session, aRelier, moyen })
    if (aRelier) client.poserARelier(null) // même moyen : rien à relier
    if (moyen !== 'email' && estCompteNeuf(session.user, maintenant()) && !client.estGarde(session.user.id))
      return poser({ ecran: 'question', occupe: false, erreur: '', info: '', moyenInconnu: moyen, sessionNeuve: session, email: '' })
    await remettre(session, moyen)
  }

  async function envoyer(email, creer) {
    poser({ occupe: true, erreur: '', info: '' })
    try {
      const { envoyeA } = await client.envoyerCode(email, { creer, retour })
      poser({ ecran: 'code', occupe: false, email, envoyeA, essais: 0, creer, bloque: false })
    } catch (e) {
      if (genre(e) === 'compte_inconnu') return poser({ ecran: 'question', occupe: false, moyenInconnu: 'email', email, sessionNeuve: null })
      poser({ occupe: false, erreur: erreurDe(e, 'email') })
    }
  }

  const p = {
    get etat() {
      return etat
    },
    /** fn(etat) à chaque changement ; rend de quoi arrêter d'écouter. */
    ecouter(fn) {
      ecouteurs.add(fn)
      return () => ecouteurs.delete(fn)
    },

    /**
     * Ouverture de l'écran : lit les moyens ouverts sur le serveur, puis traite le retour d'un fournisseur ou d'un lien
     * (`retourLu` : prendreRetour() du noyau) s'il y en a un.
     */
    async demarrer(retourLu = null) {
      poser({ occupe: true })
      let reglages
      try {
        reglages = await client.reglages()
      } catch {
        // Serveur injoignable : l'e-mail reste proposé (il dira lui-même ce qui ne va pas).
        reglages = { google: false, apple: false, email: true, inscriptionOuverte: false, injoignable: true }
      }
      const aRelier = client.aRelier()
      const resultat = client.prendreResultat()
      poser({ reglages, occupe: false, aRelierEnAttente: aRelier, erreur: resultat?.erreur || '', info: resultat?.info || '' })
      if (!retourLu) return
      if (retourLu.genre === 'lien') {
        poser({ occupe: true })
        try {
          return await apresConnexion(await client.verifierJeton(retourLu.jeton, retourLu.type), 'email')
        } catch (e) {
          return poser({ occupe: false, erreur: erreurDe(e, 'email') })
        }
      }
      const enCours = client.pkceEnCours()
      const moyen = enCours?.fournisseur || ''
      if (retourLu.genre === 'erreur') {
        client.oublierPkce()
        const g = new ErreurCompte(
          // signup_disabled arrive avec error=access_denied : le code d'erreur passe avant.
          retourLu.code ? genreErreur({ code: retourLu.code, message: retourLu.description }, { operation: 'retour' }) : genreErreur({ code: retourLu.erreur }, { operation: 'retour' }),
        )
        if (g.genre === 'compte_inconnu' && retourLu.mode !== 'relier')
          return poser({ ecran: 'question', moyenInconnu: moyen, email: '', sessionNeuve: null })
        return poser({ erreur: erreurDe(g, moyen) })
      }
      if (retourLu.genre === 'code') {
        poser({ occupe: true })
        try {
          const r = await client.echangerCode(retourLu.code)
          if (r.mode === 'relier') {
            client.poserARelier(null)
            client.poserResultat({ info: `${r.fournisseur === 'apple' ? 'Apple' : 'Google'} est relié à ton compte.` })
            return await remettre(r.session, r.fournisseur)
          }
          return await apresConnexion(r.session, r.fournisseur)
        } catch (e) {
          return poser({ occupe: false, erreur: erreurDe(e, moyen) })
        }
      }
    },

    /** Bouton de l'écran de choix : 'google', 'apple', 'email' (l'écran du mot de passe est celui de l'appli). */
    async choisir(moyen) {
      if (moyen === 'email') return poser({ ecran: 'adresse', erreur: '', info: '' })
      poser({ occupe: true, erreur: '', info: '' })
      try {
        const url = await client.adresseFournisseur(moyen, { retour })
        poser({ ecran: 'depart', occupe: true, moyenEnCours: moyen })
        aller(url)
      } catch (e) {
        poser({ ecran: 'choix', occupe: false, erreur: erreurDe(e, moyen) })
      }
    },

    /** Écran « adresse » : envoie le code (sans créer de compte : une adresse inconnue mène à la question). */
    async envoyer(email) {
      const e = String(email || '').trim()
      if (!adresseValable(e)) return poser({ erreur: texteErreur('adresse_invalide') })
      return envoyer(e, false)
    },

    /** Écran « code » ou « code-adresse » : vérifie les 6 chiffres. */
    async valider(code) {
      const c = nettoyerCode(code)
      if (c.length !== 6) return poser({ erreur: 'Le code fait 6 chiffres.' })
      if (etat.bloque || (etat.essais || 0) >= ESSAIS_MAX) return poser({ bloque: true, erreur: texteErreur('trop_essais') })
      poser({ occupe: true, erreur: '', info: '' })
      try {
        if (etat.ecran === 'code-adresse') {
          const s = await client.verifierAdresse(etat.email, c, { envoyeA: etat.envoyeA })
          client.poserARelier(null)
          return await remettre(s, etat.moyen)
        }
        return await apresConnexion(await client.verifierCode(etat.email, c, { envoyeA: etat.envoyeA }), 'email')
      } catch (e) {
        const essais = (etat.essais || 0) + 1
        const g = genre(e)
        const bloque = essais >= ESSAIS_MAX || g === 'trop_essais' || g === 'code_expire'
        poser({ occupe: false, essais, bloque, erreur: essais >= ESSAIS_MAX && g === 'code_faux' ? texteErreur('trop_essais') : erreurDe(e, 'email') })
      }
    },

    /** Secondes à attendre avant de pouvoir redemander un code (0 : tout de suite). */
    attenteRenvoi() {
      if (!etat.envoyeA) return 0
      return Math.max(0, Math.ceil(DELAI_RENVOI_S - (maintenant() - etat.envoyeA) / 1000))
    },

    /** « Renvoyer un code ». */
    async renvoyer() {
      const s = p.attenteRenvoi()
      if (s > 0) return poser({ info: `Tu pourras redemander un code dans ${s} s.` })
      if (etat.ecran === 'code-adresse') {
        poser({ occupe: true, erreur: '', info: '' })
        try {
          const { envoyeA } = await client.changerAdresse(etat.session.access_token, etat.email, { retour })
          return poser({ occupe: false, envoyeA, essais: 0, bloque: false, info: 'Nouveau code envoyé.' })
        } catch (e) {
          return poser({ occupe: false, erreur: erreurDe(e, 'email') })
        }
      }
      await envoyer(etat.email, !!etat.creer)
      if (etat.ecran === 'code' && !etat.erreur) poser({ info: 'Nouveau code envoyé.' })
    },

    /**
     * Écran « question » (« Tu as déjà un compte Nextar ? ») : oui = se connecter par l'ancien moyen pour relier ;
     * non = créer le compte (si le serveur accepte les inscriptions).
     */
    async repondre(dejaUnCompte) {
      const moyen = etat.moyenInconnu
      poser({ occupe: true, erreur: '', info: '' })
      if (dejaUnCompte) {
        if (etat.sessionNeuve) {
          try {
            await client.abandonnerCompteNeuf(etat.sessionNeuve.access_token)
          } catch (e) {
            return poser({ occupe: false, erreur: erreurDe(e, moyen) })
          }
        }
        client.poserARelier(moyen === 'email' ? { moyen, email: etat.email } : { moyen })
        return poser({
          ecran: 'choix',
          occupe: false,
          sessionNeuve: null,
          aRelierEnAttente: client.aRelier(),
          info: 'Connecte-toi avec ta façon habituelle : on reliera ensuite les deux.',
        })
      }
      if (etat.sessionNeuve) {
        const s = etat.sessionNeuve
        client.garder(s.user.id)
        return remettre(s, moyen)
      }
      if (moyen === 'email' && etat.reglages?.inscriptionOuverte) return envoyer(etat.email, true)
      poser({ occupe: false, erreur: texteErreur('inscription_fermee') })
    },

    /** Écran « relier » : oui = relier le moyen attendu à ce compte ; non = continuer sans. */
    async relier(oui) {
      const { session, aRelier, moyen } = etat
      if (!oui) {
        client.poserARelier(null)
        return remettre(session, moyen)
      }
      poser({ occupe: true, erreur: '', info: '' })
      try {
        if (aRelier.moyen === 'email') {
          const { envoyeA } = await client.changerAdresse(session.access_token, aRelier.email, { retour })
          return poser({ ecran: 'code-adresse', occupe: false, email: aRelier.email, envoyeA, essais: 0, bloque: false })
        }
        const url = await client.adresseLiaison(session.access_token, aRelier.moyen, { retour })
        client.poserARelier(null)
        // L'appli garde la session (connectée), puis on part chez le fournisseur ; le retour relie (mode « relier »).
        await surSession(session, { moyen })
        poser({ ecran: 'depart', occupe: true, moyenEnCours: aRelier.moyen })
        aller(url)
      } catch (e) {
        // Relier impossible (déjà relié ailleurs, adresse prise…) : on le dit, la personne peut continuer sans.
        poser({ occupe: false, erreur: erreurDe(e, aRelier.moyen) })
      }
    },

    /** Annuler le moyen à relier en attente (« Ne plus relier »). */
    oublierARelier() {
      client.poserARelier(null)
      poser({ aRelierEnAttente: null, info: '' })
    },

    /** Retour à l'écran précédent (Retour, Échap). */
    retour() {
      const prec = { adresse: 'choix', code: 'adresse', question: etat.moyenInconnu === 'email' ? 'adresse' : 'choix', 'code-adresse': 'relier' }[etat.ecran]
      if (etat.ecran === 'question' && etat.sessionNeuve) return // il faut répondre : le compte vient d'être créé
      if (prec) poser({ ecran: prec, erreur: '', info: '', occupe: false })
    },
  }
  return p
}
