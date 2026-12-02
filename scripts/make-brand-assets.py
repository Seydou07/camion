"""Génère les déclinaisons du logo ABL à partir du JPEG source (fond noir).

Usage (depuis la racine du projet) :
    python scripts/make-brand-assets.py docs/brand/logo-source.jpeg <dossier-de-sortie>
puis copier :
    logo.png, mark.png              -> public/brand/
    icon-192.png, icon-512.png,
    apple-touch-icon.png            -> public/
    favicon.ico                     -> src/app/
Dépendances : Pillow, numpy. Si le logo change de couleur ou de mise en page,
ajuster TEAL et la coupe du symbole (alpha[:, :365]).
"""
import sys
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

src, out = sys.argv[1], sys.argv[2]
TEAL = (0, 173, 153)          # #00AD99, couleur mesurée sur le logo
DARK = (11, 15, 20)           # #0b0f14, fond de la barre latérale

rgb = np.asarray(Image.open(src).convert("RGB")).astype(float)
lum = rgb.max(axis=2)
# Alpha progressif : noir -> transparent, turquoise -> opaque (bords lissés)
alpha = np.clip((lum - 40) / (150 - 40), 0, 1)

def rendre(a, couleur, scale=4):
    """Image RGBA de couleur unie, suréchantillonnée pour des bords nets."""
    h, w = a.shape
    big = Image.fromarray((a * 255).astype("uint8"), "L").resize((w * scale, h * scale), Image.LANCZOS)
    big = big.filter(ImageFilter.GaussianBlur(scale * 0.35))
    img = Image.new("RGBA", big.size, couleur + (0,))
    img.putalpha(big)
    return img

def rogner(img, marge=0.04):
    box = img.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    img = img.crop(box)
    m = int(max(img.size) * marge)
    canvas = Image.new("RGBA", (img.width + 2 * m, img.height + 2 * m), (0, 0, 0, 0))
    canvas.paste(img, (m, m))
    return canvas

complet = rogner(rendre(alpha, TEAL), 0.02)
# Logo horizontal : hauteur 160 px (affiché à 32 px, net sur écrans haute densité)
h = 160
logo = complet.resize((round(complet.width * h / complet.height), h), Image.LANCZOS)
logo.save(f"{out}/logo.png", optimize=True)

# Symbole seul (cube) : colonnes 0..360 de la source
cube = rogner(rendre(alpha[:, :365], TEAL), 0.0)

def icone(taille, ratio, arrondi=0):
    fond = Image.new("RGBA", (taille, taille), DARK + (255,))
    if arrondi:
        masque = Image.new("L", (taille, taille), 0)
        ImageDraw.Draw(masque).rounded_rectangle([0, 0, taille - 1, taille - 1], radius=int(taille * arrondi), fill=255)
        fond.putalpha(masque)
    cote = int(taille * ratio)
    c = cube.copy()
    c.thumbnail((cote, cote), Image.LANCZOS)
    fond.alpha_composite(c, ((taille - c.width) // 2, (taille - c.height) // 2))
    return fond

cube_sq = icone(512, 0.92)
cube_sq_tr = cube.copy(); cube_sq_tr.thumbnail((256, 256), Image.LANCZOS)
cube_sq_tr.save(f"{out}/mark.png", optimize=True)

# Icônes PWA : symbole dans la zone de sécurité (≈ 60 %) pour le format « maskable »
icone(512, 0.58).convert("RGB").save(f"{out}/icon-512.png", optimize=True)
icone(192, 0.58).convert("RGB").save(f"{out}/icon-192.png", optimize=True)
icone(180, 0.62).convert("RGB").save(f"{out}/apple-touch-icon.png", optimize=True)
# Favicon : carré arrondi, symbole plus grand pour rester lisible à 16 px
fav = icone(256, 0.72, arrondi=0.22)
fav.save(f"{out}/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
fav.resize((64, 64), Image.LANCZOS).save(f"{out}/favicon-64.png")
print("ok", logo.size, cube.size)
