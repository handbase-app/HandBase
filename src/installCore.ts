/*
 * « Installer l'appli d'un bouton » (maquette 60, validée par Geoffroy le 15/12/2026) : partie pure, sans navigateur ni
 * React (testée par tools/test-installer-appli.ts). Le branchement sur le navigateur est dans src/installApp.ts, la carte
 * et la feuille du bas dans src/components/InstallCard.tsx.
 *
 * Quand montrer la carte :
 *  - jamais quand l'appli est ouverte depuis son icône (display-mode standalone / fullscreen, ou navigator.standalone de
 *    l'iPhone) : on sait à coup sûr qu'elle est installée ;
 *  - jamais sur ordinateur. Critère : le pointeur PRINCIPAL est grossier (le doigt), « (pointer: coarse) ». Un téléphone ou
 *    une tablette répond oui ; un ordinateur (souris ou pavé tactile, même avec un écran tactile) répond non. Simple et
 *    robuste : pas de largeur d'écran (un téléphone couché ou une fenêtre étroite ne changent rien), pas de lecture du
 *    modèle dans l'agent du navigateur ;
 *  - Android (Chrome et les navigateurs qui l'imitent) : seulement si le navigateur a proposé l'installation
 *    (beforeinstallprompt, gardé pour l'appui sur « Installer »). Déjà installée : il ne la propose plus, pas de carte ;
 *  - iPhone / iPad, dans Safari : aucune page ne peut installer d'un bouton ; la carte ouvre un guide en trois gestes.
 *    Safari ne dit pas si l'appli est déjà sur l'écran d'accueil : on retient seulement que le guide a été vu ;
 *  - « Plus tard » ou « J'ai compris » la rangent 30 jours. Elle reste toujours dans les Réglages.
 */

/** 'android' : le navigateur a proposé l'installation ; 'iphone' : guide « Ajouter à l'écran d'accueil » ; null : rien. */
export type InstallMode = 'android' | 'iphone' | null

export interface InstallEnv {
  /** Ouverte depuis son icône (display-mode standalone ou fullscreen, navigator.standalone). */
  standalone: boolean
  /** Pointeur principal grossier : téléphone ou tablette (faux sur ordinateur). */
  coarse: boolean
  /** Le navigateur a proposé l'installation (beforeinstallprompt reçu et gardé). */
  prompt: boolean
  /** Agent du navigateur (iPhone / iPad dans Safari). */
  userAgent: string
  /** navigator.maxTouchPoints (iPad récent : se dit « Macintosh » mais a un écran tactile). */
  maxTouchPoints: number
}

/** Durée pendant laquelle « Plus tard » ou « J'ai compris » rangent la carte. */
export const INSTALL_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000

/** Clé de l'appareil (même préfixe que les autres réglages : « nextar. », « nextar-essai. » en version d'essai). */
export const installSnoozeKey = (trial: boolean) => `nextar${trial ? '-essai' : ''}.installer.range`

/** iPhone, iPod ou iPad (iPadOS se présente comme un Mac : on le reconnaît à son écran tactile). */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
}

/** iPhone ou iPod : le bouton Partager de Safari est dans la barre du bas (sur iPad, en haut à droite). */
export const isIphone = (userAgent: string) => /iPhone|iPod/.test(userAgent)

/**
 * Safari de l'iPhone (le guide parle de sa barre du bas et de son bouton Partager). Les autres navigateurs de l'iPhone
 * (Chrome, Firefox, Edge, Opera, l'appli Google) et les navigateurs intégrés aux applis (Instagram, Facebook…) ont leurs
 * propres menus, ou ne savent pas ajouter à l'écran d'accueil : pas de guide.
 */
export function isIosSafari(userAgent: string, maxTouchPoints: number): boolean {
  if (!isIos(userAgent, maxTouchPoints)) return false
  if (!/Safari\//.test(userAgent) || !/Version\//.test(userAgent)) return false
  return !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|YaBrowser|DuckDuckGo|FBAN|FBAV|Instagram|Line\/|Snapchat|LinkedInApp/.test(userAgent)
}

/** Ce que l'appareil permet (sans tenir compte de « Plus tard ») : ligne des Réglages. */
export function installMode(env: InstallEnv): InstallMode {
  if (env.standalone) return null
  if (!env.coarse) return null
  if (env.prompt) return 'android'
  if (isIosSafari(env.userAgent, env.maxTouchPoints)) return 'iphone'
  return null
}

/** Rangée par « Plus tard » ou « J'ai compris » il y a moins de 30 jours ? (valeur gardée : l'heure, en millisecondes) */
export function isSnoozed(stored: string | null | undefined, now: number): boolean {
  const at = Number(stored)
  if (!stored || !Number.isFinite(at) || at <= 0) return false
  // Heure dans le futur (horloge de l'appareil reculée depuis) : rangée au plus 30 jours, jamais pour toujours.
  return Math.abs(now - at) < INSTALL_SNOOZE_MS
}

/** La carte de l'accueil : ce que l'appareil permet, sauf si elle a été rangée il y a moins de 30 jours. */
export function installCard(env: InstallEnv, stored: string | null | undefined, now: number): InstallMode {
  const mode = installMode(env)
  return mode && !isSnoozed(stored, now) ? mode : null
}
