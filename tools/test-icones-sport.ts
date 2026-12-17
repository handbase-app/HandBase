// Test des icônes et du logo Nextar (écusson du 30/11/2026, jeu de logos de la suite du 15/12 ; tools/icones-sport.py,
// vite.config.ts : sportPublicDir) : jeu complet d'icônes dans public/ (tailles, transparence), les mêmes pour tous les
// sports (aucune copie dans public-sport/) ; écusson repris tel quel du fichier (icône, favicon, en-tête, écran
// d'ouverture), bande « NEXTAR » à la même hauteur partout (celle des applis filles depuis le 15/12) ; logo horizontal
// sans ligne de texte en plus ; nom de chaque sport en tracés ; écran d'ouverture : nom du sport fini d'animer avant la
// fin de l'animation (normale et courte).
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

// L'écusson détouré : « NEXTAR » de sa bande (tracé), X à deux barres (blanche, puis bleu ciel par-dessus), sans étoile
// filante ni traînée depuis le 12/12 (maquette 15c), croisement remonté au milieu de l'écusson.
const shield = read('public/brand/nextar-pictogramme.svg')
const band = shield.match(/<path d="(M-120\.6 -99\.4[^"]+)" fill="#0A182D"\/>/)?.[1]
assert.ok(band, '« NEXTAR » de la bande introuvable dans public/brand/nextar-pictogramme.svg')
const STAR = 'M407.71,131.10 L351.49,137.70 L318.78,91.51'
const TRAIL = 'A30.19,30.19'
const X = '<path d="M129,161 h69 L359,391 h-69 Z" fill="#F9F9FA"/><path d="M290,161 h69 L198,391 h-69 Z" fill="url(#mt)"/>'
// Le même X dans les fichiers du jeu de logos de la suite (15/12) : identifiants de dégradé propres à chaque fichier ;
// barre « \ » blanche sur l'écusson bleu nuit, bleu nuit sur l'écusson blanc (version claire).
const X_KIT = /<path d="M129,161 h69 L359,391 h-69 Z" fill="#(F9F9FA|0A182D)"\/><path d="M290,161 h69 L198,391 h-69 Z" fill="url\(#[\w-]+\)"\/>/
const X_MID = 'translate(0 23) scale(0.6) translate(-244 -276)'
// Bande « NEXTAR » de l'écusson (15/12 : alignée sur celle des applis filles, 83,6 sous le haut de l'écusson, au lieu de
// 98,56) : la même dans tous les dessins de l'écusson, jamais l'ancienne.
const BAND = 'H151.08 V-92.4 H-151.08 Z'
const OLD_BAND = 'V-77.44'
const sameBand = (f: string, svg: string) => {
  assert.ok(svg.includes(BAND), `${f} : bande « NEXTAR » de l'écusson pas à la hauteur du 15/12`)
  assert.ok(!svg.includes(OLD_BAND), `${f} : ancienne bande « NEXTAR » (trop haute) restée`)
}
const noStar = (f: string, svg: string) => {
  assert.ok(!svg.includes(STAR) && !svg.includes(TRAIL) && !svg.includes('A18.91,18.91') && !svg.includes('M589.56'), `${f} : étoile filante ou traînée restée`)
  assert.ok(!/id="(sp-)?(cm|wc)"/.test(svg), `${f} : dégradé de traînée resté`)
}
assert.ok(shield.includes(X), 'écusson : X à deux barres')
assert.ok(shield.includes('<g transform="translate(0 23) scale(0.6) translate(-244 -276)">'), 'écusson : X au milieu (maquette 15c)')
sameBand('nextar-pictogramme.svg', shield)
noStar('nextar-pictogramme.svg', shield)
assert.ok(shield.includes('#9BDCFA') && shield.includes('#4CC3F5') && shield.includes('#0A182D'), 'écusson : bleu ciel et bleu nuit')
for (const f of ['public/brand/nextar-pictogramme.svg', 'public/brand/nextar.svg', 'public/brand/nextar-sombre.svg', 'public/icon.svg', 'public/favicon.svg'])
  assert.ok(!/<text\b/.test(read(f)), `${f} : texte en <text> (doit être en tracés)`)

// Icône (version sombre du jeu de logos du 15/12) : l'écusson (même bande, même X) sur le carré arrondi bleu nuit.
const icon = read('public/icon.svg')
assert.ok(X_KIT.test(icon) && icon.includes(`<g transform="${X_MID}">`) && icon.includes(band), 'icon.svg : X et « NEXTAR » de l’écusson')
sameBand('icon.svg', icon)
noStar('icon.svg', icon)
assert.ok(/<rect width="512" height="512" rx="\d+" fill="#0A182D"\/>/.test(icon), 'icon.svg : carré arrondi bleu nuit')
assert.ok(icon.includes('#9BDCFA') && icon.includes('#4CC3F5'), 'icon.svg : dégradé bleu ciel absent')
assert.deepEqual(png(join(pub, 'icon-192.png')), { w: 192, h: 192, color: 6 }, 'icon-192.png')
assert.deepEqual(png(join(pub, 'icon-512.png')), { w: 512, h: 512, color: 6 }, 'icon-512.png')
assert.deepEqual(png(join(pub, 'icon-maskable-512.png')), { w: 512, h: 512, color: 2 }, 'maskable opaque')
assert.deepEqual(png(join(pub, 'apple-touch-icon.png')), { w: 180, h: 180, color: 2 }, 'apple-touch-icon opaque')
assert.deepEqual(png(join(pub, 'favicon-32.png')), { w: 32, h: 32, color: 6 }, 'favicon-32.png')
assert.deepEqual(png(join(pub, 'favicon-16.png')), { w: 16, h: 16, color: 6 }, 'favicon-16.png')
const favicon = read('public/favicon.svg')
assert.ok(favicon.includes('<path d="M120,150 h92 L372,400 h-92 Z" fill="#F9F9FA"/><path d="M280,150 h92 L212,400 h-92 Z" fill="url(#mt)"/>'), 'favicon.svg : version simplifiée (X épais à deux barres)')
noStar('favicon.svg', favicon)

// Les mêmes pour tous les sports : aucune icône propre à un sport (public-sport/<sport>/ remplacerait celle de public/).
const files = ['icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon.svg', 'favicon-32.png', 'favicon-16.png']
for (const sport of Object.keys(SPORT_WORDS)) for (const f of files) assert.ok(!existsSync(join(root, 'public-sport', sport, f)), `public-sport/${sport}/${f} : l'icône ne change pas selon le sport`)

// Logo horizontal (clair, sombre) : écusson + mot « Nextar » (X à deux barres dans les deux), sans la ligne de texte de la maquette.
const word = read('public/brand/nextar.svg')
const letters = 'M61.68 262H97.3V122.38L177.64 262H217.42V69.86H181.8V209.74L102.24 69.86H61.68Z'
for (const [f, svg] of [['nextar.svg', word], ['nextar-sombre.svg', read('public/brand/nextar-sombre.svg')]] as const) {
  assert.ok(svg.includes(letters), `${f} : mot « Nextar »`)
  assert.ok(svg.includes(`<g transform="${X_MID}">`) && X_KIT.test(svg) && svg.includes(band), `${f} : écusson`)
  sameBand(f, svg)
  assert.ok(/<path d="M515\.9,118 h43\.2 L446\.3,262 h-43\.2 Z" fill="url\(#[\w-]+\)"\/>/.test(svg), `${f} : seconde barre du X du mot`)
  noStar(f, svg)
  assert.ok(!/fill="#(5E6B7B|8E9BAA)"/.test(svg), `${f} : ligne « club · joueurs · vidéo » retirée`)
}

// L'écusson dessiné dans l'appli (en-tête, connexion) et sur l'écran d'ouverture : le même tracé que le fichier.
const brandTsx = read('src/components/Brand.tsx')
const html = read('index.html')
assert.ok(brandTsx.includes(band) && brandTsx.includes('d="M290,161 h69 L198,391 h-69 Z"') && brandTsx.includes('translate(0 23) scale(0.6) translate(-244 -276)'), 'Brand.tsx : écusson repris tel quel')
sameBand('Brand.tsx', brandTsx)
// Plus de liseré blanc autour de l'écusson (15/12, comme le jeu de logos de la suite) : appli, ouverture, pictogramme.
for (const [nom, src] of [['Brand.tsx', brandTsx], ['index.html', read('index.html')], ['nextar-pictogramme.svg', shield]] as const)
  assert.ok(!/stroke(-w|W)idth="26"/.test(src), `${nom} : plus de liseré blanc autour de l'écusson`)
assert.ok(brandTsx.includes('d="M515.9,118 h43.2 L446.3,262 h-43.2 Z"') && !brandTsx.includes('M589.56') && !brandTsx.includes(TRAIL) && !brandTsx.includes('A18.91'), 'Brand.tsx : mot « Nextar » à deux barres, sans étoile')
assert.ok(html.includes(band) && html.includes('class="sp-bg"') && html.includes('class="sp-x2"'), 'index.html : écusson animé')
sameBand('index.html', html)
assert.ok(html.includes('<path d="M515.9,118 h43.2 L446.3,262 h-43.2 Z" fill="url(#sp-st)"/>'), 'index.html : seconde barre du X du mot')
noStar('index.html', html)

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
