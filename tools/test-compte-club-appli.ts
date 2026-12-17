// Test du côté appli de l'entrée par le compte Nextar dans la vraie base hand (src/compteClubCore.ts, 17/12) : réglages de
// construction (absents ou douteux : rien ne s'allume), adresse « Changer de compte » de la porte, lecture du jeton pour
// l'affichage, adresse raccourcie, réponses de la fonction « compte-nextar » et textes (tutoiement, jamais l'ancien nom),
// slug « hand » connu de la porte. Adresses en exemple.test seulement.
//
//   npx jiti tools/test-compte-club-appli.ts
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { adresseChanger, adresseCourte, libelleDemander, lireJeton, lireReglagesClub, lireReponseClub, siteDesComptes, texteErreurClub, type GenreErreurClub } from '../src/compteClubCore'
import { APPLIS_CONNUES, lireApplis } from '../src/applisNextar'

let n = 0
const t = (nom: string, f: () => void) => {
  f()
  n++
  console.log(`ok - ${nom}`)
}
const CLIENT = '0b7e4c1a-2f3d-4e5f-8a9b-0c1d2e3f4a5b'
const AUTH = 'https://comptes.exemple.test/auth/v1'

t('réglages : adresse https + identifiant UUID, sinon rien', () => {
  assert.deepEqual(lireReglagesClub(AUTH + '/', CLIENT.toUpperCase()), { auth: AUTH, client: CLIENT })
  assert.deepEqual(lireReglagesClub('http://localhost:54321/auth/v1', CLIENT), { auth: 'http://localhost:54321/auth/v1', client: CLIENT })
  assert.equal(lireReglagesClub(undefined, undefined), null)
  assert.equal(lireReglagesClub('', CLIENT), null)
  assert.equal(lireReglagesClub(AUTH, ''), null)
  assert.equal(lireReglagesClub(AUTH, 'hand'), null)
  assert.equal(lireReglagesClub('http://comptes.exemple.test/auth/v1', CLIENT), null)
  assert.equal(lireReglagesClub('https://x:y@comptes.exemple.test/auth/v1', CLIENT), null)
  assert.equal(lireReglagesClub(AUTH + '?a=1', CLIENT), null)
  assert.equal(lireReglagesClub('javascript:alert(1)', CLIENT), null)
})

t('changer de compte : page de la porte sur le site des comptes, vers « hand »', () => {
  assert.equal(siteDesComptes(AUTH), 'https://comptes.exemple.test')
  assert.equal(adresseChanger(AUTH), 'https://comptes.exemple.test/compte/changer?vers=hand')
})

t('le slug « hand » est connu de la porte (passage automatique, retour après « changer de compte »)', () => {
  assert.equal(APPLIS_CONNUES.hand.nom, 'Nextar Hand')
  const applis = lireApplis(`hand|${CLIENT}|https://hand.exemple.test/;training|ed3a5d43-7c1e-4efc-8870-35dde7c472dd|https://training.exemple.test/`)
  assert.deepEqual(applis.map((a) => a.slug), ['hand', 'training'])
  assert.equal(applis[0].adresse, 'https://hand.exemple.test/')
})

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
t('jeton lu pour l’affichage (adresse, nom, fin) ; illisible : vide', () => {
  const j = `${b64({ alg: 'ES256' })}.${b64({ email: 'Camille.Essai@Exemple.test', exp: 2000, user_metadata: { full_name: ' Camille Éssai ' } })}.sig`
  assert.deepEqual(lireJeton(j), { email: 'camille.essai@exemple.test', nom: 'Camille Éssai', exp: 2000 })
  assert.deepEqual(lireJeton(`${b64({})}.${b64({ user_metadata: { name: 'Camille' } })}.s`), { email: '', nom: 'Camille', exp: 0 })
  assert.deepEqual(lireJeton('pas un jeton'), { email: '', nom: '', exp: 0 })
  assert.deepEqual(lireJeton(undefined), { email: '', nom: '', exp: 0 })
})

t('adresse raccourcie comme la maquette (« marc.t…@… »)', () => {
  assert.equal(adresseCourte('camille.essai@exemple.test'), 'camill…@exemple.test')
  assert.equal(adresseCourte('cam@exemple.test'), 'cam@exemple.test')
  assert.equal(adresseCourte('bizarre'), 'bizarre')
})

t('réponses de la fonction', () => {
  assert.deepEqual(lireReponseClub(200, { statut: 'ok', access_token: 'a', refresh_token: 'r' }), { k: 'session', access_token: 'a', refresh_token: 'r' })
  assert.deepEqual(lireReponseClub(200, { statut: 'ok', access_token: 'a' }), { k: 'erreur', genre: 'serveur' })
  assert.deepEqual(lireReponseClub(200, { statut: 'pas_acces', demande_envoyee: true, responsable: 'Prénom\u0000' }), { k: 'pas_acces', demandeEnvoyee: true, responsable: 'Prénom' })
  assert.deepEqual(lireReponseClub(200, { statut: 'pas_acces' }), { k: 'pas_acces', demandeEnvoyee: false, responsable: '' })
  assert.deepEqual(lireReponseClub(200, { statut: 'demande_envoyee' }), { k: 'demande_envoyee', responsable: '' })
  assert.deepEqual(lireReponseClub(200, { statut: 'deja_acces' }), { k: 'deja_acces' })
  assert.deepEqual(lireReponseClub(401, { error: 'jeton', raison: 'expire' }), { k: 'erreur', genre: 'jeton_perime' })
  assert.deepEqual(lireReponseClub(401, { error: 'jeton', raison: 'client' }), { k: 'erreur', genre: 'jeton' })
  assert.deepEqual(lireReponseClub(403, { error: 'preuve_requise' }), { k: 'erreur', genre: 'preuve' })
  assert.match(texteErreurClub('preuve'), /^Reconnecte-toi avec Google ou avec le code reçu par e-mail/)
  assert.deepEqual(lireReponseClub(502, { error: 'comptes' }), { k: 'erreur', genre: 'serveur' })
  assert.deepEqual(lireReponseClub(503, { error: 'non_configure' }), { k: 'erreur', genre: 'non_configure' })
  assert.deepEqual(lireReponseClub(404, null), { k: 'erreur', genre: 'non_configure' })
  assert.deepEqual(lireReponseClub(502, { error: 'session' }), { k: 'erreur', genre: 'session' })
  assert.deepEqual(lireReponseClub(500, { error: 'serveur' }), { k: 'erreur', genre: 'serveur' })
  assert.deepEqual(lireReponseClub(0, null), { k: 'erreur', genre: 'reseau' })
})

t('textes : tutoiement, responsable ou « un administrateur », jamais l’ancien nom', () => {
  assert.equal(libelleDemander('Prénom'), 'Demander l’accès à Prénom')
  assert.equal(libelleDemander(''), 'Demander l’accès')
  assert.match(texteErreurClub('session', 'Prénom'), /demande à Prénom/)
  assert.match(texteErreurClub('session'), /demande à un administrateur/)
  const genres: GenreErreurClub[] = ['reseau', 'jeton_perime', 'jeton', 'preuve', 'non_configure', 'session', 'serveur']
  for (const g of genres) {
    assert.ok(texteErreurClub(g).length > 10)
    assert.doesNotMatch(texteErreurClub(g), /handbase|vous /i)
  }
  for (const f of ['src/components/CompteClub.tsx', 'src/compteClub.ts', 'src/compteClubCore.ts', 'supabase/functions/compte-nextar/coeur.ts', 'supabase/087_compte_nextar_club.sql', 'supabase/088_compte_nextar_preuve.sql']) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /handbase/i, f)
  }
})

console.log(`test-compte-club-appli : ${n} essais OK`)
