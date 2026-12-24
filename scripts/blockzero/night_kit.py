"""CPU-only mesh and material baker for the two night arenas. Y up, metres."""
import json
import random
from contextlib import contextmanager
from math import cos, sin, pi, hypot
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

import glb

cv2.setNumThreads(4)
ROOT = Path(__file__).resolve().parents[2] / 'public/blockzero'
INK = (.038, .057, .093)
IRON = (.13, .19, .25)
CHROME = (.48, .58, .66)
BONE = (.85, .85, .79)
GOLD = (.73, .32, .068)
TEAL = (.016, .27, .32)
RED = (.52, .04, .096)
CYAN = (.009, .77, 1)
PINK = (1, .018, .24)
AMBER = (1, .34, .038)
ICE = (.65, .89, 1)
SIDES = (-1, 1)


def noise(rng, size, n):
    # Periodic low-frequency field, with matching tile borders.
    a = np.pad(rng.standard_normal((n, n)).astype('f'), 2, mode='wrap')
    x = np.arange(size, dtype='f') * n / size + 2
    return cv2.remap(a, *np.meshgrid(x, x), cv2.INTER_CUBIC)


def signage(quay):
    # Eight 4:1 panels in one atlas. Font outlines are rasterised only at build time.
    im = Image.new('RGB', (1024,1024), '#071123')
    draw = ImageDraw.Draw(im)
    bold = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    mono = bold.replace('Sans-', 'SansMono-')
    labels = [('TIDE', 'NIGHT  MARKET'), ('EMBER', 'GRILL  /  24H'), ('VOLT', 'ELECTRIC  MOTORS'),
              ('KAI', 'NOODLE  BAR'), ('QUAY  07', 'NORTH  LINE'), ('TRANSIT', 'EXPRESS  /  03'),
              ('PIER  9', 'CARGO  TERMINAL'), ('N / 07', 'HARBOUR  DISTRICT')] if quay else [
              ('HELIX', 'CENTRAL  ATRIUM'), ('VAULT', 'DATA  SERVICES'), ('AURUM', 'SKY  LOUNGE'),
              ('NEXUS', 'LIFT  /  08'), ('WEST', 'BRIDGE  /  01'), ('EAST', 'BRIDGE  /  02'),
              ('C / 08', 'CHROME  HELIX'), ('CORE', 'ACCESS  /  08')]
    for i, (name, sub) in enumerate(labels):
        x, y = (i%2)*512, (i//2)*256
        draw.rectangle((x+5,y+4,x+506,y+123), outline='#45647b',width=2)
        for k in range(3):
            v = x+16+27*k
            if quay and i==1:
                draw.polygon([(v,y+79),(v+18,y+28+k*5),(v+21,y+62),(v+9,y+87)],fill='#ffede2')
            elif i%3==0:
                draw.arc((x+21,y+11+k*17,x+105,y+66+k*17),10,170,fill='#defcff',width=8)
            else:
                draw.polygon([(v,y+92),(v+22,y+33),(v+42,y+33),(v+20,y+92)],fill='#ecffff')
        font = ImageFont.truetype(bold, min(68, int(548/len(name))))
        draw.text((x+123,y+46), name, font=font, anchor='lm', fill='white')
        draw.text((x+128,y+97), sub, font=ImageFont.truetype(mono,22), anchor='lm', fill='#9fc4d8')
        if quay and i==6:
            draw.rectangle((x,y,x+511,y+127),fill='#201f1c')
            draw.text((x+12,y+23),'NQCU  482 790  3',font=ImageFont.truetype(mono,48),fill='#fff2ce')
            draw.text((x+16,y+83),'22G1    /   MAX GR  30 480 KG',font=ImageFont.truetype(mono,22),fill='#d8ccb6')
        # Electronic shutters with narrow slats, servers and status indicators.
        for j in range(8):
            u = x+64*j
            draw.rectangle((u+2,y+132,u+60,y+250), fill='#192439',outline='#627585',width=2)
            for k in range(9):
                v = y+141+12*k
                draw.rectangle((u+7,v,u+55,v+5),fill='#070d1c')
                draw.rectangle((u+10,v,u+14+(j*k%7),v+2),fill='#79bdd8' if (j+k)%3 else '#d7fcfc')
                draw.rectangle((u+40,v,u+49,v+2),fill='#435966')
        if quay and i<4:
            # Distinct market window displays and louvres.
            draw.rectangle((x+2,y+129,x+508,y+254),fill='#0e1d31')
            for j in range(14):
                draw.line((x+6,y+133+j*9,x+505,y+133+j*9),fill='#2c455c',width=2)
            for j in range(3):
                u=x+21+j*161
                draw.rectangle((u,y+142,u+146,y+240),outline='#7890ac',width=2)
                for k in range(4):
                    draw.line((u+14,y+160+k*14,u+66-(k%2)*21,y+160+k*14),fill='#a8cbdc',width=3)
                draw.ellipse((u+78,y+157,u+131,y+212),outline='#e0faff',width=4)
                draw.text((u+106,y+185), str((j+1)*2+i),font=ImageFont.truetype(mono,28),anchor='mm',fill='white')
                draw.rectangle((u+12,y+222,u+133,y+227),fill='#5c7895')
    return im


class Arena:
    def __init__(self, work, name, title, size, blurb):
        self.work, self.size = work, size
        work.mkdir(parents=True, exist_ok=True)
        self.folder = ROOT/'maps'/name
        self.folder.mkdir(exist_ok=True)
        self.rng = random.Random(339 if name=='neonquay' else 847)
        self.quay = name=='neonquay'
        self.mat, self.geometry = {}, {}
        self.world, self.props = glb.Writer(), glb.Writer()
        self.origin, self.angle = (0,0,0), 0
        w, d = size
        self.manifest = dict(id=name, name=title, version=1, blurb=blurb, size=size,
            bounds=[[-w/2,0,-d/2],[w/2,16,d/2]], night=True, climb=4, minDrop=.55,
            preview='preview.webp', uvScale=32, exposure=1.16,
            sun=dict(dir=[-.45,.84,.32], color=[.58,.78,1], intensity=2.15),
            haze=dict(color=[.044,.086,.19],density=.0007),
            sky=dict(top=[.018,.027,.11]), colliders=[], hardpoints=[], indoor=[], zones=[],
            ring=dict(center=[0,0],radius=hypot(w,d)/2),
            files=dict(world='world.glb',sky='sky.webp',hdr='probe.hdr',shade='shade.webp',navmesh='navmesh.json'))
        self.lights = []

    def material(self, key, *maps, prop=False, **options):
        writer = self.props if prop else self.world
        self.mat[key] = writer, writer.material(key,*maps,**options)
        self.geometry[key] = ([],[],[],[],[])

    def at(self,x,y,z):
        c,s = cos(self.angle),sin(self.angle)
        a,b,d = self.origin
        return a+c*x+s*z,b+y,d-s*x+c*z

    @contextmanager
    def frame(self,x,y,z,yaw=0):
        old = self.origin,self.angle
        self.origin,self.angle = self.at(x,y,z),self.angle+yaw
        yield
        self.origin,self.angle = old

    def face(self, key, pts, color, uv=None, scale=4):
        v,n,f,t,c = self.geometry[key]
        a = np.array([self.at(*p) for p in pts])
        u = a[1]-a[0]
        u /= np.linalg.norm(u)
        normal = np.cross(u,a[2]-a[0])
        normal /= np.linalg.norm(normal)
        if uv is None:
            uv = a @ np.stack([u,np.cross(u,normal)],axis=1) / scale
            uv = (uv-np.round(np.mean(uv,axis=0)))/32+.5
        f.append(list(range(len(v),len(v)+len(a))))
        v.extend(a)
        n.extend([normal]*len(a))
        t.extend(uv)
        c.extend([color if len(color)==4 else (*color,1)]*len(a))

    def solid(self,x,y,z,w,h,d,mat=2):
        a,b,c = self.at(x,y+h/2,z)
        # Axis-align playable surfaces on both grids. Only the suspended
        # octagonal canopy needs oriented collision to exclude covered drops.
        yaw = 0
        if abs(sin(self.angle*2)) > .0001:
            assert b-h/2 > 9
            yaw = self.angle
        elif abs(sin(self.angle)) > .5:
            w,d = d,w
        self.manifest['colliders'].append([a,b,c,w/2,h/2,d/2,yaw,0,mat])

    def box(self,x,y,z,w,h,d,color=IRON,key='trim',solid=False):
        if solid:
            self.solid(x,y,z,w,h,d,2 if solid is True else solid)
        p = [(x+w*i/2,y+h*j,z+d*k/2) for j in (0,1) for k in SIDES for i in SIDES]
        for face in [(1,3,2,0),(6,7,5,4),(6,4,0,2),(5,7,3,1),(7,6,2,3),(4,5,1,0)]:
            self.face(key,[p[i] for i in face],color,scale=5 if key=='wet' else 65 if key=='tower' else 4)

    def glow(self,x,y,z,w,h,d,tint,power=.62):
        self.box(x,y,z,w,h,d,(*tint,power),'glow')
        if self.origin[1]+y < 7 and max(w,h,d)>.58:
            self.lights.append((self.at(x,y+h/2,z),w,d,self.angle,tint,power))

    def beam(self,p,q,r,tint=IRON,key='trim'):
        a,b = np.array(p,dtype=float),np.array(q,dtype=float)
        axis = (b-a)/np.linalg.norm(b-a)
        u = np.cross(axis,(0,1,0) if abs(axis[1])<.98 else (1,0,0))
        u *= r/np.linalg.norm(u)
        v = np.cross(axis,u)
        for i,j in [(u,v),(v,-u),(-u,-v),(-v,u)]:
            self.face(key,[a+i-j,a+i+j,b+i+j,b+i-j],tint)

    def sign(self,x,y,z,w,h,idx,tint=ICE,shutter=False):
        u, v = idx%2*.5, idx//2*.25+shutter*.125
        uv = [(u+.003,v+.122),(u+.497,v+.122),(u+.497,v+.003),(u+.003,v+.003)]
        self.face('billboard',[(x-w/2,y,z),(x+w/2,y,z),(x+w/2,y+h,z),(x-w/2,y+h,z)],
                  (*tint,.11 if shutter else .73),uv)
        if not shutter and self.origin[1]+y<8 and idx!=6:
            self.lights.append((self.at(x,y+h/2,z),w,.05,self.angle,tint,.78))

    def point(self,name,x,y,z,r=3.5):
        points = self.manifest['hardpoints']
        points.append(dict(id=str(len(points)),name=name,p=[x,y,z],r=r))

    def stairs(self,x,z,yaw,width=4):
        # 18 solid treads. The 1:2.5 rise works on the room's 1 m and client's 1.2 m grids.
        with self.frame(x,0,z,yaw):
            for j in range(18):
                y = (j+1)*.2
                self.box(j*.5+.25,0,0,.5,y,width,IRON,'alloy',True)
                # At some grid phases the first sampled height sits one riser
                # below the true top. Include an unambiguous centreline route.
                if j%2 or j==0:
                    self.manifest.setdefault('waypoints',[]).append(self.at(j*.5+.25,y,0))
                self.box(j*.5+.055,y,0,.09,.006,width-.06,CHROME)
                for s in SIDES:
                    self.glow(j*.5+.025,y-.09,s*(width/2-.25),.055,.047,.38,CYAN,.4)
            # Stepped steel cheeks close side entries onto high risers. The
            # room's 1 m graph must lead approaching bots to the first step.
            for s in SIDES:
                for i in range(6):
                    h = 1.42 + .6*i
                    self.box(.75+1.5*i,0,s*(width/2+.15),1.5,h,.3,IRON,'alloy',True)
                    self.box(.75+1.5*i,h-.12,s*(width/2+.15),1.498,.13,.32,CHROME)

    def perimeter(self):
        w,d = self.size
        self.box(0,-.4,0,w,.4,d,(.33,.39,.47) if self.quay else (.39,.45,.52),'wet')
        self.solid(0,-.4,0,w,.4,d,0 if self.quay else 2)
        for i in range(4):
            with self.frame(0,0,0,i*pi/2):
                length,depth = (w,d) if i%2==0 else (d,w)
                z = -depth/2+.17
                self.box(0,0,z,length,1.25,.34,IRON,'alloy',True)
                self.box(0,1.25,z,length,.06,.37,CHROME)
                self.solid(0,1.25,z,length,18,.34,7)
                for j in range(-length//2+3,length//2,6):
                    self.glow(j,1.09,z+.18,.86,.044,.03,AMBER,.49)
                    self.box(j,.18,z+.18,4.9,.63,.04,IRON,'plate')
        self.city()

    def check_layout(self,team,neutral,views):
        spawns = [[(s*x,y,z,s*90) for x,y,z in team] for s in SIDES]
        ffa = [(s*x,y,z,s*90) for x,y,z in neutral for s in (SIDES if x else (1,))]
        self.manifest.update(spawns=dict(alpha=spawns[0],bravo=spawns[1],ffa=ffa+spawns[0]+spawns[1]),
            domination=self.manifest['hardpoints'][:3],cameras=dict(menu=views[0],overview=views[1],views=views))
        def clean(v):
            if isinstance(v,dict):
                return {k:clean(a) for k,a in v.items()}
            if isinstance(v,(list,tuple)):
                return [clean(a) for a in v]
            if isinstance(v,float):
                return round(v,6) if abs(v-round(v))>1e-6 else round(v)
            return v
        # The playable layout belongs to the simulation. Never regenerate it
        # as a side effect of exporting materials or dressing the two maps.
        expected = json.loads((self.folder/'manifest.json').read_text())
        if clean(self.manifest) != expected:
            raise ValueError(f"Art diverged from the shipped layout for {self.folder.name}")
