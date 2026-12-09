"""Pack a season's sprites and animation frames into sprite sheets or WebP atlases.

Usage:
    python pack.py spring autumn winter
        Legacy prototype mode: packs animation frames into out/<season>/frames.png + frames.json.

    python pack.py --webp --out public/art/camp/spring spring
        Production mode: packs terrain, all still sprites, and all animation frames into
        <=4096x4096 WebP atlas pages (atlas-0.webp, atlas-1.webp, ...), writes atlas.json, and
        copies manifest.json.

    python pack.py --map [--out public/art/map/terrain.webp]
        Converts prototypes/art/map/out/terrain.png to WebP.
"""
import argparse
import json
import os
import re
import shutil

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
MAX_DIM = 4096
FRAME = re.compile(r'^p\d+_(out|back|f|w|s|d|stand|turn)')


def _crop_sprite(path: str, anchor: tuple[float, float]) -> tuple[Image.Image, float, float]:
    im = Image.open(path).convert('RGBA')
    a = im.getchannel('A').point(lambda v: 0 if v < 8 else v)
    im.putalpha(a)
    box = a.getbbox() or (0, 0, 1, 1)
    ax, ay = anchor
    return im.crop(box), round(ax - box[0], 2), round(ay - box[1], 2)


def pack_legacy(season: str) -> None:
    out = os.path.join(HERE, 'out', season)
    with open(os.path.join(out, 'manifest.json')) as f:
        m = json.load(f)
    names = sorted(n for n in m['anchors'] if FRAME.match(n) and os.path.exists(os.path.join(out, n + '.png')))
    items = []
    for n in names:
        im, ax, ay = _crop_sprite(os.path.join(out, n + '.png'), m['anchors'][n])
        items.append((n, im, ax, ay))
    x = y = row = 0
    placed = {}
    for n, im, ax, ay in sorted(items, key=lambda c: -c[1].height):
        if x + im.width > MAX_DIM:
            x, y, row = 0, y + row + 1, 0
        placed[n] = (x, y, im, [x, y, im.width, im.height, ax, ay])
        x += im.width + 1
        row = max(row, im.height)
    sheet = Image.new('RGBA', (MAX_DIM, y + row))
    for px, py, im, _ in placed.values():
        sheet.paste(im, (px, py))
    sheet.save(os.path.join(out, 'frames.png'), optimize=True)
    with open(os.path.join(out, 'frames.json'), 'w') as f:
        json.dump({n: p[3] for n, p in placed.items()}, f)
    print(season, len(placed), 'frames', sheet.size, os.path.getsize(os.path.join(out, 'frames.png')) // 1024, 'KB')


def pack_webp(season: str, out_dir: str, quality: int = 85) -> None:
    src = os.path.join(HERE, 'out', season)
    manifest_src = os.path.join(src, 'manifest.json')
    with open(manifest_src) as f:
        m = json.load(f)

    items: list[tuple[str, Image.Image, float, float]] = []
    terrain_path = os.path.join(src, 'terrain.png')
    if os.path.exists(terrain_path):
        items.append(('terrain', Image.open(terrain_path).convert('RGBA'), 0.0, 0.0))

    for n in sorted(m['anchors']):
        p = os.path.join(src, n + '.png')
        if os.path.exists(p):
            im, ax, ay = _crop_sprite(p, m['anchors'][n])
            items.append((n, im, ax, ay))

    os.makedirs(out_dir, exist_ok=True)
    # Remove stale atlas pages before writing new ones.
    for f in os.listdir(out_dir):
        if re.match(r'^atlas-\d+\.webp$', f):
            os.remove(os.path.join(out_dir, f))

    pages: list[list[tuple[str, int, int, Image.Image, float, float]]] = [[]]
    page_sizes: list[tuple[int, int]] = []
    x = y = row = max_x = 0
    for n, im, ax, ay in sorted(items, key=lambda c: (-c[1].height, -c[1].width)):
        if im.width > MAX_DIM or im.height > MAX_DIM:
            raise ValueError(f'{n} ({im.width}x{im.height}) exceeds {MAX_DIM}x{MAX_DIM}')
        if x + im.width > MAX_DIM:
            x, y, row = 0, y + row + 1, 0
        if y + im.height > MAX_DIM:
            page_sizes.append((max_x, y + row))
            pages.append([])
            x = y = row = max_x = 0
        pages[-1].append((n, x, y, im, ax, ay))
        x += im.width + 1
        max_x = max(max_x, x - 1)
        row = max(row, im.height)
    page_sizes.append((max_x, y + row))

    atlas: dict[str, dict[str, int | float]] = {}
    total_bytes = 0
    for page_idx, (placements, (pw, ph)) in enumerate(zip(pages, page_sizes)):
        sheet = Image.new('RGBA', (pw, ph), (0, 0, 0, 0))
        for n, px, py, im, ax, ay in placements:
            sheet.paste(im, (px, py))
            atlas[n] = {
                'page': page_idx,
                'x': px,
                'y': py,
                'w': im.width,
                'h': im.height,
                'ax': ax,
                'ay': ay,
            }
        page_path = os.path.join(out_dir, f'atlas-{page_idx}.webp')
        sheet.save(page_path, format='WEBP', quality=quality, method=6)
        sz = os.path.getsize(page_path)
        total_bytes += sz
        print(f'{season} page {page_idx}: {pw}x{ph}, {len(placements)} items, {sz // 1024} KB')

    with open(os.path.join(out_dir, 'atlas.json'), 'w') as f:
        json.dump(atlas, f, separators=(',', ':'))
    shutil.copyfile(manifest_src, os.path.join(out_dir, 'manifest.json'))
    total_bytes += os.path.getsize(os.path.join(out_dir, 'atlas.json'))
    total_bytes += os.path.getsize(os.path.join(out_dir, 'manifest.json'))
    print(f'{season} total: {len(atlas)} entries across {len(pages)} page(s), {total_bytes / (1024 * 1024):.2f} MB')


def pack_map(out_path: str, quality: int = 85) -> None:
    src = os.path.join(REPO_ROOT, 'prototypes', 'art', 'map', 'out', 'terrain.png')
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    im = Image.open(src).convert('RGB')
    im.save(out_path, format='WEBP', quality=quality, method=6)
    sz = os.path.getsize(out_path)
    print(f'map: {im.size[0]}x{im.size[1]}, {sz // 1024} KB -> {out_path}')


def main() -> None:
    parser = argparse.ArgumentParser(description='Pack camp and map renders.')
    parser.add_argument('seasons', nargs='*', default=['spring'])
    parser.add_argument('--webp', action='store_true', help='Pack WebP atlases + atlas.json + manifest.json')
    parser.add_argument('--out', help='Output directory (with --webp) or file (with --map)')
    parser.add_argument('--quality', type=int, default=85, help='WebP quality (default: 85)')
    parser.add_argument('--map', action='store_true', help='Convert map terrain.png to WebP')
    args = parser.parse_args()

    if args.map:
        out_path = args.out or os.path.join(REPO_ROOT, 'public', 'art', 'map', 'terrain.webp')
        pack_map(out_path, quality=args.quality)
        return

    for s in args.seasons:
        if args.webp:
            out_dir = args.out or os.path.join(REPO_ROOT, 'public', 'art', 'camp', s)
            pack_webp(s, out_dir, quality=args.quality)
        else:
            pack_legacy(s)


if __name__ == '__main__':
    main()
