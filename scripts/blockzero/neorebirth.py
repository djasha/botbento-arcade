"""CPU art export for Neo Rebirth. See EXTRA_MAPS_CREDITS.md."""
from contextlib import contextmanager
from math import cos, sin, pi, atan2, ceil, hypot
import json
import random
import subprocess
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

import glb
from night_kit import (Arena, ROOT, INK, IRON, CHROME, BONE, GOLD, TEAL, RED,
                       CYAN, PINK, AMBER, ICE, SIDES, noise)
from night_maps import ring, service_roof, vehicle, crate
from verdant import (scan_maps, project, glazing, sky, signage_grain, display_atlas,
                     screen, wire, lane_paint, street_art, SCANS)

MINT = (.015, 1, .43)
BLUE = (.045, .12, .33)
VIOLET = (.44, .086, 1)
SAND = (.68, .53, .36)
# North to south. Every strip is solid ground or a player-only exclusion,
# including the strip beside the ship. Both navigation grids use this outline.
SHORE = [
    (-70,-62,-65,-34), (-62,-55,-74,-12), (-55,-46,-79,14),
    (-46,-37,-88,32), (-37,-27,-94,52), (-27,-17,-99,62),
    (-17,-8,-106,67), (-8,1,-109,74), (1,10,-105,106),
    (10,19,-96,109), (19,27,-82,106), (27,32,-68,100),
    (32,39,-58,72), (39,45,-51,61), (45,51,-44,48),
    (51,58,-39,36), (58,72,-38,30)
]


def signs(path):
    im = Image.new('RGB', (1024,1024), '#050d19')
    draw = ImageDraw.Draw(im)
    font = '/usr/share/fonts/truetype/dejavu/DejaVuSans'
    for i,(title,sub) in enumerate([
            ('CITADEL','01   /   CENTRAL COMMAND'), ('SPIRE','02   /   SIGNAL ARRAY'),
            ('SYNTH','03   /   CHEMICAL WORKS'), ('HAB • 12','04   /   RESIDENTIAL'),
            ('BIO LAB','05   /   RESEARCH'), ('CONTROL','06   /   FLIGHT DECK'),
            ('PELAGIC','07   /   DEEP SEA FREIGHT'), ('N9','NEO REBIRTH   //   PORT')]):
        x,y = i%2*512, i//2*256
        c=['#fa4735','#f69f45','#a0e2db','#ff367e','#70cfdd','#edb757','#d9bea3','#f94a51'][i]
        draw.text((x+21,y+47),title,font=ImageFont.truetype(font+'-Bold.ttf',62),anchor='lm',fill=c)
        draw.text((x+23,y+99),sub,font=ImageFont.truetype(font+'Mono-Bold.ttf',20),anchor='lm',fill='#c9c0a9')
        for j in range(16):
            u=x+431+j*4
            draw.line((u,y+27,u,y+100),fill=c,width=1+(j*i+j*j)%3)
        for j in range(6):
            u=x+85*j
            draw.rectangle((u+1,y+132,u+82,y+251),fill='#1b2c45',outline='#638392',width=2)
            for k in range(9):
                v=y+139+k*12
                draw.rectangle((u+7,v,u+77,v+8),fill='#050a18')
                draw.rectangle((u+12,v,u+16+((j+k*3)%6)*5,v+3),fill='#70bdd7')
                if (j+k)%2:
                    draw.rectangle((u+57,v,u+69,v+3),fill='#fde3b9')
        if i in (2,3):
            # Two 256 x 128 monitor faces in the spare shutter rows.
            for page in range(2):
                u,v=x+page*256,y+128
                draw.rectangle((u,v,u+255,v+127),fill='#061226')
                draw.rectangle((u+6,v+6,u+249,v+121),outline='#316981',width=2)
                hue='#8affde' if i==2 else '#ffb37b'
                label=('B09  TISSUE SCAN','SYNTH  PRESSURE','PORT  SIGNAL','VITALS  //  09')[(i-2)*2+page]
                draw.text((u+13,v+10),label,font=ImageFont.truetype(font+'Mono-Bold.ttf',17),fill=hue)
                for k in range(7):
                    draw.line((u+14,v+39+k*11,u+239,v+39+k*11),fill='#1a384d',width=2)
                    draw.rectangle((u+176,v+39+k*11,u+187+((k+i*page)*29)%48,v+44+k*11),fill=hue)
                for k in range(12):
                    draw.line((u+13+k*13,v+39,u+13+k*13,v+106),fill='#1a384d')
                draw.line([(u+14+k,v+72+sin(k*.11+i)*12+cos(k*.19+page)*16)
                           for k in range(147)],fill=hue,width=3)
                draw.line((u+14,v+113,u+239,v+113),fill='#429fb1',width=3)
    signage_grain(im).save(path,quality=67)


class Island(Arena):
    def __init__(self,work):
        # Initialise the island directly. Arena's constructor also overwrites
        # the published sky and builds the generic procedural night surfaces.
        self.work=work
        work.mkdir(parents=True,exist_ok=True)
        self.folder=ROOT/'maps/neorebirth'
        self.size=[220,150]
        self.origin,self.angle=(0,0,0),0
        self.mat,self.geometry,self.lights={},{},[]
        self.world,self.props,self.detail=glb.Writer(),glb.Writer(),glb.Writer()
        self.rng=random.Random(847)
        self.manifest=dict(id='neorebirth',name='Neo Rebirth',version=1,
            blurb='Storm the ridge above the freighter, from Synth-Chem to the eastern flight deck.',
            size=self.size,bounds=[[-110,0,-75],[110,62,75]],night=True,climb=9,minDrop=.55,
            preview='preview.webp',uvScale=32,exposure=1.18,detail=True,
            sun=dict(dir=[.41,.82,.39],color=[.88,.9,1],intensity=2.95),
            haze=dict(color=[.073,.14,.26],density=.0006),
            sky=dict(top=[.018,.027,.11]),colliders=[],hardpoints=[],indoor=[],zones=[],
            ring=dict(center=[0,0],radius=hypot(110,75)),
            files=dict(world='world.glb',sky='sky.webp',hdr='probe.hdr',shade='shade.webp',navmesh='navmesh.json'))
        self.material('wet',*scan_maps(work,'asphalt',448,72,256))
        self.material('alloy',*scan_maps(work,'cast',448,73,256))
        self.material('freight',*scan_maps(work,'freight',512,76,256))
        self.material('trim',rough=.48,metal=.57)
        self.material('metal',*scan_maps(work,'rust',384,69,256,128))
        self.material('glow')
        self.material('hologram',alphaMode='BLEND',doubleSided=True)
        self.material('visor',rough=.15,metal=.64)
        self.material('tower',*glazing(work,3,864),prop=True)
        self.material('towerLights',prop=True)
        self.material('towerTrim',prop=True)
        self.material('towerCliffs',*scan_maps(work,'cliff',384,72,256),prop=True,doubleSided=True)
        path=work/'signs.webp'
        signs(path)
        self.material('billboard',str(path),prop=True)
        ads=display_atlas(work)
        self.material('tapestry',ads,prop=True,emissiveTexture={'index':self.props.texture(ads)},
                      emissiveFactor=[1,1,1])
        lane_paint(self)
        self.dressing={k:([],[],[],[],[]) for k in self.geometry}
        self.gantries=[]
        self.mask=np.zeros((512,512),np.uint8)

    def face(self,key,pts,color,uv=None,scale=4):
        if key in ('trim','alloy','freight','wet','metal'):
            # Desaturate old painted housings, leaving their cool/warm ID
            # visible under the oxidised surface.
            l=sum(color[:3])/3
            if key=='wet':
                color=tuple(.21*a+.73*l+.21 for a in color[:3])
            elif key=='trim':
                color=tuple(.27*a+.26*l for a in color[:3])
            else:
                color=tuple(.58*a+.5*l+.035 for a in color[:3])
        if key=='lane':
            color=tuple(.56*v for v in color[:3])
        if key=='glow':
            color=(*color[:3],color[3]*.5)
        if key=='tower':
            if scale==65:
                scale=(24,38)
            color=(.84,.85,.88)
        if uv is None and key in ('alloy','freight','wet','tower','lane','metal'):
            uv=project(self,pts,3 if key=='freight' else scale)
        super().face(key,pts,color,uv,scale)

    def window(self,x,y,z,w,h):
        self.face('tower',[(x-w/2,y,z),(x+w/2,y,z),(x+w/2,y+h,z),(x-w/2,y+h,z)],CHROME,
                  scale=(24,20))

    def glow(self,x,y,z,w,h,d,tint,power=.62):
        # Shared night-kit vehicles and props also use long LED strips.
        # Keep their status lamps and the overhead light sources.
        if max(w,h,d)<=1.6 or (tint==ICE and d>=.21) or power>.94:
            self.box(x,y,z,w,h,d,(*tint,power),'glow')

    def box(self,x,y,z,w,h,d,color=IRON,key='trim',solid=False):
        # Mask strips and light panels have two visible faces. Omit their
        # hidden edges before the mesh optimizer welds and reorders vertices.
        if not solid and (key in ('glow','towerLights') or
                          (self.geometry is self.dressing and key=='trim')) and min(w,h,d)<.105:
            axis=int(np.argmin([w,h,d]))
            pts=[(x+w*i/2,y+h*j,z+d*k/2) for j in (0,1) for k in SIDES for i in SIDES]
            pairs=[[(6,4,0,2),(5,7,3,1)],[(1,3,2,0),(6,7,5,4)],[(7,6,2,3),(4,5,1,0)]]
            for face in pairs[axis]:
                self.face(key,[pts[i] for i in face],color)
            return
        super().box(x,y,z,w,h,d,color,key,solid)

    @contextmanager
    def fine(self):
        # Detail meshes borrow the corresponding material of the first batch.
        # All cover and silhouettes stay in the first download.
        old = self.geometry
        self.geometry = self.dressing
        try:
            yield
        finally:
            self.geometry = old

    def slab(self,x0,z0,x1,z1,y,h,key='wet',color=CHROME,mat=0):
        x,z,w,d = (x0+x1)/2,(z0+z1)/2,x1-x0,z1-z0
        self.solid(x,y,z,w,h,d,mat)
        self.box(x,y,z,w,h,d,color,key)

    def deck(self,x,y,z,w,d,tint=CYAN,h=.4):
        self.box(x,y-h,z,w,h,d,IRON,'alloy',True)

    def steps(self,x,y,z,angle,rise,width=4):
        with self.frame(x,y,z,angle):
            n=round(rise/.2)
            for j in range(n):
                top = rise*(j+1)/n
                self.box(.5*j+.25,0,0,.5,top,width,IRON,'alloy',True)
                self.box(.5*j+.056,top,0,.105,.008,width-.05,CHROME)
                if j%3==0:
                    for s in SIDES:
                        self.glow(.5*j+.022,top-.112,s*(width/2-.28),.06,.029,.38,AMBER,.29)
            self.cheeks(n/2,rise,width)
            for j in range(n):
                self.manifest.setdefault('waypoints',[]).append(self.at(.5*j+.25,rise*(j+1)/n,0))

    def cheeks(self,length,rise,width):
        # Keep the server's 1 m path field off the tall side of each flight.
        # Each edge has a steel coping above the concrete parapet.
        count=ceil(rise/.6)
        run=length/count
        for s in SIDES:
            z=s*width/2
            for i in range(count):
                h=1.33+rise*(i+.5)/count
                self.box((i+.5)*run,0,z,run,h,.45,IRON,'alloy',True)
                self.box((i+.5)*run,h-.14,z,run,.15,.46,CHROME,'metal')

    def ramp(self,x,y,z,angle,rise,length,width):
        with self.frame(x,y,z,angle):
            a,b,c=self.at(length/2,rise/2,0)
            self.manifest['colliders'].append([a,b,c,length/2,rise/2,width/2,angle,1,0])
            d=width/2
            self.cheeks(length,rise,width)
            self.face('wet',[(0,0,d),(length,rise,d),(length,rise,-d),(0,0,-d)],CHROME)
            def stripe(start,end,z,paint):
                self.face('lane',[(u,rise*u/length+.012,z+v) for u,v in
                                  [(start,.06),(end,.06),(end,-.06),(start,-.06)]],paint)
            for s in SIDES:
                self.face('alloy',[(0,0,d*s),(length,0,d*s),(length,rise,d*s)][::s],IRON)
                stripe(0,length,(d-.37)*s,AMBER)
            for i in range(0,length,3):
                stripe(i,min(i+1.4,length),0,BONE)

    def ship(self):
        # A separate keel lets the prow taper beyond the last playable column.
        for s in SIDES:
            self.face('alloy',[(-38,0,7*s),(-38,-5.7,5*s),(29,-5.7,5*s),(30,0,7*s)][::s],RED)
            self.face('alloy',[(30,0,7*s),(29,-5.7,5*s),(37,-5.7,0),(41,0,0)][::s],RED)
            self.face('alloy',[(30,0,7*s),(41,0,0),(30,0,0)][::s],IRON)
            self.beam((30,0,7*s),(41,0,0),.1,CHROME)
            self.beam((30,-.32,6.93*s),(40.8,-.32,0),.061,(*AMBER,.8),'glow')
            self.box(-4,-1.62,6.28*s,66,1.63,1.43,INK,'alloy')
            for i in range(-34,29,4):
                if i in (-22,-18,18,22):
                    continue
                self.box(i,-2,s*6.87,.69,1.83,.45,IRON)
                self.glow(i,-.78,7.11*s,.28,.4,.05,ICE)
        self.box(-37.7,-5.7,0,.6,5.66,11,RED,'alloy')
        self.sign(-20,-1.47,7.041,5,1.14,6,ICE)
        self.sign(19,-1.47,7.041,5,1.14,7,ICE)
        self.box(-4,0,-7.11,68,.04,1.4,INK,'alloy')
        for a,b in [(-37,-22),(-16,-5),(1,11),(17,29)]:
            self.box((a+b)/2,0,-6.8,b-a,.81,.28,RED,'alloy',True)
        for x in [-19,-2,14]:
            self.box(x,.04,-7.12,5,.08,2.3,CHROME,'alloy',True)
        # Bow rail, mooring winch and forward navigation lamp.
        for s in SIDES:
            self.beam((30,.81,7*s),(41,.81,0),.065,CHROME)
            for j in range(1,6):
                self.box(30+11*j/5,0,7*s*(1-j/5),.09,.81,.09,IRON)
        self.box(36,0,0,.19,2.13,.19,CHROME)
        self.glow(36,2.13,0,.23,.34,.23,PINK)
        self.box(34,0,0,1.82,.91,1.49,IRON,'alloy')
        for x in [-25,-10,4,25]:
            for k in range(4):
                self.box(x+k*.3,.03,-5.7,.14,.01,.64,GOLD)
        # Stepped wheelhouse, observation windows, exhaust stack and radio mast.
        self.box(-30,0,0,10,4.1,8,BONE,'alloy',True)
        for j in range(3):
            self.box(-30,.58+j,4.04,8.36,.56,.07,INK,'visor')
            for i in range(-4,5):
                self.glow(-30+i,.7+j,4.083,.65,.21,.055,AMBER,.58)
        self.box(-30,4.1,0,11,2.16,11,IRON,'alloy',True)
        self.box(-30,4.58,0,11.2,1.21,11.2,INK,'visor')
        self.box(-30,6.26,0,11.7,.32,11.7,BONE,'alloy',True)
        for i in range(4):
            with self.frame(-30,0,0,i*pi/2):
                for j in range(-5,6):
                    self.box(j,4.55,5.61,.088,1.28,.08,CHROME)
        with self.frame(-32,6.58,0):
            cylinder(self,0,3.2,1.12,RED)
            cylinder(self,2.47,.66,1.15,INK)
            ring(self,2.43,1.17,.1,.095,(*AMBER,.75),'glow',16)
        self.box(-27,6.58,0,.21,7,.21,CHROME)
        for j in range(3):
            self.box(-27,9.1+j*1.6,0,.19,.13,5-j,IRON)
        self.glow(-27,13.58,0,.18,.38,.18,PINK)
        for j,x in enumerate([-19,-10,-1,8]):
            for s in SIDES:
                if x==8 and s==1:
                    continue
                for k in range(1+int((j+s)%3==0)):
                    freight(self,x,k*2.5,s*3.2,[TEAL,RED,GOLD,BLUE][(j+s+k)%4])
        pad(self,21,0,0,5.45)
        for s in SIDES:
            for x in [-24,-14,-5,5,14,28]:
                self.box(x,0,5.9*s,.44,.89,.44,IRON,'alloy',True)
                self.box(x,.89,5.9*s,.81,.14,.49,CHROME)


def cylinder(m,y,h,r,tint,key='alloy',top=None,count=16):
    rt = r if top is None else top
    def p(i,t):
        a=i*2*pi/count
        return (rt if t else r)*sin(a),y+h*t,(rt if t else r)*cos(a)
    for i in range(count):
        m.face(key,[p(i,0),p(i+1,0),p(i+1,1),p(i,1)],tint)
    m.face(key,[p(i,1) for i in range(count)],tint)


def pad(m,x,y,z,r,drone=False):
    with m.frame(x,y,z):
        ring(m,.018,r,.18,.02,(*(MINT if drone else AMBER),.74),'glow',32)
        ring(m,.017,r-.38,.074,.021,BONE,'trim',32)
        for s in SIDES:
            m.box(s*r*.28,.02,0,r*.135,.023,r*.92,BONE)
        m.box(0,.02,0,r*.43,.023,r*.14,BONE)
        for k in range(8):
            with m.frame(0,0,0,k*pi/4):
                m.glow(0,.024,r+.18,.38,.1,.23,CYAN,.79)
        if drone:
            m.solid(0,0,0,2.4,1,1.36)
            m.box(0,.31,0,1.62,.55,1.03,CHROME,'alloy')
            m.box(.64,.37,0,.51,.39,.9,INK,'visor')
            m.glow(.91,.47,0,.05,.11,.59,CYAN)
            for s in SIDES:
                m.box(0,.07,s*.4,1.42,.23,.08,INK)
                for k in SIDES:
                    m.beam((s*.55,.6,k*.35),(s*.96,.63,k*.98),.088,IRON)
                    with m.frame(s*.96,.6,k*.98):
                        ring(m,0,.54,.085,.21,INK,'trim',12)
                        ring(m,.21,.54,.065,.028,(*MINT,.53),'glow',12)
                        m.box(0,.13,0,.96,.051,.092,CHROME)


def freight(m,x,y,z,color):
    with m.frame(x,y,z):
        m.box(0,0,0,7.6,2.5,3,color,'freight',True)
        for s in SIDES:
            m.box(0,.12,s*1.51,7.28,2.25,.059,INK)
            m.box(0,.17,s*1.54,7.17,2.16,.044,color,'freight')
            with m.fine():
                for i in (-3.41,3.41):
                    m.box(i,.25,s*1.59,.11,1.99,.075,IRON)
                for i in SIDES:
                    m.box(s*3.81,.13,.72*i,.035,2.24,1.33,IRON,'alloy')
                    m.box(s*3.86,.19,.85*i,.082,2.12,.065,CHROME)
            m.box(s*3.66,.01,0,.22,2.48,3.13,IRON)
        m.sign(-1,.81,1.64,3.4,.85,6,ICE)


def rock(m,x,z,r,h):
    # Fractured, non-circular strata descend beneath the water. World-space
    # planar mapping keeps the cliff texture continuous around each outcrop.
    rng=m.rng
    pts=[]
    for i in range(7):
        a=(i+rng.uniform(-.18,.18))*2*pi/7
        u,v=r*sin(a),r*cos(a)
        pts.append([(x+u,-6,z+v),(x+u*.83,-3+h*.42+rng.uniform(-.7,.7),z+v*.87),
                    (x+u*.59+.32,-3+h*rng.uniform(.72,1),z+v*.54-.4)])
    for i,a in enumerate(pts):
        b=pts[(i+1)%7]
        for face in ([a[0],b[0],b[1],a[1]],[a[1],b[1],b[2],a[2]],
                     [a[2],b[2],(x,-3+h,z)]):
            uv=[(.5+(u+v)*.0034,.5-y*.0054+v*.00049) for u,y,v in face]
            m.face('towerCliffs',face,(.54,.54,.59),uv)
    cv2.circle(m.mask,(round(256+x*1.65),round(256+z*1.65)),round(r*1.48),255,-1)


def coast(m):
    outcrops=[]
    def strip(a,b,z0,z1,water=False):
        # Keep every row in the spatial hash. Widths of 90 m or more
        # would put even the most distant shore in every movement query.
        for left in range(a,b,80):
            right=min(left+80,b)
            if water:
                m.solid((left+right)/2,-6,(z0+z1)/2,right-left,84,z1-z0,7)
            else:
                m.slab(left,z0,right,z1,-5.2,5.2)

    def wall(x,z,length,yaw,dock):
        if not length:
            return
        with m.frame(x,0,z,yaw):
            m.box(0,0,-.18,length,.82,.36,IRON,'alloy',True)
            m.box(0,.82,-.18,length,.076,.39,CHROME)
            for i in range(ceil(length/6)):
                w=length/ceil(length/6)
                if not dock:
                    for k in range(2):
                        a,b,c=m.at((i+.25+.5*k)*w-length/2,0,3.62+k*2.4+m.rng.uniform(-.6,.6))
                        outcrops.append((a,c,m.rng.uniform(3,6),m.rng.uniform(2.8,5.12)-k*1.7))
                else:
                    m.box((i+.5)*w-length/2,-4.5,.08,.92,4.44,.54,INK,'alloy')
    for i,(z0,z1,x0,x1) in enumerate(SHORE):
        if z0==58:
            m.solid(-4,-5.2,65,68,5.2,14)
            m.face('alloy',[(-38,0,72),(30,0,72),(30,0,58),(-38,0,58)],BLUE)
            for s,x in zip(SIDES,[-38,30]):
                m.box(x-s*.2,0,65,.4,.84,14,IRON,'alloy',True)
        else:
            strip(x0,x1,z0,z1)
        cv2.rectangle(m.mask,(round(256+x0*1.65),round(256+z0*1.65)),
                     (round(256+x1*1.65),round(256+z1*1.65)),255,-1)
        for a,b in [(-111,x0),(x1,111)]:
            strip(a,b,z0,z1,True)
        for s,x in zip(SIDES,[x0,x1]):
            if z0!=58:
                wall(x,(z0+z1)/2,z1-z0,s*pi/2,z0>=39)
            prev=SHORE[i-1][2 if s<0 else 3] if i else x
            wall((prev+x)/2,z0,abs(prev-x),0 if (prev-x)*s>0 else pi,z0>=39)
    for z,depth,x,length,a in [(-70,6,-49.5,31,pi),(72,4,-4,68,0)]:
        edge=z+round(cos(a))*depth
        strip(-111,111,min(z,edge),max(z,edge),True)
        if z<0:
            wall(x,z,length,a,False)
        else:
            m.box(-4,0,71.81,68,.86,.38,RED,'alloy',True)
            m.box(-4,.86,71.81,68,.07,.4,CHROME)
    for x,z,r,h in outcrops:
        rock(m,x,z,r,h)
    # The ocean samples shoreline distance in red and two scrolling bands of
    # seamless wave noise in green and blue. No screen copies or simulation.
    rng=np.random.default_rng(909)
    dist=cv2.distanceTransform(255-m.mask,cv2.DIST_L2,5)
    pixels=np.stack([dist*10,128+noise(rng,512,62)*38+noise(rng,512,153)*22,
                     128+sum(noise(rng,512,n)*k for n,k in [(11,34),(34,19),(78,11),(190,6)])],axis=-1)
    path=m.work/'swell.webp'
    Image.fromarray(np.clip(pixels,0,255).astype('uint8')).save(path,quality=89)
    m.material('ocean',str(path))
    m.face('ocean',[(-950,-3,950),(950,-3,950),(950,-3,-950),(-950,-3,-950)],ICE)


def mainland(m):
    rng=m.rng
    for layer in range(2):
        n=235
        ridge=[]
        for i in range(n):
            a=2*pi*i/n
            h=66+layer*48+22*sin(a*8)+12*cos(a*17)+rng.uniform(-9,11)
            r=385+layer*125+rng.uniform(-18,18)
            ridge.append([(-sin(a)*(r-84+84*t),-10+h*t,-cos(a)*(r-84+84*t)) for t in (0,.46,1)])
        for i in range(n):
            for j in range(2):
                for v in [[(i,j),(i,j+1),(i+1,j+1)],[(i+1,j+1),(i+1,j),(i,j)]]:
                    face=[ridge[k%n][l] for k,l in v]
                    m.face('towerCliffs',face,(.24,.31,.59),[(.1+k/n*.8,.62-p[1]/1320) for (k,_),p in zip(v,face)])
    # The skyline grows from a continuous seawall, above a recessed arcade.
    with m.frame(0,-7,0):
        ring(m,0,352,122,8.6,IRON,'towerTrim',72)
        ring(m,7.82,230.1,.28,.24,IRON,'towerTrim',96)
    for i in range(123):
        a=i*2*pi/123
        r=rng.uniform(245,323)
        h=rng.uniform(25,94)*(.75+.35*sin(5*a))*(1.48 if i%7==1 else 1)
        w=rng.uniform(9,19)
        tint=rng.choice([PINK,CYAN,AMBER,ICE])
        with m.frame(-sin(a)*r,0,-cos(a)*r,a):
            m.box(0,-9,0,w,h+9,15,CHROME,'tower')
            m.box(0,h-.41,0,w+.4,.41,15.5,INK,'towerTrim')
            if i%7==0:
                m.box(0,h-1,7.56,w*.31,.27,.12,(*tint,.51),'towerLights')
            if i%3:
                m.box(0,h,0,w*.68,6,11,IRON,'tower')
                m.box(w*.45,h*.22,7.63,.29,h*.78,.26,IRON,'towerTrim')
                m.box(0,h+6,0,.31,12,.31,IRON,'towerTrim')
                m.box(0,h+17,0,.39,1.33,.39,(*PINK,.87),'towerLights')


def module(m,x,y,z,w,h,d,color,tint,idx=-1):
    """Armoured facade with inset ribbon glazing and projecting steel fins."""
    with m.frame(x,y,z):
        m.box(0,0,0,w,h,d,color,'alloy',True)
        m.box(0,h-.38,0,w+.24,.38,d+.24,IRON,'metal')
        m.box(0,.08,0,w+.13,.38,d+.13,IRON)
        for k in range(4):
            with m.frame(0,0,0,k*pi/2):
                a,b=(w,d) if k%2==0 else (d,w)
                b/=2
                for i in range(max(1,int(h/3.1))):
                    v=h-1.93-i*3.12
                    m.box(0,v,b,a-.68,1.09,.11,INK,'visor')
                    n=max(2,round(a/2.5))
                    for j in range(n):
                        u=(j+.5-n/2)*(a-.68)/n
                        m.window(u,v+.052,b+.059,(a-.68)/n-.14,.99)
                        with m.fine():
                            m.box(u,v+.59,b+.11,(a-.68)/n-.14,.096,.15,INK)
                            m.box(u,v+.1,b+.078,.083,.91,.16,IRON)
                    m.box(0,v-.14,b+.064,a-.42,.15,.28,CHROME,'metal')
                for s in SIDES:
                    m.box(s*(a/2-.29),.27,b,.44,h-.5,.46,INK)
                if h>4 and k%2:
                    v=min(h*.35,1.95)
                    m.box(0,.31,b+.08,a*.65,v,.14,INK,'alloy')
                    m.sign(0,.39,b+.17,a*.63,v-.18,0,tint,True)
                    for u in SIDES:
                        m.box(a*.35*u,.35,b+.1,.15,h-.57,.24,CHROME,'metal')
                if idx>=0 and k%2==0:
                    sw=min(a-.95,6.36)
                    m.box(0,.66,b+.11,sw+.14,sw*.25+.13,.24,INK)
                    m.sign(0,.72,b+.236,sw,sw/4,idx,ICE)


def terminal(m,x,y,z,angle=0,tint=CYAN):
    with m.frame(x,y,z,angle):
        m.box(0,0,0,1.87,2.66,1.06,IRON,'alloy',True)
        m.box(0,2.66,0,2.04,.15,1.22,INK)
        m.sign(0,.38,.55,1.62,1.91,0,tint,True)
        m.box(0,.74,.64,1.57,.14,.37,CHROME)
        m.glow(-.22,.88,.64,.71,.017,.24,tint)
        m.face('hologram',[(-.69,1.13,.8),(.69,1.13,.8),(.69,2.04,.8),(-.69,2.04,.8)],tint)
        with m.fine():
            for j in range(4):
                m.glow(-.28,1.29+j*.17,.81,.37+.077*j,.026,.02,ICE,.42)


def plasma(m,x,y,z,tint):
    with m.frame(x,y,z):
        m.solid(0,0,0,3.04,3.64,3.04)
        cylinder(m,0,.59,1.69,INK)
        cylinder(m,.59,2.6,1.16,(*tint,.69),'glow')
        cylinder(m,3.18,.46,1.64,IRON)
        for i in range(6):
            with m.frame(0,0,0,i*pi/3):
                m.box(0,.53,1.32,.46,2.73,.48,IRON,'alloy')
        for a in (.67,1.24,2.58,3.07):
            ring(m,a,1.59,.44,.14,CHROME,'trim',12)
        with m.fine():
            for i in range(8):
                ring(m,.81+i*.28,1.23,.11,.06,INK,'trim',16)


def lamp(m,x,y,z,angle,tint):
    with m.frame(x,y,z,angle):
        m.box(0,0,0,.31,5.76,.31,IRON,'alloy',True)
        m.box(0,0,0,.48,.72,.48,INK)
        m.beam((0,4.33,0),(0,5.7,1.34),.065,CHROME)
        m.box(0,5.69,1.18,.42,.22,2.67,IRON)
        m.glow(0,5.64,1.57,.36,.065,1.83,(1,.43,.11),.98)


def dish(m,x,y,z,size,angle):
    m.solid(x,y,z,.4,size*.9,.4)
    with m.frame(x,y,z,angle):
        m.box(0,0,0,.4,size*.9,.4,CHROME,'alloy')
        def p(i,r):
            t=i*pi/10
            return (size*r*cos(t),size*(.98+r*sin(t)*.76+r*r*.15),
                    size*(r*r*.31-r*sin(t)*.54))
        for i in range(20):
            face=[p(i,1),p(i+1,1),p(i,.05)]
            m.face('alloy',face,CHROME if i%2 else BONE)
            m.face('alloy',face[::-1],IRON)
            m.beam(p(i,1),p(i+1,1),.045,IRON)
            if i%5==0:
                m.beam(p(i,1),(0,size*1.51,size*1.03),.041,IRON)
        m.glow(0,size*1.47,size*1.03,.34,.22,.29,PINK)


def citadel(m):
    m.slab(-33,-28,27,22,0,3,'wet')
    m.ramp(-3,0,37,pi/2,3,15,8)
    m.ramp(42,0,-3,pi,3,15,8)
    m.ramp(-48,0,-3,0,3,15,8)
    m.steps(-3,0,-35.5,-pi/2,3,6)
    # Two storeys around a 24 x 14 open parade court. Aligned cuts through
    # both slabs form the skylights. Exterior stair towers stay open at the top.
    for k in range(4):
        with m.frame(-3,3,-3,k*pi/2):
            long=k%2==0
            z=17 if long else 21
            half=21 if long else 17
            depth=10 if long else 9
            for storey in range(2):
                y=storey*3
                for s in SIDES:
                    for inner in (False,True):
                        length=half if long or not inner else 7
                        if inner and long: length=12
                        if not long and not inner: length=16.5
                        a,b=2.65,length
                        mid=(a+b)/2
                        v=z-.25 if not inner else z-depth+.25
                        with m.frame(s*mid,y,v,pi if inner else 0):
                            # Full-depth firing apertures above waist-high sills.
                            n=round((b-a)/1.82)
                            opening=(b-a-.68)/n if long and not inner else 0
                            if opening:
                                for side in SIDES:
                                    span=(b-a)/2-opening
                                    u=side*(opening+span/2)
                                    m.box(u,0,0,span,2.65,.5,BONE,'alloy',True)
                                    m.box(u,.76,.26,span-.21,1.27,.1,INK,'visor')
                                m.box(0,0,0,2*opening,.91,.5,IRON,'alloy',True)
                                m.box(0,2.11,0,2*opening,.54,.5,IRON,'alloy',True)
                                m.box(0,.88,0,2*opening,.06,.75,CHROME)
                            else:
                                m.box(0,0,0,b-a,2.65,.5,BONE if not inner else CHROME,'alloy',True)
                                m.box(0,.76,.26,b-a-.52,1.27,.1,INK,'visor')
                            for j in range(n):
                                u=(j+.5-n/2)*(b-a-.68)/n
                                if abs(u)<opening:
                                    continue
                                m.window(u,.791,.317,(b-a-.68)/n-.12,1.18)
                                with m.fine():
                                    m.box(u,1.41,.35,(b-a-.68)/n-.11,.13,.11,INK)
                                    m.box(u,1.01,.35,.088,.8,.11,INK)
                            m.box(0,.58,.32,b-a-.27,.17,.3,IRON)
                    m.box(s*2.82,y,z-.18,.47,2.65,.86,INK,'alloy',True)
                # Portal lintels and court-side roof parapets.
                m.box(0,y+2.39,z-.23,5.32,.26,.46,INK,'alloy',True)
                top=3 if storey==0 else 5.9
                h=top-y-2.65
                if long:
                    for a,b in [(-21,-11),(-7,7),(11,21)]:
                        m.deck((a+b)/2,top,z-5,b-a,10,CYAN,h)
                    for s in SIDES:
                        for v in (z-8.5,z-1.5):
                            m.deck(s*9,top,v,4,3,AMBER,h)
                else:
                    m.deck(0,top,z-4.5,14,9,CYAN,h)
                m.box(0,y+2.59,z-4.5,3.83,.06,.24,(*ICE,.68),'glow')
            if long:
                m.box(0,3.33,z+.39,7.16,1.94,.34,INK,'alloy',True)
                m.sign(0,3.42,z+.578,6.99,1.75,0,ICE)
                m.box(0,2.51,z+.39,5.12,.19,1.27,IRON,'metal')
                for u in (-1.32,1.32):
                    m.glow(u,2.478,z+.68,2.29,.048,.27,ICE,.63)
                    m.box(u*2,.16,z+.25,.24,2.29,.42,IRON,'metal')
                    for j in range(3):
                        m.box(u*2,.29+j*.24,z+.46,.25,.12,.047,GOLD)
                for j in range(2):
                    m.beam((-20.1,5.42+j*.18,z+.24),(20.1,5.42+j*.18,z+.24),.069,IRON,'metal')
                for side in SIDES:
                    # Conduit racks, insulated verticals and couplings sit
                    # against the solid pilasters, clear of the firing slots.
                    for dx in (-.21,.16):
                        m.beam((side*(14.16+dx),.11,z+.58),(side*(14.16+dx),6.36,z+.58),
                               .091 if dx<0 else .127,CHROME if dx<0 else GOLD)
                    for y in (.32,2.77,4.66,6):
                        m.box(side*14.16,y,z+.57,.71,.121,.39,IRON,'metal')
                    for u in (4.3,10,17.6):
                        m.box(side*u,5.27,z+.23,2.32,.32,.79,IRON)
                        m.glow(side*u,5.24,z+.46,2,.05,.23,ICE,.43)
                    m.box(side*8.24,5.99,z+.05,4.23,.12,.17,CHROME)
                    for u in (6.44,8.24,10.04):
                        m.box(side*u,5.7,z+.05,.086,.64,.1,IRON)
                for s in SIDES:
                    for u in (5.76,14.15,19.77):
                        m.box(s*u,0,z+.06,.67,6.52,.74,IRON,'alloy',True)
                    m.box(s*15,5.9,z-.42,7.6,.77,.73,IRON,'alloy',True)
                # Inner armoured shutters and luminous service racks.
                for side in SIDES:
                    for height in (0,3):
                        m.box(side*16,height,z-1,3.27,2.58,1.01,INK,'alloy',True)
                        with m.frame(side*16,height,z-1.52,pi):
                            m.sign(0,.33,0,2.89,1.95,0,ICE,True)
                            for u in SIDES:
                                m.box(1.55*u,.09,0,.083,2.48,.12,CHROME)
                        m.box(side*6,height+2.51,z-4.3,2.2,.14,.32,IRON)
                        m.glow(side*6,height+2.48,z-4.3,2.11,.06,.24,ICE,.54)
                m.steps(-10.15,0,4.94,0,3,3.35)
                m.deck(-1,3,5.22,3.3,3.56,AMBER)
                m.steps(.65,3,4.94,0,2.9,3.35)
                m.deck(9.8,5.9,5.23,3.3,3.54,AMBER)
                m.box(10.86,0,5.3,.72,5.55,.72,IRON,'alloy',True)
            else:
                m.steps(-9.5,0,26,0,3,4)
                m.deck(0,3,24.5,4,7,AMBER)
                for s in SIDES:
                    m.box(s*4,5.9,20,.48,1.1,1.16,IRON,'alloy',True)
                    terminal(m,s*4,0,14,0)
    # Fortification caps, antenna array and armoured command block.
    for s in SIDES:
        module(m,-3+16.55*s,8.9,-15,8,8.4,8,BLUE,CYAN)
        module(m,-3+16.55*s,17.3,-15,6.87,4.28,6.87,IRON,AMBER,0)
        with m.frame(-3+16.55*s,21.58,-15):
            m.box(0,0,0,6.42,.65,6.42,IRON,'alloy')
            m.box(0,.65,0,.41,5.88,.41,CHROME)
            m.glow(0,6.53,0,.32,.54,.32,PINK)
            dish(m,0,.65,0,2.31,s*.5)
        service_roof(m,-3+s*15.7,8.9,8.26,pi/2)
        with m.frame(-3,3,-3,0 if s==1 else pi):
            m.box(14.5,0,10.55,2.38,5.65,1.62,IRON,'alloy',True)
            crate(m,-15,0,11)
            crate(m,-15,3,11)
            terminal(m,9.62,0,1,-pi/2)
            plasma(m,-13.95,5.9,1,VIOLET)
    # Fortified edges overlook the forecourt, interrupted at every entry.
    for s in SIDES:
        for k in SIDES:
            with m.frame(-3,3,-3,0 if k==1 else pi):
                m.box(s*15.5,0,24.44,15,.85,.92,IRON,'alloy',True)
                for u in (8.3,15.5,22.7):
                    m.box(s*u,-3,25,.58,4.11,.5,CHROME,'alloy',True)
                for u in (11.5,19.15):
                    m.box(s*u,-2.74,25,6.69,2.51,.13,IRON,'alloy')
                    with m.fine():
                        for j in range(8):
                            m.box(s*u+j*.73-2.55,-2.42,25.15,.34,1.47,.17,INK)
    for x in [-27,21]:
        for z in [-23,17]:
            lamp(m,x,3,z,pi if z>0 else 0,ICE)
    for x in [-21,15]:
        crate(m,x,3,18,5.2,1.47,2,TEAL,CYAN)
        crate(m,x,3,-24,5.2,1.47,2,RED,AMBER)
    pad(m,-3,3,-3,2.77)


def spire(m):
    m.slab(-72,-54,-38,-29,0,3,'alloy')
    m.deck(-39.5,3,-28.5,21,1.02)
    m.deck(-35.5,3,-24.5,5,7)
    m.box(-36,0,-28.5,.84,2.64,.84,IRON,'alloy',True)
    m.box(-35,0,-24.5,.84,2.64,.84,IRON,'alloy',True)
    m.ramp(-55,0,-14,pi/2,3,15,6)
    m.steps(-79.5,0,-38,0,3)
    m.steps(-24.5,0,-40,pi,3)
    m.deck(-55,8,-42,15,13,AMBER,.62)
    m.steps(-35,3,-42,pi,5,4)
    # The high end lands flush with the elevated platform. Support its low
    # end across the approach from the signals shed.
    m.slab(-38,-45,-32,-39,0,3,'alloy')
    with m.frame(-55,3,-42):
        for j in range(4):
            with m.frame(0,0,0,j*pi/2):
                m.box(4.71,0,4.71,.77,5,.77,IRON,'alloy',True)
                m.beam((4.71,5,4.71),(.74,39,.74),.26,CHROME,'alloy')
                m.beam((4.91,5,4.91),(.94,39,.94),.069,IRON)
                m.solid(4.48,5,4.48,.84,2.89,.84)
                for k in range(8):
                    y=5+4*k
                    r=4.71-(y-5)*.1167
                    m.beam((-r,y,r),(r,y,r),.14,IRON)
                    for s in SIDES:
                        m.beam((s*r,y,r),(-s*(r-.47),y+4,r-.47),.093,CHROME)
                if j!=1:
                    m.box(0,5,6.22,10,.79,.36,IRON,'alloy',True)
                m.box(0,26,2.11,1.05,4.66,.47,CHROME,'alloy')
        cylinder(m,0,41,.58,INK)
        m.solid(0,0,0,1.1,41,1.1)
        for h,r in [(13,4.64),(25,3.52),(36,2.38)]:
            cylinder(m,h,.71,r,IRON)
            ring(m,h+.18,r+.04,.11,.17,IRON,'trim',16)
        cylinder(m,41,9,.27,CHROME)
        cylinder(m,49.24,1.74,.29,(*PINK,.92),'glow')
        dish(m,0,13.6,3.31,2.79,.28)
        dish(m,0,25.6,-2.18,1.98,pi)
        m.sign(0,4.44,6.54,5.18,1.29,1,AMBER)
    module(m,-65,3,-49,9,5.1,7,TEAL,CYAN,1)
    plasma(m,-67,3,-33,AMBER)
    terminal(m,-43,3,-32)
    pad(m,-54,3,-49.75,2.8,True)
    for s in SIDES:
        m.beam((-67+s*.62,3.23,-35),(-67+s*.62,3.23,-45.5),.16,CHROME)
        m.beam((-67+s*.62,3.4,-35),(-67+s*.62,3.4,-45.5),.04,(*AMBER,.71),'glow')


def synth(m):
    for x,z,h in [(-91,-9,29),(-82,8,23)]:
        with m.frame(x,0,z):
            m.box(0,0,0,9,4.2,9,IRON,'alloy',True)
            m.solid(0,4.2,0,5.9,h-4.2,5.9)
            cylinder(m,4.2,h-4.2,3.95,CHROME,'freight',top=2.27,count=24)
            for f in [0,.12,.21,.51,.81,.95]:
                a=4.2+f*(h-4.2)
                r=4.21-f*1.68
                cylinder(m,a,.86,r,CHROME if f<.9 else INK,count=24)
                ring(m,a+.21,r+.046,.1,.31,IRON,'trim',24)
            for i in range(12):
                with m.frame(0,0,0,i*pi/6):
                    m.beam((0,4.2,4),(0,h,2.29),.087,IRON)
                    if i%3==0:
                        m.beam((0,9.28,3.72),(0,h-5,2.74),.066,CHROME)
            cylinder(m,h-.09,.12,2.28,(*AMBER,.26),'glow')
            m.sign(0,1.74,4.52,6.28,1.57,2,MINT)
    m.deck(-74,3.6,-3,4,30,MINT)
    m.deck(-81.25,3.6,-9,10.5,4,MINT)
    m.box(-83,0,-9,.62,3.23,3.5,IRON,'alloy',True)
    m.steps(-74,0,-27,-pi/2,3.6)
    m.steps(-63,0,9,pi,3.6)
    for z in [-15,-5,6,11]:
        for s in SIDES:
            m.box(-74+s*1.58,0,z,.51,3.4,.58,IRON,'alloy',True)
    for i in range(3):
        x=-75+i*.98
        m.beam((x,2.79,-16),(x,2.79,11),.22,TEAL if i!=1 else GOLD,'alloy')
        for z in [-16,11]:
            m.box(x,0,z,.46,2.85,.46,IRON,'alloy',True)
            m.glow(x,2.21,z,.54,.18,.54,MINT)
    module(m,-84,0,-24,13,6.87,8,TEAL,MINT,2)
    service_roof(m,-84,6.87,-24)
    plasma(m,-96,0,2,MINT)
    plasma(m,-66,0,-9,MINT)
    lamp(m,-82,0,-15,0,MINT)
    terminal(m,-80,0,-4,pi/2,MINT)
    freight(m,-57,0,6,GOLD)
    for i in range(3):
        with m.frame(-95,0,-5+i*1.15):
            m.beam((0,.43,0),(-14,.43,0),.38,TEAL,'alloy')
            m.beam((-14,.43,0),(-14,-3.36,0),.39,IRON)
            m.glow(-14,.74,0,.86,.134,.88,MINT)
            m.solid(-6.8,0,0,14.4,.81,.76)


def harbor(m):
    with m.frame(0,0,65):
        m.ship()
    for x,z in [(-32,40),(-21,45),(23,40),(33,47),(7,48),(-11,54),(-40,32)]:
        freight(m,x,0,z,RED if x<0 else TEAL)
    m.deck(-27,3.5,51,11,4,AMBER,.52)
    for x in [-31,-23]:
        m.box(x,0,51,.84,3,2.8,IRON,'alloy',True)
    m.steps(-12.5,0,51,pi,3.5,3)
    for x in [18,-36]:
        z=50 if x>0 else 45
        with m.frame(x,0,z):
            for s in SIDES:
                m.box(s*3,0,0,1.74,2,6,GOLD,'alloy',True)
                for k in SIDES:
                    m.beam((s*3,2,k*2.51),(s*2,13,k*2.51),.39,GOLD,'alloy')
                    m.beam((s*3,2,k*2.51),(s*2,13,-k*2.51),.18,IRON)
                m.solid(s*2.69,2,0,1.29,11,5.5)
                m.beam((s*2,13,0),(s*.68,23,0),.29,GOLD)
                m.beam((s*.68,23,0),(s*.68,14,20),.067,CHROME)
                m.beam((s*.68,23,0),(s*.68,14,-9),.067,CHROME)
                m.box(s*.85,13,5,1.29,1.17,31,GOLD,'alloy',True)
                for i in range(-8,21,3):
                    m.box(0,13,i,3,.46,.24,IRON)
                for j in range(7):
                    a=-9+4*j
                    m.beam((s*1.45,14.11,a),(s*1.45,15.41,a+2),.1,CHROME)
                    m.beam((s*1.45,15.41,a+2),(s*1.45,14.11,a+4),.1,CHROME)
                m.box(s*1.45,15.41,5,.19,.14,28,IRON)
                m.beam((s*.59,13,12),(s*.59,7,12),.058,CHROME)
            m.box(0,12,-1,7,1,8,IRON,'alloy',True)
            m.box(0,22.7,0,1.8,.43,.56,IRON)
            m.box(0,6.7,12,2.36,.42,1.23,GOLD,'alloy',True)
            m.glow(0,23,0,.48,.31,.46,PINK)
            m.box(0,14,-8,4,2.29,4.93,IRON,'alloy')
            m.box(0,10,4,2.3,3,2.77,GOLD,'alloy',True)
            m.box(0,10.74,4,2.41,1.78,2.89,INK,'visor')
            m.sign(0,10.16,5.46,2.29,.57,7,AMBER)
    vehicle(m,-14,39,True,False)
    terminal(m,-6,0,47)
    lamp(m,14,0,39,0,AMBER)
    lamp(m,-22,0,34,pi,ICE)
    pad(m,6,0,39,3.22,True)


def control(m):
    m.slab(78,5,102,27,0,3,'alloy')
    m.ramp(63,0,17,0,3,15,7)
    m.deck(93,5.4,15,17,16,AMBER)
    m.steps(78.5,3,15,0,2.4,4)
    for s in SIDES:
        for k in SIDES:
            m.box(93+s*6.3,3,15+k*6,1,2.02,1,CHROME,'alloy',True)
    pad(m,93,5.4,15,6.84)
    with m.frame(81.24,3,8.79):
        cylinder(m,0,5.2,3.14,IRON)
        m.solid(0,0,0,5.8,11.2,5.8)
        ring(m,4.47,3.26,.18,.22,(*CYAN,.75),'glow',16)
        def p(j,i):
            a,b=(j-2)*pi/14,(i+j*.5)*pi/8
            return 4.1*sin(b)*cos(a),7.04+4.1*sin(a),4.1*cos(b)*cos(a)
        for j in range(9):
            for i in range(16):
                a,b,c,d=p(j,i),p(j,i+1),p(j+1,i),p(j+1,i-1)
                m.face('alloy',[a,b,c],BONE)
                if j<8:
                    m.face('alloy',[a,c,d],CHROME)
                m.beam(a,c,.03,IRON)
        m.sign(0,1.87,3.19,5.18,1.3,5,CYAN)
    terminal(m,82,3,23,pi)
    dish(m,101,3,24,2.7,pi/2)
    lamp(m,99,3,5.72,0,CYAN)
    for z in [5,28]:
        crate(m,73,0,z,3,1.44,2)
    plasma(m,69.5,0,8,VIOLET)


def terraces(m):
    # A switchback from the coast up to the north laboratory. Opposed ramps
    # meet on the lower terrace and return south over the lab approach.
    m.slab(33,-27,56,-14,0,1.6,'alloy')
    m.slab(33,-36,52,-27,0,3,'alloy')
    m.ramp(50,0,-6,pi/2,1.6,8,6)
    m.ramp(38,1.6,-20,pi/2,1.4,7,6)
    m.steps(25.5,0,-32,0,3,4)
    m.deck(30,3,-25.5,6,5,CYAN)
    m.deck(31,3,-29,4,2,CYAN)
    m.box(30,0,-26,.65,2.64,2,IRON,'alloy',True)
    module(m,46,3,-31.5,9,7.45,6.5,BONE,CYAN,4)
    dish(m,46,10.45,-31.5,2.1,0)
    module(m,48,1.6,-22.13,10.5,5.48,7,BLUE,VIOLET,3)
    service_roof(m,48,7.08,-22)
    terminal(m,54,1.6,-17,pi)
    lamp(m,34,1.6,-19,pi/2,ICE)
    # Staggered hab-pods framing the lit east street.
    m.slab(31,6,47,30,0,1.6,'alloy')
    m.steps(38,0,2,-pi/2,1.6)
    m.steps(51,0,23,pi,1.6)
    for i,(x,y,z,w,d,h) in enumerate([
            (38,1.6,11,12,6.5,7.6),(37,1.6,24,10,8,5.29),
            (61,0,-9,7,11,8.65),(61,0,6,9,10,6.44),
            (62,0,26,10,8,5.1),(51,0,35,12,6,6.6),
            (17,0,29,15,7,6.54),(-47,0,20,14,10,6.84),
            (-67,0,16,9,8,4.64),(-23,0,-46,17,9,7.7),
            (4,0,-40,14,7,5.52),(-47,0,-60,9,8,4.48)]):
        tint=[PINK,CYAN,AMBER,VIOLET][i%4]
        color=[BONE,TEAL,BLUE,SAND][i%4]
        if i in (0,3,6,7,9):
            bunker(m,x,y,z,w,h,d,tint,3 if i%2 else 4)
        else:
            module(m,x,y,z,w,h,d,color,tint,3 if i%2 else 4)
        service_roof(m,x,y+h,z)
        if i%3==0:
            dish(m,x-w*.33,y+h,z-d*.29,1.61,-.68)
        with m.fine():
            for s in SIDES:
                m.box(x+s*(w/2-.93),y+.3,z+d/2+.12,.21,h-.51,.2,CHROME)
                m.box(x+s*(w/2-1.46),y+h-.68,z+d/2+.22,1.14,.4,.42,INK)
                m.glow(x+s*(w/2-1.46),y+h-.32,z+d/2+.22,1.08,.05,.45,tint)
    for x,z,angle in [(48,7,pi/2),(56,18,-pi/2),(47,28,0),(29,8,0),(17,38,0),
                      (-57,24,0),(-49,-17,pi/2),(-24,-36,0),(18,-35,0),(67,-5,pi)]:
        lamp(m,x,0,z,angle,AMBER if x<0 else CYAN)
    with m.frame(54,0,10,pi/2):
        vehicle(m,0,0,True,True)
    vehicle(m,24,35,False,True)
    vehicle(m,-54,12,False,False)
    for x,z,angle in [(-45,-10,pi),(11,-34,0),(61,33,pi),(9,54,0)]:
        with m.frame(x,0,z,angle):
            hovertruck(m)
    vehicle(m,-6,-37,True,False)
    plasma(m,42,1.6,17,VIOLET)
    pad(m,5,0,-30.89,2.74,True)
    for x,z in [(-40,-13),(-37,13),(32,-10),(31,34),(-12,28),(5,26),
                (19,-33),(-60,-21),(-34,-57),(-24,-38),(-48,31),(-5,-53)]:
        crate(m,x,0,z,4.8,1.46,2,TEAL if x>0 else RED,AMBER)


def hovertruck(m):
    # Parked armoured carrier with magnetic wheel pods. The low chassis,
    # sloped cab and rear armour have separate movement hulls.
    m.box(0,.36,0,6.34,.76,2.5,INK,'alloy')
    m.solid(0,0,0,6.34,1.12,2.5)
    m.box(-.84,1.12,0,4.37,1.23,2.37,TEAL,'alloy',True)
    m.solid(1.68,1.12,0,.66,.81,2.25)
    m.solid(2.32,1.12,0,.62,.42,2.25)
    m.face('visor',[(2.94,1.12,1.11),(2.94,1.12,-1.11),(1.34,2.35,-1.11),(1.34,2.35,1.11)],INK)
    for s in SIDES:
        m.face('visor',[(1.33,1.12,s*1.11),(2.94,1.12,s*1.11),(1.33,2.35,s*1.11)][::s],INK)
        m.beam((1.34,2.35,s*1.11),(2.94,1.12,s*1.11),.086,CHROME)
        m.box(.59,1.34,s*1.18,1.49,.83,.08,INK,'visor')
        for i in range(3):
            m.box(-2.62+i*.87,1.23,s*1.18,.69,.94,.16,IRON,'alloy')
        m.glow(3.18,.85,s*.68,.036,.094,.84,ICE)
        for i in SIDES:
            x,z=i*2.01,s*1.24
            m.box(x,.19,z,1.68,.82,.71,IRON,'alloy')
            m.solid(x,0,z,1.68,1.01,.71)
            m.box(x,.46,z,1.31,.31,.75,INK)
            with m.fine():
                for j in range(6):
                    m.box(x-.47+.18*j,.49,z,.081,.25,.8,CHROME)
    m.box(-1,2.35,0,3.17,.12,2.25,IRON)
    m.box(3.18,.42,0,.05,.23,1.24,CHROME)


def roads(m):
    # Round junctions with quadratic arcs, and paint dash lengths in metres.
    for points in [
        [(-48,-3),(-55,-3),(-55,-14)],
        [(-55,-3),(-61,-3),(-61,28),(-51,28),(-36,37),(-3,37)],
        [(-3,37),(-3,43),(15,43),(37,42),(42,31),(52,29),(52,-3),(42,-3)],
        [(51,17),(63,17)],[(50,-6),(50,-3)],
        [(-3,-35.5),(-3,-32),(-17,-32),(-24,-33),(-30.5,-33)],
        [(-59,-3),(-70,-3),(-70,-18),(-80,-18)],
        [(-3,43),(-3,57)]]:
        pts=[np.array(p,dtype=float) for p in points]
        path=pts[:1]
        for a,b,c in zip(pts,pts[1:],pts[2:]):
            r=min(7,np.linalg.norm(b-a)*.46,np.linalg.norm(c-b)*.46)
            u,v=b+(a-b)*r/np.linalg.norm(b-a),b+(c-b)*r/np.linalg.norm(c-b)
            path.extend([(1-t)**2*u+2*t*(1-t)*b+t*t*v for t in np.linspace(0,1,8)])
        path.append(pts[-1])
        # A continuous strip through the turns with the same world-space
        # asphalt grain on either side of each seam.
        edges=[]
        for i,p in enumerate(path):
            dx,dz=path[min(i+1,len(path)-1)]-path[max(i-1,0)]
            edge=np.array([-dz,dx])*2.84/np.hypot(dx,dz)
            edges.append([p+edge,p-edge])
        for (a,b),(c,d) in zip(edges,edges[1:]):
            points=[(x,.008,z) for x,z in [a,c,d,b]]
            uv=[(.5+x/160,.5+z/160) for x,_,z in points]
            m.face('wet',points,(.24,.29,.38),uv)
        dist=0
        for a,b in zip(path,path[1:]):
            delta=b-a
            length=np.linalg.norm(delta)
            with m.frame(a[0],0,a[1],atan2(-delta[1],delta[0])):
                for s in SIDES:
                    m.face('lane',[(u,.013,2.66*s+v) for u,v in [(0,.059),(length,.059),(length,-.059),(0,-.059)]],SAND)
                for i in range(ceil(length*2)):
                    if (dist+i/2)%3<1.5:
                        end=min(length,(i+1)/2)
                        m.face('lane',[(u,.016,v) for u,v in [(i/2,.086),(end,.086),(end,-.086),(i/2,-.086)]],BONE)
            dist+=length


def detail_maps(m):
    """High frequency finishes stream after the first playable frame."""
    return {
        'alloy':scan_maps(m.work,'cast',2048,68,1024,0,'armour'),
        'wet':scan_maps(m.work,'asphalt',2048,70,1024,0,'asphalt'),
        'towerCliffs':scan_maps(m.work,'cliff',1024,76,768,0),
    }


def metro(m):
    # The causeway is entirely outboard of the northern clip wall. Trains
    # wrap behind mainland buildings and use a single animated draw call.
    m.material('towerTransit',prop=True)
    with m.frame(0,0,-99):
        m.box(0,10,0,500,1.39,5,IRON,'towerTrim')
        m.box(0,10.94,2.54,500,.14,.18,CHROME,'towerTrim')
        for i in range(-10,11):
            u=i*22
            m.box(u,-7,0,2.47,17,3.68,IRON,'towerTrim')
            for s in SIDES:
                m.beam((u,5,0),(u+5*s,10,0),.55,IRON,'towerTrim')
            m.box(u,7.6,1.88,.21,2.22,.19,(*AMBER,.58),'towerLights')
        def car(x,y,w,h,d,c,z=0,light=0):
            m.box(x,y,z,w,h,d,(*c,light),'towerTransit')
        for i in range(7):
            x=i*11-33
            car(x,11.58,10.77,3.64,3.41,BONE)
            car(x,12.43,10.82,1.92,3.52,INK)
            car(x,15.42,5,.29,2.4,CHROME)
            car(x,15.22,10.1,.27,3.17,IRON)
            car(x,11.89,10.83,.21,3.56,PINK,light=.79)
            for j in range(6):
                car(x-4.2+j*1.67,12.78,1.27,1.24,3.56,ICE if i%3 else AMBER,light=.71)
            for s in SIDES:
                car(x+s*3.3,11.36,2,.39,3.48,INK)
        for s in SIDES:
            car(38.44,12.18,.12,.26,.63,ICE,1.16*s,.98)
            car(-38.44,12.18,.12,.26,.63,PINK,1.16*s,.81)


def skyline_caps(m):
    # Stepped crowns break up the silhouette and lit waterfront blocks
    # anchor the distant towers to the coast.
    for i in range(64):
        a=i*pi/32
        with m.frame(-245*sin(a),1.6,-245*cos(a),a):
            height=8+4*sin(i*8.17)
            m.box(0,0,0,20,height,22,CHROME,'tower')
            m.box(0,height-.39,11.04,19.72,.26,.14,IRON,'towerTrim')
            if i%5:
                continue
            h=116+32*sin(i*4.35)
            m.box(0,0,-5,23,h,22,BLUE,'tower')
            m.box(0,h,-5,14,12,15,CHROME,'tower')
            m.box(0,h+12,-5,.64,26,.62,IRON,'towerTrim')
            for s in SIDES:
                m.box(s*10.9,16,6.6,1.7,h-13,1.7,IRON,'towerTrim')
                m.box(s*10.89,17,7.51,.41,h-14,.21,INK,'towerTrim')
            m.box(0,h+37,-5,.84,1.62,.84,(*PINK,.94),'towerLights')


def bunker(m,x,y,z,w,h,d,tint,idx):
    """Walk-through laboratories with door jambs, a raised server sill,
    suspended light troughs and a central workbench with two flanking lanes."""
    m.manifest['indoor'].append([x-w/2,y,z-d/2,x+w/2,y+3.36,z+d/2])
    module(m,x,y+3.36,z,w,h-3.36,d,BLUE,tint)
    with m.frame(x,y,z):
        m.face('alloy',[(s*(w/2-.08),.009,t*(d/2-.08))
                        for s,t in ((-1,1),(1,1),(1,-1),(-1,-1))],CHROME,scale=3)
        for k in range(4):
            with m.frame(0,0,0,k*pi/2):
                a,b=(w/2,d/2) if k%2==0 else (d/2,w/2)
                for s in SIDES:
                    m.box(s*(a+1.55)/2,0,b-.26,a-1.55,3.36,.52,CHROME,'alloy',True)
                    m.box(s*1.71,0,b-.27,.36,2.83,.78,INK,'alloy',True)
                    m.box(s*(a+1.75)/2,.26,b+.039,a-1.75,.49,.12,IRON)
                    with m.frame(s*(a+1.89)/2,0,b-.55,pi):
                        m.sign(0,.69,0,a-2.15,1.53,1,ICE,True)
                m.box(0,2.45,b-.26,3.15,.91,.52,IRON,'alloy',True)
                m.sign(0,2.49,b+.046,3.24,.81,idx,tint)
                m.box(0,3.19,b*.63,3,.17,.42,IRON)
                m.glow(0,3.13,b*.63,2.93,.059,.32,ICE,.6)
                with m.fine():
                    m.box(0,.012,b-1.23,2.86,.02,.12,GOLD)
                    for j in range(9):
                        m.box(-1.28+j*.32,.012,b-1.56,.15,.02,.33,CHROME)
        m.box(0,0,0,2.82,1.04,1.26,INK,'alloy',True)
        m.box(0,1.04,0,2.96,.06,1.34,CHROME,'alloy',True)
        for s in SIDES:
            m.box(s*.84,1.1,0,.33,.16,.21,IRON)
            m.box(s*.84,1.21,0,.89,.48,.14,INK,'alloy',True)
            with m.frame(0,0,0,0 if s>0 else pi):
                for page in SIDES:
                    u=(idx%2)*.5+(.25 if page==1 else 0)
                    uv=[(u+.002,.497),(u+.248,.497),(u+.248,.378),(u+.002,.378)]
                    m.face('billboard',[(page*.84+dx,dy,.074) for dx,dy in
                           ((-.408,1.25),(.408,1.25),(.408,1.65),(-.408,1.65))],(*ICE,.42),uv)
                    with m.fine():
                        m.box(page*.84,1.1,.34,.52,.027,.21,INK)
                        for k in range(4):
                            m.box(page*.84,1.127,.27+k*.046,.46,.012,.026,IRON)
                        m.glow(page*.84+.19,1.129,.409,.071,.011,.021,tint,.54)


def hardware(m):
    # Suspended utilities follow the lamp line and the upper court cornice.
    for a,b in [((48,5.7,7),(56,5.7,18)),((56,5.7,18),(47,5.7,28)),
                ((44,8.7,9),(57.5,7.9,-6)),((44,8.6,11),(56.5,6.1,7)),
                ((-27,8.7,17),(-16,9.27,13.6)),((21,8.7,17),(11,9.27,13.6)),
                ((-27,8.7,-23),(-16,9.27,-19.6)),((21,8.7,-23),(11,9.27,-19.6))]:
        for d in (0,.27):
            wire(m,(a[0],a[1],a[2]+d),(b[0],b[1],b[2]+d),.93+d)
    # Banks of slatted condensers and drain pipes on the service elevations.
    # Reserve the full open sightline of all the playable windows and doors.
    for x,y,z,angle in [(61,4.08,-3.5,0),(56.5,3.76,6,-pi/2),(44,5.7,11,pi/2),
                        (48,5,-18.5,0),(-47,3.52,25,0),(37,4.63,19.99,pi)]:
        with m.frame(x,y,z,angle):
            for u in (-2.12,0,2.12):
                m.box(u,0,.12,1.97,.96,.39,CHROME,'metal')
                m.box(u-.18,.12,.34,1.36,.71,.066,INK)
                with m.fine():
                    for k in range(7):
                        m.box(u-.18,.18+.093*k,.39,1.32,.043,.095,IRON)
                    for k in SIDES:
                        m.box(u+.71,.46+k*.12,.34,.094,.091,.083,IRON)
            for d in (.12,.29):
                m.beam((-3.23,1.23,d),(3.23,1.23,d),.058,CHROME,'metal')
    # Droppers and wall-mounted isolators above the east market street.
    for x,z,angle in [(56.5,6,-pi/2),(44,11,pi/2),(57,26,-pi/2)]:
        with m.frame(x,0,z,angle):
            for u,r in [(-2.8,.085),(-2.53,.052)]:
                m.beam((u,1.7,.16),(u,6,.16),r,CHROME)
                for j in range(3):
                    m.box(u,2+j*1.84,.16,.24,.106,.27,INK)
            m.box(-2.62,2.39,.24,.7,.87,.26,IRON,'metal')
            m.box(-2.62,2.51,.38,.58,.59,.042,CHROME,'metal')
    # Mount above the signs, accounting for the bunker lintel and raised terrace.
    for x,y,z,yaw in [(61,2.82,-3.5,0),(56.5,3.41,6,-pi/2),(48,1.6+2.82,-18.5,0)]:
        with m.frame(x,y,z,yaw):
            m.box(0,0,.36,3.86,.23,.81,IRON,'metal')
            m.glow(0,-.05,.58,1.47,.067,.28,AMBER,.67)
    for x,y,z,yaw,index in [(13.55,10,-10.57,0,1),(-19.55,10,-10.57,0,0),
                             (57.12,1.33,-9,-pi/2,2),(42.4,2.79,24,pi/2,0),
                             (-39.71,1.49,20,pi/2,3)]:
        with m.frame(x,y,z,yaw):
            screen(m,0,0,0,4.6,5.48,index,framed=index==2)
            for u in (-1.99,1.99):
                m.box(u,-.22,-.18,.16,6,.22,CHROME,'metal')

    # Recessed power rails and cable trays run around the two cell blocks.
    for side in SIDES:
        with m.frame(-3,3,-3,0 if side==1 else pi):
            for y in (0,3):
                for s in SIDES:
                    for z in (7.58,16.38):
                        m.box(s*7.52,y+.15,z,9.26,.27,.14,INK,'alloy')
                        for u in (4,7.63,9.84 if z>16 else 11):
                            m.box(s*u,y+.44,z,.13,2.12,.24,IRON)
                            m.box(s*u,y+2.25,z,.46,.24,.31,CHROME)
                        m.box(s*7.51,y+2.19,z,9.25,.12,.15,TEAL)
                    for x in (5,14):
                        m.box(s*x,y+.014,14,3,.017,.079,SAND)
                    with m.fine():
                        for j in range(10):
                            m.box(s*(3.36+j*.85),y+.015,8.42,.47,.021,.086,GOLD)
                        for j in range(5):
                            m.box(s*5.35,y+.69+.26*j,16.35,1.44,.14,.14,INK)
                    m.sign(s*9.54,y+.73,7.67,2.55,1.24,1,ICE,True)
                    m.sign(s*5.49,y+1.53,7.67,2.14,.54,0,AMBER)
            for s in SIDES if side==1 else ():
                # Rooftop communications lockers and conduit trunk.
                m.box(s*14.51,5.9,15,2.24,2.01,1.1,IRON,'alloy',True)
                m.sign(s*14.51,6.27,15.59,1.95,1.43,0,CYAN,True)
                m.box(s*14.51,7.91,15,2.36,.14,1.24,INK)
    # Ground-mounted ventilation grates. The inner castings use the same
    # rough asphalt atlas as the port, with oil-darkened vertex tint.
    with m.fine():
        for x,z in [(-34,9),(-55,-10),(-60,12),(-42,32),(12,36),(42,38),(52,-5),(53,18),
                    (73,6),(-14,-34),(-22,43),(-76,-2),(-6,46),(33,3),(26,49)]:
            m.face('wet',[(x-1,.015,z+.56),(x+1,.015,z+.56),(x+1,.015,z-.56),(x-1,.015,z-.56)],INK)
            for j in range(11):
                m.box(x-.83+j*.167,.021,z,.091,.032,1.01,IRON)
    # Smaller offshore rocks soften the outline at the waterline.
    with m.fine():
        for z0,z1,x0,x1 in SHORE[:13]:
            for s,x in zip(SIDES,[x0,x1]):
                rock(m,x+8.6*s,(z0+z1)/2,3.1,1.72)


def finish(m):
    m.manifest['zones']=[
        ['Harbor Freighter & Drydock',-58,60,38,75],['Control Peninsula & Helipad',70,110,-7,37],
        ['Synth-Chem Stacks',-110,-64,-30,38],['Neon Spire & Comms Tower',-110,-31,-75,-19],
        ['Hab-Pod Terraces & Bio-Labs',28,110,-50,51],['Citadel Block',-65,28,-75,38]]
    for name,x,y,z in [('Synth-Chem Stacks',-84,0,-1),('Citadel Block',-3,3,-3),
                       ('Control Peninsula',93,5.4,15),('Neon Spire',-55,8,-38),
                       ('Harbor Freighter',21,0,65),('Hab-Pod Terraces',36,1.6,17)]:
        m.point(name,x,y,z,3.26)
    m.manifest['domination']=m.manifest['hardpoints'][:3]
    m.manifest['indoor']+=[[-24,3,-20,18,8.65,-13],[-24,3,7,18,8.65,14],
                           [-24,3,-10,-15,8.65,4],[9,3,-10,18,8.65,4],
                           [-62.5,3,-48.5,-47.5,7.38,-35.5],[84.5,3,7,101.5,5.02,23]]
    views=[[[11,11,26],[-4,10.3,12]],[[-54,116,192],[0,3,2]]]
    m.manifest['cameras']=dict(menu=views[0],overview=views[1],views=views)
    def clean(v):
        if isinstance(v,dict):
            return {k:clean(a) for k,a in v.items()}
        if isinstance(v,(list,tuple)):
            return [clean(a) for a in v]
        if isinstance(v,float):
            return round(v,6) if abs(v-round(v))>1e-6 else round(v)
        return v
    if "--layout" in sys.argv:
        path=m.work/'layout.json'
        path.write_text(json.dumps(clean(m.manifest),separators=(',',':')))
        subprocess.run(['node',Path(__file__).with_suffix('.mjs'),path],check=True)
        return
    street_art(m,island=True)
    sky(m.folder)
    maps=detail_maps(m)
    for k,(writer,mat) in m.mat.items():
        for detail,geo in [(False,m.geometry),(True,m.dressing)]:
            if k not in geo:
                continue
            v,n,f,t,c=geo[k]
            if not f:
                continue
            dest=m.detail if detail else writer
            material=dest.material(k,*maps.get(k,())) if detail else mat
            assert np.isfinite(n).all(), k
            if k in ('glow','towerLights'):
                n=[(0,1,0)]*len(v)  # emissive surfaces need no distinct face normals
            textured=k in ('wet','alloy','billboard','tower','towerCliffs','ocean','freight','tapestry','lane','metal')
            dest.mesh(k,v,n,f,[material]*len(f),uv=t if textured else None,color=c)
    for writer,dest in [(m.world,m.folder/'world.glb'),(m.props,ROOT/'tex/neorebirth.glb'),
                        (m.detail,ROOT/'tex/neorebirth-detail.glb')]:
        tmp=m.work/dest.name
        writer.save(tmp)
        subprocess.run(['gltf-transform','meshopt',tmp,dest,'--level','high',
                        '--quantize-position','16','--quantize-normal','8','--quantize-texcoord','15'],check=True)



if __name__=='__main__':
    island=Island(SCANS.parent/'neo21c')
    if "--layout" in sys.argv:
        island.face=lambda *args,**kwargs: None
    for stage in (coast,mainland,metro,skyline_caps,citadel,spire,synth,harbor,control,terraces,roads,hardware,finish):
        stage(island)
