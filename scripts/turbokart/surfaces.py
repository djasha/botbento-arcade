"""Run with python3 and Pillow. Offline game assets baked from Poly Haven 2K maps."""
from pathlib import Path
from subprocess import run,check_output
from PIL import Image, ImageOps, ImageEnhance
import json, hashlib, tempfile, io

out = Path(__file__).resolve().parents[2]/'public/turbokart'
def fetch(url):
    return check_output(['curl','--retry','3','-fsSL',url])
def source(uid):
    print(uid,flush=True)
    return json.loads(fetch('https://api.polyhaven.com/files/'+uid))
def read(data):
    contents=fetch(data['url'])
    assert hashlib.md5(contents).hexdigest()==data['md5']
    return contents

for uid,name,shadows,lights in [
    ('hinoki_planks','pier','#673849','#ffdc97'),
    ('asphalt_track','road','#29254a','#7a7fad'),
    ('volcanic_rock_tiles','basalt','#251e37','#a67978'),
    ('coast_sand_02','sand','#d89062','#fff4ba')]:
    data=source(uid)
    for key in ['Diffuse','nor_gl']:
        im=Image.open(io.BytesIO(read(data[key]['2k']['jpg'])))
        if key=='Diffuse':
            gray=ImageOps.autocontrast(im.convert('L'),cutoff=.5)
            im=ImageOps.colorize(gray,shadows,lights)
            im.save(out/(name+'.webp'),quality=78)
        else:
            im.resize((1024,1024),Image.Resampling.LANCZOS).save(out/(name+'-n.webp'),quality=74)

sky=read(source('kloofendal_48d_partly_cloudy_puresky')['hdri']['2k']['hdr'])
with tempfile.TemporaryDirectory(dir=out) as tmp:
    path=Path(tmp)/'sky.hdr'
    path.write_bytes(sky)
    run(['blender','-b','--factory-startup','-t','3','--python-expr',f"""
import bpy
s=bpy.context.scene
s.view_settings.exposure=-1
s.render.image_settings.file_format='PNG'
bpy.data.images.load('{path}').save_render('{tmp}/sky.png',scene=s)
"""],check=True)
    sky=Image.open(Path(tmp)/'sky.png').convert('RGB')
    ImageEnhance.Color(sky).enhance(1.55).save(out/'sky.webp',quality=93)
