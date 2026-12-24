"""Build Frost Station and Olive Citadel. See EXTRA_MAPS_CREDITS.md for CPU build commands."""
import os
import sys
from math import cos, sin, pi, tau, sqrt
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

from highland_art import Highlands, artist_props, orchard, surface
from landscape import (WHITE, SNOW, LIME, SAND, DARK, IRON, RUST, STEEL,
                       SEA, WOOD, SIDES)
from night_kit import AMBER, CYAN, ICE, RED, GOLD

GLASS=(.025,.118,.19)


def labels(m):
    path=m.work/'sign.webp'
    im=Image.new('RGB',(1024,512),'#101b28')
    draw=ImageDraw.Draw(im)
    font='/usr/share/fonts/truetype/dejavu/DejaVuSans'
    for i,title in enumerate(['THERMAL','COMMS','HANGAR','FUEL','NORTH','CARGO','LAB 10','ARCTIC']):
        x,y=(i%2)*512,(i//2)*128
        draw.rectangle([x+4,y+4,x+508,y+124],outline='#7d9ba5',width=2)
        draw.rectangle([x+14,y+14,x+96,y+114],fill='#eb4e0d')
        draw.text((x+55,y+65),str(i+1).zfill(2),anchor='mm',fill='white',font=ImageFont.truetype(font+'-Bold.ttf',49))
        draw.text((x+114,y+47),title,anchor='lm',fill='white',font=ImageFont.truetype(font+'-Bold.ttf',68))
        draw.text((x+117,y+96),'POLAR RESEARCH   /   FS 10',anchor='lm',fill='#80e8ff',font=ImageFont.truetype(font+'Mono-Bold.ttf',22))
    im.save(path,quality=79,method=6)
    m.material('sign',str(path),prop=True)


def label(m,x,y,z,w,idx):
    u,v=idx%2*.5,idx//2*.25
    m.face('sign',[(x-w/2,y,z),(x+w/2,y,z),(x+w/2,y+w/4,z),(x-w/2,y+w/4,z)],WHITE,
           [(u+.002,v+.248),(u+.498,v+.248),(u+.498,v+.002),(u+.002,v+.002)])


def thermal(m):
    # Four opposing open portals alternate with four insulated wall cassettes.
    # The faceted drum above them closes around an eight-sided heat exchanger.
    a=10*(sqrt(2)-1)
    for i in range(8):
        with m.frame(0,0,0,i*pi/4):
            if i%2:
                m.block(0,0,9.66,2*a-.2,6.4,.67,WHITE,'bunker',2)
                for k in SIDES:
                    m.box(0,1.5,9.66+k*.35,7,2.65,.08,DARK)
                    for j in range(4):
                        x=(j-1.5)*1.68
                        m.box(x,1.64,9.66+k*.4,1.55,2.36,.08,GLASS,'visor')
                        m.glow(x,3.89,9.66+k*.46,1.38,.04,.04,AMBER,.56)
                    for y in [.45,1.18,4.45,5.78]:
                        m.box(0,y,9.66+k*.39,7.99,.14,.19,IRON)
                for k in SIDES:
                    m.box(k*3.65,.1,10.07,.31,5.9,.45,STEEL)
                    m.beam((k*3.6,5.7,10.12),(k*2.43,4.54,10.12),.12,STEEL)
                # The counter is a walkable ledge. Recess the machinery
                # below its cap so the top remains usable from either side.
                m.solid(0,0,8.2,4.4,1.16,1.48,2)
                m.box(0,1.085,8.2,4.4,.075,1.48,STEEL)
                m.generators.append((*m.at(0,.01,8.2),m.angle+pi,[2.15,1.07,1.23]))
                for s in SIDES:
                    m.drums.append((*m.at(1.62*s,.01,8.2),m.angle,[.89,1.07,.89]))
                    m.box(s*2.13,0,8.2,.14,1.09,1.44,IRON)
                m.glow(0,1.036,7.46,2.12,.045,.036,AMBER,.32)
            else:
                m.block(0,3.75,9.6,2*a,2.65,.8,WHITE,'bunker',2)
                for s in SIDES:
                    m.block(s*(a+1.98)/2,0,9.6,a-1.98,3.75,.8,IRON,'steel',2)
                    m.box(s*3.12,0,10.1,1.39,5.98,.27,RUST,'steel')
                    m.box(s*2.18,0,10.11,.35,3.81,.34,STEEL)
                    for y in [.51,2.91]:
                        m.glow(s*2.18,y,10.3,.098,.42,.055,AMBER)
                    m.box(s*3.16,.18,10.27,1.22,1.53,.04,DARK)
                    for j in range(6):
                        m.box(s*3.16,.3+j*.21,10.3,1.18,.066,.09,STEEL)
                    m.glow(s*3.37,4.42,10.3,.18,.8,.03,AMBER)
                label(m,0,4.17,10.29,4.73,0)
                m.box(0,3.79,10.16,3.96,.26,.55,DARK)
                for side in SIDES:
                    m.glow(side*.99,3.79,10.45,1.74,.134,.068,AMBER,.96)
                    m.glow(side*.99,3.755,10.2,1.74,.035,.32,AMBER,.91)
                m.box(0,.006,14,4,.02,9,IRON,'steel')
                for j in range(22):
                    m.box(0,.029,10+j*.4,3.84,.008,.058,STEEL)
                for s in SIDES:
                    m.box(s*1.93,.036,14,.13,.01,9,RUST)
            for y,h,c in [(5.78,.32,IRON),(6.1,.21,STEEL),(6.31,.09,SNOW)]:
                m.box(0,y,9.8,2*a+.25,h,.71,c)
            # Roof facets with a recessed belt of blue glass and external ribs.
            rings=[(9.95,6.4),(9.72,7.5),(9.14,8.82),(8.47,9.81),(7.27,11.08),(5.36,12.1),(3.2,12.72)]
            def roof(j,t):
                r,h=rings[j]
                return (r*t*a/10,h,r)
            for j,(r,h) in enumerate(rings[:-1]):
                for k in range(4):
                    l,u=k/2-1,k/2-.5
                    c=[IRON,GLASS,STEEL,RUST,RUST,SNOW][j]
                    m.face('visor' if j==1 else 'steel',[roof(j,l),roof(j,u),roof(j+1,u),roof(j+1,l)],c)
                    if j in (1,3,4):
                        m.beam(roof(j,l),roof(j+1,l),.059,STEEL)
                for k in [-1,0]:
                    m.beam(roof(j,k),roof(j+1,k),.124,IRON)
                if j in (1,2,5):
                    m.beam(roof(j,-1),roof(j,1),.06,ICE if j==5 else (*CYAN,.13),'trim' if j==5 else 'glow')
            m.box(0,5.37,9.14,6.82,.36,.32,IRON)
            for pole in (-1,1):
                m.glow(pole*1.65,5.44,8.96,3.1,.14,.05,AMBER,.79)
                for duct in (.52,.74):
                    m.beam((pole*duct,5.76,8.95),(pole*duct,5.76,1.56),.074,STEEL)
                for j in range(-2,3):
                    m.box(pole*1.62+.57*j,5.4,8.92,.047,.23,.09,DARK)
            for along in [2.3,4.4,6.5,8.67]:
                m.box(0,5.63,along,1.83,.13,.086,IRON)
            m.beam((0,5.86,9.12),(0,5.86,1.19),.16,IRON)
    # Octagonal, horizontal underside and a solid bearing ring.
    m.column(0,6,0,10,.4,IRON,'steel',8)
    for s in SIDES:
        m.block(0,6.19,s*10.27,7.58,.21,.64,STEEL,'steel',2)
        m.solid(0,6,s*6.75,8.3,.4,5.3,2)
    m.solid(0,6,0,20,.4,8.3,2)
    for j,(y,r,h,c) in enumerate([(12.54,3.74,.52,IRON),(13.06,3.2,.5,STEEL),(13.56,3.37,.24,SNOW),
                                   (13.8,1.84,.6,IRON),(14.4,1.96,.16,(*CYAN,.19)),(14.56,1.73,.25,STEEL)]):
        m.column(0,y,0,r,h,c,'glow' if j==4 else 'trim',16)
    for j in range(3):
        x=j*.91-.91
        m.column(x,14.79,0,.08,3+j*1.42,IRON)
        m.column(x,17.79+j*1.42,0,.105,.17,(*AMBER,.88),'glow')
    m.column(0,-.05,0,10,.063,WHITE,'slab',16)
    m.solid(0,0,0,3.4,6,3.4)
    for y,r,h,c in [(0,2,.34,STEEL),(.34,1.55,5.4,(*AMBER,.14)),(5.74,1.9,.26,IRON)]:
        m.column(0,y,0,r,h,c,'glow' if len(c)==4 else 'trim',16)
    for j in range(12):
        with m.frame(0,0,0,j*pi/6):
            m.box(0,.34,1.55,.33,5.38,.29,IRON)
            for h in [.52,2.38,4.24]:
                m.box(0,h,1.71,.2,1.42,.08,DARK)
                m.glow(0,h+.09,1.755,.068,1.17,.025,AMBER,.48)
            m.box(0,.022,2.66,.33,.018,.92,RUST)
            m.box(0,.026,2.75,.34,.016,.072,IRON)
            m.beam((-1.04,.018,3.89),(1.04,.018,3.89),.022,STEEL)
    for j in range(6):
        m.column(0,.55+j*.93,0,1.77,.175,IRON,'trim',16)
        m.column(0,.58+j*.93,0,1.78,.049,DARK,'trim',16)
    m.manifest['indoor']+=[[-7,0,-7,7,6,7],[-4,0,-10,4,6,10],[-10,0,-4,10,6,4]]


def container(m,x,z,yaw=0,c=RUST,y=0):
    with m.frame(x,y,z,yaw):
        m.block(0,0,0,6.4,2.72,2.68,c,'freight',2)
        m.box(0,2.72,0,6.46,.09,2.73,SNOW,'sand')
        for s in SIDES:
            with m.frame(0,0,0,0 if s==1 else pi):
                for y in [.07,2.53]:
                    m.box(0,y,1.36,6.28,.13,.08,IRON)
                for k in SIDES:
                    m.box(k*3.08,0,1.37,.18,2.72,.16,IRON)
                    m.box(3.21,.13,k*.66,.058,2.44,1.23,IRON)
                    m.box(3.27,.08,k*.38,.065,2.56,.084,STEEL)
                label(m,0,1.03,1.414,2.99,5)
                m.glow(-2.31,2.34,1.412,.77,.08,.05,AMBER,.32)


def snowcat(m,x,z,yaw):
    with m.frame(x,0,z,yaw):
        m.solid(0,0,0,5.7,1.46,3.25)
        m.block(.72,1.46,0,2.86,1.39,2.8,RUST,'steel',2)
        m.box(-1.63,1.41,0,1.83,.57,2.52,IRON,'steel')
        m.solid(-1.63,1.46,0,1.83,.52,2.52)
        m.box(0,.67,0,5.65,.79,3.1,RUST,'steel')
        m.box(.72,2.85,0,3,.12,2.88,SNOW)
        m.box(2.16,1.72,0,.06,1,2.63,GLASS,'visor')
        m.box(2.22,1.71,0,.12,1,.07,DARK)
        for s in SIDES:
            m.box(0,.03,s*1.27,5.6,.93,.75,DARK)
            for i in range(20):
                m.box(-2.72+i*.286,.012,s*1.27,.116,.98,.81,(.061,.074,.079))
            for i in range(6):
                for r,c in [(.447,DARK),(.31,STEEL),(.13,IRON)]:
                    for j in range(10):
                        def p(k):
                            return (-2.27+.91*i+r*cos(k*tau/10),.52+r*sin(k*tau/10),s*(1.71-r*.06))
                        m.face('trim',[p(j),p(j+1),(-2.27+.91*i,.52,s*(1.71-r*.06))][::s],c)
            m.box(0,1,s*1.58,5.8,.123,.36,STEEL)
            for i in [-1,1]:
                m.box(.72+i*.68,1.78,s*1.41,1.2,.9,.06,GLASS,'visor')
            m.glow(2.83,1.22,s*1.11,.08,.16,.52,ICE,.93)
            m.glow(.26,2.98,s*1.04,.36,.19,.31,AMBER,.68)
            m.beam((2.14,2.64,s*1.36),(2.45,2.5,s*1.68),.038,IRON)
            m.box(2.45,2.37,s*1.68,.1,.29,.13,IRON)


def radar(m,x,y,z):
    m.column(x,y,z,1.66,2.94,STEEL,'steel',12,.79)
    m.column(x,y+2.94,z,1.01,.31,IRON)
    m.column(x,y+3.25,z,.87,.21,(*CYAN,.56),'glow')
    with m.frame(x,y+3.6,z,-.59):
        def p(j,t):
            r=j*1.14
            return (r*sin(t),r*cos(t)*.64+.112*r*r*.77,.112*r*r*.64-r*cos(t)*.77)
        for i in range(24):
            a,b=i*tau/24,(i+1)*tau/24
            for j in range(4):
                pts=[p(j,a),p(j+1,a),p(j+1,b),p(j,b)]
                if not j: pts.pop()
                m.face('steel',pts[::-1],WHITE)
                m.face('steel',pts,IRON)
                if i%3==0: m.beam(p(j,a),p(j+1,a),.051,STEEL)
            m.beam(p(4,a),p(4,b),.076,(*CYAN,.13),'glow')
            if i%8==0: m.beam(p(4,a),(0,4.05,3.36),.045,STEEL)
        m.box(0,3.77,3.36,.58,.58,.54,RUST)


def polar(m):
    labels(m)
    thermal(m)
    # North communications apron and south glacier traverse.
    m.block(32,0,-6,20,3.6,18,WHITE,'bunker',2)
    m.block(32,0,-18,15,7.2,6,IRON,'steel',2)
    radar(m,35.6,7.2,-19)
    label(m,32,4.74,-14.96,4.5,1)
    m.steps(32,12,pi/2,5)
    m.steps(13,-6,0,4.5)
    for j in range(64):
        def p(k,r):
            return (32+cos(k*tau/64)*r,3.615,-6+sin(k*tau/64)*r)
        m.face('trim',[p(j,7.3),p(j+1,7.3),p(j+1,7.7),p(j,7.7)],WHITE)
        if j%4==0:
            m.glow(*p(j,8.2),.26,.075,.26,CYAN)
    for s in SIDES:
        m.box(32+s*2,3.62,-6,.75,.021,6,WHITE)
        for j in range(5):
            m.box(32+s*9.76,0,-13+j*3.42,.47,3.6,.69,RUST)
    m.box(32,3.62,-6,3.28,.02,.72,WHITE)
    for s in SIDES:
        # Intake shutters and heat exchangers below the dish.
        for j in range(2):
            x=32+s*(3.65+2.16*j)
            m.box(x,4.04,-14.94,1.88,2.68,.16,RUST,'steel')
            m.box(x,4.2,-14.83,1.59,2.29,.21,DARK)
            for k in range(11):
                m.box(x,4.39+k*.18,-14.7,1.4,.064,.11,STEEL)
            m.glow(x,6.74,-14.85,1.72,.062,.16,AMBER,.48)
        for j in range(3):
            x=32+s*(4.28+2.26*j)
            m.box(x,0,3.03,1.99,3.59,.16,IRON,'steel')
            m.beam((x-.85,.24,3.17),(x+.85,3.31,3.17),.13,STEEL)
            m.glow(x,3.27,3.23,1.83,.073,.09,AMBER,.43)
    m.box(32,6.94,-14.94,15.15,.26,.42,SNOW,'sand')
    m.block(-32,0,16,16,5.4,7.8,RUST,'steel',2)
    m.block(-32,0,6.1,16,3.6,12,WHITE,'bunker',2)
    m.steps(-32,-8.9,-pi/2,5)
    m.steps(-15,6,pi,4)
    label(m,-32,3.88,19.93,5.55,2)
    for s in SIDES:
        with m.frame(-32,0,16,0 if s==1 else pi):
            for i in range(2):
                m.box(-3.8+7.6*i,.1,3.93,6.8,3.5,.1,IRON)
                for j in range(12):
                    m.box(-3.8+7.6*i,.28+j*.26,4,6.55,.056,.095,STEEL)
                m.glow(-3.8+7.6*i,3.55,4,5.4,.11,.13,AMBER)
        for j in range(3):
            x,z=s*(26+5.1*j),s*26
            m.solid(x,0,z,3.35,5,3.35)
            m.column(x,0,z,1.87,5,WHITE,'steel',16)
            m.column(x,5,z,1.91,.39,SNOW,'sand',16,1.16)
            for y in [.2,1.12,3.94,4.82]:
                m.column(x,y,z,1.92,.16,RUST if y in [1.12,3.94] else IRON,'trim',16)
            m.column(x+1.95,0,z,.137,5,IRON)
        for z in [-31,-6,26]:
            container(m,47*s,z+s*2,pi/2,SEA if z==-6 else RUST)
        for x,z in [(18,16),(16,-20),(6,34.8)]:
            container(m,s*x,z*s,0,IRON if x==18 else RUST)
        snowcat(m,s*16,-s*12,pi if s==1 else 0)
        for j in range(6):
            m.crag(-36+14*j,-.3,s*40,13,5+4*sin(j)**2,4)
            m.solid(-36+14*j,0,s*40,10,4.4,3.7,5)
    # Sheltered trench. The two stairs link both ends of the steel bridge.
    m.block(0,3.24,-31,38,.36,5.4,IRON,'steel',2)
    for i in range(-2,3):
        for s in SIDES:
            m.block(i*8,0,-31+s*2,.49,3.24,.5,STEEL,'steel',2)
            m.beam((i*8,1,-31+s*2),(i*8+2,3.24,-31+s*2),.1,IRON)
    for s in SIDES:
        m.steps(28*s,-31,pi if s==1 else 0,4.3)
        for j in range(5):
            x,z=-16+j*8,-31+s*2.57
            m.block(x,3.6,z,4,.94,.26,IRON,'steel',2)
            m.box(x,4.49,z,4.03,.09,.31,RUST)
            m.glow(x,4.31,z-s*.144,3.7,.061,.041,AMBER,.37)
            for k in SIDES:
                m.box(x+k*1.85,3.6,z,.19,.97,.32,RUST)
        for j in range(5):
            x=s*(4+j*5)
            m.crag(x,-.34,-24,4.76,3.8+1.56*cos(j),3.6)
            m.solid(x,0,-24,4.1,3.28+1.56*cos(j),3.2,5)
    for x,z in [(-32,-14),(31,19),(-8,22),(7,-16),(-17,25),(39,-29),(-40,28),(1,18)]:
        for j in range(2):
            m.solid(x+j*2.1,0,z,2,1.5,1.72,2)
        m.barriers.append((x+.1,0,z,pi if z<0 else 0,[2.14,1.5,1.39]))
        for side in SIDES:
            m.drums.append((x+2.13,0,z+side*.41,side*.89,[.8,1.49,.8]))
    # Ribs, safety markers and supply runs at the base of the drum.
    for i in range(8):
        with m.frame(0,0,0,i*pi/4):
            for s in SIDES:
                if i%2:
                    m.box(s*1.67,.23,10.09,3.07,.61,.18,DARK)
                    for j in range(13):
                        m.box(s*(.26+.232*j),.26,10.2,.116,.52,.047,STEEL)
                else:
                    for j in range(11):
                        m.box(s*1.63,.037,10.6+j*.67,.14,.008,.29,WHITE)
                for j in range(3):
                    m.box(s*(2.62+j*.21),5.54,10.27,.1,.23,.04,WHITE)
    m.manifest['zones']=[['Glacier Trench',-56,56,-42,-22],['Thermal Core',-13,13,-22,20],
        ['Frozen Helipad',13,56,-22,14],['Hangar',-56,-13,-22,21],['Fuel Farm',-56,56,14,42]]
    for name,x,y,z in [('West Hangar',-32,3.6,6),('Thermal Core',0,0,5),('Frozen Helipad',32,3.6,-6),
                       ('Glacier Trench',0,3.6,-31),('South Run',0,0,25)]:
        m.point(name,x,y,z)


def build_frost(work,layout):
    m=Highlands(work,'froststation','Frost Station',(112,84),
        'Cross the glacier and breach the heated research dome.',
        dict(dir=[.54,.48,.69],color=[1,.74,.57],intensity=3.05),
        dict(color=[.34,.49,.69],density=.0035))
    if layout: m.face=lambda *a,**k: None
    m.terrain()
    polar(m)
    m.finish_map([[18,6,28],[0,6,0]],[[42,72,63],[0,2,0]],layout)
    if not layout:
        artist_props(m)
        m.write_art()


def leaves(m):
    # Branch cards share one small masked texture. Each leaf has a silver
    # underside, a dark midrib and a tapered tip, like an olive leaf.
    path=m.work/'olive.webp'
    im=Image.new('RGBA',(512,512),(63,78,34,0))
    draw=ImageDraw.Draw(im)
    def spray(x,y,a,length,n):
        def offset(t,b=a): return x+length*t*cos(b),y+length*t*sin(b)
        end=offset(1)
        draw.line([(x,y),end],fill=(99,79,46,255),width=1+n)
        if n:
            for j in range(5):
                ang=a+(-1)**j*m.rng.uniform(.43,1.04)
                spray(*offset(.28+j*.17),ang,length*.54,n-1)
        else:
            for j in range(9):
                ang=a+(-1)**j*m.rng.uniform(.22,1.1)
                u,v=offset(j*.12)
                dx,dy=cos(ang)*10,sin(ang)*10
                c=m.rng.choice(['#b0bb74','#849451','#d1ce89','#657535','#748243','#4a5b22'])
                draw.polygon([(u,v),(u+dx-dy*.26,v+dy+dx*.26),(u+2*dx,v+2*dy),
                              (u+dx+dy*.26,v+dy-dx*.26)],fill=c)
                draw.line([(u,v),(u+dx*1.66,v+dy*1.66)],fill='#b7b778')
    for j in range(10):
        spray(256,256,j*tau/10,m.rng.uniform(86,115),3)
    orchard(im).save(path,quality=59,method=6)
    m.material('foliage',str(path),prop=True,doubleSided=True,alphaMode='MASK',alphaCutoff=.43)


def tree(m,x,y,z,s=1):
    with m.frame(x,y,z,m.rng.random()*tau):
        m.solid(0,0,0,.95*s,2.5*s,.95*s,1)
        for i in range(6):
            a=i*tau/6
            def p(t):
                r=(.12+(.35 if not t else .14))*s
                return (r*cos(a+t*.57)+.13*sin(t),t*.72*s,r*sin(a+t*.57))
            for j in range(3):
                m.beam(p(j),p(j+1),(.197-.026*j)*s,tuple(c*(1+.3*sin(i)) for c in WOOD),'timber')
            b=(1.54*cos(a)*s,(2.43+.51*sin(2*a))*s,1.54*sin(a)*s)
            m.beam(p(2),b,.123*s,WOOD,'timber')
            for k in range(3):
                q=a+(k-1)*.63
                u,h,v=b[0]+.79*s*cos(q),b[1]+m.rng.uniform(.39,1.25)*s,b[2]+.79*s*sin(q)
                m.beam(b,(u,h,v),.057*s,WOOD,'timber')
                for j in range(4):
                    t=q+j*1.29
                    tilt=(j-1.1)*.68
                    r=m.rng.uniform(.87,1.38)*s
                    pts=[(u+r*(i*cos(t)+l*sin(t)*sin(tilt)),h+l*r*cos(tilt),
                          v+r*(-i*sin(t)+l*cos(t)*sin(tilt))) for i,l in [(-1,-1),(1,-1),(1,1),(-1,1)]]
                    m.face('foliage',pts,(.61,.75,.72),[(0,1),(1,1),(1,0),(0,0)])


def arch(m,x,y,z,r,rise,depth):
    # Deep springers and individually cut voussoirs on each face of a vault.
    with m.frame(x,y,z):
        supports=[s for s in SIDES if (s==1 or x < -10) and not (z==-24 and abs(x+s*(r+.37))>13.2)]
        for s in supports:
            m.block((r+.37)*s,0,0,.74,rise,depth,LIME)
            for h,ht,w in [(0,.32,1.03),(.32,.17,.92),(rise-.41,.15,.88),(rise-.24,.24,1.02)]:
                m.box((r+.37)*s,h,0,w,ht,depth+.28,SAND,'stone')
        for i in range(16):
            a,b=i*pi/16,(i+1)*pi/16
            def p(t,rad,side,extra=0):
                return (cos(t)*rad,rise+rad*sin(t),side*(depth/2+extra))
            extra=.19 if i in (7,8) else .089
            for s in SIDES:
                pts=[p(a,r,s,extra),p(a,r+.48,s,extra),p(b,r+.48,s,extra),p(b,r,s,extra)]
                m.face('stone',pts[::s],LIME if i%2 else SAND)
                m.face('stone',[p(a,r,s),p(b,r,s),(r*cos(b),rise+r+.54,s*depth/2),
                                (r*cos(a),rise+r+.54,s*depth/2)][::-s],LIME)
                m.face('stone',[p(a,r,s),p(a,r+.48,s),p(a,r+.48,s,extra),p(a,r,s,extra)][::s],SAND)
            m.face('stone',[p(a,r,-1,extra),p(b,r,-1,extra),p(b,r,1,extra),p(a,r,1,extra)],LIME)
        for s in SIDES:
            if s in supports:
                m.box((r+.37)*s,rise,0,.74,r+.54,depth,LIME,'stone')
                m.solid((r+.37)*s,rise,0,.74,r+.54,depth,0)
            for j in range(5):
                u=(j+.5)*r/5
                h=sqrt(r*r-u*u)
                m.solid(s*u,rise+h,0,r/5,r+.54-h,depth,0)


def crenels(m,x,y,z,n):
    with m.frame(x,y,z):
        m.block(0,0,0,n*1.6,.68,.78,SAND)
        for j in range(n):
            u=(j-(n-1)/2)*1.6
            m.block(u,.68,0,.98,.95,.78,LIME)
            m.box(u,1.63,0,1.08,.14,.88,SAND,'stone')


def embroidery(m):
    path=m.work/'tatreez.webp'
    im=Image.new('RGB',(192,512),'#771824')
    draw=ImageDraw.Draw(im)
    for j in range(85):
        for i in range(32):
            x=abs(i-15.5)
            y=abs(j%28-13.5)
            thread=None
            if x>13: thread='#efb379' if i%2 else '#431321'
            elif x>10: thread='#f44837' if (i+j)%3 else '#e5bc82'
            elif x+y in (6,9,10) or x==y and x<4: thread='#ffe4b0'
            elif max(x,y)<5 and min(x,y)<2: thread='#fd674a'
            elif x+y<11: thread='#31182a'
            if thread:
                a,b=i*6,j*6
                draw.line((a,b,a+5,b+5),fill=thread,width=2)
                draw.line((a+5,b,a,b+5),fill=thread,width=2)
    im.save(path,quality=79,method=6)
    m.material('tapestry',str(path),prop=True,doubleSided=True)
    for s in SIDES:
        with m.frame(s*18,0,-20.93):
            m.beam((-1.45,11.33,0),(1.45,11.33,0),.063,GOLD)
            for k in SIDES:
                m.beam((k*1.37,11.33,0),(k*1.37,11.33,-.33),.064,WOOD)
            for k in range(12):
                def p(i,v):
                    return ((i-6)*.19,11.3-v*(5.1-abs(i-6)*.16),.055+.064*sin(i*1.51+v))
                m.face('tapestry',[p(k,1),p(k+1,1),p(k+1,0),p(k,0)],WHITE,
                       [(k/12,1),((k+1)/12,1),((k+1)/12,0),(k/12,0)])


def keep(m):
    m.block(0,0,-30,54,3.6,18,SAND,'ashlar')
    m.steps(0,-12,pi/2,7)
    for s in SIDES:
        m.steps(s*36,-29,pi if s==1 else 0,5)
        m.steps(s*11,-12,pi/2,4)
        m.block(s*18,3.6,-26,9.6,9.6,9.6,LIME,'ashlar')
        # Embrasures, cornices, machicolations and a stone-framed banner bay.
        for j in range(4):
            with m.frame(s*18,3.6,-26,j*pi/2):
                for y,h,d,c in [(0,.52,.26,SAND),(2.94,.15,.23,LIME),(7.66,.24,.27,SAND),(8.7,.9,.46,SAND)]:
                    m.box(0,y,4.8,9.6+d*2,h,d*2,c,'stone')
                for k in range(7):
                    u=(k-3)*1.38
                    m.box(u,8.19,4.96,.48,.52,.64,LIME,'stone')
                    if k%2:
                        m.box(u,4.4,4.83,.32,1.83,.07,DARK)
                        m.box(u,4.27,4.89,.69,.14,.21,SAND,'stone')
                if j: crenels(m,0,9.6,4.43,6)
        crenels(m,s*24.9,3.6,-21.51,2)
        crenels(m,s*6.45,3.6,-21.51,3)
        m.block(s*24.9,3.6,-38.45,4.2,2.45,1,LIME)
    # The arcades run all the way through to a second firing gallery.
    for z in [-24,-33]:
        for j in range(-2,3):
            arch(m,j*5.4,3.6,z,2.33,2.76,2.18)
        m.block(0,9.23,z,26.4,1.57,3.62,LIME,'ashlar')
        m.box(0,10.51,z,26.7,.29,3.93,SAND,'stone')
        for j in range(-7,8):
            m.box(j*1.68,9.72,z+1.84,.49,.79,.53,SAND,'stone')
        if z==-24:
            for s in SIDES: crenels(m,s*8.3,10.8,z+1.33,6)
        else: crenels(m,0,10.8,z+1.33,16)
        m.manifest['indoor'].append([-13.2,3.6,z-1.09,13.2,9.23,z+1.09])
    for j in [-2,2]:
        m.block(j*3.7,3.6,-28.5,4.6,1.18,1.3,LIME)
    m.block(0,3.6,-38.45,45,1.17,1,SAND)


def shutter(m,x,y,z,w,h,c):
    # The reveals are let into the wall. Emit the exposed faces of the
    # slats and cut-stone jambs, leaving the buried sides out of the pack.
    def panel(u,v,width,height,depth,tint,key):
        m.face(key,[(u-width/2,v,z+depth),(u+width/2,v,z+depth),
                    (u+width/2,v+height,z+depth),(u-width/2,v+height,z+depth)],tint)
    panel(x,y,w,h,.051,DARK,'trim')
    panel(x,y+.08,w-.18,h-.17,.088,c,'timber')
    for j in range(9):
        panel(x,y+.17+(h-.28)*j/9,w-.22,.083,.134,tuple(v*.69 for v in c),'timber')
    for k in [-1,0,1]:
        panel(x+(w/2-.06)*k,y,.111,h,.18,c,'timber')
    for k in SIDES:
        panel(x+k*(w/2+.11),y-.02,.22,h+.08,.203,LIME,'stone')
    m.box(x,y-.16,z+.08,w+.72,.17,.47,SAND,'stone')
    m.box(x,y+h,z+.1,w+.54,.23,.28,LIME,'stone')


def house(m,x,z,yaw,color,h=7.2):
    with m.frame(x,0,z,yaw):
        m.block(0,0,0,12,h,10,color)
        for j in range(4):
            with m.frame(0,0,0,j*pi/2):
                w,d=(12,5) if not j%2 else (10,6)
                m.box(0,h-.32,d,w+.51,.32,.56,LIME,'stone')
                m.box(0,0,d,w+.19,.48,.17,SAND,'stone')
                m.box(0,3.5,d,w+.19,.12,.21,LIME,'stone')
                if j: m.box(0,h,d-.18,w,.47,.39,SAND,'stone')
                for i in [-1,0,1]:
                    shutter(m,i*w*.308,h-2.69,d+.012,1.51,1.92,SEA if j%2 else WOOD)
                if j==0:
                    for s in SIDES:
                        shutter(m,s*3.58,1.04,d+.01,1.86,1.88,WOOD)
                        m.box(s*1.37,0,d+.1,.22,3.28,.25,LIME,'stone')
                    m.box(0,0,d+.03,2.53,3.21,.09,DARK)
                    for i in range(10):
                        m.box((i-4.5)*.235,0,d+.088,.22,3.14,.061,SEA,'timber')
                    for y in [.4,2.68]:
                        m.box(0,y,d+.15,2.39,.12,.07,DARK)
                else:
                    for s in SIDES: shutter(m,s*2.66,.98,d+.01,1.61,1.83,SEA)
                for s in SIDES:
                    for k in range(10):
                        u=s*(w/2-.28)
                        a=.34 if k%2 else .47
                        y=k*.69
                        m.face('stone',[(u-a,y,d+.11),(u+a,y,d+.11),
                                        (u+a,y+.655,d+.11),(u-a,y+.655,d+.11)],SAND)
        m.box(-2,h,-2,3.6,1.47,3.1,SAND,'stone')
        m.box(-2,h+1.47,-2,3.87,.23,3.42,LIME,'stone')
        for j in range(3):
            m.column(1+j*.75,h,-2,.22,1.12,SAND,'stone')


def awning(m,x,z,yaw,c):
    with m.frame(x,0,z,yaw):
        for s in SIDES:
            for t in SIDES:
                m.block(s*3.45,0,t*2.3,.16,3.78,.16,WOOD,'timber',1)
            m.box(s*3.45,3.59,0,.22,.22,4.9,WOOD,'timber')
        for j in range(14):
            a,b=(j-7)*.5,(j-6)*.5
            tint=LIME if j%5==0 else c
            def pt(u,v): return (u,3.36+.036*u*u-.3*(1-(v/2.3)**2),v)
            for k in range(5):
                v,w=(k-2.5)*.92,(k-1.5)*.92
                m.face('cloth',[pt(a,v),pt(a,w),pt(b,w),pt(b,v)],tint)
            for s in SIDES:
                p,q=pt(a,s*2.3),pt(b,s*2.3)
                m.face('cloth',[p,q,(b,q[1]-.31,q[2]),((a+b)/2,q[1]-.41,q[2]),(a,p[1]-.31,p[2])],tint)
        m.solid(0,3.1,0,7,.5,4.6,6)
        m.solid(0,0,1.37,5.7,1.02,1.26,1)
        m.box(0,.96,1.37,5.7,.06,1.26,WOOD,'timber')
        m.box(0,0,1.37,2.43,.97,1.23,WOOD,'timber')
        for side in SIDES:
            m.box(side*2.78,0,1.37,.14,.97,1.23,WOOD,'timber')
        for j,(u,items,size) in enumerate([(-2.34,m.vases,[.55,.95,.55]),(-1.66,m.pots,[.71,.59,.61]),
                                          (1.61,m.jugs,[.69,.62,.47]),(2.32,m.vases,[.59,.95,.59])]):
            items.append((*m.at(u,0,1.46),m.angle+j*.62,size))


def fountain(m):
    with m.frame(0,0,5):
        for j,(y,r,h,top,c) in enumerate([(0,3.38,.27,3.32,SAND),(.27,3,.54,3,LIME),
                (.81,3.16,.17,3.16,SAND),(.98,2.86,.04,2.86,SEA),(1.02,.71,1,.38,LIME),
                (2.02,.43,.54,1.53,SAND),(2.56,1.56,.14,1.61,LIME),(2.7,.37,.73,.24,LIME),
                (3.43,.35,.36,.78,SAND),(3.79,.77,.13,.77,LIME),(3.92,.22,.53,.06,GOLD)]):
            m.column(0,y,0,r,h,c,'water' if c==SEA else 'stone',20,top)
        for i in range(28):
            with m.frame(0,0,0,tau*i/28):
                m.box(0,.97,2.98,.669,.26,.46,LIME,'stone')
                m.box(0,.45,3.01,.57,.22,.047,(.023,.087,.075),'stone')
        for i in range(10):
            with m.frame(0,0,0,tau*i/10):
                for y,r,drop in [(2.64,1.55,1.62),(3.89,.77,1.21)]:
                    def stream(t):
                        return (0,y-drop*t*t,r+t*.38)
                    for k in range(4):
                        m.beam(stream(k/4),stream((k+1)/4),.012,(.12,.17,.19),'water')

        for j in range(-3,4):
            m.solid(j*.92,0,0,.92,1,2*sqrt(3.25**2-(j*.92)**2),0)
        m.solid(0,1,0,1.1,3.4,1.1,0)
        m.solid(0,2.24,0,2.64,.44,2.64,0)


def village(m):
    leaves(m)
    m.material('water',rough=.13,metal=.49)
    m.material('cloth',*surface(m.work,'rough_linen',[213,206,183],1.3,52,512,256),prop=True,doubleSided=True)
    keep(m)
    embroidery(m)
    fountain(m)
    for s in SIDES:
        house(m,20.96*s,8,-s*pi/2,(.85,.36,.17) if s<0 else (.94,.69,.39))
        house(m,33*s,-9,.0 if s==-1 else pi,(.93,.73,.51))
        house(m,46*s,22,-s*pi/2,(.77,.33,.19))
        house(m,17*s,35,pi,(.79,.48,.23))
        awning(m,10.5*s,6,-s*pi/2,RED if s<0 else SEA)
        awning(m,26*s,23,pi,SEA if s<0 else RUST)
        tree(m,s*11,0,16,.99)
        tree(m,s*15,0,-8,1.17)
        tree(m,s*39,0,-21,1.07)
        for j in range(2):
            # Each orchard terrace has two stair approaches and a lower alley.
            z=-32+j*34
            m.block(s*46,0,z,12,1.8,14,WHITE,'earth')
            for k in SIDES:
                m.steps(s*46,z+k*11.5,k*pi/2,4,1.8)
                tree(m,s*(46+3*k),1.8,z+3.3*k,1.16)
                m.block(s*51,1.8,z+3.8*k,.78,1.03,4,LIME)
                m.block(s*39,0,z+4*k,2,1.12,3,SAND)
        for x,z in [(32,12),(38,32),(7,28),(23,-15),(52,-17),(32,-36),(51,36)]:
            with m.frame(s*x,0,z):
                for j in range(2):
                    m.solid(j*1.95,0,0,1.91,1.48,1.86,1)
                # Both square cover hulls fit one long, hinged wooden chest.
                m.crates.append((*m.at(.975,0,0),0,[3.82,1.48,1.83]))
        for x,z in [(31,4),(4,36),(49,32),(27,29),(49,-16),(34,-19)]:
            tree(m,s*x,0,z,1.16)
        for x,z,w in [(26,-1,8),(7,22,5),(5,-7,4),(37,22,5),(33,35,6),(22,-41,11)]:
            m.block(x*s,0,z,w,1.23,.87,SAND)
            m.box(x*s,1.23,z,w,.13,1,LIME,'stone')
    # Woven hangings over the market arcades and between the lantern posts.
    for s in SIDES:
        with m.frame(10.5*s,0,6,-s*pi/2):
            for j in range(3):
                u=(j-1)*.79
                m.face('tapestry',[(u-.39,.075,2.015),(u+.39,.075,2.015),
                                   (u+.39,.98,2.015),(u-.39,.98,2.015)],WHITE,
                       [(0,.72),(1,.72),(1,.29),(0,.29)])
            for k in SIDES:
                m.beam((k*3.45,2.3,2.3),(k*3.45,3.6,.99),.06,WOOD)
                m.beam((k*3.45,2.5,2.3),(k*2.31,3.51,2.3),.056,WOOD)
                m.column(k*3.45,3.77,2.3,.149,.32,GOLD,'trim',8,.048)
            for j in range(3):
                x=2.16*(j-1)
                m.column(x,2.47,1.96,.019,.94,DARK,'trim',5)
                m.column(x,2.19,1.96,.125,.29,(*AMBER,.21),'glow',8,.165)
                m.column(x,2.14,1.96,.072,.058,IRON,'trim',8,.142)
                for side in SIDES:
                    m.beam((x+side*.1,2.19,2.018),(x+side*.12,2.48,2.056),.014,DARK)
                m.column(x,2.48,1.96,.208,.17,GOLD,'trim',8,.044)
    m.manifest['zones']=[['Upper Keep',-37,37,-46,-20],['West Groves',-59,-37,-46,46],
                         ['East Groves',37,59,-46,46],['Market Square',-37,37,-20,21],['Lower Village',-37,37,21,46]]
    for name,x,y,z in [('West Orchard',-46,1.8,2),('Market Square',0,0,-1),('East Orchard',46,1.8,2),
                       ('Upper Keep',0,3.6,-28),('Lower Village',0,0,29)]:
        m.point(name,x,y,z)


def build_citadel(work,layout):
    m=Highlands(work,'citadelruins','Olive Citadel',(118,92),
        'Climb the old limestone fortress above a terraced olive market.',
        dict(dir=[.62,.59,.52],color=[1,.82,.55],intensity=4.16),
        dict(color=[.67,.67,.73],density=.0038))
    if layout: m.face=lambda *a,**k: None
    m.terrain()
    village(m)
    m.finish_map([[8,5,20],[0,5,-11]],[[43,77,76],[0,0,0]],layout)
    if not layout:
        artist_props(m)
        m.write_art()


if __name__=='__main__':
    work=Path.home()/'.cache/botbento-scratch/wave23a'
    work.mkdir(parents=True,exist_ok=True)
    os.environ.update(TMPDIR=str(work),BZ_SOURCE_CACHE=str(work))
    if '--citadel' not in sys.argv: build_frost(work,'--layout' in sys.argv)
    if '--frost' not in sys.argv: build_citadel(work,'--layout' in sys.argv)
