// Test du compte Nextar (partage/compte-nextar : noyau.js, parcours.js) contre un faux serveur des comptes
// (tools/faux-gotrue.ts, qui répond comme GoTrue v2.197 vérifié en local) : états du parcours « Se connecter à Nextar »,
// erreurs (code faux, expiré, trop d'essais, trop d'envois, fournisseur annulé, retour périmé, moyen déjà relié à un autre
// compte, adresse prise, retirer le dernier moyen refusé), liaison automatique (même adresse vérifiée), liaison manuelle
// (Apple à adresse masquée, adresse inconnue) : jamais deux comptes pour la même personne par accident. Aucun réseau.
//
//   npx jiti tools/test-compte-nextar.ts
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import {
  adresseRetour,
  adresseSansRetour,
  creerClient,
  creerPkce,
  DUREE_CODE_S,
  ESSAIS_MAX,
  estAdresseMasquee,
  estCompteNeuf,
  genreErreur,
  lireRetour,
  moyensDe,
  nettoyerCode,
  texteErreur,
} from '../partage/compte-nextar/noyau.js'
import { creerParcours } from '../partage/compte-nextar/parcours.js'
import type { SessionGoTrue } from '../partage/compte-nextar/noyau.js'
import { creerFauxGoTrue, stockageMemoire } from './faux-gotrue'

let ok = 0
const cas = async (nom: string, f: () => Promise<void> | void) => {
  try {
    await f()
    ok++
  } catch (e) {
    console.error('ÉCHEC :', nom)
    throw e
  }
}

const APPLI = 'https://appli.exemple.test/'
const RETOUR = adresseRetour(APPLI, 'connexion')

/** Un monde : horloge, faux serveur, un « navigateur » (stockage), un parcours. */
function monde(o: { inscriptionOuverte?: boolean; google?: boolean; apple?: boolean } = {}) {
  let t = Date.parse('2026-12-11T10:00:00Z')
  const horloge = { maintenant: () => t, avancer: (ms: number) => (t += ms) }
  const serveur = creerFauxGoTrue({ maintenant: horloge.maintenant, ...o })
  const navigateur = () => {
    const stockage = stockageMemoire()
    const client = creerClient({ adresse: serveur.adresse, cle: 'cle-publique', stockage, fetch: serveur.fetch, maintenant: horloge.maintenant })
    const sessions: SessionGoTrue[] = []
    const departs: string[] = []
    const parcours = creerParcours({ client, retour: RETOUR, surSession: (s) => void sessions.push(s), aller: (u) => void departs.push(u), maintenant: horloge.maintenant })
    return { stockage, client, parcours, sessions, departs }
  }
  return { horloge, serveur, navigateur }
}

// ---------------------------------------------------------------------------------------------------------------------
// Noyau
// ---------------------------------------------------------------------------------------------------------------------

await cas('erreurs du serveur → genre', () => {
  const t0 = 1_000_000
  const ctx = (age: number) => ({ operation: 'verify', envoyeA: t0, maintenant: t0 + age })
  assert.equal(genreErreur({ statut: 403, code: 'otp_expired' }, ctx(60_000)), 'code_faux')
  assert.equal(genreErreur({ statut: 403, code: 'otp_expired' }, ctx(DUREE_CODE_S * 1000 + 1)), 'code_expire')
  assert.equal(genreErreur({ statut: 403, code: 'otp_expired' }, { operation: 'lien' }), 'lien_perime')
  assert.equal(genreErreur({ statut: 429, code: 'over_request_rate_limit' }, { operation: 'verify' }), 'trop_essais')
  assert.equal(genreErreur({ statut: 429, code: 'over_email_send_rate_limit' }, { operation: 'otp' }), 'trop_envois')
  assert.equal(genreErreur({ statut: 422, code: 'otp_disabled' }), 'compte_inconnu')
  assert.equal(genreErreur({ statut: 422, code: 'signup_disabled' }), 'compte_inconnu')
  assert.equal(genreErreur({ code: 'identity_already_exists', message: 'Identity is already linked to another user' }), 'deja_relie_ailleurs')
  assert.equal(genreErreur({ code: 'identity_already_exists', message: 'Identity is already linked' }), 'deja_relie')
  assert.equal(genreErreur({ code: 'email_exists' }), 'adresse_prise')
  assert.equal(genreErreur({ code: 'single_identity_not_deletable' }), 'dernier_moyen')
  assert.equal(genreErreur({ code: 'manual_linking_disabled' }), 'liaison_fermee')
  assert.equal(genreErreur({ code: 'access_denied' }), 'annule')
  assert.equal(genreErreur({ code: 'bad_code_verifier' }), 'retour_perime')
  assert.equal(genreErreur({ code: 'validation_failed', message: 'Unsupported provider: provider apple is not enabled' }), 'fournisseur_indisponible')
  assert.equal(genreErreur({ statut: 500, message: 'Database error: temp_password_expired' }), 'provisoire_expire')
  assert.equal(genreErreur({ statut: 502 }), 'serveur')
  for (const g of ['code_faux', 'code_expire', 'trop_essais', 'compte_inconnu', 'annule', 'deja_relie_ailleurs', 'adresse_prise', 'dernier_moyen', 'serveur', 'reseau'])
    assert.ok(texteErreur(g, { moyen: 'apple' }).length > 10, g)
  assert.equal(texteErreur('annule', { moyen: 'google' }), 'Connexion avec Google annulée.')
  assert.match(texteErreur('deja_relie_ailleurs', { moyen: 'apple' }), /Apple est déjà relié à un autre compte Nextar|compte Apple est déjà relié à un autre compte Nextar/)
})

await cas('retour dans l’adresse : lu puis effacé', () => {
  assert.equal(lireRetour('https://a.test/?code=abc'), null, 'un ?code= qui n’est pas à nous est laissé (supabase-js, autre appli)')
  assert.deepEqual(lireRetour('https://a.test/?nextar_retour=connexion&code=abc'), { genre: 'code', mode: 'connexion', code: 'abc' })
  assert.deepEqual(lireRetour('https://a.test/?nextar_retour=connexion&error=access_denied&error_code=signup_disabled&error_description=x#error=access_denied&sb='), {
    genre: 'erreur',
    mode: 'connexion',
    erreur: 'access_denied',
    code: 'signup_disabled',
    description: 'x',
  })
  assert.deepEqual(lireRetour('https://a.test/reglages#nextar_jeton=pkce_ab12&nextar_type=email'), { genre: 'lien', jeton: 'pkce_ab12', type: 'email' })
  assert.equal(adresseSansRetour('https://a.test/x?y=1&nextar_retour=relier&code=abc#error=e&sb='), 'https://a.test/x?y=1')
  assert.equal(adresseSansRetour('https://a.test/#nextar_jeton=z&nextar_type=email'), 'https://a.test/')
  assert.equal(adresseRetour('https://a.test/app/?z=1#h', 'relier'), 'https://a.test/app/?z=1&nextar_retour=relier')
})

await cas('PKCE S256 (RFC 7636)', async () => {
  const { verificateur, defi } = await creerPkce()
  assert.ok(verificateur.length >= 43 && verificateur.length <= 128 && /^[A-Za-z0-9_-]+$/.test(verificateur))
  assert.equal(defi, createHash('sha256').update(verificateur).digest('base64url'))
})

await cas('outils : code, adresse masquée, moyens, compte neuf', () => {
  assert.equal(nettoyerCode(' 12 34-56 7'), '123456')
  assert.ok(estAdresseMasquee('x1y2@privaterelay.appleid.com'))
  assert.ok(!estAdresseMasquee('lea@exemple.test'))
  const t = Date.parse('2026-12-11T10:00:00Z')
  const neuf = { id: 'u', created_at: new Date(t - 30_000).toISOString(), last_sign_in_at: new Date(t).toISOString(), identities: [{ identity_id: 'i', provider: 'apple' }] }
  assert.ok(estCompteNeuf(neuf, t))
  assert.ok(!estCompteNeuf(neuf, t + 11 * 60_000), 'plus de 10 min : plus neuf')
  assert.ok(!estCompteNeuf({ ...neuf, identities: [...neuf.identities, { identity_id: 'j', provider: 'email' }] }, t), 'deux moyens : relié, pas neuf')
  assert.ok(!estCompteNeuf({ ...neuf, identities: [{ identity_id: 'i', provider: 'email' }] }, t), 'e-mail : la question est posée avant')
  const m = moyensDe({ id: 'u', email: 'a@privaterelay.appleid.com', identities: [{ identity_id: 'i1', provider: 'apple', identity_data: { email: 'a@privaterelay.appleid.com' } }] })
  assert.equal(m.identites, 1)
  assert.ok(m.emailMasque)
  assert.deepEqual(m.fournisseurs, [{ moyen: 'apple', id: 'i1', email: 'a@privaterelay.appleid.com' }])
})

// ---------------------------------------------------------------------------------------------------------------------
// Code par e-mail
// ---------------------------------------------------------------------------------------------------------------------

await cas('e-mail connu : code faux, bon code, un seul compte', async () => {
  const { serveur, navigateur } = monde()
  const lea = serveur.compte('lea@exemple.test')
  const { parcours, sessions } = navigateur()
  await parcours.demarrer()
  assert.equal(parcours.etat.ecran, 'choix')
  assert.equal(parcours.etat.reglages?.google, true)
  await parcours.choisir('email')
  assert.equal(parcours.etat.ecran, 'adresse')
  await parcours.envoyer('pas-une-adresse')
  assert.equal(parcours.etat.erreur, texteErreur('adresse_invalide'))
  await parcours.envoyer('lea@exemple.test')
  assert.equal(parcours.etat.ecran, 'code')
  const mail = serveur.dernierCourrier('lea@exemple.test')
  assert.equal(mail.modele, 'connexion')
  assert.equal(mail.retour, RETOUR, 'le lien du mail ramène sur l’appli qui l’a demandé')
  await parcours.valider('12345')
  assert.equal(parcours.etat.erreur, 'Le code fait 6 chiffres.')
  await parcours.valider(mail.code === '000000' ? '111111' : '000000')
  assert.equal(parcours.etat.erreur, texteErreur('code_faux'))
  assert.equal(parcours.etat.ecran, 'code')
  await parcours.valider(mail.code.slice(0, 3) + ' ' + mail.code.slice(3))
  assert.equal(parcours.etat.ecran, 'fini')
  assert.equal(sessions.length, 1)
  assert.equal(sessions[0].user.id, lea.id)
  assert.equal(serveur.users.size, 1)
})

await cas('code expiré (10 min), renvoi après 60 s, nouveau code valable', async () => {
  const { serveur, navigateur, horloge } = monde()
  serveur.compte('lea@exemple.test')
  const { parcours, sessions } = navigateur()
  await parcours.demarrer()
  await parcours.choisir('email')
  await parcours.envoyer('lea@exemple.test')
  const premier = serveur.dernierCourrier().code
  horloge.avancer(20_000)
  assert.ok(parcours.attenteRenvoi() > 0)
  await parcours.renvoyer()
  assert.match(parcours.etat.info, /redemander un code dans 40 s/)
  assert.equal(serveur.courriers.length, 1, 'pas de second mail avant 60 s')
  horloge.avancer(DUREE_CODE_S * 1000)
  await parcours.valider(premier)
  assert.equal(parcours.etat.erreur, texteErreur('code_expire'))
  assert.equal(parcours.etat.bloque, true, 'code expiré : il faut en redemander un')
  await parcours.renvoyer()
  assert.equal(parcours.etat.info, 'Nouveau code envoyé.')
  assert.equal(parcours.etat.bloque, false)
  const second = serveur.dernierCourrier().code
  await parcours.valider(second)
  assert.equal(parcours.etat.ecran, 'fini')
  assert.equal(sessions.length, 1)
})

await cas(`trop d'essais : ${ESSAIS_MAX} codes faux, puis limite du serveur`, async () => {
  const { serveur, navigateur, horloge } = monde()
  serveur.compte('lea@exemple.test')
  const { parcours } = navigateur()
  await parcours.demarrer()
  await parcours.choisir('email')
  await parcours.envoyer('lea@exemple.test')
  const bon = serveur.dernierCourrier().code
  const faux = bon === '999999' ? '888888' : '999999'
  for (let i = 0; i < ESSAIS_MAX; i++) await parcours.valider(faux)
  assert.equal(parcours.etat.bloque, true)
  assert.equal(parcours.etat.erreur, texteErreur('trop_essais'))
  const avant = serveur.appels.filter((a) => a.endsWith('/verify')).length
  await parcours.valider(bon)
  assert.equal(serveur.appels.filter((a) => a.endsWith('/verify')).length, avant, 'bloqué : plus rien n’est envoyé au serveur')
  assert.notEqual(parcours.etat.ecran, 'fini')
  // Limite du serveur (par adresse IP) : 429 → trop d'essais, même avec un compteur local remis à zéro.
  horloge.avancer(61_000)
  const autre = navigateur()
  await autre.parcours.demarrer()
  await autre.parcours.choisir('email')
  await autre.parcours.envoyer('lea@exemple.test')
  for (let i = 0; i < 30; i++) await autre.client.verifierCode('lea@exemple.test', '000001').catch(() => {})
  await autre.parcours.valider(serveur.dernierCourrier().code)
  assert.equal(autre.parcours.etat.erreur, texteErreur('trop_essais'))
})

await cas('lien du mail : marche sur un autre appareil, une seule fois', async () => {
  const { serveur, navigateur } = monde()
  const lea = serveur.compte('lea@exemple.test')
  const pc = navigateur()
  await pc.parcours.demarrer()
  await pc.parcours.choisir('email')
  await pc.parcours.envoyer('lea@exemple.test')
  const mail = serveur.dernierCourrier()
  const lien = `${mail.retour}#nextar_jeton=${mail.hash}&nextar_type=email`
  const telephone = navigateur() // autre appareil : rien en commun avec le PC
  await telephone.parcours.demarrer(lireRetour(lien))
  assert.equal(telephone.parcours.etat.ecran, 'fini')
  assert.equal(telephone.sessions[0].user.id, lea.id)
  const encore = navigateur()
  await encore.parcours.demarrer(lireRetour(lien))
  assert.equal(encore.parcours.etat.erreur, texteErreur('lien_perime'))
  await pc.parcours.valider(mail.code)
  assert.equal(pc.parcours.etat.erreur, texteErreur('code_faux'), 'code déjà utilisé par le lien')
})

await cas('adresse inconnue, inscription fermée : question, « non » → demander un accès', async () => {
  const { serveur, navigateur } = monde({ inscriptionOuverte: false })
  const { parcours, sessions } = navigateur()
  await parcours.demarrer()
  await parcours.choisir('email')
  await parcours.envoyer('nouveau@exemple.test')
  assert.equal(parcours.etat.ecran, 'question')
  assert.equal(parcours.etat.moyenInconnu, 'email')
  assert.equal(serveur.courriers.length, 0, 'aucun compte ni mail tant que la personne n’a pas répondu')
  await parcours.repondre(false)
  assert.equal(parcours.etat.erreur, texteErreur('inscription_fermee'))
  assert.equal(serveur.users.size, 0)
  assert.equal(sessions.length, 0)
})

await cas('adresse inconnue, inscription ouverte : « non » → compte créé par code', async () => {
  const { serveur, navigateur } = monde({ inscriptionOuverte: true })
  const { parcours, sessions } = navigateur()
  await parcours.demarrer()
  await parcours.choisir('email')
  await parcours.envoyer('nouveau@exemple.test')
  assert.equal(parcours.etat.ecran, 'question')
  await parcours.repondre(false)
  assert.equal(parcours.etat.ecran, 'code')
  assert.equal(serveur.dernierCourrier().modele, 'inscription')
  await parcours.valider(serveur.dernierCourrier().code)
  assert.equal(parcours.etat.ecran, 'fini')
  assert.equal(serveur.users.size, 1)
  assert.deepEqual(serveur.identites(sessions[0].user.id), ['email'])
})

await cas('adresse inconnue, « oui j’ai un compte » → connexion Google → adresse ajoutée par code', async () => {
  const { serveur, navigateur } = monde({ inscriptionOuverte: true })
  const paul = serveur.compte('paul@gmail.test')
  const nav = navigateur()
  await nav.parcours.demarrer()
  await nav.parcours.choisir('email')
  await nav.parcours.envoyer('paul.pro@club.test')
  await nav.parcours.repondre(true)
  assert.equal(nav.parcours.etat.ecran, 'choix')
  assert.deepEqual(nav.parcours.etat.aRelierEnAttente && { ...nav.parcours.etat.aRelierEnAttente, a: 0 }, { moyen: 'email', email: 'paul.pro@club.test', a: 0 })
  // Google : même adresse vérifiée que le compte de Paul → reliée toute seule.
  await nav.parcours.choisir('google')
  assert.equal(nav.parcours.etat.ecran, 'depart')
  const retour = serveur.passerChezFournisseur(nav.departs[0], { sub: 'g-paul', email: 'paul@gmail.test', verifie: true })
  const p2 = creerParcours({ client: nav.client, retour: RETOUR, surSession: (s) => void nav.sessions.push(s), aller: (u) => void nav.departs.push(u) })
  await p2.demarrer(lireRetour(retour))
  assert.equal(p2.etat.ecran, 'relier')
  assert.equal(p2.etat.aRelier?.email, 'paul.pro@club.test')
  await p2.relier(true)
  assert.equal(p2.etat.ecran, 'code-adresse')
  assert.equal(serveur.dernierCourrier().modele, 'adresse')
  await p2.valider(serveur.dernierCourrier().code)
  assert.equal(p2.etat.ecran, 'fini')
  assert.equal(nav.sessions.at(-1)!.user.id, paul.id)
  assert.equal(nav.sessions.at(-1)!.user.email, 'paul.pro@club.test')
  assert.deepEqual(serveur.identites(paul.id), ['email', 'google'])
  assert.equal(serveur.users.size, 1, 'toujours un seul compte')
  assert.equal(nav.client.aRelier(), null)
})

// ---------------------------------------------------------------------------------------------------------------------
// Google, Apple
// ---------------------------------------------------------------------------------------------------------------------

await cas('Google, même adresse vérifiée qu’un compte : relié tout seul, pas de question', async () => {
  const { serveur, navigateur } = monde({ inscriptionOuverte: true })
  const lea = serveur.compte('lea@gmail.test', 'ancien-mdp')
  const nav = navigateur()
  await nav.parcours.demarrer()
  await nav.parcours.choisir('google')
  const depart = new URL(nav.departs[0])
  assert.equal(depart.pathname, '/auth/v1/authorize')
  assert.equal(depart.searchParams.get('code_challenge_method'), 's256')
  assert.equal(depart.searchParams.get('redirect_to'), RETOUR)
  const retour = serveur.passerChezFournisseur(nav.departs[0], { sub: 'g-lea', email: 'lea@gmail.test', verifie: true })
  const p2 = creerParcours({ client: nav.client, retour: RETOUR, surSession: (s) => void nav.sessions.push(s) })
  await p2.demarrer(lireRetour(retour))
  assert.equal(p2.etat.ecran, 'fini')
  assert.equal(nav.sessions[0].user.id, lea.id)
  assert.deepEqual(serveur.identites(lea.id), ['email', 'google'])
  // Le mot de passe marche toujours.
  assert.equal((await nav.client.motDePasse('lea@gmail.test', 'ancien-mdp')).user.id, lea.id)
  await assert.rejects(nav.client.motDePasse('lea@gmail.test', 'faux'), (e: { genre: string }) => e.genre === 'mot_de_passe')
})

await cas('Apple à adresse masquée, inscription ouverte : compte neuf → « oui » → effacé, code → Apple relié', async () => {
  const { serveur, navigateur, horloge } = monde({ inscriptionOuverte: true })
  const lea = serveur.compte('lea@exemple.test')
  const tel = navigateur()
  await tel.parcours.demarrer()
  await tel.parcours.choisir('apple')
  const retour1 = serveur.passerChezFournisseur(tel.departs[0], { sub: 'a-lea', email: 'k3j@privaterelay.appleid.com', verifie: true })
  assert.equal(serveur.users.size, 2, 'GoTrue a créé un compte Apple')
  const p2 = creerParcours({ client: tel.client, retour: RETOUR, surSession: (s) => void tel.sessions.push(s), aller: (u) => void tel.departs.push(u), maintenant: horloge.maintenant })
  await p2.demarrer(lireRetour(retour1))
  assert.equal(p2.etat.ecran, 'question')
  assert.equal(p2.etat.moyenInconnu, 'apple')
  assert.equal(tel.sessions.length, 0, 'la session du compte neuf n’est pas donnée à l’appli avant la réponse')
  p2.retour()
  assert.equal(p2.etat.ecran, 'question', 'il faut répondre')
  await p2.repondre(true)
  assert.equal(serveur.users.size, 1, 'le compte Apple créé par erreur est effacé')
  assert.equal(p2.etat.ecran, 'choix')
  assert.equal(p2.etat.aRelierEnAttente?.moyen, 'apple')
  await p2.choisir('email')
  await p2.envoyer('lea@exemple.test')
  await p2.valider(serveur.dernierCourrier().code)
  assert.equal(p2.etat.ecran, 'relier')
  assert.equal(p2.etat.aRelier?.moyen, 'apple')
  await p2.relier(true)
  assert.equal(tel.sessions.length, 1, 'connecté à son compte avant de partir chez Apple')
  assert.equal(tel.sessions[0].user.id, lea.id)
  const lienApple = tel.departs.at(-1)!
  assert.match(lienApple, /^https:\/\/fournisseur\.test\/apple\?flux=/)
  const retour2 = serveur.passerChezFournisseur(lienApple, { sub: 'a-lea', email: 'k3j@privaterelay.appleid.com', verifie: true })
  const p3 = creerParcours({ client: tel.client, retour: RETOUR, surSession: (s) => void tel.sessions.push(s) })
  await p3.demarrer(lireRetour(retour2))
  assert.equal(p3.etat.ecran, 'fini')
  assert.deepEqual(serveur.identites(lea.id), ['email', 'apple'])
  assert.equal(tel.client.prendreResultat()?.info, 'Apple est relié à ton compte.')
  // Plus tard, sur un autre appareil : Apple ouvre directement le bon compte.
  const ipad = navigateur()
  await ipad.parcours.demarrer()
  await ipad.parcours.choisir('apple')
  const p4 = creerParcours({ client: ipad.client, retour: RETOUR, surSession: (s) => void ipad.sessions.push(s) })
  await p4.demarrer(lireRetour(serveur.passerChezFournisseur(ipad.departs[0], { sub: 'a-lea', email: 'k3j@privaterelay.appleid.com' })))
  assert.equal(p4.etat.ecran, 'fini')
  assert.equal(ipad.sessions[0].user.id, lea.id)
})

await cas('Apple inconnu, « non » : le compte neuf est gardé, plus de question', async () => {
  const { serveur, navigateur, horloge } = monde({ inscriptionOuverte: true })
  const nav = navigateur()
  await nav.parcours.demarrer()
  await nav.parcours.choisir('apple')
  const p2 = creerParcours({ client: nav.client, retour: RETOUR, surSession: (s) => void nav.sessions.push(s), maintenant: horloge.maintenant })
  await p2.demarrer(lireRetour(serveur.passerChezFournisseur(nav.departs[0], { sub: 'a-new', email: 'zz@privaterelay.appleid.com' })))
  assert.equal(p2.etat.ecran, 'question')
  await p2.repondre(false)
  assert.equal(p2.etat.ecran, 'fini')
  assert.equal(serveur.users.size, 1)
  horloge.avancer(60_000)
  await nav.parcours.choisir('apple')
  const p3 = creerParcours({ client: nav.client, retour: RETOUR, surSession: (s) => void nav.sessions.push(s), maintenant: horloge.maintenant })
  await p3.demarrer(lireRetour(serveur.passerChezFournisseur(nav.departs.at(-1)!, { sub: 'a-new', email: 'zz@privaterelay.appleid.com' })))
  assert.equal(p3.etat.ecran, 'fini', 'gardé exprès : pas de nouvelle question')
})

await cas('Apple inconnu, inscription fermée : signup_disabled → question → « oui » → relier', async () => {
  const { serveur, navigateur } = monde({ inscriptionOuverte: false })
  serveur.compte('lea@exemple.test')
  const nav = navigateur()
  await nav.parcours.demarrer()
  await nav.parcours.choisir('apple')
  const retour = serveur.passerChezFournisseur(nav.departs[0], { sub: 'a-x', email: 'q@privaterelay.appleid.com' })
  assert.equal(lireRetour(retour)?.genre, 'erreur')
  const p2 = creerParcours({ client: nav.client, retour: RETOUR, surSession: (s) => void nav.sessions.push(s), aller: (u) => void nav.departs.push(u) })
  await p2.demarrer(lireRetour(retour))
  assert.equal(p2.etat.ecran, 'question')
  assert.equal(p2.etat.sessionNeuve, null)
  await p2.repondre(false)
  assert.equal(p2.etat.erreur, texteErreur('inscription_fermee'))
  await p2.repondre(true)
  assert.equal(p2.etat.aRelierEnAttente?.moyen, 'apple')
  assert.equal(serveur.users.size, 1)
})

await cas('fournisseur annulé, retour ouvert dans un autre navigateur', async () => {
  const { serveur, navigateur } = monde()
  const nav = navigateur()
  await nav.parcours.demarrer()
  await nav.parcours.choisir('google')
  const p2 = creerParcours({ client: nav.client, retour: RETOUR, surSession: (s) => void nav.sessions.push(s) })
  await p2.demarrer(lireRetour(serveur.passerChezFournisseur(nav.departs[0], { sub: 'g', email: 'g@gmail.test', annule: true })))
  assert.equal(p2.etat.ecran, 'choix')
  assert.equal(p2.etat.erreur, 'Connexion avec Google annulée.')
  assert.equal(nav.client.pkceEnCours(), null)
  // Retour avec un code, mais le vérificateur est resté dans un autre navigateur.
  serveur.compte('g@gmail.test')
  await nav.parcours.choisir('google')
  const retour = serveur.passerChezFournisseur(nav.departs.at(-1)!, { sub: 'g', email: 'g@gmail.test' })
  const ailleurs = navigateur()
  await ailleurs.parcours.demarrer(lireRetour(retour))
  assert.equal(ailleurs.parcours.etat.erreur, texteErreur('retour_perime'))
  assert.equal(ailleurs.sessions.length, 0)
})

await cas('Google fermé sur le serveur : bouton « bientôt »', async () => {
  const { navigateur } = monde({ google: false, apple: false })
  const { parcours } = navigateur()
  await parcours.demarrer()
  assert.deepEqual(parcours.etat.reglages, { google: false, apple: false, email: true, inscriptionOuverte: false })
})

// ---------------------------------------------------------------------------------------------------------------------
// Mes façons de me connecter (client)
// ---------------------------------------------------------------------------------------------------------------------

await cas('retirer le dernier moyen : refusé ; retirer Google quand il y a deux moyens : accepté', async () => {
  const { serveur, navigateur } = monde()
  const lea = serveur.compte('lea@exemple.test')
  const nav = navigateur()
  await nav.client.envoyerCode('lea@exemple.test')
  const s = await nav.client.verifierCode('lea@exemple.test', serveur.dernierCourrier().code)
  const u = await nav.client.utilisateur(s.access_token)
  await assert.rejects(nav.client.retirer(s.access_token, u.identities![0].identity_id), (e: { genre: string }) => e.genre === 'dernier_moyen')
  const url = await nav.client.adresseLiaison(s.access_token, 'google', { retour: adresseRetour(APPLI, 'relier') })
  const retour = lireRetour(serveur.passerChezFournisseur(url, { sub: 'g-lea', email: 'lea.perso@gmail.test' }))
  assert.equal(retour?.genre, 'code')
  assert.equal(retour?.mode, 'relier')
  const r = await nav.client.echangerCode((retour as { code: string }).code)
  assert.equal(r.mode, 'relier')
  assert.equal(r.session.user.id, lea.id)
  const m = moyensDe(await nav.client.utilisateur(s.access_token))
  assert.equal(m.identites, 2)
  assert.equal(m.fournisseurs[0].email, 'lea.perso@gmail.test')
  await nav.client.retirer(s.access_token, m.fournisseurs[0].id)
  assert.deepEqual(serveur.identites(lea.id), ['email'])
  await assert.rejects(nav.client.retirer(s.access_token, m.fournisseurs[0].id), (e: { genre: string }) => e.genre === 'dernier_moyen')
})

await cas('relier un Google déjà relié à un autre compte : refusé, rien ne bouge', async () => {
  const { serveur, navigateur } = monde({ inscriptionOuverte: true })
  const lea = serveur.compte('lea@exemple.test')
  const autre = serveur.compte('autre@gmail.test')
  const nav = navigateur()
  // Autre compte : Google relié (même adresse vérifiée).
  await nav.parcours.demarrer()
  await nav.parcours.choisir('google')
  await creerParcours({ client: nav.client, retour: RETOUR, surSession: () => {} }).demarrer(
    lireRetour(serveur.passerChezFournisseur(nav.departs[0], { sub: 'g-autre', email: 'autre@gmail.test' })),
  )
  assert.deepEqual(serveur.identites(autre.id), ['email', 'google'])
  // Léa essaie de relier ce même compte Google.
  await nav.client.envoyerCode('lea@exemple.test')
  const s = await nav.client.verifierCode('lea@exemple.test', serveur.dernierCourrier().code)
  const url = await nav.client.adresseLiaison(s.access_token, 'google', { retour: adresseRetour(APPLI, 'relier') })
  const retour = lireRetour(serveur.passerChezFournisseur(url, { sub: 'g-autre', email: 'autre@gmail.test' }))
  const p = creerParcours({ client: nav.client, retour: RETOUR, surSession: () => {} })
  await p.demarrer(retour)
  assert.equal(p.etat.erreur, texteErreur('deja_relie_ailleurs', { moyen: 'google' }))
  assert.deepEqual(serveur.identites(lea.id), ['email'])
  assert.deepEqual(serveur.identites(autre.id), ['email', 'google'])
})

await cas('ajouter une adresse déjà prise par un autre compte : refusé', async () => {
  const { serveur, navigateur } = monde()
  serveur.compte('lea@exemple.test')
  serveur.compte('pris@exemple.test')
  const nav = navigateur()
  await nav.client.envoyerCode('lea@exemple.test')
  const s = await nav.client.verifierCode('lea@exemple.test', serveur.dernierCourrier().code)
  await assert.rejects(nav.client.changerAdresse(s.access_token, 'pris@exemple.test'), (e: { genre: string }) => e.genre === 'adresse_prise')
})

await cas('pas de réseau', async () => {
  const client = creerClient({ adresse: 'https://x.test', stockage: stockageMemoire(), fetch: () => Promise.reject(new TypeError('Failed to fetch')) })
  await assert.rejects(client.envoyerCode('a@b.test'), (e: { genre: string }) => e.genre === 'reseau')
  const p = creerParcours({ client, retour: RETOUR, surSession: () => {} })
  await p.demarrer()
  assert.equal(p.etat.reglages?.injoignable, true)
  await p.choisir('email')
  await p.envoyer('a@b.test')
  assert.equal(p.etat.erreur, texteErreur('reseau'))
})

// ---------------------------------------------------------------------------------------------------------------------
// Branchements dans l'appli Nextar
// ---------------------------------------------------------------------------------------------------------------------

await cas('branchements : supabase-js laisse passer nos retours, AuthGate garde mot de passe et invitation', () => {
  const sync = readFileSync('src/sync.ts', 'utf8')
  assert.ok(/detectSessionInUrl: \(url\) => !url\.searchParams\.has\('nextar_retour'\)/.test(sync), 'sync.ts : retours du compte Nextar laissés à AuthGate')
  const gate = readFileSync('src/components/AuthGate.tsx', 'utf8')
  assert.ok(gate.includes('#acces=') && gate.includes('signInWithPassword(invite)'), 'AuthGate : invitation par lien gardée')
  assert.ok(gate.includes('ConnexionNextar') && gate.includes('motDePasse'), 'AuthGate : nouvel écran + mot de passe')
  const css = readFileSync('partage/compte-nextar/compte-nextar.css', 'utf8')
  assert.match(css, /backdrop-filter: blur\(3px\)/, 'fenêtres sur fond flouté')
  for (const f of ['noyau.js', 'parcours.js', 'ecran.js']) {
    const t = readFileSync('partage/compte-nextar/' + f, 'utf8')
    assert.doesNotMatch(t, /from ['"](react|@supabase)/, `${f} : sans framework`)
  }
})

console.log(`compte Nextar : ${ok} cas OK`)
