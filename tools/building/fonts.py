"""Cuts the two type styles used as 3D letters out of the site's own font files (both under the Open Font License)."""
import os
from paths import WORK
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
HERE = os.path.dirname(os.path.abspath(__file__)); FONTS = os.path.join(HERE, '../../node_modules/@fontsource-variable/')
for name, file, axes in (('sign', 'archivo/files/archivo-latin-wdth-normal.woff2', dict(wght=720, wdth=112)), ('Inter', 'archivo/files/archivo-latin-wdth-normal.woff2', dict(wght=640, wdth=100))):
    font = instantiateVariableFont(TTFont(FONTS + file), axes); font.flavor = None; font.save(os.path.join(WORK, name + '.ttf'))
