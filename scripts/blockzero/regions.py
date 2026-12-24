"""Build the two large regions from the verified web pack, in metres, Y up.
Run python scripts/blockzero/regions.py WEB WORK (opencv, numpy, Pillow).
Build the corresponding cover and -detail atlases with dress.mjs.
"""
import json
import random
import subprocess
import sys
from math import cos, sin, pi
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
import glb

web, work = map(Path, sys.argv[1:])
out = Path(__file__).resolve().parents[2]/"public/blockzero/maps"
work.mkdir(exist_ok=True, parents=True)
cv2.setNumThreads(4)
stone = (.88, .77, .61)
iron = (.065, .082, .092)
ochre = (.91, .31, .035)
white = (.88, .86, .78)
light = (1, .54, .18, .44)
mats = {"sand":5, "cliff":5, "steel":2, "timber":1, "wall":3}


def begin(name, title, size, blurb, sky, sun, fog):
    global region, writer, batches, folder, rng
    rng = random.Random(515)
    writer, batches = glb.Writer(), {}
    folder = out/name
    folder.mkdir(exist_ok=True)
    region = dict(id=name, name=title, size=size, blurb=blurb, version=1,
                  sun=sun, haze=fog, exposure=1, uvScale=32, climb=10, minDrop=.7,
                  colliders=[], indoor=[], zones=[], hardpoints=[], props=[], detail=[],
                  files=dict(world="world.glb", sky="sky.webp", hdr="probe.hdr", shade="shade.webp"))
    Image.open(web/(sky+".webp")).resize((1024, 512), Image.Resampling.LANCZOS).save(folder/"sky.webp", quality=91)
    hdr = cv2.imread(str(web/(sky+".hdr")), cv2.IMREAD_UNCHANGED)
    cv2.imwrite(str(folder/"probe.hdr"), cv2.resize(hdr, (384,192), interpolation=cv2.INTER_AREA))
    material("stone", "brushed_concrete")
    material("sand", "gravelly_sand")
    material("cliff", "rock_face_03")
    material("steel", rough=.48, metal=.46)
    material("timber")
    material("glow")


def material(name, texture=None, **kw):
    paths = []
    if texture:
        for channel in ["color", "normal"]:
            path = work/(texture+"_"+channel+".webp")
            Image.open(web/"tex"/path.name).resize((640,640)).save(path, quality=76)
            paths.append(str(path))
    batches[name] = (writer.material(name,*paths,**kw), [], [], [], [], [])


def face(key, points, color, scale=3):
    _, verts, normals, faces, colors, tex = batches[key]
    pts = np.array(points, float)
    side = pts[1]-pts[0]
    u = side/np.linalg.norm(side)
    n = np.cross(u,pts[2]-pts[0])
    n /= np.linalg.norm(n)
    v = np.cross(u,n)
    faces.append(list(range(len(verts),len(verts)+len(pts))))
    offsets = [round(np.dot(pts.mean(axis=0),a)/scale) for a in (u,v)]
    for p in pts:
        verts.append(p)
        normals.append(n)
        tex.append([(np.dot(p,a)/scale-offset)/32+.5 for a,offset in zip((u,v),offsets)])
        colors.append((*color,1) if len(color)==3 else color)


def hull(x, y, z, w, h, d, mat, yaw=0, ramp=0):
    region["colliders"].append([x,y+h/2,z,w/2,h/2,d/2,yaw,ramp,mat])


def block(x,y,z,w,h,d,key="stone",color=white,solid=False):
    if solid:
        hull(x,y,z,w,h,d,mats.get(key,0))
    corners = [(x+i*w/2,y+j*h,z+k*d/2) for j in (0,1) for k in (-1,1) for i in (-1,1)]
    for idx in [(0,2,3,1),(4,5,7,6),(2,0,4,6),(1,3,7,5),(3,2,6,7),(0,1,5,4)]:
        face(key,[corners[i] for i in reversed(idx)],color,6 if key in ("cliff","sea") else 4.25)


def beam(a,b,r,color=iron):
    a,b = np.array(a),np.array(b)
    v = b-a
    v = v/np.linalg.norm(v)
    u = np.cross(v,(0,1,0) if abs(v[1])<.99 else (1,0,0))
    u *= r/np.linalg.norm(u)
    w = np.cross(v,u)
    for p,q in [(u,w),(w,-u),(-u,-w),(-w,u)]:
        face("steel",[a+p-q,a+p+q,b+p+q,b+p-q],color)


def ramp(x,y,z,length,h,width,yaw,key="stone"):
    hull(x,y,z,length,h,width,mats.get(key,0),yaw,1)
    def at(a,b,c):
        return (x+a*cos(yaw)+c*sin(yaw), y+b, z-a*sin(yaw)+c*cos(yaw))
    a,c = length/2,width/2
    for s in [-1,1]:
        edge = [at(-a,0,c*s),at(a,0,c*s),at(a,h,c*s)]
        face(key,edge[::s],stone)
        beam(at(-a,.04,s*c),at(a,h+.04,s*c),.055,ochre)
    face(key,[at(-a,0,c),at(a,h,c),at(a,h,-c),at(-a,0,-c)],white)
    for i in range(int(length*2)):
        f = i/(length*2)
        beam(at(-a+length*f,h*f+.009,-c),at(-a+length*f,h*f+.009,c),.014)


def prop(key,x,y,z,size,yaw=0,color=0xffffff,mat=2,footprint=None):
    # Collision-bearing props are loaded with the playfield. Scenery streams later.
    if mat is not None:
        hull(x,y,z,*(footprint or size),mat,yaw)
    region["props" if mat is not None else "detail"].append([key,x,y,z,yaw,size,color])


def point(name,x,y,z,r=3.5):
    region["hardpoints"].append(dict(id=str(len(region["hardpoints"])),name=name,p=[x,y,z],r=r))


def shade():
    """Soft shadows across three terrace heights packed in RGB, one texture lookup."""
    w,d = region["size"]
    step = 4 if region["id"]=="canyonoutpost" else 3
    region["terrace"] = step
    sx,sy,sz = region["sun"]["dir"]
    # Use the collision proxies so this also works on Low without a shadow pass.
    scale = 9
    layers = []
    for y in (0,step,2*step):
        contact = np.zeros((d*scale,w*scale),np.uint8)
        shadow = np.zeros_like(contact)
        for x,cy,z,a,b,c,yaw,ramp,mat in region["colliders"]:
            if cy+b < y+.09 or cy-b > y+12:
                continue
            corners,cast = [],[]
            for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]:
                u = x+a*i*cos(yaw)+c*j*sin(yaw)+w/2
                v = z-a*i*sin(yaw)+c*j*cos(yaw)+d/2
                corners.append((u*scale,v*scale))
                for height in [cy-b,cy+b*(i if ramp else 1)]:
                    r = max(0,height-y)/sy
                    cast.append(((u-sx*r)*scale,(v-sz*r)*scale))
            if cy-b < y+.18:
                cv2.fillConvexPoly(contact,np.int32(corners),255)
            cv2.fillConvexPoly(shadow,cv2.convexHull(np.int32(cast)),255)
        soft = cv2.GaussianBlur(contact,(0,0),.68*scale)
        direct = cv2.GaussianBlur(shadow,(0,0),.135*scale)
        layers.append(np.clip(255.-soft*.46-direct*.5,32,255).astype(np.uint8))
    Image.fromarray(np.stack(layers,axis=-1)).save(folder/"shade.webp",quality=93)


def finish(alpha,bravo,neutral,views):
    shade()
    region.update(spawns=dict(alpha=alpha,bravo=bravo,ffa=neutral+alpha+bravo),
                  cameras=dict(views=views,menu=views[0],overview=views[1]))
    def rounded(v):
        if isinstance(v,dict):
            return {k:rounded(a) for k,a in v.items()}
        if isinstance(v,(tuple,list)):
            return [rounded(a) for a in v]
        return round(v,6) if isinstance(v,float) else v
    (folder/"manifest.json").write_text(json.dumps(rounded(region),separators=(",",":"))+"\n")
    for key,(mat,v,n,f,c,t) in batches.items():
        if f:
            assert np.min(t)>=0 and np.max(t)<=1, key
            writer.mesh(key,v,n,f,[mat]*len(f),uv=t,color=c)
    tmp = work/(region["id"]+".glb")
    writer.save(tmp)
    subprocess.run(["gltf-transform","meshopt",tmp,folder/"world.glb","--level","high",
                    "--quantize-position","16","--quantize-texcoord","16"],check=True)


def watchtower(x,z,s):
    block(x,7.65,z,7,.35,7,"timber",(.44,.26,.13),True)
    block(x,10.92,z,7.6,.24,7.6,"steel",iron,True)
    block(x,11.16,z,7.65,.12,7.65,"steel",ochre,True)
    for a in (-3.12,3.12):
        for b in (-3.12,3.12):
            block(x+a,4,z+b,.28,7,.28,"steel",iron,True)
            block(x+a,4,z+b,.58,.56,.58,"stone",stone)
        beam((x+a,4.6,z-3.1),(x+a,7.8,z+3.1),.13)
        beam((x+a,4.6,z+3.1),(x+a,7.8,z-3.1),.13)
        block(x+a,8,z,.16,.82,6.25,"steel",iron,True)
        block(x+a,8.82,z,.2,.08,6.25,"steel",ochre)
    block(x,8,z+3.12*s,6.3,.84,.18,"steel",iron,True)
    ramp(x,4,z-8.5*s,10,4,3.8,-s*pi/2,"steel")
    for a in [-1.95,1.95]:
        beam((x+a,4.85,z-13.5*s),(x+a,8.85,z-3.5*s),.052,ochre)
        for i in range(6):
            beam((x+a,4+i*.8,z+(i*2-13.5)*s),(x+a,4.85+i*.8,z+(i*2-13.5)*s),.038)


def canyon():
    begin("canyonoutpost","Canyon Outpost",[96,54],"Twin lookouts, a steel crossing and low flank tunnels.",
          "sky_goegap",dict(dir=[.41,.69,.53],color=[1,.8,.59],intensity=4.6),
          dict(color=[.81,.66,.51],density=.0007))
    region["zones"] = [["Steel Span",-18,18,-4,4],["North Cut",-18,18,-27,-17],
                       ["South Cut",-18,18,17,27],["West Fort",-48,-18,-27,27],["East Fort",18,48,-27,27]]
    block(0,-1,0,104,1,62,"sand",stone,True)
    block(0,3.4,0,36,.6,8,"steel",(.24,.25,.24),True)
    for x in range(-17,18):
        block(x,4,0,.035,.012,8,"steel",iron)
        if x%4==0:
            block(x,4.015,0,1.96,.01,.11,"steel",white)
    for s in [-1,1]:
        block(33*s,0,0,30,4,54,"cliff",(.97,.62,.38),True)
        block(33*s,3.87,0,30,.13,54,"sand",stone)
        for i in [-1,1]:
            ramp(13*s,0,i*13,10,4,5,0 if s>0 else pi)
            prop("concrete_barrier",19.8*s,4,7*i,[3.8,1.13,.58],pi/2)
            for x in [6,14]:
                block(x*s,0,3*i,1.5,3.4,1.4,"stone",stone,True)
            block(15*s,0,3.6*i,2.3,7,1.12,"stone",stone,True)
            for j in [4.22,4.56,4.9]:
                block(15*s,j,3.6*i,2.34,.15,1.16,"steel",ochre if j!=4.56 else iron)
            block(15*s,6.86,3.6*i,2.6,.44,1.35,"steel",iron)
            block(15*s,7.3,3.6*i,1.8,.12,.76,"glow",light)
        # Parapets and triangulated bridge trusses, broken at the pylons.
        z = 3.84*s
        for x in [-9,-3,3,9]:
            block(x,4,z,5.94,.66,.32,"stone",stone,True)
            block(x,4.66,z,6,.09,.36,"steel",ochre)
            for i in [-1,1]:
                beam((x+3*i,3.3,z),(x,2.2,z),.12)
        for x in [-15,15]:
            beam((x,7,z),(0,4.78,z),.054)
            beam((x,7,z),(x*1.45,4.1,z),.054)
            for j in range(1,10):
                beam((x*j/10,4.69,z),(x*j/10,4.78+j*.222,z),.024)
        block(0,4.003,2.95*s,36,.01,.11,"steel",ochre)
        block(0,2.17,z,28,.2,.22,"steel",iron)
        for x in range(-12,13,6):
            beam((x,2.28,z),(x,3.46,z),.09)
        # Flanking galleries run beneath the rock, clear of the ramp approaches.
        for side in [-1,1]:
            block(0,0,21*s+side*3,22,3.4,1,"cliff",stone,True)
        block(0,3.4,21*s,22,2.1,7,"cliff",stone,True)
        region["indoor"].append([-11,0,21*s-2.5,11,3.4,21*s+2.5])
        for x in range(-10,11,4):
            block(x,3.17,21*s,.26,.23,5,"steel",iron,True)
            block(x,3.12,21*s,.16,.05,1.7,"glow",light)
            prop("rock_blocks",x,5.33,21*s,[5.7,1.3+rng.random()*2,6.4],rng.random()*.4,0xf6b483,None)
        for i in [-1,1]:
            for x in [-9,-3,3,9]:
                prop("rock_blocks",x,-.26,21*s+2.94*i,[7.5,5.56,1.22],0,0xe9ad79,None)
        watchtower(s*31,-s*9,-s)
        # Concrete through-bunkers, low rifle windows and a rear exit.
        x,z = s*29,s*15
        block(x,7.2,z,12,.46,8,"stone",stone,True)
        region["indoor"].append([x-6,4,z-4,x+6,7.2,z+4])
        for i in [-1,1]:
            block(x,4,z+i*3.8,12,1,.4,"stone",stone,True)
            block(x,6.32,z+i*3.8,12,.88,.4,"stone",stone,True)
            for j in [-1,1]:
                block(x+j*4.5,5,z+i*3.8,3,1.32,.4,"stone",stone,True)
                block(x+6*i,4,z+j*2.67,.52,3.2,2.66,"stone",stone,True)
            block(x+3*i,7.1,z,.25,.1,3,"glow",light)
        prop("military_wagon",s*25,4,-2*s,[6.1,2.24,2.8],s*pi/2)
        prop("sandbags",s*20.6,4,s*2.3,[4,1.08,2.2],pi/2,mat=6)
        prop("sandbags",s*6,0,s*7,[4,1.14,2.65],mat=6)
        for i in range(-4,5):
            prop("cliff_ledge",i*12,-1,s*(34+rng.random()*3),[20,8+rng.random()*11,12],pi if s>0 else 0,0xe49a70,None)
            prop("rock_blocks",i*11,3.5 if abs(i)>1 else -.3,s*29,[10,4,4],0,0xf5af75,None)
            prop("shrub",i*11,4 if abs(i)>1 else 0,s*26.6,[2.4,1.4,1.5],i,0xeac47a,None)
        for i in range(-3,4):
            prop("cliff_ledge",s*53,2,i*10,[15,7+2*(i%3),10],-s*pi/2,0xdf9967,None)
            prop("cliff_wall",s*56,-1,i*11,[19,12+rng.random()*14,14],-s*pi/2,0xf9b283,None)
    point("West Fort",-29,4,-15)
    point("Steel Span",0,4,0)
    point("East Fort",29,4,15)
    def team(s):
        return [[x*s,4,z*s,s*90] for x in (39,44) for z in (-20,-12,-4,4,12,20)]
    finish(team(-1),team(1),[[x,0,z,a] for x,a in [(-4,-90),(4,90)] for z in (-21,-12,0,12,21)],
           [[[-21,6.1,2],[11,5,0]],[[31,9.6,-9],[-13,4,1]]])


def house(x,y,z,floors,tint,trim):
    # The arcade stays open between alleys. Recess the shop windows behind it.
    w = 14
    block(x,y,z-1.1,w,3.3,5.8,"wall",tint,True)
    block(x,y+3.3,z,w,floors*3,8,"wall",tint,True)
    block(x,y+3.3+floors*3,z,14.5,.26,8.5,"stone",white,True)
    region["indoor"].append([x-7,y,z+1.8,x+7,y+3.3,z+4])
    for i in [-1,1]:
        block(x+i*6.55,y,z+3.6,.56,3.3,.56,"stone",white,True)
        for j in [-1,1]:
            for b in range(floors):
                block(x+i*7,y+4.1+3*b,z+j*2,.1,1.64,1.39,"steel",iron)
                block(x+i*7.08,y+3.94+3*b,z+j*2,.28,.16,1.8,"stone",white)
    for i in range(-3,4):
        a = x+1.73*i
        block(a,y+.18,z+1.83,1.57,2.31,.12,"steel",(.025,.07,.085))
        block(a,y+.3,z+1.91,1.35,1.9,.04,"glow",(.63,.26,.065,.17) if i%3 else (.04,.44,.52,.12))
        for j in [-.47,0,.47]:
            block(a+j,y+.26,z+1.96,.055,2.2,.08,"steel",iron)
        block(a,y+1.8,z+1.96,1.54,.09,.08,"steel",iron)
        block(a,y+2.57,z+2.75,1.73,.26,2,"timber",trim if i%2 else white)
    block(x,y+3.04,z+4.05,14,.38,.17,"steel",trim)
    block(x,y+3,z+4.16,12,.062,.038,"glow",light)
    for b in range(floors):
        h = y+3.3+3*b
        for i in [-5,-1.7,1.7,5]:
            block(x+i,h+.43,z+4,1.6,1.96,.17,"steel",white)
            block(x+i,h+.51,z+4.1,1.38,1.76,.1,"steel",(.027,.068,.093))
            block(x+i,h+.55,z+4.17,.058,1.8,.04,"steel",trim)
            block(x+i,h+1.77,z+4.17,1.42,.076,.04,"steel",trim)
            if abs(i)==5:
                prop("window_shutter",x+i-.98,h+.5,z+4.18,[.46,1.8,.14],0,0x598e92,None)
            block(x+i,h+.36,z+4.12,1.93,.13,.39,"stone",white)
        block(x,h+.1,z+4.42,6.9,.21,1.42,"stone",white,True)
        for i in range(-12,13):
            block(x+i*.28,h+.3,z+5.04,.041,.94,.04,"steel",iron)
        for a in [.37,1.21]:
            block(x,h+a,z+5.04,6.82,.06,.06,"steel",trim)
        for a in [-3.36,3.36]:
            block(x+a,h+1.21,z+4.6,.06,.06,1,"steel",iron)
        prop("ac_unit",x+3.17,h+1.75,z+4.04,[1.03,.75,.67],0,0xffffff,None)


def crane(x):
    for sx in [-1,1]:
        a = x+sx*9
        for b in [24,34]:
            block(a,0,b,1.2,1.4,1.36,"steel",iron,True)
            block(a,1.4,b,.72,13,.72,"steel",ochre,True)
            block(a,1.6,b,.74,.47,.74,"steel",white)
            beam((a,9,b),(a-sx*4,14,b),.23,ochre)
        for i in range(3):
            for b in [24,34]:
                beam((a,2+i*4,b),(a,6+i*4,58-b),.092,ochre)
        block(a,14,29,1.16,1,14,"steel",ochre)
    for z in [24,34]:
        block(x,14,z,22,1.35,1,"steel",ochre)
        block(x,15.36,z,22,.14,1.5,"steel",iron)
        for i in range(-10,11,2):
            block(x+i,15.45,z+.66,.065,.84,.065,"steel",white)
        block(x,16.23,z+.66,21,.06,.06,"steel",white)
    prop("overhead_crane",x,11.72,29,[18,5.8,7.5],mat=None)
    for a in [-2,2]:
        for b in [-1,1]:
            beam((x+a,14,29+b),(x+a,8.33,29+b),.037)
    block(x,8,29,5,.43,2.5,"steel",ochre,True)


def meridian():
    begin("coastalmeridian","Coastal Meridian",[112,74],"From the container port to the ridge above the old town.",
          "sky_drakensberg",dict(dir=[-.47,.72,.64],color=[1,.87,.73],intensity=4.5),
          dict(color=[.55,.72,.81],density=.0019))
    material("wall","beige_wall_001")
    material("road","asphalt_02")
    material("sea",rough=.24,metal=.27)
    region["zones"] = [["High Ridge Overlook",-56,56,-37,-26],["Hillside Town",-56,56,-26,-6],
                       ["Coastal Highway",-56,56,-6,10],["Harbor Dockyard",-56,56,10,37]]
    block(0,-1,0,112,1,74,"stone",(.69,.65,.59),True)
    block(0,-.06,2,112,.07,14,"road",(.43,.46,.51))
    block(0,0,-24.5,112,3,25,"stone",stone,True)
    block(0,3,-31.5,112,3,11,"cliff",stone,True)
    block(0,5.9,-31.5,112,.1,11,"sand",stone,True)
    # A single quad reaches beyond the sightline. The water shader supplies
    # ripples without extra maps or hundreds of individual foam strips.
    face("sea",[(-410,-.83,-410),(-410,-.83,540),(410,-.83,540),(410,-.83,-410)],(.013,.12,.16),32)
    # Freighter anchored past the breakwater.
    block(47,-.9,102,47,2.4,10,"steel",(.36,.055,.015))
    block(47,1.5,102,47,1.3,10,"steel",iron)
    block(63,2.8,102,6,5,8,"stone",white)
    block(63,6.4,102,6.3,.75,8.3,"steel",iron)
    block(63,7.8,102,.3,3,.3,"steel",white)
    for i in range(6):
        for j in range(1+i%2):
            block(27+i*5.4,2.8+j*2.1,102,5.2,2.06,7,"steel",[iron,ochre,(.05,.18,.21)][(i+j)%3])
    for z in [-4.8,1.85,2.15,8.8]:
        block(0,.015,z,112,.014,.11,"steel",ochre if z>1 and z<3 else white)
    for x in range(-54,56,6):
        for z in [-1.4,5.4,12,33]:
            block(x,.016,z,3,.02,.13,"stone",white if z<9 else ochre)
        block(x,-1,37.12,5.84,1.17,.28,"stone",stone)
        block(x,.16,37.15,4.75,.03,.34,"steel",ochre)
        block(x,.17,37.14,.29,.4,.33,"steel",iron)
    for x in [-49,-25,0,25,49]:
        ramp(x,0,-8,8,3,5,pi/2)
        ramp(x,3,-22,8,3,5,pi/2)
    for s in [-1,1]:
        for x in [12,37]:
            house(s*x,3,-18,2 if x==12 else 3,(.95,.81,.61) if s==1 else (.91,.62,.41),
                  (.014,.31,.31) if x==12 else (.7,.12,.04))
        house(37*s,6,-32,2,(.94,.86,.72),(.035,.21,.35))
        for x in [8,20,31,45]:
            for z in [-5.65,10.3]:
                prop("palm_date",s*x,0,z,[5.5,7.5+rng.random()*3,5.5],x,footprint=[.51,6,.51])
                prop("street_lamp",s*x+1.75,0,z,[.76,5,.48],pi if z>0 else 0,footprint=[.21,4,.21])
        for x,z in [(13,4.6),(40,-1.86)]:
            prop("sedan",s*x,0,2+(z-2)*s,[2.04,1.46,4.82],s*pi/2,0x383e4a)
        prop("cargo_truck",s*27,0,2-4*s,[2.8,3.25,7.4],s*pi/2)
        crane(s*26)
        for i,(x,z) in enumerate([(9,17),(25,17),(42,18),(8,26),(45,28),(22,30)]):
            for j in range(2 if i%3==0 else 1):
                prop("container_rusted",x*s,2.88*j,z,[9,2.88,3.45],pi if s>0 else 0,
                     [0xffb087,0x75dcf5,0xa7cbdc,0xf3d397][(i+j)%4])
        for i in range(5):
            prop("cliff_ledge",s*(8+13*i),-.2,-45,[24,12+rng.random()*14,14],0,0xa3b79c,None)
            prop("cliff_ledge",s*64,-3,25-14*i,[21,6+i*3,14],-s*pi/2,0x98ac9e,None)
        for x in range(5,55,8):
            prop("shrub",s*x,6,-36.8,[3.6,1.36,2.1],x,0x7ea659,None)
        for x in [7,18]:
            block(x*s,6,-28,5.5,.94,.6,"timber",(.32,.19,.085),True)
    point("West Market",-24,3,-16)
    point("Harbor Dockyard",0,0,23)
    point("East Market",24,3,-16)
    def team(s):
        return [[s*x,y,z,s*90] for x,y,z in [(53,0,-3),(49,0,1),(53,0,6),(48,0,9),
                (53,0,14),(49,0,16),(53,0,21),(48,0,23),(53,0,26),(52,0,30),(53,0,34),(52,6,-32)]]
    finish(team(-1),team(1),[[s*x,y,z,s*90] for s in [-1,1] for x,y,z in
           [(6,6,-33),(21,3,-16),(15,0,2),(12,0,22),(28,0,25),(39,0,34)]],
           [[[1,5,10],[24,6,29]],[[22,5,-6],[-5,7,-20]]])


canyon()
meridian()
