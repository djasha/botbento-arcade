"""Original field kits and first-person sleeves on the CC0 Mesh2Motion rig.
Grip poses use the CC0 Low Poly Modern Soldier gloves."""
import bpy, bmesh, base64, json, math, os
import numpy as np
from mathutils import Matrix, Vector
import glb
import weapons as G

BONES = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"] + [f"{b}_{s}" for s in "lr" for b in ("clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball")]
CLIPS = {"idle": ("rifle-idle", 1), "run": ("rifle-run", 1), "walk": ("rifle-walk", 1), "back": ("walk-backwards", 1), "left": ("strafe-left", 1), "right": ("strafe-right", 1), "sprint": ("sprint", 1), "crouch": ("crouch-idle", 1), "sneak": ("crouch-walk", 1), "air": ("jump-air", 1), "land": ("jump-land", 0), "slide": ("slide", 1), "deathA": ("death-a", 0), "deathB": ("death-b", 0), "deathC": ("death-c", 0), "win": ("victory", 1)}


def read(o, arm, deps, sub=0, keep=1.0):
    """World positions, faces and per-vertex group weights in the rest pose."""
    if sub: m = o.modifiers.new("sub", "SUBSURF"); m.levels = m.render_levels = sub; bpy.context.view_layer.update(); deps = bpy.context.evaluated_depsgraph_get()
    if keep < 1: m = o.modifiers.new("sub", "DECIMATE"); m.ratio = keep; bpy.context.view_layer.update(); deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    V = np.array([tuple(o.matrix_world @ v.co) for v in me.vertices]); F = [tuple(p.vertices) for p in me.polygons]; names = [g.name for g in o.vertex_groups]; W = []
    for v in me.vertices: W.append({names[g.group]: g.weight for g in v.groups if g.weight > .01 and g.group < len(names)} if o.parent_type != "BONE" else {o.parent_bone: 1.0})
    if sub or keep < 1: o.modifiers.remove(o.modifiers["sub"])
    return V, F, W


def curl(V, W, src, angles, thumb, spread=0.0):
    """Closes the fingers in the source rest pose. Works for both hands."""
    V = V.copy(); out = V.copy(); rot = lambda axis, a, p: Matrix.Translation(p) @ Matrix.Rotation(a, 4, axis) @ Matrix.Translation(-p)
    for sg, sx in (("R", 1), ("L", -1)):
        T = {}
        for f in range(1, 6):
            M = Matrix.Identity(4)
            for j in range(1, 4):
                n = f"dedo{f},{j}.{sg}"; p = Vector(src[n][0]); a = math.radians((thumb if f == 5 else angles[f - 1])[j - 1])
                axis = Vector((.55 * sx, .30, -.9)).normalized() * sx if f == 5 else Vector((0, 1, 0)) * sx
                M = M @ rot(axis, a * (1 if f != 5 else -1), p); T[n] = np.array(M)
        for i, w in enumerate(W):
            if (V[i, 0] > 0) != (sx > 0): continue
            tot, acc = 0, np.zeros(3); h = np.array([*V[i], 1])
            for g, k in w.items(): tot += k; acc += k * ((T[g] @ h)[:3] if g in T else V[i])
            if tot: out[i] = acc / tot
    return out


def prune(V, F, W, keep):
    used = sorted({i for f in keep for i in f}); at = {k: i for i, k in enumerate(used)}; return V[used], [tuple(at[i] for i in f) for f in keep], [W[i] for i in used]


# Shared tailor's palette. Each swatch has a gutter for mip filtering.
PALETTE = dict(ink="21252e", leather="674335", steel="59636b", gold="d7a353",
               team="c1c5bf", lamp="ffffff", patch="344639", trim="883136",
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
        if metal:
            wear = ((border < .09) & (grain > .5)) | ((x*3+y)%97 < 2)
            rgb[wear] += 64; relief[wear] += .4
        else:
            rgb[seam] += 65; relief[seam] += 1.2
        dy, dx = np.gradient(relief*.6)
        rgb *= (1 + .08*relief - .23*np.exp(-abs(border)*22))[...,None]
        mask = np.full_like(x, 0 if name == "lamp" else 255 if name == "team" else 128)
        arm = np.stack([1-.24*np.exp(-abs(border)*16), (.37 if metal else .58 if name == "leather" else .84)+.06*grain, np.full(x.shape, .78 if metal else 0)], 2)
        tiles.append(np.dstack([rgb/255,mask/255,.5-dx,.5+dy,np.ones_like(x),arm]))
    data = np.array(tiles).reshape(4,4,256,256,10).transpose(0,2,1,3,4).reshape(1024,1024,10)
    paths = [work+"/tailor_"+str(size)+k+".webp" for k in ("diff","nor","arm")]
    for p, im, q in zip(paths, (data[:,:,:4], data[:,:,4:7], data[:,:,7:]), (86,68,48)):
        G.webp(np.clip(im,0,1), p, q, (size,size), "-exact")
    return paths


class Kit:
    """Loft cross sections in millimetres about Y, or X for arms. +Z faces forward."""
    def __init__(self, far=False):
        self.far = far; self.v = []; self.f = []; self.uv = []; self.j = []; self.bone = "head"

    def loft(self, mat, rows, x=0, z=0, sides=12, square=.8, arm=False, warp=None):
        n = max(5, sides//2) if self.far else sides
        base = len(self.v); tile = list(PALETTE).index(mat)
        def power(a): return math.copysign(abs(a)**square,a)
        for i, row in enumerate(rows):
            h, w, d, *shift = row
            for j in range(n+1):
                a = (j/n-.5)*math.tau
                xx = x+w*power(math.sin(a)) + (shift[1] if len(shift)>1 else 0)
                zz = z+d*power(math.cos(a)) + (shift[0] if shift else 0)
                p = (h,-xx,zz) if arm else (xx,h,zz)
                if warp: p = warp(p,a,i)
                self.v.append(p); self.j.append(BONES.index(self.bone))
                self.uv.append(((tile%4+.0625+.875*j/n)/4,(tile//4+.9375-.875*i/(len(rows)-1))/4))
                k = len(self.v)-1
                if i and j: self.f.extend([(k-n-2,k-n-1,k),(k-n-2,k,k-1)])
        last = base+(len(rows)-1)*(n+1)
        for j in range(1,n-1): self.f.extend([(base,base+j+1,base+j),(last,last+j,last+j+1)])

    def pad(self, mat, x,y,z,w,h,d, box=.32, sides=8, **kw):
        b = min(w,h,d)*.17
        rows = [(y-h/2,w*.4,d*.4),(y-h/2+b,w/2,d/2),(y+h/2-b,w/2,d/2),(y+h/2,w*.4,d*.4)]
        if self.far: rows = [(y-h/2,w/2,d/2),(y+h/2,w/2,d/2)]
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


def outfit(i, far):
    k = Kit(far); loft, pad = k.loft,k.pad
    cloth = CLOTH[i]; pants = ["ink","denim","pine","sand"][i]
    scale = [.88,.95,1.24,1][i]; heavy = i==2
    k.bone = "pelvis"
    loft(pants,[(806,125,92),(900,171,119),(975,159,107),(1030,144,95)],z=-19)
    pad("leather",0,1000,-15,345,69,246,.68,16)
    pad("steel",0,1000,110,74,49,20)
    k.bone = "spine_02"
    loft(cloth,[(931,140,98),(1015,156,106),(1065,151*scale,109),(1110,139*scale,100),(1160,151*scale,110),(1250,164*scale,111)],z=-20)
    k.bone = "spine_03"
    loft(cloth,[(1150,139*scale,103),(1280,176*scale,119),(1390,202*scale,128),(1456,187*scale,101),(1501,86,83)],z=-24,sides=16)
    pad("ink",0,1300,-20,346*scale,324,274,.58,16)
    for side in (-1,1):
        pad("team",0,1320,side*139-19,325*scale,250,64,.50,12)
        pad("shell",0,1292,side*168-19,246*scale,156,31)
        for s in (-1,1):
            pad("leather",s*109*scale,1399,side*135-20,43,161,47)
            if not far: pad("steel",s*109*scale,1364,side*158-20,49,36,16)
        pad("lamp",0,1380,side*186-19,116,26,14)
    for j in range(4 if heavy else 3):
        x = (j-(1.5 if heavy else 1))*83
        pad(pants,x,1191,159,79,149,75)
        if not far:
            pad("leather",x,1233,191,76,54,23)
            pad("gold",x,1219,206,13,13,6)
    if i in (1,2):
        pad("shell",0,1276,-242,288*scale,362,163)
        pad("team",0,1300,-320,249*scale,253,43)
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
        pad("shell",s*157,958,-31,87,129,157)
        k.bone = "thigh"+suf
        x = 94*s; w = 85*scale
        loft(pants,[(513,64,72,22),(561,74,80,23),(593,71,78,19),(623,w,83,12),(708,w,96,10),(836,w+10,109),(918,w,100),(946,w*.73,83)],x,sides=14)
        pad("leather",x,699,7,w*2+12,42,201,.8,12)
        pad("shell" if i!=1 else "leather",x+s*w,742,-5,65,161,143)
        if not far: pad("trim",x+s*w,787,-5,72,41,149)
        k.bone = "calf"+suf
        loft(pants,[(150,60,69,-41),(242,69,74,-34),(267,65,69,-31),(306,72,78,-26),(421,72,78,-9),(516,65,73,20),(552,54,63,19)],x)
        pad("ink",x,506,85,143,179,85,.63)
        pad("team" if heavy else "steel",x,509,119,112,128,36,.5)
        if not far:
            for h in (475,510,545): pad("shell",x,h,139,73,10,8)
        pad("leather",x,184,-40,144,162,164,.79,12)
        pad("ink",x,239,-40,150,44,177,.8)
        k.bone = "foot"+suf
        loft("leather",[(23,73,151,25),(76,73,149,23),(98,68,121,0),(145,66,84,-38)],x,sides=14,square=.56)
        pad("ink",x,20,25,150,40,309,.48,12)
        if not far:
            for h in range(3): pad("shell",x,99+13*h,113-23*h,109,13,26)
        k.bone = "upperarm"+suf
        def sleeve(mat,rows):
            loft(mat,[(s*h,w,d) for h,w,d in (rows if s>0 else rows[::-1])],-1445,-67,arm=True)
        sleeve(cloth,[(131,57,61),(185,85*scale,92*scale),(236,82*scale,89*scale),(343,72*scale,80*scale),(400,60,63),(422,67,70),(480,52,55)])
        sleeve("team",[(174,81*scale,94*scale),(204,94*scale,105*scale),(288,89*scale,96*scale),(302,79*scale,88*scale)])
        sleeve("trim",[(303,81*scale,88*scale),(341,77*scale,84*scale)])
        if heavy: sleeve("steel",[(150,98,111),(195,136,143),(243,132,142)])
        k.bone = "lowerarm"+suf
        sleeve(cloth,[(445,44,49),(472,60,65),(528,64,67),(588,56,58),(671,49,50),(741,38,42)])
        sleeve("leather",[(615,59,60),(690,53,54)])
        sleeve("trim",[(690,53,54),(724,46,48)])
        if i==1 or heavy: sleeve("team",[(521,71,74),(539,74,77),(611,64,67)])
        k.bone = "hand"+suf
        pad("ink",s*778,1438,-66,124,69,100,.68)
        if far: pad("ink",s*844,1418,-66,58,86,94)
        else:
            for j in range(4):
                pad("leather",s*(847-abs(j-2)*6),1415,-102+j*24,49,82,23,.76)
            pad("ink",s*800,1402,-16,78,43,37,.8)
            pad("steel",s*796,1472,-66,53,15,79)
    head(k,i)
    return k


def head(k,i):
    loft,pad = k.loft,k.pad
    k.bone = "neck_01"
    pad("ink",0,1526,-11,161,198,164,.87)
    k.bone = "head"
    fabric = ["hood","wrap","shell","net"][i]
    loft("ink",[(1540,65,85),(1589,91,106),(1688,101,115),(1758,89,97),(1796,49,57)],z=10,sides=20)
    # Curved goggles with a notched lower edge.
    def glass(p,a,j):
        x,h,z = p
        return x,h + (15 if j<2 and abs(a)<.21 else 0) + 12*abs(math.sin(a)),z
    loft("steel",[(1650,101,123),(1658,111,137),(1712,114,134),(1723,106,129)],z=13,sides=24,warp=glass)
    loft("lamp",[(1662,106,133),(1666,113,138),(1701,113,138),(1708,108,132)],z=15,sides=24,warp=glass)
    if i != 0:
        # Opaque rear retention strap over the lens.
        loft("ink",[(1650,118,139),(1724,118,139)],z=-11,sides=24,warp=glass)
    loft(fabric if i in (1,3) else "shell",[(1552,62,68,36),(1588,84,104,24),(1639,99,121,19),(1667,90,117,10)],sides=16)
    if i in (0,2):
        pad("steel",0,1612,134,79,65,37,.63)
        for j in (-1,0,1): pad("ink",0,1612+j*13,153,52,7,6)
    if i==0:
        def opening(p,a,j):
            x,h,z = p
            return x,h+max(0,math.cos(a))**3*[0,75,147,80,39,12,0][j],z
        loft("hood",[(1500,164,157,-46),(1545,146,154,-47),(1592,135,166,-15),(1676,130,159,-9),(1742,122,145,-4),(1789,93,110,-9),(1820,33,46,-8)],sides=24,warp=opening)
        loft("trim",[(1500,166,160,-46),(1545,149,157,-47)],sides=24,warp=opening)
    elif i==1:
        loft("wrap",[(1704,110,130),(1750,115,130),(1798,84,95),(1818,32,43)],z=1,sides=20)
        pad("wrap",0,1683,-124,161,157,129,.96,16)
        loft("team",[(1721,119,138),(1755,116,135)],sides=18)
        for s in (-1,1):
            pad("ink",s*108,1666,0,55,139,111,.65,12)
            pad("gold",s*134,1669,0,23,100,83,.72)
            pad("shell",s*145,1669,0,13,79,63,.72)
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
        loft("pine",[(1718,113,138),(1763,114,134),(1807,85,102),(1818,41,47)],sides=18)
        pad("pine",0,1728,126,218,23,193,.69,16,warp=lambda p,a,j:(p[0],p[1]-p[0]**2*.0014,p[2]))
        pad("team",0,1770,133,88,49,19)
        pad("gold",0,1770,144,27,31,7)
    k.bone = "spine_03"
    if i!=2:
        def drape(p,a,j): return p[0],p[1]-max(0,math.cos(a))**4*(88-j*14),p[2]
        loft(fabric,[(1453,190,169),(1490,169,177),(1519,149,158),(1576,128,144),(1594,114,123)],sides=20,warp=drape)
        if i==3:
            for j in range(7): pad("chalk",j*17-51,1372+abs(j-3)*10,163,9,60,12)
    else: pad("steel",0,1505,-28,339,91,311,.65,16)


def wardrobe(out,work,joint,parent,pack):
    W = glb.Writer(); mat = W.material("operator",*atlas(work))
    inv = []
    for b in BONES:
        x,y,z = joint[b]; m = np.eye(4); m[:3,3] = (-x,-z,y); inv.append(m)
    par = [BONES.index(parent[b]) if parent[b] in BONES else -1 for b in BONES]
    for i in range(4):
        for far in (False,True):
            k = outfit(i,far); v,n,uv,f,ao = k.bake()
            j = np.zeros((len(v),4),int); j[:,0] = k.j
            weights = np.zeros_like(j,dtype=float); weights[:,0] = 1
            # Bind the jacket hem to the belt even on a deep climb or landing.
            hem = j[:,0] == BONES.index("spine_02")
            weights[hem,1] = np.clip((1.17-v[hem,1])/.16,0,1)
            weights[hem,0] -= weights[hem,1]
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
    W.save(work+"/operator_raw.glb"); pack(work+"/operator_raw.glb",out+"/operator.glb")


def build(source, out, work, pack):
    src_file = [f for f in os.listdir(source + "/guns/x_soldier") if f.endswith(".blend")][0]
    # Target skeleton and clips first; both files reset the scene.
    G.clear(); bpy.ops.import_scene.gltf(filepath=source + "/m2m/model.glb"); rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]; joint = {b.name: tuple(rig.matrix_world @ b.head_local) for b in rig.data.bones}; parent = {b.name: b.parent.name if b.parent else None for b in rig.data.bones}; frame = {b.name: rig.matrix_world @ b.matrix_local for b in rig.data.bones}
    moves(source, out, parent, frame, joint)
    bpy.ops.wm.open_mainfile(filepath=f"{source}/guns/x_soldier/{src_file}", load_ui=False, use_scripts=False); arm = bpy.data.objects["Esqueleto Univers.000"]; arm.data.pose_position = "REST"; bpy.context.view_layer.update(); deps = bpy.context.evaluated_depsgraph_get()
    src = {b.name: (tuple(arm.matrix_world @ b.head_local), tuple(arm.matrix_world @ b.tail_local)) for b in arm.data.bones}
    high = {n:read(bpy.data.objects[n], arm, deps, 1) for n in ("Mano.001",)}
    wardrobe(out,work,joint,parent,pack)
    hands(high, src, out, work, pack); dummy(source, out, work, pack)


def hands(high, src, out, work, pack):
    """First-person gloves and sleeves in grip space: x fingers, y thumb side, z palm side."""
    G.clear(); S = G.Soup(); s = .0885; V0, F0, W0 = high["Mano.001"]; poses = dict(l=([(52, 58, 34), (50, 60, 34), (48, 58, 34), (42, 52, 30)], (6, 14, 16)), r=([(66, 74, 44), (66, 76, 44), (62, 74, 42), (16, 26, 20)], (22, 30, 24)))
    wrist = np.array(src["HuesoMuneca.R"][0]); grip = wrist + np.array((1.28, -.12, -.62)); offset = {}
    for side, (ang, th) in poses.items():
        V = curl(V0, W0, src, ang, th); keep = [f for f in F0 if all(V0[i, 0] > 0 for i in f)]; P, F, W = prune(V, F0, W0, keep); L = (P - grip) * s; loc = np.stack([L[:, 0], -L[:, 1], -L[:, 2]], 1); m = np.array((1, 1, -1 if side == "r" else 1)); dx = 0 if side == "l" else 1.2
        # Canonical build space is y forward, z up; G.three() swaps it back on export.
        back = lambda q: np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1); hand = back(loc * m) + (dx, 0, 0); offset["hand_" + side], offset["fore_" + side] = (dx, 0, 0), (dx, .6, 0); flip = side == "r"; order = lambda fs: [f[::-1] for f in fs] if flip else fs
        S.add(hand, order(F), "hand_" + side, "glove")

        z = -1 if side == "r" else 1; top = lambda x, t, p: (x + dx, -p * z, t)
        G.prim(S, "hand_" + side, "armour", "box", top(-.012, .004, -.0705), (.056, .012, .058), (0, 0, 0), bevel=.004)
        for i, t in enumerate((.034, .013, -.009, -.030)): G.prim(S, "hand_" + side, "graphite", "box", top(.030, t, -.0665 + i * .001), (.022, .012, .016), (0, 0, 0), bevel=.004)
        G.prim(S, "fore_" + side, "graphite", "cyl", (dx - .012, .6, 0), (.036, .03), (0, 0, 90), 20, 1.0, .003); G.prim(S, "fore_" + side, "amber", "cyl", (dx - .024, .6, 0), (.0368, .004), (0, 0, 90), 20)
    o, order = G.assemble(S, smooth=70); print("HANDS", len(S.f), "tris"); paths, _ = G.bake(o, 2048, work, "hands", (74, 70, 58), (1024, 1024, 512)); W = glb.Writer(); G.export(W, o, order, paths, "hands", offset, None)
    # Reuse the high-detail grip geometry, adding a tailored sleeve and hand plate.
    paths = atlas(work,512); suit = W.material("sleeve",*paths)
    for side in "lr":
        sign = -1 if side=="r" else 1
        glove = next(n for n in W.j["nodes"] if n["name"]=="hand_"+side+"_mesh")
        for i in range(4):
            suffix = f"_{i}" if i else ""
            for part in ("hand_","fore_"):
                name = part+side+suffix
                if i:
                    parent = W.empty(name,G.three(offset[part+side]),0)
                    if part=="hand_":
                        idx = len(W.j["nodes"]); W.j["nodes"].append(dict(glove,name=name+"_mesh")); W.j["nodes"][parent]["children"] = [idx]
                else: parent = next(j for j,n in enumerate(W.j["nodes"]) if n["name"]==name)
                k = Kit()
                if part=="fore_":
                    k.loft(CLOTH[i],[(-406,73,76),(-311,77,76),(-286,70,69),(-252,74,70),(-202,66,67),(-132,63,61),(-92,58,58),(-17,44,45),(-5,38,39)],arm=True,sides=20)
                    k.loft("trim",[(-142,68,65),(-96,63,63)],arm=True,sides=20)
                    k.loft("leather",[(-94,63,62),(-78,65,64),(-42,53,55),(-28,49,51)],arm=True,sides=16)
                    k.loft("team",[(-68,63,64),(-54,59,61)],arm=True,sides=16)
                    if i==1:
                        k.pad("gold",-185,0,-67*sign,88,87,25)
                        k.pad("ink",-185,0,-82*sign,73,69,13)
                        k.pad("lamp",-185,0,-89*sign,49,9,3)
                    elif i==2: k.loft("steel",[(-287,78,76),(-258,87,84),(-154,72,72)],arm=True)
                    elif i==3: k.loft("net",[(-253,76,76),(-165,72,70)],arm=True,sides=20)
                else:
                    k.pad(["hood","gold","steel","pine"][i],-12,4,-78*sign,60,59,10)
                    for j in range(i+1): k.pad("team",-12,4+(j-i/2)*11,-84*sign,38,6,4)
                v,n,uv,f,ao = k.bake()
                W.mesh(name+"_detail",v,n,f,[suit]*len(f),uv=uv,parent=parent)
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
