"""CPU export for Canyon Outpost, Coastal Meridian and Spire District.

Run from the repo root with the same Python dependencies as highlands.py.
Read only the original compressed visuals from git. Collision, spawn tables,
navigation and all three manifests are inputs, never export targets.
"""
import json
import os
import subprocess
import sys
from io import BytesIO
from math import atan2, pi, tau
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

import glb
from highland_art import source_mesh, surface
from landscape import pack
from night_kit import Arena, ROOT, SIDES
from verdant import (STREET_MODELS, panorama, reduce_mesh, save_webp, scan_source,
                     street_source, yaw_matrix)

CACHE = Path.home()/'.cache/botbento-scratch/wave24a'
os.environ.update(BZ_SOURCE_CACHE=str(CACHE), TMPDIR=str(CACHE))
CANYON, COAST, SPIRE = 'canyonoutpost', 'coastalmeridian', 'spiredistrict'
STEEL = (.33,.32,.3)
BLACK = (.084,.10,.12)
AMBER = (.89,.49,.12)
BONE = (.94,.90,.78)


class Original:
    """The region and street exporters both write single-part, Y-up nodes."""
    def __init__(self, path):
        raw = subprocess.check_output(['git','show','b2495d0:public/blockzero/'+path+'.glb'])
        end = 20+int.from_bytes(raw[12:16], 'little')
        self.doc = json.loads(raw[20:end])
        self.data = raw[end+8:]
        # Decode all views in one call with the same codec as the renderer.
        js = """
        import {MeshoptDecoder as mesh} from 'three/addons/libs/meshopt_decoder.module.js';
        import {readFileSync} from 'node:fs';
        await mesh.ready;
        const glb=readFileSync(0), end=20+glb.readUInt32LE(12);
        for (const view of JSON.parse(glb.toString('utf8',20,end)).bufferViews) {
          const e=view.extensions?.EXT_meshopt_compression;
          if (!e) continue;
          const start=end+8+(e.byteOffset||0), bytes=Buffer.alloc(view.byteLength);
          mesh.decodeGltfBuffer(bytes,e.count,e.byteStride,glb.subarray(start,start+e.byteLength),e.mode,e.filter);
          process.stdout.write(bytes);
        }"""
        decoded = memoryview(subprocess.check_output(['node','--input-type=module','-e',js],input=raw))
        for view in self.doc['bufferViews']:
            if 'EXT_meshopt_compression' in view.get('extensions',{}):
                view['raw'],decoded = decoded[:view['byteLength']],decoded[view['byteLength']:]

    def image(self, i):
        view = self.doc['bufferViews'][self.doc['images'][i]['bufferView']]
        start = view.get('byteOffset',0)
        return Image.open(BytesIO(self.data[start:start+view['byteLength']]))

    def array(self, i):
        a = self.doc['accessors'][i]
        view = self.doc['bufferViews'][a['bufferView']]
        kind = np.dtype({5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4'}[a['componentType']])
        width = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        array = np.ndarray((a['count'],width),kind,view['raw'],a.get('byteOffset',0),
                           (view.get('byteStride',kind.itemsize*width),kind.itemsize))
        return array/np.iinfo(kind).max if a.get('normalized') else array

    def meshes(self):
        for node in self.doc['nodes']:
            part, = self.doc['meshes'][node['mesh']]['primitives']
            p,n,uv,c = [self.array(part['attributes'][k]) for k in ('POSITION','NORMAL','TEXCOORD_0','COLOR_0')]
            if c.shape[1]==3:
                c = np.column_stack([c,np.ones(len(c))])
            yield (node['name'], p*node['scale']+node['translation'], n,
                   self.array(part['indices']).reshape(-1,3),uv,c)


def sky(m):
    key, tint, exposure = {
        CANYON: ('goegap',[1.32,1.02,.81],1.17),
        COAST: ('kloofendal_48d_partly_cloudy_puresky',[.76,1.,1.18],1.18),
        SPIRE: ('qwantani_sunset_puresky',[1.18,.87,.73],1.1),
    }[m.id]
    raw = panorama(key)*tint
    sx,sy,sz = m.manifest['sun']['dir']
    peak,x = np.unravel_index(raw.mean(2).argmax(),raw.shape[:2])
    raw = np.roll(raw,round((atan2(sz,sx)/tau+.5)*2048)-x,axis=1)
    # Keep the reflection probe linear. All three dome shaders sample the
    # full sphere, with the horizon at v=.5, also used by the harbor water.
    if m.id==CANYON:
        # Fade the photographed foreground into the distant red ridge.
        haze = np.clip((np.arange(1024)-334)/124,0,1)[:,None,None]
        raw = raw*(1-haze)+haze*(raw.mean(2,keepdims=True)*[1.05,.69,.49]+[.22,.126,.07])
    # Match the lobe and the reflected sun to the direct light as well
    # as to one another. Do not stretch the ground below the horizon.
    sun = round(512-atan2(sy,np.hypot(sx,sz))*1024/pi)
    raw[:512] = np.vstack([cv2.resize(raw[:peak],(2048,sun)),
                           cv2.resize(raw[peak:512],(2048,512-sun))])
    lum = raw[:430].mean(2)
    raw *= exposure/np.percentile(lum,69)
    save_webp('sky',255*(raw/(raw+1.08))**.52,87,m.folder)
    probe = np.minimum(raw,7.)*.53
    if m.id!=CANYON:
        probe[512:] *= [.44,.38,.32] if m.id==SPIRE else [.19,.33,.39]
    small = cv2.resize(probe,(256,128),interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(m.folder/'probe.hdr'),small[:,:,::-1].astype('f'))


def tile(work, name, base, contrast, q, side=2048, normal=512):
    paths = [str(work/(name+s+'.webp')) for s in ('','-normal','-arm')]
    if not all(Path(p).exists() for p in paths):
        paths = surface(work,name,base,contrast,q,side,normal)
        # Filtered metal and plaster have shallow relief. Preserve the
        # slopes and variations in roughness through WebP quantization.
        if name in ('rusty_metal_02','white_stucco','rough_linen','asphalt_pit_lane'):
            src = scan_source(name)[1]
            n = np.asarray(Image.open(src).convert('RGB').resize((normal,normal)),'f')/127.5-1
            n[:,:,:2] *= 2.45
            n /= np.maximum(.01,np.linalg.norm(n,axis=2,keepdims=True))
            save_webp(name+'-normal',(n+1)*127.5,64,work)
        if name in ('asphalt_pit_lane','gravelly_sand'):
            # Wear is registered across all three channels. The two materials
            # share the same metre scale so the pits line up at oblique angles.
            mix = 'cracked_concrete_02' if name=='asphalt_pit_lane' else 'sandy_gravel_02'
            extra = scan_source(mix)
            def read(path):
                return np.asarray(Image.open(path).convert('RGB').resize((side,side)),'f')
            sample = read(extra[0])
            depth = sample.mean(2)
            if name=='asphalt_pit_lane':
                weight = np.clip((depth.mean()-depth-14)/54,0,.92)
                sample = np.maximum(6,np.array(base)-58)
            else:
                weight = np.clip(.34+(cv2.GaussianBlur(depth,(0,0),11)-depth.mean())*.037,0,.82)
                sample = sample-sample.mean((0,1))+base
            rgb = read(scan_source(name)[0])
            rgb = (rgb-rgb.mean((0,1)))*contrast+base
            rgb = rgb+(sample-rgb)*weight[:,:,None]
            save_webp(name,cv2.GaussianBlur(rgb,(0,0),1.32),q,work)
            for src,path,suffix,n in zip(extra[1:],paths[1:],['-normal','-arm'],[normal,256]):
                a,b = [np.array(Image.open(p).resize((n,n)),'f') for p in (path,src)]
                mask = cv2.resize(weight,(n,n),interpolation=cv2.INTER_AREA)
                save_webp(name+suffix,a+(b-a)*mask[:,:,None],40,work)
        if side==2048:
            # Preserve variation in nearly uniform mortar and tarmac. Use
            # the projected colour for wear only, retaining measured AO.
            packed = np.asarray(Image.open(paths[2]).convert('RGB'),'f')
            tone = np.asarray(Image.open(paths[0]).convert('L').resize((256,256)),'f')
            packed[:,:,1] = np.clip(packed[:,:,1]+(tone.mean()-tone)*.73,76,234)
            if name=='rusty_metal_02':
                packed[:,:,1] = np.maximum(packed[:,:,1],129)
            save_webp(name+'-arm',packed,72,work)
    return paths


def finishes(m):
    def add(key,*args):
        m.material(key,*tile(m.work,*args))
    m.material('glow')
    if m.id==SPIRE:
        add('brick','red_brick_03',[144,96,74],1.07,25)
        add('pavers','concrete_pavers_02',[132,128,120],1.12,19)
        add('avenue','asphalt_pit_lane',[72,73,75],1.22,22)
        add('limestone','white_stucco',[184,176,159],2.38,22)
        add('iron','rusty_metal_02',[138,133,126],1.22,21)
        add('wood','weathered_planks',[176,154,134],1.26,48,768,384)
        m.material('brass',rough=.36,metal=.63)
        m.material('enamel',rough=.176,metal=.71,extensions={'KHR_materials_clearcoat':{
            'clearcoatFactor':1,'clearcoatRoughnessFactor':.115}})
        m.world.j['extensionsUsed'].append('KHR_materials_clearcoat')
        m.material('tint',rough=.16,metal=.52)
        m.material('rubber',rough=.85)
        return
    canyon = m.id==CANYON
    add('stone','concrete_wall_006',[154,147,133] if canyon else [161,159,151],1.48,19)
    add('steel','rusty_metal_02',[166,151,134] if canyon else [178,163,140],1.18,16)
    add('timber','weathered_planks',[187,166,140],1.02,35,448,256)
    if canyon:
        add('cliff','rock_face_03',[168,113,80],1.17,14)
        add('sand','gravelly_sand',[188,145,101],1.13,18)
        add('slab','dirty_concrete',[128,122,112],1.34,12)
        add('freight','rusty_corrugated_iron',[139,116,96],1.14,22)
    else:
        add('road','asphalt_pit_lane',[77,78,81],1.2,20)
        add('wall','white_stucco',[208,194,168],2.59,21)
        add('freight','rusty_corrugated_iron',[170,158,142],1.19,22)
        add('slab','dirty_concrete',[142,142,132],1.32,11)
        add('sand','gravelly_sand',[164,150,119],1.,30,448,256)
        add('cliff','cliff_side',[141,129,105],1.13,25,448,256)
        m.material('sea',rough=.24,metal=.27)
        m.material('pane',rough=.22,metal=.45)


def towers(m, original):
    # Preserve all five ambientCG facades. A luminance mask separates the
    # recessed window grid from the rougher, raised masonry surrounds.
    for i in range(5):
        key = 'tower'+str(i+1)
        tex = np.asarray(original.image(i+6).convert('RGB'),'f')
        shade = cv2.resize(tex.mean(2),(192,192),interpolation=cv2.INTER_AREA)
        frame = np.clip((shade-51)/105,0,1)
        dy,dx = np.gradient(cv2.GaussianBlur(frame,(3,3),.7))
        paths = [save_webp(key+suffix,pixels,q,m.work) for suffix,pixels,q in [
            ('',tex*[.83,.88,.96],76),
            ('-normal',np.stack([128-93*dx,128+93*dy,251+0*frame],2),37),
            ('-arm',np.stack([207+frame*48,51+frame*107,136-112*frame],2),47)]]
        m.material(key,*paths)


def architecture(m):
    old = Original('maps/'+m.id+'/world')
    if m.id==SPIRE:
        towers(m,old)
    for key,p,n,f,uv,c in old.meshes():
        x,y,z = p.T
        if m.id==CANYON:
            if key=='cliff':
                # The terrace cap and its sand share y=4. Cull only the
                # buried horizontal face to stop depth fighting in the sun.
                f = f[~((n[f[:,0],1]>.99)&(abs(y[f[:,0]]-4)<.003))]
                c[:,:3] = [.99,.85,.78]
            elif key=='steel':
                deck = (abs(y-4)<.004)&(n[:,1]>.98)
                c[deck,:3] = [.55,.55,.52]
                c[(c[:,0]<.1),:3] = [.26,.26,.26]
            elif key=='sand':
                c[:,:3] = [.99,.91,.83]
        elif m.id==COAST:
            if key=='glow':
                # Shop glazing behind the original mullions. Leave the
                # long strip lights in their existing emissive batch.
                glass = c[:,3]<.2
                pane = f[glass[f[:,0]]]
                ids,idx = np.unique(pane.ravel(),return_inverse=True)
                c[ids,:3] = [.065,.105,.12]
                c[ids,3] = 1
                v,norm,faces,t,col = m.geometry['pane']
                v.extend(p[ids])
                norm.extend(n[ids])
                faces.extend(idx.reshape(-1,3))
                t.extend(uv[ids])
                col.extend(c[ids])
                f = f[~glass[f[:,0]]]
                # Move the old light under the portico behind the signs.
                p[:,2] -= .69
                p[:,1] -= .62
                c[:,3] *= .27
            if key=='steel':
                c[c[:,0]<.1,:3] *= 2.3
                c[c[:,0]>.88,:3] *= [.91,.83,.77]
            if key=='road':
                c[:,:3] = [.87,.89,.95]
            if key=='wall':
                c[:,:3] = .32+.66*c[:,:3]
        else:
            if key=='brick':
                c[:,:3] = .51+.48*c[:,:3]
            if key=='iron':
                c[:,:3] = .048+1.1*c[:,:3]
            if key=='glow':
                panes = (c[:,3]<.27)&(y>4)&(abs(z)<38)&(c[:,1]<.47)
                c[panes,3] *= .42+.27*np.sin(x[panes]*.6+z[panes]*.4+y[panes]*.8)
                c[~panes & (c[:,3]<.3),3] *= .5
            if key=='wood':
                c[:,:3] *= 1.8
            if key=='limestone':
                c[:,:3] *= 1.48
            if key=='pavers':
                c[:,:3] = [.79,.8,.83]
            if key=='tint':
                c[:,:3] *= [.48,.58,.7]
        # New faces share one draw with their corresponding base material.
        # Quantise against the actual bounds. Vertices left behind when
        # splitting the windows would displace the remaining light strips
        # when the meshopt pass recentres the node.
        ids,idx = np.unique(f.ravel(),return_inverse=True)
        v,norm,faces,t,col = m.geometry[key]
        v.extend(p[ids])
        norm.extend(n[ids])
        faces.extend(idx.reshape(-1,3))
        t.extend(uv[ids])
        col.extend(c[ids])


def field(m, detail=False):
    """Retain each catalog UV island. Masking and geometry stay instanced."""
    suffix = '-detail' if detail else ''
    source = Original('tex/'+m.id+suffix)
    writer = m.detail if detail else m.props
    rgb = np.asarray(source.image(0).convert('RGBA'),'f')
    nor = np.asarray(source.image(1).convert('RGB'),'f')
    arm = np.full_like(nor,[246,184,22])
    sources = []
    def weather(scan,cell,tiles,amount):
        surfaces = scan_source(scan)
        sources.append('https://polyhaven.com/a/'+scan)
        diffuse,normal,packed = [np.asarray(Image.open(p).convert('RGB').resize((cell,cell)),'f')
                                 for p in surfaces]
        if scan.startswith('rusty'):
            rust = np.clip((diffuse[:,:,0]-diffuse[:,:,2]-12)/66,0,1)
            packed[:,:,2] = 151-128*rust
            packed[:,:,1] = np.clip(packed[:,:,1]*.68+63*rust,82,234)
        for col,row in tiles:
            rect = np.s_[row*cell:(row+1)*cell,col*cell:(col+1)*cell]
            a = rgb[rect][:,:,:3]
            a[:] = a*(1-amount)+diffuse*amount
            nor[rect] += (normal-[128,128,255])*.7
            arm[rect] = packed
    bag = None
    if m.id==CANYON and detail:
        weather('cliff_side',512,[(0,0),(1,0),(0,1)],.55)
    elif m.id==CANYON:
        weather('dirty_concrete',341,[(1,1)],.38)
        weather('rusty_metal_02',341,[(0,0),(1,0),(2,0)],.12)
        # Re-sample Evan's original normal and packed roughness for the
        # existing sandbag hull. Use its six-pixel extrusion on all channels.
        local = Path.home()/'botbento-asset-library/assets/props/sandbags-8cda4370.glb'
        cached = CACHE/'objaverse/sandbags.glb'
        if local.exists() and not cached.exists():
            cached.parent.mkdir(exist_ok=True)
            cached.symlink_to(local)
        STREET_MODELS['sandbags']=('039/8cda4370170746d393aa311a7c080c50',4283112)
        _,mats,texture,bag = street_source('sandbags')
        pbr = mats[0]['pbrMetallicRoughness']
        for dst,slot in [(nor,mats[0]['normalTexture']),(arm,pbr['metallicRoughnessTexture'])]:
            tile = np.asarray(texture(slot).resize((329,329)),'f')
            dst[341:,:341] = np.pad(tile,((6,6),(6,6),(0,0)),mode='edge')
        arm[341:,:341,0] = 255
    elif m.id==COAST and detail:
        weather('rusty_metal_02',341,[(0,0),(1,0),(1,1),(2,1),(0,2)],.24)
        weather('cliff_side',341,[(2,0)],.28)
    elif m.id==COAST:
        weather('rusty_corrugated_iron',256,[(1,2),(2,2),(3,2)],.46)
    else:
        weather('rusty_metal_02',256,[(2,0),(1,1),(2,1),(3,1),(0,2)],.33)
    prefix = 'field'+suffix
    images = [save_webp(prefix+s,pixels,q,m.work) for s,pixels,q in [
        ('',rgb,80 if detail else 74),('-normal',nor,61),
        ('-arm',cv2.resize(arm,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA),58)]]
    mat = writer.material('field',*images,doubleSided=True,alphaMode='MASK',alphaCutoff=.39,
                          extras=dict(scans=sources,license='CC0-1.0'))
    for key,p,n,f,t,c in source.meshes():
        if key.startswith(('cliff','rock')):
            c[:,:3] = [.93,.94,.85] if m.id==CANYON else [.86,.87,.88]
        extra = {'sources':[bag]} if key=='sandbags' else None
        writer.mesh(key,p,n,f,[mat]*len(f),uv=t,color=c,extra=extra)


def streetscape(m):
    """Fit the source models in metres and consolidate each map to one draw."""
    urban = m.id==SPIRE
    sides = (768,384,192,384) if urban else (768,384,192)
    atlas = [Image.new('RGB',(s,s),col) for s,col in zip(sides,['#25242a','#8080ff','#ffbf15','#000000'])]
    points,normals,charts,faces,credits = [],[],[],[],[]
    def add(key,limit,items):
        col,row = len(credits)%2,len(credits)//2
        if urban:
            parts,mats,read,credit = street_source(key)
            mat = mats[4 if key=='vending' else 0]
            pbr = mat['pbrMetallicRoughness']
            images = [read(slot) if slot else None for slot in [pbr['baseColorTexture'],mat.get('normalTexture'),
                      pbr.get('metallicRoughnessTexture'),mat.get('emissiveTexture')]]
            vertices,indices = [],[]
            for _,idx,p,n,t,f in parts:
                if key=='vending':
                    if not 2<=idx<=7: continue
                    if idx not in (2,4,5):
                        t = np.zeros_like(t)
                elif idx or (key=='signal' and p[:,1].min()<2.38):
                    continue
                indices.append(f+sum(map(len,vertices)))
                vertices.append(np.column_stack([p,n,t]))
            v = np.vstack(vertices)
            f = reduce_mesh(v[:,:3],np.vstack(indices),limit)
            p,n,t = np.split(v,[3,6],axis=1)
            if key=='signal':
                # Suspend the arm from the building, clear of the planter route.
                p[:,1] -= p[:,1].min()
            else:
                size = np.ptp(p,axis=0)
                p = (p-p.min(0))/size-[.5,0,.5]
                n = n*size
        else:
            p,n,t,f,folder = source_mesh(key,limit)
            images = [Image.open(folder/(key+'_'+s+'_1k.jpg')).convert('RGB') for s in ('diff','nor_gl','arm')]
            author = {'wooden_crate_01':'James Ray Cock','barrel_03':'Serhii Khromov',
                      'concrete_road_barrier_02':'Amal Kumar'}[key]
            credit = dict(author=author,source='https://polyhaven.com/a/'+key,license='CC0-1.0')
        credits.append(credit)
        for sheet,im in zip(atlas,images):
            if im is None: continue
            half = sheet.width//2
            sheet.paste(im.resize((half,half),Image.Resampling.LANCZOS),(col*half,row*half))
        for x,y,z,yaw,scale in items:
            rot = yaw_matrix(yaw)
            faces.append(f+sum(map(len,points)))
            points.append((p*scale)@rot+[x,y,z])
            normal = (n/scale)@rot
            normals.append(normal/np.maximum(np.linalg.norm(normal,axis=1,keepdims=True),1.e-6))
            charts.append((np.clip(t,.004,.996)+[col,row])*.5)
    if urban:
        add('vending',1150,[(-14.18,.09,z,0,[.32,2.13,1.29]) for z in (-6,-4.54)]
            +[(14.18,.09,6,pi,[.32,2.13,1.29])])
        add('dumpster',925,[(s*14.07,.09,-s*9,s*-pi/2,[1.61,1.12,.46]) for s in SIDES])
        add('signal',1180,[(s*5.14,3.68,s*13.38,-s*pi/2,1.12) for s in SIDES])
    elif m.id==CANYON:
        # Back edge of the bunker roofs and the blind side of the gallery.
        add('barrel_03',510,[(s*(27+j*.92),7.66,s*17.95,j,[.79,1.13,.79]) for s in SIDES for j in range(3)])
        add('wooden_crate_01',620,[(s*x,7.66,s*17.86,.08*s,[1.35,1.16,1.37]) for s in SIDES for x in (25.4,31.7,33.28)])
        add('concrete_road_barrier_02',650,[(s*31,11.28,-s*11.85,0,[5.72,.86,.68]) for s in SIDES])
    else:
        # Only sealed stacks, outside crane loads, access ramps and roads.
        add('wooden_crate_01',590,[(s*x,5.76,z,s*.08,[1.67,1.48,1.66]) for s in SIDES
                                    for x,z in [(6.5,26),(8.39,26),(11.6,17)]])
        add('barrel_03',485,[(s*(9.98+j*.88),5.76,25.8,j,[.8,1.19,.8]) for s in SIDES for j in range(2)])
    paths = [save_webp('streetscape'+s,np.asarray(sheet),q,m.work)
             for s,sheet,q in zip(['','-normal','-arm','-light'],atlas,[68,53,48,69])]
    light = dict(emissiveTexture=dict(index=m.props.texture(paths[3])),emissiveFactor=[1,.93,.79]) if urban else {}
    material = m.props.material('props',*paths[:3],doubleSided=True,**light)
    f = np.vstack(faces)
    m.props.mesh('streetscape',np.vstack(points),np.vstack(normals),f,[material]*len(f),
                 uv=np.vstack(charts),extra={'sources':credits})


def lettering(m,lines):
    # Sun-faded station numbers and enamel shop fascias share a decal sheet.
    sheet = Image.new('RGB',(768,128*len(lines)))
    d = ImageDraw.Draw(sheet)
    for i,(label,bg,fg) in enumerate(lines):
        y = i*128
        d.rectangle((0,y,767,y+127),fill=bg)
        d.rectangle((6,y+6,761,y+121),outline=fg,width=2)
        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
                                  min(86,int(958/len(label))))
        d.text((384,y+64),label,fill=fg,font=font,anchor='mm')
        for x in (18,750):
            for dy in (19,109):
                d.ellipse((x-3,y+dy-3,x+3,y+dy+3),fill='#939187')
    patina = np.asarray(Image.open(scan_source('rusty_metal_02')[0]).convert('L').resize(sheet.size),'f')
    rgb = np.asarray(sheet,'f')*(1.+(patina[:,:,None]-patina.mean())*.006)
    m.material('sign',save_webp('enamel',rgb,79,m.work),rough=.58,metal=.22)
    def label(x,y,z,w,idx):
        h = w/6
        lo,hi = (idx+.016)/len(lines),(idx+.984)/len(lines)
        m.face('sign',[(x-w/2,y,z),(x+w/2,y,z),(x+w/2,y+h,z),(x-w/2,y+h,z)],
               BONE,[(.003,hi),(.997,hi),(.997,lo),(.003,lo)])
    return label


def canvas(m,x,y,z,width,depth,tint):
    # A shallow catenary with a rolled valance, stitched in alternate strips.
    count = round(width/.45)
    for i in range(count):
        a,b = x+width*(i/count-.5),x+width*((i+1)/count-.5)
        shade = BONE if i%2 else tint
        for j in range(4):
            def point(u,v):
                return u,y-.26*v-.38*v*(1-v),z+depth*v
            m.face('cloth',[point(a,j/4),point(a,(j+1)/4),point(b,(j+1)/4),point(b,j/4)],shade,scale=.72)
        m.box((a+b)/2,y-.46,z+depth,b-a,.2,.045,shade,'cloth')


def outpost(m):
    label = lettering(m,[('WEST   /   01','#473f31','#fff1be'),('EAST   /   02','#473f31','#fff1be'),
                         ('STEEL   SPAN','#2e3739','#eadfbb'),('CAUTION  04','#ba7429','#251f17')])
    for s in SIDES:
        # Recessed shutter housings, lamp hoods and sill flashes. All
        # apertures, including the rifle slots, retain their full clear width.
        with m.frame(s*29,4,s*15,pi if s>0 else 0):
            for j in SIDES:
                with m.frame(0,0,0,pi if j>0 else 0):
                    m.box(0,3.37,4.04,12.26,.19,.16,STEEL,'steel')
                    m.box(0,.02,4.02,11.99,.49,.086,BONE,'slab')
                    m.box(0,.92,4.04,6.23,.08,.21,BLACK,'steel')
                    m.box(0,2.32,4.02,6.28,.1,.18,STEEL,'steel')
                    label(0,2.52,4.03,4.05,int(s>0))
                    for k in SIDES:
                        m.box(4.4*k,1.04,4.025,1.83,1.19,.065,STEEL,'freight')
                        for height in (1.01,2.21):
                            m.box(4.4*k,height,4.058,1.9,.066,.13,BLACK,'steel')
                        m.box(2.91*k,2.68,4.13,.82,.08,.4,BLACK,'steel')
                        m.glow(2.91*k,2.62,4.17,.59,.06,.24,(1,.47,.14),.32)
                        m.box(5.62*k,0,4.02,.23,3.36,.18,STEEL,'steel')
                        for a in (.58,.92,1.26):
                            m.box(5.62*k,a,4.02,.245,.146,.2,AMBER,'steel')
            for side in SIDES:
                with m.frame(0,0,0,side*pi/2):
                    for k in SIDES:
                        m.box(1.41*k,0,6.26,.13,3.18,.17,BLACK,'steel')
                        m.box(2.68*k,.01,6.285,2.56,.61,.081,BONE,'slab')
                        m.box(2.68*k,1.23,6.29,1.71,1.23,.09,STEEL,'freight')
                        for h in np.arange(1.22,2.49,.14):
                            m.box(2.68*k,h,6.35,1.81,.04,.12,BLACK,'steel')
                    canvas(m,0,3.59,6,3.27,.81,(.34,.29,.17))
                    m.glow(0,3.13,6.05,2.41,.056,.12,(1,.51,.13),.43)
        for k in SIDES:
            with m.frame(15*s,4,3.6*k,-s*pi/2):
                label(0,1.88,1.16,1.04,3)
                for a in SIDES:
                    m.box(.48*a,.03,1.16,.079,2.81,.09,BLACK,'steel')
                m.glow(0,2.64,1.19,.82,.065,.08,(1,.58,.22),.29)
            # Box-section reinforcement beneath the steel span.
            m.beam((s*12,3.42,k*3.84),(s*15,1.24,k*3.84),.16,STEEL,'steel')
        with m.frame(31*s,8,-s*9,-s*pi/2):
            label(0,.085,3.26,4.37,2)
            m.box(0,2.77,3.25,6.45,.15,.21,BLACK,'steel')
            m.glow(0,2.72,3.25,5.77,.054,.13,(1,.55,.22),.22)
        for x in range(-11,12,2):
            m.box(x,4.06,3.658*s,.38,.56,.063,STEEL,'steel')
            for a in (-.12,.12):
                for h in (4.14,4.49):
                    m.box(x+a,h,3.614*s,.053,.053,.044,BONE,'steel')
        # Shallow expansion plates with a pair of rows of recessed studs.
        for x in range(-16,17,4):
            for a in (.14,.34,2.57,2.75):
                m.box(x,4.003,a*s,.095,.012,.095,BLACK,'steel')


def harbor(m):
    label = lettering(m,[('PORT  MERIDIAN','#193c43','#f5e4c7'),('MARINA  CAFE','#7f3729','#fff7d1'),
                         ('FISH  MARKET','#1d4d56','#e8e4c8'),('QUAY   04','#2d3739','#fbdf8e'),
                         ('MRCU   487 293','#313c40','#f8edd3')])
    for s in SIDES:
        for i,(x,y,z) in enumerate([(12,3,-18),(37,3,-18),(37,6,-32)]):
            with m.frame(s*x,y,z):
                m.box(0,.02,1.83,13.95,.23,.12,STEEL,'slab')
                for k in SIDES:
                    m.box(k*6.55,.01,3.6,.63,.72,.63,BONE,'slab')
                    m.box(k*6.55,2.91,3.6,.68,.24,.69,BONE,'slab')
                    m.box(k*6.98,0,-1.1,.114,.74,5.79,BONE,'slab')
                    for j in SIDES:
                        m.box(k*7.014,3.36,j*2,.15,1.13,1.46,STEEL,'freight')
                for u in (-4,0,4):
                    m.box(u,2.44,4.14,3.86,.68,.18,BLACK,'steel')
                    label(u,2.47,4.25,3.72,(i+int(s>0)+u//4)%3)
                    m.glow(u,2.39,4.14,3.42,.029,.12,(1,.54,.19),.19)
                canvas(m,0,3.42,4,12.94,1.37,(.065,.31,.34) if i==0 else (.63,.16,.092))
                for u in (-5,-1.7,1.7,5):
                    for j in range(3 if i==1 else 2):
                        for k in SIDES:
                            m.box(u+.96*k,3.84+3*j,4.08,.34,1.78,.095,(.145,.31,.33),'freight')
        with m.frame(26*s,0,29):
            for k in SIDES:
                with m.frame(0,0,0,pi if k<0 else 0):
                    label(0,14.07,5.52,7.26,3)
                    for x in (-9,9):
                        for j in range(3):
                            m.box(x,1.98+j*.41,5,.756,.19,.76,BLACK,'steel')
                        m.box(x,3.38,5,.79,.18,.8,STEEL,'steel')
                        m.glow(x,3.41,5.41,.6,.095,.05,(1,.59,.23),.34)
    # Corrugated broad sides sit inside the raised corner castings. Use
    # direct UVs so the relief runs vertically on both sides of the freight.
    tints = [(.68,.24,.14),(.21,.37,.41),(.44,.49,.46),(.75,.54,.27)]
    for j,(key,x,y,z,*_) in enumerate(m.manifest['props']):
        if key!='container_rusted': continue
        for s in SIDES:
            with m.frame(x,y,z,pi if s<0 else 0):
                m.face('freight',[(-4.36,.12,1.729),(4.36,.12,1.729),(4.36,2.76,1.729),(-4.36,2.76,1.729)],
                       tints[j%4],[(.5,.53125),(.594,.53125),(.594,.5),(.5,.5)])
                for h in (.03,2.74):
                    m.box(0,h,1.713,8.99,.114,.074,STEEL,'steel')
                for a in SIDES:
                    m.box(a*4.416,.07,1.71,.151,2.69,.09,STEEL,'steel')
                label(-3.16,2.16,1.745,1.89,4)
    for x in range(-54,55,6):
        m.box(x,-.82,37.24,4.88,.93,.16,BONE,'slab')
        for a in SIDES:
            m.box(x+a*2.4,-.76,37.34,.27,1.03,.22,BLACK,'steel')
        m.box(x,.49,37.16,.54,.087,.41,STEEL,'steel')
    # Taper the distant freighter's bow into its waterline. The wheelhouse,
    # railings and freight reuse the same pier batches and material maps.
    m.face('steel',[(23.5,-.9,97),(19,-.9,102),(16,2.8,102),(23.5,2.8,97)],STEEL)
    m.face('steel',[(23.5,2.8,97),(16,2.8,102),(23.5,2.8,107)],STEEL)
    m.box(63,7.6,102,7.36,1.34,9.31,BONE,'stone')
    m.box(63,7.97,102,7.43,.65,9.39,BLACK,'pane')
    m.box(63,8.93,102,7.69,.22,9.65,STEEL,'steel')
    m.box(63,8.95,102,.14,3.9,.14,BLACK,'steel')
    m.box(63,11.7,102,3.33,.18,.43,BONE,'steel')
    m.box(68,3,102,2.12,5,2.26,(.61,.16,.08),'steel')
    m.box(68,7.61,102,2.16,.58,2.3,BLACK,'steel')
    m.box(47,3.64,97,47,.083,.084,STEEL,'steel')
    for x in range(24,71,2):
        m.box(x,2.8,97,.082,.88,.082,STEEL,'steel')
    for i in range(6):
        for j in range(1+i%2):
            m.box(27+i*5.4,2.83+j*2.1,98.48,5.12,1.99,.09,tints[(i+j)%4],'freight')


def avenue(m):
    label = lettering(m,[('LATE  EDITION','#3f3331','#e6ceb3'),('BAY  COFFEE','#203134','#f1d7ae'),
                         ('GRAND  HOTEL','#563629','#f6d485'),('METRO  DELI','#183832','#ede2c8')])
    # Fit the braces and straps to the solid packing boxes in the arcade.
    for s in SIDES:
        for z in (s*8,-s*3):
            with m.frame(s*12.4,0,z):
                for k in SIDES:
                    for a in (-.66,.66):
                        m.box(a,.06,.85*k,.093,1.42,.045,STEEL,'iron')
                    for h in (.1,1.31):
                        m.box(0,h,.85*k,1.51,.112,.058,BONE,'wood')
                        m.box(.75*k,h,0,.058,.112,1.71,BONE,'wood')
                    m.beam((-.66,.18,.856*k),(.66,1.36,.856*k),.058,BONE,'wood')
                    m.beam((.756*k,.18,-.77),(.756*k,1.36,.77),.058,BONE,'wood')
    # Keep the old pavers at both shoulders with an inset strip of patchy
    # asphalt between them. Subdivide to stay within the quantised UV range.
    for z in range(-32,32,8):
        m.face('avenue',[(-4.56,.007,z),(-4.56,.007,z+8),(4.56,.007,z+8),(4.56,.007,z)],BONE,scale=4)
    for s in SIDES:
        m.beam((s*9.78,4.71,s*13.38),(s*5.12,4.71,s*13.38),.056,STEEL,'iron')
        m.beam((s*9.78,5.53,s*13.38),(s*5.12,4.71,s*13.38),.033,STEEL,'iron')
        m.box(s*5.14,3.66,s*13.38,.14,1.18,.14,BLACK,'iron')
        for j in range(-5,6):
            m.box(s*.092,.008,j*4,.073,.006,2.03,(.83,.49,.14),'limestone')
        for z in (-18.48,17.53):
            for j in range(6):
                m.box(s*(.42+j*.754),.008,z,.426,.005,2.16,(.68,.66,.54),'limestone')
        for z in (-20,-9,5,18):
            # Thin warm glazing inside the actual lamp housing.
            m.glow(s*6.25,3.72,z,.255,.268,.255,(1,.49,.167),.405)
        for z in (-18,18):
            with m.frame(s*9.8,0,z,-s*pi/2):
                for j in (-1,0,1):
                    x=j*3.94
                    m.box(x,2.43,.254,3.12,.54,.166,BLACK,'iron')
                    label(x,2.447,.345,3.06,(int(s>0)+2*int(z>0)+j)%4)
                    m.glow(x,2.387,.24,2.85,.032,.11,(1,.49,.17),.28)
                    canvas(m,x,3.58,.34,3.16,.81,(.16,.15,.135) if s>0 else (.32,.12,.069))
        with m.frame(s*14.3,.09,0,-s*pi/2):
            for z in (-9,-3,3,9):
                m.box(z,3.13,.16,4.32,.16,.33,BLACK,'iron')
                m.glow(z,3.095,.17,3.93,.039,.27,(1,.52,.16),.27)


def export(name):
    folder = ROOT/'maps'/name
    manifest = json.loads((folder/'manifest.json').read_text())
    m = Arena(CACHE/name,name,manifest['name'],manifest['size'],'')
    m.manifest,m.id,m.detail = manifest,name,glb.Writer()
    finishes(m)
    sky(m)
    architecture(m)
    m.material('cloth',*tile(m.work,'rough_linen',[186,172,148],1.39,51,512,256),prop=True,doubleSided=True)
    {CANYON:outpost,COAST:harbor,SPIRE:avenue}[name](m)
    for key,(v,n,f,t,c) in m.geometry.items():
        if not f: continue
        writer,index = m.mat[key]
        assert np.min(t)>=0 and np.max(t)<=1,key
        writer.mesh(key,v,n,f,[index]*len(f),uv=t,color=c)
    pack(m.world,m.work,folder/'world.glb')
    field(m)
    streetscape(m)
    pack(m.props,m.work,ROOT/'tex'/(name+'.glb'))
    if name!=SPIRE:
        field(m,True)
        pack(m.detail,m.work,ROOT/'tex'/(name+'-detail.glb'))


if __name__=='__main__':
    for arena in sys.argv[1:] or (CANYON,COAST,SPIRE):
        export(arena)
