"""Fetch CC0 textures from Poly Haven (https://polyhaven.com, licence CC0: free for any use, no credit needed).

Files are cached in ./cache/ (gitignored) so a rebuild downloads nothing. Uses curl so the session's
HTTPS proxy and certificates apply.
"""

import json
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.environ.get('MACROCOSM_ART_CACHE') or os.path.join(HERE, 'cache')
MAPS = {'diff': 'Diffuse', 'nor': 'nor_gl', 'rough': 'Rough'}


def _curl(url, out=None):
    args = ['curl', '-sSfL', '--max-time', '120', url]
    if out:
        args += ['-o', out]
    return subprocess.run(args, check=True, capture_output=True).stdout


def fetch(asset, res='1k'):
    """Return {'diff': path, 'nor': path, 'rough': path} for a Poly Haven texture, downloading if needed."""
    os.makedirs(CACHE, exist_ok=True)
    paths = {k: os.path.join(CACHE, f'{asset}_{k}_{res}.jpg') for k in MAPS}
    if all(os.path.exists(p) and os.path.getsize(p) > 1000 for p in paths.values()):
        return paths
    files = json.loads(_curl(f'https://api.polyhaven.com/files/{asset}'))
    for key, name in MAPS.items():
        if os.path.exists(paths[key]) and os.path.getsize(paths[key]) > 1000:
            continue
        part = paths[key] + '.part'
        _curl(files[name][res]['jpg']['url'], part)
        os.replace(part, paths[key])
    return paths



def fetch_model(asset, res='1k'):
    """Return the path of a Poly Haven model's .blend (with its textures beside it), downloading if needed."""
    folder = os.path.join(CACHE, 'models', asset)
    blend = os.path.join(folder, f'{asset}_{res}.blend')
    if os.path.exists(blend):
        return blend
    info = json.loads(_curl(f'https://api.polyhaven.com/files/{asset}'))['blend'][res]['blend']
    for rel, inc in info.get('include', {}).items():
        out = os.path.join(folder, rel)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        _curl(inc['url'], out)
    os.makedirs(folder, exist_ok=True)
    _curl(info['url'], blend + '.part')
    os.replace(blend + '.part', blend)
    return blend


if __name__ == '__main__':
    import sys
    for a in sys.argv[2:]:
        print(a, fetch_model(a) if sys.argv[1] == 'model' else fetch(a))
