"""Pack the animation frames of one season into a single sprite sheet, so the page loads one image instead of
hundreds: out/<season>/frames.png and frames.json ({name: [x, y, w, h, anchor_x, anchor_y]}).

    python pack.py spring autumn winter

Each frame is cropped to what is visible in it (render noise fainter than alpha 8 is dropped), and its anchor
is moved with the crop. The page uses the sheet when it is there and falls back to the single files."""
import json
import os
import re
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_ROOT = os.environ.get('MACROCOSM_ART_OUT') or os.path.join(HERE, 'out')
WIDTH = 4096
FRAME = re.compile(r'^p\d+_(out|back|f|w|s|d|stand|turn)')


def pack(season):
    out = os.path.join(OUT_ROOT, season)
    with open(os.path.join(out, 'manifest.json')) as f:
        m = json.load(f)
    names = sorted(n for n in m['anchors'] if FRAME.match(n) and os.path.exists(os.path.join(out, n + '.png')))
    crops = []
    for n in names:
        im = Image.open(os.path.join(out, n + '.png')).convert('RGBA')
        a = im.getchannel('A').point(lambda v: 0 if v < 8 else v)
        im.putalpha(a)
        box = a.getbbox()
        crops.append((n, im.crop(box), box))
    x = y = row = 0
    placed = {}
    for n, im, box in sorted(crops, key=lambda c: -c[1].height):  # shelves of similar height
        if x + im.width > WIDTH:
            x, y, row = 0, y + row + 1, 0
        ax, ay = m['anchors'][n]
        placed[n] = (x, y, im, [x, y, im.width, im.height, round(ax - box[0], 2), round(ay - box[1], 2)])
        x += im.width + 1
        row = max(row, im.height)
    sheet = Image.new('RGBA', (WIDTH, y + row))
    for x, y, im, _ in placed.values():
        sheet.paste(im, (x, y))
    sheet.save(os.path.join(out, 'frames.png'), optimize=True)
    with open(os.path.join(out, 'frames.json'), 'w') as f:
        json.dump({n: p[3] for n, p in placed.items()}, f)
    print(season, len(placed), 'frames', sheet.size, os.path.getsize(os.path.join(out, 'frames.png')) // 1024, 'KB')


for s in sys.argv[1:] or ['spring']:
    pack(s)
