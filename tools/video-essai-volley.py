#!/usr/bin/env python3
"""Petite vidéo d'essai du volley (public/essai/match-essai-volley.mp4) : un terrain DESSINÉ vu de dessus, deux fois six
points de couleur et un ballon. Aucune image réelle, aucune personne.

20 échanges de 9 s (mêmes valeurs que src/demoVolleyMatches.ts : ECHANGE, ECHANGES, GESTE_A). Échanges pairs (0, 2…) :
l'équipe de droite sert, celle de gauche reçoit (2 s), passe (3 s) et attaque (4 s), celle de droite défend (5 s) ;
échanges impairs : l'inverse.

    python3 tools/video-essai-volley.py      (Pillow et ffmpeg)
"""
import math
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H, FPS, ECHANGE, ECHANGES = 640, 360, 25, 9, 20
S = 2  # dessin en double, réduit ensuite : bords lisses
SORTIE = Path(__file__).resolve().parent.parent / "public/essai/match-essai-volley.mp4"
X0, Y0, X1, Y1 = 80, 60, 560, 300  # terrain 18 m x 9 m
M = (X1 - X0) / 18  # px par mètre

# Places de l'équipe de gauche (m depuis le fond gauche et le bord haut) : défense au fond, puis les trois du filet.
BASE = [(2.2, 7.3), (1.8, 4.5), (2.2, 1.7), (7.6, 1.6), (7.9, 4.5), (7.6, 7.4)]
RECEVEUR, PASSEUR, ATTAQUANT, DEFENSEUR = 1, 4, 3, 2


def police(t):
    for f in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(f, t * S)
        except OSError:
            pass
    return ImageFont.load_default()


PETITE = police(12)


def m2p(x, y):
    return (X0 + x * M) * S, (Y0 + y * M) * S


def cote(x, y, droite):
    """Même place pour l'équipe de droite (demi-tour du terrain)."""
    return (18 - x, 9 - y) if droite else (x, y)


def doux(u):
    u = min(1, max(0, u))
    return u * u * (3 - 2 * u)


def trajet(t, recoit_droite):
    """Ballon à t (s dans l'échange) : x, y (m) et hauteur (0 à 1)."""
    r = recoit_droite
    pts = [
        (0.0, cote(-0.8, 7.0, not r), 0.0),
        (1.0, cote(-0.8, 7.0, not r), 0.0),  # service
        (2.0, cote(*BASE[RECEVEUR], r), 0.9),  # réception
        (3.0, cote(*BASE[PASSEUR], r), 0.8),  # passe
        (4.0, cote(8.2, 1.4, r), 0.9),  # attaque
        (5.0, cote(*BASE[DEFENSEUR], not r), 0.25),  # défense
        (6.2, cote(4.2, 4.5, not r), 0.9),
        (7.2, cote(2.4, 6.0, not r), 0.0),
        (9.0, cote(2.4, 6.0, not r), 0.0),
    ]
    for (ta, a, _), (tb, b, h) in zip(pts, pts[1:]):
        if t <= tb:
            u = (t - ta) / (tb - ta)
            return a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 4 * h * u * (1 - u)
    return (*pts[-1][1], 0)


def joueurs(t, k, droite, recoit):
    out = []
    for i, (x, y) in enumerate(BASE):
        x += 0.16 * math.sin(1.7 * (t + k) + i * 2.1)
        y += 0.16 * math.cos(1.3 * (t + k) + i * 1.3)
        if recoit and i == ATTAQUANT:  # course d'élan
            e = doux((t - 2.6) / 1.4) - doux((t - 4.4) / 1.2)
            r = doux((t - 1.2) / 1.2) - doux((t - 2.6) / 1.4)
            x, y = x + 0.5 * e - 2.2 * r, y - 0.2 * e
        if not recoit and i in (4, 5):  # contre
            e = doux((t - 3.0) / 0.9) - doux((t - 4.6) / 1.0)
            x, y = x + 0.6 * e, y + (7.3 - y) * (0.9 if i == 5 else 0.72) * e
        if not recoit and i == 0:  # serveur, revient sur le terrain
            e = 1 - doux((t - 1.1) / 1.4)
            x, y = x - 3.2 * e, y - 0.3 * e
        out.append(cote(x, y, droite))
    return out


def rond(d, x, y, r, **kw):
    d.ellipse((x - r * S, y - r * S, x + r * S, y + r * S), **kw)


def fond():
    im = Image.new("RGB", (W * S, H * S), "#1f4e79")
    d = ImageDraw.Draw(im)
    d.rectangle((*m2p(-1.8, -1.6), *m2p(19.8, 10.6)), fill="#2a6a9e")
    d.rectangle((*m2p(0, 0), *m2p(18, 9)), fill="#d98a4b", outline="white", width=3 * S)
    d.rectangle((*m2p(6, 0), *m2p(12, 9)), fill="#cf7a3a")
    d.rectangle((*m2p(0, 0), *m2p(18, 9)), outline="white", width=3 * S)
    for x in (6, 12):  # lignes des 3 m
        d.line((*m2p(x, 0), *m2p(x, 9)), fill="white", width=2 * S)
    d.line((*m2p(9, -0.6), *m2p(9, 9.6)), fill="#12263a", width=5 * S)  # filet
    d.line((*m2p(9, -0.6), *m2p(9, 9.6)), fill="white", width=2 * S)
    return im


def main():
    base = fond()
    ff = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
         "-threads", "2", "-c:v", "libx264", "-preset", "slow", "-crf", "30", "-g", "50", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(SORTIE)],
        stdin=subprocess.PIPE)
    for n in range(ECHANGE * ECHANGES * FPS):
        s = n / FPS
        k, t = int(s // ECHANGE), s % ECHANGE
        recoit_droite = k % 2 == 1
        im = base.copy()
        d = ImageDraw.Draw(im)
        for droite, c in ((False, "#f4f7fb"), (True, "#17324d")):
            for x, y in joueurs(t, k, droite, droite == recoit_droite):
                px, py = m2p(x, y)
                rond(d, px, py, 8, fill=c, outline="#0b1a2a" if not droite else "white", width=2 * S)
        bx, by, h = trajet(t, recoit_droite)
        px, py = m2p(bx, by)
        rond(d, px + 3 * S, py + 3 * S, 4, fill="#8a5227")
        rond(d, px, py - 26 * h * S, 4.5 + 2.5 * h, fill="#ffd84d", outline="#7a5b00", width=S)
        d.text((W * S / 2, 24 * S), f"VIDÉO D’ESSAI · VOLLEY · {int(s) // 60}:{int(s) % 60:02d}", font=PETITE, fill="white", anchor="mm")
        ff.stdin.write(im.resize((W, H), Image.LANCZOS).tobytes())
    ff.stdin.close()
    if ff.wait():
        raise SystemExit("ffmpeg a échoué")
    print(SORTIE, SORTIE.stat().st_size, "octets")


if __name__ == "__main__":
    main()
