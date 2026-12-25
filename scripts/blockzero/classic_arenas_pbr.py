"""Rebuild the three lightmapped arenas on CPU from the original Git assets.

Run from the repository root. ARCADE_PACK points to the verified Arcade
catalog export containing manifest.json and web/{report.json,*.glb}.
The quantized geometry, chart coordinates and meshopt index order survive
intact. Paint gets its own detail UVs separate from the shader's panel data.
"""
import json
import os
import struct
import subprocess
from io import BytesIO
from math import atan2, pi, tau
from pathlib import Path

os.environ.update(LIBGL_ALWAYS_SOFTWARE='1', CUDA_VISIBLE_DEVICES='')
import cv2
import numpy as np
from PIL import Image

from verdant import panorama, scan_source

cv2.setNumThreads(8)
cv2.ocl.setUseOpenCL(False)
BASE = '6c1977ae8e0817ff5d467f71979ebedef45a79e7'
ROOT = Path('public/blockzero')
PACK = Path(os.environ.get('ARCADE_PACK', Path.home()/'.cache/botbento-asset-pack/fresh'))
# Reuse the supplementary Poly Haven cache from the frontier arenas.
os.environ.setdefault('BZ_SOURCE_CACHE', str(Path.home()/'.cache/botbento-scratch/wave24a'))
ARENAS = ('depot', 'skydeck', 'testsite')


def webp(pixels, quality):
    if not isinstance(pixels, Image.Image):
        pixels = Image.fromarray(np.clip(pixels, 0, 255).astype('uint8'))
    stream = BytesIO()
    pixels.save(stream, 'WEBP', quality=quality, method=6)
    return stream.getvalue()


class Pack:
    def __init__(self, data):
        end = 20 + int.from_bytes(data[12:16], 'little')
        self.doc = json.loads(data[20:end])
        self.body = memoryview(data)[end+8:]
        self.images = {}
        self.raw = data
        self.streams = {}

    def view(self, v):
        start = v.get('byteOffset', 0)
        return self.body[start:start+v['byteLength']]

    def index(self, slot):
        return self.doc['textures'][slot['index']]['extensions']['EXT_texture_webp']['source']

    def image(self, index):
        v = self.doc['images'][index]['bufferView']
        return Image.open(BytesIO(self.view(self.doc['bufferViews'][v])))

    def texture(self, name, data, slot=None, repeat=1):
        if slot is None:
            slot = {'index': len(self.doc['textures'])}
            index = len(self.doc['images'])
            self.doc['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': index}}})
            self.doc['images'].append({'mimeType': 'image/webp', 'bufferView': len(self.doc['bufferViews'])})
            self.doc['bufferViews'].append({'buffer': 0})
        index = self.index(slot)
        self.doc['images'][index]['name'] = name
        self.images[index] = data
        if repeat != 1:
            ext = 'KHR_texture_transform'
            if ext not in self.doc['extensionsUsed']:
                self.doc['extensionsUsed'].append(ext)
            slot['extensions'] = {ext: {'scale': [repeat, repeat]}}
        return slot

    def finish(self, mat, name, maps, repeat=1):
        pbr = mat['pbrMetallicRoughness']
        for target, key, suffix, data in zip(
                (pbr, mat, pbr), ('baseColorTexture', 'normalTexture', 'metallicRoughnessTexture'),
                ('', '-normal', '-arm'), maps):
            target[key] = self.texture(name+suffix, data, target.get(key), repeat)
        pbr.update(metallicFactor=1, roughnessFactor=1)
        mat['occlusionTexture'] = pbr['metallicRoughnessTexture']

    def paint_uv(self):
        """Append a packed texture channel without displacing the baked charts."""
        doc = self.doc
        paint = next(p for m in doc['meshes'] for p in m['primitives']
                     if doc['materials'][p['material']]['name'] == 'paint')
        attrs = paint['attributes']
        count = doc['accessors'][attrs['POSITION']]['count']
        fallback = doc['buffers'][1]
        packed = dict(buffer=0, mode='ATTRIBUTES', count=count, byteStride=4)
        attrs['TEXCOORD_2'] = len(doc['accessors'])
        doc['accessors'].append(dict(type='VEC2', componentType=5123, normalized=True,
                                     count=count, bufferView=len(doc['bufferViews'])))
        doc['bufferViews'].append(dict(buffer=1, byteOffset=fallback['byteLength'],
                                      byteLength=4*count, byteStride=4, target=34962,
                                      extensions={'EXT_meshopt_compression': packed}))
        fallback['byteLength'] += 4*count
        mat = doc['materials'][paint['material']]
        pbr = mat['pbrMetallicRoughness']
        for slot in (pbr['baseColorTexture'], pbr['metallicRoughnessTexture'], mat['normalTexture']):
            slot['texCoord'] = 2

    def attributes(self, arena):
        """Decode positions read-only to project paint and locate lamps and feet."""
        js = """
        import {createRequire} from 'node:module';
        import {realpathSync, readFileSync} from 'node:fs';
        import {execFileSync} from 'node:child_process';
        const cli = realpathSync(execFileSync('which',['gltf-transform'],{encoding:'utf8'}).trim());
        const {MeshoptDecoder, MeshoptEncoder} = await import(createRequire(cli).resolve('meshoptimizer'));
        await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
        const bytes = readFileSync(0), end = 20+bytes.readUInt32LE(12);
        const doc = JSON.parse(bytes.toString('utf8',20,end)), raw = new Map();
        function attribute(index) {
          const a = doc.accessors[index], v = doc.bufferViews[a.bufferView];
          if (!raw.has(v)) {
            const e = v.extensions.EXT_meshopt_compression, at = end+8+e.byteOffset;
            const data = Buffer.alloc(v.byteLength);
            MeshoptDecoder.decodeGltfBuffer(data,e.count,e.byteStride,bytes.subarray(at,at+e.byteLength),e.mode,e.filter);
            raw.set(v,data);
          }
          return raw.get(v).subarray(a.byteOffset || 0);
        }
        const floor = new Set(['forklift','generator','barrel','concrete_barrier','container_open',
          'container_rusted','military_crate','ammo_box','sandbags','kamaz_cab','sedan','tyre','ac_unit']);
        function emit(index, data, count, stride) {
          const encoded=MeshoptEncoder.encodeGltfBuffer(data,count,stride,'ATTRIBUTES',0);
          const header=Buffer.alloc(8);
          header.writeUInt32LE(index);
          header.writeUInt32LE(encoded.length,4);
          process.stdout.write(header);
          process.stdout.write(encoded);
        }
        const colours = new Set();
        for (const node of doc.nodes) for (const p of doc.meshes[node.mesh].primitives) {
          const {POSITION, COLOR_0} = p.attributes;
          const mat = doc.materials[p.material].name, a = doc.accessors[POSITION];
          if (mat === 'paint') {
            // The shader needs UV0 as panel extents. Curved markings have zero
            // extents, so project the scan along the dominant face normal.
            const pos = attribute(POSITION), normal = attribute(p.attributes.NORMAL);
            const uv = Buffer.alloc(a.count*4);
            for (let i=0; i<a.count; i++) {
              const coord = axis => Math.round(32767.5*(1+pos.readInt16LE(i*8+2*axis)/32767*node.scale[axis]/36));
              const x=Math.abs(normal.readInt8(i*4)), y=Math.abs(normal.readInt8(i*4+1)), z=Math.abs(normal.readInt8(i*4+2));
              uv.writeUInt16LE(coord(x>y && x>z ? 2 : 0), i*4);
              uv.writeUInt16LE(coord(y>=x && y>z ? 2 : 1), i*4+2);
            }
            emit(0xffffffff,uv,a.count,4);
          }
          if (!floor.has(node.name) && mat !== 'glow' && mat !== 'far') continue;
          const pos = attribute(POSITION), color = attribute(COLOR_0);
          colours.add(doc.bufferViews[doc.accessors[COLOR_0].bufferView]);
          for (let i=0; i<a.count; i++) {
            const y = pos.readInt16LE(i*8+2), k = i*4;
            if (mat === 'glow') {
              const h = node.translation[1]+node.scale[1]*y/32767;
              // Warm dock work lights, cool perimeter strips, red obstruction beacons.
              if (process.argv[1] === 'depot') color.set(h < 3 ? [255,131,42,144] : [255,185,99,133], k);
              else if (color[k] < 100) color.set([9,174,255,69], k);
              else if (color[k+1] < 60) color.set([255,7,3,223], k);
              else if (h < 3.2) color.set([255,178,78,155], k);
            } else if (mat === 'far') {
              // Match the fallback tower silhouettes to the dusk horizon.
              const top = Math.min(1, Math.max(0, (y/32767*node.scale[1]+node.translation[1])/40));
              color[k] = Math.round(color[k]*(.76+.47*top));
              color[k+2] = Math.round(color[k+2]*1.24);
            } else {
              const height = (y-a.min[1])/(a.max[1]-a.min[1]);
              const contact = Math.max(0, 1-height*6);
              for (let c=0; c<3; c++) color[k+c] = Math.round(color[k+c]*(1-.29*contact*contact));
            }
          }
        }
        for (const v of colours) {
          const e=v.extensions.EXT_meshopt_compression;
          emit(doc.bufferViews.indexOf(v),raw.get(v),e.count,e.byteStride);
        }"""
        data = subprocess.check_output(['node', '--input-type=module', '-e', js, arena], input=self.raw)
        while data:
            index, size = struct.unpack_from('<II', data)
            if index == 0xffffffff:  # Newly generated paint UVs have no source view.
                index = len(self.doc['bufferViews'])
                self.paint_uv()
            self.streams[index] = data[8:8+size]
            data = data[8+size:]

    def write(self, dest):
        # Preserve the virtual fallback buffer. Move the original meshopt
        # payloads verbatim except for the relit colour streams.
        body = bytearray()
        def append(view, data):
            body.extend(b'\0' * (-len(body) % 4))
            view.update(byteOffset=len(body), byteLength=len(data))
            body.extend(data)

        views = self.doc['bufferViews']
        for i, image in enumerate(self.doc['images']):
            view = views[image['bufferView']]
            append(view, self.images[i] if i in self.images else self.view(view))
        for i, view in enumerate(views):
            packed = view.get('extensions', {}).get('EXT_meshopt_compression')
            if packed:
                append(packed, self.streams[i] if i in self.streams else self.view(packed))
        self.doc['buffers'][0]['byteLength'] = len(body)
        js = json.dumps(self.doc, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        body.extend(b'\0' * (-len(body) % 4))
        header = struct.pack('<4sIII4s', b'glTF', 2, 28+len(js)+len(body), len(js), b'JSON')
        dest.write_bytes(header + js + struct.pack('<I4s', len(body), b'BIN\0') + body)
        print(dest, dest.stat().st_size, flush=True)


def original(path):
    return Pack(subprocess.check_output(['git', 'show', BASE+':'+str(path)]))


# Source, mean sRGB for the original linear vertex tints, contrast, WebP quality.
IRON = ('rusty_corrugated_iron', [199, 194, 186], 1.13, 36)
STEEL = ('rusty_metal_02', [222, 219, 212], 1.03, 32)
WOOD = ('weathered_planks', [204, 194, 181], 1.06, 29)
FINISHES = {
    'depot': {
        'asphalt': ('dirty_concrete', [109, 108, 104], 1.32, 33),
        'concrete': ('concrete_wall_006', [198, 195, 184], 1.74, 39),
        'corrugated': IRON, 'paint': STEEL, 'planks': WOOD,
    },
    'skydeck': {
        'paving': ('asphalt_pit_lane', [93, 99, 106], 1.28, 33),
        'concrete': ('dirty_concrete', [161, 169, 179], 1.24, 31),
        'corrugated': ('rusty_corrugated_iron', [195, 204, 213], .82, 33),
        'paint': ('rusty_metal_02', [219, 225, 230], .92, 32),
    },
    'testsite': {
        'asphalt': ('asphalt_pit_lane', [102, 101, 94], 1.17, 26),
        'concrete': ('concrete_wall_006', [196, 190, 176], 1.64, 27),
        'planks': WOOD, 'corrugated': IRON,
    },
}


def unit_normal(v):
    return 127.5 + 127.5*v/np.maximum(.001, np.linalg.norm(v, axis=2, keepdims=True))


def surface(arena, key, scan, tint, contrast, quality):
    colour, normal, packed = scan_source(scan)
    def read(path, size):
        return np.asarray(Image.open(path).convert('RGB').resize((size, size), Image.Resampling.LANCZOS), 'f')
    rgb = read(colour, 2048)
    tone = rgb.mean(2)
    chroma = rgb - tone[:, :, None]
    rgb = (tone-tone.mean())[:, :, None]*contrast + np.array(tint, 'f') + (chroma-chroma.mean((0, 1)))*.55
    # Keep small pits and scuffs, soften only the broad repeated oil spots.
    if scan == 'dirty_concrete':
        broad = cv2.GaussianBlur(cv2.resize(tone, (128, 128)), (0, 0), 2.8)
        rgb -= (cv2.resize(broad, (2048, 2048))-tone.mean())[:, :, None]*.76
    slope = read(normal, 512)/127.5-1
    arm = read(packed, 256)
    # Recover shallow tool marks after averaging the 2K normals. Use the
    # registered colour to drive polished patches, cavities and oxidized metal.
    def reduce(a):
        return cv2.resize(a, (256, 256), interpolation=cv2.INTER_AREA)
    depth = tone.mean()-tone
    if key in ('asphalt', 'paving') or scan == 'dirty_concrete':
        cracks = read(scan_source('cracked_concrete_02')[0], 2048).mean(2)
        cuts = np.clip((cracks.mean()-cracks-12)*1.3, 0, 65)
        rgb -= cuts[:, :, None]
        depth += cuts
        arm[:, :, 0] -= reduce(cuts)*.75
        if arena == 'skydeck':
            # Wet patches retain broad specular lobes between rough aggregate.
            pool = np.clip((cv2.GaussianBlur(reduce(tone), (0, 0), 3)-tone.mean()+5)/12, 0, 1)
            arm[:, :, 1] = 145-99*pool+reduce(cuts)
        else:
            arm[:, :, 1] = np.clip(arm[:, :, 1]*.84+reduce(depth), 83, 239)
    elif scan.startswith('rusty'):
        if key == 'paint':
            rgb = rgb*.65+np.array([241, 239, 233], 'f')*.35
        oxide = reduce(np.clip((chroma[:, :, 0]-chroma[:, :, 2]-16)/66, 0, 1))
        arm[:, :, 2] = 135-109*oxide
        arm[:, :, 1] = np.clip(arm[:, :, 1]*.74+oxide*73, 84, 231)
    else:
        arm[:, :, 1] = np.clip(arm[:, :, 1]+reduce(depth)*.94, 97, 239)
    # Fine luminance detail contributes to relief even on nearly flat scans.
    dy, dx = np.gradient(cv2.resize(depth, (512, 512), interpolation=cv2.INTER_AREA))
    slope[:, :, :2] *= 1.42
    slope[:, :, 0] += .007*dx
    slope[:, :, 1] -= .007*dy
    rgb = cv2.GaussianBlur(rgb, (0, 0), 1.17 if arena == 'testsite' else .94)
    return webp(rgb, quality), webp(unit_normal(slope), 54), webp(arm, 62)


def world(arena):
    path = ROOT/'maps'/arena/'world.glb'
    pack = original(path)
    mats = {m['name']: m for m in pack.doc['materials']}
    for key, args in FINISHES[arena].items():
        maps = surface(arena, key, *args)
        # A three-metre paint tile across the 72-metre projection.
        pack.finish(mats[key], args[0], maps, 24 if key == 'paint' else 1)
        print(arena, key, list(map(len, maps)), flush=True)
    if arena == 'testsite':
        # The baked furniture and lettering need their original atlas layout.
        # Spend most of the budget at eye level and filter secondary channels
        # separately, preserving alpha cutouts and the original colour UVs.
        for i, im in enumerate(pack.doc['images']):
            if i in pack.images:
                continue
            name = im['name']
            atlas = name.startswith('atlas')
            if name == 'murals':
                continue
            if name.endswith('_diff'):
                side, q = (2048, 54) if atlas else (640, 40)
                if name in ('grass_diff', 'roof_diff'):
                    side = 384
            elif name.endswith('_nor'):
                side, q = (768, 49) if atlas else (384, 38)
            else:
                side, q = (512, 47) if atlas else (256, 41)
            old = pack.image(i)
            side = min(side, old.width)
            new = webp(old.resize((side, side), Image.Resampling.LANCZOS), q)
            if len(new) < pack.doc['bufferViews'][im['bufferView']]['byteLength']:
                pack.images[i] = new
    else:
        # Slight waviness in the coated glass. Avoid scaling the lightmap UVs.
        n = np.asarray(Image.open(scan_source('dirty_concrete')[1]).resize((256, 256)), 'f')/127.5-1
        n[:, :, :2] *= .14
        mats['glass']['normalTexture'] = pack.texture('glass-normal', webp(unit_normal(n), 68), repeat=9)
    if arena != 'testsite':
        pack.attributes(arena)
    if arena == 'skydeck':
        mats['far']['pbrMetallicRoughness'].update(roughnessFactor=.31, metallicFactor=.4)
    pack.write(path)


def sky(arena):
    folder = ROOT/'maps'/arena
    name, tint, exposure, contrast = {
        'depot': ('evening_road_01_puresky', [.83, .96, 1.15], .8, 1.65),
        'skydeck': ('qwantani_dusk_2_puresky', [1.24, .92, 1.07], .76, 1.49),
        'testsite': ('kloofendal_48d_partly_cloudy_puresky', [.88, 1.03, 1.23], 1.05, 1.32),
    }[arena]
    raw = panorama(name)
    sx, sy, sz = json.loads((folder/'manifest.json').read_text())['sun']['dir']
    y, x = np.unravel_index(raw[:512].mean(2).argmax(), (512, 2048))
    raw = np.roll(raw, round(2048*(.5+atan2(sz, sx)/tau))-x, axis=1)
    sun = round(512-atan2(sy, np.hypot(sx, sz))*1024/pi)
    raw[:512] = np.vstack([cv2.resize(raw[:y], (2048, sun)), cv2.resize(raw[y:512], (2048, 512-sun))])
    raw /= np.percentile(raw[:460].mean(2), 65)
    raw = np.maximum(raw, .01)**contrast * np.array(tint, 'f') * exposure
    # The classic dome consumes a hemisphere. PMREM needs a full linear sphere.
    sky = cv2.resize(raw[:512], (2048, 1024))
    (folder/'sky.webp').write_bytes(webp(255*(sky/(sky+1.1))**.49, 89))
    probe = np.minimum(raw, 8.)*.47
    # Pure Sky plates contain no useful ground bounce. Integrate a soft,
    # ground-coloured lower lobe for the unbaked machinery and vehicle bodies.
    ground = {'testsite': [1.08, .79, .56], 'skydeck': [.29, .34, .54], 'depot': [.36, .34, .32]}[arena]
    probe[512:] = np.array(ground)*np.linspace(1.23, .77, 512)[:, None, None]
    small = cv2.resize(probe, (256, 128), interpolation=cv2.INTER_AREA)
    assert cv2.imwrite(str(folder/'probe.hdr'), small[:, :, ::-1])


# Columns, rows, original cell size, new cell size, used cells, WebP qualities.
# Scale the six-pixel gutters with each cell, keeping all authored UVs intact.
ATLASES = {
    'depot': (6, 6, 336, 340, 32, (78, 56, 54)),
    'skydeck': (4, 4, 320, 448, 14, (77, 59, 53)),
    'testsite': (3, 3, 341, 512, 8, (80, 60, 56)),
    'testsite-detail': (9, 8, 113, 176, 67, (72, 51, 46)),
}
# Model variants and material traversal order of the original dress.mjs export.
SELECTION = {
    'door_shutter': [0], 'ac_unit': [0, 1], 'chainlink_fence': [1, 0],
    'pipes': [0], 'fire_escape': [0], 'factory_facade': [1, 5, 2],
    'wall_cables': [0], 'window_shutter': [0], 'window_shutter_painted': [0],
    'kamaz_cab': [0, 1, 3], 'sedan': [21, 22, 4, 23], 'apartments_facade': [0, 1],
    'civil_vehicles': [4, 5, 6, 7], 'military_wagon': [0, 2, 1],
    'burned_cars': [0], 'shotgun_pump': [1, 0],
}


def prop_maps(source, material, side):
    pbr = material['pbrMetallicRoughness']
    def sample(slot, fallback, mode='RGB'):
        if not slot:
            return np.full((side, side, len(mode)), fallback, 'f')
        pic = source.image(source.index(slot)).convert(mode)
        return np.asarray(pic.resize((side, side), Image.Resampling.LANCZOS), 'f')

    albedo = sample(pbr.get('baseColorTexture'), [221, 221, 221, 255], 'RGBA')
    if material.get('alphaMode', 'OPAQUE') == 'OPAQUE' or 'glass' in material.get('name', '').lower():
        albedo[:, :, 3] = 255
    rgb = albedo[:, :, :3]
    tone = rgb.mean(2)
    detail = tone-cv2.GaussianBlur(tone, (0, 0), 2.4)
    rgb += .38*detail[:, :, None]
    # Preserve painted seams on models with no separate normal or ARM source.
    slope = sample(material.get('normalTexture'), [128, 128, 255])/127.5-1
    dy, dx = np.gradient(cv2.GaussianBlur(tone, (3, 3), .75))
    slope[:, :, :2] *= 1.31
    slope[:, :, 0] -= .004*dx
    slope[:, :, 1] += .004*dy
    arm = sample(pbr.get('metallicRoughnessTexture'), [255, 255, 255])
    if material.get('occlusionTexture'):
        arm[:, :, 0] = sample(material['occlusionTexture'], 255)[:, :, 0]
    else:
        arm[:, :, 0] = 255
    arm[:, :, 0] -= np.clip(-1.45*detail, 0, 68)
    arm[:, :, 1] = np.clip(arm[:, :, 1]*pbr.get('roughnessFactor', 1)-.78*detail, 52, 238)
    arm[:, :, 2] *= pbr.get('metallicFactor', 1)
    return albedo, unit_normal(slope), arm


def props(arena, report, catalog):
    path = ROOT/'tex'/(arena+'.glb')
    pack = original(path)
    cols, rows, old, cell, count, qualities = ATLASES[arena]
    pad = round(6*cell/old)
    maps = [Image.new('RGBA', (cols*cell, rows*cell), (221, 221, 221, 255)),
            Image.new('RGB', (cols*cell, rows*cell), (128, 128, 255)),
            Image.new('RGB', (cols*cell, rows*cell), (255, 185, 0))]
    i = 0
    for node in pack.doc['nodes']:
        key = node['name']
        model = {'kamaz_cab': 'cargo_truck', 'sedan': 'passenger_cars'}.get(key, key)
        info = catalog[report[model]['source']]
        node['extras'] = {k: info[k] for k in ('name', 'author', 'license', 'source')}
        raw = (PACK/'web'/(model+'.glb')).read_bytes()
        assert len(raw) == report[model]['bytes'], model
        asset = Pack(raw)
        mats = asset.doc['materials']
        for index in SELECTION.get(key, range(len(mats))):
            for atlas, tile in zip(maps, prop_maps(asset, mats[index], cell-2*pad)):
                a = np.pad(tile, ((pad, pad), (pad, pad), (0, 0)), mode='edge')
                atlas.paste(Image.fromarray(np.clip(a, 0, 255).astype('uint8')), (i%cols*cell, i//cols*cell))
            i += 1
    assert i == count
    # Sample the photographed colour at full resolution. Filter the independent
    # tangent normals and packed channels before compression to prevent aliasing.
    for i, scale in [(1, .75), (2, .5)]:
        maps[i] = maps[i].resize((int(cols*cell*scale), int(rows*cell*scale)), Image.Resampling.LANCZOS)
    data = [webp(im, q) for im, q in zip(maps, qualities)]
    print(arena, 'atlas', list(map(len, data)), flush=True)
    pack.finish(pack.doc['materials'][0], arena+'-equipment', data)
    pack.attributes(arena)
    pack.write(path)


if __name__ == '__main__':
    report = json.loads((PACK/'web/report.json').read_text())
    catalog = json.loads((PACK/'manifest.json').read_text())['assets']
    for arena in ARENAS:
        world(arena)
        sky(arena)
    for arena in ATLASES:
        props(arena, report, catalog)
