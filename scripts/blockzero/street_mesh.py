"""Street uniforms in the animation bind pose, in metres. Run after street_paint:
blender -b -t 8 -P scripts/blockzero/street_mesh.py -- SOURCE WORK
"""
import json
import sys
import subprocess
from math import pi, sin, cos, tau, copysign
from pathlib import Path

import bpy
bpy.context.scene.cycles.device = "CPU"
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import glb
from rocketbox_mesh import avatar, emit, reduce_mesh
from rocketbox_layout import CAST

src, work = map(Path, sys.argv[sys.argv.index("--")+1:])
out = Path(__file__).resolve().parents[2] / "public/blockzero/weapons"
moves = json.loads((out/"moves.json").read_text())
bind = np.array(moves["bind"])
writer = glb.Writer()
mat = writer.material("street", str(work/"street.webp"), str(work/"street_surface.webp"))
bones = np.eye(22)


def blend(a, b, t):
    return bones[a] + max(0,min(1,t))*(bones[b]-bones[a])


def spine(y):
    if y<1.02: return blend(0,1,(y-.95)/.07)
    if y<1.14: return blend(1,2,(y-1.02)/.12)
    return blend(2,3,(y-1.14)/.14)


def curve(rows,t):
    a = min(int(t*(len(rows)-1)),len(rows)-2)
    f = t*(len(rows)-1)-a
    return [x+(y-x)*f for x,y in zip(rows[a],rows[a+1])]


def grid(n,m,point,bone,paint,reverse=False):
    verts,uv,faces,w = [],[],[],[]
    for j in range(m+1):
        for i in range(n+1):
            u,t = i/n,j/m
            p = point(u,t)
            verts.append(p)
            w.append(bones[bone] if isinstance(bone,int) else bone(*p))
            if callable(paint):
                uv.append(paint(u,t))
            else:
                uv.append(((paint%8+.09+.82*u)/8,(14+paint//8+.08+.84*t)/16))
            if i*j:
                a = len(verts)-1
                faces.extend(((a-n-2,a-n-1,a),(a-n-2,a,a-1)))
    f = np.array(faces)
    if reverse: f = f[:,::-1]
    parts.append((np.array(verts),f,np.array(uv),np.array(w)))


def oval(x,y,z,w,h,d,bone,paint,n=12,m=6):
    def shape(u,t):
        r = sin(t*pi)
        return x+w*sin(u*tau)*r,y-h*cos(t*pi),z+d*cos(u*tau)*r
    grid(n,m,shape,bone,paint)


def hood():
    profile = [(1.471,.091,.083,-.02),(1.532,.109,.109,-.011),(1.565,.096,.124,.001),
               (1.598,.104,.128,.004),(1.65,.116,.132,.002),(1.698,.115,.13,-.002),
               (1.746,.108,.12,-.011),(1.791,.087,.095,-.018),(1.822,.05,.053,-.02),
               (1.835,.001,.001,-.02)]
    def surface(a,t,d=0):
        y,rx,rz,z = curve(profile,t)
        ridge = .0025*cos(a*11+19*t)*sin(9*t)**2 + .0016*sin(63*t+4*a)
        return (rx+d+ridge)*sin(a),y,z+(rz+d+ridge)*cos(a)
    def weight(x,y,z): return blend(3,5,(y-1.484)/.066)
    grid(44,27,lambda u,t:surface((u-.5)*tau,t),weight,lambda u,t:(.007+.986*u,.01+.98*t))
    for s in (-1,1):
        # Cutaway black mouth, sculpted paired upper and lower rows.
        def inside(u,t):
            a = u*1.28
            return surface(s*a,.202+.146*u*u+t*(.217-.133*u*u),.003)
        grid(17,7,inside,5,11,s<0)
        for upper in (False,True):
            for j in range(7):
                def tooth(u,t):
                    r = (1-t)**.79
                    f = (j+.5+.48*(u*2-1)*r-.32*t)/7
                    a = .031+1.23*f
                    root = .437+.02*f*f if upper else .188+.166*f*f
                    length = (.116-.067*f*f)*(.86+.23*sin(2.6*j+upper))
                    return surface(s*a,root+(-1 if upper else 1)*length*t,
                                   .005+.006*r*sin(pi*u)+.001*t)
                grid(4,3,tooth,5,8,(s<0)!=upper)
        for outer in (True,False):
            def eye(u,t):
                k=.484 if outer else .234
                a=.55+(u-.5)*k*2
                rim=sin(pi*u)**.72
                return surface(s*a,.506+.092*(a-.55)+(t-.5)*rim*(.145 if outer else .034),
                               (.006 if outer else .011)+.003*sin(t*pi)*rim)
            grid(11,4,eye,5,11 if outer else 9,s<0)
        # Stitched piping converges on the crown.
        grid(3,22,lambda u,t:surface(s*(.08+.024*u),t,.002+.001*sin(u*pi)),weight,0,s<0)
    grid(4,27,lambda u,t:surface((u-.5)*.103,t,.009+.001*sin(pi*u)),weight,6)
    for j in range(65):
        t = .016+j*.0145
        grid(2,1,lambda u,v:surface((u-.5)*.068,t+.008*v+.002*u,.011),weight,2)
    x,y,z=surface(0,.79,.015)
    oval(x,y,z,.009,.012,.005,5,2)
    oval(x,y-.017,z+.003,.005,.014,.002,5,2)
    oval(x,y-.019,z+.005,.002,.007,.001,5,0,8,4)


def jacket(fang):
    rows = [(.903,.153,.122,-.025),(.928,.181,.135,-.025),(.962,.175,.13,-.023),
            (.99,.194,.149,-.018),(1.04,.184,.137,-.014),(1.1,.165,.129,-.011),
            (1.2,.169,.137,-.012),(1.3,.19,.153,-.02),(1.397,.215,.148,-.034),
            (1.459,.213,.118,-.044),(1.49,.135,.099,-.043),(1.512,.085,.081,-.033)]
    def panel(a,t,offset=0):
        y,rx,rz,z=curve(rows,t)
        amp=(.4+sin(pi*t)**2)*(.003*sin(49*t+3*a)+.004*cos(68*t+5*sin(3*a)))+.0024*sin(11*a+9*t)
        return (rx+amp+offset)*sin(a),y,z+(rz+amp+offset)*cos(a)
    def wt(x,y,z): return spine(y)
    def opening(t): return .013 if fang else .27+.43*(1-t)**2+.16*sin(t*pi)
    if not fang:
        def shirt(u,t):
            x,y,z=panel((u-.5)*2.04,t,-.011)
            return x,y-.016+.059*(1-t)**4,z+.008*(1-t)**3
        grid(16,26,shirt,wt,1)
        grid(18,2,lambda u,t:panel((u-.5)*1.81,.926+.049*(u-.5)**2+.022*t,-.007),wt,15)
        if look == 6:
            grid(22,4,lambda u,t:(.072*sin(u*tau),1.445+.085*t,-.016+.08*cos(u*tau)),3,0)
        grid(22,3,lambda u,t:(.087*sin(u*tau),1.46+.019*t,-.017+.084*cos(u*tau)),3,15)
        for j in range(2):
            y,z=1.435-j*.054,.094+j*.017
            for rim in (True,False):
                r = .029 if rim else .026
                oval(.007+j*.008,y,z+(.0 if rim else .005),r*.85,r,.007,3,6 if rim else 4,16,6)
        oval(.03,1.41,.109,.002,.054,.002,3,2,8,4)
    for side in (-1,1):
        def edge(u,t):
            a=opening(t)
            return panel(side*(a+u*(pi-a)),t)
        grid(14,27,edge,wt,lambda u,t:(.5+side*(.002+.491*u),.461-.455*t),side<0)
        for j,paint in enumerate((0,2)):
            def tape(u,t):
                return panel(side*(opening(t)+(.004+.015*u if j else -.005+.068*u)),t,.005+j*.002)
            grid(2,28,tape,wt,paint,side<0)
        for j in range(33):
            t=.022+j*.0287
            grid(1,1,lambda u,v:panel(side*(opening(t)+.022*u),t+.011*v,.008),wt,5,side<0)
        grid(15,2,lambda u,t:edge(u,.018+.046*t),wt,14,side<0)
        grid(3,10,lambda u,t:panel(side*(.73+.48*t+.053*u),.32-.19*t,.005+.003*sin(u*pi)),wt,0,side>0)
    if fang:
        grid(24,5,lambda u,t:panel((u-.5)*tau,.89+.11*t,.017*sin(pi*t)),wt,0)
    else:
        grid(24,4,lambda u,t:panel(.39+u*(tau-.78),.92+.08*t,.009),wt,14)
    for s,b in ((1,7),(-1,15)):
        def arm(u,t):
            a=u*tau
            x,r=curve([(.097,.045),(.171,.078),(.219,.089),(.356,.072),(.433,.07),
                       (.498,.072),(.562,.064),(.634,.057),(.66,.045),(.667,.039)],t)
            r+=.008*sin(41*t+2*cos(3*a+6*t))+.006*cos(59*t+3*a)
            return s*x,1.442-sin(a)*r,-.065+cos(a)*r*1.08
        def wt_arm(x,y,z):
            if abs(x)<.2: return blend(3,b,(abs(x)-.10)/.10)
            return blend(b,b+1,(abs(x)-.416)/.104)
        grid(16,32,arm,wt_arm,lambda u,t:(.5+s*(.024+.45*u),.007+.445*t),s<0)
        def wrist(u,t):
            x,r=curve([(.623,.05),(.644,.05),(.671,.041),(.686,.041),(.69,.033),
                       (.723,.034),(.755,.028)],t)
            return s*x,1.44-r*sin(tau*u),-.068+r*cos(tau*u)
        grid(14,6,wrist,b+1,0,s<0)
        grid(14,3,lambda u,t: (s*(.688+t*.062),1.44-.034*sin(tau*u),-.068+.034*cos(tau*u)),b+1,13,s<0)
        if s==1:
            metal = 0 if look==7 else 3
            grid(22,4,lambda u,t:(.692+t*.031,1.44-.038*sin(tau*u),-.068+.038*cos(tau*u)),8,metal)
            oval(.708,1.478,-.068,.028,.01,.028,8,metal,16,6)
            oval(.708,1.485,-.068,.022,.005,.022,8,4)
            oval(.708,1.49,-.068,.001,.001,.018,8,5,6,3)


def trousers(jeans):
    grid(22,4,lambda u,t:(.17*sin(u*tau),.828+.132*t,-.019+.117*cos(u*tau)),0,lambda u,t:(u,.615-.07*t))
    for s,b in ((1,10),(-1,18)):
        def leg(u,t):
            a=(u-.5)*tau
            y,r,z=curve([(.102,.054,-.045),(.142,.068,-.041),(.215,.057,-.032),
                         (.369,.062,-.017),(.48,.072,.009),(.528,.072,.018),
                         (.607,.079,.009),(.745,.09,-.003),(.835,.095,-.016),(.93,.082,-.03)],t)
            r+=.004*sin(63*t+2*a)+.0034*sin(41*t+2*cos(3*a+t*7))
            return .089*s+r*sin(a),y,z+1.19*r*cos(a)
        def wt(x,y,z): return blend(b+1,b,(y-.46)/.136)
        grid(14,25,leg,wt,lambda u,t:(.01+.98*u,.861-.315*t))
        if not jeans:
            for flap in (0,1):
                def pocket(u,t):
                    a=s*(1.29+(u-.5)*1.56)
                    y=.632+.127*t if not flap else .723+.046*t-.016*sin(u*pi)
                    r=.095+.009*sin(t*pi)*sin(u*pi)+.009*flap
                    return s*.089+r*sin(a),y,1.15*r*cos(a)
                grid(8,3,pocket,b,12,s<0)
                oval(s*.199,.735,.024,.004,.008,.008,b,6,8,4)
        def shoe(u,t):
            a=u*tau
            h,w,d,z=curve([(.001,.057,.142,.024),(.019,.063,.147,.022),(.041,.063,.145,.022),
                           (.059,.059,.14,.023),(.076,.058,.132,.016),(.093,.055,.099,-.003),
                           (.132,.054,.077,-.025),(.159,.05,.065,-.029),(.167,.042,.056,-.029)],t)
            def rounder(x): return copysign(abs(x)**.69,x)
            return s*.089+w*rounder(sin(a)),h,z+d*rounder(cos(a))
        for start,end,k in [(0,.125,6),(.125,.25,1),(.25,.5,15),(.5,.875,5),(.875,1,15)]:
            grid(18,round(8*(end-start)),lambda u,t:shoe(u,start+t*(end-start)),b+2,k)
        oval(s*.089,.007,.026,.057,.006,.141,b+2,6)
        for j in range(5):
            oval(s*.089,.089+j*.012,.12-j*.019,.042,.004,.006,b+2,1,8,4)


for look in (5,6,7):
    parts, expression = [], {}
    jacket(look==5)
    trousers(look==5)
    if look==7:
        # Swept, tapered locks over the close crop.
        for i in range(51):
            a=i*2.4
            x=.063*sin(a)*(.58+.175*cos(i*7))
            z=.008+.069*cos(a)
            h=1.782-.018*(x/.063)**2-.023*(z/.078)**2
            def lock(u,t):
                r=(1-t)*.014
                return x+r*sin(tau*u)+.011*t,h+(.032+.006*sin(i*31))*t,z+r*cos(tau*u)+.021*sin(t*pi)-.009*t
            grid(5,3,lock,5,10 if i%3 else 0)
        CAST.append(("","Male_Adult_07"))
        v,f,uv,w = avatar(src,len(CAST)-1,True,bind,expression)
        # The source contains wisps on transparent cards. Keep only the opaque fade.
        keep = uv[:,:,1].mean(1)<1.25
        head=reduce_mesh(v,f[keep],uv[keep]*4-[0,4],w,4700)
        parts.append((head[0]*.001,head[1],head[2],head[3]))
    else:
        hood()
    # Map the two continuous charts to a quadrant of the resident atlas.
    offset = 0
    faces, verts, charts, weights = [],[],[],[]
    for v,f,uv,w in parts:
        head = (look==7 and v is parts[-1][0]) or (look!=7 and v[:,1].max()>1.81 and len(v)>1000)
        uv = np.clip(uv,.001,.999)*[.25,.5]+[(look-5)%2*.5+(0 if head else .25),(look-5)//2*.5]
        faces.append(f+offset)
        verts.append(v)
        weights.append(w)
        charts.append(uv[f])
        offset+=len(v)
    mesh = (np.vstack(verts)*1000,np.vstack(faces),np.vstack(charts),np.vstack(weights))
    for suffix,budget in (("",16000),("_far",2720)):
        v,f,uv,w=reduce_mesh(*mesh,budget)
        emit(writer,mat,moves,f"look{look}{suffix}",[(v*.001,f,uv,w)],expression)
raw = work/"street_raw.glb"
writer.save(raw)
subprocess.run(["gltf-transform","meshopt",raw,out/"street.glb","--level","high","--quantize-position","16","--quantize-texcoord","16","--quantize-normal","8"],check=True)
