import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { build, defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { SPORT_WORDS } from './src/sportWordmark.ts'

// BASE_PATH : chemin du site (« / » par défaut, et sur le serveur maison : demenagement/20-construire-applis.sh).
// VITE_TRIAL=1 : version d'essai testée en local (bandeau, base locale séparée).
const trial = !!process.env.VITE_TRIAL
// VITE_DEMO=1 : démonstration (applis du serveur maison, bandeau « Démonstration », données fictives).
const demo = !!process.env.VITE_DEMO
// HB_HTTPS=1 : serveur local en https (certificat auto-signé de ~/.config/handbase-https, hors du dépôt), pour essayer
// depuis un téléphone sur le même Wi-Fi avec un contexte sécurisé (micro de la dictée, etc.).
const certDir = `${homedir()}/.config/handbase-https`
const https =
  process.env.HB_HTTPS && existsSync(`${certDir}/key.pem`)
    ? { key: readFileSync(`${certDir}/key.pem`), cert: readFileSync(`${certDir}/cert.pem`) }
    : undefined

/** Fichiers d'un dossier, chemins relatifs (sous-dossiers compris). */
const filesOf = (dir: string) => (readdirSync(dir, { recursive: true }) as string[]).filter((f) => statSync(join(dir, f)).isFile())

/**
 * Dossier public de la construction. public/ porte les fichiers du handball (sport par défaut) ; public-sport/<sport>/ ceux
 * qui changent pour un autre sport, aux MÊMES chemins (aucun depuis le 30/11/2026 : l'écusson Nextar, icônes et favicons,
 * est le même pour tous les sports ; dossier absent = public/ tel quel). Pour ce sport, Vite sert
 * et copie un dossier fusionné (node_modules/.cache/public-sport/<sport>) : public/, puis ses fichiers par-dessus. Manifeste,
 * index.html, service worker (empreintes de la mise en cache) et notifications (public/push-sw.js : icon-192.png) gardent
 * leurs chemins et voient les fichiers du sport. Fichiers réécrits seulement s'ils changent (serveurs lancés en parallèle).
 */
function sportPublicDir(root: string, sport: string) {
  const pub = resolve(root, 'public')
  const over = resolve(root, 'public-sport', sport)
  if (!existsSync(over)) return pub
  const dir = resolve(root, 'node_modules/.cache/public-sport', sport)
  const want = new Map<string, string>()
  for (const f of filesOf(pub)) want.set(f, join(pub, f))
  for (const f of filesOf(over)) want.set(f, join(over, f))
  for (const [f, from] of want) {
    const to = join(dir, f)
    const data = readFileSync(from)
    if (existsSync(to) && readFileSync(to).equals(data)) continue
    mkdirSync(dirname(to), { recursive: true })
    writeFileSync(to, data)
  }
  if (existsSync(dir)) for (const f of filesOf(dir)) if (!want.has(f)) rmSync(join(dir, f))
  return dir
}

/**
 * Push de la veille (src/veilleSw.ts) : construit À PART en un seul fichier « veille-sw.js » (format IIFE, sans import) et
 * ajouté à la construction ; le service worker de l'appli le charge (workbox importScripts, avant push-sw.js). Adresse du
 * serveur, clé publique et nom de la base locale figés comme dans l'appli (rien de secret). En développement, le service
 * worker n'est pas actif : rien à servir.
 */
function veilleSw(env: Record<string, string>, mode: string): Plugin {
  const url = (env.VITE_SUPABASE_URL || '').trim()
  let storageKey = ''
  try {
    storageKey = url ? `sb-${new URL(url).hostname.split('.')[0]}-auth-token` : ''
  } catch {
    storageKey = ''
  }
  const config = {
    url,
    anonKey: (env.VITE_SUPABASE_ANON_KEY || '').trim(),
    // Même nom que src/db.ts (version d'essai : sa propre base).
    dbName: env.VITE_TRIAL ? 'nextar-essai' : 'nextar',
    storageKey,
  }
  return {
    name: 'veille-sw',
    apply: 'build',
    async generateBundle() {
      const out = await build({
        configFile: false,
        logLevel: 'warn',
        mode,
        publicDir: false,
        define: { __HB_SW__: JSON.stringify(config) },
        build: {
          write: false,
          emptyOutDir: false,
          minify: true,
          sourcemap: false,
          target: 'es2020',
          lib: { entry: resolve(process.cwd(), 'src/veilleSw.ts'), formats: ['iife'], name: 'HBVeilleSw', fileName: () => 'veille-sw.js' },
        },
      })
      const outputs = (Array.isArray(out) ? out : [out]) as { output: { type: string; code?: string }[] }[]
      const chunk = outputs.flatMap((o) => o.output).find((c) => c.type === 'chunk' && c.code)
      if (!chunk?.code) throw new Error('veille-sw.js : construction vide')
      this.emitFile({ type: 'asset', fileName: 'veille-sw.js', source: chunk.code })
    },
  }
}

export default defineConfig(({ mode }) => {
  // VITE_SPORT=volley : installation de volley par défaut (src/sportConfig.ts) ; ici, le nom de l'appli installée, l'écran
  // d'ouverture et la description.
  const sport = (process.env.VITE_SPORT || loadEnv(mode, process.cwd(), 'VITE_').VITE_SPORT || '').trim().toLowerCase().replace(/[\s_-]+/g, '')
  const sportWord = sport === 'volley' || sport === 'volleyball' ? 'volley' : 'handball'
  // VITE_APP_NAME : nom de l'appli installée (sous l'icône, écran de démarrage, titre de l'onglet), figé à la construction.
  // Défaut selon le sport : « Nextar Hand », « Nextar Volley » (12-13 lettres : tient sous une icône Android). Lu dans
  // l'environnement ou les fichiers .env (voir .env.example). Le nom affiché DANS l'appli reste « Nextar » (src/appBrand.ts :
  // le mot dessiné de la capsule « Demander », suivi du sport).
  const appName = (process.env.VITE_APP_NAME || loadEnv(mode, process.cwd(), 'VITE_').VITE_APP_NAME || '').trim() || (sportWord === 'volley' ? 'Nextar Volley' : 'Nextar Hand')
  // Nom sous l'icône : « démo » / « essai » ajouté au nom s'il tient (12 caractères) ; sinon au nom sans « Nextar »
  // (« Hand démo », « Volley démo » : 17/12, Geoffroy, pour ne plus confondre la démo avec la vraie « Nextar Hand ») ;
  // sinon le nom seul. Le nom complet (« … — Démo ») et le bandeau de l'appli disent aussi que c'est la démonstration.
  const shortName = (suffix: string) =>
    [`${appName} ${suffix}`, `${appName.replace(/^Nextar\s+/i, '')} ${suffix}`].find((n) => n.length <= 12) ?? appName
  const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // Écran d'ouverture (index.html) : le nom du sport dessiné sous le mot « Nextar » (src/sportWordmark.ts), et le viewBox
  // du mot agrandi vers le bas pour le contenir (« 50 60 870 215 » : le mot seul).
  const word = SPORT_WORDS[sportWord]
  const wordBox = `50 60 870 ${Math.ceil(word.bottom + 10 - 60)}`

  const buildTime = new Date().toISOString()

  return {
    base: process.env.BASE_PATH || '/',
    // Fichiers publics du sport (icônes de l'appli) : voir sportPublicDir.
    publicDir: sportPublicDir(process.cwd(), sportWord),
    // Date de construction de la version (Réglages → « Version de l'appli »), la même dans version.json.
    define: { __BUILD_TIME__: JSON.stringify(buildTime) },
    plugins: [
      react(),
      // version.json : heure de construction lue par src/pwa.ts (filet de sécurité des mises à jour). Hors de la mise en
      // cache d'avance (globPatterns sans .json) et jamais servi par le service worker : toujours la version du serveur.
      {
        name: 'version-json',
        apply: 'build',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: buildTime }) + '\n' })
        },
      },
      tailwindcss(),
      // Push de la veille : veille-sw.js (voir veilleSw).
      veilleSw({ ...loadEnv(mode, process.cwd(), 'VITE_') }, mode),
      // Nom de l'appli dans index.html (<title>, apple-mobile-web-app-title, application-name) : %APP_NAME% ; sport :
      // %SPORT% ; nom du sport de l'écran d'ouverture : %SPORT_WORD_BOX% (viewBox), %SPORT_WORD_PATH% (tracé).
      {
        name: 'app-name-html',
        transformIndexHtml: {
          order: 'pre',
          handler: (html: string) =>
            html
              .replace(/%APP_NAME%/g, escapeHtml(appName))
              .replace(/%SPORT_WORD_BOX%/g, wordBox)
              .replace(/%SPORT_WORD_PATH%/g, word.d)
              .replace(/%SPORT%/g, sportWord),
        },
      },
      VitePWA({
        // Mise à jour : nouvelle version mise en attente, appliquée par src/pwa.ts quand aucune saisie n'est en cours.
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'favicon-32.png', 'favicon-16.png', 'apple-touch-icon.png'],
        manifest: {
          // Identifiant d’app stable (même forme que l’adresse de démarrage, donc le chemin du site). NE PAS CHANGER pour
          // une appli déjà installée, même en la renommant : Android et Chrome reconnaissent l'appli installée à cet id ; un
          // autre id (ou un autre start_url / scope) en ferait une nouvelle appli, installée à côté de l'ancienne. Nom et
          // icônes se mettent à jour seuls sur la même appli. Serveur maison : BASE_PATH=/, donc « / ».
          id: process.env.BASE_PATH || '/',
          name: demo ? `${appName} — Démo` : trial ? `${appName} — ESSAI` : appName,
          short_name: demo ? shortName('démo') : trial ? shortName('essai') : appName,
          description: `${appName} : données physiques et évaluations des jeunes joueurs de ${sportWord}`,
          lang: 'fr',
          // Bleu nuit du logo (début de son dégradé) : barre de titre et écran de démarrage Android.
          theme_color: '#0A182D',
          background_color: '#0A182D',
          display: 'standalone',
          start_url: './',
          scope: './',
          // Chrome Android exige des icônes PNG 192 et 512 pour installer l'app. L'écusson Nextar (30/11/2026 ; jeu de
          // logos de la suite du 15/12, version sombre : tools/icones-sport.py), le même pour tous les sports ; « maskable » : plein cadre bleu nuit, écusson dans la zone
          // sûre (cercle de 80 %). Mêmes noms de fichiers qu'avant : les applis installées gardent leurs adresses d'icônes et
          // Chrome (Android, ordinateur) remplace l'image à sa vérification du manifeste.
          icons: [
            { src: 'icon-192.png?v=95', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png?v=95', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png?v=95', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            // pas de icon.svg ici : Chrome sur ordinateur le prendrait à la place du grand écusson (maquette 95)
          ],
        },
        workbox: {
          navigateFallback: 'index.html',
          // Page d'essai autonome (public/essai-dictee/) : jamais remplacée par l'app, jamais installée d'avance.
          // API Supabase servie à la même adresse que l'app (serveur maison) : une navigation vers /auth/v1/oauth/authorize
          // (branchement de Claude) doit atteindre le serveur, pas recevoir index.html du service worker.
          // /live/ : page de téléchargement de l'appli Android Nextar Live (APK, version.json), servie par Caddy à côté de l'app.
          // /suite/ : site de la suite Nextar (tutos, dépôt nextar-site), pages statiques servies par Caddy à côté de l'app.
          navigateFallbackDenylist: [/\/essai-dictee(\/|$)/, /\/nextar-videos(\/|$)/, /^\/live(\/|$)/, /^\/suite(\/|$)/, /^\/(auth|rest|functions|storage|realtime|graphql|pg)\//],
          // Première installation : la page ouverte passe tout de suite sous le service worker (hors ligne).
          clientsClaim: true,
          // Push de la veille (veille-sw.js, src/veilleSw.ts), puis réception des notifications (public/push-sw.js), qui lui
          // confie les messages de type « veille ».
          importScripts: ['veille-sw.js', 'push-sw.js'],
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          // Chaque fichier installé d'avance a son empreinte (révision), /assets/ compris : le service worker le redemande
          // alors au serveur (cache: 'reload'), jamais au cache du navigateur. Par défaut (vite-plugin-pwa : /^assets\//),
          // les /assets/ étaient pris dans ce cache : un 404 « immuable un an » reçu pendant la copie d'une version sur le
          // serveur y restait, et chaque installation suivante échouait dessus (appli bloquée sur l'ancienne version, 23/11).
          dontCacheBustURLsMatching: /(?!)/,
          // Lecteur de PDF (feuille de match, ~1,8 Mo avec son worker) : pas installé d'avance pour tout le monde,
          // gardé en cache au premier import (ensuite disponible hors ligne).
          globIgnores: ['**/assets/pdf-*.js', '**/assets/pdf.worker*', '**/essai-dictee/**'],
          runtimeCaching: [
            {
              urlPattern: ({ url }) => /\/assets\/pdf(\.worker\.min)?-[\w-]+\.m?js$/.test(url.pathname),
              handler: 'CacheFirst',
              options: { cacheName: 'pdfjs', expiration: { maxEntries: 6 } },
            },
            // SQLite WASM (mode avancé de « Poser une question », ~650 Ko) : jamais installé d'avance, gardé en cache au
            // premier usage (les questions enregistrées se relancent ensuite hors ligne).
            {
              urlPattern: ({ url }) => /\/assets\/sql-wasm[\w.-]*\.wasm$/.test(url.pathname),
              handler: 'CacheFirst',
              options: { cacheName: 'sqlite-wasm', expiration: { maxEntries: 2 } },
            },
            {
              urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com',
              handler: 'CacheFirst',
              // Polices des styles de l'installation (src/uiStyle.ts) en plus de JetBrains Mono : de la place pour leurs fichiers.
              options: { cacheName: 'google-fonts', expiration: { maxEntries: 60, maxAgeSeconds: 31536000 } },
            },
          ],
        },
      }),
    ],
    server: { host: true, https },
  }
})
