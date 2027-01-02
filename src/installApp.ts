import { useSyncExternalStore } from 'react'
import { TRIAL } from './db'
import { installCard, installMode, installSnoozeKey, type InstallEnv, type InstallMode } from './installCore'

/*
 * « Installer l'appli d'un bouton » (maquette 60, 15/12/2026), côté navigateur : la proposition d'installation de Chrome
 * (beforeinstallprompt) gardée pour l'appui sur « Installer », l'état de l'appareil, et « Plus tard » (30 jours). Règles :
 * src/installCore.ts (partie pure, testée) ; carte, feuille du bas et ligne des Réglages : src/components/InstallCard.tsx.
 */

/** Événement de Chrome (pas encore dans les types de TypeScript). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>
}

const SNOOZE_KEY = installSnoozeKey(TRIAL)
let deferred: BeforeInstallPromptEvent | null = null
let busy = false
let version = 0
const listeners = new Set<() => void>()
const changed = () => {
  version++
  listeners.forEach((l) => l())
}

const matches = (q: string) => {
  try {
    return typeof matchMedia === 'function' && matchMedia(q).matches
  } catch {
    return false
  }
}

/** L'appareil, maintenant (src/installCore.ts dit quoi en faire). */
function env(): InstallEnv {
  return {
    standalone:
      matches('(display-mode: standalone)') || matches('(display-mode: fullscreen)') || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    coarse: matches('(pointer: coarse)'),
    prompt: !!deferred,
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints || 0,
  }
}

const readSnooze = () => {
  try {
    return localStorage.getItem(SNOOZE_KEY)
  } catch {
    return null
  }
}

/**
 * Au démarrage (src/main.tsx), avant le premier affichage : Chrome propose l'installation tôt, une seule fois par
 * chargement. On garde sa proposition (pas sa petite barre à lui) pour notre carte.
 */
export function listenInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    changed()
  })
  // Installée (par notre carte ou par le menu du navigateur) : plus de carte.
  window.addEventListener('appinstalled', () => {
    deferred = null
    changed()
  })
  try {
    matchMedia('(display-mode: standalone)').addEventListener('change', changed)
  } catch {
    /* navigateur ancien : l'état est relu au prochain affichage */
  }
}

/** « Plus tard », « J'ai compris » : la carte est rangée 30 jours (la ligne des Réglages reste). */
export function snoozeInstallCard() {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now()))
  } catch {
    /* stockage indisponible : la carte reviendra au prochain chargement */
  }
  changed()
}

/**
 * « Installer » (Android) : la vraie fenêtre d'installation du navigateur. « Annuler » dans cette fenêtre compte comme
 * « Plus tard » (sinon la carte reviendrait à chaque ouverture). La proposition ne sert qu'une fois.
 */
export async function promptInstall(): Promise<void> {
  const e = deferred
  if (!e || busy) return
  busy = true
  try {
    await e.prompt()
    const { outcome } = await e.userChoice
    if (outcome === 'dismissed') snoozeInstallCard()
  } catch {
    /* fenêtre refusée par le navigateur : rien d'autre à faire */
  } finally {
    busy = false
    deferred = null
    changed()
  }
}

/** mode : ce que l'appareil permet (ligne des Réglages) ; card : la carte de l'accueil (sauf rangée par « Plus tard »). */
export function useInstall(): { mode: InstallMode; card: InstallMode } {
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => version,
  )
  const e = env()
  return { mode: installMode(e), card: installCard(e, readSnooze(), Date.now()) }
}
