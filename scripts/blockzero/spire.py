"""Spire District. Run spire_paint.py, dress.mjs spiredistrict, then
blender -b -t 8 -P scripts/blockzero/spire.py -- WORK
Local coordinates use the game's +Y up convention throughout.
"""
import math
import sys
import json
import random
import subprocess
from pathlib import Path
from math import sin,cos,pi,tau

import bmesh
import bpy
import numpy as np
from mathutils import Vector, Matrix

sys.path.insert(0,str(Path(__file__).resolve().parent))
import glb

bpy.context.scene.cycles.device = "CPU"
work=Path(sys.argv[-1])
out=Path(__file__).resolve().parents[2]/"public/blockzero/maps/spiredistrict"
rng=random.Random(443)
writer=glb.Writer()
batches={}
materials={}
colliders=[]
indoors=[]
iron="iron"
brass="brass"
stone="limestone"
glow="glow"


def material(key,rough=.79,metal=0,texture=None,**kw):
    paths=[str(work/f"{texture}_{s}.webp") for s in ("color","normal","rough")] if texture else []
    materials[key]=writer.material(key,*paths,rough=rough,metal=metal,**kw)
    batches[key]=([],[],[],[],[])


material("brick",texture="brick")
material("pavers",texture="paver")
material(stone)
material(iron,.54,.56)
material("wood",.87)
material(brass,.31,.68)
material("enamel",.176,.71,extensions={"KHR_materials_clearcoat":{"clearcoatFactor":1,"clearcoatRoughnessFactor":.115}})
writer.j["extensionsUsed"].append("KHR_materials_clearcoat")
material("tint",.096,.58)
material("rubber",.85)
material(glow,.33)
for j in range(1,6):
    key="tower"+str(j)
    materials[key]=writer.material(key,str(work/f"spire{j}.webp"),rough=.32,metal=.38)
    batches[key]=([],[],[],[],[])

unit=Matrix.Identity(4)
base=unit
white=(.74,.73,.68)
trim=(.47,.375,.265)
black=(.037,.034,.034)
steel=(.27,.28,.31)
gold=(.93,.59,.27)
amber=(1,.42,.115,.42)


def face(mat,points,color,uv=None,normals=None):
    v,n,f,c,t=batches[mat]
    idx=len(v)
    pts=[base@Vector(p) for p in points]
    if normals is None:
        normal=(pts[1]-pts[0]).cross(pts[2]-pts[0]).normalized()
        ns=[normal]*len(pts)
    else:
        ns=[(base.to_3x3()@Vector(q)).normalized() for q in normals]
    v.extend([tuple(p) for p in pts])
    n.extend([tuple(q) for q in ns])
    c.extend([color if len(color)==4 else (*color,1)]*len(pts))
    t.extend(uv or [(0,0)]*len(pts))
    f.append(list(range(idx,idx+len(pts))))


def block(mat,x,y,z,w,h,d,color=white,tile=3):
    # Project in metres, independent of each facade's width.
    for axis in range(3):
        a,b=(axis+1)%3,(axis+2)%3
        for sign in (-1,1):
            points=[]
            tex=[]
            for u,v in [(-1,-1),(1,-1),(1,1),(-1,1)]:
                p=[0,0,0]
                p[axis]=sign
                p[a]=u*sign
                p[b]=v
                p=[i+j*k*.5 for i,j,k in zip((x,y,z),p,(w,h,d))]
                points.append(p)
                tex.append(((p[0] if axis else p[2])/tile/32+.5,-(p[2] if axis==1 else p[1])/tile/32+.5))
            face(mat,points,color,tex)


def hit(x,y,z,w,h,d,mat=0,a=0,kind=0):
    colliders.append([round(v,5) for v in (x,y,z,w/2,h/2,d/2,a,kind,mat)])


def bar(mat,a,b,r,color,n=6,end=None):
    a,b=Vector(a),Vector(b)
    u,v=(b-a).normalized(),Vector((1,0,0))
    if abs(u.dot(v))>.92: v=Vector((0,1,0))
    v=u.cross(v).normalized()
    w=u.cross(v)
    def vec(j): return v*cos(tau*j/n)+w*sin(tau*j/n)
    for j in range(n):
        k,l=vec(j),vec(j+1)
        face(mat,[a+r*k,a+r*l,b+(r if end is None else end)*l,b+(r if end is None else end)*k],color,normals=[k,l,l,k])
    if end!=0:
        face(mat,[b+(r if end is None else end)*vec(j) for j in range(n)],color)


def rounded(mat,x,y,z,w,h,d,r,color):
    bm=bmesh.new()
    bmesh.ops.create_cube(bm,size=1)
    bmesh.ops.scale(bm,vec=(w,h,d),verts=list(bm.verts))
    bmesh.ops.bevel(bm,geom=list(bm.edges),offset=r,segments=4,affect='EDGES',profile=.54)
    bm.normal_update()
    for f in bm.faces:
        face(mat,[v.co+Vector((x,y,z)) for v in f.verts],color,normals=[(.32*v.normal+.68*f.normal).normalized() for v in f.verts])
    bm.free()


def sedan(x,z,yaw):
    global base
    base=Matrix.Translation((x,0,z))@Matrix.Rotation(yaw,4,'Y')
    paint=(.013,.015,.02)
    chrome=(.77,.76,.74)
    dark=(.006,.007,.008)
    # Baked contact shading where the chassis blocks the skylight.
    block("pavers",0,.005,0,1.84,.01,4.35,(.099,.094,.09),3.14)
    # Crown the bonnet and slope the windscreen, roof and rear glass independently.
    rounded("enamel",0,.49,0,1.92,.57,4.68,.165,paint)
    rounded("enamel",0,.282,.018,1.954,.23,4.715,.087,paint)
    rounded("enamel",0,.742,.974,1.876,.178,2.46,.082,paint)
    rounded("enamel",0,.784,-1.786,1.86,.155,.88,.072,paint)
    rounded("enamel",0,1.32,-.29,1.485,.099,1.72,.049,paint)
    corners=[(-1.86,.789,.867),(-1.102,1.319,.726),(.541,1.319,.726),(1.249,.789,.88)]
    for s in (-1,1):
        edge=[Vector((w*s,h,l)) for l,h,w in corners]
        face("tint",edge if s==1 else edge[::-1],(.036,.053,.066))
        for i in range(3):
            bar("enamel",edge[i],edge[i+1],.039 if i!=1 else .028,paint,9)
        bar("enamel",(s*.872,.79,-.31),(s*.735,1.32,-.31),.044,paint)
        bar(brass,(s*.9,.779,-1.86),(s*.9,.779,1.28),.009,chrome)
        for dz in (-1.29,-.125):
            rounded(iron,s*.966,.683,dz,.028,.049,.198,.01,black)
        rounded("enamel",s*.982,.898,.91,.25,.108,.18,.046,paint)
        for zz in (-1.504,1.494):
            bar("rubber",(s*.785,.348,zz),(s*.994,.348,zz),.348,dark,36)
            bar(iron,(s*.992,.348,zz),(s*1.0,.348,zz),.266,chrome,36)
            bar("tint",(s*.999,.348,zz),(s*1.004,.348,zz),.237,dark,36)
            for j in range(24):
                a=j*tau/24
                for hand in (-1,1):
                    b=a+hand*.31
                    bar(brass,(s*1.012,.348+.066*cos(a),zz+.066*sin(a)),
                        (s*1.018,.348+.234*cos(b),zz+.234*sin(b)),.0082,chrome,4)
            bar(iron,(s*1.002,.348,zz),(s*1.025,.348,zz),.077,steel,16)
            bar(brass,(s*1.021,.348,zz),(s*1.031,.348,zz),.04,chrome,12)
            for j in range(18):
                def arch(k):return (s*.969,.349+.374*sin(k*pi/18),zz+.376*cos(k*pi/18))
                bar("enamel",arch(j),arch(j+1),.023,paint,5)
        rounded("tint",s*.66,.596,2.313,.545,.211,.071,.028,dark)
        for xo in (.525,.74):
            for rad,depth,mt,c in [(.098,2.354,iron,chrome),(.088,2.364,"tint",dark),(.075,2.371,glow,(1,.39,.061,.56)),(.052,2.379,glow,(1,.7,.25,.92))]:
                bar(mt,(s*xo,.594,depth-.01),(s*xo,.594,depth),rad,c,20)
        rounded(glow,s*.888,.585,2.324,.084,.139,.049,.019,(1,.165,.02,.52))
        rounded(iron,s*.203,.596,2.343,.382,.237,.063,.031,chrome)
        rounded("tint",s*.203,.596,2.378,.337,.206,.038,.018,dark)
        for i in range(9):
            block(iron,s*(.057+i*.036),.596,2.404,.011,.186,.022,steel)
        rounded(glow,s*.622,.632,-2.327,.47,.149,.04,.019,(.7,.012,.004,.34))
        bar("enamel",(s*.352,.83,1.187),(s*.285,.821,2.14),.01,paint)
    for k in (0,2):
        a,b=corners[k:k+2]
        face("tint",[(-a[2],a[1],a[0]),(-b[2],b[1],b[0]),(b[2],b[1],b[0]),(a[2],a[1],a[0])],(.036,.052,.064))
    rounded("rubber",0,.332,2.363,1.01,.098,.031,.014,dark)
    bar(brass,(0,.756,2.279),(0,.774,2.319),.042,chrome,4)
    base=unit
    hit(x,.391,z,1.94,.782,4.715,2,yaw)
    hit(x-.29*sin(yaw),1.055,z-.29*cos(yaw),1.55,.55,2.31,4,yaw)


def tower(x,z,w,h,j,hero=False):
    # Recessed glass alternating with projecting vertical fins.
    levels=[(1,.54),(.81,.72),(.64,.82),(.535,.91),(.425,.968),(.28,1)] if hero else [(1,.81),(.82,.96),(.67,1)]
    for scale,top in levels:
        width=w*scale
        block("tower"+str(j),x,h*top/2,z,width,h*top,width,(1,.86,.68),12)
        block(brass,x,h*top,z,width+.42,.57,width+.42,gold)
        if hero:
            for i in range(7):
                for side in (-1,1):
                    shift=(i/6-.5)*width
                    block(brass,x+shift,h*top/2,z+side*width/2,.36,h*top,.55,gold)
                    block(brass,x+side*width/2,h*top/2,z+shift,.55,h*top,.36,gold)
                    if i in (0,3,6): block(glow,x+shift,h*top/2,z+side*(width/2+.3),.106,h*top,.124,(1,.56,.2,.236))
    if hero:
        for i in range(13):
            a=tau*i/13
            bar(brass,(x+cos(a)*w*.2,h*.944,z+sin(a)*w*.2),(x,h*1.10,z),.165,gold)
        bar(brass,(x,h,z),(x,h*1.184,z),.632,gold,9,.028)
        bar(glow,(x,h*1.12,z),(x,h*1.184,z),.115,amber)


def apartments(s,center,index):
    start=9.8
    # A covered service walk passes under the central buildings.
    under=abs(center)<12
    low=3.68 if under else 0
    h=17.4+(.44 if index%2 else 0)
    brickColor=[(.94,.67,.52),(.72,.376,.28),(.97,.49,.31),(.82,.493,.37)][index%4]
    block("brick",s*12.8,(h+low)/2,center,6,h-low,11.98,brickColor,2.36)
    hit(s*12.8,(h+low)/2,center,6,h-low,11.98,3)
    if under:
        block("brick",s*14.6,1.9,center,.6,3.8,12,brickColor)
        hit(s*14.6,1.9,center,.6,3.8,12,3)
        indoors.append([min(s*9.8,s*14.6),0,center-6,max(s*9.8,s*14.6),3.68,center+6])
        block("wood",s*12.15,.045,center,4.46,.09,12,(.21,.131,.081))
        hit(s*12.15,.045,center,4.46,.09,12,1)
    def front(m,y,z,w,height,d,c,off=.0):
        block(m,s*(start-off),y,z,d,height,w,c)
    for y,sz,d in [(.24,.48,.36),(3.67,.3,.71),(4,.14,.57),(h-.42,.17,.43),(h,.44,1.12),(h+.26,.18,1.3)]:
        if under and y<1: continue
        front(stone,y,center,12,sz,d,trim)
    for dz in (-5.8,-2,2,5.8):
        z=center+dz
        front("brick",1.81,z,.49,3.62,.74,brickColor)
        hit(s*start,1.81,z,.49,3.62,.67,3)
        front(stone,.365,z,.695,.73,.82,trim)
        front(stone,2.9,z,.68,.19,.89,trim)
    for dz in (-3.95,0,3.95):
        z=center+dz
        if not under:
            front("tint",1.48,z,3.42,2.96,.16,(.08,.066,.052))
            for a in (-1.42,-.73,0,.73,1.42): front(iron,1.55,z+a,.067,3.1,.19,black)
            front(glow,2.64,z,2.8,.44,.184,(1,.43,.12,.136))
        for j in range(15):
            a=j*pi/14
            front(stone,2.405+.986*sin(a),z+1.716*cos(a),.39,.29,.33,trim,.15)
    for level in range(4):
        y=5.65+3.24*level
        for dz in (-4.48,-1.49,1.49,4.48):
            z=center+dz
            front(iron,y,z,1.78,2.434,.15,black)
            lit=rng.random()<.43
            if lit:
                front(glow,y,z,1.475,2.15,.075,(1,.39,.108,rng.uniform(.068,.25)),.117)
            else: front("tint",y,z,1.475,2.15,.075,(.085,.113,.142),.117)
            front(stone,y-1.22,z,2.01,.162,.386,trim,.173)
            for a in (-.776,0,.776): front(iron,y,z+a,.052,2.25,.072,black,.185)
            for a in (-.24,.624): front(iron,y+a,z,1.6,.067,.071,black,.185)
            for j in range(7):
                front(stone,y+1.171+.146*(1-((j-3)/3)**2),z+.262*(j-3),.254,.24,.27,trim,.12)
    front(iron,h/2,center+5.67,.112,h,.119,steel,.254)


def fire_escape(s):
    # Broad playable first landing with two opposite approach ramps.
    x=s*8.74
    block(iron,s*8.55,3.68,0,2.35,.24,10.1,black)
    hit(s*8.55,3.68,0,2.35,.24,10.1,2)
    for sign in (-1,1):
        hit(x,1.9,sign*8.25,3.2*2,3.8,1.83,2,sign*pi/2,1)
        for k in range(19):
            z=sign*(11.45-(k+.5)*6.4/19)
            block(iron,x,.2*k+.13,z,1.84,.14,.366,black)
        for a in (-.885,.885):
            for y in (.08,1.013):
                bar(iron,(x+a,y,sign*11.45),(x+a,y+3.8,sign*5.05),.045,black)
            for k in range(10):
                bar(iron,(x+a,.38*k,sign*(11.45-.64*k)),(x+a,1.04+.38*k,sign*(11.45-.64*k)),.023,black)
    # A second flight climbs along the wall. Keep a passing lane along the
    # rail and cut the opening in the upper floor for standing headroom.
    hit(s*9.01,5.42,0,5.6,3.24,1.36,2,s*pi/2,1)
    for k in range(18):
        z=s*(2.8-(k+.5)*5.6/18)
        block(iron,s*9.01,3.91+.18*k,z,1.36,.14,.33,black)
    for side in (-1,1):
        u=s*9.01+side*.66
        bar(iron,(u,4.81,s*2.8),(u,8.05,-s*2.8),.041,black)
        for j in range(10):
            z=s*(2.8-5.6*j/9)
            bar(iron,(u,3.8+.36*j,z),(u,4.81+.36*j,z),.024,black)
    block(iron,x,6.94,-s*3.9,1.92,.2,2.2,black)
    hit(x,6.94,-s*3.9,1.92,.2,2.2,2)
    for i in range(4):
        y=3.8+3.24*i
        if i>1: block(iron,x,y-.1,0,1.92,.2,10,black)
        for z in range(-5,6):
            if i==1 and z*s>-3: continue
            bar(iron,(x-.915*s,y-.07,z),(x+.905*s,y-1.3,z),.055,black)
        for h in (.12,1.04): block(iron,x-.936*s,y+h,0,.064,.071,10,black)
        for j in range(53): block(iron,x-.936*s,y+.55,j*.19-4.96,.033,1.02,.033,black)


def water(x,z):
    y=18
    for dx in (-1,1):
        for dz in (-1,1): bar(iron,(x+dx,y-.63,z+dz),(x+dx,y+2,z+dz),.112,black)
    bar("wood",(x,y+1.8,z),(x,y+5.34,z),1.97,(.28,.148,.069),24)
    for k in range(6): bar(iron,(x,y+2+.60*k,z),(x,y+2.071+.60*k,z),2.01,black,24)
    bar(iron,(x,y+5.36,z),(x,y+6.19,z),2.24,steel,24,0)


block("pavers",0,-.2,0,62,.4,132,(.65,.63,.61),3.14)
hit(0,-.2,0,30,.4,48)
for s in (-1,1):
    hit(0,1.65,s*24.22,30,3.3,.44,7)
    hit(15.2*s,1.65,0,.4,3.3,48,7)
    for z in (-18,-6,6,18): apartments(s,z,(z+18)//12+(s+1))
    for z in range(-24,24,2):
        block(stone,s*7.84,.061,z+1,3.74,.122,1.978,(.233,.215,.195))
        block(stone,s*5.94,.072,z+1,.18,.144,1.978,trim)
    hit(s*7.84,.061,0,3.74,.122,48)
    fire_escape(s)
    water(s*12,s*13)
    for z in (-16,15):
        block(stone,s*5.34,.294,z,1.52,.588,3.6,(.217,.183,.143))
        block("wood",s*5.34,.599,z,1.36,.045,3.45,(.097,.061,.026))
        hit(s*5.34,.311,z,1.52,.622,3.6,5)
    for z in (s*8,s*-3):
        block("wood",s*12.4,.741,z,1.5,1.482,1.7,(.316,.176,.095))
        hit(s*12.4,.741,z,1.5,1.482,1.7,1)
    for z in (s*20,s*9):
        block(stone,-s*2.66,.58,z,3.64,1.16,.64,(.32,.298,.254))
        hit(-s*2.66,.58,z,3.64,1.16,.64)
        block(glow,-s*2.66,.93,z,3.66,.093,.68,(1,.29,.067,.136))
    for z in (-25,25):
        for k in range(3):
            x=s*(10+12*k)
            block("brick",x,7,z+7*(1 if z>0 else -1),11,14,10,(.67,.315,.236))
            direction=1 if z>0 else -1
            front=z+2*direction
            for h in (.41,4.03,13.74,14.15):
                block(stone,x,h,z+7*direction,11.42,.21,10.46,trim)
            for j in range(4):
                for l in range(4):
                    u,v=x-3.6+2.4*j,2.7+3.05*l
                    block(iron,u,v,front,1.56,2.18,.21,black)
                    lit=(j*7+l*11+k*19+x)%7<3
                    block(glow if lit else "tint",u,v,front-.116*direction,1.36,1.97,.05,(1,.39,.11,.121) if lit else (.08,.092,.082))
                    block(stone,u,v-1.05,front,1.82,.16,.47,trim)
                    block(iron,u,v,front-.2*direction,.057,2.1,.05,black)
                    block(iron,u,v+.2,front-.2*direction,1.44,.074,.05,black)
    # Cantilevered pharmacy lightboxes facing traffic.
    for m,y,c,w in [(iron,3.71,black,.65),(glow,3.71,(.014,.77,.18,.615),.49),(glow,3.71,(.34,1,.41,.55),.25)]:
        d=.36 if m==iron else .4 if w>.3 else .42
        block(m,7.74*s,y,-s*6.35,1.71,w,d,c)
        block(m,7.74*s,y,-s*6.35,w,1.71,d,c)
    block(iron,s*8.92,4.68,-s*6.35,2.64,.105,.125,black)
    block(iron,s*7.74,4.48,-s*6.35,.117,.45,.129,black)

for z in (-19,-10,1,11,21):
    def chain(t):return (t*19.6-9.8,5.48+5*(t-.5)**2,z+1.67*t)
    for j in range(20):
        a,b=chain(j/20),chain((j+1)/20)
        bar(iron,a,b,.018,black,4)
        bar(glow,(a[0],a[1]-.16,a[2]),a,.067,(1,.54,.16,.84),7,.033)

sedan(.73,-.65,-.38)
sedan(-3.01,-12.51,.37)
sedan(3.05,12.6,pi+.24)
tower(-1,-91,18,65,1,True)
tower(3,-58,10,9,5)
tower(-4,57,14,15,4)
tower(13,93,20,81,3,True)
for i in range(36):
    a=tau*i/36
    if abs(sin(a))<.255: continue
    r=rng.uniform(61,112)
    tower(r*sin(a),r*cos(a),rng.uniform(11,20),rng.uniform(35,88),i%5+1,i in (7,20,28))

for key,(v,n,f,c,uv) in batches.items():
    writer.mesh(key,v,n,f,[materials[key]]*len(f),uv=uv,color=c)
raw=work/"spire.glb"
writer.save(raw)
subprocess.run(["gltf-transform","meshopt",raw,out/"world.glb","--level","high","--quantize-position","16","--quantize-texcoord","16"],check=True)
alpha=[[x,0,z,180] for z in (-22.6,-18.5) for x in (-4,-1,1,4)]
bravo=[[-x,0,-z,0] for x,_,z,_ in alpha]
manifest=dict(id="spiredistrict",name="Spire District",blurb="Fire escapes and brick arcades below the golden spires.",
    size=[30,48],bounds=[[-15,0,-24],[15,19,24]],spawns=dict(alpha=alpha,bravo=bravo,ffa=alpha+bravo+[[12,.1,4,90],[-12,.1,-4,-90]]),
    indoor=indoors,colliders=colliders,minDrop=.9,uvScale=32,
    hardpoints=[dict(name=name,p=[x,y,z],r=3.1) for name,x,y,z in [("Pharmacy",7,.13,-7),("Avenue",0,0,0),("Arcade",-11,.1,5)]],
    sun=dict(dir=[-.347,.55,-.94],color=[1,.632,.34],intensity=5.8),
    haze=dict(color=[.96,.66,.481],density=.0007),exposure=1.14,skyline=True,
    preview="preview.webp",files=dict(world="world.glb",sky="sky.webp",hdr="probe.hdr",navmesh="navmesh.json"),
    cameras=dict(menu=[[-3.2,1.22,6.14],[1.26,3.21,-1.23]],overview=[[2,9,16],[0,2,-1]]))
(out/"manifest.json").write_text(json.dumps(manifest,separators=(',',':'))+"\n")
