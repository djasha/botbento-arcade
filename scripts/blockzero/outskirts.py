"""Shared backdrop. Two eroded watersheds, an inhabited perimeter and port.
Build with the Blender 'outskirts' target. Nothing outside the fence collides.
"""
import os
import random
from math import cos, sin, pi, tau
import numpy as np
import glb
import layout as L

def watershed(writer, layer, material):
    # Continuous radial sections. The first shelf is cut into the toes of the
    # cliffs. Drainage channels cross the strata, broadening toward the wash.
    rng = np.random.default_rng(401 + layer)
    n = [576, 448][layer]
    t = np.arange(n) / n
    def noise(count):
        a = rng.uniform(-1, 1, count)
        return np.interp(t*count, np.arange(count+1), np.r_[a, a[0]])
    contour = sum(noise(7*2**k)*.51**k for k in range(6))
    spur = noise(24)*.58 + noise(57)*.29 + noise(104)*.17 + noise(313)*.064
    gulch = (1-np.abs(noise(43)))**3 + .43*(1-np.abs(noise(105)))**2
    # Interrupted scarps, a stepped shoulder, then the distant basin.
    rise = .49 + .35*contour + .63*noise(13) + .25*noise(39)
    plateau = np.clip(rise, .14, .94)
    plateau = .7*plateau + .3*np.floor(plateau*5)/5
    block = np.floor((noise(28)+1)*3)*.023
    cap = plateau + block + .07*noise(165) + .035*noise(330)
    if layer: cap = .77+contour*.27 + spur*.23 + .12*np.abs(noise(107)) + .04*noise(336)
    H, R = [(38,120),(88,250)][layer]
    rows = []
    section = [(0,-.39),(.055,-.33),(.12,-.245),(.17,-.16),(.24,-.085),(.32,-.035),
               (.35,-.012),(.44,.014),(.48,.026),(.5,.019),(.54,.026),(.57,.067),
               (.61,.087),(.68,.098),(.71,.093),(.75,.106),(.90,.123),(.935,.116),
               (.96,.119),(1,.134),(.993,.152),(.92,.21),(.63,.31),(-.3,.45)]
    for j,(v,f) in enumerate(section):
        bank = min(1.,v*3)
        flute = np.roll(gulch,round((1-v)*3))*.045
        r = R*(1+f+.15*spur+.05*contour+flute*bank+noise(253)*.009)
        y = H*(v*cap+noise(251)*.027*bank+.031*spur-.045*gulch)-3
        if layer:
            r = R*(.69+j*.036 + .08*spur + .014*noise(221))
            y = (v*cap + .053*noise(210)+.09*spur-.065*gulch)*H - 5
        angle = t*tau+.004*noise(230)
        rows.append(np.stack([np.cos(angle)*r,y,np.sin(angle)*r],axis=1))
    xyz = np.array(rows)
    # A central difference smooths within faces while retaining the discontinuity
    # between the nearly vertical headwall and the shoulder of the ridge.
    a = np.roll(xyz,-1,axis=1)-np.roll(xyz,1,axis=1)
    b = np.gradient(xyz,axis=0)
    norm = np.cross(a,b)
    norm /= np.maximum(1e-8,np.linalg.norm(norm,axis=2,keepdims=True))
    tris = []
    for j in range(len(section)-1):
        for i in range(n):
            q = j*n+i
            u = j*n+(i+1)%n
            tris.extend([(q,u,q+n),(u,u+n,q+n)])
    writer.mesh("ridge"+str(layer),xyz.reshape(-1,3),norm.reshape(-1,3),tris,[material]*len(tris),
                uv=np.zeros((xyz.shape[0]*n,2)))

slate, iron, rust, lamp, glass = (.19,.225,.24), (.35,.36,.35), (.63,.245,.105), (1,.84,.52), (.15,.235,.29)

def water(m,x,z,h):
    with m.at(x,z,0):
        for i in range(6):
            a,b = i*tau/6,(i+1)*tau/6
            m.tube([(3.3*cos(a),-1,3.3*sin(a)),(2.46*cos(a),h,2.46*sin(a))],.12,'paint',slate,6)
            for k in range(3):
                r = 3.27-k*.26
                m.tube([(r*cos(a),h*k/3,r*sin(a)),((r-.26)*cos(b),h*(k+1)/3,(r-.26)*sin(b))],.061,'paint',iron,5)
                m.tube([(r*cos(a),h*k/3,r*sin(a)),(r*cos(b),h*k/3,r*sin(b))],.08,'paint',iron,5)
        for y,r,ht,top,c in [(h-1,.81,2,3.68,slate),(h+1.67,3.68,3.34,3.68,L.CREAM),
                             (h+1.05,3.72,.68,3.72,rust),(h+3.55,3.72,.45,3.55,iron),
                             (h+4.14,3.55,.76,.55,slate),(h+4.58,.55,.24,.55,rust),
                             (h,3.99,.13,3.99,slate)]:
            m.cyl(0,y,0,r,ht,'y','paint',c,28,r2=top)
        for y in (h+.16,h+1.1):
            m.tube([(3.92*cos(i*tau/24),y,3.92*sin(i*tau/24)) for i in range(25)],.041,'paint',slate,5)
        for i in range(12):
            x,z = 3.92*cos(i*tau/12),3.92*sin(i*tau/12)
            m.box(x-.04,x+.04,h,h+1.16,z-.04,z+.04,'paint',slate)
        m.cyl(0,h/2,0,.35,h,'y','paint',iron,10)

def distribution(m,x,z,angle,n):
    with m.at(x,z,angle):
        for i in range(n):
            x = i*15
            m.cyl(x,4,0,.15,10,'y','paint',(.38,.27,.19),8,r2=.106)
            for y in (7.65,8.56):
                m.box(x-.11,x+.11,y,y+.11,-1.36,1.36,'paint',slate)
            for k in (-1.16,-.54,.54,1.16):
                y = 7.9 if abs(k)<1 else 8.82
                m.cyl(x,y-.12,k,.082,.26,'y','paint',iron,6)
                if i: m.tube([(x-15+15*t/9,y-.007*4*t*(9-t),k) for t in range(10)],.019,'paint',slate,4)
            if i%3==0:
                m.cyl(x,6.39,.51,.4,1.1,'y','paint',iron,12)
                m.cyl(x,6.96,.51,.43,.12,'y','paint',slate,12)

def district(m):
    rng = random.Random(938)
    for s in [-1,1]:
        distribution(m,-41,s*26,.045*s,7)
        for j in range(8):
            x = j*12.4-44
            if j in (2,4): continue
            h = rng.choice([4.1,5.2,6.4,7.4])
            with m.at(x,s*rng.uniform(33,44),pi if s>0 else 0):
                m.box(-5,5,-1,h,-4,4,'paint',rng.choice([(.71,.57,.44),(.57,.53,.44),(.46,.49,.49)]))
                m.box(-5.3,5.3,h,h+.27,-4.4,4.4,'paint',slate)
                m.box(-3,-.9,h+.28,h+1.35,.3,2.3,'paint',iron)
                for k in range(4):
                    y=h+.4+.2*k
                    m.box(-2.86,-1.06,y,y+.09,2.31,2.36,'paint',slate)
                for x in (-3.7,-1.24,1.24,3.7):
                    m.box(x-.76,x+.76,h-2.3,h-.62,4,4.08,'paint',glass)
                    m.box(x-.065,x+.065,h-2.3,h-.62,4.08,4.14,'paint',iron)
                    m.box(x-.89,x+.89,h-.72,h-.60,4,4.59,'paint',rust)
                    m.box(x-.85,x+.85,h-2.39,h-2.29,4,4.26,'paint',L.CREAM)
    water(m,-28,-39,12)
    water(m,49,18,17)

def harbour(m):
    for s in [-1,1]:
        for j in range(8):
            x,z = s*(18+j*5.7),s*(39+5*sin(j))
            h = 13+3*sin(1.4*j)
            m.cyl(x,h*.5-1,z,2.74,h+2,'y','paint',(.58,.56,.5),18)
            m.cyl(x,h+.6,z,2.82,1.2,'y','paint',iron,18,r2=.47)
            for y in (h-1,h-3,h-7): m.cyl(x,y,z,2.8,.18,'y','paint',rust,18)
            m.cyl(x+2.78,h/2,z,.145,h,'y','paint',slate,8)
        with m.at(33*s,-22*s,s*.7):
            for x in (-2,2):
                m.box(x-.18,x+.18,-1,23,-.25,.25,'paint',rust)
            for i in range(10):
                m.tube([(-2 if i%2 else 2,i*2.3,0),(2 if i%2 else -2,i*2.3+2.3,0)],.13,'paint',rust,5)
            for y in (22,24): m.box(-25,15,y,y+.26,-.31,.31,'paint',rust)
            for i in range(20):
                m.tube([(-25+2*i,22+2*(i%2),0),(-23+2*i,24-2*(i%2),0)],.1,'paint',rust,5)
            m.box(8,15,20.45,22,-1.1,1.1,'paint',slate)
            m.box(-4,-1,20.2,22,-1,1,'paint',glass)
            for x in (-18,-17.6): m.cyl(x,16.4,0,.041,11,'y','paint',slate,5)
            m.box(-18.5,-17.1,10.7,11.5,-.46,.46,'paint',rust)
    distribution(m,-34,31,.058,6)
    water(m,-6,-54,18)

def rooftop(m):
    # Layered crown, cooling plant, masonry spandrels, fluted glass curtain walls.
    for i in range(14):
        a = (i+.2)*tau/14
        r = 46+4*sin(i)
        h = 7+10*sin(2*i+.3)+5*cos(5*i)
        with m.at(r*cos(a),r*sin(a),-pi/2-a):
            m.box(-5,5,-36,h,-4,4,'paint',slate)
            for y in range(8):
                t = h-y*3.1
                m.box(-5.09,5.09,t-2.89,t-.25,-4.03,4.03,'paint',glass)
                m.box(-5.2,5.2,t-.28,t,-4.22,4.22,'paint',iron)
                for j in range(6):
                    if (i*7+y*31+j*17)%13<2:
                        m.box(-4.78+j*1.6,-3.22+j*1.6,t-2.5,t-.56,4.03,4.07,'paint',lamp)
            for j in range(7):
                x = j*1.6-4.8
                m.box(x-.066,x+.066,h-25,h+.38,4.06,4.22,'paint',slate)
            m.box(-4.94,4.94,h,h+.41,-4,4,'paint',iron)
            m.box(-3,2,h+.36,h+2.22,-2,2,'paint',slate)
            for k in range(5):
                m.box(-2.7,1.7,h+.56+k*.3,h+.71+k*.3,2,2.12,'paint',iron)
            if i%3: m.cyl(1,h+4,0,.087,5,'y','paint',iron,8)

def build(source, out, work, pack):
    import world
    os.makedirs(out,exist_ok=True)
    writer=glb.Writer()
    paths=[]
    for key,size,q in [('diff',1024,73),('nor',1024,70),('arm',512,55)]:
        path=work+'/cliff_side_'+key+'.webp'
        world.webp(world.read_image(source+'/tex/cliff_side_'+key+'.jpg'),path,q,[size,size])
        paths.append(path)
    mat = writer.material("cliff",*paths)
    for i in range(2): watershed(writer,i,mat)
    gray = writer.material("district")
    for name,create in [('testsite',district),('depot',harbour),('skydeck',rooftop)]:
        m=L.Map()
        create(m)
        mesh=world.Mesh()
        for p in m.prims: {'box':world.box,'tube':world.tube,'cyl':world.cyl}[p['kind']](mesh,p)
        writer.mesh(name,mesh.v,mesh.n,mesh.f,[gray]*len(mesh.f),color=mesh.c)
    writer.save(work+'/outskirts_raw.glb')
    pack(work+'/outskirts_raw.glb',out+'/outskirts.glb')
