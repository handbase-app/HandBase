/* « Installer l'appli d'un bouton » (maquette 60, 15/12/2026) : quand montrer la carte (src/installCore.ts).
   npx jiti tools/test-installer-appli.ts */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { INSTALL_SNOOZE_MS, installCard, installMode, installSnoozeKey, isIos, isIosSafari, isIphone, isSnoozed, type InstallEnv } from '../src/installCore'

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1'
const IPHONE_INSTAGRAM =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.3.12.235'
const IPAD_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const MAC_SAFARI = IPAD_SAFARI
const WINDOWS_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const env = (o: Partial<InstallEnv>): InstallEnv => ({ standalone: false, coarse: true, prompt: false, userAgent: ANDROID_CHROME, maxTouchPoints: 5, ...o })

// Appareils reconnus.
assert.ok(isIos(IPHONE_SAFARI, 5) && isIos(IPAD_SAFARI, 5), 'iPhone et iPad (iPadOS se dit Macintosh)')
assert.ok(!isIos(MAC_SAFARI, 0), 'un Mac n’est pas un iPad')
assert.ok(!isIos(ANDROID_CHROME, 5))
assert.ok(isIosSafari(IPHONE_SAFARI, 5) && isIosSafari(IPAD_SAFARI, 5))
assert.ok(!isIosSafari(IPHONE_CHROME, 5), 'Chrome de l’iPhone : pas le guide de Safari')
assert.ok(!isIosSafari(IPHONE_INSTAGRAM, 5), 'navigateur intégré à une appli : pas de guide')
assert.ok(isIphone(IPHONE_SAFARI) && !isIphone(IPAD_SAFARI), 'flèche vers la barre du bas : iPhone seulement')

// Android : seulement quand le navigateur propose l'installation.
assert.equal(installMode(env({ prompt: true })), 'android')
assert.equal(installMode(env({ prompt: false })), null, 'pas de proposition (déjà installée) : pas de carte')
// iPhone dans Safari : le guide.
assert.equal(installMode(env({ userAgent: IPHONE_SAFARI })), 'iphone')
assert.equal(installMode(env({ userAgent: IPAD_SAFARI })), 'iphone', 'iPad dans Safari aussi')
assert.equal(installMode(env({ userAgent: IPHONE_CHROME })), null)
// Ouverte depuis son icône : jamais.
assert.equal(installMode(env({ standalone: true, prompt: true })), null)
assert.equal(installMode(env({ standalone: true, userAgent: IPHONE_SAFARI })), null)
// Ordinateur (pointeur principal fin) : jamais, même quand Chrome propose l'installation.
assert.equal(installMode(env({ coarse: false, prompt: true, userAgent: WINDOWS_CHROME, maxTouchPoints: 0 })), null)
assert.equal(installMode(env({ coarse: false, userAgent: MAC_SAFARI, maxTouchPoints: 0 })), null)

// « Plus tard » / « J'ai compris » : rangée 30 jours.
const now = Date.UTC(2026, 11, 15, 12)
const day = 24 * 60 * 60 * 1000
assert.equal(INSTALL_SNOOZE_MS, 30 * day)
assert.ok(!isSnoozed(null, now) && !isSnoozed('', now) && !isSnoozed('n’importe quoi', now))
assert.ok(isSnoozed(String(now), now))
assert.ok(isSnoozed(String(now - 29 * day), now), 'rangée depuis 29 jours')
assert.ok(!isSnoozed(String(now - 31 * day), now), 'revient après 30 jours')
assert.ok(!isSnoozed(String(now + 365 * day), now), 'horloge reculée : jamais rangée pour toujours')
assert.equal(installCard(env({ prompt: true }), String(now - day), now), null, 'rangée : pas de carte')
assert.equal(installMode(env({ prompt: true })), 'android', '… mais la ligne des Réglages reste')
assert.equal(installCard(env({ prompt: true }), String(now - 31 * day), now), 'android')
assert.equal(installCard(env({ userAgent: IPHONE_SAFARI }), null, now), 'iphone')

// Clé de l'appareil : même préfixe que les autres réglages.
assert.equal(installSnoozeKey(false), 'nextar.installer.range')
assert.equal(installSnoozeKey(true), 'nextar-essai.installer.range')

// Branchement : proposition gardée au démarrage, carte en haut des deux accueils, ligne dans les deux Réglages, textes validés.
const lire = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
assert.match(lire('src/main.tsx'), /listenInstallPrompt\(\)/)
assert.match(lire('src/installApp.ts'), /'beforeinstallprompt'[\s\S]*?e\.preventDefault\(\)/)
assert.match(lire('src/pages/Home.tsx'), /<InstallCard[^>]*\/>\s*<OrgHeader \/>/, 'staff : en haut de l’accueil')
assert.match(lire('src/pages/Me.tsx'), /onglet-aujourdhui[\s\S]{0,300}<InstallCard \/>/, 'compte joueur : en haut d’Aujourd’hui')
assert.equal(lire('src/pages/Settings.tsx').match(/<InstallSettingsRow \/>/g)?.length, 2, 'Réglages du staff et du joueur')
const carte = lire('src/components/InstallCard.tsx')
for (const t of [
  'Installe Nextar sur ton téléphone',
  'Elle s’ouvre d’un toucher, en plein écran, avec les notifications.',
  '>\n              Plus tard',
  'Ajouter à l’écran d’accueil',
  'Installer l’appli sur ce téléphone',
  'J’ai compris',
  'reconnecte-toi une fois dans l’appli ajoutée',
])
  assert.ok(carte.includes(t), t)
assert.match(carte, /className="scrim /, 'feuille du bas : fond flouté')
console.log('✓ installer l’appli d’un bouton : standalone, ordinateur, Android sur proposition, guide iPhone, rangée 30 jours, Réglages')
