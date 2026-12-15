#!/usr/bin/env python3
"""
Icônes de l'appli : l'écusson Nextar (choisi le 30/11/2026, forme classique à pointe : bande bleu ciel « NEXTAR », X à
deux barres, blanche et bleu ciel, sans étoile filante depuis le 12/12, bleu nuit), le MÊME pour tous les sports. Le sport reste écrit dans le nom sous l'icône (« Nextar Hand »,
« Nextar Volley » : vite.config.ts), sur l'écran d'ouverture (index.html) et sur l'écran de connexion (NextarLogo,
src/components/Brand.tsx), en tracés repris de src/sportWordmark.ts.

Depuis le 15/12/2026, les icônes viennent du jeu de logos de la suite Nextar (validé, version SOMBRE ;
généré à part, hors de ce dépôt), copiées telles quelles dans public/, SVG et PNG :
  - public/icon.svg, icon-192.png, icon-512.png   icône (carré arrondi bleu nuit, coins transparents) ;
  - public/icon-maskable-512.png                   icône « maskable » (enregistrée en RGB : elle est opaque) ;
  - public/apple-touch-icon.png                    icône carrée 180 px (enregistrée en RGB : elle est opaque) ;
  - public/favicon.svg, favicon-32.png, favicon-16.png   favicon simplifié (sans mot) ;
  - public/brand/nextar.svg, nextar-sombre.svg     logo horizontal, fond clair / fond sombre.
Reste propre à l'appli : public/brand/nextar-pictogramme.svg, l'écusson détouré avec son liseré blanc (en-tête, connexion,
écran d'ouverture : src/components/Brand.tsx, index.html), bande « NEXTAR » à la hauteur du jeu de la suite.

Le script ne sert donc plus qu'en secours, avec --png (sans quoi il ne touche à aucun PNG : ceux du jeu de la suite
seraient remplacés par un rendu différent). Le dessin n'est jamais refait ici ; avec --png, il tire les PNG des SVG de
public/ (icon.svg, favicon.svg, brand/nextar-pictogramme.svg) :
  - icon-192.png, icon-512.png   icon.svg en PNG (Chrome Android exige 192 et 512) ;
  - icon-maskable-512.png        plein cadre bleu nuit, écusson réduit pour tenir dans la zone sûre (cercle central de
                                 80 %, un peu de marge en plus), centré sur ce cercle ;
  - apple-touch-icon.png         180 px, opaque, plein cadre (iOS arrondit lui-même les coins) ;
  - favicon-32.png, favicon-16.png  favicon.svg en PNG.
Rendu : Google Chrome sans tête (déjà sur la machine), puis Pillow (recadrage, PNG opaques).

Option --mots : régénère aussi src/sportWordmark.ts (nom de chaque sport en tracés, aux coordonnées du mot « Nextar »),
avec fontTools (pip install fonttools, au besoin dans un venv) et la police Noto Sans Bold (libre, OFL) de la machine.
Seulement pour ajouter un sport : les tracés existants ne changent pas.

    python3 tools/icones-sport.py --png           # depuis la racine du dépôt (secours : remplace les PNG du jeu de la suite)
    python3 tools/icones-sport.py --mots [--font /chemin/Police-Bold.ttf]
"""
import argparse
import io
import math
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / 'public'
ICON = PUB / 'icon.svg'
FAVICON = PUB / 'favicon.svg'
SHIELD = PUB / 'brand/nextar-pictogramme.svg'
DEFAULT_FONT = '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf'
CHROME = shutil.which('google-chrome') or shutil.which('chromium') or 'google-chrome'

SAFE_RADIUS = 0.4 * 512  # zone sûre des icônes « maskable » : cercle de 80 % du côté
SAFE_MARGIN = 0.94  # un peu de marge en plus dans ce cercle
# Fond plein cadre (maskable, apple-touch) : le bleu nuit de l'icône (même dégradé que son carré arrondi).
BG = '<linearGradient id="bgm" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#0A182D"/><stop offset="1" stop-color="#1A3C46"/></linearGradient>'

# Noms des sports (écran d'ouverture, connexion) : placement d'origine (maquette du 25/10/2026, icône 512 : mot « Nextar »
# à x 36, y 150, 440 × 155, viewBox du mot 0 0 965 340 ; nom du sport centré dessous).
WORD_BOX = (36.0, 150.0, 440.0, 155.0, (0.0, 0.0, 965.0, 340.0))
SPORTS = {
    'handball': {'text': 'HANDBALL', 'size': 54, 'spacing': 9, 'baseline': 384},
    'volley': {'text': 'VOLLEY', 'size': 64, 'spacing': 14, 'baseline': 388},
}


def fmt(v: float) -> str:
    s = f'{v:.2f}'.rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


# ---------- Rendu ----------


def render(svgs: dict[str, tuple[str, int, bool]]) -> dict[str, bytes]:
    """{nom: (svg, côté, opaque)} → {nom: PNG}. Chrome dessine le SVG directement à la taille voulue (pas de réduction)."""
    out = {}
    with tempfile.TemporaryDirectory() as tmp:
        t = Path(tmp)
        for name, (svg, size, opaque) in svgs.items():
            (t / f'{name}.svg').write_text(svg)
            (t / f'{name}.html').write_text(
                f'<!doctype html><html><body style="margin:0;background:transparent">'
                f'<img src="{name}.svg" width="{size}" height="{size}" style="display:block"></body></html>'
            )
            shot = t / f'{name}.png'
            subprocess.run(
                [
                    CHROME, '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
                    f'--user-data-dir={t / "profil"}', '--hide-scrollbars', '--force-device-scale-factor=1',
                    '--default-background-color=00000000', '--window-size=600,600', f'--screenshot={shot}',
                    (t / f'{name}.html').as_uri(),
                ],
                capture_output=True,
                check=True,
                timeout=90,
            )
            im = Image.open(shot).convert('RGBA').crop((0, 0, size, size))
            if opaque:
                if im.getextrema()[3][0] < 255:
                    raise SystemExit(f'{name} : des pixels transparents dans une icône opaque')
                im = im.convert('RGB')
            buf = io.BytesIO()
            im.save(buf, 'PNG', optimize=True)
            out[name] = buf.getvalue()
    return out


# ---------- Écusson dans la zone sûre ----------


def outline_points(d: str, steps: int = 64):
    """Points du contour de l'écusson (commandes absolues M, H, V, Q, C, Z de ses fichiers)."""
    toks = re.findall(r'[MHVQCZ]|-?\d*\.?\d+', d)
    pts, i, cmd, cur = [], 0, None, (0.0, 0.0)

    def num():
        nonlocal i
        v = float(toks[i])
        i += 1
        return v

    while i < len(toks):
        if re.match(r'[A-Z]', toks[i]):
            cmd = toks[i]
            i += 1
        if cmd == 'M':
            cur = (num(), num())
            pts.append(cur)
        elif cmd == 'H':
            cur = (num(), cur[1])
            pts.append(cur)
        elif cmd == 'V':
            cur = (cur[0], num())
            pts.append(cur)
        elif cmd == 'Q':
            c, e = (num(), num()), (num(), num())
            for s in range(1, steps + 1):
                u = s / steps
                pts.append(tuple((1 - u) ** 2 * cur[k] + 2 * (1 - u) * u * c[k] + u * u * e[k] for k in (0, 1)))
            cur = e
        elif cmd == 'C':
            c1, c2, e = (num(), num()), (num(), num()), (num(), num())
            for s in range(1, steps + 1):
                u = s / steps
                pts.append(tuple((1 - u) ** 3 * cur[k] + 3 * (1 - u) ** 2 * u * c1[k] + 3 * (1 - u) * u * u * c2[k] + u ** 3 * e[k] for k in (0, 1)))
            cur = e
        elif cmd == 'Z':
            pass
    return pts


def maskable_svg(shield: str) -> tuple[str, float]:
    """Plein cadre bleu nuit + écusson détouré, réduit et centré pour tenir dans la zone sûre (cercle de 80 %)."""
    m = re.match(r'<svg[^>]*viewBox="([-\d. ]+)"[^>]*>(.*)</svg>\s*$', shield, re.S)
    if not m:
        raise SystemExit(f'{SHIELD} : <svg viewBox> introuvable')
    vb = [float(v) for v in m.group(1).split()]
    body = m.group(2)
    # Contour (premier tracé) et son liseré blanc (trait de 26, joints arrondis : un disque de 13 autour du contour).
    d = re.search(r'<path d="([^"]+)" fill="#F9F9FA" stroke="#F9F9FA" stroke-width="([\d.]+)"', body)
    if not d:
        raise SystemExit(f'{SHIELD} : contour de l\'écusson introuvable')
    pts, half = outline_points(d.group(1)), float(d.group(2)) / 2
    # Centre du cercle sur l'axe de l'écusson, à la hauteur qui demande le plus petit cercle (la pointe et les coins du
    # haut à égale distance) : l'écusson y est un peu plus bas que le milieu, son poids (le haut, plus large) au centre.
    best = min(((max(math.hypot(x, y - cy) for x, y in pts) + half, cy) for cy in [v / 10 for v in range(-1000, 1001)]))
    r, cy = best
    k = SAFE_RADIUS * SAFE_MARGIN / r
    tr = f'translate(256 256) scale({k:.4f}) translate(0 {fmt(-cy)})'
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">'
        f'<defs>{BG}</defs><rect width="512" height="512" fill="url(#bgm)"/>'
        f'<g transform="{tr}"><svg x="{fmt(vb[0])}" y="{fmt(vb[1])}" width="{fmt(vb[2])}" height="{fmt(vb[3])}" viewBox="{m.group(1)}">{body}</svg></g></svg>\n'
    )
    return svg, k


# ---------- Noms des sports (option --mots) ----------


def sport_words(font_path: str) -> str:
    from fontTools.pens.boundsPen import BoundsPen
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    from fontTools.svgLib.path import parse_path
    from fontTools.ttLib import TTFont

    font = TTFont(font_path)

    def outline(text: str, size: float, spacing: float, cx: float, baseline: float):
        """Texte → tracé SVG centré sur cx (encre, sans l'espacement après la dernière lettre), ligne de base à `baseline`."""
        gs = font.getGlyphSet()
        cmap = font.getBestCmap()
        k = size / font['head'].unitsPerEm
        names = [cmap[ord(c)] for c in text]
        xs, x = [], 0.0
        for i, n in enumerate(names):
            xs.append(x)
            x += gs[n].width * k + (spacing if i < len(names) - 1 else 0)
        bp = BoundsPen(gs)
        for n, gx in zip(names, xs):
            gs[n].draw(TransformPen(bp, (k, 0, 0, -k, gx, 0)))
        ix0, iy0, ix1, iy1 = bp.bounds
        dx = cx - (ix0 + ix1) / 2
        sp = SVGPathPen(gs, ntos=fmt)
        for n, gx in zip(names, xs):
            gs[n].draw(TransformPen(sp, (k, 0, 0, -k, gx + dx, baseline)))
        return sp.getCommands(), (ix0 + dx, iy0 + baseline, ix1 + dx, iy1 + baseline)

    wx, wy, ww, wh, vb = WORD_BOX
    s = min(ww / vb[2], wh / vb[3])
    ox = wx + (ww - vb[2] * s) / 2 - vb[0] * s
    oy = wy + (wh - vb[3] * s) / 2 - vb[1] * s
    ts = [
        '// Généré par tools/icones-sport.py (ne pas modifier à la main) : nom de chaque sport en tracés (Noto Sans Bold),',
        "// aux coordonnées du mot « Nextar » (viewBox de index.html et de NextarWordmark : « 50 60 870 215 »), placé comme",
        "// sur l'ancienne icône. Sert à l'écran d'ouverture (index.html, vite.config.ts) et à la connexion (NextarLogo).",
        '',
        'export interface SportWord {',
        '  /** Texte écrit (capitales). */',
        '  text: string',
        '  /** Tracé, unités du mot « Nextar ». */',
        '  d: string',
        '  /** Bas de l\'encre du tracé (unités du mot), pour cadrer le viewBox. */',
        '  bottom: number',
        '}',
        '',
        'export const SPORT_WORDS: Record<string, SportWord> = {',
    ]
    for sport, c in SPORTS.items():
        d, (_, _, _, ty1) = outline(c['text'], c['size'], c['spacing'], 256, c['baseline'])
        inv = (1 / s, 0, 0, 1 / s, -ox / s, -oy / s)
        sp = SVGPathPen(None, ntos=fmt)
        parse_path(d, TransformPen(sp, inv))
        ts.append(f"  {sport}: {{ text: '{c['text']}', d: '{sp.getCommands()}', bottom: {fmt((ty1 - oy) / s)} }},")
    ts.append('}')
    return '\n'.join(ts) + '\n'


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--png', action='store_true', help='secours : refaire les PNG depuis les SVG de public/ (remplace ceux du jeu de la suite)')
    ap.add_argument('--mots', action='store_true', help='régénérer aussi src/sportWordmark.ts (fontTools)')
    ap.add_argument('--font', default=DEFAULT_FONT, help=f'police grasse des noms de sport (défaut : {DEFAULT_FONT})')
    args = ap.parse_args()
    if not args.png and not args.mots:
        ap.error('rien à faire : les PNG viennent du jeu de logos de la suite (15/12) ; --png pour les refaire quand même, --mots pour les noms de sport')
    if args.png:
        make_pngs()
    if args.mots:
        (ROOT / 'src/sportWordmark.ts').write_text(sport_words(args.font))
        print('src/sportWordmark.ts')


def make_pngs():
    icon, favicon, shield = ICON.read_text(), FAVICON.read_text(), SHIELD.read_text()
    # iOS : plein cadre opaque (il arrondit lui-même) : le carré arrondi de l'icône devient un carré.
    square, n = re.subn(r'(<rect width="512" height="512") rx="[\d.]+"', r'\1', icon, count=1)
    if n != 1:
        raise SystemExit(f'{ICON} : carré arrondi du fond introuvable')
    mask, k = maskable_svg(shield)
    pngs = render(
        {
            'icon-192': (icon, 192, False),
            'icon-512': (icon, 512, False),
            'apple-touch-icon': (square, 180, True),
            'icon-maskable-512': (mask, 512, True),
            'favicon-32': (favicon, 32, False),
            'favicon-16': (favicon, 16, False),
        }
    )
    for name, data in pngs.items():
        (PUB / f'{name}.png').write_bytes(data)
        print(f'public/{name}.png')
    print(f'(maskable : écusson à l\'échelle {k:.3f} de son fichier)')


if __name__ == '__main__':
    main()
