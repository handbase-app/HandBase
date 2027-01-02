// Test de la page « Accès » (22/12, maquette 80) : cœur de la page (src/accesCore.ts : états d'une appli, phrase de la barre,
// filtres, noms, dates, historique) et cœur de la fonction « acces » (supabase/functions/acces/coeur.ts : administrateur
// vérifié avant tout geste, droits d'une autre appli, registre d'un serveur), avec une base et un serveur des comptes factices.
// Personnes et adresses inventées. Les règles de la base elle-même : tools/essai-sql-090/lancer.sh.
//
//   npx jiti tools/test-acces.ts
import assert from 'node:assert/strict'
import { appareil, AUCUN_FILTRE, cleAttendue, de, fusionner, garde, lirePhrase, nbFiltres, nbOuvertes, nomCourt, ouverture, pastilles, phraseJournal, qualite, quand, resume, type Personne } from '../src/accesCore'
import { empreinte, lireReglagesAcces, Refus, traiter, type Outils } from '../supabase/functions/acces/coeur'
import { lireReglages, type Reglages } from '../supabase/functions/compte-nextar/coeur'

let n = 0
const t = async (nom: string, f: () => Promise<void> | void) => {
  await f()
  n++
  console.log(`ok - ${nom}`)
}

// ---------- La page ----------
const P = (x: Partial<Personne>): Personne => ({
  id: 'p1', nom: 'Marc D.', email: 'marc@exemple.test', qualite: null, user_id: 'u', relie: true, moi: false, administrateur: false, cree_le: '2026-12-01', cree_par: null,
  par_acces: true, vue_le: '2026-12-20T10:00:00Z', connexion: 'google', cles: 0, applis: { nextar: { ouvert: false, reglages: {} } }, staffs: [], ...x,
})
const studio = P({ applis: { studio: { ouvert: true, reglages: { niveau: 'modifier', calque: true, equipes: ['U18'] } }, live: { ouvert: false, reglages: {} } } })
const resp = P({ staffs: [{ id: 's_x', nom: 'Staff U18', role: 'responsable', equipes: [] }] })
const admin = P({ administrateur: true, applis: {} })

await t('état d’une appli : ouverte, coupée, jamais réglée ; administrateur : toujours tout', () => {
  assert.equal(ouverture(studio, 'studio'), 'ouvert')
  assert.equal(ouverture(studio, 'live'), 'coupe')
  assert.equal(ouverture(studio, 'training'), 'jamais')
  assert.equal(nbOuvertes(admin), 6)
  assert.equal(resume(studio, 'studio'), 'Modifier · calque de travail · U18')
  assert.match(resume(studio, 'training'), /^Comme avant/)
  assert.match(resume(studio, 'live'), /rien n’est supprimé/)
})
await t('« aucune équipe » n’est jamais lu « toutes »', () => {
  assert.match(resume(P({ applis: { training: { ouvert: true, reglages: { equipes: [] } } } }), 'training'), /Aucune équipe/)
  assert.match(resume(P({ applis: { training: { ouvert: true, reglages: { equipes: null } } } }), 'training'), /Toutes les équipes/)
})
await t('clé attendue : administrateur ou responsable, personne d’autre', () => {
  assert.deepEqual([admin, resp, studio].map(cleAttendue), [true, true, false])
  assert.equal(qualite(resp), 'responsable de Staff U18')
})
await t('phrase : « qui a Studio sans clé d’accès ? »', () => {
  const { filtres, mots } = lirePhrase('qui a Studio sans clé d’accès ?')
  assert.deepEqual(filtres, { ...AUCUN_FILTRE, avec: ['studio'], cle: 'sans' })
  assert.deepEqual(mots, [])
  assert.ok(garde(studio, filtres))
  assert.ok(!garde({ ...studio, cles: 1 }, filtres))
  assert.ok(!garde(resp, filtres))
})
await t('phrase : négations, Google, attente, rôle, noms', () => {
  assert.deepEqual(lirePhrase('ceux qui n’ont pas MyMove').filtres.sans, ['mymove'])
  assert.deepEqual(lirePhrase('nextar live').filtres.avec, ['live'])
  assert.equal(lirePhrase('avec Google').filtres.connexion, 'google')
  assert.ok(lirePhrase('jamais connecté').filtres.attente)
  assert.ok(lirePhrase('en attente').filtres.attente)
  assert.equal(lirePhrase('les responsables').filtres.role, 'responsable')
  assert.deepEqual(lirePhrase('Marc').mots, ['marc'])
  assert.ok(garde(studio, AUCUN_FILTRE, lirePhrase('u18').mots))
  assert.ok(!garde(studio, AUCUN_FILTRE, ['zoé']))
})
await t('filtres : fusion, pastilles qui se retirent', () => {
  const f = fusionner({ ...AUCUN_FILTRE, avec: ['studio'] }, lirePhrase('sans clé').filtres)
  assert.equal(nbFiltres(f), 2)
  assert.deepEqual(pastilles(f).map((x) => x.texte), ['A Studio', 'Sans clé d’accès'])
  assert.deepEqual(pastilles(f).reduce((g, x) => x.retirer(g), f), AUCUN_FILTRE)
})
await t('un nom par compte : prénom + initiale, ou pseudo', () => {
  assert.equal(nomCourt('Marc Dupont'), 'Marc D.')
  assert.equal(nomCourt('marc d'), 'marc D.')
  assert.equal(nomCourt('Marc D.'), 'Marc D.')
  assert.equal(nomCourt('Pivot83'), 'Pivot83')
  assert.equal(de('Achille M.'), 'd’Achille M.')
  assert.equal(de('Marc D.'), 'de Marc D.')
})
await t('dates et appareils en clair', () => {
  const m = new Date(2026, 11, 22, 15).getTime()
  assert.equal(quand(new Date(m - 5000).toISOString(), m), 'à l’instant')
  assert.equal(quand(new Date(m - 86_400_000).toISOString(), m), 'hier')
  assert.equal(quand(new Date(2026, 9, 12, 9).toISOString(), m), 'le 12/10')
  assert.equal(appareil('Mozilla/5.0 (Linux; Android 15) Chrome/131 Mobile Safari/537.36'), 'Téléphone Android · Chrome')
  assert.equal(appareil('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1) Version/18 Safari/604'), 'iPhone · Safari')
  assert.equal(appareil(null), 'Appareil')
})
await t('historique en français', () => {
  const j = (action: string, changements: Record<string, unknown> | null) => phraseJournal({ le: '', qui: '', action, resume: '', changements })
  assert.equal(j('studio : coupé', { studio: [{ ouvert: true, niveau: 'modifier' }, { ouvert: false, niveau: 'modifier' }] }), 'Studio : ouvert, modifier → coupé')
  assert.equal(j('staff', { 'Staff U18': [null, 'sequenceur'] }), 'Staff U18 : séquenceur')
  assert.equal(j('staff', { 'Staff U18': ['lecteur', null] }), 'Staff U18 : lecteur → retiré')
  assert.equal(j('nextar : ouvert', { role: [null, 'preparateur'] }), 'Nextar : encadrant')
  assert.equal(j('accès rétabli', null), 'Accès rétabli')
})

// ---------- La fonction ----------
const b64 = (o: Uint8Array | string) => Buffer.from(typeof o === 'string' ? new TextEncoder().encode(o) : o).toString('base64url')
const ISS = 'https://comptes.exemple.test/auth/v1'
const CLIENT = '0b7e4c1a-2f3d-4e5f-8a9b-0c1d2e3f4a5b'
const TRAINING = 'ed3a5d43-0000-4000-8000-000000000001'
const INCONNU = 'ed3a5d43-0000-4000-8000-00000000000f'
const SUB = '11111111-2222-4333-8444-555555555555'
const PERS = '99999999-2222-4333-8444-555555555555'
const M = 1_797_525_000
const k = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
const pub = await crypto.subtle.exportKey('jwk', k.publicKey)
async function jeton(x: Record<string, unknown> = {}) {
  const d = `${b64(JSON.stringify({ alg: 'ES256', kid: 'a' }))}.${b64(JSON.stringify({ iss: ISS, sub: SUB, aud: 'authenticated', role: 'authenticated', exp: M + 600, email: 'marc@exemple.test', client_id: TRAINING, ...x }))}`
  return `${d}.${b64(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, new TextEncoder().encode(d))))}`
}
const CLE = 'cle-du-serveur-de-studio-au-hasard-0123456789'
const env: Record<string, string> = {
  CLUB_COMPTE_JWKS: JSON.stringify({ keys: [{ ...pub, kid: 'a' }] }),
  CLUB_COMPTE_ISS: ISS,
  CLUB_COMPTE_CLIENT_ID: CLIENT,
  CLUB_COMPTE_PREUVE_URL: 'http://comptes:8000/rest/v1',
  CLUB_COMPTE_APIKEY: 'cle.publique-anon_du-serveur-des-comptes',
  ACCES_COMPTES_CLE: 'cle-de-gestion-des-comptes-au-hasard-0123',
  ACCES_CLIENTS: `training=${TRAINING}, autre=${INCONNU}, studio=pas-un-uuid`,
  ACCES_CLES: `studio=${await empreinte(CLE)};live=trop-court`,
}
const base = lireReglages((c) => env[c]) as Reglages
const R = lireReglagesAcces((c) => env[c], base)

type Appel = [string, string, Record<string, unknown>]
function outils(x: { admin?: boolean; cible?: Record<string, unknown>; preuve?: string; comptes?: Record<string, unknown> | null; service?: (f: string) => unknown } = {}) {
  const appels: Appel[] = []
  const o: Outils = {
    async admin(f, a) {
      appels.push(['admin', f, a])
      if (x.admin === false) throw new Refus('reserve', 'Réservé à l’administrateur du club')
      if (f === 'hb_acces_verifier') return { nom: a.p_nom, email: a.p_email }
      if (f === 'hb_acces_creer') return PERS
      if (f === 'hb_acces_renommer') return { nom: a.p_nom, sub: SUB }
      return { id: PERS }
    },
    async service(f, a) {
      appels.push(['service', f, a])
      if (x.service) {
        const v = x.service(f)
        if (v !== undefined) return v
      }
      if (f === 'hb_acces_cible') return { sub: SUB, nom: 'Marc D.', email: 'marc@exemple.test', administrateur: false, ...x.cible }
      return { regle: false }
    },
    async comptes(r, action, p) {
      assert.equal(r.cle, env.ACCES_COMPTES_CLE)
      appels.push(['comptes', action, p])
      return x.comptes === undefined ? { sub: SUB, neuf: true, existe: true } : x.comptes
    },
    prouver: async () => ({ sub: SUB, preuve: (x.preuve ?? 'google') as 'google' }),
  }
  return { o, appels, noms: () => appels.map((a) => `${a[0]}:${a[1]}`) }
}
const QUI = { cle: '', session: true }
const go = (corps: unknown, o: Outils, qui = QUI, r = R, b: Reglages | null = base) => traiter(corps, qui, b, r, o, M)

await t('réglages : seulement les applis connues et les bonnes formes', () => {
  assert.deepEqual(R.clients, { training: [TRAINING] })
  assert.deepEqual(Object.keys(R.cles), ['studio'])
  assert.equal(lireReglagesAcces((c) => (c === 'ACCES_COMPTES_CLE' ? 'courte' : env[c]), base).comptes, null)
})
await t('sans session, ou pas administrateur : rien n’est lu ni fait au serveur des comptes', async () => {
  for (const action of ['creer', 'relier', 'etat', 'nommer', 'deconnecter', 'retablir', 'annuler']) {
    const a = outils()
    assert.equal((await go({ action, personne: PERS }, a.o, { cle: '', session: false })).status, 401)
    assert.equal(a.appels.length, 0)
    const b = outils({ admin: false })
    assert.equal((await go({ action, personne: PERS, nom: 'X', email: 'x@exemple.test' }, b.o)).status, 403)
    assert.deepEqual(b.noms().filter((x) => !x.startsWith('admin:')), [], action)
  }
})
await t('créer : vérifié, fiche, compte ouvert, relié', async () => {
  const a = outils()
  const r = await go({ action: 'creer', nom: 'Achille M.', email: 'achille@exemple.test' }, a.o)
  assert.deepEqual(r.body, { personne: PERS, relie: true })
  assert.deepEqual(a.noms(), ['admin:hb_acces_verifier', 'admin:hb_acces_creer', 'comptes:ouvrir', 'service:hb_acces_relier'])
})
await t('créer : serveur des comptes muet → fiche gardée, à relier', async () => {
  const r = await go({ action: 'creer', nom: 'Achille M.', email: 'achille@exemple.test' }, outils({ comptes: null }).o)
  assert.deepEqual(r.body, { personne: PERS, relie: false })
})
await t('créer : gestion des comptes pas réglée → 503, aucune fiche', async () => {
  const a = outils()
  assert.equal((await go({ action: 'creer', nom: 'A', email: 'a@exemple.test' }, a.o, QUI, { ...R, comptes: null })).status, 503)
  assert.ok(!a.noms().includes('admin:hb_acces_creer'))
})
await t('rétablir : refusé par la base (administrateur) → le serveur des comptes n’est pas touché', async () => {
  const a = outils()
  const admin0 = a.o.admin
  a.o.admin = async (f, x) => {
    if (f === 'hb_acces_retablir') throw new Refus('administrateur', 'non')
    return admin0(f, x)
  }
  assert.equal((await go({ action: 'retablir', personne: PERS }, a.o)).status, 409)
  assert.ok(!a.noms().some((x) => x.startsWith('comptes:')))
  const b = outils()
  assert.equal((await go({ action: 'retablir', personne: PERS }, b.o)).status, 200)
  assert.deepEqual(b.noms().slice(-2), ['admin:hb_acces_retablir', 'comptes:retablir'])
})
await t('droits : jeton d’une appli → cette appli seulement', async () => {
  const a = outils()
  assert.deepEqual((await go({ action: 'droits', appli: 'training', jeton: await jeton() }, a.o, { cle: '', session: false })).body, { regle: false })
  assert.deepEqual(a.appels[0], ['service', 'hb_acces_droits', { p_sub: SUB, p_email: 'marc@exemple.test', p_preuve: true, p_appli: 'training' }])
  for (const [appli, x] of [['studio', {}], ['training', { client_id: INCONNU }], ['training', { exp: M - 1 }], ['training', { iss: 'https://autre.exemple.test' }]] as const) {
    const b = outils()
    assert.equal((await go({ action: 'droits', appli, jeton: await jeton(x) }, b.o)).status, 401)
    assert.equal(b.appels.length, 0)
  }
  const faux = (await jeton()).slice(0, -8) + 'AAAAAAAA'
  assert.equal((await go({ action: 'droits', appli: 'training', jeton: faux }, outils().o)).status, 401)
})
await t('droits : mot de passe ou preuve d’un autre compte → boîte mail non prouvée', async () => {
  const a = outils({ preuve: 'mot_de_passe' })
  await go({ action: 'droits', appli: 'training', jeton: await jeton() }, a.o)
  assert.equal(a.appels[0][2].p_preuve, false)
})
await t('registre : la clé de l’appli, et d’elle seule', async () => {
  const lu = { service: () => ({ appli: 'studio', personnes: [] }) }
  const q = (cle: string) => ({ cle, session: false })
  assert.equal((await go({ action: 'registre', appli: 'studio' }, outils(lu).o, q(CLE))).status, 200)
  assert.equal((await go({ action: 'registre', appli: 'studio' }, outils(lu).o, q(CLE + 'x'))).status, 401)
  assert.equal((await go({ action: 'registre', appli: 'studio' }, outils(lu).o, q(''))).status, 401)
  assert.equal((await go({ action: 'registre', appli: 'training' }, outils(lu).o, q(CLE))).status, 503)
  assert.equal((await go({ action: 'registre', appli: 'autre' }, outils(lu).o, q(CLE))).status, 400)
})
await t('demandes illisibles', async () => {
  for (const c of [null, 'x', {}, { action: 'etat' }, { action: 'etat', personne: 'x' }, { action: 'inconnue', personne: PERS }, { action: 'droits' }])
    assert.equal((await go(c, outils().o)).status, 400)
})
console.log(`${n} essais passés`)
