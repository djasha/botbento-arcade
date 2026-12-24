"""CPU landscape kit. Shared Y-up geometry and glTF writer with the night maps."""
import json
import random
import subprocess
from pathlib import Path
from math import cos, sin, pi, tau, hypot

import cv2
import numpy as np
from PIL import Image

import glb
from night_kit import ROOT, Arena, SIDES, noise

WHITE = (.88,.91,.94)
SNOW = (.83,.91,1)
LIME = (.97,.85,.63)
SAND = (.75,.57,.37)
DARK = (.032,.042,.052)
IRON = (.105,.16,.215)
RUST = (.86,.117,.015)
STEEL = (.42,.53,.64)
SEA = (.026,.22,.22)
WOOD = (.22,.111,.048)


def pack(writer,work,dest):
    tmp=work/dest.name
    writer.save(tmp)
    subprocess.run(['gltf-transform','meshopt',tmp,dest,'--level','high',
                    '--quantize-position','16','--quantize-normal','8','--quantize-texcoord','16'],check=True)


def material_maps(web,work,name,source,side,kind='rock'):
    """Stone courses, snow and pavers share a periodic height/roughness field."""
    rng=np.random.default_rng(347)
    def read(channel):
        path=web/'tex'/(source+'_'+channel+'.webp')
        return np.asarray(Image.open(path).convert('RGB').resize((side,side),Image.Resampling.LANCZOS),float)
    tex=read('color')
    normal=read('normal')
    mono=tex.mean(2)
    y,x=np.indices(mono.shape)
    broad=noise(rng,side,6)
    grit=noise(rng,side,side//2)
    height=0
    base=mono-mono.mean()
    arm=np.stack([238+base*.28,186+base*.6,np.zeros_like(x)],axis=2)
    if kind in ('stone','pavers'):
        step=side//(8 if kind=='stone' else 16)
        u=x+noise(rng,side,48)*1.4+noise(rng,side,11)*1.7
        v=y+noise(rng,side,42)*1.1
        course=np.floor(v/step).astype(int)
        u+=course%2*step
        block=rng.uniform(-1,1,(side//step,side//(step*2)))[course%(side//step),np.floor(u/(step*2)).astype(int)%(side//(step*2))]
        edge=np.minimum(abs(v%step-step/2)*-1+step/2,step-abs(u%(step*2)-step))
        seam=np.clip(edge/2.85,0,1)
        height=seam*.86+.2*block+.08*grit
        tex=(202+block*18+grit*5+base*(.27 if kind=="stone" else .56)+broad*7+seam*38-32)[:,:,None]*[1,.99,.96]
        normal=128+(normal-128)*.29
        arm[:,:,0]=154+seam*96
        arm[:,:,1]+=block*28
    elif kind=='snow':
        wind=noise(rng,side,12)
        grooves=np.sin(tau*(y*21/side+x*6/side)+wind*.8+1.8*broad)
        height=grit*.082+grooves*.27+broad+wind*.62
        tex=(224+grit*5+base*.29+grooves*5+broad*9+wind*4)[:,:,None]*[.96,.98,1]
        normal=128+(normal-128)*.19
        arm[:,:,1]=178+wind*24+grit*26
    elif kind=='alloy':
        seam=np.minimum(x%(side//4),y%(side//2))
        dist=np.hypot(abs((x+side/8)%(side//4)-side/8)-7,abs((y+side/4)%(side//2)-side/4)-7)
        height=(seam<2)*-.65-(dist<2.2)*.62
        tex=(222+grit*4+base*.45+height*154+(seam==2)*24)[:,:,None]*[1,1,1]
        arm[:,:,1]=112+grit*6+broad*20
        arm[:,:,2]=99
        normal=128+(normal-128)*.18
    else:
        tex=(191+base*1.25+broad*8)[:,:,None]*[1,1,1]
    if isinstance(height,np.ndarray):
        normal[:,:,:2]+=np.stack([(np.roll(height,1,i)-np.roll(height,-1,i))*72 for i in [1,0]],axis=2)
        normal[:,:,2]=242
    paths=[]
    for suffix,pixels,q in [('color',tex,77),('normal',normal,61),('arm',arm,49)]:
        path=work/(name+'-'+suffix+'.webp')
        Image.fromarray(np.clip(pixels,0,255).astype('uint8')).save(path,quality=q)
        paths.append(str(path))
    return paths


def sky(web,folder,source,sun,frozen=False):
    # Only the upper hemisphere is sampled. Keep the real sky sun aligned
    # with the shadow camera, including at the equirectangular wrap.
    im=Image.open(web/('sky_'+source+'.webp')).convert('RGB')
    a=np.asarray(im.resize((2048,1024),Image.Resampling.LANCZOS),float)[:512]
    _,sx=np.unravel_index(cv2.GaussianBlur(a.mean(2),(0,0),5).argmax(),a.shape[:2])
    target=int((np.arctan2(sun[2],sun[0])/tau+.5)*2048)
    a=np.roll(a,target-sx,axis=1)
    if frozen:
        # Folded curtains crossing the polar sky. Long streaks are tied to
        # longitude, with the bright lower curtain behind the mountain range.
        rng=np.random.default_rng(701)
        t=np.linspace(0,tau,2048,endpoint=False)[None,:]
        h=np.linspace(1,0,512)[:,None]
        base=np.array([15,26,67])+np.exp(-h*3.7)[:,:,None]*[125,140,153]
        col=base+(a-a.mean(axis=1,keepdims=True))*.16
        col+=np.exp(-((h-.13)*9)**2)[:,:,None]*[62,22,15]
        for k in range(2):
            edge=.22+.15*k+.061*np.sin(4*t+2*k)+.029*np.cos(9*t)+.012*np.sin(t*18+4*k)
            streak=sum((np.sin(t*j+rng.uniform(0,tau))*.056) for j in range(55,214,7))
            glow=np.exp(-abs(h-edge)*np.where(h>edge,10,55))*(.63+streak+.23*np.cos(t*7))
            col+=glow[:,:,None]*([14,146,99] if not k else [75,52,131])
        col+=(rng.random((512,2048))>.998)[:,:,None]*rng.uniform(50,137,(512,2048,1))
        a=col
    else:
        # Keep the cloud bank above the ridgeline and remove the photographed
        # foreground. A continuous cap hides any buildings below the skyline.
        stop={'goegap':404,'riverside':440,'rooftops':360,'kiara':433}[source]
        a=cv2.resize(a[:stop],(2048,512))
        # Existing CC0 upper cloud strips are blended once here instead of
        # requiring a second texture request in the middle of a round.
        strip={'goegap':'testsite','kiara':'testsite','riverside':'depot','rooftops':'skydeck'}[source]
        sky_map=Image.open(ROOT/'tex'/(strip+'-clouds.webp')).convert('RGB')
        cut=.49 if source=='rooftops' else .82
        cloud=np.asarray(sky_map.crop((0,0,sky_map.width,int(sky_map.height*cut))).resize((2048,512)),float)
        opacity=.59 if source in ('goegap','rooftops','riverside') else .37
        a=a*(1-opacity)+cloud*opacity
        if source in ('goegap','kiara'):
            haze=np.linspace(0,1,512)[:,None,None]**3
            a=a*[1.06,1.15,1.05]+haze*[96,71,39]
    Image.fromarray(np.clip(a,0,255).astype('uint8')).save(folder/'sky.webp',quality=91)
    if folder.name in ('froststation','citadelruins'):
        top=cv2.resize((np.clip(a,0,255)/255)**2.2,(256,64),interpolation=cv2.INTER_AREA)
        probe=top*(1.17 if frozen else .76)+([.24,.32,.5] if frozen else [.17,.16,.11])
        below=np.array([.32,.39,.52] if frozen else [.35,.27,.21])
        probe=np.vstack([probe,np.broadcast_to(below,probe.shape)])
        cv2.imwrite(str(folder/'probe.hdr'),probe[:,:,::-1].astype('f'))


def ridge(writer,key,material,layer,frozen=False,legacy=False):
    """Continuous ridgelines. Sloping spurs branch into scree at lower elevations."""
    rng=np.random.default_rng(1834+layer+frozen*47)
    n=[352,448,416][layer]
    t=np.arange(n)/n
    def wave(count):
        a=rng.uniform(-1,1,count)
        return np.interp(t*count,np.arange(count+1),np.r_[a,a[0]])
    primary=wave(13)*.54+wave(27)*.27+wave(57)*.14+wave(135)*.061+wave(314)*.04
    cap=np.maximum(.22,.77+primary)
    erosion=wave(62)*.55+wave(120)*.3+wave(242)*.15
    gully=(1-abs(wave(39)))**3+.38*(1-abs(wave(108)))**2
    radius=[121,225,390][layer]
    rise=([32,96,173] if frozen else [26,58,103])[layer]
    if legacy: rise=[42,94,139][layer]
    if layer==0:
        # Local ledges and overhangs, including the dark lip below each shelf.
        profile=[(0,-.33),(.14,-.21),(.29,-.14),(.42,-.093),(.46,-.05),(.49,-.057),
                 (.63,-.044),(.65,.028),(.71,.06),(.94,.07),(.99,.06),(1,.11),(.83,.21),(-.31,.45)]
    else:
        profile=[(0,-.41),(.14,-.35),(.21,-.28),(.38,-.24),(.46,-.17),(.58,-.13),(.71,-.075),
                 (.81,-.046),(.93,-.024),(1,.008),(.88,.064),(.62,.15),(-.3,.34)]
    rows=[]
    for j,(v,offset) in enumerate(profile):
        branch=np.roll(erosion,round((1-v)*5))
        cut=np.roll(gully,round((1-v)*3))
        r=radius*(1+offset+.06*primary+branch*.064+cut*.046+.009*wave(278))
        y=rise*(v*cap+.077*branch-.069*cut+.03*wave(268))-5
        a=t*tau+.005*wave(212)
        rows.append(np.stack([np.cos(a)*r,y,np.sin(a)*r],axis=1))
    p=np.array(rows)
    normal=np.cross(np.roll(p,-1,axis=1)-np.roll(p,1,axis=1),np.gradient(p,axis=0))
    normal/=np.maximum(1e-6,np.linalg.norm(normal,axis=2,keepdims=True))
    height=p[:,:,1]
    tint=np.clip(.67+height/rise*.27-.23*gully+.21*erosion,.28,1)
    if frozen:
        snow=np.clip((height/rise*.44+normal[:,:,1]*.53-.51)*7,0,1)
        rock=np.array([.073,.135,.23])+layer*np.array([.044,.033,.041])
        color=(rock+(np.array([1,1,1])-rock)*snow[:,:,None])*tint[:,:,None]
    else:
        color=tint[:,:,None]*[[[.72,.43,.22],[.58,.45,.39],[.52,.51,.57]][layer]]
    # Wrap the same longitudinal UV on the duplicated seam, so the normal
    # texture follows the rock cuts without an interpolation stripe.
    arc=np.broadcast_to(t[None,:]*22,height.shape)
    uv=np.stack([arc,-height/53],axis=2)/32+.25
    tris=[]
    for j in range(len(profile)-1):
        for i in range(n):
            q=j*(n+1)+i
            tris.extend([(q,q+1,q+n+1),(q+1,q+n+2,q+n+1)])
    def seam(a):
        return np.concatenate([a,a[:,:1]],axis=1).reshape(-1,a.shape[2])
    uv=seam(uv)
    uv[n::n+1,0]+=.6875
    writer.mesh(key,seam(p),seam(normal),tris,[material]*len(tris),uv=uv,
                color=seam(np.dstack([color,np.ones_like(height)])))


class Landscape(Arena):
    def __init__(self,web,work,name,title,size,blurb,sun,haze):
        self.work=work/name
        self.work.mkdir(exist_ok=True,parents=True)
        self.folder=ROOT/'maps'/name
        self.folder.mkdir(exist_ok=True)
        self.world,self.props=glb.Writer(),glb.Writer()
        self.size=size
        self.origin,self.angle=(0.,0.,0.),0.
        self.mat,self.geometry,self.lights={},{},[]
        self.rng=random.Random(851)
        self.frozen=name=='froststation'
        w,d=size
        self.manifest=dict(id=name,name=title,size=size,blurb=blurb,version=1,landscape=True,
            sun=sun,haze=haze,exposure=1.06,uvScale=32,terrace=1.8,climb=5,minDrop=.55,
            bounds=[[-w//2,0,-d//2],[w//2,18,d//2]],preview='preview.webp',
            ring=dict(center=[0,0],radius=hypot(w,d)/2),hardpoints=[],zones=[],indoor=[],colliders=[],
            files=dict(world='world.glb',shade='shade.webp',hdr='probe.hdr',sky='sky.webp',navmesh='navmesh.json'))
        self.material('trim',rough=.44,metal=.21)
        self.material('glow')
        def surf(name,source,side,kind,prop=False):
            self.material(name,*material_maps(web,self.work,name,source,side,kind),prop=prop)
        if self.frozen:
            surf('sand','ground093c',640,'snow')
            surf('steel','brushed_concrete',512,'alloy')
            self.material('visor',rough=.13,metal=.65)
        else:
            surf('road','sandstone_cracks',512,'pavers')
            surf('stone','marble_cliff_03',512,'stone')
            self.material('timber',rough=.84)
        surf('rock','rock_face_03' if self.frozen else 'sandstone_cracks',512,'rock',True)
        sky(web,self.folder,'drakensberg' if self.frozen else 'kiara',sun['dir'],self.frozen)
        mat=self.props.material('far',*material_maps(web,self.work,'far','marble_cliff_03',512))
        for i in range(3):
            ridge(self.props,'ridge'+str(i),mat,i,self.frozen)

    def box(self,x,y,z,w,h,d,color=IRON,key='trim',solid=False):
        # A shutter slat or narrow cornice needs only the two largest faces.
        if not solid and (key=='timber' or key=='stone') and min(w,d)<.2 and h<.2:
            for sign in SIDES:
                self.face(key,[(x-w/2,y,z+sign*d/2),(x+w/2,y,z+sign*d/2),
                               (x+w/2,y+h,z+sign*d/2),(x-w/2,y+h,z+sign*d/2)][::sign],color)
        else:
            super().box(x,y,z,w,h,d,color,key,solid)

    def solid(self,x,y,z,w,h,d,mat=2):
        a,b,c=self.at(x,y+h/2,z)
        angle=self.angle%pi
        if abs(sin(angle*2))<1.e-6:
            if abs(sin(angle))>.5:
                w,d=d,w
            angle=0
        # Quantize in centimetres. Snap the top before the centre so paired
        # rounding errors never turn a level path into a series of steps.
        half=round(h/2,2)
        centre=round(b+h/2,2)-half
        self.manifest['colliders'].append([round(a,2),centre,round(c,2),round(w/2,2),
                                           half,round(d/2,2),angle,0,mat])

    def block(self,x,y,z,w,h,d,tint,key='stone',mat=0):
        self.box(x,y,z,w,h,d,tint,key)
        self.solid(x,y,z,w,h,d,mat)

    def column(self,x,y,z,r,h,c,key='trim',n=12,top=None):
        r2=r if top is None else top
        def circle(i,r,y):
            return (x+r*sin(i*tau/n),y,z+r*cos(i*tau/n))
        for i in range(n):
            self.face(key,[circle(i,r,y),circle(i+1,r,y),circle(i+1,r2,y+h),circle(i,r2,y+h)],c)
        self.face(key,[circle(i,r2,y+h) for i in range(n)],c)
        self.face(key,[circle(i,r,y) for i in reversed(range(n))],c)

    def terrain(self):
        w,d=self.size
        c,key,mat=(SNOW,'sand',5) if self.frozen else (LIME,'road',0)
        self.block(0,-.4,0,w,.4,d,c,key,mat)
        for i in range(4):
            with self.frame(0,0,0,i*pi/2):
                length,depth=(w,d) if i%2==0 else (d,w)
                z=-depth/2+.2
                self.block(0,0,z,length,1.2,.4,IRON if self.frozen else SAND,'steel' if self.frozen else 'stone',mat)
                self.box(0,1.2,z,length,.08,.46,c,key)
                self.solid(0,1.2,z,length,19,.4,7)
                for j in range(-length//2+2,length//2,5):
                    self.box(j,0,z,.48,1.35,.6,c,key)
                self.box(0,-1,z-45,length*2,.9,90,c,key)
                for j in range(-length//2,length//2+1,5):
                    h=self.rng.uniform(2,9)
                    self.crag(j,-.43,z-8-self.rng.random()*6,8,h,9)
                    if self.frozen:
                        self.crag(j,-.24,z-3,7,h*.33,5,True)

    def crag(self,x,y,z,w,h,d,drift=False):
        # Broken vertical joints under a soft, offset cap.
        n=11
        shape=[self.rng.uniform(.81,1.1) for i in range(n)]
        crest=[self.rng.uniform(.82,1) for i in range(n)]
        def ring(i,j):
            r=shape[i%n]*([1,.83,.51,.19][j] if drift else [1,.96,.76,.36][j])*.5
            return (x+w*(r*sin(tau*i/n)+.033*j),y+h*[0,.45,.91,1][j]*crest[i%n],z+d*r*cos(tau*i/n))
        for j in range(3):
            for i in range(n):
                tone=SNOW if self.frozen and (drift or j==2) else ((.26,.59,.79) if self.frozen else SAND)
                self.face('sand' if tone==SNOW else 'rock',[ring(i,j),ring(i+1,j),ring(i+1,j+1),ring(i,j+1)],tone)
        self.face('sand' if self.frozen else 'rock',[ring(i,3) for i in range(n)],SNOW if self.frozen else LIME)

    def steps(self,x,z,yaw,width,rise=3.6,start=0):
        n=round(rise/.2)
        with self.frame(x,start,z,yaw):
            for i in range(n):
                y=(i+1)*.2
                self.block(i*.5+.25,0,0,.5,y,width,STEEL if self.frozen else LIME,
                           'steel' if self.frozen else 'stone',2 if self.frozen else 0)
                self.box(i*.5+.05,y,0,.1,.009,width,RUST if self.frozen else SAND)
                if i%2 or i==0:
                    self.manifest.setdefault('waypoints',[]).append(self.at(i*.5+.25,y,0))
            for s in SIDES:
                for i in range(n//3):
                    y=1.47+i*.6
                    self.block(i*1.5+.75,0,s*(width/2+.16),1.5,y,.32,IRON if self.frozen else SAND,
                               'steel' if self.frozen else 'stone')
                    self.box(i*1.5+.75,y,s*(width/2+.16),1.5,.067,.38,RUST if self.frozen else LIME)

    def contacts(self):
        w,d=self.size
        scale=8
        layers=[]
        for level in [0,1.8,3.6]:
            contact=np.zeros((d*scale,w*scale),'uint8')
            for x,y,z,a,b,c,yaw,_,mat in self.manifest['colliders']:
                if mat==7 or y-b>level+.2 or y+b<level+.08:
                    continue
                pts=[[(x+w/2+i*a*cos(yaw)+j*c*sin(yaw))*scale,(z+d/2-i*a*sin(yaw)+j*c*cos(yaw))*scale]
                     for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]
                cv2.fillConvexPoly(contact,np.int32(pts),255)
            layers.append(255-.47*cv2.GaussianBlur(contact,(0,0),5)-.37*cv2.GaussianBlur(contact,(0,0),1.6))
        Image.fromarray(np.stack(layers,axis=2).astype('uint8')).save(self.folder/'shade.webp',quality=91)

    def finish_map(self,menu,overview,layout_only):
        self.manifest['cameras']=dict(menu=menu,overview=overview,views=[menu,overview])
        def clean(v):
            if isinstance(v,dict):
                return {k:clean(val) for k,val in v.items()}
            if isinstance(v,(list,tuple)):
                return [clean(q) for q in v]
            if isinstance(v,float):
                return round(v) if abs(round(v)-v)<.00001 else round(v,4)
            return v
        path=self.work/'layout.json'
        path.write_text(json.dumps(clean(self.manifest)))
        subprocess.run(['node',Path(__file__).with_name('highlands.mjs'),path],check=True)
        if layout_only:
            return
        self.contacts()
        for k,(writer,mat) in self.mat.items():
            v,n,f,t,c=self.geometry[k]
            if not f:
                continue
            assert np.isfinite(n).all(),k
            writer.mesh(k,v,n,f,[mat]*len(f),uv=None if k in ['trim','glow','visor','timber'] else t,color=c)
        pack(self.world,self.work,self.folder/'world.glb')
        pack(self.props,self.work,ROOT/'tex'/(self.folder.name+'.glb'))
