/*
 * APPLIS DE LA SUITE NEXTAR et décisions de la « porte unique » du compte Nextar (maquette 59). Cœur pur : ni React, ni
 * navigateur, ni réseau (test : npx jiti tools/test-applis-nextar.ts). Le contrat côté appli cliente est dans l'en-tête de
 * partage/compte-nextar/porte.js.
 *
 * Une appli de la suite qui a sa propre adresse (Training d'abord) n'a plus d'écran de connexion : elle envoie la personne
 * au serveur des comptes, qui la renvoie ici sur /oauth/consent?authorization_id=… . Pour une appli DE LA SUITE, l'appli
 * Nextar approuve toute seule et renvoie aussitôt la personne (src/components/PorteNextar.tsx, appelée tôt par AuthGate).
 * Pour tout autre client (Claude, client inconnu) rien ne change : l'écran « Autoriser … ? » (src/pages/OAuthConsent.tsx).
 *
 * La liste des applis de la suite vient de la construction : VITE_APPLIS_NEXTAR = « slug|client_id|adresse » séparés par
 * « ; ». Variable absente : liste vide, donc le comportement d'avant partout. Une appli n'est « de la suite » que si son
 * identifiant de client (donné par le serveur des comptes à son inscription) est dans cette liste : un client qui s'inscrit
 * tout seul reçoit un AUTRE identifiant, et passe donc toujours par l'écran d'autorisation.
 */

/** Applis connues de la suite, par slug : nom affiché, couleur de la charte (pastille), lettre de la pastille. */
export const APPLIS_CONNUES: Readonly<Record<string, { nom: string; couleur: string; lettre: string }>> = {
  training: { nom: 'Training', couleur: '#0E8C4E', lettre: 'T' }, // vert
  studio: { nom: 'Studio', couleur: '#4A2ED6', lettre: 'S' }, // violet
  matchs: { nom: 'Mes matchs', couleur: '#4A2ED6', lettre: 'M' }, // violet (famille Studio)
  live: { nom: 'LIVE', couleur: '#CC1D3B', lettre: 'L' }, // rouge
  partners: { nom: 'Partners', couleur: '#0E9AA7', lettre: 'P' }, // sarcelle
  mymove: { nom: 'MyMove', couleur: '#F07A00', lettre: 'M' }, // orange
  // La vraie base hand (pile club, son propre serveur des comptes) : entre par la porte depuis le 17/12 (src/compteClub.ts).
  hand: { nom: 'Nextar Hand', couleur: '#4CC3F5', lettre: 'N' }, // bleu ciel
}

/** Une appli de la suite inscrite sur le serveur des comptes. */
export type AppliNextar = {
  slug: string
  /** Identifiant du client OAuth (UUID) sur le serveur des comptes. */
  clientId: string
  /** Adresse d'accueil de l'appli (celle de la configuration : la seule vers laquelle « changer de compte » renvoie). */
  adresse: string
  nom: string
  couleur: string
  lettre: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]'])

const url = (adresse: unknown): URL | null => {
  try {
    return new URL(String(adresse ?? ''))
  } catch {
    return null
  }
}

/**
 * Adresse acceptable pour renvoyer quelqu'un vers une appli de la suite : https, ou http sur la machine elle-même
 * (localhost, 127.0.0.1 : développement). Jamais d'identifiants dans l'adresse, jamais un autre schéma.
 */
export function adresseRetourAcceptable(adresse: unknown): boolean {
  const u = url(adresse)
  if (!u || u.username || u.password) return false
  return u.protocol === 'https:' || (u.protocol === 'http:' && LOCAL.has(u.hostname))
}

/**
 * Renvoi vers un client OAuth quelconque (écran d'autorisation, client déjà autorisé) : une adresse web, ou le schéma propre
 * d'une appli installée ; jamais javascript:, data: ou vbscript:.
 */
export const adresseSure = (u: string): boolean =>
  /^https?:\/\//i.test(u) || (/^[a-z][a-z0-9+.-]*:\/\/[^/]/i.test(u) && !/^(javascript|data|vbscript):/i.test(u))

/** Deux adresses de la même origine (schéma, hôte, port) ? */
const memeOrigine = (a: unknown, b: unknown) => {
  const ua = url(a)
  const ub = url(b)
  return !!ua && !!ub && ua.origin !== 'null' && ua.origin === ub.origin
}

/**
 * Lit VITE_APPLIS_NEXTAR. Entrée gardée : slug connu (APPLIS_CONNUES), client_id en UUID, adresse acceptable. Toute autre
 * entrée est ignorée, comme un identifiant de client déjà vu (la première entrée compte). Un même slug peut revenir avec un
 * autre client (par exemple l'appli en ligne puis celle du développement) : son adresse est alors celle de sa première entrée.
 */
export function lireApplis(texte: unknown): AppliNextar[] {
  const applis: AppliNextar[] = []
  for (const entree of String(texte ?? '').split(';')) {
    const morceaux = entree.split('|').map((m) => m.trim())
    if (morceaux.length !== 3) continue
    const slug = morceaux[0].toLowerCase()
    const clientId = morceaux[1].toLowerCase()
    const connue = Object.hasOwn(APPLIS_CONNUES, slug) ? APPLIS_CONNUES[slug] : null
    if (!connue || !UUID.test(clientId) || !adresseRetourAcceptable(morceaux[2])) continue
    if (applis.some((a) => a.clientId === clientId)) continue
    applis.push({ slug, clientId, adresse: url(morceaux[2])!.href, ...connue })
  }
  return applis
}

/** Variable de construction VITE_APPLIS_NEXTAR ; sous les tests (jiti) : rien. */
const envApplis = (): unknown => {
  try {
    return import.meta.env?.VITE_APPLIS_NEXTAR
  } catch {
    return undefined
  }
}

let lues: AppliNextar[] | null = null
/** Les applis de la suite de cette construction (lues une fois). */
export const applisNextar = (): AppliNextar[] => (lues ??= lireApplis(envApplis()))

/** L'appli de la suite inscrite sous cet identifiant de client ; null : ce client n'est pas de la suite. */
export function appliParClient(clientId: unknown, applis: AppliNextar[] = applisNextar()): AppliNextar | null {
  const id = String(clientId ?? '').trim().toLowerCase()
  return (id && applis.find((a) => a.clientId === id)) || null
}

/** L'appli de la suite de ce slug (sa première entrée) ; null : slug inconnu ou appli absente de la configuration. */
export function appliParSlug(slug: unknown, applis: AppliNextar[] = applisNextar()): AppliNextar | null {
  const s = String(slug ?? '').trim().toLowerCase()
  return (s && applis.find((a) => a.slug === s)) || null
}

// ---------------------------------------------------------------------------------------------------------------------
// Passage : /oauth/consent?authorization_id=…
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Ce que le serveur des comptes répond à la lecture d'une demande (supabase-js, auth.oauth.getAuthorizationDetails) : la
 * demande à approuver (authorization_id, redirect_uri, client.id…), ou, si ce client est déjà autorisé pour ce compte, le
 * seul renvoi (redirect_url).
 */
export type DemandeLue = {
  authorization_id?: string
  redirect_uri?: string
  redirect_url?: string
  client?: { id?: string; name?: string } | null
} | null | undefined

export type DecisionPassage =
  /** Appli de la suite déjà autorisée pour ce compte : renvoi direct. */
  | { k: 'renvoi'; url: string }
  /** Appli de la suite : approuver tout seul, puis renvoyer. */
  | { k: 'approuver'; appli: AppliNextar }
  /** Tout le reste (Claude, client inconnu, adresse douteuse) : le parcours habituel, écran « Autoriser … ? ». */
  | { k: 'laisser' }

/** Que faire d'une demande lue ? Dans le doute : « laisser » (rien ne change par rapport à l'écran d'autorisation). */
export function decisionPassage(demande: DemandeLue, applis: AppliNextar[] = applisNextar()): DecisionPassage {
  if (!demande || typeof demande !== 'object') return { k: 'laisser' }
  if (!demande.authorization_id) {
    // Déjà autorisé : le serveur ne dit plus quel client c'est. Seul un renvoi vers l'adresse d'une appli de la suite part
    // d'ici ; tout autre (Claude…) est laissé au parcours habituel, APRÈS les contrôles de l'appli (rôle, charte), comme avant.
    const renvoi = demande.redirect_url
    return typeof renvoi === 'string' && adresseRetourAcceptable(renvoi) && applis.some((a) => memeOrigine(renvoi, a.adresse)) ? { k: 'renvoi', url: renvoi } : { k: 'laisser' }
  }
  const appli = appliParClient(demande.client?.id, applis)
  return appli && adresseRetourAcceptable(demande.redirect_uri) ? { k: 'approuver', appli } : { k: 'laisser' }
}

/**
 * Le renvoi reçu après l'approbation d'une appli de la suite est-il celui attendu ? Adresse acceptable, et de la même
 * origine que l'adresse de retour annoncée par la demande.
 */
export const renvoiAttendu = (renvoi: unknown, retourDemande: unknown): boolean => adresseRetourAcceptable(renvoi) && memeOrigine(renvoi, retourDemande)

// ---------------------------------------------------------------------------------------------------------------------
// Changer de compte : /compte/changer?vers=<slug>
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Où aller après « changer de compte » ? L'adresse CONFIGURÉE de l'appli de ce slug ; null : l'accueil de Nextar. Rien
 * d'autre que le slug n'est lu dans l'adresse : aucune adresse de retour ne vient de l'URL (pas de redirection ouverte).
 */
export const adresseApresChangement = (vers: unknown, applis: AppliNextar[] = applisNextar()): string | null => appliParSlug(vers, applis)?.adresse ?? null

// ---------------------------------------------------------------------------------------------------------------------
// Ce que la porte doit faire, d'après l'adresse ouverte et ce qui a été gardé avant la connexion
// ---------------------------------------------------------------------------------------------------------------------

/** Ce que l'adresse demande à la porte. */
export type DemandePorte = { genre: 'passage'; id: string } | { genre: 'changer'; vers: string }

/** Lit l'adresse de l'appli (chemin SANS la base du site, comme le donne le routeur ; paramètres). */
export function lireDemandePorte(chemin: string, parametres: string): DemandePorte | null {
  const c = chemin.replace(/\/+$/, '') || '/'
  const q = new URLSearchParams(parametres)
  if (c === '/oauth/consent') {
    const id = (q.get('authorization_id') ?? '').trim()
    return id ? { genre: 'passage', id } : null
  }
  if (c === '/compte/changer') {
    const vers = (q.get('vers') ?? '').trim().toLowerCase()
    return { genre: 'changer', vers: /^[a-z0-9-]{1,32}$/.test(vers) ? vers : '' }
  }
  return null
}

/** Adresse (dans l'appli) de la page de passage d'une demande. */
export const cheminPassage = (id: string) => `/oauth/consent?authorization_id=${encodeURIComponent(id)}`

/** Durée de vie de ce qui est gardé le temps de se connecter (ms). */
export const DUREE_ATTENTE_MS = 15 * 60_000

/** Demande gardée le temps de la connexion (aller-retour chez Google ou Apple, rechargement après la déconnexion). */
export type AttentePorte = DemandePorte & { a: number }

/** Relit une attente gardée (texte JSON) ; null : absente, illisible ou trop vieille. */
export function lireAttente(texte: string | null | undefined, maintenant: number): AttentePorte | null {
  let v: unknown
  try {
    v = JSON.parse(texte ?? 'null')
  } catch {
    return null
  }
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (typeof o.a !== 'number' || maintenant - o.a > DUREE_ATTENTE_MS || maintenant < o.a - 60_000) return null
  if (o.genre === 'passage' && typeof o.id === 'string' && o.id) return { genre: 'passage', id: o.id, a: o.a }
  if (o.genre === 'changer' && typeof o.vers === 'string') return { genre: 'changer', vers: o.vers, a: o.a }
  return null
}

export type ActionPorte =
  /** Lire la demande, puis renvoyer, approuver ou laisser au parcours habituel. */
  | { k: 'passage'; id: string }
  /** Connexion finie ailleurs que sur la page de passage (retour de Google…) : y revenir. */
  | { k: 'reprendre'; chemin: string }
  /** Déconnecter cet appareil du compte en cours, puis montrer la connexion. */
  | { k: 'changer'; vers: string }
  /** Nouveau compte connecté après « changer de compte » : ouvrir l'appli demandée, ou l'accueil de Nextar. */
  | { k: 'arrivee'; vers: string }

/**
 * Ce que la porte fait pour un compte CONNECTÉ. `demande` : l'adresse ouverte ; `attente` : ce qui a été gardé avant la
 * connexion ; `laisse` : identifiant de la demande déjà remise au parcours habituel (Claude, client inconnu). null : rien,
 * l'appli continue comme d'habitude.
 */
export function actionPorte({ demande, attente, laisse = '' }: { demande: DemandePorte | null; attente: AttentePorte | null; laisse?: string }): ActionPorte | null {
  if (demande?.genre === 'passage') return demande.id === laisse ? null : { k: 'passage', id: demande.id }
  if (demande?.genre === 'changer') {
    // Déjà passé par l'écran de connexion pour ce changement : on arrive, on ne déconnecte pas une seconde fois.
    if (attente?.genre === 'changer') return { k: 'arrivee', vers: attente.vers }
    return { k: 'changer', vers: demande.vers }
  }
  if (attente?.genre === 'passage') return attente.id === laisse ? null : { k: 'reprendre', chemin: cheminPassage(attente.id) }
  if (attente?.genre === 'changer') return { k: 'arrivee', vers: attente.vers }
  return null
}

/** Phrase ajoutée à l'écran de connexion quand la personne vient d'une autre appli de la suite ; '' : rien. */
export function ligneConnexion(demande: DemandePorte | AttentePorte | null, applis: AppliNextar[] = applisNextar()): string {
  if (!demande) return ''
  if (demande.genre === 'passage') return 'Connecte-toi une fois : ton compte Nextar ouvre aussi tes autres applis.'
  const appli = appliParSlug(demande.vers, applis)
  return appli ? `Connecte-toi avec le compte à utiliser : on t’ouvre ${appli.nom} juste après.` : 'Connecte-toi avec le compte à utiliser.'
}

/** « Prénom N. » à partir du nom du compte (« Prénom Nom ») ; un seul mot : tel quel. */
export function prenomInitiale(nom: string | null | undefined): string {
  const mots = String(nom ?? '').trim().split(/\s+/).filter(Boolean)
  if (mots.length < 2) return mots[0] ?? ''
  return `${mots[0]} ${mots[mots.length - 1][0].toLocaleUpperCase('fr')}.`
}
