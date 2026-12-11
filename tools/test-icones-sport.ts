// Test des icônes et du logo Nextar (écusson du 30/11/2026 ; tools/icones-sport.py, vite.config.ts : sportPublicDir) : jeu
// complet d'icônes dans public/ (tailles, transparence), les mêmes pour tous les sports (aucune copie dans public-sport/) ;
// écusson repris tel quel du fichier (icône, favicon, en-tête, écran d'ouverture) ; logo horizontal sans ligne de texte en
// plus ; nom de chaque sport en tracés ; écran d'ouverture : nom du sport fini d'animer avant la fin de l'animation
// (normale et courte).
//
//   npx jiti tools/test-icones-sport.ts
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { LOGIN_MIN_MS, MIN_MS } from '../src/splash'
import { SPORT_WORDS } from '../src/sportWordmark'

const root = resolve(__dirname, '..')
const pub = join(root, 'public')
const read = (f: string) => readFileSync(join(root, f), 'utf8')

/** Largeur, hauteur et type de couleur (2 : RGB opaque ; 6 : RGBA) d'un PNG, lus dans son en-tête. */
function png(file: string) {
  const b = readFileSync(file)
  assert.equal(b.toString('latin1', 1, 4), 'PNG', `${file} : pas un PNG`)
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), color: b[25] }
}

// L'écusson détouré : « NEXTAR » de sa bande (tracé), X, étoile filante.
const shield = read('public/brand/nextar-pictogramme.svg')
const band = shield.match(/<path d="(M-120\.6 -99\.4[^"]+)" fill="#0A182D"\/>/)?.[1]
assert.ok(band, '« NEXTAR » de la bande introuvable dans public/brand/nextar-pictogramme.svg')
const STAR = 'M407.71,131.10 L351.49,137.70 L318.78,91.51'
const X = 'M129,161 h69 L359,391 h-69 Z'
assert.ok(shield.includes(STAR) && shield.includes(X), 'écusson : X et étoile')
assert.ok(shield.includes('#9BDCFA') && shield.includes('#4CC3F5') && shield.includes('#0A182D'), 'écusson : bleu ciel et bleu nuit')
for (const f of ['public/brand/nextar-pictogramme.svg', 'public/brand/nextar.svg', 'public/brand/nextar-sombre.svg', 'public/icon.svg', 'public/favicon.svg'])
  assert.ok(!/<text\b/.test(read(f)), `${f} : texte en <text> (doit être en tracés)`)

// Icône : l'écusson (même bande, même X, même étoile) sur le carré arrondi bleu nuit.
const icon = read('public/icon.svg')
assert.ok(icon.includes(STAR) && icon.includes(X), 'icon.svg : X et étoile de l’écusson')
assert.ok(/<rect width="512" height="512" rx="\d+" fill="url\(#bgi\)"\/>/.test(icon), 'icon.svg : carré arrondi')
assert.ok(icon.includes('#9BDCFA') && icon.includes('#4CC3F5'), 'icon.svg : dégradé bleu ciel absent')
assert.deepEqual(png(join(pub, 'icon-192.png')), { w: 192, h: 192, color: 6 }, 'icon-192.png')
assert.deepEqual(png(join(pub, 'icon-512.png')), { w: 512, h: 512, color: 6 }, 'icon-512.png')
assert.deepEqual(png(join(pub, 'icon-maskable-512.png')), { w: 512, h: 512, color: 2 }, 'maskable opaque')
assert.deepEqual(png(join(pub, 'apple-touch-icon.png')), { w: 180, h: 180, color: 2 }, 'apple-touch-icon opaque')
assert.deepEqual(png(join(pub, 'favicon-32.png')), { w: 32, h: 32, color: 6 }, 'favicon-32.png')
assert.deepEqual(png(join(pub, 'favicon-16.png')), { w: 16, h: 16, color: 6 }, 'favicon-16.png')
assert.ok(read('public/favicon.svg').includes('<path d="M120,150 h92 L372,400 h-92 Z"'), 'favicon.svg : version simplifiée (X épais)')

// Les mêmes pour tous les sports : aucune icône propre à un sport (public-sport/<sport>/ remplacerait celle de public/).
const files = ['icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon.svg', 'favicon-32.png', 'favicon-16.png']
for (const sport of Object.keys(SPORT_WORDS)) for (const f of files) assert.ok(!existsSync(join(root, 'public-sport', sport, f)), `public-sport/${sport}/${f} : l'icône ne change pas selon le sport`)

// Logo horizontal (clair, sombre) : écusson + mot « Nextar » (le X en étoile filante), sans la ligne de texte de la maquette.
const word = read('public/brand/nextar.svg')
const letters = 'M61.68 262H97.3V122.38L177.64 262H217.42V69.86H181.8V209.74L102.24 69.86H61.68Z'
for (const [f, svg] of [['nextar.svg', word], ['nextar-sombre.svg', read('public/brand/nextar-sombre.svg')]] as const) {
  assert.ok(svg.includes(letters), `${f} : mot « Nextar »`)
  assert.ok(svg.includes('translate(83.04 114.96) scale(0.3)'), `${f} : écusson`)
  assert.ok(!/fill="#(5E6B7B|8E9BAA)"/.test(svg), `${f} : ligne « club · joueurs · vidéo » retirée`)
}

// L'écusson dessiné dans l'appli (en-tête, connexion) et sur l'écran d'ouverture : le même tracé que le fichier.
const brandTsx = read('src/components/Brand.tsx')
const html = read('index.html')
assert.ok(brandTsx.includes(band) && brandTsx.includes(STAR), 'Brand.tsx : écusson repris tel quel')
assert.ok(html.includes(band) && html.includes('class="sp-bg"') && html.includes('class="sp-star"'), 'index.html : écusson animé')

assert.equal(SPORT_WORDS.handball.text, 'HANDBALL')
assert.equal(SPORT_WORDS.volley.text, 'VOLLEY')
for (const s of Object.values(SPORT_WORDS)) assert.ok(s.d.length > 100 && s.bottom > 215, `${s.text} : tracé du nom du sport`)

// Écran d'ouverture : emplacements du nom du sport, et son animation finie avant l'entrée la plus rapide.
assert.ok(html.includes('viewBox="%SPORT_WORD_BOX%"') && html.includes('d="%SPORT_WORD_PATH%"'), 'index.html : nom du sport absent')
const anim = html.match(/\.sp-sport\{[^}]*animation:sp-sport calc\(([\d.]+)s\*var\(--sp-d\)\) [\w-]+ calc\(([\d.]+)s\*var\(--sp-d\)\)/)
assert.ok(anim, 'animation .sp-sport introuvable')
const end = (Number(anim[1]) + Number(anim[2])) * 1000
const short = Number(html.match(/#splash\.sp-short\{--sp-d:([\d.]+)\}/)?.[1])
assert.ok(end <= MIN_MS, `nom du sport fini à ${end} ms, après MIN_MS`)
assert.ok(short > 0 && end * short <= LOGIN_MIN_MS, `animation courte : nom du sport fini à ${end * short} ms, après LOGIN_MIN_MS`)

console.log('✓ écusson Nextar : icônes communes à tous les sports, tailles, écusson repris tel quel, logo horizontal, noms des sports, écran d’ouverture')
