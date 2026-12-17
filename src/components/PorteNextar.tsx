import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { adresseApresChangement, appliParSlug, lireDemandePorte, type ActionPorte, type AppliNextar } from '../applisNextar'
import { appName } from '../appBrand'
import { pendingBeforeLogout } from '../logout'
import { approuverPassage, garderAttente, lirePassage, oublierAttente, partirVersAppli, type ErreurPassage } from '../passageNextar'
import { quitterOuverture } from '../splashScreen'
import { wipeDevice } from '../sync'
import { AppMark } from './Brand'

/*
 * PORTE UNIQUE du compte Nextar (maquette 59) : les écrans brefs que l'appli Nextar montre quand la personne vient d'une
 * autre appli de la suite (Training, Studio, Mes matchs…). Montée TÔT par AuthGate, dès qu'un compte est connecté, AVANT les
 * contrôles propres à l'appli Nextar (compte sans rôle, charte, code joueur) : la porte prouve seulement QUI est là, chaque
 * appli décide ensuite elle-même de l'accès. Décisions : src/applisNextar.ts ; réseau et mémoire : src/passageNextar.ts.
 *  - passage (/oauth/consent?authorization_id=…) : appli de la suite → « On t'ouvre Training… », approbation toute seule,
 *    renvoi ; appli de la suite déjà autorisée → renvoi direct ; Claude ou client inconnu → onLaisser : le parcours habituel reprend
 *    (rôle, charte, puis l'écran « Autoriser … ? » de src/pages/OAuthConsent.tsx) ;
 *  - changer (/compte/changer?vers=<slug>) : TOUJOURS une confirmation (un simple lien ne déconnecte pas l'appareil), puis
 *    cet appareil quitte le compte en cours (ménage habituel de la déconnexion),
 *    l'écran de connexion s'affiche ; puis arrivée : l'appli demandée s'ouvre (son adresse CONFIGURÉE), ou l'accueil.
 * Fenêtres au fond flouté (scrim), comme toutes celles de l'appli ; centrées à toutes les tailles (écrans brefs, rien dessous).
 */

/** Fenêtre de la porte. Elle doit se voir tout de suite : l'écran d'ouverture de l'appli (logo animé) lui laisse la place. */
function Fenetre({ titre, marque, children }: { titre: string; marque?: ReactNode; children?: ReactNode }) {
  useEffect(quitterOuverture, [])
  return (
    <div className="scrim fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4" role="dialog" aria-modal="true" aria-labelledby="porte-titre" data-testid="porte-nextar">
      <div className="flex max-h-full w-full max-w-md flex-col gap-4 overflow-y-auto rounded-2xl border border-line bg-panel p-5 shadow-xl">
        <div className="flex items-center gap-3">
          {marque ?? <AppMark className="h-11 w-11" />}
          <h1 id="porte-titre" className="min-w-0 flex-1 text-base leading-snug font-extrabold" aria-live="polite">
            {titre}
          </h1>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Pastille ronde d'une appli de la suite : sa couleur, sa lettre. */
function Pastille({ appli }: { appli: AppliNextar }) {
  return (
    <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl font-extrabold text-white" style={{ backgroundColor: appli.couleur }}>
      {appli.lettre}
    </span>
  )
}

/** « On t'ouvre Training… » : rien à toucher, la personne repart aussitôt. */
function Ouverture({ appli, compte }: { appli: AppliNextar | null; compte: string }) {
  return (
    <Fenetre titre={appli ? `On t’ouvre ${appli.nom}…` : 'Retour vers l’application…'} marque={appli ? <Pastille appli={appli} /> : undefined}>
      <p className="text-sm text-muted">
        Compte Nextar{compte ? <> · <b className="text-fg">{compte}</b></> : null}
      </p>
      {!appli && <p className="text-xs text-muted">Tu peux fermer cette page ensuite.</p>}
    </Fenetre>
  )
}

/** Demande expirée, introuvable, ou pas de réseau : on dit quoi faire, jamais d'écran blanc. */
function Souci({ genre, onReessayer }: { genre: ErreurPassage; onReessayer: () => void }) {
  const nav = useNavigate()
  const accueil = (
    <button type="button" className={genre === 'reseau' ? 'btn-ghost min-h-11 flex-1' : 'btn-primary min-h-11 flex-1'} onClick={() => void nav('/', { replace: true })}>
      Aller à l’accueil de {appName()}
    </button>
  )
  return genre === 'reseau' ? (
    <Fenetre titre="Pas de connexion internet">
      <p className="text-sm">Réessaie une fois en ligne : ton appli s’ouvrira aussitôt.</p>
      <div className="flex flex-wrap gap-2">
        {accueil}
        <button type="button" className="btn-primary min-h-11 flex-1" onClick={onReessayer}>
          Réessayer
        </button>
      </div>
    </Fenetre>
  ) : (
    <Fenetre titre="Cette demande a expiré">
      <p className="text-sm">Retourne dans ton appli et recommence : ça ne prend qu’un instant.</p>
      <div className="flex">{accueil}</div>
    </Fenetre>
  )
}

type EtatPassage = { k: 'lecture' } | { k: 'ouverture'; appli: AppliNextar | null } | { k: 'erreur'; genre: ErreurPassage }

/** Page de passage : lit la demande, puis renvoie, approuve toute seule, ou laisse au parcours habituel. */
function Passage({ id, compte, onLaisser }: { id: string; compte: string; onLaisser: (id: string) => void }) {
  const [etat, setEtat] = useState<EtatPassage>({ k: 'lecture' })
  const [essai, setEssai] = useState(0)
  useEffect(() => {
    let vivant = true
    // On est sur la page de passage, connecté : ce qui avait été gardé pour y revenir a servi.
    oublierAttente()
    void (async () => {
      let r = await lirePassage(id)
      if (!vivant) return
      if (r.k === 'approuver') {
        setEtat({ k: 'ouverture', appli: r.appli })
        r = await approuverPassage(id, r.retour)
        if (!vivant) return
      }
      if (r.k === 'renvoi') {
        setEtat((e) => (e.k === 'ouverture' ? e : { k: 'ouverture', appli: null }))
        window.location.replace(r.url)
      } else if (r.k === 'laisser') onLaisser(id)
      else if (r.k === 'erreur') setEtat(r)
    })()
    return () => {
      vivant = false
    }
  }, [id, essai, onLaisser])

  if (etat.k === 'erreur')
    return (
      <Souci
        genre={etat.genre}
        onReessayer={() => {
          setEtat({ k: 'lecture' })
          setEssai((n) => n + 1)
        }}
      />
    )
  if (etat.k === 'ouverture') return <Ouverture appli={etat.appli} compte={compte} />
  return (
    <Fenetre titre="Un instant…">
      <p className="text-sm text-muted">
        Compte Nextar{compte ? <> · <b className="text-fg">{compte}</b></> : null}
      </p>
    </Fenetre>
  )
}

/** Connexion finie ailleurs que sur la page de passage (retour de Google ou d'Apple à l'accueil) : on y revient. */
function Reprendre({ chemin }: { chemin: string }) {
  const nav = useNavigate()
  useEffect(() => {
    void nav(chemin, { replace: true })
  }, [chemin, nav])
  return null
}

/**
 * « Changer de compte » demandé par une autre appli : cet appareil quitte le compte en cours (session de l'appareil
 * seulement, ménage habituel : src/sync.ts wipeDevice), la page se recharge sur l'écran de connexion. On demande TOUJOURS
 * avant (un lien ouvert par mégarde ne déconnecte pas l'appareil) ; s'il reste des modifications pas envoyées au serveur,
 * la fenêtre le dit : elles seraient perdues.
 */
function Changer({ vers, compte }: { vers: string; compte: string }) {
  const nav = useNavigate()
  /** null : envoi de ce qui attend ; nombre : modifications pas envoyées (-1 : on ne sait pas). */
  const [attend, setAttend] = useState<number | null>(null)
  const [occupe, setOccupe] = useState(false)
  const partir = useCallback(() => {
    setOccupe(true)
    // Gardé AVANT le rechargement : après la connexion, la porte saura qu'il faut ouvrir l'appli demandée.
    garderAttente({ genre: 'changer', vers })
    void wipeDevice({ signOut: true, local: true })
  }, [vers])
  useEffect(() => {
    let vivant = true
    // Serveur qui ne répond pas : on n'attend pas l'envoi plus de quelques secondes.
    void pendingBeforeLogout(8000)
      .catch(() => -1)
      .then((n) => {
        if (!vivant) return
        setAttend(n)
      })
    return () => {
      vivant = false
    }
  }, [partir])

  if (attend === null || occupe)
    return (
      <Fenetre titre="Changement de compte…">
        <p className="text-sm text-muted">
          Compte Nextar{compte ? <> · <b className="text-fg">{compte}</b></> : null}
        </p>
      </Fenetre>
    )
  const appli = appliParSlug(vers)
  return (
    <Fenetre titre="Changer de compte ?">
      <p className="text-sm text-muted">
        Compte Nextar{compte ? <> · <b className="text-fg">{compte}</b></> : null}
      </p>
      {attend === 0 ? (
        <p className="text-sm">Cet appareil va quitter ce compte. Tu pourras ensuite te connecter avec un autre.</p>
      ) : (
        <p className="text-sm">
          {attend > 0 ? `${attend} modification(s) de ce compte ne sont pas encore envoyées au serveur` : 'Des modifications de ce compte ne sont peut-être pas encore envoyées au serveur'} : en changeant
          de compte maintenant, elles seraient perdues. Pour les garder, reste sur ce compte et synchronise une fois en ligne.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${attend === 0 ? 'btn-primary' : 'btn-ghost'} min-h-11 flex-1`} onClick={partir}>
          {attend === 0 ? 'Changer de compte' : 'Changer quand même'}
        </button>
        {/* Rester : retour dans l'appli d'où vient la personne (adresse configurée), sinon l'accueil de Nextar. */}
        <button type="button" className={`${attend === 0 ? 'btn-ghost' : 'btn-primary'} min-h-11 flex-1`} onClick={() => (appli ? window.location.replace(appli.adresse) : void nav('/', { replace: true }))}>
          Rester sur ce compte
        </button>
      </div>
    </Fenetre>
  )
}

/**
 * Nouveau compte connecté après « changer de compte » : l'appli demandée s'ouvre (adresse configurée), sinon l'accueil de
 * Nextar. L'attente n'est oubliée qu'UNE FOIS sorti de /compte/changer : tant qu'on y est, c'est elle qui dit « déjà
 * changé » (sans elle, la porte déconnecterait le compte qui vient d'arriver).
 */
function Arrivee({ vers, compte, onFini }: { vers: string; compte: string; onFini: () => void }) {
  const nav = useNavigate()
  const loc = useLocation()
  const surChanger = lireDemandePorte(loc.pathname, loc.search)?.genre === 'changer'
  const appli = appliParSlug(vers)
  const adresse = adresseApresChangement(vers)
  useEffect(() => {
    if (adresse) partirVersAppli(adresse)
    else if (surChanger) void nav('/', { replace: true })
    else {
      oublierAttente()
      onFini()
    }
  }, [adresse, surChanger, nav, onFini])
  return adresse ? <Ouverture appli={appli} compte={compte} /> : null
}

/**
 * La porte, pour un compte connecté. `action` : src/applisNextar.ts (actionPorte) ; `compte` : « Prénom N. » (ou l'adresse) ;
 * `onLaisser` : la demande n'est pas celle d'une appli de la suite, le parcours habituel reprend ; `onFini` : la porte a
 * fini (attente oubliée), l'appli Nextar s'affiche.
 */
export function PorteNextar({ action, compte, onLaisser, onFini }: { action: ActionPorte; compte: string; onLaisser: (id: string) => void; onFini: () => void }) {
  switch (action.k) {
    case 'passage':
      return <Passage key={action.id} id={action.id} compte={compte} onLaisser={onLaisser} />
    case 'reprendre':
      return <Reprendre chemin={action.chemin} />
    case 'changer':
      return <Changer vers={action.vers} compte={compte} />
    case 'arrivee':
      return <Arrivee vers={action.vers} compte={compte} onFini={onFini} />
  }
}
