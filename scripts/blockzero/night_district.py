"""Art-only night exports. Keep all scene dressing out of the physics writer."""
from math import sin, cos, pi

import cv2
import numpy as np
from PIL import Image

from landscape import pack
from night_kit import Arena, ROOT, INK, IRON, CHROME, GOLD, TEAL, RED, PINK, AMBER, SIDES, signage
from verdant import (display_atlas, glazing, lane_paint, project, scan_maps,
                     screen, signage_grain, panorama, save_webp, scan_source, street_art)

SODIUM = (1,.48,.16)
COOL = (.54,.74,.82)
# Linear tints applied over the photographic base, not replacement albedos.
PATINA = {TEAL:(.22,.32,.35), RED:(.48,.31,.21), GOLD:(.35,.36,.22),
          INK:(.18,.19,.21), IRON:(.36,.39,.42), CHROME:(.63,.63,.59)}
SCALE = {'wet':5, 'alloy':4.5, 'slab':3.8, 'metal':2.4, 'plate':2,
         'freight':(5.5,2.6), 'tower':(24,36), 'lane':2.5}


def district_signs(work,quay):
    """Use the unused bottom right shutter for the roof fabric sample."""
    signs = signage_grain(signage(quay))
    colour,normal,arm = scan_source('rough_linen')
    def strip(path):
        patch = Image.open(path).crop((0,0,768,384))
        return np.asarray(patch.resize((256,128),Image.Resampling.LANCZOS),'f')
    cloth = strip(colour).mean(2)
    relief = strip(normal)
    fibre = 128+(cloth-cloth.mean())*2.7+(relief[:,:,1]-128)*1.6+(strip(arm)[:,:,0]-244)*.6
    linen = Image.fromarray(np.uint8(np.clip(fibre,12,247))).convert('RGB')
    signs.paste(linen,(640,896))
    path = work/'signs.webp'
    signs.save(path,quality=64,method=6)
    return str(path)


def night_sky(folder,quay):
    """Tone map the view and filter the matching linear source for PMREM."""
    if quay:
        # Put the riverbank opposite the pier, keeping the distant shoreline
        # visible through the gap between the cranes.
        raw = np.roll(panorama('shanghai_bund'),340,axis=1)*[.84,1.04,1.18]
        horizon,exposure = 427,.74
        probe = np.minimum(raw,2.5)*.73
    else:
        # Use the upper overcast above the bridge. Keep its warm luminaires
        # in the probe while suppressing the bright snow below the horizon.
        raw = panorama('night_bridge')*[.14,.21,.36]
        horizon,exposure = 283,.95
        probe = np.minimum(raw,8)
        probe[512:] *= .39
    colour = np.vstack([cv2.resize(band,(2048,512)) for band in (raw[:horizon],raw[horizon:])])*exposure
    save_webp('sky',255*(colour/(1.5+colour))**.51,73,folder)
    smaller = cv2.resize(probe,(256,128),interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(folder/'probe.hdr'),smaller[:,:,::-1].astype('f'))


class District(Arena):
    def __init__(self, work, *layout):
        super().__init__(work,*layout)
        self.gantries = []
        self.placements = {k:[] for k in ('terminal','japan','signal','computer','vending','dumpster')}
        # The three main surfaces retain 2K colour. Smaller fittings have a
        # shorter texel budget, with separate OpenGL normal and packed ARM.
        for key,kind,side,q,normal in [
                ('wet','asphalt',2048,18,512), ('alloy','cast',2048,18,512),
                ('freight','freight',2048,36,512), ('metal','rust',640,59,384),
                ('plate','plate',512,62,256), ('slab','floor',512,57,256)]:
            self.material(key,*scan_maps(work,kind,side,q,normal))
        self.material('trim',rough=.46,metal=.57)
        self.material('glow')
        if self.quay:
            self.material('visor',rough=.14,metal=.68)
            self.material('harbour',rough=.18,metal=.51)
            lane_paint(self)
        else:
            self.material('rainGlass',rough=.12,metal=.22,alphaMode='BLEND',doubleSided=True)
            self.material('hologram',alphaMode='BLEND',doubleSided=True)
        self.material('tower',*glazing(work,3 if self.quay else 1,504),prop=True)
        self.material('towerLights',prop=True)
        self.material('towerTrim',prop=True)
        self.material('billboard',district_signs(work,self.quay),prop=True)
        ads = display_atlas(work)
        self.material('tapestry',ads,prop=True,emissiveTexture={'index':self.props.texture(ads)},
                      emissiveFactor=[1,.91,.85])

    def face(self,key,pts,color,uv=None,scale=4):
        if key in SCALE and uv is None:
            uv = project(self,pts,SCALE[key])
        if key=='wet':
            color = (.74,.79,.83)
        elif key=='alloy':
            color = PATINA.get(color,(.67,.65,.59))
        elif key=='freight':
            color = tuple(k*1.53 for k in PATINA.get(color,(.47,.43,.36)))
        elif key in ('metal','plate','slab'):
            color = PATINA.get(color,color)
        elif key=='trim':
            color = tuple(.46*k for k in PATINA.get(color,color))
        elif key=='glow':
            color = (*color[:3],color[3]*.53)
        elif key=='billboard':
            color = (*color[:3],color[3]*.67)
        super().face(key,pts,color,uv,scale)

    def glow(self,x,y,z,w,h,d,tint,power=.62):
        tint = SODIUM if tint in (AMBER,PINK) else COOL
        super().glow(x,y,z,w,h,d,tint,power)

    def lamp(self,x,y,z,width=1.24,tint=SODIUM):
        """Recessed lens in a steel housing with a projecting rain hood."""
        self.box(x,y,z,width+.18,.24,.18,INK,'plate')
        self.box(x,y+.24,z+.06,width+.27,.047,.34,IRON)
        self.box(x,y+.05,z+.096,width,.118,.025,(*tint,.88),'glow')
        self.lights.append((self.at(x,y,z+.28),width,.12,self.angle,tint,.86))

    def kiosk(self,kind,x,y,z):
        # The screens face local -X. Seat the control panels in the wall and
        # leave only their bezels outside the existing collision plane.
        scale,anchor = ((.009,.0108,.009),(-93,-100,0)) if kind=='vending' else (
            (.145,.49,.43),(.2,0,0))
        self.placements[kind].append((self.at(x,y,z),self.angle+pi/2,scale,anchor))

    def blade(self,x,y,z,scale=.039):
        self.placements['japan'].append((self.at(x,y,z),self.angle+pi,scale,(0,-51.38,0)))
        self.lights.append((self.at(x,y,z+.56),.1,1.5,self.angle,(1,.086,.029),.72))

    def city(self):
        # Keep silhouettes clear of the piers and the ends of both bridges.
        # Nine separate Brutalism modules form the near skyline. Offset the
        # second row to break up the repeat of the office windows.
        self.skyline = []
        for i in range(9):
            a = i*2*pi/9 + (.11 if self.quay else -.19)
            r = 65 if self.quay and cos(a)<-.42 else 56
            height = 25+(i*29)%51
            if self.quay and cos(a)<-.48:
                r,height = 108,19+i%3*6
            extent = (17+i%3*2,height,16+i%2*3)
            self.skyline.append((-r*sin(a),-4,-r*cos(a),a,extent))
        for s in SIDES:
            if self.quay:
                pos = (s*52,-3,97) if s>0 else (-64,-3,16)
            else:
                pos = (s*65,-3,32*s)
            self.placements['terminal'].append((pos,-s*pi/2,.081,(0,0,0)))
        if self.quay:
            # A receding riverfront with stepped crowns in front of the sky.
            for i in range(-6,7):
                h = (9,14,8,15,18,13,11)[i%7]
                with self.frame(i*10,-1,102+abs(i%3)*2,.09*i):
                    self.box(0,0,0,9.1,h,9,(.54,.57,.62),'tower')
                    self.box(.8,h,0,5,h*.35,7,(.61,.64,.65),'tower')
                    self.box(.8,h*1.35,0,.15,3,.15,IRON,'towerTrim')
                    for j in range(-3,4):
                        self.box(j*1.2,2.62,-4.54,.86,.34,.065,
                                 (1,.51,.19,.51) if (i+j)%3 else (.18,.6,.93,.43),'towerLights')
                    self.box(.8,h*1.35+3,0,.25,.41,.25,(1,.1,.03,.45),'towerLights')
        for ring,count in enumerate([32,48]):
            for i in range(count):
                a = (i+self.rng.uniform(-.18,.18))*2*pi/count
                r = 89+ring*42+self.rng.uniform(-6,8)
                h = self.rng.uniform(17,61)+ring*15
                w,d = self.rng.uniform(10,17),self.rng.uniform(9,15)
                if self.quay and cos(a)<-.46:
                    if abs(sin(a))<.58:
                        continue
                    h *= .56
                    r += 31
                if not self.quay and abs(cos(a))<.49:
                    h *= .44
                with self.frame(-r*sin(a),0,-r*cos(a),a):
                    tint = self.rng.choice([(.48,.56,.61),(.74,.7,.62),(.8,.85,.88)])
                    self.box(0,-14,0,w,h+14,d,tint,'tower')
                    self.box(0,h,0,w*.69,2.6,d*.72,tint,'tower')
                    if ring:
                        continue
                    self.box(0,h-.45,0,w+.6,.48,d+.6,IRON,'towerTrim')
                    for j in SIDES:
                        self.box(j*w*.44,-5,d/2,.51,h+5,1,IRON,'towerTrim')
                    for k in range(9,int(h),13):
                        self.box(0,k,d/2,w,.37,1.5,INK,'towerTrim')
                    if i%3:
                        self.box(0,h+2.6,0,.24,5,.24,IRON,'towerTrim')
                        self.box(0,h+7.6,0,.28,.54,.28,(1,.065,.025,.6),'towerLights')
        # Travel displays use the bare Shibuya truss and light fittings.
        # Each screen is a separate quad with original local artwork.
        for s in SIDES:
            with self.frame(47*s,0,0,-s*pi/2):
                self.box(0,-3,-2,18,22,5,(.41,.47,.55),'tower')
                if self.quay:
                    screen(self,0,6.65,1.1,10.1,10.1,0 if s<0 else 1,True)
                else:
                    screen(self,0,10.2,1.1,8.1,8.1,0 if s<0 else 1,True)
                for j in SIDES:
                    self.box(j*5.4,0,.63,.36,18,.61,IRON,'towerTrim')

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
        side = 896
        volume = self.irradiance(side//4)
        projected = cv2.resize(light,(side,side//2),interpolation=cv2.INTER_AREA)
        field = np.vstack([projected,volume])
        shadows = cv2.resize(np.vstack([soft,deck]),(side,side),interpolation=cv2.INTER_LINEAR)
        Image.fromarray(np.dstack([np.clip(field*255,0,255),255-shadows]).astype('uint8')).save(
            self.folder/'shade.webp',quality=86,method=6)

    def irradiance(self,n):
        """Eight horizontal slices of local light from the actual fixtures.
        Accumulate line lights with a soft core and a finite falloff radius.
        Store square-root irradiance for more precision in the dark lanes."""
        width,depth = self.size
        atlas = np.zeros((n*2,n*4,3),dtype='f')
        for (x,y,z),w,d,angle,tint,power in self.lights:
            span = max(w,d)
            reach = 4.6+min(4,span*.63)
            radius = reach+span*.5
            u,v = (x/width+.5)*n,(z/depth+.5)*n
            left,right = max(0,int(u-radius*n/width)),min(n,int(u+radius*n/width)+1)
            top,bottom = max(0,int(v-radius*n/depth)),min(n,int(v+radius*n/depth)+1)
            if left>=right or top>=bottom:
                continue
            dx = (np.arange(left,right,dtype='f')+.5-u)*width/n
            dz = (np.arange(top,bottom,dtype='f')[:,None]+.5-v)*depth/n
            along = np.maximum(0,np.abs(dx*cos(angle)-dz*sin(angle))-.5*w)
            across = np.maximum(0,np.abs(dx*sin(angle)+dz*cos(angle))-.5*d)
            r2 = along**2+across**2
            flux = np.array(tint,'f')*power*min(1,.41+span*.47)
            for i in range(8):
                dy = i*1.25-y
                if abs(dy)>=reach:
                    continue
                dist = r2+dy*dy
                attenuation = np.maximum(0,1-dist/reach**2)**2/(1+dist*.74)
                row,col = i//4*n,i%4*n
                atlas[row+top:row+bottom,col+left:col+right] += attenuation[:,:,None]*flux
        return np.sqrt(atlas*.47)

    def finish(self,team,neutral,views):
        self.check_layout(team,neutral,views)
        street_art(self,skyline=self.skyline,placements=self.placements)
        for key,(writer,mat) in self.mat.items():
            v,n,f,t,c = self.geometry[key]
            assert f and np.isfinite(n).all(),key
            if key in ('glow','towerLights'):
                n = [(0,1,0)]*len(v)
            if 'baseColorTexture' not in writer.j['materials'][mat]['pbrMetallicRoughness']:
                t = None
            else:
                assert np.min(t)>=0 and np.max(t)<=1,key
            writer.mesh(key,v,n,f,[mat]*len(f),uv=t,color=c)
        self.bake()
        night_sky(self.folder,self.quay)
        pack(self.world,self.work,self.folder/'world.glb')
        pack(self.props,self.work,ROOT/'tex'/(self.folder.name+'.glb'))
