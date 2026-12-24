"""Verdant Nexus. Run with python scripts/blockzero/verdant.py, then
node scripts/blockzero/verdant.mjs --capture. CPU only. Requires gltf-transform,
numpy, pillow with RAQM, opencv-python-headless, numba, fast-simplification and
scipy and shapely >= 2.1. Source downloads and intermediate files live outside the checkout.
"""
import json
import os
import random
import subprocess
import sys
from math import ceil, cos, hypot, pi, sin, tau
from pathlib import Path
from zipfile import ZipFile

import cv2
import numpy as np
import shapely as shp
from numba import njit
from PIL import Image, ImageDraw, ImageFont

import glb
from landscape import Landscape, pack, ridge
from night_kit import ROOT, CYAN, ICE, GOLD, AMBER, INK, CHROME, SIDES, TEAL, IRON, PINK, noise

WORK = Path.home()/'.cache/botbento-scratch/verdant18b'
WORK.mkdir(exist_ok=True, parents=True)
os.environ.update(TMPDIR=str(WORK), LIBGL_ALWAYS_SOFTWARE='1', CUDA_VISIBLE_DEVICES='')
ID = 'verdantnexus'
OUT = ROOT/'maps'/ID
OUT.mkdir(exist_ok=True)
WHITE = (1,1,1)
STONE = (.59,.68,.75)
BRONZE = (.58,.25,.055)
LIME = (.26,1,.52)
TREES = ['pine_tree_01','fir_tree_01','jacaranda_tree','fern_02']
ROCK = 'namaqualand_boulder_03'
FACADES = ['Facade021A','Facade022A','Facade024A','Facade025A']


def fetch(name,url,size=None):
    p=WORK/name
    if not p.exists() or size and p.stat().st_size!=size:
        tmp=p.with_suffix(p.suffix+'.part')
        subprocess.run(['curl','--fail','--location','--retry','3','-A','BotBento/1.0',
                        url,'-o',tmp],check=True)
        if size and tmp.stat().st_size!=size:
            raise ValueError('Incomplete download '+name)
        tmp.replace(p)
    return p


def sources():
    for name in FACADES:
        fetch(name+'.zip',f'https://ambientcg.com/get?file={name}_1K-JPG.zip')
    for name in TREES+[ROCK,'leafy_grass','brushed_concrete','large_grey_tiles','qwantani_sunset']:
        files=json.loads(fetch(name+'.json','https://api.polyhaven.com/files/'+name).read_text())
        def save(file,desc):
            fetch(file,desc['url'],desc['size'])
        if 'hdri' in files:
            save(name+'.hdr',files['hdri']['2k']['hdr'])
        elif name in TREES+[ROCK]:
            data=files['gltf']['1k']['gltf']
            save(name+'.gltf',data)
            for path,desc in data['include'].items():
                if path.endswith('.bin') or '_diff_' in path:
                    save(Path(path).name,desc)
        else:
            for channel in ['Diffuse','nor_gl','arm']:
                save(name+'_'+channel+'.jpg',files[channel]['1k']['jpg'])


def save_webp(name,pixels,q=80,folder=WORK):
    p=folder/(name+'.webp')
    Image.fromarray(np.clip(pixels,0,255).astype('uint8')).save(p,quality=q,method=5)
    return str(p)


def model(name,variant=0):
    doc=json.loads((WORK/(name+'.gltf')).read_text())
    def data(i):
        a=doc['accessors'][i]
        view=doc['bufferViews'][a['bufferView']]
        offset=view.get('byteOffset',0)+a.get('byteOffset',0)
        dtype={5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']]
        return np.memmap(WORK/(name+'.bin'),dtype,mode='r',offset=offset,
                         shape=(a['count'],{'VEC3':3,'VEC2':2,'SCALAR':1}[a['type']]))
    for p in doc['meshes'][variant]['primitives']:
        pos,n,uv=[data(p['attributes'][k]) for k in ('POSITION','NORMAL','TEXCOORD_0')]
        mat=doc['materials'][p['material']]
        tex=mat['pbrMetallicRoughness']['baseColorTexture']
        img=doc['images'][doc['textures'][tex['index']]['source']]['uri']
        trans=tex.get('extensions',{}).get('KHR_texture_transform',{})
        if trans:
            uv=uv*np.float32(trans['scale'])+np.float32(trans['offset'])
        yield pos,n,uv,data(p['indices']).reshape(-1,3),Image.open(WORK/Path(img).name),mat['name']


@njit(cache=True)
def raster(target,depth,points,normals,uv,indices,tex,green):
    """Orthographic software rasterizer. Keep real branch silhouettes, UVs and
    leaf normals, downsample with coverage so the mip chain retains fine twigs."""
    h,w=depth.shape
    for a,b,c in indices:
        x,y,z=points[a]
        u,v,s=points[b]-points[a]
        r,t,k=points[c]-points[a]
        det=u*t-v*r
        if abs(det)<1e-8:
            continue
        for j in range(max(0,ceil(y+min(v,t,0))),min(h,int(y+max(v,t,0))+1)):
            for i in range(max(0,ceil(x+min(u,r,0))),min(w,int(x+max(u,r,0))+1)):
                l=((i-x)*t-(j-y)*r)/det
                m=((j-y)*u-(i-x)*v)/det
                d=z+s*l+k*m
                if l<0 or m<0 or l+m>1 or d<=depth[j,i]:
                    continue
                depth[j,i]=d
                ix=int(((1-l-m)*uv[a,0]+l*uv[b,0]+m*uv[c,0])%1*tex.shape[1])%tex.shape[1]
                iy=int(((1-l-m)*uv[a,1]+l*uv[b,1]+m*uv[c,1])%1*tex.shape[0])%tex.shape[0]
                light=.79+.56*abs(normals[a,1]*.75+normals[a,0]*.45+normals[a,2]*.46)
                for ch in range(3):
                    tint=(.83,1.23,1.12)[ch] if green else 1.
                    target[j,i,ch]=min(255,(tex[iy,ix,ch]+12)*light*tint)
                target[j,i,3]=255


def foliage(name,angle,w,h,width,height):
    path=WORK/(name+str(angle)+'.png')
    if path.exists():
        return Image.open(path)
    pic=np.zeros((2*h,2*w,4),'uint8')
    depth=np.full(pic.shape[:2],-100,'f')
    for pos,n,uv,idx,image,material in model(name):
        p=np.array(pos)
        p[:,0]=w+(pos[:,0]*cos(angle)+pos[:,2]*sin(angle))*(2*w-8)/width
        p[:,1]=2*h-4-pos[:,1]*(2*h-8)/height
        p[:,2]=pos[:,2]*cos(angle)-pos[:,0]*sin(angle)
        raster(pic,depth,p,n,uv,idx,np.asarray(image.convert('RGB')),any(
            k in material for k in ('twig','leaves','fern')))
    alpha=pic[:,:,3].copy()
    rgb=pic[:,:,:3].copy()
    # Bleed colour out to transparent edges before WebP encoding.
    for i in range(4):
        rgb=np.where((rgb.max(2)==0)[:,:,None],cv2.dilate(rgb,np.ones((3,3),'uint8')),rgb)
    small=cv2.resize(rgb,(w,h),interpolation=cv2.INTER_AREA)
    mask=cv2.resize(alpha,(w,h),interpolation=cv2.INTER_AREA)
    out=Image.fromarray(np.dstack([small,np.minimum(255,mask*1.4).astype('uint8')]))
    out.save(path)
    return out


def detail_pack():
    from scipy.spatial import cKDTree
    import fast_simplification
    writer=glb.Writer()
    atlas=Image.new('RGBA',(2048,2048))
    for i,(name,width,height) in enumerate(zip(TREES[:2],[9.2,7.5],[20.5,19.1])):
        for j in range(2):
            atlas.paste(foliage(name,j*pi/2,512,1024,width,height),((2*i+j)*512,0))
    atlas.paste(foliage(TREES[2],0,1024,768,27,20),(0,1024))
    atlas.paste(foliage(TREES[3],0,512,240,1.1,.42),(0,1792))
    atlas.paste(Image.open(WORK/'pine_tree_01_trunk_a_diff_1k.jpg').resize((512,768)),(1536,1024))
    pos,n,uv,idx,tex,_=next(model(ROCK))
    atlas.paste(tex.resize((512,512)),(1024,1024))
    # A small common palette lets lamp posts, marker stakes and trees share
    # one material, one batched draw and one alpha-tested texture.
    draw=ImageDraw.Draw(atlas)
    glow=Image.new('RGB',atlas.size)
    for j,c in enumerate(['#273847','#8da5af','#f6f6ec','#39eeff','#ff9a27']):
        rect=(1024+j*100,1600,1122+j*100,1710)
        draw.rectangle(rect,c)
        if j>1:
            ImageDraw.Draw(glow).rectangle(rect,c)
    atlas.save(WORK/'forest.webp',quality=84,method=6)
    glow.save(WORK/'lenses.webp',lossless=True)
    mat=writer.material('canopy',str(WORK/'forest.webp'),alphaMode='MASK',alphaCutoff=.31,
                        doubleSided=True,emissiveTexture={'index':writer.texture(str(WORK/'lenses.webp'))},
                        emissiveFactor=[1,1,1])
    def emit(key):
        writer.mesh(key,v,norm,f,[mat]*len(f),uv=np.array(uvs)/2048)
        v.clear(); norm.clear(); f.clear(); uvs.clear()
    def quad(points,rect,normals=None):
        a,b,c,d=rect
        f.append(list(range(len(v),len(v)+4)))
        v.extend(points)
        uvs.extend([(a,d),(c,d),(c,b),(a,b)])
        if normals is None:
            vec=np.cross(np.subtract(points[1],points[0]),np.subtract(points[2],points[0]))
            normals=[vec/np.linalg.norm(vec)]*4
        norm.extend(normals)
    v,norm,f,uvs=[],[],[],[]
    for i,(key,width,height,base,r) in enumerate([('pine',9.2,20.5,5,.36),('fir',7.5,19.1,5,.34),
                                               ('jacaranda',27,20,0,.65),('fern',1.1,.42,0,0)]):
        if base:
            for j in range(6):
                def trunk(k,y):
                    radius=r*(1-y/19)
                    return (radius*sin(k*pi/3),y,radius*cos(k*pi/3))
                quad([trunk(j,0),trunk(j+1,0),trunk(j+1,11),trunk(j,11)],(1540,1028,2044,1788))
        for j in range(3):
            angle=j*pi/3
            u=i*1024+(j%2)*512
            rect=(u+1,1,u+511,1023-base/height*1024) if i<2 else (
                (1,1025,1023,1791) if i==2 else (1,1793,511,2031))
            def p(x,y):
                return (cos(angle)*x*width/2,y,-sin(angle)*x*width/2)
            quad([p(-1,base),p(1,base),p(1,height),p(-1,height)],rect,
                 [(x*cos(angle)*.6,.8,-x*sin(angle)*.6) for x in [-1,1,1,-1]])
        emit(key)
    # Decimate the actual scan. Transfer UVs and soft normals across seams.
    verts,faces=fast_simplification.simplify(np.array(pos),np.array(idx,dtype='i'),target_count=172)
    nearest=cKDTree(pos).query(verts)[1]
    verts-=np.array([verts[:,0].mean(),verts[:,1].min(),verts[:,2].mean()])
    writer.mesh('boulder',verts,n[nearest],faces,[mat]*len(faces),uv=(1026+uv[nearest]*508)/2048)
    def beam(x,y,z,w,h,d,swatch):
        q=[(x+w*a*.5,y+j*h,z+d*b*.5) for j in (0,1) for b in SIDES for a in SIDES]
        for face in [(1,3,2,0),(6,7,5,4),(6,4,0,2),(5,7,3,1),(7,6,2,3),(4,5,1,0)]:
            quad([q[i] for i in face],(1060+100*swatch,1640,1080+100*swatch,1660))
    beam(0,0,0,.3,1.1,.35,0)
    beam(0,1,0,.15,5,.18,1)
    beam(0,1.4,.1,.09,3.6,.032,3)
    beam(0,5.98,1.1,.36,.17,2.5,0)
    beam(0,5.93,1.42,.29,.06,1.8,2)
    beam(0,6.15,0,.11,.21,.13,4)
    emit('maglevLight')
    pack(writer,WORK,ROOT/'tex'/(ID+'-detail.glb'))
    print(writer.stats)


def sky(sun):
    # Landscape shader maps [horizon,zenith] onto the full V axis.
    raw=cv2.imread(str(WORK/'qwantani_sunset.hdr'),-1)[:,:,::-1]
    _,x=np.unravel_index(raw.mean(2).argmax(),raw.shape[:2])
    raw=np.roll(raw,int((np.arctan2(sun[2],sun[0])/tau+.5)*2048)-x,axis=1)
    upper=cv2.resize(raw[:500],(2048,1024))
    rgb=upper/np.percentile(upper,70)
    base=np.power(rgb/(rgb+1.14),.56)
    height=np.linspace(0,1,1024)[:,None,None]
    tint=base*([.34,.59,.92]+height**2*[.7,.15,-.23])+height**7*[.24,.04,.06]
    save_webp('sky',tint*255,93,OUT)
    probe=cv2.resize(tint**2.2,(512,128),interpolation=cv2.INTER_AREA)*1.48+[.11,.14,.21]
    lower=cv2.resize(raw[512:],(512,128),interpolation=cv2.INTER_AREA)
    lower=np.minimum(.45,lower/np.percentile(upper,70))*.52+[.105,.135,.18]
    cv2.imwrite(str(OUT/'probe.hdr'),np.vstack([probe,lower])[:,:,::-1].astype('f'))


def surfaces(m):
    def surface(key,name,q,prop=False):
        paths=[]
        for k,channel in enumerate(['Diffuse','nor_gl','arm']):
            size=1024 if k==0 else 512 if k==1 else 256
            im=Image.open(WORK/(name+'_'+channel+'.jpg')).convert('RGB')
            pix=np.asarray(im.resize((size,size),Image.Resampling.LANCZOS),float)
            if k==0:
                if key=='sand':
                    pix=pix*[.89,1.17,1.04]+[7,22,12]
                else:
                    pix=pix*.84+36
            if k==2:
                pix[:,:,2]=0
                if key=='tile':
                    pix[:,:,1]*=.43
            paths.append(save_webp(key+str(k),pix,q if k==0 else 66))
        m.material(key,*paths,prop=prop)
    surface('sand','leafy_grass',73)
    surface('stone','brushed_concrete',75)
    surface('tile','large_grey_tiles',80)
    road=ROOT.parent/'ironroad/tex'
    wet=np.array(Image.open(road/'asphalt_rough.webp').convert('L').resize((512,512)),float)
    rng=np.random.default_rng(203)
    wet=np.clip(wet*.63+noise(rng,512,6)*19,69,148)
    arm=save_webp('roadARM',np.stack([wet*0+255,wet,139-wet*.6],axis=2),76)
    for key,base,prop in [('road','asphalt',False),('far','cliff',True),('steel','container',True)]:
        src=[str(road/(base+'_'+channel+'.webp')) for channel in ['diff','nor']]
        if key=='road':
            src[1]=save_webp('roadNormal',np.asarray(Image.open(src[1]).resize((512,512))),72)
            src.append(arm)
        m.material(key,*src,prop=prop,rough=.58,metal=.28 if key=='steel' else 0)
    # The renderer casts both cascades from structural alloy. Decorative
    # fins, road markings and cable runs share its unshadowed tower trim pass.
    m.material('alloy',rough=.32,metal=.48)
    m.material('towerTrim',rough=.32,metal=.48)
    m.material('glow')
    m.material('glass',doubleSided=True,alphaMode='BLEND')
    m.material('sea',rough=.21,metal=.53)
    m.material('timber',str(ROOT.parent/'apexgt/tex/metal_diff.webp'),rough=.68)
    # Office bays retain the source mullions and tile in both dimensions.
    # Lit windows and dark mechanical floors repeat at different intervals.
    for i,name in enumerate(FACADES):
        with ZipFile(WORK/(name+'.zip')) as z:
            def channel(ch):
                path=next(p for p in z.namelist() if p.endswith('_'+ch+'.jpg'))
                return np.asarray(Image.open(z.open(path)).convert('RGB').resize((512,512)),float)
            tex=channel('Color')
            nor=channel('NormalGL')
        emit=np.zeros_like(tex)
        cols=[16,12,8,10][i]
        rows=[10,12,12,12][i]
        for x in range(cols):
            for y in range(rows):
                if rng.random()>.23:
                    continue
                a,b=int(x*512/cols)+5,int(y*512/rows)+3
                w,h=int(512/cols)-10,int(512/rows)-12
                light=rng.choice([[245,127,47],[44,193,219],[181,239,255]])*rng.uniform(.28,1)
                emit[b:b+h,a:a+w]=light
                emit[b+3:b+6,a:a+w]=light*1.27
                emit[b:b+h,a+w//2:a+w//2+1]*=.1
        maps=[save_webp(name+'glass',tex*[.6,.99,1.38],86),save_webp(name+'relief',nor,74)]
        em=m.props.texture(save_webp(name+'lit',emit,93))
        m.material('office'+str(i),*maps,prop=True,metal=.63,rough=.23,
                   emissiveTexture={'index':em},emissiveFactor=[.8,.86,1])
    signs(m)
    # Keep the mountains outside the square boundary even at its corners,
    # and inside the theatre's 900 m far plane from the opposite shore.
    class Horizon:
        def mesh(self,key,p,n,*args,**kwargs):
            x,y,z=p.T
            radius=np.hypot(x,z)
            edge=289*radius/np.maximum(abs(x),abs(z))
            t=(radius/(225 if key=='horizon1' else 390)-.57)/.91
            blend=np.clip(.59*t if key=='horizon1' else .51+.48*t,0,1)
            scale=(edge+blend*(494-edge))/radius
            vertices=np.stack([x*scale,y*(.87 if key=='horizon1' else 1.04),z*scale],axis=1)
            m.props.mesh(key,vertices,n,*args,**kwargs)
    for k in (1,2):
        ridge(Horizon(),'horizon'+str(k),m.mat['far'][1],k,True)


def signs(m):
    labels=[('NEXUS','CITADEL   /   12'),('HELIX','BIOTECH   /   04'),('RIDGE','RANGER STATION'),
            ('SOLAR','CARGO   /   PIER 8'),('MAGLEV','ORBITAL EXPRESS'),('ZENITH','SKY LOUNGE'),
            ('LOBBY','↑  ROOF     /     03'),('ORBIT','TRANSIT   /   02')]
    im=Image.new('RGB',(2048,1024),'#050d19')
    draw=ImageDraw.Draw(im)
    def letter(x,y,text,size,color='white',align='mm',mono=False):
        suffix='Mono' if mono else ''
        font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans'+suffix+'-Bold.ttf',size)
        draw.text((x,y),text,font=font,fill=color,anchor=align)
    for i,(word,sub) in enumerate(labels):
        x,y=(i%2)*1024,(i//2)*192
        c=['#32eaff','#98ffc1','#ffbb60','#ff893c','#40d9ff','#ff5082','#96f3ff','#ff9c50'][i]
        draw.rectangle((x+8,y+8,x+1016,y+183),outline=c,width=4)
        for j in range(3):
            a=x+30+j*36
            draw.polygon([(a,y+145),(a+47,y+42),(a+76,y+42),(a+29,y+145)],fill=c)
        letter(x+229,y+76,word,115,align='lm')
        letter(x+236,y+150,sub,35,c,'lm',True)
        letter(x+909,y+97,'%02d'%(i+1),85,c,mono=True)
    draw.rectangle((5,773,2042,1018),outline='#4ce8b1',width=6)
    letter(588,897,'FREE PALESTINE',107)
    letter(1166,896,'·',145,'#ff4562')
    letter(1604,883,'فلسطين حرة',113,'#75ffd1')
    p=str(WORK/'wayfinding.webp')
    im.save(p,quality=93)
    m.material('sign',p,prop=True,emissiveTexture={'index':m.props.texture(p)},emissiveFactor=[.91,.95,1])


class Nexus(Landscape):
    def __init__(self):
        self.work,self.folder=WORK,OUT
        self.size=[560,560]
        self.origin,self.angle=(0.,0.,0.),0.
        self.world,self.props=glb.Writer(),glb.Writer()
        self.mat,self.geometry,self.lights={},{},[]
        self.rng=random.Random(1812)
        self.frozen=False
        self.manifest=dict(id=ID,name='Verdant Nexus',size=self.size,version=1,landscape=True,
            blurb='Fight from the pine ridge to the glass gardens. Cross the skywalks or take the Maglev ring to Solar Harbor.',
            bounds=[[-280,0,-280],[280,136,280]],preview='preview.webp',uvScale=32,terrace=3,climb=9,minDrop=.48,
            sun=dict(dir=[-.76,.39,.55],color=[1,.66,.4],intensity=3.8),haze=dict(color=[.68,.45,.45],density=.00165),
            exposure=1.17,ring=dict(center=[0,0],radius=hypot(280,280)),
            files=dict(world='world.glb',navmesh='navmesh.json',sky='sky.webp',hdr='probe.hdr',shade='shade.webp'),
            cameras=dict(menu=[[6,3,19],[-6,6,-28]],overview=[[-127,87,158],[12,12,0]]),
            zones=[['Nexus Citadel',-111,111,-110,110],['Emerald Forest',-222,-111,-130,222],
                   ['Verdant Pine Ridge',-222,222,-222,-110],['Bio-Dome Research Park',111,222,-110,127],
                   ['Solar Harbor',-111,222,110,222],['Maglev Ring',-280,280,-280,280]],
            hardpoints=[],indoor=[],colliders=[],detail=[],flags=[],buildings=[],
            vehicles=dict(rover=[[4,0,14,0],[-238,0,85,0],[50,0,-238,-1.571],
                                 [238,0,-67,3.142],[-76,0,238,1.571],[154,0,-4,-1.571]],
                          heli=[[-29,9,-28,.8],[29,9,28,-2.1],[146,0,146,-.5],[-166,6,-161,1.2]]))

        self.hills=[]
        self.ground=[]

        self.point('Forest Lookout',-165,6,-141,6)
        self.point('Nexus Plaza',0,0,0,7)
        self.point('Bio-Dome',153,0,83,6)
        self.point('Solar Harbor',48,0,174,6)
        self.point('Skywalk',0,9,-32,4)
        self.point('West Station',-186,3,90,6)

    def face(self,key,pts,color,uv=None,scale=4):
        if key=='trim':
            key='towerTrim'
        if key in ('sea','stone','tile','sand','road') and all(
                -.31<=p[1]+self.origin[1]<=.048 for p in pts) and len(set(p[1] for p in pts))==1:
            points=[self.at(*p) for p in pts]
            poly=shp.Polygon([(x,z) for x,y,z in points])
            if poly.area>.001:
                self.ground.append((points[0][1],poly,key,color))
            return
        if key.startswith('office'):
            scale=27
        elif key in ('sand','road','steel','timber'):
            scale={'sand':7,'road':6,'steel':4,'timber':2}[key]
        elif key=='tile':
            scale=5
        super().face(key,pts,color,uv,scale)

    def plane(self,x,y,z,w,d,c,key='trim'):
        # Split long faces before transforming repeating UVs to UNORM16.
        nx,nz=ceil(w/78),ceil(d/78)
        for i in range(nx):
            for j in range(nz):
                a,b=x-w/2+i*w/nx,z-d/2+j*d/nz
                self.face(key,[(a,y,b),(a,y,b+d/nz),(a+w/nx,y,b+d/nz),(a+w/nx,y,b)],c)

    def label(self,x,y,z,w,idx):
        u,v=(idx%2)*.5,idx//2*.1875
        h=w*.1875
        if idx==8:
            u,v,h=0,.75,w/8
        a=u+(1 if idx==8 else .5)
        b=v+(.25 if idx==8 else .1875)
        self.face('sign',[(x-w/2,y,z),(x+w/2,y,z),(x+w/2,y+h,z),(x-w/2,y+h,z)],
                  WHITE,[(u+.001,b-.002),(a-.001,b-.002),(a-.001,v+.002),(u+.001,v+.002)])

    def incline(self,x,y,z,run,rise,width,yaw,key='stone',stairs=False):
        # The worker samples every metre. Keep both cheeks of each stair
        # on grid lines so the bot cannot plan a shortcut through the glass.
        if stairs:
            centre=self.at(x,y,z)
            assert all(abs(c-round(c))<1e-5 for c in centre)
        # One smooth collision wedge backs all the visible stair treads.
        with self.frame(x,y,z,yaw):
            a,b,c=self.at(0,rise/2,0)
            self.manifest['colliders'].append([a,b,c,run/2,rise/2,width/2,self.angle,1,2 if stairs else 5])
            if stairs:
                # Continuous glass cheeks keep the metre-grid bots in the
                # stairwell until they reach a landing at either end.
                for s in SIDES:
                    self.block(0,0,s*width/2,run-.06,rise+.84,.18,TEAL,'glass',4)
                for i in range(15):
                    h=rise*(i+1)/15
                    u=(i+.5)*run/15-run/2
                    self.box(u,0,0,run/15,h,width,STONE,'tile')
                    self.box(u-run/30,h-.09,0,.04,.07,width,(*CYAN,.28),'glow')
                for s in SIDES:
                    self.beam((-run/2,.88,s*width/2),(run/2,rise+.88,s*width/2),.042,CHROME)
                    for t in (-.49,0,.49):
                        self.box(t*run,rise*(t+.5),s*width/2,.066,.9,.066)
            else:
                a,b=run/2,width/2
                for s in SIDES:
                    # Block shallow side entries which look like a single step
                    # on the worker's coarser sliced representation.
                    self.block(-a+3,0,s*b,6,1.36,.42,IRON,'stone')
                    self.box(-a+3,1.36,s*b,6,.08,.46,GOLD)
                self.face(key,[(-a,0,-b),(-a,0,b),(a,rise,b),(a,rise,-b)],WHITE)
                for s in SIDES:
                    self.face('far',[(-a,0,b*s),(a,0,b*s),(a,rise,b*s)][::s],STONE)
                self.face('far',[(a,0,b),(a,0,-b),(a,rise,-b),(a,rise,b)],STONE)

    def fixture(self,key,x,y,z,yaw,size):
        self.manifest['detail'].append([key,*self.at(x,y,z),self.angle+yaw,size])

    def terrain_mesh(self):
        # Cut all ground finishes against one another. At 400 m a centimetre
        # depth offset is not enough to keep bitumen and grass from flickering.
        land=shp.Polygon([(-376,-376),(376,-376),(376,203),(310,211),(265,192),
                          (221,200),(207,178),(202,163),(-101,189),(-103,201),
                          (-128,207),(-157,244),(-166,304),(-220,375),(-376,375)])
        areas={}
        for y,poly,key,c in self.ground:
            if key=='sand':
                poly=poly.intersection(land)
            areas.setdefault((y,key,c),[]).append(poly)
        covered=shp.Polygon()
        for (y,key,c),parts in sorted(areas.items(),reverse=True):
            layer=shp.union_all(parts,grid_size=.001)
            mesh=layer.difference(covered,grid_size=.001)
            covered=shp.union(covered,layer,grid_size=.001)
            if mesh.is_empty:
                continue
            step=18 if key=='sand' else 72
            x0,z0,x1,z1=mesh.bounds
            for x in range(int(x0)-1,int(x1)+1,step):
                for z in range(int(z0)-1,int(z1)+1,step):
                    cell=mesh.intersection(shp.box(x,z,x+step,z+step),grid_size=.001).buffer(0)
                    if cell.is_empty:
                        continue
                    for tri in shp.constrained_delaunay_triangles(cell).geoms:
                        if tri.area<.0001:
                            continue
                        pts=[(a,max(y,-.09),b) for a,b in list(tri.exterior.coords)[:3]]
                        if tri.exterior.is_ccw:
                            pts.reverse()
                        super().face(key,pts,c,scale=7 if key=='sand' else 5)
                        if key=='sand':
                            colors=self.geometry[key][-1]
                            for j,(a,_,b) in enumerate(pts):
                                v=.55+.16*sin(a*.14-b*.08)+.19*cos(b*.36+a*.19)+.08*cos(b*.03)
                                colors[-3+j]=(.37+.58*v,.46+.55*v,.28+.54*v,1)

    def finish(self):
        self.terrain_mesh()
        for k,(writer,mat) in self.mat.items():
            v,n,f,t,c=self.geometry[k]
            if not f:
                continue
            assert np.isfinite(n).all(),k
            writer.mesh(k,v,n,f,[mat]*len(f),uv=t if k not in ('glow','alloy','towerTrim','glass','sea') else None,color=c)
        for writer,dest in [(self.world,OUT/'world.glb'),(self.props,ROOT/'tex'/(ID+'.glb'))]:
            print(writer.stats)
            pack(writer,WORK,dest)
        self.contacts()
        sky(self.manifest['sun']['dir'])
        def clean(x):
            if isinstance(x,dict):
                return {k:clean(v) for k,v in x.items()}
            if isinstance(x,(tuple,list)):
                return [clean(v) for v in x]
            if isinstance(x,float):
                return int(round(x)) if abs(x-round(x))<1e-6 else round(x,5)
            return x
        layout=WORK/'layout.json'
        layout.write_text(json.dumps(clean(self.manifest)))
        subprocess.run(['node',Path(__file__).with_suffix('.mjs'),layout],check=True)

    def contacts(self):
        # Shadow footprints and tree roots at street, gallery and ridge level.
        layers=[]
        for level in (0,3,6):
            a=np.zeros((1680,1680),'uint8')
            for x,y,z,w,h,d,yaw,kind,mat in self.manifest['colliders']:
                if kind or y-h>level+.15 or y+h<level+.1:
                    continue
                p=(round((x+280)*3),round((z+280)*3))
                cv2.rectangle(a,(p[0]-round(w*3),p[1]-round(d*3)),(p[0]+round(w*3),p[1]+round(d*3)),255,-1)
                if mat==1:
                    cv2.ellipse(a,p,(10,7),-39,0,360,190,-1)
            layers.append(255-cv2.GaussianBlur(a,(0,0),4)*.49-cv2.GaussianBlur(a,(0,0),1.3)*.34)
        save_webp('shade',np.stack(layers,axis=2),86,OUT)


def heliport(m,x,y,z):
    with m.frame(x,y,z):
        m.plane(0,.028,0,12,12,INK)
        for j in range(36):
            with m.frame(0,0,0,j*tau/36):
                m.plane(0,.052,5,.9,.3,WHITE if j%9 else GOLD)
                if j%3==0:
                    m.plane(0,.06,5.44,.55,.09,(*AMBER,.52),'glow')
        for s in SIDES:
            m.plane(1.3*s,.058,0,.49,3.9,WHITE)
        m.plane(0,.058,0,2.6,.43,WHITE)


def monument(m,x,y,z):
    with m.frame(x,y,z):
        for s in SIDES:
            m.block(s*9,0,0,1.6,6,1.8,IRON,'stone')
            m.glow(9*s,.65,1,.24,5.39,.12,CYAN)
            m.beam((s*9,3,0),(s*6,6.5,0),.23,CHROME)
        m.block(0,6,0,20,2.8,1.7,INK,'alloy',2)
        for a in (0,pi):
            with m.frame(0,0,0,a):
                m.label(0,6.25,1.12,18.7,8)
                m.glow(0,6,.91,20,.094,.05,LIME)
        m.manifest['flags'].append([x,y+8.8,z,0])


def office(m,x,z,yaw):
    """A switchback stair uses alternating wells, leaving a complete landing
    around the stair at every level. Windows are open for shots in both directions."""
    with m.frame(x,0,z,yaw):
        m.manifest['buildings'].append([x,z,yaw])
        m.manifest['indoor'].append([x-13,0,z-11,x+13,8.74,z+11])
        m.plane(0,.046,0,26,22,STONE,'tile')
        for level in range(3):
            y=level*3
            sign=(-1)**level
            well=-7 if level!=1 else -2
            for a,b in [(-11,well-2),(well+2,11)]:
                m.block(0,y+2.76,(a+b)/2,26,.24,b-a,STONE,'tile')
            for s in SIDES:
                m.block(9*s,y+2.76,well,8,.24,4,STONE,'tile')
            m.incline(0,y,well,10,3,3.92,0 if sign==1 else pi,stairs=True)
            for s in SIDES:
                # Window ribbons end at the open walk-through entrances.
                with m.frame(0,y,0,0 if s==1 else pi):
                    for t in SIDES:
                        m.block(12.58*t,0,10.55,.84,2.76,.9,IRON)
                        m.block(3.1*t,0,10.55,.82,2.76,.9,IRON)
                        m.block(7.8*t,0,10.6,8.78,.82,.66,STONE)
                        m.block(7.8*t,2.38,10.6,8.78,.38,.66,STONE)
                        for dx in (-1.6,1.6):
                            m.box(t*7.8+dx,.82,10.61,.076,1.57,.17,CHROME)
                        m.glow(7.8*t,.76,10.97,8.7,.055,.085,CYAN,.38)
                    if level:
                        m.block(0,0,10.6,5.44,.82,.66,IRON)
                    m.box(0,2.68,11.12,26.5,.38,.52,INK)
                    m.glow(0,2.8,11.4,26.26,.084,.045,AMBER if level==1 else CYAN,.42)
                    m.block(12.72,0,0,.55,.86,20.4,STONE)
                    m.block(12.72,2.36,0,.55,.4,20.4,STONE)
                    m.box(13,2.7,0,.6,.35,22,INK)
                    m.glow(13.32,2.82,0,.08,.09,21.9,CYAN,.39)
                    for j in (-7,-2,3,8):
                        m.block(12.7,0,j,.72,2.76,.46,IRON)
                        m.box(12.27,0,j,.17,2.76,.73,CHROME)
                m.block(7.7*s,y,4,.73,2.76,.73,STONE)
                m.glow(7.7*s,y+.3,4.39,.19,2.14,.05,AMBER,.39)
                for j in [-6,2,8]:
                    m.box(7.8*s,y+2.67,j,5.6,.09,.56,INK)
                    m.glow(7.8*s,y+2.65,j,5.4,.04,.3,ICE,.52)
            # Deck counter with a recessed kick strip and a bank of terminals.
            with m.frame(-3 if level!=1 else 3,y,3):
                m.block(0,0,0,4.9,1.04,1.28,INK,'alloy',2)
                m.box(0,1.04,0,5.16,.09,1.46,STONE,'tile')
                m.glow(0,.15,.66,4.76,.064,.036,CYAN,.52)
                for t in SIDES:
                    m.box(t*1.5,1.12,0,.12,.21,.12)
                    m.box(t*1.5,1.3,0,.85,.47,.08,INK)
                    m.glow(t*1.5,1.34,-.05,.76,.39,.03,CYAN,.27)
                    m.box(2.32*t,.1,.66,.16,.94,.08,CHROME)
            m.block(0,y+2.38,10.72,5.4,.38,.63,INK,'alloy',2)
            m.label(0,y+2.42,11.54,5.38,6 if not level else 5)
            m.box(0,y+2.52,0,9.8,.2,.58,INK)
            m.glow(0,y+2.5,0,9.42,.04,.31,ICE,.44)
            if level==0:
                m.box(0,1,-9.97,6.5,1.32,.24,INK)
                m.label(0,1.04,-9.82,6.2,0)
                # Recessed benches, guide strips and illuminated planters.
                for s in SIDES:
                    m.block(10.98*s,0,1.6,1.12,.51,4.08,TEAL,'alloy',2)
                    m.box(s*11.46,.5,1.6,.2,.64,4.12,IRON)
                    for i in range(3):
                        m.box(s*10.87,.51,.24+i*1.39,.95,.13,1.26,BRONZE)
                    m.glow(10.4*s,.23,1.6,.07,.064,3.84,CYAN,.33)
                    m.block(7.68*s,0,6,1.56,.65,1.55,IRON,'tile')
                    m.fixture('fern',s*7.68,.65,6,1.3,.98)
                    m.plane(s*2.2,.071,7.1,.088,6.6,(*CYAN,.28),'glow')
                    m.plane(s*3.44,.068,7.1,.14,6.6,GOLD)
        for s in SIDES:
            m.block(0,9,10.72*s,25,.55,.46,IRON)
            for a,b in [(-10.5,-2.6),(2.6,10.5)]:
                m.block(s*12.8,9,(a+b)/2,.45,.68,b-a,IRON)
            for t in SIDES:
                m.box(12.76*s,0,11.14*t,.87,9.72,.68,BRONZE)
                m.glow(12.76*s,.3,11.5*t,.14,9.04,.05,AMBER,.43)
        m.box(0,2.73,12,8.2,.31,2.48,INK)
        m.glow(0,2.7,13.2,8.22,.12,.14,ICE)
        m.label(0,3.17,11.51,10.5,0 if x<0 else 7)


def tower(m,x,z,w,d,h,index):
    # Cluster setbacks, fins, crowns and occupied floors into material batches.
    c=[CYAN,AMBER,PINK,LIME][index%4]
    with m.frame(x,0,z):
        m.block(0,0,0,w,5,d,IRON,'stone')
        key='office'+str(index%4)
        m.block(0,5,0,w,h-5,d,WHITE,key)
        m.box(0,h,0,w*.84,h*.092,d*.84,(.7,.87,1),key)
        m.box(0,h-1.1,0,w+.56,1.36,d+.56,INK)
        for s in SIDES:
            for t in SIDES:
                m.box(s*(w/2-.53),0,t*(d/2-.53),1.48,h+2,1.48,INK)
                m.glow(s*(w/2-.53),3,t*(d/2+.25),.19,h-1,.14,c,.29)
                m.glow(s*(w/2+.25),h*.3,t*(d/2-.53),.12,h*.7,.19,c,.37)
            with m.frame(0,0,0,0 if s==1 else pi):
                for j in range(1,ceil(h/17)):
                    m.box(0,j*17,0,w+.36,.54,d+.36,IRON)
                for j in (4.7,h-1):
                    m.glow(0,j,d/2+.36,w,.16,.11,c,.44)
                    m.glow(w/2+.36,j,0,.11,.16,d,c,.44)
                for a in [0,pi/2]:
                    with m.frame(0,0,0,a):
                        front,span=(w,d) if a else (d,w)
                        for j in range(-2,3):
                            m.box(j*span/5,.46,front/2+.1,span*.17,3.5,.26,INK)
                            u,v,t=j*span/5,front/2+.295,span*.075
                            m.face('office2',[(u-t,.73,v),(u+t,.73,v),(u+t,3.72,v),(u-t,3.72,v)],TEAL)
                        m.box(0,4.04,front/2+.4,span,.49,1.24,CHROME)
                        m.label(0,1.18,front/2+.34,min(span*.55,13),index%8)
                        m.label(0,h-7,front/2+.46,span*.86,5 if index%2 else 7)
                        if index%3==0:
                            for j in (-1,0,1):
                                m.box(j*1.31,6,front/2+.28,.68,h*.75,.74,IRON)
                                m.glow(j*1.31,8,front/2+.7,.24,h*.74,.1,c,.25)
        if index%2:
            m.column(0,h,0,.53,14,CHROME,n=6,top=.09)
            m.glow(0,h+13.81,0,.45,.46,.45,PINK)
        if index%3==1:
            for s in SIDES:
                m.beam((-w/2,6,s*(d/2+.37)),(w/2,h-3,s*(d/2+.37)),.44,CHROME)


def city(m):
    for x in (-29,29):
        for z in (-32,32):
            office(m,x,z,0 if z<0 else pi)
    for z in (-32,32):
        m.block(0,8.53,z,32,.47,5,IRON,'tile',2)
        for s in SIDES:
            m.block(0,9,z+s*2.39,32,.88,.22,TEAL,'glass',4)
            m.glow(0,9.89,z+s*2.39,32,.08,.18,CYAN,.38)
            m.box(0,8.02,z+2.34*s,32,.76,.44,INK)
            m.glow(0,8.08,z+2.59*s,32,.09,.1,AMBER,.53)
    monument(m,0,0,-17)
    towers=[(-31,-65,25,21,91),(32,-66,26,23,67),(-66,-29,21,27,71),(65,-30,20,26,110),
            (63,34,19,27,58),(-67,33,21,23,47),(-32,66,22,19,56),(30,67,23,24,77),
            (-75,-74,29,32,45),(73,-78,27,29,62),(-72,74,26,25,39),(76,74,24,24,46),
            (-97,-32,14,21,37),(96,-25,16,19,51),(-95,37,13,24,28),(97,28,16,20,43),
            (-24,-96,26,12,72),(35,-94,20,13,29),(-37,95,24,14,29),(29,98,21,13,38)]
    for i,t in enumerate(towers):
        tower(m,*t,i)
    # Parklets break the long avenues without blocking the two traffic lanes.
    for a in range(4):
        with m.frame(0,0,0,a*pi/2):
            for j in (16,47,61,81,99):
                for s in SIDES:
                    m.block(j,0,s*11,5,1,2,IRON)
                    m.glow(j,.79,s*11,5.08,.083,2.06,CYAN,.35)
                    m.plane(j,1.04,s*11,4.5,1.7,(.28,.7,.42),'sand')
                    m.fixture('jacaranda',j,1,s*11,j,7.9 if j==16 else 10)
                    m.fixture('fern',j+1.3,1,s*11,j,.82)
            for j in (31,54,79,96):
                m.fixture('maglevLight',j,0,8.7,pi,6.36)
                m.solid(j,0,8.7,.3,6,.3)
            for j in (-5,5):
                for k in range(-6,7):
                    m.plane(13,.069,j+k*.7,2,.28,STONE)
            # Diagonal cantilever supports flank the raised guideway.
            for j in (32,48,84):
                m.block(j,0,-9,.65,7.12,.7,IRON,'alloy',2)
                m.beam((j,4,-9),(j,7,-6),.22,CHROME)
            m.box(62,7,-7,65,.56,1.15,INK)
            m.glow(62,7.33,-6.4,65,.095,.13,CYAN,.42)


def ring(m):
    # Four tangent straights and quarter circles with a 42 m turning radius.
    # The southern viaduct is a continuous driveable slope across the inlet.
    for side in range(4):
        with m.frame(0,0,0,side*pi/2):
            for a,b in ([(-190,26),(178,190)] if side==0 else [(-190,190)]):
                m.plane((a+b)/2,.042,232,b-a,18,WHITE,'road')
                for k in (-8.6,-.17,.17,8.6):
                    m.plane((a+b)/2,.066,232+k,b-a,.14,GOLD if abs(k)<1 else WHITE)
                for j in range(a+2,b-2,8):
                    for s in SIDES:
                        m.plane(j,.063,232+s*4.4,3.8,.15,WHITE)
            for j in range(-185,190,24):
                if side==0 and 24<=j<185 or abs(j)<13:
                    continue
                m.fixture('maglevLight',j,0,242,pi,8.6)
                m.solid(j,0,242,.34,8,.34)
                m.box(j,0,243,21,.92,.53,IRON)
                m.solid(j,0,243,21,.92,.53)
                m.glow(j,.86,243,21,.065,.54,CYAN,.23)
            for j in range(16):
                a,b=j*pi/32,(j+1)*pi/32
                def arc(r,t,y):
                    return (190+r*sin(t),y,190+r*cos(t))
                for r,R,y,c,key in [(33,51,.042,WHITE,'road'),(33.24,33.46,.064,WHITE,'trim'),
                                    (50.56,50.78,.064,WHITE,'trim'),(41.8,42.2,.064,GOLD,'trim')]:
                    m.face(key,[arc(r,a,y),arc(R,a,y),arc(R,b,y),arc(r,b,y)],c)
            # Open underpass with embanked approaches. A second route between
            # trails passes above the road at both the north and west gates.
            if side in (2,3):
                with m.frame(126 if side==2 else 28,0,232,pi/2):
                    m.block(0,5.54,0,29,.46,13,IRON,'stone')
                    for s in SIDES:
                        m.incline(24.5*s,0,0,20,6,13,pi if s>0 else 0,'sand')
                        m.block(12*s,0,0,1,5.6,13,STONE)
                        m.glow(0,5.49,s*6.3,24,.1,.36,CYAN)
                        m.glow(s*11.35,.17,0,.34,5.3,.39,AMBER)
                        m.block(0,6,s*6.22,29,.8,.35,IRON)
                    m.label(0,5.59,6.72,6.4,4)
    for s in SIDES:
        m.incline(102+64*s,0,232,24,5,18,pi if s==1 else 0,'road')
    m.block(102,4.36,232,104,.64,18,STONE,'road',2)
    for s in SIDES:
        for a in (76,128):
            m.block(a,0,232+9.2*s,1.2,19,1.4,IRON,'alloy',2)
            m.glow(a,.62,232+8.45*s,.36,18,.13,AMBER)
            for t in SIDES:
                for j in range(1,5):
                    m.beam((a,19-j,232+9.2*s),(a+t*(5+j*4),5,232+8.9*s),.076,CHROME)
        m.block(102,5,232+8.76*s,104,.88,.33,IRON)
        m.glow(102,5.88,232+8.76*s,104,.09,.34,CYAN)
        m.plane(102,5.03,232+s*.18,103,.14,GOLD)
    for a in (0,pi/2):
        with m.frame(0,0,0,a):
            for s in SIDES:
                m.plane(s*120,.031+(a>0)*.008,0,208,16,WHITE,'road')
                for j in [-7.8,-.18,.18,7.8]:
                    m.plane(s*121,.058,j,205,.12,WHITE if abs(j)>1 else GOLD)
                for k in range(22,220,9):
                    for j in [-4,4]:
                        m.plane(s*k,.061,j,3.8,.14,WHITE)
    m.plane(0,.045,0,32,32,WHITE,'road')
    for a in range(4):
        with m.frame(0,0,0,a*pi/2):
            # Arcades and street trees around the city perimeter.
            for j in (-94,-74,-52,-19,19,52,74,94):
                m.block(j,0,107,6,1.03,3,IRON)
                m.glow(j,.78,107,6.08,.081,3.09,CYAN,.31)
                m.fixture('jacaranda',j,1,107,j,10)
            for j in (-47,47):
                m.plane(j,.022,0,8,204,WHITE,'road')
                for d in (-3.85,3.85):
                    m.plane(j+d,.061,0,.1,204,STONE)


def dome(m,x,z,r):
    with m.frame(x,0,z):
        m.manifest['indoor'].append([x-r*.8,0,z-r*.8,x+r*.8,6,z+r*.8])
        m.plane(0,.045,0,r*2.17,r*2.17,WHITE,'tile')
        # Diamond truss lattice staggered on successive spherical parallels.
        n=16
        def panel(j,k):
            a=(j+(k%2)*.5)*tau/n
            radius=r*cos(k*pi/12)
            return (radius*sin(a),5+r*.81*sin(k*pi/12),radius*cos(a))
        for j in range(n):
            for k in range(5):
                p,q=panel(j,k),panel(j+1,k)
                u,v=panel(j+k%2,k+1),panel(j+k%2-1,k+1)
                m.face('glass',[p,q,u],WHITE)
                m.face('glass',[p,u,v],WHITE)
                for pt in [u,v,q]:
                    m.beam(p,pt,.095,CHROME)
                if k==2:
                    m.beam(p,q,.148,(*CYAN,.28),'glow')
            p,q=panel(j,5),panel(j+1,5)
            m.face('glass',[p,q,(0,5+r*.81,0)],WHITE)
            m.beam(p,(0,5+r*.81,0),.11,CHROME)
            m.beam(p,q,.16,(*LIME,.5),'glow')
            with m.frame(0,0,0,(j+.5)*tau/n):
                d=r*cos(pi/n)
                w=2*r*sin(pi/n)
                m.box(0,4.61,d,w,.44,.68,IRON)
                m.glow(0,4.76,d+.39,w,.11,.1,CYAN,.36)
                if j%4 in (1,2):
                    m.box(0,0,d,w,1,.68,STONE,'stone')
                    m.box(0,1,d,w,3.65,.15,TEAL,'glass')
                    m.box(-w/2,0,d,.34,5,.42,CHROME)
        # Four cardinal doors between orthogonal collision-backed grow beds.
        for j in range(4):
            with m.frame(0,0,0,j*pi/2):
                m.block(0,3.56,r*.9,r*.85,1.35,1,INK)
                m.label(0,3.65,r*.9+.64,6.6,1)
                for s in SIDES:
                    m.block(s*(r*.45+1.75),0,r*.9,r*.9-3.5,4.6,.85,TEAL,'glass',4)
                    m.box(s*(r*.45+1.75),0,r*.9,r*.9-3.5,.79,1.04,IRON)
                    m.box(s*(r*.45+1.75),4.48,r*.9,r*.9-3.5,.52,1.04,CHROME)
                    for j in (6,r*.9):
                        m.box(s*j,0,r*.9,.3,4.65,.98,CHROME)
                    m.block(s*3.74,0,r*.9,.57,4.4,.95,CHROME,'alloy',2)
                    m.glow(s*3.4,.16,r*.9,.065,3.37,1,LIME)
                    if s<0:
                        continue
                    with m.frame(s*.49*r,0,.49*r):
                        m.block(0,0,0,4.16,.8,4.16,IRON,'tile')
                        m.plane(0,.82,0,3.95,3.95,WHITE,'sand')
                        m.fixture('jacaranda',0,.77,0,j,6.2)
                        m.fixture('fern',1,.77,1,j,1.07)
                        m.glow(0,.68,0,4.28,.058,4.28,LIME,.29)
        # Keep aerial drops off the dome, whose glass is far above the hall.
        m.solid(0,5+r*.47,0,2*r,.36,2*r,4)


def harbor(m):
    dome(m,153,83,21)
    dome(m,190,124,16)
    dome(m,165,-82,24)
    for x,z,w,d in [(147,43,62,13),(121,96,12,93),(150,-39,20,48),(194,72,14,59)]:
        m.plane(x,.027,z,w,d,STONE,'tile')
    for x,z in [(134,36),(165,35),(201,47),(126,114),(135,-38),(184,-47)]:
        m.block(x,0,z,5.9,1.3,1.72,CHROME,'stone')
        m.fixture('fern',x,1.3,z,pi/4,.93)
        m.glow(x,1.19,z,6,.052,1.81,LIME,.33)
    m.plane(50,.012,155,310,90,STONE,'stone')
    m.plane(160,.018,144,95,25,IRON,'tile')
    for x in [-75,38,94,162]:
        m.plane(x,.046,213,22,33,STONE,'stone')
        for j in range(5):
            m.box(x+10.5,.05,198+j*5,.55,.7,.55,GOLD)
    for i in range(6):
        for k in range(4):
            x=-89+29*(i%3)+127*(i//3)
            z=130+k*16
            for s in SIDES:
                if i==3 and k==3 or i==4 and k==3 and s==-1:
                    continue
                h=2.86*(1+(i+k)%2)
                m.block(x+5*s,0,z,8.7,h,3.4,[CHROME,GOLD,TEAL,(.68,.14,.06)][(i+k+s)%4],'steel',2)
                for t in SIDES:
                    m.box(x+5*s+4.27*t,0,z,.22,h,3.49,INK)
                m.label(x+5*s,h-1.47,z+1.73,6,3)
    # Gantry rails, apron numerals, working lanes, solar arrays and bollards.
    for x in [-98,-70,-41,-13,16,45,74,103,126,168,196]:
        for j in range(9):
            m.plane(x,.065,121+8*j,.19,5.1,GOLD)
        m.fixture('maglevLight',x,.02,190,pi,7)
        m.solid(x,0,190,.4,6.9,.4)
    for x in [-52,63,160]:
        for j in range(6):
            m.plane(x+1.2*j,.065,197,.75,3.45,WHITE)
    for x,z in [(128,65),(193,37),(208,76),(125,-42),(202,-43),(139,-18),(161,118)]:
        for j in range(3):
            with m.frame(x,0,z+j*5):
                m.block(0,0,0,8.84,1.04,2.67,IRON,'alloy',2)
                for t in range(5):
                    u=-3.5+1.75*t
                    m.face('office2',[(u-.84,1.36,-1.4),(u-.84,1.05,1.4),
                                      (u+.84,1.05,1.4),(u+.84,1.36,-1.4)],(.07,.28,.65))
                m.glow(0,.88,1.37,8.7,.076,.05,CYAN,.34)
    for x in [-63,83,185]:
        with m.frame(x,0,189):
            for s in SIDES:
                for j in SIDES:
                    m.block(s*8,0,j*4,1.6,3,2.05,IRON,'alloy',2)
                    m.beam((s*8,2,j*4),(s*6,21,j*3),.52,BRONZE)
                m.box(6*s,20,-2,1.4,1.57,21,GOLD)
                m.box(1.15*s,23,8,.62,1.25,47,GOLD)
                for j in range(-14,30,3):
                    m.beam((s,j%2*2+24,j),(s,26-j%2*2,j+3),.15,GOLD)
                m.box(s,13,24,.08,10,.08,INK)
                m.beam((0,32,-3),(s,25,28),.09,CHROME)
                m.beam((0,32,-3),(s,24,-14),.09,CHROME)
            m.box(0,20,0,16,1.62,7,GOLD)
            m.box(0,22,-3,1,10,1.66,BRONZE)
            m.box(0,12.7,24,3.4,.63,1.1,AMBER)
            m.box(0,17.3,3,4.3,2.7,3,TEAL,'office1')
            m.glow(0,31.8,-3,.62,.5,1.8,PINK)
            m.label(0,20.11,3.56,7.2,3)


def lookout(m,x,y,z):
    with m.frame(x,y,z):
        m.manifest['indoor'].append([x-9,y,z-6,x+9,y+2.8,z+6])
        m.plane(0,.036,0,18,12,STONE,'tile')
        for s in SIDES:
            m.block(8.8*s,0,0,.42,2.82,12,BRONZE,'timber',1)
            for t in SIDES:
                m.block(s*5.7,0,t*5.75,6.14,1.02,.5,BRONZE,'timber',1)
                m.block(s*2.83,1,t*5.75,.49,1.84,.49,CHROME,'alloy',2)
                for j in range(4):
                    m.box(5.7*s,.1+j*.23,t*6.05,6.12,.15,.12,GOLD)
            m.block(s*7,2.8,-2,4,.2,4,IRON,'tile')
            m.glow(0,2.75,s*6.05,18,.084,.12,LIME,.42)
        m.block(0,2.8,3,18,.2,6,IRON,'tile')
        m.block(0,2.8,-5,18,.2,2,IRON,'tile')
        m.incline(0,0,-2,10,3,3.92,0,stairs=True)
        m.block(-4,0,2.45,3.5,1,1.32,CHROME,'timber',1)
        m.label(0,2.29,6.2,6,2)
        for side in SIDES:
            with m.frame(0,0,0,side*pi/2):
                m.box(0,0,9.1,12,.57,.34,INK)
                for j in range(6):
                    m.box(2*j-5,1.1,9.11,1.89,1.23,.15,TEAL,'office2')
                    m.box(2*j-5,.59,9.13,1.93,.36,.18,BRONZE)
                for j in (-5.86,0,5.86):
                    m.box(j,0,9.25,.52,6.16,.49,IRON)
                    m.glow(j,2.24,9.54,.11,3.44,.06,AMBER)
                m.box(0,2.55,9.22,12.4,.54,.6,INK)
                m.label(0,3.13,9.46,6.9,2)
        m.box(0,2.25,6.12,6.25,1.23,.13,INK)
        # Raised observation canopy and radio lattice.
        for s in SIDES:
            for t in SIDES:
                m.block(s*8.4,3,4.6*t,.36,3,.36,IRON,'alloy',2)
        m.block(0,6,0,19,.37,12.5,BRONZE,'timber',1)
        m.glow(0,6.15,6.29,19,.1,.11,AMBER)
        for s in SIDES:
            m.beam((5+s,6.37,0),(5,15,0),.15,CHROME)
        for i in range(6):
            m.beam((5+(-1)**i*(1-i/6),6.37+i*1.42,0),(5-(-1)**i*(1-(i+1)/6),7.79+i*1.42,0),.09,IRON)
        m.glow(5,14.9,0,.33,.6,.33,PINK)


def nature(m):
    rng=m.rng
    # Long, shallow ramps ascend to ridgelines from either end. Break their
    # profiles up with clusters of photogrammetry, grass and tree shadows.
    for x,z,w,d,h in [(-165,-151,64,85,6),(-174,-59,45,45,4.5),(-176,94,40,91,3),
                      (-69,-172,39,53,7.5),(65,-183,55,47,6),(174,-165,49,55,4.5),
                      (-137,173,38,55,6),(119,-128,31,23,3),(156,23,31,19,3)]:
        m.hills.append((x,z,w,d,h))
        for s in SIDES:
            with m.frame(x,0,z,0 if s==1 else pi):
                m.face('far',[(-w/2,0,d/2),(w/2,0,d/2),(w/2,h,d/2),(-w/2,h,d/2)],STONE)
        m.solid(x,0,z,w,h,d,5)
        m.plane(x,h+.029,z,w,d,WHITE,'sand')
        for s in SIDES:
            m.incline(x+s*(w/2+10),0,z,20,h,d,pi if s==1 else 0,'sand')
    lookout(m,-165,6,-123)
    lookout(m,-182,3,113)
    lookout(m,75,6,-182)
    lookout(m,-135,6,172)
    monument(m,-165,6,-133)
    for x,z in [(-75,-175),(171,-170),(-176,-59)]:
        m.box(x,0,z,1,16,1,IRON)
        m.solid(x,0,z,1,16,1)
        for s in SIDES:
            m.beam((x+s*4,2,z),(x,14,z),.14,CHROME)
        m.glow(x,15,z,1.21,1.51,1.21,AMBER)
    # Forest floor undergrowth around the ranger tower.
    for u,v in [(-187,-143),(-182,-150),(-174,-147),(-179,-136),(-153,-138),(-169,-151)]:
        for j in range(4):
            m.fixture('fern',u+sin(j*1.8)*1.6,5.98,v+cos(j*1.8)*1.6,j,1+j*.084)
    # Place vegetation only on flat, accessible ground. Reserve trail corridors,
    # all landing pads, the lab entrances and the walkouts around the ring.
    trees=[]
    obstacles=[*m.manifest['vehicles']['rover'],*m.manifest['vehicles']['heli']]
    for _ in range(4700):
        x,z=rng.randrange(-277,278),rng.randrange(-277,278)
        outer=max(abs(x),abs(z))
        if (abs(x+126)<10 and z<-192 or abs(z-28)<10 and x<-192):
            continue
        if outer<119 or 213<outer<252 or z>110 and x>-112:
            continue
        if x>110 and -118<z<132 or abs(x)<13 or abs(z)<13:
            continue
        if abs(x+136+12*sin(z*.047))<4 or abs(z+152+9*sin(x*.025))<4:
            continue
        if any(hypot(x-u,z-v)<13 for u,_,v,*_ in obstacles):
            continue
        if any(abs(x-u)<15 and abs(z-v)<15 for u,v in [(-165,-123),(-165,-141),(-182,113),(-186,90),(75,-182),(-135,172),(-75,-175),(171,-170),(-176,-59)]):
            continue
        y=0
        for a,b,w,d,h in m.hills:
            if abs(z-b)<d/2+2 and abs(x-a)<w/2+22:
                y=h if abs(x-a)<w/2-1 and abs(z-b)<d/2-1 else -1
                break
        if y<0 or any((u-x)**2+(v-z)**2<16 for u,v in trees):
            continue
        trees.append((x,z))
        if rng.random()<.152:
            scale=rng.uniform(2.4,5.3)
            m.fixture('boulder',x,y-.41,z,rng.random()*tau,scale)
            m.solid(x,y,z,scale*1.07,scale*.71,scale*1.04,0)
        else:
            k=rng.choices(['pine','fir','jacaranda'],[4,5,2])[0]
            height=rng.randint(11,24) if k!='jacaranda' else rng.randint(9,17)
            m.fixture(k,x,y-.18,z,rng.random()*tau,height)
            m.solid(x,y,z,.6,height*.64,.6,1)
            if rng.random()<.74:
                m.fixture('fern',x+1.2,y-.06,z-.45,rng.random()*tau,rng.uniform(.48,1.14))
    for j in range(460):
        a=j%4
        with m.frame(0,0,0,a*pi/2):
            u,v=rng.randint(-302,303),rng.randint(285,322)
            if a==0 and u>-107:
                continue
            m.fixture('pine' if j%3 else 'fir',u,-2,v,rng.random()*tau,rng.randint(16,29))
            if j%12==1:
                m.fixture('boulder',u,-3,v,rng.random()*tau,rng.randint(9,23))


def service_bays(m):
    # The legacy wire format supports a single rover and three helicopters.
    # Keep the other six hulls parked as solid cover at their service stations.
    subprocess.run(['node',Path(__file__).with_suffix('.mjs'),'--vehicles'],check=True)
    assets=json.loads((WORK/'vehicles.json').read_text())
    vehicles=m.manifest['vehicles']
    m.manifest['parkedColliders']=[]
    for air,spots in enumerate((vehicles['rover'][1:],vehicles['heli'][:1])):
        for x,y,z,yaw in spots:
            m.manifest['parkedColliders'].append(len(m.manifest['colliders']))
            with m.frame(x,y,z,yaw):
                m.solid(0,0,0,2.03 if air else 2.23,2.42 if air else 1.86,3.94)
                if not air:
                    for s in SIDES:
                        m.plane(1.8*s,.08,0,.13,6.5,GOLD)
                        m.plane(0,.08,s*3.2,3.7,.14,GOLD)
                rot=np.array([[cos(yaw),0,-sin(yaw)],[0,1,0],[sin(yaw),0,cos(yaw)]])
                for mesh in assets[air]:
                    light=mesh['light']
                    v,n,f,_,c=m.geometry['glow' if light else 'towerTrim']
                    f.extend(np.array(mesh['index']).reshape(-1,3)+len(v))
                    v.extend(np.array(mesh['vertices'])@rot+[x,y,z])
                    n.extend(np.array(mesh['normals'])@rot)
                    c.extend([(*a,.22 if light else 1) for a in mesh['colors']])


def build():
    sources()
    if '--keep-detail' not in sys.argv:
        detail_pack()
    m=Nexus()
    surfaces(m)
    m.solid(0,-.6,0,560,.6,560,5)
    m.plane(0,-.02,0,784,784,WHITE,'sand')
    m.plane(0,.009,0,222,222,STONE,'stone')
    m.plane(185,.011,93,150,164,STONE,'stone')

    m.plane(0,-.3,0,1160,1160,(.06,.25,.29),'sea')
    city(m)
    ring(m)
    harbor(m)
    nature(m)
    for x,y,z,_ in m.manifest['vehicles']['heli']:
        heliport(m,x,y,z)
    service_bays(m)
    m.finish()


if __name__=='__main__':
    build()
