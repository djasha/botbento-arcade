"""Run with Python 3, Pillow, requests, Blender and gltf-transform on PATH."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import subprocess
import tempfile

from PIL import Image, ImageOps
import requests

root = Path(__file__).resolve().parents[2]
output = root / 'public/bentokitchen'
output.mkdir(exist_ok=True, parents=True)
assets = dict(cedar='japanese_cedar_planks', tile='floor_tiles_08',
              steel='metal_plate', stone='stone_pavers', sky='small_harbour_sunset')


def download(url):
    response = requests.get(url, timeout=90, headers={'User-Agent': 'BotBento-Arcade asset baker'})
    response.raise_for_status()
    return response


def process(entry):
    label, uid = entry
    api = 'https://api.polyhaven.com/'
    files = download(api + 'files/' + uid).json()
    authors = ', '.join(download(api + 'info/' + uid).json()['authors'])
    links = []
    for channel in (['hdri'] if label == 'sky' else ['Diffuse', 'nor_gl', 'Rough']):
        item = files[channel]['2k']['hdr' if channel == 'hdri' else 'jpg']
        url = item['url']
        raw = work / url.split('/')[-1]
        links.append(f'[{channel}]({url})')
        if not raw.exists() or hashlib.md5(raw.read_bytes()).hexdigest() != item['md5']:
            raw.write_bytes(download(url).content)
        if hashlib.md5(raw.read_bytes()).hexdigest() != item['md5']:
            raise ValueError(url)
        if channel == 'hdri':
            raw.replace(work / 'sky.hdr')
            continue
        size = 512 if channel == 'Rough' else 1024
        im = Image.open(raw).convert('RGB')
        if label == 'steel':
            # Brush the weathered sheet into fine horizontal grain.
            im = im.resize((64, 2048), Image.Resampling.LANCZOS)
            if channel == 'Diffuse':
                im = ImageOps.colorize(ImageOps.autocontrast(im.convert('L')), '#89939f', '#ffffff')
        im = im.resize((size, size), Image.Resampling.LANCZOS)
        im.save(output / f'{label}-{channel}.webp', quality=92, method=6)
    return f'* [{uid}](https://polyhaven.com/a/{uid}) by {authors} · CC0 1.0 · ' + ' · '.join(links)


with tempfile.TemporaryDirectory(dir=output) as temp:
    work = Path(temp)
    with ThreadPoolExecutor(5) as pool:
        credits = list(pool.map(process, assets.items()))
    (root / 'src/games/bentokitchen/CREDITS.md').write_text(
        '# Bento Kitchen Rush\n\nOriginal characters, props, icons and effects by BotBento Arcade.\n\n'
        '## Poly Haven\n\n[CC0 1.0](https://polyhaven.com/license) sources at 2K. '
        'Resized and encoded as WebP or Radiance HDR. The steel is brushed during baking.\n\n'
        + '\n'.join(credits) + '\n')
    subprocess.run(['blender', '-b', '--factory-startup', '--python-exit-code', '1',
                    '-P', str(Path(__file__).with_name('chef.py')), '--', temp], check=True)
    subprocess.run(['gltf-transform', 'meshopt', str(work / 'chef.glb'),
                    str(output / 'chef.glb'), '--level', 'high'], check=True)
