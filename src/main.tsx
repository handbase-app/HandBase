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
// iPhone (Safari ignore user-scalable=no) : pas de zoom à deux doigts dans l'appli.
for (const ev of ['gesturestart', 'gesturechange'] as const) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false })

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
