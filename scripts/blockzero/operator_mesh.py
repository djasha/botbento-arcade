"""Original field kits and first-person sleeves on the CC0 Mesh2Motion rig.
Faces derived from MakeHuman hm08 (CC0). Procedurally tailored grip poses."""
import numpy as np

# Prepare the downloaded CC0 hm08 Wavefront mesh outside Blender.
# python3 -I operator_mesh.py base.obj SOURCE/head.npz
if __name__ == "__main__":
    import sys
    vertices=[]; faces=[]; group=""
    with open(sys.argv[1],encoding="utf-8") as source:
        for line in source:
            parts=line.split()
            if not parts: continue
            if parts[0]=="g": group=parts[1]
            if parts[0]=="v": vertices.append(list(map(float,parts[1:])))
            if parts[0]=="f" and group=="body":
                face=[int(i.split("/")[0])-1 for i in parts[1:]]
                if all(vertices[i][1]>6.08 for i in face): faces.append(face)
    idx,back=np.unique(faces,return_inverse=True)
    np.savez(sys.argv[2],v=np.array(vertices)[idx],f=back.reshape(-1,4))
    sys.exit()

import bpy, bmesh, base64, json, math
from mathutils import Matrix, Vector
import glb
import weapons as G

BONES = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"] + [f"{b}_{s}" for s in "lr" for b in ("clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball")]
CLIPS = {"idle": ("rifle-idle", 1), "run": ("rifle-run", 1), "walk": ("rifle-walk", 1), "back": ("walk-backwards", 1), "left": ("strafe-left", 1), "right": ("strafe-right", 1), "sprint": ("sprint", 1), "crouch": ("crouch-idle", 1), "sneak": ("crouch-walk", 1), "air": ("jump-air", 1), "land": ("jump-land", 0), "slide": ("slide", 1), "deathA": ("death-a", 0), "deathB": ("death-b", 0), "deathC": ("death-c", 0), "win": ("victory", 1)}


# Shared tailor's palette. Each swatch has a gutter for mip filtering.
PALETTE = dict(ink="21252e", leather="674335", steel="59636b", gold="d7a353",
               team="999d97", lamp="ffffff", patch="344639", trim="883136",
               sand="b89b72", pine="465846", chalk="ded7b9", denim="47556b",
               net="ede6cf", hood="69786b", wrap="633f50", shell="3e484e")
CLOTH = ["hood", "sand", "shell", "pine"]


def atlas(work,size=1024):
    # Hand-drawn cross stitches, fishnet, olive sprig and pebbled leather.
    rng = np.random.default_rng(29); tiles = []
    y, x = np.indices((256, 256)); u = (x - 16) / 224; v = (y - 16) / 224
    border = np.minimum(v, 1-v); seam = (abs(border-.064) < .008) & (x % 9 < 6)
    for name, hexcol in PALETTE.items():
        rgb = np.broadcast_to(np.array(list(bytes.fromhex(hexcol)), float), (*x.shape, 3)).copy()
        metal = name in ("steel", "gold"); grain = rng.standard_normal(x.shape)
        weave = np.sin(x*1.4 + y*.6) * np.cos(y*1.65 - x*.3)
        relief = .18*grain + (.14 if metal else .55)*weave
        if name == "net":
            a, b = (x+3*y)%32, (x-3*y)%32
            rgb[(a < 5) | (b < 5) | ((a < 12) & (b < 12)) | (y%64 < 4)] = [37,32,36]
        if name == "trim":
            a, b = abs((x//4)%14-7), abs((y//8)%14-7)
            rgb[(a+b == 6) | (a+b == 2) | ((a == b) & (a < 4))] = [252,215,152]
            rgb[(a+b > 7) & (a+b < 11)] = [35,24,33]
        if name == "patch":
            # Four repeats around the band.
            a = (x-16+28)%56-28; b = y-128
            branch = abs(a+b*.065)<1.55
            for h in range(-57,70,38):
                for sign in (-1,1):
                    branch |= ((a+sign*8+h*.065)/7.2)**2 + ((b-h-sign*a*2)/12)**2 < 1
            rgb[branch & (abs(b)<86)] = [244,201,126]
        if name in ("ink","shell","team","pine","denim","sand","hood","wrap"):
            # Ripstop grid, rubbed high spots and double lock stitching at the binding.
            grid = ((x%21<2) | (y%21<2))
            stripe = (border<.12) | ((x-16)%56<3)
            thread = ((abs(border-.14)<.009) & (x%10<7)) | (((x-16)%56<2)&(y%9<5))
            rgb[grid] *= .89
            rgb[stripe] *= .68
            rgb[thread] += 55
            relief += .22*grid+.7*thread-.34*stripe
            if name=="team":
                rub = (grain>.25)&((border<.16)|((x*2+y)%97<4))
                rgb[rub] += 48
                rgb[(y%48<7)&(border>.18)] *= .72
        if name=="leather":
            rgb *= (1+.17*np.sin(.093*x+.3*np.sin(y*.3))*np.sin(.21*y+x*.09))[...,None]
        if metal:
            wear = ((border < .09) & (grain > .5)) | ((x*3+y)%97 < 2)
            rgb[wear] += 64; relief[wear] += .4
        else:
            rgb[seam] += 65; relief[seam] += 1.2
        dy, dx = np.gradient(relief*.6)
        rgb *= (1 + .08*relief - .23*np.exp(-abs(border)*22))[...,None]
        mask = np.full_like(x, 0 if name == "lamp" else 255 if name == "team" else 128)
        arm = np.stack([1-.36*np.exp(-abs(border)*16), (.37 if metal else .58 if name == "leather" else .84)+.06*grain, np.full(x.shape, .78 if metal else 0)], 2)
        tiles.append(np.dstack([rgb/255,mask/255,.5-dx,.5+dy,np.ones_like(x),arm]))
    data = np.array(tiles).reshape(4,4,256,256,10).transpose(0,2,1,3,4).reshape(1024,1024,10)
    paths = [work+"/tailor_"+str(size)+k+".webp" for k in ("diff","nor","arm")]
    for p, im, q in zip(paths, (data[:,:,:4], data[:,:,4:7], data[:,:,7:]), (86,68,48)):
        G.webp(np.clip(im,0,1), p, q, (size,size) if im.shape[2]==4 else (768,768), "-exact")
    return paths


class Kit:
    """Loft cross sections in millimetres about Y, or X for arms. +Z faces forward."""
    def __init__(self, far=False):
        self.swatches = list(PALETTE); self.far = far; self.v = []; self.f = []; self.uv = []; self.j = []; self.bone = "head"

    def loft(self, mat, rows, x=0, z=0, sides=12, square=.8, arm=False, warp=None):
        n = max(4, sides//2) if self.far else sides
        if self.swatches != SWATCHES and not warp:
            if self.far and len(rows)>5:
                rows = rows[:1]+rows[1:-1:2]+rows[-1:]
            if not self.far and self.bone.startswith(("thigh","calf","foot","lowerarm")):
                n=min(n,10)
        base = len(self.v); tile = self.swatches.index(mat)
        def power(a): return math.copysign(abs(a)**square,a)
        for i, row in enumerate(rows):
            h, w, d, *shift = row
            for j in range(n+1):
                a = (j/n-.5)*math.tau + (math.pi/4 if n==4 else 0)
                xx = x+w*power(math.sin(a)) + (shift[1] if len(shift)>1 else 0)
                zz = z+d*power(math.cos(a)) + (shift[0] if shift else 0)
                p = (h,-xx,zz) if arm else (xx,h,zz)
                if warp: p = warp(p,a,i)
                elif len(rows)>4 and self.bone.startswith(("spine_02","upperarm","lowerarm","thigh","calf")):
                    # Bias-cut folds gather obliquely at the belt, knees and elbows.
                    f = 1+.066*math.sin(3*a+i*1.7)+.043*math.cos(6*a-i*.73)
                    tilt = 13*math.sin(a*2+i*.44)
                    p=(h+tilt, -x+(-xx+x)*f, z+(zz-z)*f) if arm else (x+(xx-x)*f,h+tilt,z+(zz-z)*f)
                self.v.append(p); self.j.append(BONES.index(self.bone))
                self.uv.append(((tile%4+.0625+.875*j/n)/4,(tile//4+.9375-.875*i/(len(rows)-1))/4))
                k = len(self.v)-1
                if i and j: self.f.extend([(k-n-2,k-n-1,k),(k-n-2,k,k-1)])
        last = base+(len(rows)-1)*(n+1)
        for j in range(1,n-1): self.f.extend([(base,base+j+1,base+j),(last,last+j,last+j+1)])

    def pad(self, mat, x,y,z,w,h,d, box=.32, sides=8, **kw):
        b = min(w,h,d)*.17
        rows = [(y-h/2,w*.435,d*.435),(y-h/2+b,w/2,d/2),(y+h/2-b,w/2,d/2),(y+h/2,w*.435,d*.435)]
        if self.far: rows = [(y-h/2,w/2,d/2),(y+h/2,w/2,d/2)]
        if self.swatches != SWATCHES and sides == 8 and max(w,h,d) < 130 and not self.far: sides=6
        self.loft(mat,rows,x,z,sides,box,**kw)

    def bake(self):
        from mathutils.bvhtree import BVHTree
        v = np.array(self.v)*.001; faces = np.array(self.f); tri = v[faces]
        normal = np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
        n = np.zeros_like(v)
        for i in range(3): np.add.at(n,faces[:,i],normal)
        # Weld shading at UV seams.
        _, idx = np.unique(np.round(v,6),axis=0,return_inverse=True)
        idx = idx.ravel(); joined = np.zeros_like(v); np.add.at(joined,idx,n); n = joined[idx]
        n /= np.maximum(1e-12,np.linalg.norm(n,axis=1,keepdims=True))
        tree = BVHTree.FromPolygons(v.tolist(),self.f,all_triangles=True)
        rays = [Vector((math.cos(i*2.4)*math.sqrt(1-h*h),h,math.sin(i*2.4)*math.sqrt(1-h*h))) for i in range(24) for h in [(i+.5)/12-1]]
        ao = []
        for p, norm in zip(v,n):
            axis = Vector(norm); pt = Vector(p)+axis*.002
            occlusion = sum(max(0,1-(tree.ray_cast(pt,r,.09)[3] or .09)/.09) for r in rays if axis.dot(r)>.04)
            ao.append(max(.29,1-occlusion*.068))
        return v,n,np.array(self.uv),faces,np.repeat(np.array(ao)[:,None],3,1)


def outfit(i, far, base):
    k = Kit(far); loft, pad = k.loft,k.pad
    cloth = CLOTH[i]; pants = ["ink","denim","pine","sand"][i]
    scale = [.92,.96,1.22,1][i]; heavy = i==2
    hip = [1.04,1.06,1.13,.99][i]
    k.bone = "pelvis"
    loft(pants,[(801,110,96),(838,172*hip,128),(885,198*hip,143),(937,191*hip,138),(1002,164*hip,112)],z=-27,square=.94,sides=16)
    pad("leather",0,991,-18,384*hip,76,294,.68,16)
    pad("steel",0,991,134,80,56,20)
    if not far:
        for x in (-103,103): pad("ink",x,990,112,34,87,47)
        pad("gold",0,991,146,47,23,6)
    k.bone = "spine_02"
    loft(cloth,[(980,172*hip,121),(1019,191*hip,149),(1040,199*hip,153),(1060,177*hip,131),(1084,190*scale,144),(1105,180*scale,133),(1134,183*scale,136),(1180,179*scale,136),(1250,176*scale,126)],z=-24,sides=16)
    k.bone = "spine_03"
    loft(cloth,[(1150,139*scale,103),(1280,176*scale,119),(1390,202*scale,128),(1456,187*scale,101),(1501,86,83)],z=-24,sides=16)
    pad("ink",0,1287,-20,376*scale,364,313,.58,16)
    if not far:
        for y in (1099,1127):
            pad("shell",0,y,-16,386*scale,22,321,.6,12)
        for x in (-123,123):
            pad("ink",x,1140,153,31,107,38)
            pad("steel",x,1117,173,35,28,11)
            pad("leather",x,1118,181,22,12,6)
    if not far:
        for h in (1275,1305,1335):
            pad("leather",0,h,166,219*scale,17,12)
        pad("ink",-143*scale,1285,156,55,148,55)
        pad("steel",-143*scale,1307,185,44,58,9)
        pad("lamp",-143*scale,1323,191,28,9,4)
        pad("ink",-154*scale,1386,154,10,86,10)
    if i==0:
        # Split shoulder cape cut high on the weapon side.
        def cape(p,a,j):
            x,h,z=p
            return x,h-(1-j/3)*max(0,-math.cos(a))**2*225-52*math.sin(a),z
        loft("hood",[(1381,241,242),(1414,221,220),(1459,200,193),(1501,147,138)],z=-25,sides=20,warp=cape)
        loft("trim",[(1377,244,245),(1402,243,243)],z=-25,sides=20,warp=lambda p,a,j:cape(p,a,0))
    for side in (-1,1):
        if i==0 and side==-1:
            pad("ink",0,1352,-234,130,40,24)
            pad("lamp",0,1352,-246,110,17,8)
            continue
        pad("shell",0,1320,side*139-19,338*scale,263,64,.50,12)
        pad("team",0,1359,side*171-19,298*scale,83,22,.5,12)
        pad("shell",0,1292,side*174-19,246*scale,104,31)
        for s in (-1,1):
            pad("leather",s*109*scale,1399,side*135-20,43,161,47)
            if not far: pad("steel",s*109*scale,1364,side*158-20,49,36,16)
        pad("lamp",0,1365,side*186-19,136,29,14)
    for j in range(4 if heavy else 3):
        x = (j-(1.5 if heavy else 1))*83
        pad(pants,x,1191,159,79,149,75)
        if not far:
            pad("leather",x,1233,191,76,54,23)
            pad("gold",x,1219,206,13,13,6)
    if i in (1,2):
        pad("shell",0,1276,-242,288*scale,362,163)
        pad("ink",0,1300,-320,249*scale,253,43)
        pad("team",0,1260,-343,243*scale,57,21)
        pad("patch",0,1335,-342,188,122,24)
        if i==1:
            for x in (-103,103):
                pad("gold",x,1282,-330,47,315,64,.9)
                pad("steel",x,1422,-330,49,47,67)
            pad("steel",-122,1494,-260,12,302,12)
        else: pad("leather",0,1162,-327,333,98,78)
    else:
        pad("patch",0,1276,-209,208,145,30)
        pad("trim",0,1198,-211,233,39,32)
    for s,suf in ((1,"_l"),(-1,"_r")):
        k.bone = "pelvis"
        pad("shell",s*179*hip,963,-50,82,122,157)
        k.bone = "thigh"+suf
        x = 96*s; w = 97*hip
        loft(pants,[(483,61,73,20),(534,83,88,22),(569,89,98,20),(588,79,86,21),(616,92,101,16),(658,w*.92,103,15),(742,w,119,9),(834,w+7,131,-4),(909,w,121,-16),(948,w*.7,88,-16)],x,sides=14)
        pad("leather",x,699,7,w*2+15,43,237,.8,12)
        pad("shell" if i!=1 else "leather",x+s*w,742,-5,65,161,143)
        if not far: pad("trim",x+s*w,787,-5,72,41,149)
        k.bone = "calf"+suf
        loft(pants,[(171,65,76,-41),(238,70,78,-33),(253,86,96,-35),(274,90,97,-34),(292,76,82,-31),(321,84,96,-29),(382,84,101,-19),(431,79,90,-8),(459,73,79,9),(489,82,92,12),(540,71,82,21),(568,60,66,19)],x)
        pad("ink",x,506,101,155,185,84,.63)
        pad("team" if heavy else "steel",x,509,139,112,128,36,.5)
        if not far:
            pad("shell",x,510,159,73,16,8)
        pad("leather",x,184,-40,153,179,179,.79,12)
        pad("ink",x,239,-40,161,44,189,.8)
        k.bone = "foot"+suf
        loft("leather",[(24,79,160,31),(81,78,158,31),(105,73,132,6),(146,70,94,-38)],x,sides=14,square=.56)
        pad("ink",x,23,31,162,46,329,.48,12)
        if not far:
            for h in range(3): pad("shell",x,99+13*h,113-23*h,109,13,26)
        k.bone = "upperarm"+suf
        def sleeve(mat,rows):
            loft(mat,[(s*h,w,d) for h,w,d in (rows if s>0 else rows[::-1])],-1445,-67,arm=True)
        sleeve(cloth,[(113,49,50),(146,79,85),(190,96*scale,98*scale),(233,95*scale,96*scale),(340,77*scale,86*scale),(382,72,76),(403,78,79),(428,68,72),(463,76,81),(501,64,69)])
        sleeve("ink",[(139,74*scale,80*scale),(184,108*scale,113*scale),(246,105*scale,112*scale),(308,94*scale,101*scale)])
        sleeve("team",[(217,109*scale,115*scale),(230,111*scale,118*scale),(282,106*scale,113*scale),(291,98*scale,103*scale)])
        sleeve("trim",[(303,98*scale,103*scale),(335,93*scale,99*scale)])
        if heavy: sleeve("steel",[(150,98,111),(195,136,143),(243,132,142)])
        k.bone = "lowerarm"+suf
        sleeve(cloth,[(421,47,52),(468,77,83),(502,76,79),(522,58,60),(537,64,68),(578,54,58),(600,59,63),(671,49,50),(741,38,42)])
        sleeve("leather",[(615,59,60),(690,53,54)])
        sleeve("trim",[(690,53,54),(724,46,48)])
        if i==1 or heavy: sleeve("team",[(549,73,76),(558,75,78),(601,66,69)])
        sleeve("ink",[(716,48,49),(753,40,43),(771,33,34)])
    head(k,i,base)
    return k


def face(k,i,base):
    """hm08 cranium and lids. Paint in anatomical space before attaching the wrap."""
    women=i==1
    verts,faces=base[k.far]
    # Head proportions, jawline and nose projection.
    x,y,z=verts.T; jaw=np.clip((7.05-y)*1.6,0,1)
    width=(94 if women else 103)*(1+jaw*(-.07 if women else .105))
    height=97 if women else 102
    P=np.stack([x*width,1688+(y-7.284)*height,(z-.43)*103+12],1)
    offset=len(k.v); k.v.extend(P); k.f.extend(faces+offset); k.j.extend([5]*len(P))
    # Neutral ivory field for skin, with microtexture supplied by the cloth atlas.
    k.uv.extend(np.stack([.625+x*.078,.625-(y-7.3)*.067],1))
    colour=np.tile([.81,.46,.33] if women else [.63,.305,.20],(len(P),1))
    def dab(mask,col):
        colour[:]+=np.clip(mask,0,1)[:,None]*(np.array(col)-colour)
    a=np.abs(x)
    dab(np.exp(-((a-.38)/.23)**2-((y-7.02)/.16)**2),(.78,.31,.23) if women else (.65,.265,.19))
    dab(.58*np.exp(-((a-.32)/.23)**2-((y-7.31)/.105)**2),(.23,.12,.09))
    if not women:
        beard=np.maximum(np.clip((6.87+.31*a-y)*9,0,1)*np.clip((a-.18)*8,0,1),np.clip((6.44-y)*18,0,1))
        dab(beard*.89,(.046,.034,.029))
        dab(np.exp(-((y-6.766+.32*a)/.061)**2)*np.clip((.33-a)*20,0,1),(.043,.028,.019))
    mouth=np.exp(-((y-6.612+.065*a)/.086)**4-(a/.246)**4)*(z>1.39)
    dab(mouth,(.61,.155,.12) if women else (.45,.144,.11))
    dab((z<1.4)*(y<6.76)*(y>6.49)*(a<.23),(.09,.027,.025))
    k.skin=(offset,colour)
    for s in (-1,1):
        cx=s*.308*(94 if women else 103)
        # Warm sclera beneath actual eyelids and a layered limbal ring, iris and highlight.
        k.loft("chalk",[(1688+14*math.sin(t),14.7*math.cos(t),15.9*math.cos(t)) for t in np.linspace(-1.48,1.48,5 if k.far else 9)],cx,96,12,1)
        k.pad("ink",cx,1688,111,12,12,3,.94)
        if not k.far:
            k.pad("leather",cx,1688,112.4,9.8,9.8,2,.96)
            k.pad("ink",cx,1688,113.5,5.8,6.6,1.3,.94)
            k.pad("lamp",cx+1.7,1690,114.4,1.65,1.65,1,.96)
        # Wrap eyebrows around the ridge.
        pts=np.array([(13,1701,120),(24,1704,120),(38,1708,116),(48,1707,111),(57,1702,102)],float);pts[:,0]*=s
        pipe(k,"ink",pts,[2,3,3.6,2.7,.5] if women else [3,5,5,4,1],[1,2,2,2,1],(0,1,0),6)
    def tuck(p,a,j):
        xx,h,zz=p; front=max(0,math.cos(a))
        return xx,h,zz-110*front**3
    k.loft("wrap" if women else "ink",[(1568,68,84),(1621,91,107),(1690,93,122),(1746,90,119),(1781,75,90)],z=-10,sides=20,warp=tuck)
    if women:
        for s in (-1,1):
            pipe(k,"wrap",[(s*35,1566,91),(s*58,1593,91),(s*72,1640,79),(s*78,1697,66),(s*61,1735,80)],
                 [14,16,15,14,18],[13,13,11,11,11],(0,0,1),10)


def heads(source):
    base=np.load(source+"/head.npz",allow_pickle=False)
    me=bpy.data.meshes.new("hm08"); me.from_pydata(base["v"].tolist(),[],base["f"].tolist())
    ob=bpy.data.objects.new("face",me); bpy.context.scene.collection.objects.link(ob)
    mod=ob.modifiers.new("simplify","DECIMATE"); mod.use_collapse_triangulate=True
    result=[]
    for target in (1140,175):
        mod.ratio=target/(2*len(me.polygons)); bpy.context.view_layer.update()
        src=ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        result.append((np.array([tuple(p.co) for p in src.vertices]),np.array([tuple(p.vertices) for p in src.polygons])))
    bpy.data.objects.remove(ob,do_unlink=True); return result


def head(k,i,base):
    loft,pad = k.loft,k.pad
    k.bone = "neck_01"
    pad("ink",0,1526,-11,156,171,161,.87)
    k.bone = "head"
    fabric = ["hood","wrap","shell","net"][i]
    if i in (1,3): face(k,i,base)
    else:
        loft("ink",[(1565,65,85),(1589,91,106),(1688,101,115),(1758,89,97),(1796,49,57)],z=10,sides=20)
        # Curved goggles with a notched lower edge.
        def glass(p,a,j):
            x,h,z = p
            return x,h + (15 if j<2 and abs(a)<.21 else 0) + 12*abs(math.sin(a)),z
        loft("steel",[(1650,101,123),(1658,111,137),(1712,114,134),(1723,106,129)],z=13,sides=24,warp=glass)
        loft("lamp",[(1662,106,133),(1666,113,138),(1701,113,138),(1708,108,132)],z=15,sides=24,warp=glass)
        if i != 0:
            # Opaque rear retention strap over the lens.
            loft("ink",[(1650,118,139),(1724,118,139)],z=-11,sides=24,warp=glass)
        loft(fabric if i in (1,3) else "shell",[(1572,62,68,36),(1588,84,104,24),(1639,99,121,19),(1667,90,117,10)],sides=16)
        if i in (0,2):
            pad("steel",0,1612,134,79,65,37,.63)
            for j in (-1,0,1): pad("ink",0,1612+j*13,153,52,7,6)
    if i==0:
        def opening(p,a,j):
            x,h,z = p
            return x,h+max(0,math.cos(a))**3*[0,75,147,80,39,12,0][j],z
        loft("hood",[(1500,164,157,-46),(1545,146,154,-47),(1592,135,166,-15),(1676,134,152,-9),(1742,128,137,-4),(1794,98,109,-9),(1820,48,55,-8)],sides=24,warp=opening)
        loft("trim",[(1500,166,160,-46),(1545,149,157,-47)],sides=24,warp=opening)
    elif i==1:
        loft("wrap",[(1718,103,118),(1750,109,126),(1795,88,96),(1818,42,53)],z=1,sides=20)
        loft("wrap",[(1502,108,88,-73),(1552,103,94,-77),(1622,95,92,-85),(1685,102,99,-75),(1741,89,91,-49),(1777,77,69,-37)],sides=16,square=.96)
        loft("team",[(1730,110,130),(1750,111,130)],sides=18)
        for s in (-1,1):
            pad("ink",s*95,1666,0,55,139,111,.65,12)
            pad("gold",s*121,1669,0,23,100,83,.72)
            pad("shell",s*132,1669,0,13,79,63,.72)
        pad("steel",115,1614,91,13,15,147)
        pad("ink",88,1614,156,71,26,24)
    elif i==2:
        loft("shell",[(1704,132,164),(1745,144,171),(1797,109,136),(1820,69,87)],sides=18,square=.65)
        loft("team",[(1710,142,174),(1740,147,176)],sides=18,square=.65)
        for s in (-1,1):
            pad("steel",s*120,1660,-10,62,155,164)
            pad("team",s*151,1651,-12,21,91,110)
            pad("ink",s*81,1605,84,63,84,86,.75)
        pad("steel",0,1763,164,78,67,39)
        pad("ink",0,1763,185,49,39,8)
    else:
        loft("pine",[(1718,101,125),(1763,102,124),(1807,80,99),(1818,41,47)],sides=18)
        pad("pine",0,1728,126,218,23,193,.69,16,warp=lambda p,a,j:(p[0],p[1]-p[0]**2*.0014,p[2]))
        pad("team",0,1770,121,88,49,19)
        pad("gold",0,1770,132,27,31,7)
    k.bone = "spine_03"
    if i!=2:
        def drape(p,a,j):
            wave=math.sin(3*a+.7*j)+.55*math.cos(6*a+j)
            return p[0]*(1+.033*wave),p[1]-max(0,math.cos(a))**4*((126 if i==3 else 75)-j*12)+11*wave,p[2]*(1+.03*wave)
        loft(fabric,[(1453,201,163),(1487,181,174),(1500,158,157),(1528,168,165),(1543,130,133),(1576,128,140),(1594,106,115)],sides=20,warp=drape)
        if i==3:
            for j in range(7): pad("chalk",j*17-51,1334+abs(j-3)*10,163,9,60,12)
    else: pad("steel",0,1505,-28,339,91,311,.65,16)


def wardrobe(out,work,joint,parent,pack,base):
    W = glb.Writer(); mat = W.material("operator",*atlas(work))
    inv = []
    for b in BONES:
        x,y,z = joint[b]; m = np.eye(4); m[:3,3] = (-x,-z,y); inv.append(m)
    par = [BONES.index(parent[b]) if parent[b] in BONES else -1 for b in BONES]
    for i in range(4):
        for far in (False,True):
            k = outfit(i,far,base); v,n,uv,f,ao = k.bake()
            if hasattr(k,"skin"):
                offset,skin=k.skin; ao[offset:offset+len(skin)]*=skin
            j = np.zeros((len(v),4),int); j[:,0] = k.j
            weights = np.zeros_like(j,dtype=float); weights[:,0] = 1
            # Bind the jacket hem to the belt even on a deep climb or landing.
            hem = j[:,0] == BONES.index("spine_02")
            weights[hem,1] = np.clip((1.17-v[hem,1])/.16,0,1)
            weights[hem,0] -= weights[hem,1]
            # Blend cuffs into the elbow and legs into the seat, keeping the hard plates rigid.
            for side in ("_l","_r"):
                for child,parentBone,dist in [("lowerarm","upperarm",(.524-abs(v[:,0]))/.12),
                                              ("thigh","pelvis",(v[:,1]-.824)/.136)]:
                    use = (j[:,0]==BONES.index(child+side)) & (dist>0)
                    j[use,1]=BONES.index(parentBone if child=="thigh" else parentBone+side)
                    weights[use,1]=np.minimum(1,dist[use])
                    weights[use,0]=1-weights[use,1]
            name = f"look{i}" + ("_far" if far else "")
            # Writer.skinned welds corners. Recover its vertex order for baked AO.
            flat = np.concatenate([np.round(v*1e5),np.round(n*127),np.round(uv*65535),j,np.round(weights*255)],1)
            first = np.unique(flat,axis=0,return_index=True)[1]
            prev = len(W.j["nodes"]); skin = W.j.get("skins")
            W.skinned(name,v,n,uv,j,weights,f,mat,BONES,par,inv)
            W.j["meshes"][-1]["primitives"][0]["attributes"]["COLOR_0"] = W.accessor(np.round(ao[first]*255).astype(np.uint8),"VEC3",5121,True)
            if skin:
                W.j["skins"] = skin; W.j["nodes"][prev:] = W.j["nodes"][-1:]
                W.j["scenes"][0]["nodes"][-2:] = [prev]
    # The exact same grip frames also drive low-poly hands in the weapon batch.
    paint=W.material("field",rough=.75)
    for pose in ("grip","sidearm","stock","vertical","handguard","pump","pistol2","open","fist"):
        k=glove(pose,True)
        v,n,uv,f,ao=k.bake()
        palette=np.array([[.065,.075,.068],[.13,.076,.05],[.035,.037,.035],[.12,.13,.14]])
        colours=palette[np.minimum(3,(uv[:,0]*4).astype(int))]*ao
        W.mesh("glove_"+pose,v,n,f,[paint]*len(f),color=np.column_stack([colours,np.full(len(v),.37)]))
    W.save(work+"/operator_raw.glb"); pack(work+"/operator_raw.glb",out+"/operator.glb")


def build(source, out, work, pack):
    # Target skeleton and clips first; both files reset the scene.
    G.clear(); bpy.ops.import_scene.gltf(filepath=source + "/m2m/model.glb"); rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]; joint = {b.name: tuple(rig.matrix_world @ b.head_local) for b in rig.data.bones}; parent = {b.name: b.parent.name if b.parent else None for b in rig.data.bones}; frame = {b.name: rig.matrix_world @ b.matrix_local for b in rig.data.bones}
    moves(source, out, parent, frame, joint)
    wardrobe(out,work,joint,parent,pack,heads(source))
    hands(out,work,pack); dummy(source,out,work,pack)


SWATCHES = ["fabric","grain","edge","guard","tip","nail","rubber","strap","rib","signal","cloth","embroidery","dial","palm","cord","lining"]


def glove_atlas(work,out):
    rng=np.random.default_rng(281); y,x=np.indices((256,256)); tiles=[]
    for slot in SWATCHES:
        u=(x-16)/224; v=(y-16)/224; edge=np.minimum(v,1-v)
        leather=slot in ("grain","edge","tip","nail","rubber")
        noise=rng.normal(size=x.shape)
        knit=np.sin((x+y)*1.6)*np.sin((x-y)*.84)
        grain=.12*noise+.41*knit
        stitch=(abs(edge-.092)<.014)&(x%12<8)
        if leather: grain=.22*noise+.21*np.sin(.37*x+.54*y)*np.cos(.43*y)
        elif slot=="guard":grain=.065*noise-.6*(np.sin(y*.36)>.8)
        elif slot=="strap":grain=.14*noise+.22*np.sin(.72*y)
        elif slot=="embroidery":
            a,b=abs((x//4)%14-7),abs((y//8)%14-7); grain+=.72*((a+b==6)|(a+b==2)|(a==b))
        dark=np.exp(-np.abs(edge)*21)
        grain+=stitch*.97-dark*.6
        dy,dx=np.gradient(grain*.41)
        rough=.43 if slot in ("guard","dial","nail") else .6 if leather else .87
        tiles.append(np.dstack([1+.12*grain-dark*.32,.5-dx,.5+dy,1-.45*dark,rough+noise*.025,np.full(x.shape,.64 if slot in ("guard","dial") else 0)]))
    data=np.array(tiles).reshape(4,4,256,256,6).transpose(0,2,1,3,4).reshape(1024,1024,6)
    for i,(fabric,leather,cloth,edge) in enumerate([("384644","423734","69786b","1b2426"),("624e38","533b2f","bc9e71","2e2928"),("333942","3c3936","455057","212122"),("535842","503e2f","555e44","262a23")]):
        colours=[fabric,leather,edge,"575f60","b67a58" if i==1 else leather,"d99b84" if i==1 else "352f2c","1c2027",fabric,"999482","dfdfdd",cloth,"983438","0f2229",leather,fabric,edge]
        rgb=np.array([list(bytes.fromhex(c)) for c in colours]).reshape(4,1,4,1,3)
        rgb=np.broadcast_to(rgb,(4,256,4,256,3)).reshape(1024,1024,3).copy()
        # Double topstitch, taped edges and vents with raised thread normals.
        for slot in (0,1,2,7,10):
            block=rgb[slot//4*256:slot//4*256+256,slot%4*256:slot%4*256+256]
            block[((abs(y-36)<2)|(abs(y-220)<2)) & (x%11<7)]=[157,144,113]
            block[(abs(x-70)<2)|(abs(x-186)<2)]=[34,32,30]
        dial=rgb[768:,0:256]; radius=np.hypot(x-128,y-128)
        angle=np.arctan2(y-128,x-128)
        dial[(radius>77)&(radius<91)&(np.sin(angle*30)>.49)]=[172,207,187]
        dial[(radius>66)&(radius<77)&(angle<1.2)]=[42,176,165]
        dial[(radius<55)&(abs(y-128+(x-128)*.75)<3)&(x>123)]=[253,215,121]
        dial[(radius<41)&(abs(y-128-(x-128)*1.2)<4)&(x<133)]=[231,237,216]
        dial[radius<6]=[207,154,62]
        if i==1:
            skin=rgb[256:512,:256]
            skin[(abs(y-118)<3)|(abs(y-128)<2)]=[146,86,62]
        a,b=abs((x//4)%14-7),abs((y//8)%14-7)
        rgb[512:768,768:][(a+b==6)|(a+b==2)|(a==b)]=[255,212,141]
        if i==3:rgb[512:768,768:]=np.where((((x+y)%19<4)|((x-y)%19<4))[:,:,None],39,220)
        mask=np.full((1024,1024),.502);mask[512:768,256:512]=1
        image=np.dstack([rgb*data[:,:,:1]/255,mask])
        G.webp(np.clip(image,0,1),out+f"/hands_{i}.webp",85,None,"-exact")
    normal=work+"/glove_nor.webp"; arm=work+"/glove_arm.webp"
    G.webp(np.clip(np.dstack([data[:,:,1:3],np.ones_like(mask)]),0,1),normal,75,(512,512))
    G.webp(np.clip(data[:,:,3:],0,1),arm,65,(512,512))
    return [out+"/hands_0.webp",normal,arm]

# Hand poses are sculpted in gun space in millimetres, then brought into the
# viewmodel's grip frame (X along metacarpals, Y across the hand, Z through palm).
FRAMES = dict(grip=((0,-.16,-1),(1,0,0)), handguard=((.86,.10,-.5),(.12,1,.05)),
              pistol2=((.55,.22,-.8),(.8,.35,.5)), vertical=((.02,.05,-1),(1,0,0)))
def unit(v): return v / max(np.linalg.norm(v),1e-9)


def frame(name):
    x,z = FRAMES.get(name,FRAMES["handguard" if name=="pump" else "grip"])
    x = unit(np.array(x)); y = unit(np.cross(z,x))
    return np.stack((x,y,np.cross(x,y)),1)


def pipe(k,mat,pts,width,depth,across,n=12,box=.84):
    pts = np.array(pts,float); axes=[]
    for i,p in enumerate(pts):
        axis = unit(pts[min(len(pts)-1,i+1)]-pts[max(0,i-1)])
        out = unit(np.cross(across,axis)); side = np.cross(axis,out)
        axes.append(np.stack((side,axis,out),1))
    def bend(p,a,i): return pts[i]+axes[i]@p
    k.loft(mat,[(0,w,d) for w,d in zip(width,depth)],sides=n,square=box,warp=bend)
    return axes


def digit(k,points,r,across,short=False):
    # Crease either side of PIP and DIP, rounded fingertip, recessed nail bed.
    if k.far:
        pipe(k,"grain",points,[r*1.16,r,r*.93,r*.72],[r*1.13,r,r*.95,r*.67],across,10)
        return
    p=np.array(points,float); pts=[]; rad=[]
    for j,profile in enumerate(([(0,1.16),(.15,1.12),(.54,1.02),(.86,.99),(.95,.91)],
                                [(0,1.02),(.12,1.01),(.5,.93),(.87,.88),(.94,.81)],
                                [(0,.9),(.18,.91),(.5,.87),(.77,.78),(.92,.54),(1,.21)])):
        for t,a in profile: pts.append(p[j]*(1-t)+p[j+1]*t); rad.append(a*r)
    w=np.array(rad); cut=3 if short else 4
    axes=pipe(k,"tip",pts[cut:],w[cut:],w[cut:]*1.03,across,12)
    pipe(k,"grain",pts[:cut+1],w[:cut+1]*1.04,w[:cut+1]*1.09,across,12)
    pipe(k,"edge",pts[cut-2:cut+1],w[cut-2:cut+1]*1.105,w[cut-2:cut+1]*1.135,across,12)
    # The nail follows the distal phalanx, on its convex surface.
    ax=axes[-4]; outward=np.dot(p[-2]-p[-3],ax[:,2])
    # Arc the nail over the finger rather than laying a flat plate on it.
    sign=1 if outward>0 else -1
    def nail(p,a,j):
        x,y,z=p
        return pts[-4]+ax@(x,y,z+sign*(r*.93-.15*y-.048*x*x))
    k.pad("nail",0,0,0,r*1.01,r*1.13,r*.19,.9,10,warp=nail)


def palm(k,points,widths,depths,across,sign):
    pts=np.array(points,float); axes=pipe(k,"fabric",pts,widths,depths,across,16)
    def inset(mat,i,u,v,t,w,h,d):
        origin=pts[i]+axes[i]@np.array((u,v,sign*t))
        def panel(p,a,j):
            x,y,z=p
            return origin+axes[i]@(x,y,z-sign*.005*x*(x+2*u))
        k.pad(mat,0,0,0,w,h,d,.62,12,warp=panel)
    if k.far:
        inset("guard",4,0,0,depths[4]+1,69,41,11)
        return
    # Split reinforcement pads allow the hand to fold. Double welt at the cuff.
    for u in (-17,16): inset("grain",3,u,0,-depths[3]+1,31,46,5)
    inset("edge",4,0,0,depths[4]-1,75,43,8)
    inset("rubber",4,0,1,depths[4]+2,71,38,7)
    for i in range(4):
        u=(i-1.5)*17
        inset("guard",4,u,4-abs(u)*.17,depths[4]+5-.005*u*u,15,26,9)
        inset("rib",4,u,2-abs(u)*.17,depths[4]+10-.005*u*u,10,3,1.8)
    pipe(k,"edge",pts[:3],np.array(widths[:3])+2,np.array(depths[:3])+2,across,16)
    inset("strap",1,0,0,depths[1]+1,58,19,7)
    inset("signal",1,14,0,depths[1]+5,12,6,2)


def glove(name,far=False):
    k=Kit(far); k.swatches=SWATCHES; up=(0,1,0); along=(0,0,-1)
    if name in ("grip","sidearm","stock"):
        pistol=name=="sidearm"; stock=name=="stock"
        # Centres and rake sampled at each knuckle on the grip cross-sections.
        palm(k,[(7,4,94),(15,1,82),(23,-2,69),(31,-5,48),(34,-7,26),(32,-7,10),(30,-7,2)],
             [29,32,33,39,43,42,36],[24,26,25,21,17,14,11],up,-1)
        for j in range(4):
            y=24-j*21
            if j==0:
                pts=[(31,24,12),(23,32,-24),(18,39,-50),(15,44,-71)]
                if stock: pts=[(30,23,9),(23,22,-31),(20,23,-57),(17,23,-83)]
            else:
                z=(j-1)*5-4 if pistol else (j-1)*11
                if stock: z=(j-1)*15+6
                d=34 if pistol else 28 if not stock else 16
                w=26 if pistol else 20
                pts=[(31,y,8+z),(w,y-2,z-d+3),(-6,y-3,z-d-2),(-w,y-1,z-d+26)]
            digit(k,pts,[10.3,10.6,10,9][j],up)
        digit(k,[(18,6,66),(-10,16,53),(-26,21,25),(-25 if pistol else -20,22,-7)],12,up,True)
        if not far:
            pipe(k,"fabric",[(17,3,73),(-5,7,61),(-18,12,46),(-24,19,31)],[23,21,17,13],[20,17,15,14],up)
        if stock:
            for j in range(len(k.v)):
                x,y,z=k.v[j]; k.v[j]=(x,y+max(0,-y)*.5,z+max(0,-y)*.41)
    elif name in ("handguard","pump"):
        w=17 if name=="pump" else 31
        palm(k,[(-84,0,48),(-73,1,41),(-61,3,35),(-44,6,20),(-21,9,11),(-3,13,6),(10,16,3)],
             [29,33,35,39,43,44,39],[25,27,24,21,19,15,12],along,1)
        for j in range(4):
            z=(j-1.5)*21
            digit(k,[(7,16,z+5),(w+5,25,z+1),(w+10,49,z),(w+6,69-abs(j-1)*6,z-3)], [10,10.5,10,9][j],along)
        digit(k,[(-56,13,15),(-w-12,37,1),(-w-9,56,-17),(-w-8,59,-43)],12,along,True)
        if not far: pipe(k,"fabric",[(-63,7,26),(-w-18,14,12),(-w-12,32,1),(-w-10,41,-3)],[23,21,17,13],[21,19,16,14],along)
    elif name=="pistol2":
        palm(k,[(-54,-21,80),(-50,-14,62),(-43,-6,48),(-39,7,23),(-38,13,-7),(-36,16,-26),(-32,16,-33)],
             [29,32,33,38,42,43,38],[25,26,25,21,17,14,11],up,1)
        for j in range(4):
            y=41-19*j; z=-33+4*j
            digit(k,[(-32,y,z+14),(-16,y-3,z-14),(12,y-4,z-15),(36,y,z-5)],10-j*.36,up)
        digit(k,[(-43,16,13),(-30,47,-4),(-16,65,-26),(-10,73,-57)],11,up,True)
        if not far: pipe(k,"fabric",[(-43,5,20),(-39,24,11),(-31,42,-3),(-27,52,-12)],[20,19,16,13],[19,17,15,13],up)
    elif name in ("vertical","fist"):
        palm(k,[(-10,3,94),(-16,1,82),(-22,0,69),(-29,1,51),(-32,1,27),(-30,1,9),(-29,0,-5)],
             [29,32,33,39,43,42,36],[24,26,25,21,17,14,11],up,1)
        for j in range(4):
            y=31-21*j; d=32 if name=="vertical" else 18
            digit(k,[(-29,y,3),(-17,y-3,-d),(10,y-3,-d+1),(24,y,-d+20)],10-j*.3,up)
        digit(k,[(-16,6,52),(9,13,38),(26,23,14),(25,28,-14)],12,up,True)
    else:
        palm(k,[(-95,4,0),(-84,4,0),(-70,4,0),(-48,4,-2),(-26,3,-2),(-12,1,0),(-6,1,0)],
             [29,32,33,39,43,42,36],[24,26,25,21,16,14,11],up,1)
        for j in range(4):
            y=31-j*21; d=[76,84,78,63][j]
            digit(k,[(-12,y,0),(d*.35,y*1.12,0),(d*.66,y*1.22,-9),(d*.91,y*1.3,-24)],10-j*.35,up)
        digit(k,[(-64,20,0),(-47,46,-9),(-20,61,-16),(0,71,-25)],12,along,True)
    if name!="open":
        k.v=np.array(k.v)@frame(name)
    return k


def sleeve(watch):
    k=Kit(); k.swatches=SWATCHES
    def fold(p,a,j):
        x,y,z=p; d=1+.045*math.sin(4*a+j*.92)+.024*math.sin(7*a-j*.63)
        return x+6*math.sin(a*2+j*.25),y*d,z*d
    k.loft("cloth",[(x,r,r*1.02) for x,r in [(-340,72),(-291,76),(-275,72),(-262,76),(-241,68),(-215,69),(-181,63),(-169,66),(-159,61),(-129,57),(-119,61),(-104,55),(-90,58),(-79,49),(-65,45),(-41,40)]],arm=True,sides=24,warp=fold)
    for mat,a,b,r in [("embroidery",-116,-85,67),("rubber",-77,-12,43),("edge",-69,-38,47),("signal",-31,-26,45),("grain",-17,6,40)]:
        k.loft(mat,[(a,r-2,r-2),(a+2,r,r),(b-2,r,r),(b,r-2,r-2)],arm=True,sides=20)
    if not watch:
        k.pad("rubber",-54,0,46,30,51,9,.65)
        k.pad("rib",-55,0,51,6,34,2)
        return k
    k.pad("guard",-54,0,46,42,46,14,.5)
    start=len(k.v)
    k.pad("dial",-54,0,54,36,39,8,.48,16)
    for j in range(start,len(k.v)):
        x,y,z=k.v[j];k.uv[j]=(.125+(x+54)*.0056,.875-y*.0054)
    for y in (-20,20): k.pad("rubber",-55,y,55,12,5,6)
    k.pad("rib",-44,21,52,5,7,5)
    return k


def hands(out,work,pack):
    paths=glove_atlas(work,out)
    W=glb.Writer(); mat=W.material("field_glove",*paths); root=W.empty("hands")
    def part(name,kit,side,flip=False):
        v,n,uv,f,ao=kit.bake()
        if flip: v[:,2]*=-1; n[:,2]*=-1; f=f[:,::-1]
        origin=(1.2 if side=="r" else 0,0,-.6 if name.startswith("fore") else 0)
        parent=W.empty(name,origin,root)
        mesh=W.mesh(name+"_mesh",v,n,f,[mat]*len(f),uv=uv,color=np.column_stack([ao,np.ones(len(ao))]),parent=parent)
        print("GLOVE",name,len(f))
        return W.j["nodes"][mesh]
    def alias(name,mesh,side,fore=False):
        parent=W.empty(name,(1.2 if side=="r" else 0,0,-.6 if fore else 0),root)
        W.j["nodes"][parent]["children"]=[len(W.j["nodes"])]
        W.j["nodes"].append(dict(mesh,name=name+"_mesh"))
    for side,poses in (("l",["handguard","vertical","pump","pistol2","open","fist"]),("r",["grip","sidearm","stock","open"])):
        fore=part("fore_"+side,sleeve(side=="l"),side,side=="r")
        for i in range(1,4):alias(f"fore_{side}_{i}",fore,side,True)
        for i,pose in enumerate(poses):
            mesh=part("hand_"+side+"_"+pose,glove(pose),side,pose=="open" and side=="l")
            if i==0:
                for suffix in ("","_1","_2","_3"):alias("hand_"+side+suffix,mesh,side)
    W.save(work+"/hands_raw.glb"); pack(work+"/hands_raw.glb",out+"/hands.glb")


def moves(source, out, parent, frame, joint):
    """Local rotations relative to the bind pose, in three.js axes, with unrotated bind frames."""
    C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1))); clips = {}; total = 0
    for name, (file, loop) in CLIPS.items():
        for q in list(bpy.data.actions): bpy.data.actions.remove(q)
        for q in list(bpy.data.objects): bpy.data.objects.remove(q)
        bpy.ops.import_scene.gltf(filepath=f"{source}/m2m/{file}.glb"); rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]; a, b = bpy.data.actions[0].frame_range; length = b - a; step = 1 if length < 32 else 2 if length < 80 else 3; frames = max(2, int(round(length / step)) + 1); Q = np.zeros((frames, len(BONES), 4)); P = np.zeros((frames, 3)); sc = bpy.context.scene
        for i in range(frames):
            t = a + length * i / (frames - 1); sc.frame_set(int(t), subframe=t - int(t)); world = {}
            for bone in BONES:
                m = rig.matrix_world @ rig.pose.bones[bone].matrix; world[bone] = (C @ (m @ frame[bone].inverted()) @ C.inverted()).to_quaternion()
                if bone == "pelvis": P[i] = C.to_3x3() @ (m.translation)
            for k, bone in enumerate(BONES):
                p = parent[bone]; q = world[p].inverted() @ world[bone] if p in world else world[bone]; Q[i, k] = (q.x, q.y, q.z, q.w)
                if i and np.dot(Q[i, k], Q[i - 1, k]) < 0: Q[i, k] *= -1
        data = np.round(np.concatenate([Q.reshape(frames, -1) * 32767, P * 8192], 1)).astype("<i2").tobytes(); total += len(data); clips[name] = dict(frames=frames, seconds=round(length / 24, 4), loop=bool(loop), data=base64.b64encode(data).decode())
    at = [[round(float(c), 5) for c in (joint[b][0], joint[b][2], -joint[b][1])] for b in BONES]; json.dump(dict(bones=BONES, parents=[BONES.index(parent[b]) if parent[b] in BONES else -1 for b in BONES], bind=at, clips=clips), open(out + "/moves.json", "w"), separators=(",", ":")); print("MOVES", len(clips), "clips", total, "bytes")


def dummy(source, out, work, pack):
    """Department-store test mannequins with folded arms. Head and body are separate so heads can pop off."""
    G.clear(); bpy.ops.import_scene.gltf(filepath=source + "/m2m/model.glb"); rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]; o = [q for q in bpy.data.objects if q.type == "MESH" and q.parent == rig][0]; before = set(bpy.data.actions); keep = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=source + "/m2m/idle-foldarms.glb"); act = (set(bpy.data.actions) - before).pop(); src = [q for q in bpy.data.objects if q.type == "ARMATURE" and q not in keep][0]; bpy.context.scene.frame_set(4)
    for b in rig.pose.bones: b.rotation_mode = "QUATERNION"; b.matrix_basis = src.pose.bones[b.name].matrix_basis.copy()
    bpy.context.view_layer.update(); d = o.modifiers.new("d", "DECIMATE"); d.ratio = .17; bpy.context.view_layer.update(); deps = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps); me.transform(o.matrix_world); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); names = [g.name for g in o.vertex_groups]
    group = [names[max(v.groups, key=lambda g: g.weight).group] if len(v.groups) else "pelvis" for v in me.vertices]; me.shade_smooth(); W = glb.Writer(); W.material("paint", rough=1); top = max(v.co.z for v in me.vertices)
    def colour(i):
        g, z = group[i], me.vertices[i].co.z
        if g.startswith(("head", "neck")): return (.78, .66, .55, .30 * .499)
        if g.startswith(("hand", "index", "middle", "ring", "pinky", "thumb")): return (.76, .64, .53, .30 * .499)
        if g.startswith(("thigh", "calf")): return (.10, .12, .15, .8 * .499)
        if g.startswith(("foot", "ball")): return (.05, .035, .03, .35 * .499)
        return (.72, .70, .66, .85 * .499) 
    no = [tuple(c.vector) for c in me.corner_normals]; three = lambda p: (p[0], p[2], -p[1])
    for part in ("head", "body"):
        F = [p for p in me.polygons if (sum(group[i].startswith(("head", "neck")) for i in p.vertices) >= 2) == (part == "head")]; v, n, c = [], [], []; pivot = np.array((0, 1.55 if part == "head" else 0, 0))
        for p in F:
            for li, i in zip(p.loop_indices, p.vertices): v.append(np.array(three(me.vertices[i].co)) - pivot); n.append(three(no[li])); c.append(colour(i))
        W.mesh("dummy_" + part, v, n, [(k, k + 1, k + 2) for k in range(0, len(v), 3)], [0] * len(F), color=c)
    print("DUMMY", top, W.stats); W.save(work + "/dummy_raw.glb"); pack(work + "/dummy_raw.glb", out + "/dummy.glb")
