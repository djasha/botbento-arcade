"""CPU-only mesh and material baker for the two night arenas. Y up, metres."""
import json
import random
import subprocess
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


def surfaces(work, quay, web):
    rng = np.random.default_rng(243 if quay else 571)
    def save(name, pixels, quality=84):
        path = work / (name + '.webp')
        Image.fromarray(np.clip(pixels, 0, 255).astype('uint8')).save(path, quality=quality)
        return str(path)
    y, x = np.mgrid[:512, :512]
    grit = noise(rng, 512, 512)
    stain = noise(rng, 512, 5)*.6 + noise(rng, 512, 16)*.3 + noise(rng, 512, 61)*.15
    # Brushed alloy, recessed panel gaps, captive screws and an inset rim.
    for floor in (True, False):
        rough = floor and quay
        tile = 256 if floor else 128
        seam = np.minimum(x % tile, y % (tile if floor else 256))
        pin = np.hypot(np.abs((x+tile//2) % tile-tile//2)-8, np.abs((y+128) % 256-128)-8)
        height = grit*(.13 if rough else .018) + stain*.08
        albedo = (154 if floor else 178) + stain*9 + grit*(19 if rough else 6)
        if not rough:
            height -= (seam < 2)*.6 + (pin < 2.8)*.48
            albedo -= (seam < 2)*67 + (pin < 2.8)*83
            albedo += (seam == 2)*32 + rng.normal(0, 3, (512,1))
        else:
            albedo += noise(rng, 512, 167)*9
        wet = np.clip((stain+grit*.07)*1.25+.48, 0, 1) if quay else np.clip(.54+stain*.24+grit*.04,0,1)
        if floor:
            height *= 1-.84*wet
            albedo *= 1-.19*wet
        dx, dy = [np.roll(height, 1, axis=i)-np.roll(height, -1, axis=i) for i in (1, 0)]
        normal = np.stack([dx, dy, np.ones_like(dx)], axis=-1)
        normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
        arm = np.stack([albedo*.39+178, (134-91*wet if floor else 90+stain*24)+grit*5,
                        np.full_like(grit, 48 if rough else 105)], axis=-1)
        if rough:
            # Poly Haven Asphalt 02 from the verified Arcade CC0 pack.
            road = np.asarray(Image.open(web/'tex/asphalt_02_color.webp').convert('L').resize((512,512)))
            albedo = albedo*.8+32+(road-road.mean())*1.22
        key = 'wet' if floor else 'alloy'
        yield key, (save(key, np.repeat(albedo[:, :, None], 3, axis=2), 78),
                    save(key+'-normal', normal*127+128, 78), save(key+'-arm', arm, 75))


def skyline_textures(work, folder, quay):
    rng = np.random.default_rng(284 if quay else 740)
    # Lit offices and service floors. Use a single repeating facade for all towers.
    a = np.zeros((1024, 1024, 3), dtype='uint8')
    a[:] = (18, 26, 47)
    for j in range(32):
        tint = rng.choice([[89,208,255],[137,160,246],[252,179,116],[224,250,255]])
        y = j*32
        for i in range(64):
            x = i*16
            if i%3==0 or rng.random()<.28:
                k = rng.choice([.06, .19, .38, .64, .92], p=[.4,.24,.16,.14,.06])
            c = np.clip(tint*(k+rng.uniform(-.05,.05))+[6,11,22],0,255)
            a[y:y+21,x:x+14] = c
            a[y+1:y+4,x:x+14] = np.minimum(255,c*1.43)
            a[y+6:y+7,x:x+14] = c*.31
            a[y+18:y+21,x:x+14] = c*.53
            a[y+7:y+18,x+6:x+8] = c*.52
            if i%4==0:
                a[y:y+32,x:x+2] = (6,12,22)
        if j%8==5:
            a[y:y+24] //= 3
            a[y+19:y+21] = [43,89,136]
    Image.fromarray(a).save(work/'facade.webp',quality=85)
    # Seamless latitude-longitude sky. The playable skyline itself is geometry.
    h = np.linspace(1,-1,512)[:,None,None]
    az = np.arange(1024)[None,:,None]*pi/512
    sky = np.array([22,26,67]) + np.exp(-abs(h)*3.7)*[30,67,79]
    sky = sky + np.exp(-abs(h-.06)*4)*(.5+.5*np.cos(az*4+quay))*[66,4,44]
    clouds = sum(noise(rng, 1024, n)[:512]*(8/(i+1)) for i,n in enumerate([8,17,32,64,128,256]))
    sky += clouds[:,:,None]*np.exp(-abs(h)*2)
    Image.fromarray(np.clip(sky,0,255).astype('uint8')).save(folder/'sky.webp',quality=89)
    # Linear HDR strip lighting for metal edges and character fill.
    probe = cv2.resize((sky/255)**2.2, (256,128))*1.7 + [.115,.145,.20]
    for i in range(26):
        x, y = rng.integers(0,246), rng.integers(36,69)
        probe[y:y+int(rng.integers(2,16)),x:x+int(rng.integers(1,6))] += np.array(
            [ICE,AMBER,CYAN,PINK if quay else ICE][i%4])*rng.uniform(1,6)
    cv2.imwrite(str(folder/'probe.hdr'), probe[:,:,::-1].astype('f'))


def signage(path, quay):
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
    im.save(path,quality=94)


class Arena:
    def __init__(self, work, web, name, title, size, blurb):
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
        for key, maps in surfaces(work,self.quay,web):
            self.material(key,*maps)
        self.material('trim',rough=.32,metal=.55)
        self.material('glow')
        if self.quay:
            self.material('visor',rough=.14,metal=.68)
            self.material('harbour',rough=.18,metal=.51)
        else:
            self.material('rainGlass',rough=.12,metal=.22,alphaMode='BLEND',doubleSided=True)
            self.material('hologram',alphaMode='BLEND',doubleSided=True)
        skyline_textures(work,self.folder,self.quay)
        signage(work/'signs.webp',self.quay)
        self.material('tower',str(work/'facade.webp'),prop=True)
        self.material('towerLights',prop=True)
        self.material('towerTrim',prop=True)
        relief = []
        for channel in ('color','normal'):
            src = ('cliff_side' if self.quay else 'rock_face_03')+'_'+channel+'.webp'
            path = work/src
            Image.open(web/'tex'/src).resize((512,512),Image.Resampling.LANCZOS).save(path,quality=76)
            relief.append(str(path))
        self.material('towerCliffs',*relief,prop=True,doubleSided=True)
        self.material('billboard',str(work/'signs.webp'),prop=True)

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
        if not shutter and self.origin[1]+y<8:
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
                    self.glow(.75+1.5*i,h-.11,s*(width/2+.15),1.38,.052,.33,CYAN,.36)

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
                    self.glow(j,1.09,z+.18,4.8,.044,.03,CYAN,.26)
                    self.box(j,.18,z+.18,4.9,.63,.04,INK)
        self.city()

    def mountains(self):
        # Broken ridges frame the gaps between adjacent towers. Planar UVs wrap
        # seamlessly in azimuth so the cliff striations continue across facets.
        rng = random.Random(803 if self.quay else 249)
        for layer in range(2):
            count = 224
            ridge = []
            for i in range(count):
                angle = i*2*pi/count
                h = 43 + 23*layer + 20*sin(angle*8+layer) + 8*sin(angle*19) + rng.uniform(-6,7)
                r = 137+layer*99+7*cos(angle*11)+rng.uniform(-4,4)
                ridge.append([(-(r-38+38*t)*sin(angle),-8+h*t,-(r-38+38*t)*cos(angle))
                              for t in (0,.26+rng.uniform(-.07,.07),.71+rng.uniform(-.1,.1),1)])
            for i in range(count):
                for j in range(3):
                    for tri in [[(i,j),(i,j+1),(i+1,j+1)],[(i+1,j+1),(i+1,j),(i,j)]]:
                        points = [ridge[k%count][l] for k,l in tri]
                        uv = [(.5+(k%count)/count*.75,.64-p[1]/960) for (k,l),p in zip(tri,points)]
                        if i==count-1:
                            uv = [(.5+(k-count)/count*.75,v) for (k,l),(_,v) in zip(tri,uv)]
                        self.face('towerCliffs',points,(.25,.39,.64) if not layer else (.18,.26,.53),uv)

    def city(self):
        self.mountains()
        rng = self.rng
        for ring, count in enumerate([32,43,56]):
            for i in range(count):
                angle = (i+rng.uniform(-.16,.16))*2*pi/count
                radius = [76,112,174][ring]+rng.uniform(-4,7)
                x,z = -radius*sin(angle),-radius*cos(angle)
                height = rng.uniform(14,49)+ring*10
                if i%5==1:
                    height *= 1.74
                w,d = rng.uniform(8,13),rng.uniform(6,11)
                tint = rng.choice([CYAN,PINK,AMBER,ICE])
                # Keep the harbour mouth and bridge approaches open to the ridgeline.
                if (self.quay and z>0 and abs(x)<z*.58) or (not self.quay and abs(z)<abs(x)*.25):
                    height *= .22
                with self.frame(x,0,z,angle+rng.uniform(-.38,.38)):
                    wall = rng.choice([(.27,.37,.48),(.33,.58,.68),(.65,.63,.73)])
                    self.box(0,-18,0,w,height+18,d,wall,'tower')
                    if ring==2:
                        continue
                    def rib(x,y,z,w,h,d):
                        self.box(x,y,z,w,h,d,IRON,'towerTrim')
                    def strip(x,y,z,w,h,d):
                        self.box(x,y,z,w,h,d,(*tint,.73),'towerLights')
                    rib(0,height-.34,0,w+.5,.42,d+.5)
                    self.box(0,height,0,w*.71,2,d*.7,(.28,.32,.53),'tower')
                    strip(0,height-.26,d/2+.28,w,.18,.1)
                    if i%4==0:
                        self.box(0,height+2,0,w*.45,5,d*.42,(.24,.42,.59),'tower')
                        strip(0,height+6.7,d*.21,w*.45,.3,.12)
                    if i%2:
                        rib(0,height+2,0,.35,6,.35)
                        strip(0,height+3,.18,.08,5,.1)
                        strip(0,height+8,0,.25,1.4,.25)
                    if ring:
                        continue
                    # Set-back bay windows between exposed vertical structural
                    # ribs, alternating service decks and rooftop cooling banks.
                    for s in SIDES:
                        rib(s*w*.47,-6,d/2,.68,height+6,.88)
                        rib(s*w*.49,height*.23,0,1.28,height*.75,d*.31)
                        if i%3:
                            strip(s*w*.47,height*.33,d/2+.46,.11,height*.67,.08)
                        rib(s*w*.23,height+2,.6,1.64,1.22,1.5)
                    for j in range(1,int(height/7.5)+1):
                        y = j*7.5-2
                        rib(0,y,d/2,w,.24,1.36)
                        if (j+i)%3==0:
                            rib(0,y+.25,d/2+.63,w,.6,.12)
                            strip(0,y+.72,d/2+.71,w*.83,.095,.05)
                    if i%3==1:
                        self.box(w*.52,-6,0,w*.41,height*.65+6,d*.6,wall,'tower')
                        rib(w*.52,height*.65,0,w*.44,.51,d*.68)
                        strip(w*.52,height*.65,d*.35,w*.42,.11,.14)

    def bake(self):
        # RGB carries bounced light, alpha stores contact shadows. The renderer
        # reprojects this same field for broken highlights on the wet surfaces.
        w,d = self.size
        scale = 10
        shape = (d*scale,w*scale)
        ao = np.zeros(shape,dtype='uint8')
        upper = np.zeros_like(ao)
        def pixel(x,z):
            return round((x+w/2)*scale), round((z+d/2)*scale)
        for x,y,z,a,b,c,_,_,mat in self.manifest['colliders']:
            if y+b>.18 and y-b<.1 and mat!=7:
                cv2.rectangle(ao,pixel(x-a,z-c),pixel(x+a,z+c),255,-1)
            if y+b>3.75 and abs(y-b-3.6)<.01:
                cv2.rectangle(upper,pixel(x-a,z-c),pixel(x+a,z+c),255,-1)
        soft = cv2.GaussianBlur(ao,(0,0),6)*.53+cv2.GaussianBlur(ao,(0,0),2)*.45
        deck = cv2.GaussianBlur(upper,(0,0),5)
        src = np.zeros((*shape,3),dtype='f')
        for (x,y,z),width,depth,angle,tint,power in self.lights:
            dx,dz = (width/2,0) if width>depth else (0,depth/2)
            a,b = dx*cos(angle)+dz*sin(angle), -dx*sin(angle)+dz*cos(angle)
            color = tuple(float(k)*power for k in tint)
            cv2.line(src,pixel(x-a,z-b),pixel(x+a,z+b),color,3)
        light = cv2.GaussianBlur(src,(0,0),1.5)*.65 + cv2.GaussianBlur(src,(0,0),6)*1.9
        reduced = cv2.resize(src,(w*2,d*2),interpolation=cv2.INTER_AREA)
        light += cv2.resize(cv2.GaussianBlur(reduced,(0,0),3.8),(w*scale,d*scale))*4
        shadows = cv2.resize(np.vstack([soft,deck]),shape[::-1],interpolation=cv2.INTER_AREA)
        Image.fromarray(np.dstack([np.clip(light*255,0,255),255-shadows]).astype('uint8')).save(
            self.folder/'shade.webp', quality=93)

    def finish(self,team,neutral,views):
        self.bake()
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
        (self.folder/'manifest.json').write_text(json.dumps(clean(self.manifest),separators=(',',':'))+'\n')
        for key,(writer,mat) in self.mat.items():
            v,n,f,t,c = self.geometry[key]
            assert f, key
            if key in ('wet','alloy','tower'):
                assert np.min(t)>=0 and np.max(t)<=1, key
            writer.mesh(key,v,n,f,[mat]*len(f),uv=t,color=c)
        for writer,dest in [(self.world,self.folder/'world.glb'),(self.props,ROOT/'tex'/(self.manifest['id']+'.glb'))]:
            tmp = self.work / dest.name
            writer.save(tmp)
            subprocess.run(['gltf-transform','meshopt',tmp,dest,'--level','high',
                            '--quantize-position','16','--quantize-texcoord','16'],check=True)
