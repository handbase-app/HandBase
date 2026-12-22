import { ErreurAcces, type SourceAcces } from './acces'
import { APPLIS, type Appareil, type Appli, type CompteNextar, type DemandeStaff, type EtatAppli, type LigneJournal, type Personne, type Reglages, type RoleStaff, type Staff } from './accesCore'

/*
 * Page « Accès », version d'essai SANS SERVEUR (VITE_TRIAL) : personnes et staffs inventés, en mémoire, qui répondent comme les
 * fonctions de supabase/090 et de supabase/functions/acces. Adresses en exemple.test. Rechargée : tout revient au départ.
 * « ?acces=responsable » dans l'adresse d'ouverture : la page vue par un responsable de staff ; « ?acces=sans-comptes » : le
 * serveur des comptes pas encore réglé.
 */

const JOUR = 86_400_000
const ilya = (jours: number, h = 0) => new Date(Date.now() - jours * JOUR - h * 3_600_000).toISOString()
const ID = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`

type Fiche = Omit<Personne, 'staffs'>
const TEL = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile Safari/604.1'
const PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'

const o = (reglages: Reglages = {}): EtatAppli => ({ ouvert: true, reglages })
const c = (reglages: Reglages = {}): EtatAppli => ({ ouvert: false, reglages })

function fiche(n: number, nom: string, qualite: string | null, x: Partial<Fiche>): Fiche {
  return {
    id: ID(n),
    nom,
    email: `${nom.split(' ')[0].toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}@exemple.test`,
    qualite,
    user_id: `u${n}`,
    relie: true,
    moi: false,
    administrateur: false,
    cree_le: ilya(60),
    cree_par: 'Camille R.',
    par_acces: true,
    vue_le: ilya(1),
    connexion: 'google',
    cles: 0,
    applis: { nextar: c() },
    ...x,
  }
}

export function creerEssai(): SourceAcces {
  const mode = new URLSearchParams(window.location.search).get('acces') ?? ''
  const responsable = mode === 'responsable'
  const sansComptes = mode === 'sans-comptes'
  const equipes = ['N1 Club Fictif', 'U15 Club Fictif', 'U18 Club Fictif']
  const U18 = 'U18 Club Fictif'
  const staffs: Staff[] = [
    { id: 's_essaiu18', nom: 'Staff U18', equipes: [U18] },
    { id: 's_essain1', nom: 'Staff N1', equipes: ['N1 Club Fictif'] },
  ]
  const membres: { staff: string; personne: string; role: RoleStaff }[] = [
    { staff: 's_essaiu18', personne: ID(2), role: 'responsable' },
    { staff: 's_essaiu18', personne: ID(4), role: 'sequenceur' },
    { staff: 's_essaiu18', personne: ID(5), role: 'lecteur' },
    { staff: 's_essain1', personne: ID(3), role: 'responsable' },
    { staff: 's_essain1', personne: ID(4), role: 'lecteur' },
  ]
  const tout = Object.fromEntries(APPLIS.map((a) => [a, o()])) as Record<Appli, EtatAppli>
  let personnes: Fiche[] = [
    fiche(1, 'Camille R.', null, { administrateur: true, moi: true, applis: { nextar: { ouvert: true, reglages: { role: 'admin', equipes: null } } }, cles: 2, vue_le: ilya(0) }),
    fiche(2, 'Marc D.', 'Entraîneur U18', {
      cles: 1,
      applis: { ...tout, nextar: o({ role: 'preparateur', equipes: [U18] }), studio: o({ niveau: 'modifier', calque: true, equipes: [U18] }), mymove: o({ role: 'staff', equipes: [U18] }), training: o({ equipes: [U18] }), partenaires: c() },
    }),
    fiche(3, 'Yann P.', 'Entraîneur N1', { applis: { nextar: o({ role: 'preparateur', equipes: ['N1 Club Fictif'] }), studio: o({ niveau: 'modifier', calque: true, equipes: null }) }, vue_le: ilya(3) }),
    fiche(4, 'Nina S.', 'Analyste vidéo', { connexion: 'code', applis: { nextar: c({ role: 'observateur' }), studio: o({ niveau: 'modifier', calque: true, equipes: null }) }, vue_le: ilya(0, 3) }),
    fiche(5, 'Léa C.', 'Entraîneuse U15', { applis: { nextar: o({ role: 'preparateur', equipes: null }), studio: o({ niveau: 'regarder', calque: true, equipes: [U18, 'U15 Club Fictif'] }), training: o({ equipes: ['U15 Club Fictif'] }) }, vue_le: ilya(8) }),
    fiche(6, 'Ambroise F.', 'Filmeur', { user_id: null, connexion: 'code', applis: { nextar: c(), live: o(), studio: c({ niveau: 'regarder', calque: true, equipes: null }) }, vue_le: ilya(20) }),
    fiche(7, 'Victorin V.', 'Joueur U18', { user_id: null, applis: { nextar: c(), mymove: o({ role: 'joueur', equipes: [U18] }) } }),
    fiche(8, 'Arno G.', 'Joueur U18', { user_id: null, connexion: 'code', applis: { nextar: c(), mymove: o({ role: 'joueur', equipes: [U18] }) }, vue_le: ilya(2) }),
    fiche(9, 'Gaspard T.', 'Partenaires', { user_id: null, applis: { nextar: c(), partenaires: o() }, vue_le: ilya(5) }),
    fiche(10, 'Zoé Martinet-Lagrange', null, { cree_par: null, par_acces: false, relie: false, connexion: null, cles: null, applis: { nextar: o({ role: 'observateur', equipes: null }) }, vue_le: ilya(40) }),
  ]
  let demandes: (DemandeStaff & { traitee?: boolean })[] = [
    { id: 'd1', nom: 'Achille M.', email: 'achille@exemple.test', role: 'sequenceur', staff_id: 's_essaiu18', staff: 'Staff U18', par: 'Marc D.', le: ilya(1) },
  ]
  let journal: (LigneJournal & { id: string })[] = [
    { id: ID(2), le: ilya(4), qui: 'Camille R.', action: 'studio : réglé', resume: 'Marc D.', changements: { studio: [{ ouvert: true, niveau: 'regarder', equipes: [U18] }, { ouvert: true, niveau: 'modifier', equipes: [U18] }] } },
    { id: ID(4), le: ilya(6), qui: 'Marc D.', action: 'staff', resume: 'Nina S.', changements: { 'Staff U18': [null, 'sequenceur'] } },
  ]
  let appareils: Record<string, Appareil[]> = {
    [ID(1)]: [{ id: 'a1', agent: PC, vu_le: ilya(0), ici: true }, { id: 'a2', agent: IPHONE, vu_le: ilya(1) }],
    [ID(2)]: [{ id: 'b1', agent: TEL, vu_le: ilya(1) }, { id: 'b2', agent: PC, vu_le: ilya(4) }],
  }
  const cles: Record<string, CompteNextar['cles']> = {
    [ID(1)]: [{ id: 'k1', nom: 'iPhone', cree_le: ilya(30), vue_le: ilya(1) }, { id: 'k2', nom: 'Ordinateur du bureau', cree_le: ilya(28), vue_le: null }],
    [ID(2)]: [{ id: 'k3', nom: 'Téléphone de Marc', cree_le: ilya(12), vue_le: ilya(1) }],
  }
  const moi = responsable ? ID(2) : ID(1)

  const vue = (p: Fiche): Personne => ({
    ...p,
    moi: p.id === moi,
    staffs: membres.filter((m) => m.personne === p.id).map((m) => ({ ...staffs.find((s) => s.id === m.staff)!, role: m.role })),
  })
  const trouver = (id: unknown) => {
    const p = personnes.find((x) => x.id === id)
    if (!p) throw new ErreurAcces('introuvable', 'Personne introuvable')
    return p
  }
  const noter = (id: string, action: string, resume: string, changements: LigneJournal['changements'] = null) =>
    (journal = [{ id, le: new Date().toISOString(), qui: responsable ? 'Marc D.' : 'Camille R.', action, resume, changements }, ...journal])
  const nomPris = (nom: string, sauf?: string) => {
    if (personnes.some((p) => p.id !== sauf && p.nom.toLowerCase() === nom.toLowerCase()))
      throw new ErreurAcces('nom_pris', 'Ce nom est déjà pris : ajoute une lettre, ou choisis un pseudo')
  }
  const poserRole = (staff: string, personne: string, role: RoleStaff | null) => {
    const i = membres.findIndex((m) => m.staff === staff && m.personne === personne)
    const avant = i >= 0 ? membres[i].role : null
    if (i >= 0) membres.splice(i, 1)
    if (role) membres.push({ staff, personne, role })
    noter(personne, 'staff', trouver(personne).nom, { [staffs.find((s) => s.id === staff)!.nom]: [avant, role] })
  }

  const rpcs: Record<string, (a: Record<string, unknown>) => unknown> = {
    hb_acces_moi: () => ({ admin: !responsable, responsable }),
    hb_acces_liste: () => ({ personnes: personnes.map(vue), staffs: [...staffs], equipes, demandes: demandes.filter((d) => !d.traitee) }),
    hb_acces_fiche: (a) => vue(trouver(a.p_personne)),
    hb_acces_journal: (a) => journal.filter((j) => !a.p_personne || j.id === a.p_personne),
    hb_acces_regler(a) {
      const p = trouver(a.p_personne)
      const appli = a.p_appli as Appli
      if (p.administrateur) throw new ErreurAcces('administrateur', 'Un administrateur du club garde toutes ses applis')
      const avant = p.applis[appli]
      const defaut: Reglages =
        appli === 'studio' ? { niveau: 'regarder', calque: true, equipes: null } : appli === 'mymove' ? { role: 'joueur', equipes: [] } : appli === 'training' ? { equipes: null } : appli === 'nextar' ? { role: 'observateur', equipes: null } : {}
      const reglages = { ...defaut, ...Object.fromEntries(Object.entries(avant?.reglages ?? {}).filter(([, v]) => v !== undefined)), ...((a.p_reglages as Reglages | null) ?? {}) }
      p.applis = { ...p.applis, [appli]: { ouvert: a.p_ouvert as boolean, reglages } }
      if (appli === 'nextar' && a.p_ouvert && !p.user_id) p.user_id = `u-${p.id}`
      noter(p.id, `${appli} : ${avant?.ouvert === a.p_ouvert ? 'réglé' : a.p_ouvert ? 'ouvert' : 'coupé'}`, p.nom, { [appli]: [avant ? { ouvert: avant.ouvert, ...avant.reglages } : null, { ouvert: a.p_ouvert, ...reglages }] })
      return vue(p)
    },
    hb_acces_appareils: (a) => (appareils[a.p_personne as string] ?? []).slice(0, 1),
    hb_staff_poser(a) {
      const s = staffs.find((x) => x.id === a.p_staff)
      if (s) Object.assign(s, { nom: a.p_nom, equipes: a.p_equipes })
      else staffs.push({ id: `s_essai${Date.now()}`, nom: a.p_nom as string, equipes: a.p_equipes as string[] })
      return s?.id ?? staffs[staffs.length - 1].id
    },
    hb_staff_role: (a) => poserRole(a.p_staff as string, a.p_personne as string, a.p_role as RoleStaff | null),
    hb_staff_ajouter(a) {
      const p = personnes.find((x) => x.email === String(a.p_email).trim().toLowerCase())
      if (!p) return { statut: 'inconnu' }
      if (membres.some((m) => m.staff === a.p_staff && m.personne === p.id)) return { statut: 'deja', nom: p.nom }
      poserRole(a.p_staff as string, p.id, a.p_role as RoleStaff)
      return { statut: 'ajoute', nom: p.nom }
    },
    hb_staff_demander(a) {
      demandes = [...demandes, { id: `d${Date.now()}`, nom: a.p_nom as string, email: a.p_email as string, role: a.p_role as RoleStaff, staff_id: a.p_staff as string, staff: staffs.find((s) => s.id === a.p_staff)!.nom, par: 'Marc D.', le: new Date().toISOString() }]
      return 'd'
    },
    hb_staff_demande_traiter(a) {
      const d = demandes.find((x) => x.id === a.p_id)!
      const p = personnes.find((x) => x.email === d.email)
      if (a.p_accepter && !p) throw new ErreurAcces('pas_de_compte', 'Crée d’abord son compte')
      if (a.p_accepter) poserRole(d.staff_id, p!.id, d.role)
      d.traitee = true
    },
    hb_staff_mes: () =>
      staffs
        .filter((s) => !responsable || membres.some((m) => m.staff === s.id && m.personne === moi && m.role === 'responsable'))
        .map((s) => ({
          ...s,
          membres: membres
            .filter((m) => m.staff === s.id)
            .sort((x, y) => ['responsable', 'sequenceur', 'lecteur'].indexOf(x.role) - ['responsable', 'sequenceur', 'lecteur'].indexOf(y.role))
            .map((m) => {
              const p = trouver(m.personne)
              return { id: p.id, nom: p.nom, qualite: p.qualite, role: m.role, moi: p.id === moi, studio: p.administrateur || p.applis.studio?.ouvert ? 'ouvert' : p.applis.studio ? 'coupe' : 'jamais' }
            }),
          demandes: demandes.filter((d) => d.staff_id === s.id && !d.traitee).map(({ id, nom, role, le }) => ({ id, nom, role, le })),
        })),
  }

  return {
    async rpc(f, a = {}) {
      await new Promise((r) => setTimeout(r, 120))
      const g = rpcs[f]
      if (!g) throw new ErreurAcces('absente', `Essai : ${f}`)
      return structuredClone(g(a) ?? null)
    },
    async fonction(corps) {
      await new Promise((r) => setTimeout(r, 250))
      if (sansComptes) throw new ErreurAcces('non_configure', 'La gestion des comptes Nextar n’est pas encore réglée sur ce serveur.')
      const id = corps.personne as string
      switch (corps.action) {
        case 'creer': {
          const email = String(corps.email).trim().toLowerCase()
          const deja = personnes.find((p) => p.email === email)
          if (deja) throw new ErreurAcces('existe', 'Cette personne est déjà dans la liste', deja.id)
          nomPris(String(corps.nom))
          const p = fiche(20 + personnes.length, String(corps.nom), (corps.qualite as string) || null, { email, user_id: null, vue_le: null, connexion: null, cree_le: new Date().toISOString() })
          personnes = [...personnes, p]
          noter(p.id, 'création', p.nom)
          return { personne: p.id, relie: true }
        }
        case 'relier':
          trouver(id).relie = true
          return { relie: true }
        case 'nommer':
          nomPris(String(corps.nom), id)
          Object.assign(trouver(id), { nom: corps.nom, qualite: corps.qualite || null })
          return { nom: corps.nom, partout: true }
        case 'etat': {
          const p = trouver(id)
          if (!p.relie) return { compte: null }
          return {
            compte: { cree_le: p.cree_le, vue_le: p.vue_le, fournisseurs: p.connexion === 'google' ? ['email', 'google'] : ['email'], derniere: p.connexion, cles: cles[id] ?? [], appareils: (appareils[id] ?? (p.vue_le ? [{ id: `x${id}`, agent: TEL, vu_le: p.vue_le }] : [])).slice(p.user_id ? 1 : 0) },
          }
        }
        case 'deconnecter':
          appareils = { ...appareils, [id]: (appareils[id] ?? []).filter((x) => x.ici || (corps.session && x.id !== corps.session)) }
          noter(id, corps.session ? 'appareil déconnecté' : 'appareils déconnectés', trouver(id).nom)
          return { ok: true }
        case 'retablir':
          cles[id] = []
          appareils = { ...appareils, [id]: [] }
          trouver(id).cles = 0
          noter(id, 'accès rétabli', trouver(id).nom)
          return { ok: true }
        case 'annuler':
          personnes = personnes.filter((p) => p.id !== id)
          return { ok: true }
      }
      return {}
    },
  }
}
