#!/usr/bin/env python3
"""Makes every Jeton icon file from the official artwork, public/Jeton.png. Needs Pillow: python3 scripts/make-icons.py"""
from PIL import Image

ART = Image.open('public/Jeton.png').convert('RGBA')
MARK = ART.crop(ART.getchannel('A').point(lambda a: 255 if a > 20 else 0).getbbox())
NAVY = (15, 23, 42, 255)  # the splash screen and manifest background


def icon(size, fill, background=(0, 0, 0, 0)):
    """The mark centred on a square, its longer side taking `fill` of it."""
    k = size * fill / max(MARK.size)
    mark = MARK.resize((round(MARK.width * k), round(MARK.height * k)), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), background)
    out.alpha_composite(mark, ((size - mark.width) // 2, (size - mark.height) // 2))
    return out


icon(512, 1).save('public/icons/jeton-mark.png', optimize=True)
icon(32, 1).save('public/icons/icon-32x32.png', optimize=True)
for s in (72, 96, 128, 144, 152, 192, 384, 512):
    icon(s, .86).save(f'public/icons/icon-{s}x{s}.png', optimize=True)
# Phones cut these to their own shape: a solid background, and the mark inside the safe middle.
icon(512, .6, NAVY).save('public/icons/maskable-icon-512x512.png', optimize=True)
icon(180, .7, NAVY).convert('RGB').save('public/apple-touch-icon.png', optimize=True)
icon(256, 1).save('src/app/favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
