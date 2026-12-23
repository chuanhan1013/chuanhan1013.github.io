"""The face of the figure, cut out of the picture that it was made from, without the hair that was painted on it."""
import os, sys; sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from paths import WORK
import json, struct, numpy as np
from PIL import Image, ImageFilter
C = WORK
# ---- the picture on the face: a square cut out of the picture that the figure was made from
raw = open(C + 'figure.glb', 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]; j = json.loads(raw[20:20 + n]); v = j['bufferViews'][j['images'][0]['bufferView']]; at = 28 + n + v.get('byteOffset', 0)
open(C + 'figure_all.png', 'wb').write(raw[at:at + v['byteLength']]); im = Image.open(C + 'figure_all.png').convert('RGB'); W, H = im.size
CROP = (276, 120, 472)
def bare(im):
    """The picture shows the hair too, and its shadow. The hair is a thing of its own here, so skin takes its place."""
    a = np.asarray(im, 'f4') / 255; h, w, _ = a.shape; y, x = np.mgrid[:h, :w]; x, y = x + CROP[0], y + CROP[1]
    # a lock of hair touches one brow: the free one stands for both
    a = a.copy(); r = slice(308 - CROP[1], 358 - CROP[1]); n = np.arange(24, 143); a[r, 511 - CROP[0] + 24:511 - CROP[0] + 143] = a[r][:, 511 - CROP[0] - n]
    grow = lambda m, n: np.asarray(Image.fromarray(m.astype('u1') * 255).filter(ImageFilter.MaxFilter(2 * n + 1))) > 0
    dark = a.mean(2) < .42; skin = (a[..., 0] - a[..., 2] > .13) & ~dark; side = np.abs(x - 511)
    brows = (side > 28) & (side < 137) & (y > 319) & (y < 357); eyes = (side > 20) & (side < 142) & (y >= 357) & (y < 414) | (side < 64) & (y > 474) & (y < 516)     # and the mouth
    # what is dark and hangs together with the top edge is hair; brows, eyes and the mouth stand free
    hair = np.zeros((h, w), bool); hair[0] = dark[0]
    while True:
        more = grow(hair, 1) & dark
        if more.sum() == hair.sum(): break
        hair = more
    keep = (skin & ~grow(hair, 11) & ~grow(~skin & ~brows & ~eyes & ~dark, 4) & ~grow(dark & ~hair & ~brows & ~eyes, 3)) | (brows & ~grow(hair, 2)) | eyes
    # the gaps are filled from their surroundings, first finely, then coarsely
    small = lambda b, r: np.dstack([np.asarray(Image.fromarray(b[..., k]).resize((max(1, w // r), max(1, h // r)), Image.BOX).resize((w, h), Image.BICUBIC)) for k in range(b.shape[2])])
    clean = keep & skin; fill = np.zeros_like(a); full = np.zeros((h, w, 1), 'f4')
    for r in (8, 16, 32, 64, 128):
        c, m = small(a * clean[..., None], r), np.clip(small(clean[..., None].astype('f4'), r), 0, None); new = np.clip((m - .1) / .4, 0, 1) * (1 - full); fill += c / np.maximum(m, 1e-3) * new; full += new
    fill += (1 - full) * np.median(a[clean], 0); fill = np.dstack([np.asarray(Image.fromarray((np.clip(fill[..., k], 0, 1) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(7)), 'f4') / 255 for k in range(3)])
    soft = np.asarray(Image.fromarray(keep.astype('u1') * 255).filter(ImageFilter.GaussianBlur(3)), 'f4')[..., None] / 255; soft = np.where(brows[..., None] | eyes[..., None], keep[..., None], np.clip(soft * 2 - 1, 0, 1) * keep[..., None])
    return np.clip(a * soft + fill * (1 - soft), 0, 1)
FACE = bare(im.crop((CROP[0], CROP[1], CROP[0] + CROP[2], CROP[1] + CROP[2]))); PLAIN = np.median(FACE[150:260, 180:290].reshape(-1, 3), 0)
def on_face(x, z):
    """Where a point of the head lies in the square, 0..1 from its lower left corner."""
    return np.c_[(512 + 1650 * x - CROP[0]) / CROP[2], 1 - (528 - 1633 * z - CROP[1]) / CROP[2]]
linear = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
# the picture was painted in full light; the light of the rooms comes on top, so its colours have to be darker
def tone(c, k=.72, more=1.12): c = np.asarray(c, float); g = c @ np.array([.2126, .7152, .0722]); return np.clip(g[..., None] + (c - g[..., None]) * more, 0, 1) * k
