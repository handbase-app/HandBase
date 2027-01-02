import { useEffect, useId, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useBackCloses } from '../backNav'
import { promptInstall, snoozeInstallCard, useInstall } from '../installApp'
import { isIphone, type InstallMode } from '../installCore'
import { NextarPictogram } from './Brand'

/*
 * « Installer l'appli d'un bouton » (maquette 60, validée par Geoffroy le 15/12/2026), même carte dans toute la suite :
 * écusson et bleu ciel de l'appli Nextar.
 *  - InstallCard : en haut de l'accueil (staff : src/pages/Home.tsx ; compte joueur : onglet « Aujourd'hui » de sa page),
 *    jamais pendant une vidéo. Android : « Installer » ouvre la vraie fenêtre d'installation du navigateur. iPhone :
 *    « Ajouter à l'écran d'accueil » ouvre un guide en trois gestes (feuille du bas, fond flouté).
 *  - InstallSettingsRow : « Installer l'appli sur ce téléphone » dans les Réglages, toujours là tant que l'appareil le permet
 *    (même après « Plus tard »).
 * Quand : src/installCore.ts (jamais depuis l'icône, jamais sur ordinateur, Android seulement si le navigateur propose).
 */

const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

/** Téléphone (bouton « Installer »). */
function PhoneIcon({ className = 'h-[18px] w-[18px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} aria-hidden {...ICON}>
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M11 18.5h2" />
    </svg>
  )
}

/** Bouton Partager de Safari (même dessin). */
function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="inline h-[18px] w-[18px] shrink-0 -translate-y-px align-middle text-[#4aa3ff]" aria-hidden {...ICON}>
      <path d="M12 3v12" />
      <path d="M7.5 7.5 12 3l4.5 4.5" />
      <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  )
}

/** « Sur l'écran d'accueil » du menu Partager de Safari (même dessin). */
function AddIcon() {
  return (
    <svg viewBox="0 0 24 24" className="inline h-[18px] w-[18px] shrink-0 -translate-y-px align-middle text-[#4aa3ff]" aria-hidden {...ICON}>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  )
}

/** Icône de l'appli : l'écusson sur le bleu nuit, comme sur l'écran d'accueil du téléphone. */
function AppIcon({ size = 52 }: { size?: number }) {
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-[12px] bg-[#0A182D]" style={{ width: size, height: size }}>
      <NextarPictogram className="h-[72%] w-[72%]" />
    </span>
  )
}

/** Bouton plein bleu ciel (« Installer », « Ajouter à l'écran d'accueil », « J'ai compris »). */
const GO = 'btn min-h-10 bg-marque px-3.5 text-sur-marque hover:brightness-110'

/** Carte de l'accueil (rien quand l'appareil ne s'y prête pas ou qu'elle a été rangée). */
export function InstallCard({ className = '' }: { className?: string }) {
  const { card } = useInstall()
  const [guide, setGuide] = useState(false)
  // Garde la carte montée pendant le guide (« J'ai compris » la range en le fermant).
  const mode: InstallMode = card ?? (guide ? 'iphone' : null)
  if (!mode) return null
  return (
    <>
      <section
        data-testid="carte-installer"
        aria-label="Installer l’appli"
        className={`flex gap-3 rounded-[18px] border border-marque/45 p-3.5 ${className}`}
        style={{ background: 'linear-gradient(135deg, color-mix(in srgb, var(--marque) 22%, var(--color-panel)), var(--color-panel) 70%)' }}
      >
        <AppIcon />
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-snug font-bold">Installe Nextar sur ton téléphone</h2>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">Elle s’ouvre d’un toucher, en plein écran, avec les notifications.</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button type="button" className={GO} onClick={() => (mode === 'android' ? void promptInstall() : setGuide(true))}>
              <PhoneIcon />
              {mode === 'android' ? 'Installer' : 'Ajouter à l’écran d’accueil'}
            </button>
            <button type="button" className="min-h-10 rounded-full px-3.5 text-sm font-medium text-muted hover:text-fg" onClick={snoozeInstallCard}>
              Plus tard
            </button>
          </div>
        </div>
      </section>
      {guide && <IosGuide onClose={() => setGuide(false)} onDone={snoozeInstallCard} />}
    </>
  )
}

/** Ligne des Réglages : retrouver la carte après « Plus tard ». Rien depuis l'icône, sur ordinateur, ou appli déjà installée (Android). */
export function InstallSettingsRow() {
  const { mode } = useInstall()
  const [guide, setGuide] = useState(false)
  if (!mode && !guide) return null
  return (
    <section className="card flex items-center gap-3 px-4 py-3" data-testid="reglage-installer">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-marque-douce text-marque-forte">
        <PhoneIcon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold">Installer l’appli sur ce téléphone</span>
        <span className="block text-[11px] text-muted">
          {mode === 'android' ? 'Elle s’ouvre d’un toucher, en plein écran, avec les notifications.' : 'Ajoute-la à l’écran d’accueil en trois gestes.'}
        </span>
      </span>
      <button type="button" className="btn-primary shrink-0 px-3 py-2 text-xs" onClick={() => (mode === 'android' ? void promptInstall() : setGuide(true))}>
        {mode === 'android' ? 'Installer' : 'Voir comment'}
      </button>
      {guide && <IosGuide onClose={() => setGuide(false)} />}
    </section>
  )
}

/**
 * Guide iPhone (Safari) : feuille du bas sur fond flouté, trois gestes avec les dessins de Safari, une flèche vers le bouton
 * Partager (barre du bas de l'iPhone ; sur iPad il est en haut à droite : pas de flèche). « J'ai compris » range la carte
 * 30 jours (onDone). Retour du téléphone, Échap ou appui sur le fond : ferme sans ranger.
 */
function IosGuide({ onClose, onDone }: { onClose: () => void; onDone?: () => void }) {
  const titleId = useId()
  const iphone = isIphone(navigator.userAgent)
  useBackCloses(onClose)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="scrim fixed inset-0 z-50 flex items-end justify-center" onClick={onClose} data-testid="guide-iphone">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="win w-full max-w-md px-5 pt-2.5 shadow-2xl"
        style={{ borderRadius: '24px 24px 0 0', borderBottomWidth: 0, paddingBottom: `calc(${iphone ? 76 : 20}px + env(safe-area-inset-bottom))` }}
        onClick={(e) => e.stopPropagation()}
      >
        <div aria-hidden className="mx-auto mb-3 h-[5px] w-10 rounded-full bg-line" />
        <div className="flex items-center gap-3">
          <AppIcon size={44} />
          <h2 id={titleId} className="text-lg leading-snug font-bold">
            Ajoute Nextar à ton écran d’accueil
          </h2>
        </div>
        <ol className="mt-4 mb-2 flex flex-col">
          <Step n={1}>
            Touche <ShareIcon /> <b>Partager</b>,{' '}
            {iphone ? (
              <>
                en bas de Safari <small className="text-muted">(ou ⋯ puis Partager)</small>
              </>
            ) : (
              'en haut à droite de Safari'
            )}
          </Step>
          <Step n={2}>
            Choisis <AddIcon /> <b>Sur l’écran d’accueil</b>
          </Step>
          <Step n={3}>
            Touche <b>Ajouter</b>, en haut à droite
          </Step>
        </ol>
        <p className="mb-3.5 text-[13px] leading-snug text-muted">Ouvre ensuite Nextar depuis son icône : reconnecte-toi une fois dans l’appli ajoutée.</p>
        <button
          type="button"
          className={`${GO} min-h-[46px] w-full`}
          onClick={() => {
            onDone?.()
            onClose()
          }}
        >
          J’ai compris
        </button>
      </div>
      {/* Flèche vers le bouton Partager de la barre de Safari, juste sous la page (au milieu sur iPhone). */}
      {iphone && (
        <svg
          aria-hidden
          viewBox="0 0 40 56"
          className="pointer-events-none fixed left-1/2 h-14 w-10 -translate-x-1/2 text-marque motion-safe:animate-bounce"
          style={{ bottom: 'calc(6px + env(safe-area-inset-bottom))' }}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M20 4v44M6 34l14 14 14-14" />
        </svg>
      )}
    </div>,
    document.body,
  )
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2 text-[15px] leading-snug">
      <i className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-marque-douce text-sm font-extrabold text-marque-forte not-italic">{n}</i>
      <span>{children}</span>
    </li>
  )
}
