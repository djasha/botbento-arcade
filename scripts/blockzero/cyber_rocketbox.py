"""Build the six 22-bone operators after cyber_rocketbox_paint.py.
blender -b -t 8 -P scripts/blockzero/cyber_rocketbox.py -- SOURCE WORK

All tailoring below is in millimetres in the shared moves.json T-pose.
"""
from math import sin, cos, pi, tau
from pathlib import Path
import json
import subprocess
import sys

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

bpy.context.scene.cycles.device = "CPU"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import glb
from rocketbox_mesh import avatar, CAST, cuff, emit, reduce_mesh, scarf
from cyber.wardrobe import OPERATORS, VANGUARD, ROOT, RECT

source, scratch, *args = sys.argv[sys.argv.index("--")+1:]
src, work = Path(source), Path(scratch)
pack = "vanguard" if "vanguard" in args else "cyber"
cast = VANGUARD if pack == "vanguard" else OPERATORS
out = ROOT / "weapons"
moves = json.loads((out / "moves.json").read_text())
bind = np.array(moves["bind"])
bones = np.eye(len(bind))


def chart(key, uv):
    x, y, w, h = RECT[key]
    return (np.clip(uv, .006, .994) * [w, h] + [x, y]) / 2048


def human(look, portrait, expression):
    # Reuse the field operators' calibration and hand cutoff. Female torsos
    # use the first two slots' +22 mm offset, male torsos the -38 mm offset.
    i = 0 if "Female" in cast[look][0] else 2
    CAST[i] = cast[look]
    v, f, uv, w = avatar(src, i, portrait, bind, expression)
    bpy.context.scene.cycles.device = "CPU"
    uv = uv * 4 - [0, i]
    if portrait:
        # The open-neck casual outfits include a wide piece of chest skin.
        # Gather it under the stand collar and retain the full jaw profile.
        taper = np.clip((1552-v[:,1])/45,0,1) if look in (8,10,14,15,19) else 0
        v[:,0] *= 1-.55*taper
        v[:,2] *= 1-.48*taper
        cards = uv[:, :, 1].mean(1) > 1
        if look not in (8,10,14,17,19):
            f, uv = f[~cards], uv[~cards]
        else:
            # Sweep the longer side away from the raised collar.
            hair = np.unique(f[cards])
            sweep = np.clip((v[hair, 1]-1755)/75, 0, 1)
            v[hair, 0] += sweep * {8:30,10:-9}.get(look, 0)
            if look == 8:
                v[hair, 1] -= sweep*9
            uv[cards] = chart("scarf", uv[cards]-1)
            uv[~cards] = chart("head", uv[~cards])
            return v, f, uv, w
        return v, f, chart("head", uv), w

    # Keep the clothing and webbing, exclude props, sidearms and knives.
    u, t = uv.mean(1).T
    keep = ((t < 1) | ((u < 1) & (t < 1.5))) & (v[f,1].mean(1)>145)
    f, uv = f[keep], uv[keep]
    equipment = uv[:, :, 1].mean(1) >= 1
    uv[equipment] = chart("equipment", (uv[equipment]-[0,1])*[1,2])
    uv[~equipment] = chart("body", uv[~equipment]-[1,0])
    # Ease the sleeves of lighter jackets over a thermal lining.
    if look in (8,9,10,14,15,17,18,19):
        arm = np.clip((abs(v[:,0])-190)/65, 0,1)*np.clip((680-abs(v[:,0]))/85, 0,1)
        v[:,1:] += (v[:,1:] - [1443,-68]) * arm[:,None] * (.20 if look==8 else .10)
    # Tuck the trouser opening inside the combat boot shaft.
    for side in (-1, 1):
        pts = np.where((side*v[:,0]>0) & (v[:,1]<248))[0]
        delta = v[pts, ::2]-[side*89,-37]
        length = np.maximum(np.linalg.norm(delta, axis=1), 1)
        v[pts,::2] -= delta * (np.clip((245-v[pts,1])/38,0,1)*np.clip(1-52/length,0,1))[:,None]
    return v, f, uv, w


def blend(a, b, t):
    return bones[a] + max(0,min(1,t))*(bones[b]-bones[a])


def spine(x, y, z):
    if y < 1020: return blend(0, 1, (y-940)/80)
    if y < 1140: return blend(1, 2, (y-1020)/120)
    return blend(2, 3, (y-1140)/140)


def grid(cols, rows, key, point, weight, flip=False):
    points, faces, uv, skin = [], [], [], []
    for j in range(rows+1):
        for i in range(cols+1):
            u, t = i/cols, j/rows
            p = point(u,t)
            points.append(p)
            uv.append((.035+.93*u, .965-.93*t))
            skin.append(weight(*p) if callable(weight) else bones[weight])
            if i and j:
                d = len(points)-1
                a = d-cols-2
                faces.extend(((a,a+1,d),(a,d,d-1)))
    f = np.array(faces)
    parts.append((np.array(points), f[:, ::-1] if flip else f, chart(key, np.array(uv))[f[:, ::-1] if flip else f], np.array(skin)))


def patch(x,y,z,w,h,d,key,bone,turn=0,bank=0):
    """Milled corners, bevel and a flat inlaid front."""
    r = min(w*.22, h*.22, 6)
    edge = [(w/2,-h/2+r),(w/2,h/2-r),(w/2-r,h/2),(-w/2+r,h/2),
            (-w/2,h/2-r),(-w/2,-h/2+r),(-w/2+r,-h/2),(w/2-r,-h/2)]
    def local(a,b,c):
        a,b = a*cos(bank)-b*sin(bank), a*sin(bank)+b*cos(bank)
        return x+cos(turn)*a+sin(turn)*c, y+b, z+cos(turn)*c-sin(turn)*a
    def bezel(u,t):
        a,b = edge[round(8*u)%8]
        f,c = [(.001,-.5),(1,-.47),(1,.28),(.9,.49),(.001,.5)][round(t*4)]
        return local(a*f,b*f,c*d)
    grid(8,4,key,bezel,bone)


def collar(look):
    # Rolled, cut-away collar with a recessed strip on its inward face.
    high = {8:1595, 9:1578, 10:1552, 11:1547, 13:1569, 14:1588, 15:1568, 16:1546, 17:1573, 18:1556, 19:1623}[look]
    width = {8:119, 9:117, 10:98, 11:117, 13:105, 14:104, 15:118, 16:125, 17:108, 18:121, 19:127}[look]
    gap = {8:.49, 9:.24, 10:.44, 11:.27, 13:.39, 14:.38, 15:.2, 16:.26, 17:.39, 18:.43, 19:.32}[look]
    def shape(u,t,inside=0):
        a = gap+u*(tau-2*gap)
        front = max(0,cos(a))
        h = 1392 + t*(high-1392-57*front**3) + 5*sin(2*a+1.1)
        r = width + 19*t**3 + 3*sin(6*a+2*t) + inside
        r *= min(1,.51+1.72*t)
        return r*sin(a), h, -19+(r+18)*cos(a)
    def wt(x,y,z):
        return blend(3,4,(y-1450)/145)
    grid(38,10,"leather",shape,wt)
    grid(38,6,"rubber",lambda u,t:shape(u,t,-14),wt,True)
    grid(38,4,"paint" if look==17 else "strap",lambda u,t:shape(u,1+.016*sin(t*pi),-14*t),wt)
    for k in (.42,.94):
        grid(38,2,"paint" if look==17 and k>.9 else "rubber",lambda u,t:shape(u,k+.037*t,1+sin(pi*t)),wt)
    for side in (0,1):
        grid(4,8,"strap",lambda u,t:shape(side,t,-14*u),wt,side==0)
        grid(2,7,"rubber",lambda u,t:shape(abs(side-.012*u),.24+.76*t,2),wt,side==1)
        for j in range(3):
            def light(u,t):
                a = (.005+.078*j+.072*u)
                return shape(1-a if side else a, .855+.038*t, -15.5)
            grid(6,1,"led" if look!=11 else "paint",light,wt,side==0)
        # Flush inset at the cut edge of the stand collar.
        grid(1,5,"led" if look in (8,10,14,17) else "steel",
             lambda u,t:shape(side,.60+.36*t,-5-3*u),wt,side==0)
        if look in (8,10,14,17):
            grid(1,10,"led",lambda u,t:shape(abs(side-.006-.004*u),.46+.48*t,4.2),wt,side==1)
        for j in range(4):
            grid(1,2,"seam",lambda u,t:shape(abs(side-.02-.019*u),.57+j*.053+.019*t,2),wt,side==1)
    # Ribbed inner seal bridges the separate Rocketbox neck and body.
    # Allow extra ease over the wider male necks as the head turns.
    ease = 12 if look in (9,11,15,16,18) else 0
    def seal(u,t):
        a = u*tau
        r = 67+11*sin(pi*t)-6*t+ease*t*t+1.6*sin(46*t+2*cos(3*a))
        return r*sin(a), 1300+221*t, -13+(r+17+5*sin(pi*t))*cos(a)
    grid(28,20,"rubber",seal,wt)
    edge = 68+ease
    grid(28,3,"strap",lambda u,t:(edge*sin(u*tau),1506+17*t,-13+(edge+16)*cos(u*tau)),wt)
    grid(28,3,"rubber",lambda u,t:((edge-22*t)*sin(u*tau),1523+4*sin(t*pi),-13+(edge+16-25*t)*cos(u*tau)),wt)


def harness(look, body):
    v, f, _, w = body
    surface = BVHTree.FromPolygons(v,f,all_triangles=True)

    def garment(x,y,z):
        # Match the underlying shoulder's blend at the actual attachment,
        # including the clavicle motion when the arms raise the rifle.
        hit, _, index, _ = surface.find_nearest((x,y,z))
        ids = f[index]
        distance = np.linalg.norm(v[ids] - np.asarray(hit), axis=1)
        blend = 1/np.maximum(1,distance**2)
        return (blend/blend.sum()) @ w[ids]

    def front(x,y,side=1):
        p = surface.ray_cast((x,y,side*355),(0,0,-side),360)[0]
        return p.z if p else 82*side
    # Fit the webbing against the actual zipped garment on both sides.
    for side in (-1,1):
        for back in ((False, True) if look in (8, 9, 10, 14, 15, 17, 18, 19) else (False,)):
            def strap(u,t):
                y = 1000+428*t
                offset = (105-38*sin(pi*t)+13*t) if look == 10 else (87+30*t-23*sin(t*pi))
                x = side*offset + (u-.5)*(33 if look==10 else 46)
                z = front(x,y,-1 if back else 1)
                sink = max(0,1-t*15,t*13-12)*48
                return x,y,z+(-1 if back else 1)*(8+4*sin(u*pi)-sink)
            grid(5,23,"strap",strap,garment,back)
        x,y,z = side*(91 if look==10 else 107),1375,front(side*(91 if look==10 else 107),1375)
        patch(x,y,z+7,51,44,17,"plate",3,side*.24, -side*.16)
        for off in (-10,10):
            patch(x,y+off,z+17,39,5,4,"rubber",3,side*.24,-side*.16)
        if look in (12,16):
            grid(16,4,"tatreez",lambda u,t: (side*108+32*(.5-t), 1150+195*u,
                front(side*108+32*(.5-t),1150+195*u)+15),garment)
        if look == 16:
            def badge(u,t):
                x,y = side*139+47*(u-.5), 1320+98*t
                return x,y,front(x,y)+21
            grid(6,14,"tatreez",badge,garment)
    if look in (11,16):
        def panel(u,t):
            x=(u-.5)*(272-65*max(0,(t-.77)/.23))
            return x,1140+t*239,177-25*(x/136)**2-30*(t-.4)**2
        grid(14,10,"plate",panel,spine)
        for i in range(3):
            for j in range(4):
                x = (j-1.5)*53
                patch(x,1170+i*40,174-25*(x/136)**2,49,23,13,"strap",spine,x*.0025)
        patch(0,1350,169,131,32,15,"rubber",3)
        for j in range(6):
            patch((j-2.5)*17,1350,177,8,17,4,"paint",3,0,-.43)
    elif look in (15,17):
        # Three separately buckled pouches and a raised trauma panel.
        for x in (-84,0,84):
            z = front(x,1220)
            patch(x,1215,z+21,80,130,56,"strap",spine,x*.002)
            patch(x,1252,z+52,73,36,12,"paint" if look==17 else "rubber",spine,x*.002)
            patch(x,1229,z+60,22,28,9,"plate",spine,x*.002)
        z=front(0,1346)
        patch(0,1346,z+12,117,80,36,"plate",3)
        if look == 17:
            patch(0,1346,z+32,91,65,6,"paint",3)
            for angle in (-.78,.78):
                patch(0,1346,z+36,50,9,4,"steel",3,0,angle)
            patch(0,1346,z+38,9,55,4,"steel",3)
            for i in range(3):
                patch(-89+i*14,1317,front(-88,1317)+25,11,57,13,"steel",3)
                patch(-89+i*14,1340,front(-88,1317)+29,10,13,14,"paint",3)
        else:
            for j in range(3):
                patch(0,1326+j*20,z+29,104,14,9,"rubber",3)
    else:
        def zipline(u,t):
            x = (u-.5)*13
            y = 950+t*443
            return x,y,front(x,y)+5-16*max(0,t*12-11,1-t*20)
        grid(2,25,"rubber",zipline,spine)
        for j in range(31):
            x,y,z=zipline(.5,.03+.03*j)
            grid(1,1,"steel",lambda a,b:(x-3+6*a,y+b*3,z+2),spine)


def armature(look, surface):
    for side, bone in [(1,7),(-1,15)]:
        def ring(start,end,radius,key,joint,segments=18,cut=0):
            def band(u,t):
                a = cut+u*(tau-2*cut)
                x = start+(end-start)*t
                r = radius+min(0,(min(t,1-t)-.22)*29)
                return side*x,1443-r*sin(a),-68+r*cos(a)
            grid(segments,4,key,band,joint,side<0)
        # Seat the segmented plates on the sleeve surface, rolling both ends
        # under the fabric instead of leaving an open cylindrical cross-section.
        if look in (9,11,13,15,16,17,18,19) and (side==1 or look in (11,16,18)):
            for i in range(3 if look in (11,16,18) else 2):
                def plate(u,t):
                    a = -3.13+u*3.31
                    x = 196+47*i+65*t-13*sin(pi*u)
                    ray = np.array([0,-sin(a),cos(a)])
                    center = np.array([side*x,1444,-68])
                    hit = surface.ray_cast(center+ray*120,-ray,103)[0]
                    r = np.clip(np.linalg.norm(np.array(hit)-center) if hit else 62,46,95)
                    edge = min(u,1-u,t,1-t)
                    return center+ray*(r+12-24*max(0,1-9*edge))
                grid(16,7,"plate" if i==0 else "leather",plate,bone,side<0)
            if look == 16:
                # Embroidered insert on each pauldron, following the rolled sleeve.
                i = 1
                def embroidery(u,t):
                    p = plate(.09+.25*t, .85-.65*u)
                    radial = p[1:]-[1444,-68]
                    p[1:] += radial * .075
                    return p
                grid(12,6,"tatreez",embroidery,bone,side<0)
            if look == 17:
                ring(294,328,75,"paint",bone)
        metal = side==1 and look in (9,10,13,14,18,19)
        ring(620,702,46,"rubber",bone+1)
        if metal or look==11:
            for i in range(3):
                ring(500+54*i,560+54*i,68-i*5,"plate",bone+1,20)
                ring(535+54*i,542+54*i,70-i*5,"steel",bone+1)
            patch(side*600,1498,-67,124,45,24,"plate",bone+1,0,0)
            if look==10:
                patch(side*610,1455,-9,99,48,14,"optic",bone+1)
                for k in range(4):
                    patch(side*(582+15*k),1450,-1,8,13+k*2,3,"led",bone+1)
        else:
            ring(649,676,47,"strap",bone+1)
        v,f,uv,w = cuff(0,bind,bone+2,False)
        parts.append((v*1000,f,chart("rubber",uv*8-[0,3])[f],w))
        boot(side,bone+4)


def boot(side,shin):
    # (height, half width, half length, centre z). The vamp bends at
    # the ankle, independently of the rolled cuff and trouser above it.
    rows=[(1,52,139,29),(6,62,151,26),(20,62,151,26),(26,60,148,26),
          (38,61,149,24),(53,60,143,20),(68,56,132,14),(82,55,107,-3),
          (117,55,82,-24),(150,56,75,-33),(182,59,71,-37),(207,61,72,-37),
          (211,64,75,-37),(224,65,74,-37),(230,57,69,-37),(218,42,54,-37)]
    def wt(x,y,z):
        return blend(shin+1,shin,(y-78)/65)
    for start,end,key in [(0,3,"rubber"),(3,4,"seam"),(4,11,"leather"),(11,15,"rubber")]:
        def leather(u,t):
            a=(u-.5)*tau
            y,w,d,z=rows[round(start+t*(end-start))]
            return side*89+w*np.sign(sin(a))*abs(sin(a))**.79,y,z+d*np.sign(cos(a))*abs(cos(a))**.79
        grid(18,end-start,key,leather,wt)
    for j in range(6):
        y=100+17*j
        for s in (-1,1):
            def lace(u,t):
                x=50*(u-.5)
                h=y+15*s*(u-.5)+5*t
                z=np.interp(h,[85,117,150,182,207],[104,58,42,34,35])+4-4*(x/25)**2
                return side*89+x,h,z
            grid(4,2,"seam",lace,wt)


def portrait(look, surface):
    def depth(x,y):
        hit = surface.ray_cast((x,y,260),(0,0,-1),264)[0]
        return hit.z if hit else 56
    def seam(path, width, key):
        for (x0,y0),(x1,y1) in zip(path,path[1:]):
            length = max(1, np.hypot(y1-y0,x1-x0))
            def line(u,t):
                x = x0+t*(x1-x0)+(u-.5)*width*(y1-y0)/length
                y = y0+t*(y1-y0)-(u-.5)*width*(x1-x0)/length
                return x,y,depth(x,y)+(1.3 if key=="steel" else .8)
            grid(2,5,key,line,5)
    if look in VANGUARD:
        specialist(look)
        if look == 18:
            scar=[(59,1729),(51,1706),(57,1681),(48,1658),(46,1642),(31,1621)]
            seam(scar,3.1,"vent")
            seam(scar[2:5],1.4,"steel")
            seam([(48,1657),(40,1651)],2.2,"led")
        return
    side = 1 if look in (8,10,13) else -1
    if look in (8,10,13):
        path = [(side*x,y) for x,y in [(19,1675),(36,1669),(48,1671),(61,1684),(66,1705)]]
        if look == 10:
            path = [(-x,y) for x,y in [(57,1698),(52,1676),(40,1663),(40,1643),(27,1630)]]
        seam(path,2.2,"vent")
        seam(path[1:4],.95,"steel")
        if look == 8:
            seam([(side*48,1671),(side*54,1654),(side*54,1642)],1.45,"seam")
    if look == 9:
        path=[(-60,1701),(-48,1713),(-32,1716),(-26,1713)]
        seam(path,6,"plate")
        seam(path[1:3],2.1,"led")
    if look in (11,13):
        # Ballistic temples sit just above the ears, with a narrow comm unit.
        for s in ([-1,1] if look==11 else [1]):
            patch(s*82,1660,19,47,65,27,"rubber",5,s*1.55)
            patch(s*97,1662,19,33,51,9,"plate",5,s*1.55)
            for i in range(4):
                patch(s*102,1652+i*6,19,22,3,3,"vent",5,s*1.55)
            patch(s*79,1693,55,90,10,11,"rubber",5,s*1.42)
        if look == 13:
            for rim in (True,False):
                def optic(u,t):
                    x = (6+65*u) if rim else (10+57*u)
                    y = 1692 + (t-.5)*(38 if rim else 28)*(1-.38*abs(2*u-1)**4)
                    return x,y,143-.0068*x*x+(0 if rim else 2.5)
                grid(14,4,"rubber" if rim else "optic",optic,5)
            patch(65,1691,116,17,7,6,"led",5,.72)



def specialist(look):
    # Earpieces, the rubber seal, metal housing and recessed speaker.
    for side in ((1, -1) if look in (15,16) else (1,)):
        turn = side*1.4
        x = {14:80,15:96,16:86,17:84,18:86,19:101}[look]
        patch(side*x,1664,32,58,77,24,"rubber",5,turn)
        patch(side*(x+13),1664,32,45,65,13,"plate",5,turn)
        for j in range(4):
            patch(side*(x+21),1651+j*7,32,29,4,4,"vent",5,turn)
        patch(side*(x+19),1686,33,24,5,6,"led",5,turn)
        if look in (14,15,16,19):
            patch(side*(x-4),1691,75,92,12,14,"rubber",5,turn)
            patch(side*(x+2),1692,79,64,4,6,"led" if look==14 else "plate",5,turn)
        if look == 14:
            patch(76,1687,110,43,24,12,"optic",5,1.16)
            patch(69,1688,129,16,6,8,"led",5,.55)
        if look == 16 and side==1:
            patch(96,1626,80,122,9,8,"plate",5,1.64,-.21)
            patch(71,1615,147,65,8,9,"rubber",5,.44)
            patch(40,1615,161,28,17,15,"vent",5,.15)

    if look in (15,19):
        # Stacked optical barrels with a recessed front element.
        for side in ((1,-1) if look==15 else (1,)):
            x, y, z = side*(34 if look==15 else 41), 1762 if look==15 else 1689, 118 if look==15 else 123
            patch(side*61,y,116,52,16,12,"plate",5,side*.52)
            for depth, radius, key in [(0,24,"rubber"),(14,23,"plate"),(23,22,"vent"),(29,20,"steel"),(31,16,"optic")]:
                def optic(u,t):
                    a = u*tau
                    r = radius*([.001,1,1,.91,.001][round(t*4)])
                    return x+r*cos(a),y+r*sin(a),z+depth+[-5,-5,3,5,5][round(t*4)]
                grid(16,4,key,optic,5)
            patch(x+side*6,y+5,z+37,10,4,2,"led",5,0,side*.3)
        if look == 15:
            patch(0,1767,133,52,12,12,"rubber",5)
            patch(0,1752,124,121,51,22,"plate",5)
            patch(0,1746,138,28,11,11,"rubber",5)
            def band(u,t):
                a = (u-.5)*tau
                return 99*sin(a),1722+47*t+4*cos(a),6+122*cos(a)
            grid(32,5,"strap",band,5)
            for side in (-1,1):
                patch(92*side,1712,39,35,74,19,"rubber",5,side*1.45)
                patch(99*side,1729,48,43,33,10,"plate",5,side*1.47)
                patch(76*side,1752,96,62,27,23,"rubber",5,side*.87)
            # A gathered, matte gaiter. The centre rises over the nose.
            def mask(u,t):
                a=(u-.5)*tau
                front=max(0,cos(a))
                fold=3*sin(26*t+3*sin(3*a)+a)+2*sin(47*t+5*a)
                r=65+fold+29*sin(t*1.47)
                return r*sin(a),1480+t*(158+29*front**9+4*sin(3*a)),5+(r+13+(16+31*t)*front**3)*cos(a)
            grid(40,17,"rubber",mask,5)
            grid(40,2,"strap",lambda u,t:tuple(np.array(mask(u,.963+.036*t))*[1.014,1,1.013]),5)
            for side in (-1,1):
                patch(side*53,1595,119,37,29,9,"rubber",5,side*.72)
                for j in range(3):
                    patch(side*56,1588+7*j,123,24,3,4,"vent",5,side*.72)
    if look == 16:
        # This source face was worn under a headscarf and has no rear
        # scalp. A knit watch cap and balaclava close the back and nape.
        def wrap(u,t):
            gap=.53+t*.32
            a=gap+u*(tau-2*gap)
            r=74+20*t+2*sin(a*7+10*t)
            return r*sin(a),1470+293*t,23+(r+34)*cos(a)
        grid(32,12,"rubber",wrap,5)
        def beanie(u,t):
            a=u*tau
            b=1.57*t
            r=cos(b)*(95+4*sin(6*a)*sin(2*b)+1.3*sin(53*t+2*cos(4*a)))
            return r*sin(a),1713+111*sin(b)+10*cos(a)*cos(b),24+(r+23*cos(b))*cos(a)
        grid(36,11,"rubber",beanie,5)
        grid(36,6,"leather",lambda u,t:tuple(np.array(beanie(u,.26*t))*[1.047,1,1.047]),5)
        grid(36,2,"rubber",lambda u,t:tuple(np.array(beanie(u,.23+.025*t))*[1.058,1,1.055]),5)
        patch(0,1747,148,56,21,9,"strap",5)
        for j in range(3):
            patch(11*j-11,1747,154,5,11,4,"paint",5,0,-.34)
    if look == 18:
        for s in (-1,1):
            patch(109*s,1396,102,58,28,13,"leather",3,s*.32,s*.21)
            for j in range(3):
                patch((101+j*12)*s,1391+j*3,112,7,7,5,"steel",3,s*.3)
    if look == 19:
        # Deep fabric hood behind the jaw. The centre fold and the rolled
        # front edge follow the skull so the eyepiece stays clear on turns.
        def hood(u,t,offset=0):
            gap = (.43+.36*sin(pi*t))*min(1,(1-t)*6)
            a=gap+(tau-2*gap)*u
            r=(138-22*t+4*sin(7*a+5*t)+offset)*cos(max(0,t-.73)*5.81)
            return r*sin(a),1478+367*t+6*sin(a*3)*sin(pi*t)+18*sin(max(0,t-.73)*11.63),-12+1.29*r*cos(a)+53*t
        grid(38,17,"leather",hood,5)
        grid(32,10,"rubber",lambda u,t:hood(u,t,-8),5,True)
        for side in (0,1):
            grid(3,16,"strap",lambda u,t:hood(side,t,-8*u),5,side==0)



def build(look):
    parts.clear()
    expression = {}
    head = human(look, True, expression)
    body = human(look, False, expression)
    parts.extend([head, body])
    harness(look, body)
    if look == 12:
        v,f,uv,w = scarf(1,False)
        v[:,2] += np.clip(v[:,2],0,.12)*.29
        parts.append((v*1000,f,chart("scarf",uv*8-[4,3])[f],w))
    else:
        collar(look)
    portrait(look, BVHTree.FromPolygons(head[0],head[1],all_triangles=True))
    armature(look, BVHTree.FromPolygons(body[0],body[1],all_triangles=True))
    offsets = np.cumsum([0]+[len(p[0]) for p in parts])
    mesh = (np.vstack([p[0] for p in parts]), np.vstack([p[1]+o for p,o in zip(parts, offsets)]),
            np.vstack([p[2] for p in parts]), np.vstack([p[3] for p in parts]))
    def reduce(data, budget):
        v,f,uv,w = reduce_mesh(*data, budget)
        # Collapse can extrapolate a few UVs beyond the last row of the atlas.
        uv = (np.clip(uv, .002, .998) + [(look%2)*2, (look-min(cast))//2]) / [4,3]
        return v*.001, f, uv, w

    # Keep all facial vertices at their exact positions for the blink and
    # gaze lookup. Spend the remaining near budget on clothing and hardware.
    p, q = len(head[0]), len(head[1])
    suit = mesh[0][p:], mesh[1][q:]-p, mesh[2][q:], mesh[3][p:]
    near = [reduce(head, q), reduce(suit, 15100-q)]
    emit(writer,mat,moves,f"look{look}",near,expression)
    emit(writer,mat,moves,f"look{look}_far",[reduce(mesh,2650)],expression)


parts = []
writer = glb.Writer()
mat = writer.material(pack,str(work/f"{pack}.webp"),str(work/f"{pack}_surface.webp"))
for look in cast:
    build(look)
raw = work / f"{pack}_raw.glb"
writer.save(raw)
subprocess.run(["gltf-transform","meshopt",raw,out/f"{pack}.glb","--level","high",
                "--quantize-position","16","--quantize-texcoord","16","--quantize-normal","8"],check=True)
