// Test de la porte Nextar (partage/compte-nextar/porte.js) : départ vers le serveur des comptes (PKCE S256, état « np. »),
// retour reconnu et effacé de l'adresse, échange du code, erreurs (refus, retour périmé ou d'un autre départ, appli non
// inscrite, réseau). Aucun réseau.
//
//   npx jiti tools/test-porte-nextar.ts
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { ErreurCompte } from '../partage/compte-nextar/noyau.js'
import { adresseSansRetourPorte, creerPorte, DUREE_DEPART_MS, lireRetourPorte, prendreRetourPorte, texteErreurPorte } from '../partage/compte-nextar/porte.js'
import { stockageMemoire } from './faux-gotrue'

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
const AUTH = 'https://comptes.exemple.test/auth/v1'
const RETOUR = 'https://training.exemple.test/connexion.html'
const CLIENT = '11111111-2222-4333-8444-555555555555'
const genre = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    assert.ok(e instanceof ErreurCompte)
    return e.genre
  }
  assert.fail('une erreur était attendue')
}

async function main() {
  let horloge = 1_000_000
  const appels: { url: string; corps: URLSearchParams }[] = []
  let reponse: () => Response = () => new Response(JSON.stringify({ access_token: 'jeton-acces', refresh_token: 'r', expires_in: 3600, token_type: 'bearer' }), { status: 200 })
  const nouvelle = (stockage = stockageMemoire()) =>
    creerPorte({
      auth: AUTH + '/',
      client: CLIENT,
      retour: RETOUR,
      stockage,
      maintenant: () => horloge,
      fetch: (async (url: string, init: RequestInit) => {
        appels.push({ url: String(url), corps: new URLSearchParams(String(init.body)) })
        return reponse()
      }) as unknown as typeof fetch,
    })

  await cas('porte non réglée : inactive', () => {
    assert.equal(creerPorte({ auth: AUTH, client: '', retour: RETOUR, stockage: stockageMemoire() }).active, false)
    assert.equal(nouvelle().active, true)
  })

  await cas('départ : adresse du serveur des comptes, PKCE S256, état « np. », rien de « apres » dans l’adresse', async () => {
    const p = nouvelle()
    const u = new URL(await p.adresseDepart({ apres: '#/seances/12' }))
    assert.equal(u.origin + u.pathname, AUTH + '/oauth/authorize')
    assert.equal(u.searchParams.get('response_type'), 'code')
    assert.equal(u.searchParams.get('client_id'), CLIENT)
    assert.equal(u.searchParams.get('redirect_uri'), RETOUR)
    assert.equal(u.searchParams.get('code_challenge_method'), 'S256')
    assert.match(u.searchParams.get('state') ?? '', /^np\.[A-Za-z0-9_-]{20,}$/)
    assert.match(u.searchParams.get('code_challenge') ?? '', /^[A-Za-z0-9_-]{43}$/)
    assert.ok(!u.toString().includes('seances'))
    assert.equal(p.departEnCours(), true)
  })

  await cas('retour : reconnu par son état, effacé de l’adresse ; un retour de Google n’en est pas un', () => {
    assert.equal(lireRetourPorte('https://x.test/connexion.html?nextar_retour=connexion&code=abc'), null)
    assert.equal(lireRetourPorte('https://x.test/connexion.html?code=abc&state=autre'), null)
    assert.deepEqual(lireRetourPorte(RETOUR + '?code=abc&state=np.xyz'), { genre: 'code', etat: 'np.xyz', code: 'abc' })
    assert.deepEqual(lireRetourPorte(RETOUR + '?error=access_denied&error_description=non&state=np.xyz'), { genre: 'erreur', etat: 'np.xyz', erreur: 'access_denied', description: 'non' })
    assert.equal(adresseSansRetourPorte(RETOUR + '?a=1&code=abc&state=np.xyz#/x'), RETOUR + '?a=1#/x')
    const fen = { location: { href: RETOUR + '?code=abc&state=np.xyz' }, history: { state: null, replaceState: (_s: unknown, _t: string, u: string) => (fen.location.href = u) } }
    assert.deepEqual(prendreRetourPorte(fen as unknown as Window), { genre: 'code', etat: 'np.xyz', code: 'abc' })
    assert.equal(fen.location.href, RETOUR)
  })

  await cas('échange : formulaire au serveur des comptes avec le vérificateur du départ ; « apres » rendu ; départ oublié', async () => {
    const p = nouvelle()
    const u = new URL(await p.adresseDepart({ apres: '#/seances/12' }))
    appels.length = 0
    const r = await p.echanger({ genre: 'code', etat: u.searchParams.get('state')!, code: 'le-code' })
    assert.equal(r.session.access_token, 'jeton-acces')
    assert.equal(r.apres, '#/seances/12')
    assert.equal(appels.length, 1)
    assert.equal(appels[0].url, AUTH + '/oauth/token')
    const c = appels[0].corps
    assert.equal(c.get('grant_type'), 'authorization_code')
    assert.equal(c.get('code'), 'le-code')
    assert.equal(c.get('client_id'), CLIENT)
    assert.equal(c.get('redirect_uri'), RETOUR)
    // Le défi envoyé au départ est bien l'empreinte S256 du vérificateur envoyé à l'échange.
    assert.equal(createHash('sha256').update(c.get('code_verifier')!).digest('base64url'), u.searchParams.get('code_challenge'))
    assert.equal(p.departEnCours(), false)
    assert.equal(await genre(p.echanger({ genre: 'code', etat: u.searchParams.get('state')!, code: 'le-code' })), 'retour_perime')
  })

  await cas('retour d’un autre départ, sans départ, ou après 15 minutes : « recommence », aucun appel au serveur', async () => {
    appels.length = 0
    assert.equal(await genre(nouvelle().echanger({ genre: 'code', etat: 'np.inconnu', code: 'c' })), 'retour_perime')
    const p = nouvelle()
    await p.adresseDepart()
    assert.equal(await genre(p.echanger({ genre: 'code', etat: 'np.pas-le-mien', code: 'c' })), 'retour_perime')
    const q = nouvelle()
    const u = new URL(await q.adresseDepart())
    horloge += DUREE_DEPART_MS + 1
    assert.equal(q.departEnCours(), false)
    assert.equal(await genre(q.echanger({ genre: 'code', etat: u.searchParams.get('state')!, code: 'c' })), 'retour_perime')
    assert.equal(appels.length, 0)
  })

  await cas('refus, appli non inscrite, code périmé, panne du serveur, pas de réseau', async () => {
    const depart = async () => {
      const p = nouvelle()
      const etat = new URL(await p.adresseDepart()).searchParams.get('state')!
      return { p, etat }
    }
    let d = await depart()
    assert.equal(await genre(d.p.echanger({ genre: 'erreur', etat: d.etat, erreur: 'access_denied', description: '' })), 'porte_refus')
    d = await depart()
    assert.equal(await genre(d.p.echanger({ genre: 'erreur', etat: d.etat, erreur: 'invalid_client', description: '' })), 'porte_appli_inconnue')
    d = await depart()
    reponse = () => new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'authorization code expired' }), { status: 400 })
    assert.equal(await genre(d.p.echanger({ genre: 'code', etat: d.etat, code: 'c' })), 'retour_perime')
    d = await depart()
    reponse = () => new Response('oups', { status: 502 })
    assert.equal(await genre(d.p.echanger({ genre: 'code', etat: d.etat, code: 'c' })), 'serveur')
    d = await depart()
    reponse = () => {
      throw new TypeError('fetch failed')
    }
    assert.equal(await genre(d.p.echanger({ genre: 'code', etat: d.etat, code: 'c' })), 'reseau')
    for (const g of ['porte_refus', 'porte_appli_inconnue', 'retour_perime', 'reseau', 'serveur']) assert.ok(texteErreurPorte(g).length > 10)
  })

  console.log(`porte Nextar : ${ok} cas réussis`)
}
void main()
