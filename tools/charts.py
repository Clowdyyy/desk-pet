#!/usr/bin/env python3
"""The load charts of the README: python3 tools/charts.py -> docs/load.{en,ru}.{light,dark}.svg
The numbers come from tests/shell/wtest-load.js and from the voice process on a running desktop;
where there were several measurements, the highest one is shown."""
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / 'docs'
PANELS = [
    ({'en': 'Processor, % of one core', 'ru': 'Процессор, % одного ядра'},
     {'en': 'The computer has 12 threads, so 3% of one is about 0.3% of it all', 'ru': 'В компьютере 12 потоков, и 3% одного из них это около 0,3% всей мощности'},
     4, 1, '%', [
         ({'en': 'Not hovering', 'ru': 'Не парит'}, 0.7), ({'en': 'Hovering, on battery', 'ru': 'Парит, от батареи'}, 0.6),
         ({'en': 'Hovering smoothly', 'ru': 'Парит плавно'}, 3.3), ({'en': 'Waiting for his name', 'ru': 'Ждёт своё имя'}, 3.4)]),
    ({'en': 'Memory, MB', 'ru': 'Память, МБ'},
     {'en': 'The voice is optional and off until you switch it on', 'ru': 'Голос по желанию, сначала он выключен'},
     150, 50, '', [
         ({'en': 'The ghost himself', 'ru': 'Сам призрак'}, 5), ({'en': 'Waiting for his name', 'ru': 'Ждёт своё имя'}, 120)]),
]
MODES = {'light': dict(bg='#ffffff', ink='#191919', soft='#666666', grid='#e7e7e7', base='#c2c2c2', bar='#257de0'),
         'dark': dict(bg='#191919', ink='#efefef', soft='#9c9c9c', grid='#303030', base='#474747', bar='#338ced')}
W, LEFT, RIGHT, ROW, BAR = 760, 210, 64, 36, 18


def chart(lang, c):
    out, y = [], 24
    num = lambda v: str(v).replace('.', ',') if lang == 'ru' else str(v)
    text = lambda x, y, s, size=13, fill='ink', more='': out.append(f'<text x="{x}" y="{y}" font-size="{size}" fill="{c[fill]}" {more}>{s}</text>')
    for title, note, top, step, unit, rows in PANELS:
        px = (W - LEFT - RIGHT) / top
        text(24, y + 14, title[lang], 16, more='font-weight="600"')
        text(24, y + 35, note[lang], 13, 'soft')
        y += 52
        bottom = y + ROW * len(rows)
        for t in range(0, top + 1, step):
            x = LEFT + t * px
            out.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="{y}" y2="{bottom}" stroke="{c["base" if t == 0 else "grid"]}"/>')
            text(f'{x:.1f}', bottom + 18, f'{t}{unit}', 12, 'soft', 'text-anchor="middle"')
        for i, (name, v) in enumerate(rows):
            by, w = y + i * ROW + (ROW - BAR) / 2, v * px
            r = min(4, w)
            out.append(f'<path d="M{LEFT} {by}h{w - r:.1f}a{r:.1f} {r:.1f} 0 0 1 {r:.1f} {r:.1f}v{BAR - 2 * r:.1f}a{r:.1f} {r:.1f} 0 0 1 -{r:.1f} {r:.1f}H{LEFT}z" fill="{c["bar"]}"/>')
            text(LEFT - 12, by + 13.5, name[lang], more='text-anchor="end"')
            text(f'{LEFT + w + 8:.1f}', by + 13.5, num(v) + unit, more='font-weight="600"')
        y = bottom + 46
    h = y - 10
    alt = '; '.join(f'{t[lang]}: ' + ', '.join(f'{n[lang]} {num(v)}{u}' for n, v in rows) for t, _, _, _, u, rows in PANELS)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{h}" viewBox="0 0 {W} {h}" role="img" font-family="system-ui, -apple-system, Segoe UI, Ubuntu, sans-serif">'
            f'<title>{alt}</title><rect width="{W}" height="{h}" rx="12" fill="{c["bg"]}"/>' + '\n'.join(out) + '</svg>\n')


for lang in ('en', 'ru'):
    for mode, colours in MODES.items():
        (DOCS / f'load.{lang}.{mode}.svg').write_text(chart(lang, colours))
