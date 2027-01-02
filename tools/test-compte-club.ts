// Test du cœur de la fonction « compte-nextar » de la vraie base hand (supabase/functions/compte-nextar/coeur.ts, 17/12) :
// jeton du compte Nextar vérifié HORS LIGNE (ES256 contre les clés publiques du réglage) ou EN LIGNE (HS256 confirmé par le
// serveur des comptes, faux ici : jamais demandé pour un jeton déjà refusé) : bon, expiré, mauvaise signature,
// mauvais émetteur, mauvais client, et les autres refus (HS256, « none », clé inconnue, anonyme, sans adresse…) ; clés du
// réglage (la clé symétrique HS256 et toute partie privée sont écartées) ; parcours « entrer » / « demander » avec une base
// factice. Clés tirées au hasard à chaque essai ; adresses en exemple.test seulement.
//
//   npx jiti tools/test-compte-club.ts
import assert from 'node:assert/strict'
import { adresseInterne, clesPubliques, lireDemande, lireReglages, traiter, verifierJeton, type Base, type Compte, type Confirmation, type Confirmer, type Preuve, type Reglages } from '../supabase/functions/compte-nextar/coeur'

let n = 0
const t = async (nom: string, f: () => Promise<void> | void) => {
  await f()
  n++
  console.log(`ok - ${nom}`)
}

const b64 = (o: Uint8Array | string) =>
  Buffer.from(typeof o === 'string' ? new TextEncoder().encode(o) : o)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

const ISS = 'https://comptes.exemple.test/auth/v1'
const CLIENT = '0b7e4c1a-2f3d-4e5f-8a9b-0c1d2e3f4a5b'
const AUTRE_CLIENT = 'ed3a5d43-0000-4000-8000-000000000001'
const SUB = '11111111-2222-4333-8444-555555555555'
const MAINTENANT = 1_797_525_000

async function paire() {
  const k = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const pub = (await crypto.subtle.exportKey('jwk', k.publicKey)) as JsonWebKey
  return { prive: k.privateKey, pub }
}
const A = await paire()
const B = await paire()

async function signer(tete: Record<string, unknown>, corps: Record<string, unknown>, prive = A.prive) {
  const d = `${b64(JSON.stringify(tete))}.${b64(JSON.stringify(corps))}`
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, prive, new TextEncoder().encode(d)))
  return `${d}.${b64(sig)}`
}
const corpsBon = (x: Record<string, unknown> = {}) => ({
  iss: ISS,
  sub: SUB,
  aud: 'authenticated',
  role: 'authenticated',
  exp: MAINTENANT + 3600,
  iat: MAINTENANT - 10,
  email: 'Camille.Essai@Exemple.test',
  user_metadata: { full_name: '  Camille   Essai\u0007 ' },
  client_id: CLIENT,
  ...x,
})
const TETE = { alg: 'ES256', typ: 'JWT', kid: 'cle-a' }
const jwks = JSON.stringify({
  keys: [
    { ...A.pub, kid: 'cle-a', alg: 'ES256', use: 'sig', key_ops: ['verify'] },
    { kty: 'oct', alg: 'HS256', k: b64('secret-partage-de-la-pile') }, // comme le JWT_JWKS d'une pile : jamais lue
  ],
})
const env: Record<string, string> = {
  CLUB_COMPTE_JWKS: jwks,
  CLUB_COMPTE_ISS: ISS + '/',
  CLUB_COMPTE_CLIENT_ID: CLIENT.toUpperCase(),
  CLUB_COMPTE_RESPONSABLE: 'Prénom​',
  CLUB_COMPTE_PREUVE_URL: 'http://nextar-hand-envoy:8000/rest/v1/',
  CLUB_COMPTE_APIKEY: 'cle.publique-anon_du-serveur-des-comptes',
}
const R = lireReglages((k) => env[k]) as Reglages

await t('réglages : clés EC publiques seulement, émetteur sans barre finale, client en minuscules', () => {
  assert.ok(R)
  assert.equal(R.cles.length, 1)
  assert.deepEqual(Object.keys(R.cles[0]).sort(), ['kid', 'x', 'y'])
  assert.equal(R.iss, ISS)
  assert.equal(R.client, CLIENT)
  assert.equal(R.responsable, 'Prénom')
})

await t('réglages incomplets : null (la fonction répond 503 non_configure)', () => {
  for (const manque of ['CLUB_COMPTE_JWKS', 'CLUB_COMPTE_ISS', 'CLUB_COMPTE_CLIENT_ID', 'CLUB_COMPTE_PREUVE_URL', 'CLUB_COMPTE_APIKEY']) {
    assert.equal(lireReglages((k) => (k === manque ? undefined : env[k])), null, manque)
  }
  assert.equal(lireReglages((k) => (k === 'CLUB_COMPTE_ISS' ? 'http://comptes.exemple.test/auth/v1' : env[k])), null, 'http refusé')
  assert.equal(lireReglages((k) => (k === 'CLUB_COMPTE_CLIENT_ID' ? 'training' : env[k])), null, 'client pas un UUID')
  assert.equal(lireReglages((k) => (k === 'CLUB_COMPTE_JWKS' ? '{pas du json' : env[k])), null)
  assert.ok(lireReglages((k) => (k === 'CLUB_COMPTE_RESPONSABLE' ? undefined : env[k]))?.responsable === '')
})

await t('clés : oct, RSA, autre courbe, partie privée, autre usage : écartées ; clé seule ou liste acceptées', () => {
  const ec = { kty: 'EC', crv: 'P-256', x: A.pub.x, y: A.pub.y }
  assert.equal(clesPubliques({ keys: [{ kty: 'oct', k: 'abc' }] }).length, 0)
  assert.equal(clesPubliques({ keys: [{ kty: 'RSA', n: 'abc', e: 'AQAB' }] }).length, 0)
  assert.equal(clesPubliques({ keys: [{ ...ec, crv: 'P-384' }] }).length, 0)
  assert.equal(clesPubliques({ keys: [{ ...ec, d: 'secret' }] }).length, 0)
  assert.equal(clesPubliques({ keys: [{ ...ec, use: 'enc' }] }).length, 0)
  assert.equal(clesPubliques({ keys: [{ ...ec, alg: 'ES384' }] }).length, 0)
  assert.equal(clesPubliques(JSON.stringify(ec)).length, 1)
  assert.equal(clesPubliques([ec, ec]).length, 2)
  assert.deepEqual(clesPubliques('pas du json'), [])
})

await t('jeton bon : sub, adresse en minuscules, nom nettoyé, client', async () => {
  const v = await verifierJeton(await signer(TETE, corpsBon()), R, MAINTENANT)
  assert.deepEqual(v, { ok: true, compte: { sub: SUB, email: 'camille.essai@exemple.test', nom: 'Camille Essai', client: CLIENT } })
})

await t('jeton sans client_id (session classique du serveur des comptes) : accepté', async () => {
  const v = await verifierJeton(await signer(TETE, corpsBon({ client_id: undefined, user_metadata: { name: 'Camille' } })), R, MAINTENANT)
  assert.ok(v.ok && v.compte.client === '' && v.compte.nom === 'Camille')
})

await t('jeton sans kid : accepté s’il n’y a qu’une clé', async () => {
  const v = await verifierJeton(await signer({ alg: 'ES256' }, corpsBon()), R, MAINTENANT)
  assert.ok(v.ok)
  const deux = { ...R, cles: [...R.cles, { kid: 'cle-b', x: B.pub.x!, y: B.pub.y! }] }
  assert.deepEqual(await verifierJeton(await signer({ alg: 'ES256' }, corpsBon()), deux, MAINTENANT), { ok: false, raison: 'cle_inconnue' })
  assert.ok((await verifierJeton(await signer({ alg: 'ES256', kid: 'cle-b' }, corpsBon(), B.prive), deux, MAINTENANT)).ok)
})

await t('jeton expiré : refusé', async () => {
  assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon({ exp: MAINTENANT - 1 })), R, MAINTENANT), { ok: false, raison: 'expire' })
  assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon({ exp: MAINTENANT })), R, MAINTENANT), { ok: false, raison: 'expire' })
  assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon({ exp: undefined })), R, MAINTENANT), { ok: false, raison: 'expire' })
  assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon({ exp: String(MAINTENANT + 60) })), R, MAINTENANT), { ok: false, raison: 'expire' })
  assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon({ nbf: MAINTENANT + 600 })), R, MAINTENANT), { ok: false, raison: 'pas_encore' })
})

await t('mauvaise signature : autre clé, corps modifié, signature tronquée : refusé', async () => {
  assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon(), B.prive), R, MAINTENANT), { ok: false, raison: 'signature' })
  const bon = await signer(TETE, corpsBon())
  const [h, , s] = bon.split('.')
  const triche = `${h}.${b64(JSON.stringify(corpsBon({ sub: '99999999-2222-4333-8444-555555555555' })))}.${s}`
  assert.deepEqual(await verifierJeton(triche, R, MAINTENANT), { ok: false, raison: 'signature' })
  assert.deepEqual(await verifierJeton(`${h}.${bon.split('.')[1]}.${s.slice(0, 40)}`, R, MAINTENANT), { ok: false, raison: 'signature' })
})

await t('mauvais émetteur : refusé', async () => {
  for (const iss of ['https://autre.exemple.test/auth/v1', 'http://comptes.exemple.test/auth/v1', ISS + '/admin', undefined]) {
    assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon({ iss })), R, MAINTENANT), { ok: false, raison: 'emetteur' }, String(iss))
  }
  assert.ok((await verifierJeton(await signer(TETE, corpsBon({ iss: ISS + '/' })), R, MAINTENANT)).ok)
})

await t('mauvais client (jeton délivré pour une autre appli) : refusé', async () => {
  assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon({ client_id: AUTRE_CLIENT })), R, MAINTENANT), { ok: false, raison: 'client' })
  assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon({ client_id: 'claude' })), R, MAINTENANT), { ok: false, raison: 'client' })
  assert.ok((await verifierJeton(await signer(TETE, corpsBon({ client_id: CLIENT.toUpperCase() })), R, MAINTENANT)).ok)
})

await t('algorithme autre que ES256 (HS256, none, RS256) : refusé avant toute clé', async () => {
  const corps = b64(JSON.stringify(corpsBon()))
  for (const alg of ['HS256', 'none', 'RS256', 'ES384']) {
    assert.deepEqual(await verifierJeton(`${b64(JSON.stringify({ alg, kid: 'cle-a' }))}.${corps}.${b64('x'.repeat(64))}`, R, MAINTENANT), { ok: false, raison: 'algorithme' }, alg)
  }
  assert.deepEqual(await verifierJeton(await signer({ alg: 'ES256', kid: 'inconnue' }, corpsBon()), R, MAINTENANT), { ok: false, raison: 'cle_inconnue' })
})

await t('autres refus : usage, anonyme, sans compte, sans adresse, illisible', async () => {
  const s = async (x: Record<string, unknown>) => verifierJeton(await signer(TETE, corpsBon(x)), R, MAINTENANT)
  assert.deepEqual(await s({ aud: 'autre' }), { ok: false, raison: 'usage' })
  assert.deepEqual(await s({ role: 'service_role' }), { ok: false, raison: 'usage' })
  assert.ok((await s({ aud: ['authenticated', 'autre'] })).ok)
  assert.deepEqual(await s({ is_anonymous: true }), { ok: false, raison: 'anonyme' })
  assert.deepEqual(await s({ sub: 'pas-un-uuid' }), { ok: false, raison: 'sans_compte' })
  assert.deepEqual(await s({ email: undefined }), { ok: false, raison: 'sans_adresse' })
  assert.deepEqual(await s({ email: 'pas une adresse' }), { ok: false, raison: 'sans_adresse' })
  for (const j of [undefined, '', 'a.b', 'a.b.c.d', 'é.b.c', 'x'.repeat(9000), 42]) {
    assert.deepEqual(await verifierJeton(j, R, MAINTENANT), { ok: false, raison: 'illisible' })
  }
})

// ---------- Vérification en ligne (HS256, le cas de la pile hand) ----------

const APIKEY = env.CLUB_COMPTE_APIKEY
const AUTH_INTERNE = 'http://nextar-hand-auth:9999'
const envLigne: Record<string, string> = { ...env, CLUB_COMPTE_JWKS: '', CLUB_COMPTE_AUTH_INTERNE: AUTH_INTERNE + '/', CLUB_COMPTE_APIKEY: APIKEY }
const RL = lireReglages((k) => envLigne[k]) as Reglages
const hs = (x: Record<string, unknown> = {}) => `${b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64(JSON.stringify(corpsBon(x)))}.${b64('signature-du-secret-de-la-pile')}`
function fauxServeur(reponse: Confirmation) {
  const vus: string[] = []
  const f: Confirmer = async (enLigne, jeton) => {
    assert.equal(enLigne, AUTH_INTERNE)
    vus.push(jeton)
    return reponse
  }
  return { f, vus }
}

await t('réglages en ligne : adresse du service des comptes + clé publique, sans JWKS', () => {
  assert.ok(RL && RL.cles.length === 0 && RL.authInterne === AUTH_INTERNE)
  assert.deepEqual(RL.preuve, { url: 'http://nextar-hand-envoy:8000/rest/v1', apikey: APIKEY })
  assert.equal(lireReglages((k) => (k === 'CLUB_COMPTE_AUTH_INTERNE' ? 'ftp://x' : envLigne[k])), null, 'ni clé ni passage interne')
  assert.equal(adresseInterne('http://nextar-hand-auth:9999/'), 'http://nextar-hand-auth:9999')
  assert.equal(adresseInterne('http://172.17.0.1:8000/auth/v1'), 'http://172.17.0.1:8000/auth/v1')
  assert.equal(adresseInterne('http://comptes.exemple.test/auth/v1'), '', 'http vers Internet refusé')
  assert.equal(adresseInterne('https://x:y@comptes.exemple.test/auth/v1'), '')
})

await t('HS256 confirmé par le serveur des comptes (même id, même adresse) : accepté', async () => {
  const s = fauxServeur({ id: SUB.toUpperCase(), email: 'camille.essai@exemple.test' })
  const v = await verifierJeton(hs(), RL, MAINTENANT, s.f)
  assert.deepEqual(v, { ok: true, compte: { sub: SUB, email: 'camille.essai@exemple.test', nom: 'Camille Essai', client: CLIENT } })
  assert.equal(s.vus.length, 1)
})

await t('HS256 refusé par le serveur, ou compte différent : signature ; serveur muet : injoignable (502)', async () => {
  assert.deepEqual(await verifierJeton(hs(), RL, MAINTENANT, fauxServeur('refuse').f), { ok: false, raison: 'signature' })
  assert.deepEqual(await verifierJeton(hs(), RL, MAINTENANT, fauxServeur({ id: '99999999-2222-4333-8444-555555555555', email: 'camille.essai@exemple.test' }).f), { ok: false, raison: 'signature' })
  assert.deepEqual(await verifierJeton(hs(), RL, MAINTENANT, fauxServeur({ id: SUB, email: 'autre@exemple.test' }).f), { ok: false, raison: 'signature' })
  assert.deepEqual(await verifierJeton(hs(), RL, MAINTENANT, fauxServeur('injoignable').f), { ok: false, raison: 'injoignable' })
  const f = fausseBase({ lie: true })
  assert.deepEqual(await traiter({ jeton: hs(), action: 'entrer' }, RL, { ...f.b, confirmer: fauxServeur('injoignable').f }, MAINTENANT), { status: 502, body: { error: 'comptes' } })
  assert.deepEqual(f.appels, [])
})

await t('HS256 expiré, autre appli, autre émetteur : refusé SANS rien demander au serveur des comptes', async () => {
  const s = fauxServeur({ id: SUB, email: 'camille.essai@exemple.test' })
  assert.deepEqual(await verifierJeton(hs({ exp: MAINTENANT - 1 }), RL, MAINTENANT, s.f), { ok: false, raison: 'expire' })
  assert.deepEqual(await verifierJeton(hs({ client_id: AUTRE_CLIENT }), RL, MAINTENANT, s.f), { ok: false, raison: 'client' })
  assert.deepEqual(await verifierJeton(hs({ iss: 'https://autre.exemple.test/auth/v1' }), RL, MAINTENANT, s.f), { ok: false, raison: 'emetteur' })
  assert.deepEqual(s.vus, [])
})

await t('HS256 sans réglage en ligne, ou ES256 sans clé : refusé', async () => {
  const s = fauxServeur({ id: SUB, email: 'camille.essai@exemple.test' })
  assert.deepEqual(await verifierJeton(hs(), R, MAINTENANT, s.f), { ok: false, raison: 'algorithme' })
  assert.deepEqual(await verifierJeton(hs(), RL, MAINTENANT), { ok: false, raison: 'algorithme' })
  assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon()), RL, MAINTENANT, s.f), { ok: false, raison: 'cle_inconnue' })
  assert.deepEqual(s.vus, [])
})

await t('demande : jeton et action entrer / demander seulement', () => {
  assert.deepEqual(lireDemande({ jeton: 'a.b.c', action: 'entrer' }), { jeton: 'a.b.c', action: 'entrer' })
  assert.equal(lireDemande({ jeton: 'a.b.c', action: 'creer' }), null)
  assert.equal(lireDemande({ action: 'entrer' }), null)
  assert.equal(lireDemande(null), null)
  assert.equal(lireDemande('jeton'), null)
})

// ---------- Parcours avec une base factice ----------

function fausseBase(etat: { lie?: boolean; demande?: boolean; session?: boolean; preuve?: Preuve | 'injoignable'; subPreuve?: string }) {
  const appels: string[] = []
  const vus: Compte[] = []
  const preuves: string[] = []
  const b: Base = {
    async prouver(p, jeton) {
      assert.deepEqual(p, R.preuve)
      preuves.push(jeton)
      const v = etat.preuve ?? 'google'
      return v === 'injoignable' ? v : { sub: etat.subPreuve ?? SUB, preuve: v }
    },
    async entrer(c) {
      appels.push('entrer')
      vus.push(c)
      return etat.lie ? { statut: 'ok', user_id: 'u-1', email: 'camille.essai@exemple.test' } : { statut: 'pas_acces', demande_envoyee: !!etat.demande }
    },
    async demander(c) {
      appels.push('demander')
      vus.push(c)
      if (etat.lie) return 'deja_acces'
      etat.demande = true
      return 'demande_envoyee'
    },
    async ouvrirSession(email) {
      appels.push(`session:${email}`)
      return etat.session === false ? null : { access_token: 'acces-club', refresh_token: 'renouveau-club' }
    },
  }
  return { b, appels, vus, preuves }
}

await t('entrer avec accès : session de la base hand', async () => {
  const f = fausseBase({ lie: true })
  const r = await traiter({ jeton: await signer(TETE, corpsBon()), action: 'entrer' }, R, f.b, MAINTENANT)
  assert.deepEqual(r, { status: 200, body: { statut: 'ok', access_token: 'acces-club', refresh_token: 'renouveau-club' } })
  assert.deepEqual(f.appels, ['entrer', 'session:camille.essai@exemple.test'])
  assert.equal(f.vus[0].sub, SUB)
})

await t('entrer sans accès, puis demander, puis entrer : demande envoyée', async () => {
  const f = fausseBase({})
  const jeton = await signer(TETE, corpsBon())
  assert.deepEqual(await traiter({ jeton, action: 'entrer' }, R, f.b, MAINTENANT), { status: 200, body: { statut: 'pas_acces', demande_envoyee: false, responsable: 'Prénom' } })
  assert.deepEqual(await traiter({ jeton, action: 'demander' }, R, f.b, MAINTENANT), { status: 200, body: { statut: 'demande_envoyee', responsable: 'Prénom' } })
  assert.deepEqual(await traiter({ jeton, action: 'entrer' }, R, f.b, MAINTENANT), { status: 200, body: { statut: 'pas_acces', demande_envoyee: true, responsable: 'Prénom' } })
  assert.deepEqual(f.appels, ['entrer', 'demander', 'entrer'])
})

await t('demander avec un accès déjà ouvert : deja_acces', async () => {
  const f = fausseBase({ lie: true })
  assert.deepEqual(await traiter({ jeton: await signer(TETE, corpsBon()), action: 'demander' }, R, f.b, MAINTENANT), { status: 200, body: { statut: 'deja_acces' } })
})

await t('refus : jeton invalide (401, rien demandé à la base), réglages absents (503), demande illisible (400), session refusée (502)', async () => {
  const f = fausseBase({ lie: true })
  const r = await traiter({ jeton: await signer(TETE, corpsBon({ exp: MAINTENANT - 5 })), action: 'entrer' }, R, f.b, MAINTENANT)
  assert.deepEqual(r, { status: 401, body: { error: 'jeton', raison: 'expire' } })
  assert.deepEqual(await traiter({ jeton: await signer(TETE, corpsBon({ client_id: AUTRE_CLIENT })), action: 'demander' }, R, f.b, MAINTENANT), {
    status: 401,
    body: { error: 'jeton', raison: 'client' },
  })
  assert.deepEqual(f.appels, [])
  assert.deepEqual(await traiter({ jeton: 'a.b.c', action: 'entrer' }, null, f.b, MAINTENANT), { status: 503, body: { error: 'non_configure' } })
  assert.deepEqual(await traiter({ action: 'entrer' }, R, f.b, MAINTENANT), { status: 400, body: { error: 'demande' } })
  const g = fausseBase({ lie: true, session: false })
  assert.deepEqual(await traiter({ jeton: await signer(TETE, corpsBon()), action: 'entrer' }, R, g.b, MAINTENANT), { status: 502, body: { error: 'session' } })
})

await t('preuve de la boîte : Google et code ouvrent ; demander aussi', async () => {
  for (const preuve of ['google', 'code'] as const) {
    const f = fausseBase({ lie: true, preuve })
    assert.equal((await traiter({ jeton: await signer(TETE, corpsBon()), action: 'entrer' }, R, f.b, MAINTENANT)).body.statut, 'ok', preuve)
    const g = fausseBase({ preuve })
    assert.equal((await traiter({ jeton: await signer(TETE, corpsBon()), action: 'demander' }, R, g.b, MAINTENANT)).body.statut, 'demande_envoyee', preuve)
  }
})

await t('sans preuve (mot de passe, autre, aucune) : 403 preuve_requise, rien rattaché ni demandé', async () => {
  for (const preuve of ['mot_de_passe', 'autre', 'aucune'] as const) {
    for (const action of ['entrer', 'demander']) {
      const f = fausseBase({ preuve })
      assert.deepEqual(await traiter({ jeton: await signer(TETE, corpsBon()), action }, R, f.b, MAINTENANT), { status: 403, body: { error: 'preuve_requise' } }, `${preuve} ${action}`)
      assert.deepEqual(f.appels, [])
    }
  }
})

await t('administrateur entré par mot de passe : refusé même si son compte existe (adresse posée par un administrateur)', async () => {
  const f = fausseBase({ lie: true, preuve: 'mot_de_passe' })
  const jeton = await signer(TETE, corpsBon({ email: 'admin@exemple.test', user_metadata: { full_name: 'Admin Fictif' } }))
  assert.deepEqual(await traiter({ jeton, action: 'entrer' }, R, f.b, MAINTENANT), { status: 403, body: { error: 'preuve_requise' } })
  assert.deepEqual(f.appels, [], 'ni rattachement ni session')
})

await t('preuve : serveur muet → 502 ; preuve d’un autre compte → 401 ; jeton refusé → preuve jamais demandée', async () => {
  const f = fausseBase({ lie: true, preuve: 'injoignable' })
  assert.deepEqual(await traiter({ jeton: await signer(TETE, corpsBon()), action: 'entrer' }, R, f.b, MAINTENANT), { status: 502, body: { error: 'comptes' } })
  const g = fausseBase({ lie: true, subPreuve: '99999999-2222-4333-8444-555555555555' })
  assert.deepEqual(await traiter({ jeton: await signer(TETE, corpsBon()), action: 'entrer' }, R, g.b, MAINTENANT), { status: 401, body: { error: 'jeton', raison: 'signature' } })
  const h = fausseBase({ lie: true, subPreuve: '' })
  assert.deepEqual(await traiter({ jeton: await signer(TETE, corpsBon()), action: 'entrer' }, R, h.b, MAINTENANT), { status: 403, body: { error: 'preuve_requise' } })
  const k = fausseBase({ lie: true })
  await traiter({ jeton: await signer(TETE, corpsBon({ exp: MAINTENANT - 1 })), action: 'entrer' }, R, k.b, MAINTENANT)
  assert.deepEqual(k.preuves, [])
  const { prouver: _sans, ...sansPreuve } = fausseBase({ lie: true }).b
  assert.deepEqual(await traiter({ jeton: await signer(TETE, corpsBon()), action: 'entrer' }, R, sansPreuve, MAINTENANT), { status: 502, body: { error: 'comptes' } })
})

await t('ES256 avec passage interne : le serveur des comptes confirme aussi (session close → refusé)', async () => {
  const RC = lireReglages((k) => (k === 'CLUB_COMPTE_AUTH_INTERNE' ? AUTH_INTERNE : env[k])) as Reglages
  assert.ok(RC.cles.length === 1 && RC.authInterne === AUTH_INTERNE)
  assert.ok((await verifierJeton(await signer(TETE, corpsBon()), RC, MAINTENANT, fauxServeur({ id: SUB, email: 'camille.essai@exemple.test' }).f)).ok)
  assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon()), RC, MAINTENANT, fauxServeur('refuse').f), { ok: false, raison: 'signature' })
  assert.deepEqual(await verifierJeton(await signer(TETE, corpsBon(), B.prive), RC, MAINTENANT, fauxServeur({ id: SUB, email: 'camille.essai@exemple.test' }).f), { ok: false, raison: 'signature' })
})

await t('réponses : jamais l’adresse ni le nom du compte', async () => {
  const f = fausseBase({})
  for (const action of ['entrer', 'demander']) {
    const r = await traiter({ jeton: await signer(TETE, corpsBon()), action }, R, f.b, MAINTENANT)
    assert.ok(!/exemple\.test|Camille/i.test(JSON.stringify(r)), action)
  }
})

console.log(`test-compte-club : ${n} essais OK`)
