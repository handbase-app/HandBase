// En premier : réglages gardés sous l'ancien nom (« nextar.* ») passés sous « nextar.* » avant toute lecture.
import './migrationCles.ts'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
// Polices de la charte de la suite Nextar (06/12/2026), servies par l'appli (pas Google Fonts) : la PWA les garde en cache,
// elles marchent hors ligne. Alphabet latin seulement (français compris : é, à, œ…).
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow/latin-700.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800.css'
import './index.css'
import App from './App.tsx'
import { AuthGate } from './components/AuthGate.tsx'
import { startSync } from './sync.ts'
import { startPresence } from './presence.ts'
import { applyTheme } from './theme.ts'
import { startPwaUpdates } from './pwa.ts'
import { listenInstallPrompt } from './installApp.ts'
import { startTeamCache } from './teams.ts'
import { startViewAs } from './installation.ts'
import { spyTarget } from './spy.ts'
import { startSplash } from './splashScreen.ts'

// Couleurs du thème choisi, avant le premier affichage (pas de flash).
applyTheme()
startTeamCache()
startSync()
// Écran d'ouverture (posé par index.html) : sortie branchée sur la synchro qui vient de partir (src/splash.ts).
try {
  startSplash()
} catch {
  document.getElementById('splash')?.remove()
  document.documentElement.classList.remove('splash-on')
  const root = document.getElementById('root')
  if (root) root.inert = false
}
startPresence()
startPwaUpdates()
// « Installer l'appli d'un bouton » (maquette 60) : la proposition d'installation du navigateur, gardée pour la carte de l'accueil.
listenInstallPrompt()
// Pas de zoom du navigateur sur l'interface sur téléphone et tablette (règle de toute la suite, Geoffroy 13/12) ; les zooms voulus (photos, schémas,
// vidéo) gèrent leurs propres gestes. Balise viewport : index.html (test : tools/test-zoom-bloque.ts) ; double appui : index.css.
// iPhone (Safari ignore user-scalable=no) : pincement à deux doigts.
// Seulement sur un appareil tactile (navigator.maxTouchPoints > 0, comme NEXTAR LIVE) : un iPad ne zoome plus, un Mac garde
// le pincement de son pavé tactile (Safari l'envoie aussi en « gesture* »).
if (navigator.maxTouchPoints > 0)
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend'] as const) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false })
// Ordinateur : zoom LIBRE (ctrl + molette, pavé tactile, ctrl + / - / 0), correction de Geoffroy du 13/12 : téléphone et tablette seulement.

const render = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <AuthGate>
          <App />
        </AuthGate>
      </BrowserRouter>
    </StrictMode>,
  )

// « Voir comme… » : le périmètre du membre simulé est posé avant le premier affichage (src/viewAsFilter.ts).
if (spyTarget()) void startViewAs().finally(render)
else render()
