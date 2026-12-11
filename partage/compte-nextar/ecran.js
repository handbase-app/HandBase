/*
 * COMPTE NEXTAR : les écrans, en DOM simple (aucun framework). Styles : compte-nextar.css (classes « cn- », couleurs par
 * variables --cn-* : chaque appli met la sienne). Toute fenêtre s'ouvre sur un fond assombri ET flouté (règle de la suite).
 *
 *   monterConnexion(element, { parcours, surMotDePasse?, enFenetre?, moyensFermes? })   écran « Se connecter à Nextar »
 *   monterFacons(element, { client, jeton, surSession, retour, rafraichir? })        « Mes façons de me connecter »
 *   ouvrirFenetre({ titre, texte?, contenu?, boutons })                               fenêtre sur fond flouté
 * Chacune rend { detruire() }.
 */
import { ErreurCompte, estAdresseMasquee, moyensDe, NOM_MOYEN, nettoyerCode, texteErreur } from './noyau.js'

// ---------------------------------------------------------------------------------------------------------------------
// Outils DOM
// ---------------------------------------------------------------------------------------------------------------------

/** h('button', { class: 'x', onclick }, 'texte', autreNoeud) */
function h(tag, attrs = {}, ...enfants) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v)
    else if (k === 'class') el.className = v
    else if (k === 'html') el.innerHTML = v
    else if (k in el && typeof v !== 'string') el[k] = v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const e of enfants.flat()) if (e != null && e !== false) el.append(e instanceof Node ? e : document.createTextNode(String(e)))
  return el
}

/** Texte avec des passages en gras : gras('Code envoyé à ', ['a@b.fr'], '.') */
const gras = (...morceaux) => morceaux.map((m) => (Array.isArray(m) ? h('b', {}, m[0]) : m))

const LOGO = {
  google:
    '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.4 0 20.1 0 24s1 7.6 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>',
  apple:
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M16.37 12.62c-.02-2.33 1.9-3.45 1.99-3.5-1.09-1.59-2.78-1.81-3.38-1.83-1.43-.15-2.8.85-3.53.85-.73 0-1.85-.83-3.04-.81-1.56.02-3.01.91-3.81 2.31-1.63 2.83-.42 7.01 1.17 9.3.78 1.12 1.7 2.38 2.91 2.33 1.17-.05 1.61-.75 3.02-.75 1.41 0 1.81.75 3.04.73 1.26-.02 2.05-1.14 2.82-2.27.89-1.3 1.25-2.56 1.27-2.62-.03-.01-2.43-.93-2.46-3.74zM14.06 5.77c.64-.78 1.08-1.86.96-2.94-.93.04-2.05.62-2.71 1.39-.6.69-1.12 1.79-.98 2.85 1.03.08 2.09-.53 2.73-1.3z"/></svg>',
  email:
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
}
const logo = (moyen) => h('span', { class: 'cn-logo', html: LOGO[moyen] || '' })

/**
 * Fenêtre sur fond assombri et flouté. boutons : [{ texte, principal?, action }] (chaque bouton ferme la fenêtre).
 * Échap ou toucher le fond : ferme et appelle surFermer (rien d'autre : jamais l'action d'un bouton) ; fermable: false :
 * il faut choisir un bouton.
 */
export function ouvrirFenetre({ titre, texte = '', contenu = null, boutons = [], parent = document.body, surFermer = null, fermable = true }) {
  const precedent = document.activeElement
  const fermer = () => {
    document.removeEventListener('keydown', clavier, true)
    fond.remove()
    if (precedent instanceof HTMLElement && precedent.isConnected) precedent.focus()
  }
  const clavier = (e) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    if (!fermable) return
    fermer()
    surFermer?.()
  }
  const idTitre = 'cn-t-' + Math.random().toString(36).slice(2, 8)
  const fenetre = h(
    'div',
    { class: 'cn-fenetre', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': idTitre },
    h('h2', { class: 'cn-titre', id: idTitre }, titre),
    texte ? h('p', { class: 'cn-texte' }, ...(Array.isArray(texte) ? texte : [texte])) : null,
    contenu,
    h(
      'div',
      { class: 'cn-actions' },
      boutons.map((b) =>
        h('button', { type: 'button', class: b.principal ? 'cn-bouton cn-principal' : 'cn-bouton cn-discret', onclick: () => (fermer(), b.action?.()) }, b.texte),
      ),
    ),
  )
  const fond = h('div', { class: 'cn-fond', onclick: (e) => e.target === fond && fermable && (fermer(), surFermer?.()) }, fenetre)
  parent.append(fond)
  document.addEventListener('keydown', clavier, true)
  const premier = fenetre.querySelector('.cn-principal') || fenetre.querySelector('.cn-bouton')
  premier?.focus()
  return { detruire: fermer }
}

// ---------------------------------------------------------------------------------------------------------------------
// « Se connecter à Nextar »
// ---------------------------------------------------------------------------------------------------------------------

/**
 * @param {HTMLElement} racine
 * @param {object} o
 * @param {ReturnType<typeof import('./parcours.js').creerParcours>} o.parcours
 * @param {() => void} [o.surMotDePasse]   lien discret « Se connecter avec un mot de passe » (anciens comptes)
 * @param {boolean} [o.enFenetre]          la carte s'affiche en fenêtre sur fond flouté (appli sans page de connexion)
 * @param {'griser'|'cacher'} [o.moyensFermes]  Google / Apple pas encore ouverts sur le serveur
 * @param {string} [o.titre]
 */
export function monterConnexion(racine, { parcours, surMotDePasse, enFenetre = false, moyensFermes = 'griser', titre = 'Se connecter à Nextar' }) {
  let email = ''
  let code = ''
  let minuterie = 0
  const carte = h('div', { class: 'cn-carte', 'data-cn': 'connexion' })
  const couche = h('div', { class: 'cn-couche' })
  const contenant = enFenetre ? h('div', { class: 'cn-fond cn-fond-page' }, carte) : carte
  racine.append(contenant, couche)

  const bandeaux = (e) => [
    e.erreur ? h('p', { class: 'cn-erreur', role: 'alert' }, e.erreur) : null,
    e.info ? h('p', { class: 'cn-info', role: 'status' }, e.info) : null,
  ]

  function ecranChoix(e) {
    const r = e.reglages || {}
    const bouton = (moyen, texte) => {
      const ouvert = moyen === 'email' ? r.email !== false : !!r[moyen]
      if (!ouvert && moyensFermes === 'cacher') return null
      if (e.aRelierEnAttente?.moyen === moyen) return null // c'est le moyen à relier : on se connecte par un autre
      return h(
        'button',
        { type: 'button', class: `cn-bouton cn-moyen cn-${moyen}`, disabled: e.occupe || !ouvert || !e.reglages, onclick: () => void parcours.choisir(moyen) },
        logo(moyen),
        h('span', {}, texte),
        !ouvert && e.reglages ? h('small', { class: 'cn-bientot' }, 'bientôt') : null,
      )
    }
    const attente = e.aRelierEnAttente
    return [
      h('h2', { class: 'cn-titre' }, titre),
      h('p', { class: 'cn-texte cn-doux' }, 'Un seul compte pour toutes les applis Nextar.'),
      attente
        ? h(
            'p',
            { class: 'cn-info' },
            attente.moyen === 'email'
              ? gras('Connecte-toi avec ta façon habituelle : l’adresse ', [attente.email], ' sera ajoutée ensuite. ')
              : `Connecte-toi avec ta façon habituelle : ${NOM_MOYEN[attente.moyen]} sera relié ensuite. `,
            h('button', { type: 'button', class: 'cn-lien', onclick: () => parcours.oublierARelier() }, 'Ne pas relier'),
          )
        : null,
      ...bandeaux({ ...e, info: attente ? '' : e.info }),
      h('div', { class: 'cn-pile' }, bouton('google', 'Continuer avec Google'), bouton('apple', 'Continuer avec Apple'), bouton('email', 'Recevoir un code par e-mail')),
      surMotDePasse ? h('button', { type: 'button', class: 'cn-lien cn-centre', onclick: () => surMotDePasse() }, 'Se connecter avec un mot de passe') : null,
    ]
  }

  function ecranAdresse(e) {
    const champ = h('input', {
      class: 'cn-champ',
      type: 'email',
      name: 'email',
      autocomplete: 'email',
      inputmode: 'email',
      required: true,
      value: email || e.email || '',
      'aria-label': 'Ton adresse e-mail',
      placeholder: 'prenom.nom@exemple.fr',
      oninput: (ev) => (email = ev.target.value),
    })
    return [
      h('h2', { class: 'cn-titre' }, 'Recevoir un code par e-mail'),
      h(
        'form',
        {
          class: 'cn-pile',
          onsubmit: (ev) => {
            ev.preventDefault()
            email = champ.value
            void parcours.envoyer(champ.value)
          },
        },
        h('label', { class: 'cn-etiquette' }, 'Ton adresse e-mail', champ),
        ...bandeaux(e),
        h('button', { type: 'submit', class: 'cn-bouton cn-principal', disabled: e.occupe }, e.occupe ? 'Envoi…' : 'Recevoir le code'),
      ),
      h('button', { type: 'button', class: 'cn-lien', onclick: () => parcours.retour() }, '← Retour'),
    ]
  }

  function ecranCode(e) {
    const surAdresse = e.ecran === 'code-adresse'
    const champ = h('input', {
      class: 'cn-champ cn-code',
      name: 'code',
      inputmode: 'numeric',
      autocomplete: 'one-time-code',
      maxlength: 9,
      required: true,
      value: code,
      'aria-label': 'Code à 6 chiffres',
      placeholder: '••••••',
      disabled: e.bloque,
      oninput: (ev) => {
        code = nettoyerCode(ev.target.value)
        if (code.length === 6 && !e.occupe) void parcours.valider(code)
      },
    })
    const attente = parcours.attenteRenvoi()
    return [
      h('h2', { class: 'cn-titre' }, 'Entre ton code'),
      h('p', { class: 'cn-texte' }, ...gras('Un code à 6 chiffres vient de partir à ', [e.email], '. Il est valable 10 minutes. Pense à regarder dans les indésirables.')),
      surAdresse ? null : h('p', { class: 'cn-texte cn-doux' }, 'Le bouton du mail te connecte aussi, sur l’appareil où tu l’ouvres.'),
      h(
        'form',
        {
          class: 'cn-pile',
          onsubmit: (ev) => {
            ev.preventDefault()
            void parcours.valider(champ.value)
          },
        },
        champ,
        ...bandeaux(e),
        h('button', { type: 'submit', class: 'cn-bouton cn-principal', disabled: e.occupe || e.bloque }, e.occupe ? 'Vérification…' : 'Valider'),
      ),
      h(
        'div',
        { class: 'cn-ligne' },
        h(
          'button',
          { type: 'button', class: 'cn-lien', disabled: e.occupe || attente > 0, 'data-cn': 'renvoyer', onclick: () => ((code = ''), void parcours.renvoyer()) },
          attente > 0 ? `Renvoyer un code (${attente} s)` : 'Renvoyer un code',
        ),
        surAdresse ? null : h('button', { type: 'button', class: 'cn-lien', onclick: () => ((code = ''), parcours.retour()) }, 'Changer d’adresse'),
      ),
    ]
  }

  let fenetre = null
  function fenetreQuestion(e) {
    const m = e.moyenInconnu
    const texte =
      m === 'email'
        ? gras('Aucun compte Nextar n’utilise l’adresse ', [e.email], '.')
        : [`Ce compte ${NOM_MOYEN[m] || ''} n’est relié à aucun compte Nextar.`]
    const peutCreer = !!e.sessionNeuve || !!e.reglages?.inscriptionOuverte
    return ouvrirFenetre({
      parent: couche,
      titre: 'Tu as déjà un compte Nextar ?',
      // Échap : retour au choix ; un compte Google / Apple vient d'être créé : il faut répondre.
      fermable: !e.sessionNeuve,
      surFermer: () => parcours.retour(),
      texte: [
        ...texte,
        ' Si tu en as déjà un (avec Google, Apple, une autre adresse ou un mot de passe), connecte-toi avec lui : on reliera les deux, pour n’avoir qu’un seul compte.',
      ],
      boutons: [
        {
          texte: peutCreer ? 'Non, créer mon compte' : 'Non, je n’en ai pas',
          action: () => void parcours.repondre(false),
        },
        { texte: 'Oui, me connecter pour relier', principal: true, action: () => void parcours.repondre(true) },
      ],
    })
  }
  function fenetreRelier(e) {
    const a = e.aRelier
    const actuelle = e.session?.user?.email
    const texte =
      a.moyen === 'email'
        ? gras(
            'L’adresse ',
            [a.email],
            ' deviendra celle de ton compte',
            actuelle && !estAdresseMasquee(actuelle) ? ` (à la place de ${actuelle})` : '',
            ' : tes codes partiront là. Un code de vérification va y partir.',
          )
        : [`Tu pourras ensuite te connecter à Nextar avec ${NOM_MOYEN[a.moyen]}, sur tous tes appareils.`]
    return ouvrirFenetre({
      parent: couche,
      titre: a.moyen === 'email' ? 'Ajouter cette adresse à ton compte ?' : `Relier ${NOM_MOYEN[a.moyen]} à ton compte ?`,
      fermable: false,
      texte,
      boutons: [
        { texte: 'Plus tard', action: () => void parcours.relier(false) },
        { texte: a.moyen === 'email' ? 'Ajouter' : 'Relier', principal: true, action: () => void parcours.relier(true) },
      ],
    })
  }

  function rendre(e) {
    const focus = document.activeElement?.getAttribute?.('name')
    const ecran = { adresse: ecranAdresse, code: ecranCode, 'code-adresse': ecranCode }[e.ecran] || ecranChoix
    let corps
    if (e.ecran === 'depart') corps = [h('h2', { class: 'cn-titre' }, titre), h('p', { class: 'cn-texte' }, `Ouverture de ${NOM_MOYEN[e.moyenEnCours] || ''}…`)]
    else if (e.ecran === 'fini') corps = [h('h2', { class: 'cn-titre' }, titre), h('p', { class: 'cn-texte' }, 'Connexion…')]
    else corps = ecran(e)
    // question / relier : la carte reste (écran de choix, sans bouton actif) sous la fenêtre.
    if (e.ecran === 'question' || e.ecran === 'relier') corps = ecranChoix({ ...e, occupe: true, erreur: '', info: '' })
    carte.replaceChildren(...corps.filter(Boolean))
    carte.setAttribute('aria-busy', e.occupe ? 'true' : 'false')
    fenetre?.detruire()
    fenetre = null
    if (e.ecran === 'question' && !e.occupe) {
      fenetre = fenetreQuestion(e)
      if (e.erreur) couche.querySelector('.cn-fenetre')?.insertBefore(h('p', { class: 'cn-erreur', role: 'alert' }, e.erreur), couche.querySelector('.cn-actions'))
    }
    if (e.ecran === 'relier' && !e.occupe) {
      fenetre = fenetreRelier(e)
      if (e.erreur) couche.querySelector('.cn-fenetre')?.insertBefore(h('p', { class: 'cn-erreur', role: 'alert' }, e.erreur), couche.querySelector('.cn-actions'))
    }
    const aFocus = (focus && carte.querySelector(`[name="${focus}"]`)) || carte.querySelector('.cn-champ')
    if (aFocus && !fenetre) aFocus.focus()
    clearInterval(minuterie)
    if (e.ecran === 'code' || e.ecran === 'code-adresse') {
      // Compte à rebours de « Renvoyer un code ».
      minuterie = setInterval(() => {
        const b = carte.querySelector('[data-cn="renvoyer"]')
        const s = parcours.attenteRenvoi()
        if (!b) return
        b.textContent = s > 0 ? `Renvoyer un code (${s} s)` : 'Renvoyer un code'
        b.disabled = s > 0 || parcours.etat.occupe
        if (s <= 0) clearInterval(minuterie)
      }, 1000)
    }
  }

  const clavier = (ev) => {
    if (ev.key === 'Escape' && !fenetre) parcours.retour()
  }
  document.addEventListener('keydown', clavier)
  const arret = parcours.ecouter(rendre)
  rendre(parcours.etat)
  return {
    detruire() {
      arret()
      clearInterval(minuterie)
      document.removeEventListener('keydown', clavier)
      fenetre?.detruire()
      contenant.remove()
      couche.remove()
    },
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// « Mes façons de me connecter »
// ---------------------------------------------------------------------------------------------------------------------

/**
 * @param {HTMLElement} racine
 * @param {object} o
 * @param {ReturnType<typeof import('./noyau.js').creerClient>} o.client
 * @param {() => Promise<string>} o.jeton           jeton d'accès de la session en cours
 * @param {(session: object) => (void|Promise<void>)} o.surSession  nouvelle session (après un changement d'adresse)
 * @param {string} o.retour                          adresse de retour après Google / Apple (adresseRetour(base, 'relier'))
 * @param {(url: string) => void} [o.aller]
 */
export function monterFacons(racine, { client, jeton, surSession, retour, aller = (u) => globalThis.location.assign(u) }) {
  let etat = { occupe: true, erreur: '', info: '', user: null, reglages: null, saisie: null }
  const bloc = h('div', { class: 'cn-facons', 'data-cn': 'facons' })
  const couche = h('div', { class: 'cn-couche' })
  racine.append(bloc, couche)
  let fenetre = null
  let detruit = false

  const poser = (maj) => {
    etat = { ...etat, ...maj }
    if (!detruit) rendre()
  }
  const texte = (e, moyen) => (e instanceof ErreurCompte ? texteErreur(e.genre, { moyen }) : texteErreur('serveur'))

  async function charger(info = '') {
    try {
      const [reglages, user] = await Promise.all([client.reglages().catch(() => null), client.utilisateur(await jeton())])
      poser({ occupe: false, reglages, user, ...(info ? { info } : {}) })
    } catch (e) {
      poser({ occupe: false, erreur: texte(e) })
    }
  }

  async function ajouter(moyen) {
    poser({ occupe: true, erreur: '', info: '' })
    try {
      const url = await client.adresseLiaison(await jeton(), moyen, { retour })
      aller(url)
    } catch (e) {
      poser({ occupe: false, erreur: texte(e, moyen) })
    }
  }

  function retirer(f, moyens) {
    if (moyens.identites <= 1) return poser({ erreur: texteErreur('dernier_moyen'), info: '' })
    fenetre = ouvrirFenetre({
      parent: couche,
      titre: `Retirer ${NOM_MOYEN[f.moyen]} ?`,
      texte: `Tu ne pourras plus te connecter à Nextar avec ce compte ${NOM_MOYEN[f.moyen]}. Tu pourras le relier de nouveau plus tard.`,
      boutons: [
        { texte: 'Annuler' },
        {
          texte: 'Retirer',
          principal: true,
          action: async () => {
            poser({ occupe: true, erreur: '', info: '' })
            try {
              await client.retirer(await jeton(), f.id)
              await charger(`${NOM_MOYEN[f.moyen]} est retiré de ton compte.`)
            } catch (e) {
              poser({ occupe: false, erreur: texte(e, f.moyen) })
            }
          },
        },
      ],
    })
  }

  async function envoyerAdresse(email) {
    poser({ occupe: true, erreur: '', info: '' })
    try {
      const { envoyeA } = await client.changerAdresse(await jeton(), email, { retour })
      poser({ occupe: false, saisie: { etape: 'code', email, envoyeA } })
    } catch (e) {
      poser({ occupe: false, erreur: texte(e, 'email') })
    }
  }

  async function verifierAdresse(code) {
    const s = etat.saisie
    poser({ occupe: true, erreur: '', info: '' })
    try {
      const session = await client.verifierAdresse(s.email, code, { envoyeA: s.envoyeA })
      await surSession(session)
      poser({ saisie: null })
      await charger(`Ton adresse est maintenant ${s.email}.`)
    } catch (e) {
      poser({ occupe: false, erreur: texte(e, 'email') })
    }
  }

  function formulaireAdresse() {
    const s = etat.saisie
    if (s.etape === 'adresse') {
      const champ = h('input', { class: 'cn-champ', type: 'email', name: 'nouvelle', autocomplete: 'email', required: true, placeholder: 'prenom.nom@exemple.fr', 'aria-label': 'Nouvelle adresse' })
      return h(
        'form',
        { class: 'cn-pile cn-encart', onsubmit: (ev) => (ev.preventDefault(), void envoyerAdresse(champ.value.trim())) },
        h('label', { class: 'cn-etiquette' }, 'Adresse où recevoir tes codes', champ),
        h('div', { class: 'cn-ligne' }, h('button', { type: 'submit', class: 'cn-bouton cn-principal', disabled: etat.occupe }, 'Recevoir un code'), h('button', { type: 'button', class: 'cn-lien', onclick: () => poser({ saisie: null, erreur: '' }) }, 'Annuler')),
      )
    }
    const champ = h('input', {
      class: 'cn-champ cn-code',
      name: 'code-adresse',
      inputmode: 'numeric',
      autocomplete: 'one-time-code',
      maxlength: 9,
      required: true,
      placeholder: '••••••',
      'aria-label': 'Code à 6 chiffres',
      oninput: (ev) => nettoyerCode(ev.target.value).length === 6 && !etat.occupe && void verifierAdresse(nettoyerCode(ev.target.value)),
    })
    return h(
      'form',
      { class: 'cn-pile cn-encart', onsubmit: (ev) => (ev.preventDefault(), void verifierAdresse(champ.value)) },
      h('p', { class: 'cn-texte' }, ...gras('Code envoyé à ', [s.email], ' (valable 10 minutes).')),
      champ,
      h('div', { class: 'cn-ligne' }, h('button', { type: 'submit', class: 'cn-bouton cn-principal', disabled: etat.occupe }, 'Valider'), h('button', { type: 'button', class: 'cn-lien', onclick: () => poser({ saisie: null, erreur: '' }) }, 'Annuler')),
    )
  }

  function rendre() {
    const e = etat
    const lignes = []
    if (e.user) {
      const moyens = moyensDe(e.user)
      const r = e.reglages || { google: true, apple: true }
      for (const m of ['google', 'apple']) {
        const f = moyens.fournisseurs.find((x) => x.moyen === m)
        if (!f && !r[m]) continue // pas ouvert sur le serveur et pas relié : rien à montrer
        lignes.push(
          h(
            'li',
            { class: 'cn-moyen-ligne', 'data-moyen': m },
            logo(m),
            h('span', { class: 'cn-moyen-nom' }, NOM_MOYEN[m], h('small', {}, f ? (estAdresseMasquee(f.email) ? 'adresse masquée par Apple' : f.email || 'relié') : 'pas encore relié')),
            f
              ? h('button', { type: 'button', class: 'cn-lien', disabled: e.occupe, title: moyens.identites <= 1 ? texteErreur('dernier_moyen') : null, onclick: () => retirer(f, moyens) }, 'Retirer')
              : h('button', { type: 'button', class: 'cn-bouton cn-petit', disabled: e.occupe, onclick: () => void ajouter(m) }, 'Ajouter'),
          ),
        )
      }
      const sansAdresse = !moyens.email || moyens.emailMasque
      lignes.push(
        h(
          'li',
          { class: 'cn-moyen-ligne', 'data-moyen': 'email' },
          logo('email'),
          h('span', { class: 'cn-moyen-nom' }, 'Code par e-mail', h('small', {}, sansAdresse ? (moyens.emailMasque ? 'adresse masquée par Apple : ajoute ta vraie adresse' : 'aucune adresse') : moyens.email)),
          h('button', { type: 'button', class: sansAdresse ? 'cn-bouton cn-petit' : 'cn-lien', disabled: e.occupe || !!e.saisie, onclick: () => poser({ saisie: { etape: 'adresse' }, erreur: '', info: '' }) }, sansAdresse ? 'Ajouter' : 'Changer'),
        ),
      )
    }
    bloc.replaceChildren(
      ...[
        h('ul', { class: 'cn-liste' }, lignes),
        e.saisie ? formulaireAdresse() : null,
        e.erreur ? h('p', { class: 'cn-erreur', role: 'alert' }, e.erreur) : null,
        e.info ? h('p', { class: 'cn-info', role: 'status' }, e.info) : null,
        e.user ? h('p', { class: 'cn-texte cn-doux' }, 'Un seul compte Nextar, plusieurs façons d’y entrer : sur un autre appareil, choisis n’importe laquelle. Ta dernière façon ne peut pas être retirée.') : null,
        !e.user && e.occupe ? h('p', { class: 'cn-texte cn-doux' }, 'Chargement…') : null,
      ].filter(Boolean),
    )
    bloc.setAttribute('aria-busy', e.occupe ? 'true' : 'false')
    bloc.querySelector('.cn-encart .cn-champ')?.focus()
  }

  // Retour d'un « Ajouter » (Google / Apple) : le message laissé par l'appli au retour.
  const r = client.prendreResultat()
  if (r) etat = { ...etat, erreur: r.erreur || '', info: r.info || '' }
  rendre()
  void charger()
  return {
    detruire() {
      detruit = true
      fenetre?.detruire()
      bloc.remove()
      couche.remove()
    },
    recharger: () => charger(),
  }
}

