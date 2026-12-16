import unittest
from pathlib import Path
from PIL import Image

A = Path(__file__).resolve().parent.parent / 'extension' / 'desk-pet@clowdy' / 'assets'
BODY = ['idle', 'blink', 'look_l', 'look_r', 'sleepy', 'sleep', 'happy', 'boo',
        'dizzy', 'shh', 'yawn', 'stretch', 'squash']
TINTS = ['blue', 'mint', 'lavender', 'pink', 'gold']
OTHER = ['acc_headphones', 'flame_out', 'flameglow_claude', 'flameglow_codex'] + [f'flame_{w}_{l}' for w in ('claude', 'codex') for l in ('full', 'mid', 'low')] + [ 'icon_clock', 'zzz'] + [f'glow_{t}' for t in TINTS]
PALETTE = {0xD6E1EC, 0xA7B8CB, 0xF3F7FB, 0x2B3440, 0xFFFFFF, 0xF4AFC0, 0x6B7A8C}


class SpriteTests(unittest.TestCase):
    def test_all_frames_exist(self):
        for n in [f'body_{b}' for b in BODY] + OTHER:
            self.assertTrue((A / f'{n}.png').exists(), n)

    def test_body_frames_16x16_rgba(self):
        for b in BODY:
            im = Image.open(A / f'body_{b}.png')
            self.assertEqual(im.mode, 'RGBA', b)
            self.assertEqual(im.size, (16, 16), b)

    def test_glow_24x24_and_soft(self):
        for t in TINTS:
            im = Image.open(A / f'glow_{t}.png').convert('RGBA')
            self.assertEqual(im.size, (24, 24))
            alphas = [p[3] for p in im.getdata()]
            self.assertLessEqual(max(alphas), 200)
            for xy in [(0, 0), (23, 0), (0, 23), (23, 23)]:
                self.assertEqual(im.getpixel(xy)[3], 0)

    def test_headphones_24x24_visible(self):
        im = Image.open(A / 'acc_headphones.png').convert('RGBA')
        self.assertEqual(im.size, (24, 24))
        # cups stick out beside the body (body spans x 4..19 of this grid)
        self.assertGreater(im.getpixel((1, 10))[3], 0)
        self.assertGreater(im.getpixel((22, 10))[3], 0)

    def test_idle_palette(self):
        im = Image.open(A / 'body_idle.png').convert('RGBA')
        cols = {(r << 16) | (g << 8) | b for r, g, b, a in im.getdata() if a > 0}
        self.assertTrue(cols <= PALETTE, {hex(c) for c in cols - PALETTE})


if __name__ == '__main__':
    unittest.main()
