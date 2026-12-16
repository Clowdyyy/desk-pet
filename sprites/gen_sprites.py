#!/usr/bin/env python3
"""Pixel ghost sprites -> PNG. Usage: gen_sprites.py <out_dir> [--preview file.png]"""
import sys
from pathlib import Path
from PIL import Image, ImageFilter

PAL = {'B': 0xD6E1EC, 'S': 0xA7B8CB, 'H': 0xF3F7FB, 'E': 0x2B3440, 'W': 0xFFFFFF,
       'P': 0xF4AFC0, 'M': 0x6B7A8C, 'K': 0x3A4250, 'A': 0x7CA8FF, 'Z': 0x8FA3B8}
BASE = [
    ".....SSSSSS.....",
    "...SSBBBBBBSS...",
    "..SBBHHBBBBBBS..",
    ".SBBHBBBBBBBBBS.",
    ".SBBBBBBBBBBBBS.",
    "SBBBBBBBBBBBBBBS",
    "SBBBBBBBBBBBBBBS",
    "SBBBBBBBBBBBBBBS",
    "SBBBBBBBBBBBBBBS",
    "SBBBBBBBBBBBBBBS",
    "SBBBBBBBBBBBBBBS",
    "SBBBBBBBBBBBBBBS",
    "SBBBBBBBBBBBBBBS",
    "SBBBBBBBBBBBBBBS",
    "SBBS.SBBBBS.SBBS",
    ".SS...SSSS...SS.",
]
EYES = [(4, 7), (10, 7)]
CHEEKS = [(2, 10), (12, 10)]
MOUTH = (7, 10)
TINTS = {'blue': 0x9CCBFF, 'mint': 0x9FF0D2, 'lavender': 0xC8B6FF, 'pink': 0xFFB3D1, 'gold': 0xFFD98A}


def eyes(g, style, dx=0):
    for i, (x, y) in enumerate(EYES):
        x += dx
        if style == 'open':
            for yy in range(3):
                g[y + yy][x] = g[y + yy][x + 1] = 'E'
            g[y][x] = 'W'
        elif style == 'line':
            g[y + 2][x] = g[y + 2][x + 1] = 'E'
        elif style == 'mid':
            g[y + 1][x] = g[y + 1][x + 1] = 'E'
        elif style == 'half':
            for yy in (1, 2):
                g[y + yy][x] = g[y + yy][x + 1] = 'E'
        elif style == 'happy':
            g[y + 2][x - 1 if i == 0 else x] = 'E'
            g[y + 1][x] = g[y + 1][x + 1] = 'E'
            g[y + 2][x + 1 if i == 0 else x + 2] = 'E'
        elif style == 'dizzy':
            g[y][x] = g[y + 1][x + 1] = g[y + 2][x] = 'E'


def mouth(g, style):
    x, y = MOUTH
    if style == 'smile':
        g[y][x] = g[y][x + 1] = 'M'
    elif style == 'dot':
        g[y + 1][x] = 'M'
    elif style == 'happy':
        g[y][x] = g[y][x + 1] = 'M'
        g[y + 1][x] = g[y + 1][x + 1] = 'P'
    elif style == 'open':
        for yy in (0, 1):
            g[y + yy][x] = g[y + yy][x + 1] = 'E'
    elif style == 'yawn':
        for yy in (0, 1, 2):
            g[y + yy][x] = g[y + yy][x + 1] = 'E'
    elif style == 'wavy':
        g[y][x - 1] = g[y + 1][x] = g[y][x + 1] = g[y + 1][x + 2] = 'M'


def face(eye='open', mth='smile', dx=0, cheeks=True):
    g = [list(r) for r in BASE]
    if cheeks:
        for x, y in CHEEKS:
            g[y][x] = g[y][x + 1] = 'P'
    eyes(g, eye, dx)
    mouth(g, mth)
    return g


def to_img(g):
    im = Image.new('RGBA', (len(g[0]), len(g)), (0, 0, 0, 0))
    for y, row in enumerate(g):
        for x, c in enumerate(row):
            if c in PAL:
                v = PAL[c]
                im.putpixel((x, y), (v >> 16, (v >> 8) & 255, v & 255, 255))
    return im


def fit16(im, w, h, align_bottom=True):
    small = im.resize((w, h), Image.NEAREST)
    out = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    out.paste(small, ((16 - w) // 2, 16 - h if align_bottom else 0))
    return out


def glow(tint):
    sil = Image.new('L', (24, 24), 0)
    for y, row in enumerate(BASE):
        for x, c in enumerate(row):
            if c != '.':
                sil.putpixel((x + 4, y + 4), 255)
    a = sil.filter(ImageFilter.GaussianBlur(2.2))
    v = TINTS[tint]
    out = Image.new('RGBA', (24, 24), (v >> 16, (v >> 8) & 255, v & 255, 0))
    out.putalpha(a.point(lambda p: 0 if p < 6 else int(p * 0.75)))
    return out


def small(rows):
    return to_img([list(r) for r in rows])


def build():
    f = {
        'body_idle': face(),
        'body_blink': face('mid'),
        'body_look_l': face(dx=-1),
        'body_look_r': face(dx=1),
        'body_sleepy': face('half', 'dot'),
        'body_sleep': face('line', 'dot'),
        'body_happy': face('happy', 'happy'),
        'body_boo': face('open', 'open'),
        'body_dizzy': face('dizzy', 'wavy'),
        'body_shh': face('open', 'dot'),
        'body_yawn': face('mid', 'yawn'),
    }
    imgs = {k: to_img(v) for k, v in f.items()}
    imgs['body_stretch'] = fit16(imgs['body_idle'], 14, 16)
    imgs['body_squash'] = fit16(imgs['body_idle'], 16, 13)
    # headphones on the 24x24 glow grid (body sits at offset 4,4): band on the
    # crown, big cups sticking out at ear level
    PAL['K'], PAL['L'], PAL['C'], PAL['R'], PAL['Q'] = 0x39404F, 0x8C97B0, 0x39404F, 0xFF8FAB, 0xFFC7D6
    hp_rows = [
        "........................",
        "........................",
        "........KKKKKKKK........",
        "......KKLLLLLLLLKK......",
        ".....KLK........KLK.....",
        "....KLK..........KLK....",
        "...KLK............KLK...",
        "...KK..............KK...",
        "..CCCC............CCCC..",
        ".CQRRC............CRRQC.",
        ".CRRRC............CRRRC.",
        ".CRRRC............CRRRC.",
        ".CRRRC............CRRRC.",
        "..CCCC............CCCC..",
    ] + ["." * 24] * 10
    hp = [list(r) for r in hp_rows]
    imgs['acc_headphones'] = to_img(hp)
    # limit wisps: 7x10 pixel flames (bottom aligned), size shows what is left
    FL = {
        'full': ["...O...", "...O...", "..OMO..", "..OMO.O", ".OMMMOO", ".OMCMO.", "OMMCCMO", "OMCCCMO", "OMMCMMO", ".OOOOO."],
        'mid': ["...O...", "..OMO..", "..OMMO.", ".OMCMO.", "OMMCCMO", "OMCCCMO", "OMMCMMO", ".OOOOO."],
        'low': ["...O...", "..OMO..", ".OMCMO.", ".OMCMO.", "..OOO.."],
        'out': ["..G....", "...G...", "..G.G..", "...G...", "..GGG..", ".GHHHG."],
    }
    FC = {'claude': (0xE8833A, 0xFFA15C, 0xFFE0B8), 'codex': (0x6FA8FF, 0xB8D6FF, 0xFFFFFF)}
    PAL['G'], PAL['H'] = 0x8A93A0, 0xB5BCC6

    def flame(rows):
        im = Image.new('RGBA', (7, 10), (0, 0, 0, 0))
        im.paste(to_img([list(r) for r in rows]), (0, 10 - len(rows)))
        return im
    for who, (o, m, c) in FC.items():
        PAL['O'], PAL['M'], PAL['C'] = o, m, c
        for lvl in ('full', 'mid', 'low'):
            imgs[f'flame_{who}_{lvl}'] = flame(FL[lvl])
        sil = Image.new('L', (11, 14), 0)
        sil.paste(imgs[f'flame_{who}_full'].getchannel('A'), (2, 2))
        halo = Image.new('RGBA', (11, 14), ((o >> 16), (o >> 8) & 255, o & 255, 0))
        halo.putalpha(sil.filter(ImageFilter.GaussianBlur(1.6)).point(lambda p: 0 if p < 6 else int(p * 0.7)))
        imgs[f'flameglow_{who}'] = halo
    imgs['flame_out'] = flame(FL['out'])
    imgs['icon_clock'] = small([".WWW.", "WWEWW", "WWEEW", "WWWWW", ".WWW."])
    imgs['zzz'] = small(["ZZZZ.", "..Z..", ".Z...", "ZZZZ.", "....."])
    for t in TINTS:
        imgs[f'glow_{t}'] = glow(t)
    return imgs


def main(argv):
    out = Path(argv[1])
    out.mkdir(parents=True, exist_ok=True)
    imgs = build()
    for name, im in imgs.items():
        im.save(out / f'{name}.png')
    if '--preview' in argv:
        names = [n for n in imgs if n.startswith('body_')]
        sheet = Image.new('RGBA', (len(names) * 28 * 8, 28 * 8), (43, 18, 48, 255))
        for i, n in enumerate(names):
            tile = Image.new('RGBA', (24, 24), (0, 0, 0, 0))
            tile.alpha_composite(imgs['glow_blue'])
            b = imgs[n].copy()
            b.putalpha(b.getchannel('A').point(lambda p: int(p * 0.82)))
            tile.alpha_composite(b, (4, 4))
            sheet.alpha_composite(tile.resize((24 * 8, 24 * 8), Image.NEAREST), (i * 28 * 8 + 16, 16))
        sheet.save(argv[argv.index('--preview') + 1])
    print(f'{len(imgs)} sprites -> {out}')


if __name__ == '__main__':
    main(sys.argv)
