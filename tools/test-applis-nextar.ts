// Test des applis de la suite Nextar et des décisions de la « porte unique » du compte Nextar (src/applisNextar.ts) :
// lecture de VITE_APPLIS_NEXTAR (bonnes et mauvaises entrées), adresses de retour, décision de la page de passage (déjà
// autorisé, appli de la suite, client inconnu, adresse de retour douteuse), adresse de « changer de compte » (jamais lue
// dans l'URL), ce que la porte fait selon l'adresse et ce qui a été gardé avant la connexion. Aucun réseau.
//
//   npx jiti tools/test-applis-nextar.ts
import assert from 'node:assert/strict'
import {
  actionPorte,
  adresseApresChangement,
  adresseRetourAcceptable,
  adresseSure,
  APPLIS_CONNUES,
  appliParClient,
  appliParSlug,
  applisNextar,
  cheminPassage,
  decisionPassage,
  DUREE_ATTENTE_MS,
  ligneConnexion,
  lireApplis,
  lireAttente,
  lireDemandePorte,
  prenomInitiale,
  renvoiAttendu,
} from '../src/applisNextar'

let ok = 0
const cas = (nom: string, f: () => void) => {
  try {
    f()
    ok++
  } catch (e) {
    console.error('ÉCHEC :', nom)
    throw e
  }
}

const TRAINING = '11111111-2222-4333-8444-555555555555'
const MATCHS = '66666666-7777-4888-8999-aaaaaaaaaaaa'
const INCONNU = '99999999-0000-4000-8000-000000000000'
const VARIABLE = `training|${TRAINING}|https://training.exemple.test/;matchs|${MATCHS}|https://matchs.exemple.test/`
const APPLIS = lireApplis(VARIABLE)

cas('variable absente ou vide : liste vide (le comportement d’avant)', () => {
  assert.deepEqual(lireApplis(undefined), [])
  assert.deepEqual(lireApplis(null), [])
  assert.deepEqual(lireApplis(''), [])
  assert.deepEqual(lireApplis(' ; ;'), [])
  // Sous les tests, pas de variable de construction : la liste de l'appli est vide.
  assert.deepEqual(applisNextar(), [])
  assert.equal(appliParClient(TRAINING), null)
})

cas('bonnes entrées : slug, client, adresse, nom et couleur de la charte', () => {
  assert.equal(APPLIS.length, 2)
  assert.deepEqual(APPLIS[0], { slug: 'training', clientId: TRAINING, adresse: 'https://training.exemple.test/', nom: 'Training', couleur: APPLIS_CONNUES.training.couleur, lettre: 'T' })
  assert.equal(APPLIS[1].nom, 'Mes matchs')
  // Espaces, majuscules, « ; » en trop, adresse sans « / » final : acceptés et normalisés.
  const souple = lireApplis(` Training | ${TRAINING.toUpperCase()} | https://training.exemple.test ;; `)
  assert.equal(souple.length, 1)
  assert.equal(souple[0].slug, 'training')
  assert.equal(souple[0].clientId, TRAINING)
  assert.equal(souple[0].adresse, 'https://training.exemple.test/')
  // Développement : http sur la machine elle-même.
  assert.equal(lireApplis(`studio|${TRAINING}|http://localhost:8860/`).length, 1)
  assert.equal(lireApplis(`studio|${TRAINING}|http://127.0.0.1:8860/app/`)[0].adresse, 'http://127.0.0.1:8860/app/')
  // Toutes les applis connues ont un nom, une couleur et une lettre.
  for (const slug of ['training', 'studio', 'matchs', 'live', 'partners', 'mymove']) {
    const a = APPLIS_CONNUES[slug]
    assert.ok(a.nom && /^#[0-9a-f]{6}$/i.test(a.couleur) && a.lettre.length === 1, slug)
  }
})

cas('mauvaises entrées : ignorées une à une, les bonnes restent', () => {
  const mauvaises = [
    `training|pas-un-uuid|https://training.exemple.test/`, // client_id
    `training|${TRAINING}`, // morceau manquant
    `training|${TRAINING}|https://training.exemple.test/|en-trop`, // morceau en trop
    `inconnue|${TRAINING}|https://inconnue.exemple.test/`, // slug hors de la table
    `constructor|${TRAINING}|https://training.exemple.test/`, // pas une appli : propriété d'objet
    `training|${TRAINING}|http://training.exemple.test/`, // http ailleurs que sur la machine
    `training|${TRAINING}|javascript:alert(1)`,
    `training|${TRAINING}|//training.exemple.test/`, // sans schéma
    `training|${TRAINING}|https://quelquun:secret@training.exemple.test/`, // identifiants dans l'adresse
    `training|${TRAINING}|http://localhost.exemple.test/`, // faux localhost
    `training|${TRAINING}|`,
    `|${TRAINING}|https://training.exemple.test/`,
  ]
  for (const m of mauvaises) assert.deepEqual(lireApplis(m), [], m)
  const melange = lireApplis([mauvaises[0], `matchs|${MATCHS}|https://matchs.exemple.test/`, mauvaises[5]].join(';'))
  assert.deepEqual(melange.map((a) => a.slug), ['matchs'])
  // Même identifiant de client deux fois : la première entrée compte (personne ne « reprend » le client d'une autre appli).
  const doublon = lireApplis(`training|${TRAINING}|https://training.exemple.test/;studio|${TRAINING}|https://studio.exemple.test/`)
  assert.deepEqual(doublon.map((a) => a.slug), ['training'])
  // Même slug, deux clients (en ligne + développement) : les deux sont de la suite ; l'adresse du slug est la première.
  const deux = lireApplis(`training|${TRAINING}|https://training.exemple.test/;training|${MATCHS}|http://localhost:8860/`)
  assert.equal(deux.length, 2)
  assert.equal(appliParSlug('training', deux)?.adresse, 'https://training.exemple.test/')
  assert.equal(appliParClient(MATCHS, deux)?.adresse, 'http://localhost:8860/')
})

cas('trouver une appli par client ou par slug', () => {
  assert.equal(appliParClient(TRAINING, APPLIS)?.slug, 'training')
  assert.equal(appliParClient(TRAINING.toUpperCase(), APPLIS)?.slug, 'training')
  assert.equal(appliParClient(INCONNU, APPLIS), null)
  assert.equal(appliParClient('', APPLIS), null)
  assert.equal(appliParClient(undefined, APPLIS), null)
  assert.equal(appliParSlug('matchs', APPLIS)?.clientId, MATCHS)
  assert.equal(appliParSlug(' MATCHS ', APPLIS)?.clientId, MATCHS)
  assert.equal(appliParSlug('studio', APPLIS), null) // connue, mais absente de la configuration
  assert.equal(appliParSlug('', APPLIS), null)
  assert.equal(appliParSlug(null, APPLIS), null)
})

cas('adresse de retour acceptable : https, ou la machine elle-même', () => {
  for (const u of ['https://training.exemple.test/connexion.html', 'https://training.exemple.test:8443/', 'http://localhost:8860/retour', 'http://127.0.0.1/', 'http://[::1]:3000/'])
    assert.equal(adresseRetourAcceptable(u), true, u)
  for (const u of [
    'http://training.exemple.test/',
    'javascript:alert(1)',
    'data:text/html,x',
    'claude://retour',
    'ftp://training.exemple.test/',
    '/retour',
    '',
    'https://',
    'https://a:b@training.exemple.test/',
    'http://localhost.exemple.test/',
    'http://127.0.0.1.exemple.test/',
  ])
    assert.equal(adresseRetourAcceptable(u), false, u)
  assert.equal(adresseRetourAcceptable(undefined), false)
  assert.equal(adresseRetourAcceptable(null), false)
})

cas('garde du renvoi de l’écran d’autorisation (commune) : web ou schéma d’appli, jamais javascript:', () => {
  for (const u of ['https://client.exemple.test/retour?code=x', 'http://localhost:1234/cb', 'claude://retour?code=x']) assert.equal(adresseSure(u), true, u)
  for (const u of ['javascript:alert(1)', 'javascript://x/%0aalert(1)', 'data:text/html,x', 'vbscript://x/y', '/retour', '']) assert.equal(adresseSure(u), false, u)
})

const demande = (client: string, retour: string) => ({
  authorization_id: 'aut-1',
  redirect_uri: retour,
  client: { id: client, name: 'Une appli', uri: '', logo_uri: '' },
  user: { id: 'u1', email: 'personne@exemple.test' },
  scope: 'openid',
})

cas('passage : déjà autorisé → renvoi direct (adresse sûre seulement)', () => {
  assert.deepEqual(decisionPassage({ redirect_url: 'https://training.exemple.test/connexion.html?code=c&state=np.x' }, APPLIS), {
    k: 'renvoi',
    url: 'https://training.exemple.test/connexion.html?code=c&state=np.x',
  })
  // Un client hors de la suite déjà autorisé (Claude) n'est pas renvoyé d'ici : il passe par le parcours habituel
  // (rôle, charte), qui fait le renvoi lui-même (src/pages/OAuthConsent.tsx), comme avant la porte.
  assert.equal(decisionPassage({ redirect_url: 'https://client.exemple.test/cb?code=c' }, APPLIS).k, 'laisser')
  assert.equal(decisionPassage({ redirect_url: 'https://client.exemple.test/cb?code=c' }, []).k, 'laisser')
  assert.equal(decisionPassage({ redirect_url: 'claude://retour?code=c' }, APPLIS).k, 'laisser')
  // Même hôte qu'une appli de la suite mais autre schéma ou autre port : pas la même origine.
  assert.equal(decisionPassage({ redirect_url: 'https://training.exemple.test:8443/connexion.html?code=c' }, APPLIS).k, 'laisser')
  // Renvoi douteux : on ne renvoie pas (l'écran d'autorisation dira « adresse de retour invalide »).
  assert.deepEqual(decisionPassage({ redirect_url: 'javascript:alert(1)' }, APPLIS), { k: 'laisser' })
  assert.deepEqual(decisionPassage({ redirect_url: '' }, APPLIS), { k: 'laisser' })
})

cas('passage : appli de la suite → approuver tout seul', () => {
  const d = decisionPassage(demande(TRAINING, 'https://training.exemple.test/connexion.html'), APPLIS)
  assert.equal(d.k, 'approuver')
  assert.equal(d.k === 'approuver' && d.appli.nom, 'Training')
  assert.equal(decisionPassage(demande(MATCHS.toUpperCase(), 'https://matchs.exemple.test/'), APPLIS).k, 'approuver')
  assert.equal(decisionPassage(demande(TRAINING, 'http://localhost:8860/connexion.html'), APPLIS).k, 'approuver')
})

cas('passage : client inconnu, Claude, liste vide → laisser (rien ne change)', () => {
  assert.deepEqual(decisionPassage(demande(INCONNU, 'https://client.exemple.test/cb'), APPLIS), { k: 'laisser' })
  // Un client qui se fait appeler « Training » sans être inscrit dans la liste reste un inconnu : seul l'identifiant compte.
  assert.deepEqual(decisionPassage({ ...demande(INCONNU, 'https://training.exemple.test/'), client: { id: INCONNU, name: 'Training' } }, APPLIS), { k: 'laisser' })
  assert.deepEqual(decisionPassage(demande(TRAINING, 'https://training.exemple.test/'), []), { k: 'laisser' })
  assert.deepEqual(decisionPassage(demande('', 'https://training.exemple.test/'), APPLIS), { k: 'laisser' })
  assert.deepEqual(decisionPassage({ authorization_id: 'aut-1', redirect_uri: 'https://training.exemple.test/', client: null }, APPLIS), { k: 'laisser' })
  assert.deepEqual(decisionPassage(null, APPLIS), { k: 'laisser' })
  assert.deepEqual(decisionPassage(undefined, APPLIS), { k: 'laisser' })
  assert.deepEqual(decisionPassage({}, APPLIS), { k: 'laisser' })
})

cas('passage : appli de la suite mais adresse de retour douteuse → laisser', () => {
  for (const retour of ['http://training.exemple.test/', 'javascript:alert(1)', 'claude://retour', '', 'https://a:b@training.exemple.test/'])
    assert.deepEqual(decisionPassage(demande(TRAINING, retour), APPLIS), { k: 'laisser' }, retour)
  assert.deepEqual(decisionPassage({ authorization_id: 'aut-1', client: { id: TRAINING } }, APPLIS), { k: 'laisser' })
})

cas('renvoi reçu après l’approbation : même origine que l’adresse de retour de la demande', () => {
  const retour = 'https://training.exemple.test/connexion.html'
  assert.equal(renvoiAttendu('https://training.exemple.test/connexion.html?code=c&state=np.x', retour), true)
  assert.equal(renvoiAttendu('http://localhost:8860/connexion.html?code=c', 'http://localhost:8860/connexion.html'), true)
  assert.equal(renvoiAttendu('https://ailleurs.exemple.test/connexion.html?code=c', retour), false)
  assert.equal(renvoiAttendu('https://training.exemple.test:8443/connexion.html?code=c', retour), false)
  assert.equal(renvoiAttendu('http://training.exemple.test/connexion.html?code=c', retour), false)
  assert.equal(renvoiAttendu('javascript:alert(1)', retour), false)
  assert.equal(renvoiAttendu('', retour), false)
  assert.equal(renvoiAttendu(undefined, retour), false)
})

cas('changer de compte : seule l’adresse de la configuration compte', () => {
  assert.equal(adresseApresChangement('training', APPLIS), 'https://training.exemple.test/')
  assert.equal(adresseApresChangement('MATCHS', APPLIS), 'https://matchs.exemple.test/')
  // Slug inconnu, absent de la configuration, ou tentative d'adresse : accueil de Nextar (null).
  for (const vers of ['studio', 'inconnue', '', null, undefined, 'https://ailleurs.exemple.test/', '//ailleurs.exemple.test', 'training/../x', 'constructor', '__proto__'])
    assert.equal(adresseApresChangement(vers, APPLIS), null, String(vers))
  assert.equal(adresseApresChangement('training', []), null)
})

cas('lecture de l’adresse ouverte (chemin sans la base du site)', () => {
  assert.deepEqual(lireDemandePorte('/oauth/consent', '?authorization_id=aut-1'), { genre: 'passage', id: 'aut-1' })
  assert.deepEqual(lireDemandePorte('/oauth/consent/', '?x=1&authorization_id=aut-1'), { genre: 'passage', id: 'aut-1' })
  assert.equal(lireDemandePorte('/oauth/consent', ''), null) // sans identifiant : l'écran d'autorisation le dit, comme avant
  assert.equal(lireDemandePorte('/oauth/consent', '?authorization_id='), null)
  assert.deepEqual(lireDemandePorte('/compte/changer', '?vers=training'), { genre: 'changer', vers: 'training' })
  assert.deepEqual(lireDemandePorte('/compte/changer', '?vers=Training'), { genre: 'changer', vers: 'training' })
  assert.deepEqual(lireDemandePorte('/compte/changer', ''), { genre: 'changer', vers: '' })
  // Rien d'autre qu'un slug n'est gardé : ni adresse, ni chemin.
  assert.deepEqual(lireDemandePorte('/compte/changer', '?vers=https%3A%2F%2Failleurs.exemple.test%2F'), { genre: 'changer', vers: '' })
  assert.deepEqual(lireDemandePorte('/compte/changer', '?vers=training&retour=https%3A%2F%2Failleurs.exemple.test%2F'), { genre: 'changer', vers: 'training' })
  for (const chemin of ['/', '/joueurs', '/oauth', '/compte', '/compte/changer/x', '/x/oauth/consent']) assert.equal(lireDemandePorte(chemin, '?authorization_id=a&vers=training'), null, chemin)
  assert.equal(cheminPassage('aut 1&x'), '/oauth/consent?authorization_id=aut%201%26x')
  assert.deepEqual(lireDemandePorte('/oauth/consent', cheminPassage('aut 1&x').split('?')[1]), { genre: 'passage', id: 'aut 1&x' })
})

cas('attente gardée le temps de la connexion : 15 minutes, sinon rien', () => {
  const t = 1_800_000_000_000
  const passage = JSON.stringify({ genre: 'passage', id: 'aut-1', a: t })
  assert.deepEqual(lireAttente(passage, t + 60_000), { genre: 'passage', id: 'aut-1', a: t })
  assert.deepEqual(lireAttente(JSON.stringify({ genre: 'changer', vers: 'training', a: t }), t), { genre: 'changer', vers: 'training', a: t })
  assert.deepEqual(lireAttente(JSON.stringify({ genre: 'changer', vers: '', a: t }), t), { genre: 'changer', vers: '', a: t })
  assert.equal(lireAttente(passage, t + DUREE_ATTENTE_MS + 1), null) // trop vieille
  assert.equal(lireAttente(passage, t - 3_600_000), null) // horloge reculée
  for (const texte of [null, undefined, '', 'pas du json', '42', '[]', '{}', JSON.stringify({ genre: 'passage', a: t }), JSON.stringify({ genre: 'passage', id: '', a: t }), JSON.stringify({ genre: 'autre', id: 'x', a: t }), JSON.stringify({ genre: 'passage', id: 'x' })])
    assert.equal(lireAttente(texte, t), null, String(texte))
  // Rien d'autre que les champs connus n'est repris (pas d'adresse glissée dans le stockage).
  assert.deepEqual(lireAttente(JSON.stringify({ genre: 'changer', vers: 'training', a: t, adresse: 'https://ailleurs.exemple.test/' }), t), { genre: 'changer', vers: 'training', a: t })
})

cas('ce que la porte fait pour un compte connecté', () => {
  const a = 1_800_000_000_000
  // Sur la page de passage : passer ; demande déjà laissée au parcours habituel (Claude) : rien, l'appli continue.
  assert.deepEqual(actionPorte({ demande: { genre: 'passage', id: 'aut-1' }, attente: null }), { k: 'passage', id: 'aut-1' })
  assert.equal(actionPorte({ demande: { genre: 'passage', id: 'aut-1' }, attente: null, laisse: 'aut-1' }), null)
  assert.deepEqual(actionPorte({ demande: { genre: 'passage', id: 'aut-2' }, attente: null, laisse: 'aut-1' }), { k: 'passage', id: 'aut-2' })
  // Retour de Google à l'accueil : on revient sur la page de passage gardée.
  assert.deepEqual(actionPorte({ demande: null, attente: { genre: 'passage', id: 'aut-1', a } }), { k: 'reprendre', chemin: '/oauth/consent?authorization_id=aut-1' })
  assert.equal(actionPorte({ demande: null, attente: { genre: 'passage', id: 'aut-1', a }, laisse: 'aut-1' }), null)
  // Changer de compte : compte en cours → on le quitte ; déjà passé par la connexion → on arrive (pas de 2e déconnexion).
  assert.deepEqual(actionPorte({ demande: { genre: 'changer', vers: 'training' }, attente: null }), { k: 'changer', vers: 'training' })
  assert.deepEqual(actionPorte({ demande: { genre: 'changer', vers: 'training' }, attente: { genre: 'changer', vers: 'training', a } }), { k: 'arrivee', vers: 'training' })
  assert.deepEqual(actionPorte({ demande: null, attente: { genre: 'changer', vers: 'training', a } }), { k: 'arrivee', vers: 'training' })
  assert.deepEqual(actionPorte({ demande: { genre: 'changer', vers: 'training' }, attente: { genre: 'passage', id: 'aut-1', a } }), { k: 'changer', vers: 'training' })
  // La page de passage passe avant une vieille attente.
  assert.deepEqual(actionPorte({ demande: { genre: 'passage', id: 'aut-1' }, attente: { genre: 'changer', vers: 'training', a } }), { k: 'passage', id: 'aut-1' })
  // Rien de spécial : l'appli comme d'habitude.
  assert.equal(actionPorte({ demande: null, attente: null }), null)
})

cas('textes : ligne de l’écran de connexion, « Prénom N. », jamais l’ancien nom de l’appli', () => {
  assert.equal(ligneConnexion(null, APPLIS), '')
  assert.equal(ligneConnexion({ genre: 'passage', id: 'aut-1' }, APPLIS), 'Connecte-toi une fois : ton compte Nextar ouvre aussi tes autres applis.')
  assert.match(ligneConnexion({ genre: 'changer', vers: 'training' }, APPLIS), /Training/)
  assert.ok(ligneConnexion({ genre: 'changer', vers: 'inconnue' }, APPLIS).length > 10)
  assert.equal(prenomInitiale('Camille Martin'), 'Camille M.')
  assert.equal(prenomInitiale('  Camille   de la Tour  '), 'Camille T.')
  assert.equal(prenomInitiale('Camille'), 'Camille')
  assert.equal(prenomInitiale('camille élodie'), 'camille É.')
  assert.equal(prenomInitiale(''), '')
  assert.equal(prenomInitiale(null), '')
  const textes = [ligneConnexion({ genre: 'passage', id: 'x' }, APPLIS), ligneConnexion({ genre: 'changer', vers: 'training' }, APPLIS), ...Object.values(APPLIS_CONNUES).map((v) => v.nom)]
  for (const t of textes) assert.doesNotMatch(t, /handbase/i)
})

console.log(`applis Nextar : ${ok} cas réussis`)
