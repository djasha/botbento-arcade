"""Build the three daylight panoramas and shared skyline without touching play space."""
import json
from math import cos, sin, pi, tau
from pathlib import Path
import sys

from PIL import Image

import glb
import layout
import outskirts
from landscape import ROOT, Landscape, IRON, STEEL, SIDES, pack, ridge, sky


class District(Landscape):
    def __init__(self):
        self.origin,self.angle=(0.,0.,0.),0.
        self.geometry={'trim':([],[],[],[],[])}

    def import_layout(self,build):
        source=layout.Map()
        build(source)
        for part in source.prims:
            tint=part['tint']
            if part['kind']=='box':
                a,b,c,d,e,f=part['b']
                x,y,z,yaw=part['frame']
                with self.frame(x,y,z,yaw):
                    self.box((a+b)/2,c,(e+f)/2,b-a,d-c,f-e,tint)
            elif part['kind']=='cyl':
                x,y,z=part['a']
                self.column(x,y,z,part['r'],part['b'][1]-y,tint,n=part['n'],top=part['r2'])
            else:
                for a,b in zip(part['p'],part['p'][1:]):
                    self.beam(a,b,part['r'],tint)

    def towers(self):
        # Distant ring with articulated, illuminated crowns and stepped setbacks.
        for i in range(21):
            t=tau*(i+.21*sin(i*7.16))/21
            r=122+31*cos(i*1.37)
            w=8+i%5
            h=16+13*cos(i*4.37)+11*(i%4)
            with self.frame(r*sin(t),0,r*cos(t),t+pi):
                self.box(0,-39,0,w,h+39,w,outskirts.glass)
                for j in range(8):
                    y=h-j*4.6
                    self.box(0,y-.37,0,w+.48,.37,w+.48,IRON)
                    if j%3==1: self.box(0,y-.73,w/2,w,.24,.31,outskirts.lamp)
                for s in SIDES:
                    self.box(s*w*.453,-38,w/2,.54,41+h,.82,STEEL)
                if i%3==0:
                    self.box(w*.45,-38,0,w*.56,h+33,w*.82,outskirts.glass)
                    self.box(w*.45,h-5,0,w*.59,.31,w*.87,STEEL)
                self.box(0,h,0,w*.72,3.2,w*.72,IRON)
                self.box(0,h+3.2,0,w*.5,2,w*.56,STEEL)
                if i%2:
                    self.column(0,h+5.2,0,.145,8,IRON,n=6)
                    self.column(0,h+13.2,0,.26,.54,outskirts.lamp,n=6)

    def factories(self,yard):
        for s in SIDES:
            for i in range(5):
                with self.frame(s*(37+4*sin(i*4) if yard else 52),0,i*14-28,-s*pi/2):
                    h=(9 if yard else 6)+2.75*sin(7*i)
                    self.box(0,-1,0,13,h+1,9,(.56,.49,.4))
                    self.box(0,h,0,13.44,.34,9.4,IRON)
                    self.box(0,h+.34,4.36,13.27,.52,.29,STEEL)
                    for k in range(6):
                        x=(k-2.5)*2
                        self.box(x,h-3,4.55,1.74,2,.11,outskirts.glass)
                        self.box(x,h-1.13,4.78,1.84,.12,.68,outskirts.rust)
                        self.box(x,h-2.99,4.66,.086,1.9,.13,IRON)
                    for k in SIDES:
                        self.box(k*3,h+.34,0,3.6,2,3,STEEL)
                        for j in range(4):
                            self.box(k*3,h+.66+j*.42,1.5,3.32,.22,.18,IRON)
                        self.box(k*5.9,0,4.67,.24,h, .36,outskirts.rust)
                    if yard and i%2:
                        for k in SIDES:
                            self.column(k*2.66,h+.34,-2.18,1.36,8,IRON,n=12,top=.84)
                            for j in range(3):
                                self.column(k*2.66,h+5.3+j,-2.18,1.09,.55,outskirts.rust,n=12)
        if yard:
            line=layout.Map()
            outskirts.distribution(line,26,-39,-pi/2,6)
            self.import_layout(lambda m:m.prims.extend(line.prims))


def fixtures(name):
    parts=[]
    def add(key,x,y,z,yaw,size):
        parts.append([key,x,y,z,round(yaw,5),size])
    for s in SIDES:
        a=-s*pi/2
        if name=='testsite':
            # These facades have different window centres. Only the west
            # house has a garage roof, on its positive Z side.
            middle,offset=(3.6,1.56) if s>0 else (-3.5,1.46)
            add('ac_unit',s*13.68,4.36,s*5.99,a,[1.08,.97,.46])
            for side in SIDES:
                add('window_shutter_painted',s*13.84,4.12,middle+side*offset,a,[.56,1.43,.11])
            add('security_light',s*13.75,3.93,s*.22,a,[.4,.43,.3])
            add('power_box',s*13.77,1.39,s*5.55,a,[.49,.64,.25])
            if s<0:
                add('duct_square',-17.2,3.2,6.82,0,[.5,.42,3.4])
                add('ac_unit',-17.2,3.2,8.83,0,[1.25,1.08,.66])
            for j in range(7):
                add('rock_ledge',s*43,-1.7,(j-3)*8,a,[10,4.8+j%3,7.5])
        elif name=='depot':
            yaw=pi if s>0 else 0
            add('ac_unit',s*8.13,3.66,s*18.85,yaw,[1.36,1,.51])
            add('power_box',s*9.2,1.24,s*18.99,yaw,[.62,.91,.24])
            add('door_shutter',s*15.6,0,s*19.03,yaw,[2.62,2.46,.17])
            add('security_light',s*15.6,2.53,s*18.95,yaw,[.51,.46,.34])
            for j in range(7):
                add('rock_boulder',s*(28+j%2),-.6,j*5-15,j,[4,2.6+j%3,4])
                add('shrub',s*25,-.22,j*5-14,j*.8,[3.3,2.05,2.4])
        else:
            add('power_box',s*21.58,1.03,-2.1,a,[.48,.88,.27])
            for k in SIDES:
                add('wall_cables',s*7.08,.12,k*4.2,s*pi/2,[.15,2.6,.18])
                add('window_shutter',s*7.07,.63,k*2.62,s*pi/2,[2.2,1.74,.16])
                add('security_light',s*7.15,2.41,k*2.62,s*pi/2,[.47,.45,.33])
    return parts


def main(web,work):
    work=work/'vista'
    work.mkdir(exist_ok=True,parents=True)
    writer=glb.Writer()
    maps=[]
    for channel,side in [('color',768),('normal',768),('arm',384)]:
        path=work/('cliff_side_'+channel+'.webp')
        Image.open(web/'tex'/path.name).resize((side,side),Image.Resampling.LANCZOS).save(path,quality=76)
        maps.append(str(path))
    cliff=writer.material('cliff',*maps)
    for i in range(3):
        ridge(writer,'ridge'+str(i),cliff,i,legacy=True)
    gray=writer.material('district')
    for name,source in [('testsite','goegap'),('depot','riverside'),('skydeck','rooftops')]:
        folder=ROOT/'maps'/name
        file=folder/'manifest.json'
        manifest=json.loads(file.read_text())
        sky(web,folder,source,manifest['sun']['dir'])
        manifest['sky']=dict(hemisphere=True)
        manifest['fixtures']=fixtures(name)
        file.write_text(json.dumps(manifest,separators=(',',':')))
        m=District()
        if name=='skydeck':
            m.towers()
        else:
            m.import_layout(outskirts.harbour if name=='depot' else outskirts.district)
            m.factories(name=='depot')
        v,n,f,t,c=m.geometry['trim']
        writer.mesh(name,v,n,f,[gray]*len(f),color=c)
    pack(writer,work,ROOT/'tex/outskirts.glb')


if __name__=='__main__':
    main(*map(Path,sys.argv[1:3]))
