"""CPU-only highland finishes, contact lighting and Poly Haven model atlases."""
import json
import os
from math import cos, sin, tau, atan2
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from landscape import Landscape, ridge, LIME, SAND, IRON, RUST, STEEL, DARK, SEA, WOOD
from night_kit import AMBER
from verdant import (WORK, fetch, foliage, panorama, project, reduce_mesh, save_webp,
                     scan_source, yaw_matrix)


# Colour is kept at 2K for playable masonry, snow and painted steel. Tangent
# normals and packed AO/roughness/metal are filtered from the same 2K capture.
def surface(work,name,base,contrast,quality,side=2048,normal=512):
    def read(path,n):
        return np.asarray(Image.open(path).convert('RGB').resize((n,n),Image.Resampling.LANCZOS),'f')
    diffuse,relief,packed=scan_source(name)
    rgb=read(diffuse,side)
    tone=rgb.mean(2,keepdims=True)
    chroma=rgb-tone
    rgb=(tone-tone.mean())*contrast+base+(chroma-chroma.mean((0,1)))*.65
    if side==2048:
        # Filter sensor noise before compression. The separately sampled
        # normal maps retain the small relief at grazing angles.
        rgb=cv2.GaussianBlur(rgb,(0,0),1.5)

    nor=read(relief,normal)
    arm=read(packed,256)
    if name=='dirty_concrete':
        cracks,_,_=scan_source('cracked_concrete_02')
        fissures=read(cracks,side).mean(2)
        rgb-=np.clip((fissures.mean()-fissures-8)*1.44,0,48)[:,:,None]
    if name.startswith('snow'):
        arm[:,:,1]=np.clip(arm[:,:,1]*(.63 if name=='snow_03' else 1),57,222)
    if name in ('metal_plate_02','rusty_metal_02','rusty_corrugated_iron'):
        rust=cv2.resize(np.clip((chroma[:,:,0]-chroma[:,:,2]-18)/74,0,1),(256,256),interpolation=cv2.INTER_AREA)
        arm[:,:,2]=138-115*rust
        arm[:,:,1]=np.clip(.64*arm[:,:,1]+67*rust,78,231)
    return [save_webp(name+suffix,pixels,q,work) for suffix,pixels,q in
            [('',rgb,quality),('-normal',nor,34),('-arm',arm,46)]]


def environment(m):
    # The sky shader maps one hemisphere over the full plate. Roll the HDR
    # source once for both the view and the linear reflection probe.
    raw=panorama('snow_field_puresky' if m.frozen else 'evening_road_01_puresky')
    sx,_,sz=m.manifest['sun']['dir']
    _,peak=np.unravel_index(raw.mean(2).argmax(),raw.shape[:2])
    raw=np.roll(raw,round((atan2(sz,sx)/tau+.5)*2048)-peak,axis=1)
    if m.frozen:
        raw=np.maximum(.012,raw)**2.45*[.25,.48,.77]
    else:
        raw=raw**1.32*[1.21,.85,.61]
    upper=cv2.resize(raw[:512],(2048,1024))
    save_webp('sky',255*(upper/(upper+1.04))**.49,81,m.folder)
    probe=np.minimum(raw,6)*(.96 if m.frozen else .39)
    probe[512:]*=.37
    small=cv2.resize(probe,(256,128),interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(m.folder/'probe.hdr'),small[:,:,::-1].astype('f'))


def canopy(name):
    # Reuse the exact orthographic canopy bake from Verdant when available.
    # A fresh workstation keeps even the heavy tree captures in this wave's cache.
    fir=name=='fir_tree_01'
    angle=0. if fir else 0
    cached=WORK/(name+str(angle)+'.png')
    if cached.exists():
        return Image.open(cached)
    folder=model_files(name,tree=True)
    size=(512,1024,7.5,19.1) if fir else (1024,768,27,20)
    return foliage(name,angle,*size,folder=folder)


def model_files(name,tree=False):
    # Keep the glTF, buffer and texture files together even with a partially
    # populated shared cache.
    folder=Path(os.environ['BZ_SOURCE_CACHE'])/WORK.name
    folder.mkdir(parents=True,exist_ok=True)
    files=json.loads(fetch(name+'.json','https://api.polyhaven.com/files/'+name,folder=folder).read_text())
    desc=files['gltf']['1k']['gltf']
    fetch(name+'.gltf',desc['url'],desc['size'],folder)
    for path,item in desc['include'].items():
        if not tree or path.endswith('.bin') or '_diff_' in path:
            fetch(Path(path).name,item['url'],item['size'],folder)
    return folder


def firs(m):
    # Snow stays on the upper silhouette of each photographed branch.
    tree=np.asarray(canopy('fir_tree_01').resize((320,640)),'f')
    cover=tree[:,:,3]
    tip=np.clip((cover-np.roll(cover,4,0))/153,0,1)
    tree[:,:,:3]=tree[:,:,:3]*[.47,.41,.5]+tip[:,:,None]*[117,132,146]
    tree[:,:,3]=np.where(cover>78,255,0)
    path=save_webp('fir_tree_01',tree,51,m.work)
    m.material('foliage',path,prop=True,doubleSided=True,alphaMode='MASK',alphaCutoff=.4)
    rng=np.random.default_rng(712)
    for i in range(126):
        angle=i*tau/126
        x,z=cos(angle),sin(angle)
        r=min(59/max(.001,abs(x)),46/max(.001,abs(z)))+rng.uniform(5,27)
        h=rng.uniform(8,22)
        for a in (angle,angle+tau/4,angle+tau/8):
            pts=[(x*r+t*h*.22*sin(a),h*v-1,z*r+t*h*.22*cos(a)) for t,v in [(-1,0),(1,0),(1,1),(-1,1)]]
            m.face('foliage',pts,(.76,.8,.88),[(0,1),(1,1),(1,0),(0,0)])


def orchard(texture):
    # The hand-authored silver olive sprays break up the edges of the larger
    # photographic crown. Use the canopy luminance for leaf-to-leaf occlusion.
    top=canopy('jacaranda_tree').crop((0,0,1024,550)).resize(texture.size)
    pixels=np.asarray(top,'f')
    light=pixels[:,:,:3].mean(2)
    pixels[:,:,:3]=light[:,:,None]*[1.12,1.3,.86]
    pixels[:,:,3]=np.where(pixels[:,:,3]>91,255,0)
    leaves=np.asarray(texture,'f')
    leaves[:,:,:3]*=(.41+light/280)[:,:,None]
    leaves[:,:,3]*=.74
    return Image.alpha_composite(Image.fromarray(np.uint8(np.clip(pixels,0,255))),
                                 Image.fromarray(np.uint8(np.clip(leaves,0,255))))


def source_mesh(name,limit):
    folder=model_files(name)
    doc=json.loads((folder/(name+'.gltf')).read_text())
    data=(folder/(name+'.bin')).read_bytes()
    def attr(i):
        acc=doc['accessors'][i]
        view=doc['bufferViews'][acc['bufferView']]
        channels={'VEC2':2,'VEC3':3,'SCALAR':1}[acc['type']]
        kind={5126:'<f4',5123:'<u2',5125:'<u4'}[acc['componentType']]
        start=view.get('byteOffset',0)+acc.get('byteOffset',0)
        return np.frombuffer(data,kind,channels*acc['count'],start).reshape(-1,channels)
    vertices,faces=[],[]
    count=0
    for node in doc['nodes']:
        # Use the stationary housing. Omit the translucent dial cover.
        if name=='portable_generator' and node['mesh']!=0:
            continue
        assert not set(node).intersection(('matrix','scale','rotation','translation'))
        for prim in doc['meshes'][node['mesh']]['primitives']:
            if prim['material']!=0:
                continue
            p,n,uv=[attr(prim['attributes'][k]) for k in ('POSITION','NORMAL','TEXCOORD_0')]
            vertices.append(np.column_stack([p,n,uv]))
            faces.append(attr(prim['indices']).reshape(-1,3).astype(int)+count)
            count+=len(p)
    vertex=np.vstack(vertices)
    ids,idx=np.unique(reduce_mesh(vertex[:,:3],np.vstack(faces),limit).ravel(),return_inverse=True)
    p,n,uv=np.split(vertex[ids],[3,6],axis=1)
    size=np.ptp(p,axis=0)
    p-=p.min(0)+size*[.5,0,.5]
    return p/size,n*size,uv,idx.reshape(-1,3),folder


def artist_props(m):
    # All placements are fitted into existing hulls or supported by solid
    # counters. Each map contributes one indexed draw with three shared maps.
    atlases=[Image.new('RGB',(side,side)) for side in (1024,512,256)]
    positions,normals,charts,indices,credits=[],[],[],[],[]
    def add(name,author,limit,items):
        p,n,uv,f,folder=source_mesh(name,limit)
        tile=len(credits)
        credits.append(dict(source='https://polyhaven.com/a/'+name,author=author,license='CC0-1.0'))
        col,row=tile%2,tile//2
        for channel,atlas in zip(('diff','nor_gl','arm'),atlases):
            path=folder/(name+'_'+channel+'_1k.jpg')
            side=atlas.width//2
            image=Image.open(path).convert('RGB').resize((side,side),Image.Resampling.LANCZOS)
            if channel=='diff' and name in ('jug_01','antique_ceramic_vase_01'):
                clay=np.asarray(image.convert('L'),'f')[:,:,None]*[.92,.51,.28]
                image=Image.fromarray(np.uint8(clay))
            atlas.paste(image,(col*side,row*side))
        for x,y,z,yaw,size in items:
            rotation=yaw_matrix(yaw)
            indices.append(f+sum(map(len,positions)))
            positions.append((p*size)@rotation+[x,y,z])
            norm=(n/size)@rotation
            normals.append(norm/np.maximum(np.linalg.norm(norm,axis=1,keepdims=True),1e-6))
            charts.append((np.clip(uv,.002,.998)+[col,row])*.5)
    if m.frozen:
        add('portable_generator','James Ray Cock',1950,m.generators)
        add('barrel_03','Serhii Khromov',535,m.drums)
        add('concrete_road_barrier_02','Amal Kumar',680,m.barriers)
    else:
        add('wooden_crate_01','James Ray Cock',630,m.crates)
        add('ceramic_pot','Aron Łyczek',480,m.pots)
        add('jug_01','Kuutti Siitonen',480,m.jugs)
        add('antique_ceramic_vase_01','James Ray Cock',490,m.vases)
    paths=[save_webp('streetscape'+suffix,np.asarray(atlas),q,m.work)
           for suffix,atlas,q in zip(('','-normal','-arm'),atlases,(59,51,42))]
    mat=m.props.material('props',*paths)
    faces=np.vstack(indices)
    m.props.mesh('streetscape',np.vstack(positions),np.vstack(normals),faces,[mat]*len(faces),
                 uv=np.vstack(charts),extra={'sources':credits})


class Highlands(Landscape):
    def __init__(self,*args):
        super().__init__(*args)
        self.generators,self.drums,self.barriers=[],[],[]
        self.crates,self.pots,self.jugs,self.vases=[],[],[],[]
        def scan(key,*args):
            self.material(key,*surface(self.work,*args))
        self.material('glow')
        if self.frozen:
            scan('sand','snow_02',[177,186,194],1.87,20)
            scan('slush','snow_03',[123,134,143],1.08,17)
            scan('steel','rusty_metal_02',[153,149,144],1.23,13)
            scan('bunker','concrete_wall_006',[139,140,139],1.52,16)
            scan('freight','rusty_corrugated_iron',[150,139,129],1.12,43,1024,384)
            scan('trim','metal_plate_02',[152,159,163],1.07,51,512,256)
            scan('slab','dirty_concrete',[102,104,103],1.11,42,448,256)
            self.material('visor',rough=.21,metal=.62)
            firs(self)
        else:
            scan('road','cobblestone_floor_08',[140,130,117],1.07,14)
            scan('stone','sandstone_blocks_05',[166,151,134],1.04,12)
            scan('ashlar','castle_brick_01',[153,142,124],1.08,9,2048,384)
            scan('earth','brown_mud_leaves_01',[129,87,57],.93,32,448,256)
            scan('timber','bark_willow',[147,125,96],1.55,31,448,256)
            self.material('trim',rough=.58,metal=.19)
        cliff=surface(self.work,'cliff_side',[131,136,141] if self.frozen else [159,135,112],1.38,46,640,320)
        self.material('rock',*cliff,prop=True)
        mat=self.props.material('far',*cliff)
        samples=(280,296,288) if self.frozen else (244,224,200)
        for i in range(3):
            ridge(self.props,'ridge'+str(i),mat,i,self.frozen,samples=samples)
        environment(self)

    def face(self,key,pts,color,uv=None,scale=4):
        if key=='glow':
            color=(*((1,.45,.13) if color[:3]==AMBER else (.28,.58,.73)),color[3]*.46)
        elif self.frozen:
            if key in ('steel','trim','freight'):
                color={RUST:(.79,.25,.083),STEEL:(.62,.67,.71),IRON:(.24,.29,.34),
                       DARK:(.086,.107,.127),SEA:(.17,.34,.39)}.get(color,color)
            if key=='rock':
                color=(.32,.4,.49)
        else:
            if key=='trim' and color==LIME:
                key='stone'
            if key in ('stone','ashlar','road','timber'):
                color={LIME:(.97,.94,.88),SAND:(.77,.7,.59),WOOD:(.58,.46,.32),
                       SEA:(.16,.45,.43)}.get(color,color)
        sizes={'sand':6,'slush':7,'bunker':4.8,'freight':(6.4,2.72),'steel':3.2,'trim':2.1,
               'stone':3.7,'ashlar':4.3,'road':4.2,'timber':1.7,'rock':6,'earth':5,'slab':3.6}
        if uv is None and key in sizes:
            span=sizes[key]
            if key in ('road','sand','slush') and max(np.ptp(pts,axis=0))>120:
                span=10
            uv=project(self,pts,span)
        super().face(key,pts,color,uv,scale)
