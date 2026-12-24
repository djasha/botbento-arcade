"""Bake the original Poly Haven 2K JPG sets. Optional argument: local JPG cache."""
from pathlib import Path
from urllib.request import urlopen, Request
from io import BytesIO
from hashlib import md5
import json
import sys
from PIL import Image

out = Path(__file__).resolve().parents[2] / 'public/pawsfury'
out.mkdir(parents=True, exist_ok=True)
cache = Path(sys.argv[1]) if len(sys.argv) > 1 else None


def fetch(url):
    with urlopen(Request(url, headers={'User-Agent': 'BotBento-PawsFury/1.0'}), timeout=60) as source:
        return source.read()


for key, uid in [('tile', 'grey_roof_tiles'), ('deck', 'wood_floor_deck'), ('oak', 'oak_wood_planks')]:
    sources = json.loads(fetch('https://api.polyhaven.com/files/' + uid))
    for channel, suffix in [('Diffuse', 'diff'), ('nor_gl', 'nor'), ('arm', 'arm')]:
        source = sources[channel]['2k']['jpg']
        local = cache and cache / f'{uid}_{suffix}.jpg'
        data = local.read_bytes() if local and local.exists() else fetch(source['url'])
        if md5(data).hexdigest() != source['md5']:
            raise ValueError(source['url'])
        image = Image.open(BytesIO(data)).convert('RGB')
        if suffix == 'arm':
            image = image.resize((512, 512), Image.Resampling.LANCZOS)
        target = out / f'{key}-{suffix}.webp'
        image.save(target, quality=83 if suffix == 'diff' else 72, method=5)
        print(source['url'], target.stat().st_size, flush=True)
