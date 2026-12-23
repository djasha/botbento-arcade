"""Fitted CC0 MakeHuman clothing retargeted to the Mesh2Motion action rig.

First run python -I scripts/blockzero/operator_mesh.py SOURCE (NumPy, Pillow, SciPy).
SOURCE/mh has hm08 base.obj, default.mhskel, default_weights.mhw and the
MakeHuman data/targets/macrodetails directory. SOURCE/mhpacks has the expanded
CC0 packs from https://static.makehumancommunity.org/assets/assetpacks.html.
SOURCE/hands contains hands_raw.glb from hand_mesh.save, hands_0..3.webp,
hands_arm.webp and hands_nor.webp from hand_paint and grips.json from grips.py.
Only numeric arrays and textures pass to Blender. No plugins or asset scripts.
"""
import json, math
from pathlib import Path
import numpy as np

SYSTEM="makehuman_system_assets"
PARTS={
    "shirt": ("shirts01","clothes/toigo_fisherman_sweater",None,None),
    "pants": ("pants01","clothes/toigo_wool_pants",None,None),
    "boots": ("shoes01","clothes/toigo_ankle_boots_male","BootsAnkleM.png","BootsAnkle-norm.png"),
    "helmet": ("hats02","clothes/mrgreaterthan_m1_helmet","M1Helmet_diffuse.png","M1Helmet_normal.png"),
    "eyes": (SYSTEM,"eyes/low-poly","../materials/brown_eye.png",None),
}
SKINS=["cutoff3d_indian_female_skin","toigo_light_skin_female_bronze","jartur69_middleage_slavic_male_with_genitals_and_beard","toigo_light_skin_male_bronze"]


def obj(path,body=False):
    v=[]; uv=[]; f=[]; g=""
    for line in path.read_text().splitlines():
        a=line.split()
        if not a: continue
        if a[0]=="v": v.append(list(map(float,a[1:4])))
        if a[0]=="vt": uv.append((float(a[1]),1-float(a[2])))
        if a[0]=="g": g=a[1]
        if a[0]=="f" and (not body or g=="body"):
            corners=[tuple(int(c)-1 for c in t.split("/")[:2]) for t in a[1:]]
            for i in range(2,len(corners)): f.append((corners[0],corners[i-1],corners[i]))
    idx=np.array(f)
    return np.array(v),idx[:,:,0],np.array(uv)[idx[:,:,1]]


def read_part(folder):
    path=next(folder.glob("*.mhclo")); text=path.read_text()
    # Never interpret paths or code from an asset definition.
    mesh=next(folder.glob("*.obj"))
    for header in (text[:800],mesh.read_text()[:800]):
        if "cc0" not in header.lower().replace("-","") or "agpl" in header.lower():
            raise ValueError(f"Expected CC0 on both proxy and mesh: {path}")
    v,f,uv=obj(mesh)
    lines=text.split("verts 0")[1].strip().splitlines()[:len(v)]
    bind=np.array([list(map(float,l.split())) if len(l.split())>1 else [int(l),0,0,1,0,0,0,0,0] for l in lines])
    scale=[list(map(float,text.split(axis+"_scale ")[1].splitlines()[0].split())) for axis in "xyz"]
    return f,uv,bind[:,:3].astype(int),bind[:,3:6,None],bind[:,6:9],scale


def prepare(src,looks=range(4)):
    from PIL import Image
    mh=src/"mh"; packs=src/"mhpacks"
    rig=json.loads((mh/"default.mhskel").read_text())
    weights=json.loads((mh/"default_weights.mhw").read_text())["weights"]
    rest,faces,uv=obj(mh/"base.obj",True)
    W=np.zeros((len(rest),len(weights)))
    for j,values in enumerate(weights.values()):
        for v,w in values: W[v,j]=w
    images={}; parts={}
    for key,(pack,folder,diff,norm) in PARTS.items():
        root=packs/pack/folder; parts[key]=read_part(root)
        size=256 if key=="eyes" else 512
        for file,suffix in [(diff,""),(norm,"_n")]:
            if file: images[key+suffix]=np.asarray(Image.open(root/file).convert("RGB").resize((size,size),Image.Resampling.LANCZOS))
    for i in looks:
        name=SKINS[i]; pack="skins01" if i<2 else "skins02"
        root=packs/pack/"skins"/name
        mat=(root/(name+".mhmat")).read_text()
        if json.loads((packs/pack/"packs"/(pack+".json")).read_text())[name]["license"]!="CC0" or "agpl" in mat.lower():
            raise ValueError(name)
        tex=Image.open(root/Path(mat.split("diffuseTexture ")[1].splitlines()[0].strip()).name)
        # The atlas contains only the facial UV island.
        images["face"+str(i)]=np.asarray(tex.crop((int(tex.width*.65625),int(tex.height*.25),tex.width,int(tex.height*.75))).convert("RGB").resize((512,512),Image.Resampling.LANCZOS))
        sex="female" if i<2 else "male"; body=rest.copy()
        a,b=[(.21,.32),(.11,.13),(.22,.14),(.41,.10)][i]
        morphs=[("african",a),("asian",b),("caucasian",1-a-b)]
        for target,amount in [(f"{race}-{sex}-young",amount) for race,amount in morphs]+[(f"universal-{sex}-young-maxmuscle-averageweight",[.42,.27,.86,.44][i])]:
            path=mh/"macrodetails"/(target+".target")
            if "CC0" not in path.read_text()[:500]: raise ValueError(path)
            delta=np.loadtxt(path); body[delta[:,0].astype(int)]+=amount*delta[:,1:4]
        joints={name:np.array([body[rig["joints"][bone[end]]].mean(0) for end in ("head","tail")]) for name,bone in rig["bones"].items()}
        save={"names":np.array(list(weights)),**joints}
        def emit(key,v,w,f,tex):
            used,back=np.unique(f,return_inverse=True)
            save[key+"_v"]=v[used]; save[key+"_w"]=w[used]; save[key+"_f"]=back.reshape(-1,3); save[key+"_uv"]=tex
        mask=(body[faces,1].min(1)>joints["neck01"][0,1]-.52)
        emit("face",body,W,faces[mask],uv[mask])
        for key,(f,tex,ind,bary,offset,scale) in parts.items():
            size=[abs(body[int(a),j]-body[int(b),j])/length for j,(a,b,length) in enumerate(scale)]
            v=(body[ind]*bary).sum(1)+offset*size
            w=np.maximum(0,(W[ind]*bary).sum(1))
            emit(key,v,w,f,tex)
        np.savez(src/f"person{i}.npz",**save)
    np.savez(src/"wardrobe.npz",**images)


# Shared tailor's palette. Each swatch has a gutter for mip filtering.
PALETTE = dict(ink="34373b", leather="79523b", steel="60696a", gold="b18c60",
               team="c2c3bf", flag="ede6cc", patch="46513c", trim="982932",
               sand="c3a37b", pine="687053", chalk="fffbef", denim="4f6071",
               net="ddd6bf", hood="728073", wrap="703c4a", shell="485257")
def swatches():
    # Hand-drawn cross stitches, fishnet, olive sprig and pebbled leather.
    rng = np.random.default_rng(29); tiles = []
    y, x = np.indices((256, 256)); u = (x - 16) / 224; v = (y - 16) / 224
    border = np.minimum(v, 1-v)
    for name, hexcol in PALETTE.items():
        rgb = np.broadcast_to(np.array(list(bytes.fromhex(hexcol)), float), (*x.shape, 3)).copy()
        metal = name in ("steel", "gold"); grain = rng.standard_normal(x.shape)
        weave = np.sin(x*1.4 + y*.6) * np.cos(y*1.65 - x*.3)
        relief = .18*grain + (.14 if metal else .55)*weave
        # Faded high points and soil in the twill. Independent large and small scales.
        field = np.sin(x*.054+np.sin(.06*y))*np.cos(.08*y+.03*x) + .57*np.sin(.19*x-.093*y)
        if name=="flag":
            rgb[v<1/3]=[26,23,28]; rgb[v>2/3]=[23,134,80]
            rgb[u<.42-.84*abs(v-.5)]=[209,40,57]
            rgb[(border<.045)|(np.minimum(u,1-u)<.027)]=[36,35,30]
        if name == "net":
            a, b = (x+y//3)%15, (x-y//3)%15
            rgb[(a < 3) | (b < 3) | ((a < 6) & (b < 6)) | (y%56 < 4)] = [37,32,36]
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
        if name=="chalk":
            rgb[:]=[37,62,65]
        if name in ("pine","hood","sand","shell","ink","team","denim"):
            cloth=np.sin(x*.46+y*1.72)*np.sin(y*1.6-x*.34)
            rib=(x%31<3)|(y%31<3)
            stitch=(abs(border-.066)<.01)&(x%11<7)
            piping=np.exp(-((border-.021)/.019)**2)
            relief+=.82*cloth-.29*rib+stitch*.86+piping*1.2
            rgb+=(34*stitch+21*piping+grain*5)[...,None]
            rgb*=(1+.054*cloth-.105*rib-.32*np.exp(-np.abs(border)*15))[...,None]
        rgb*=(1+.08*field+.08*grain)[...,None]
        if name=="steel":
            rgb[(grain>.6)&(border<.09)] += 38
        dy,dx=np.gradient(relief*.35)
        rough=.21 if name=="chalk" else .34 if metal else .57 if name=="ink" else .86
        arm=np.stack([1-.13*np.exp(-abs(border)*20),rough+.05*grain, np.full(x.shape,.65 if metal or name=="chalk" else 0)],2)
        mask=np.full_like(x,255 if name=="team" else 128)
        tiles.append(np.dstack([rgb/255,mask/255,.5-dx,.5+dy,np.ones_like(x),arm]))
    return np.array(tiles).reshape(4,4,256,256,10).transpose(0,2,1,3,4).reshape(1024,1024,10)


TILES=dict(shirt=(1024,0,1024),pants=(0,1024,1024),helmet=(1024,1536,512),
           boots=(1536,1024,512),eyes=(1536,1536,256),
           **{f"face{i}":(512*(i%2),512*(i//2),512) for i in range(4)})


def atlas(src):
    from PIL import Image,ImageDraw
    from scipy.ndimage import distance_transform_edt
    from hand_paint import LOOKS,SLEEVE,noise
    field=Image.new("RGB",(1280,1280))
    for i in range(len(LOOKS)):
        im=Image.open(src/f"hands/hands_{i}.webp")
        field.paste(im.convert("RGB").resize((640,640),Image.Resampling.LANCZOS),(640*(i%2),640*(i//2)))
    field.save(src/"field.webp",quality=90,method=5)
    for name,quality in [("nor",83),("arm",80)]:
        im=Image.open(src/f"hands/hands_{name}.webp")
        im.resize((768,768),Image.Resampling.LANCZOS).save(src/f"field_{name}.webp",quality=quality,method=5)
    np.save(src/"sleeves.npy",[list(bytes.fromhex(look[4])) for look in LOOKS])
    rng=np.random.default_rng(372)
    data=np.zeros((2048,2048,10),np.float32)
    data[:,:,3]=128/255
    data[:,:,4:9]=[.5,.5,1,1,.82]
    data[1024:1536,1024:1536]=swatches().reshape(512,2,512,2,10).mean((1,3))
    # Transfer the wristwatch dial from the forearm strip to the kit atlas.
    for suffix,channels in [("0",slice(0,3)),("arm",slice(7,10))]:
        im=Image.open(src/f"hands/hands_{suffix}.webp").convert("RGB")
        box=tuple(round(a*im.width) for a in (.642,SLEEVE+.122,.758,SLEEVE+.238))
        data[1536:1792,1792:2048,channels]=np.array(im.crop(box).resize((256,256),Image.Resampling.LANCZOS))/255
    with np.load(src/"wardrobe.npz") as images:
        for key,(x,y,size) in TILES.items():
            patch=data[y:y+size,x:x+size]
            if key in images: rgb=images[key].astype(float)
            dy,dx=np.indices((size,size)); grain=rng.normal(size=(size,size))
            weave=np.sin(2.24*dx+.3*dy)*np.cos(2.3*dy)
            if key in ("shirt","pants"):
                # Follow the actual garment charts with double topstitching.
                mask=Image.new("L",(size,size))
                draw=ImageDraw.Draw(mask)
                with np.load(src/"person2.npz") as person:
                    for tri in person[key+"_uv"]:
                        draw.polygon([tuple(p) for p in tri*size],fill=1)
                edge=distance_transform_edt(np.asarray(mask))
                seam=np.exp(-((edge-4)/1.35)**2)+np.exp(-((edge-8)/1.2)**2)
                stitch=seam*((dx+dy*1.3)%7<5)
                field=noise(dx.shape,56,492)
                fleck=noise(dx.shape,14,260)
                pattern=np.tanh(4*(field+.25*fleck))+.42*np.sign(fleck-.35)
                crease=np.exp(-((field+.15*fleck)/.18)**2)
                grey=179+14*pattern+grain*7+weave*5-9*crease+18*stitch-22*np.exp(-edge*.25)
                rgb=grey[:,:,None]
                dy1,dx1=np.gradient(.48*stitch-.73*crease+field*.85+fleck*.35)
                patch[:,:,4]+=.5*dx1+.086*weave
                patch[:,:,5]-=.5*dy1
            if key=="eyes":
                for x,y in [(74,181),(181,76)]:
                    iris=(dx-x)**2+(dy-y)**2<31**2
                    rgb[iris]=rgb[iris]*[.49,.64,.68]+[2,7,6]
                    rgb+=254*np.exp(-((dx-x+8)**2+(dy-y+8)**2)/14)[:,:,None]
            if key=="helmet":
                weather=noise(dx.shape,37,18)
                rgb=rgb*1.12+[11,10,9]+(grain*6+weather*6)[:,:,None]
                rgb+=np.clip((weather+grain*.29-2.4)*39,0,45)[:,:,None]
                patch[:,:,8]=.65
            if key=="boots": rgb=rgb*1.39+grain[:,:,None]*4
            if key.startswith("face"):
                # Brow ridge in hm08 island coordinates. Feather individual hairs.
                a=abs(dy-272)
                h=dx-(248-.32*(a-20)+.018*(a-29)**2)
                alpha=np.exp(-(h/(4.7 if key in ("face0","face1") else 6.2))**2)
                alpha*=np.clip((a-9)/6,0,1)*np.clip((58-a)/14,0,1)
                rgb*=1-(np.clip(.94+grain*.16,0,1)*alpha)[:,:,None]
                rgb*=1-.34*np.exp(-((dx-375)/3)**2-(a/29)**6)[:,:,None]
                rgb*=1-.26*np.exp(-((dx-264)/16)**2-((a-33)/24)**2)[:,:,None]
                rgb*=1-.34*np.exp(-((dx-264-.011*(a-33)**2)/2.1)**2-((a-33)/17)**4)[:,:,None]
                rgb=rgb*.78+.22*rgb.mean(2,keepdims=True)+grain[:,:,None]*3.9
                if key=="face2":
                    # A graduated beard with a clear lip line and a trimmed cheek.
                    beard=dx-(408-1.24*a+9*np.sin(.052*a))
                    moustache=np.exp(-((dx-352-.011*a**2)/8)**2-(a/34)**4)
                    t=np.maximum(np.clip((beard+grain*4)/16,0,1),moustache)
                    t*=np.clip((((dx-374)/14)**2+(a/29)**2-1)*2,0,1)
                    t*=np.clip((129-a)/30,0,1)
                    rgb=rgb*(1-.75*t[:,:,None])+t[:,:,None]*(grain[:,:,None]*14+[9,6,5])
            patch[:,:,:3]=rgb/255
            if key+"_n" in images and key!="shirt": patch[:,:,4:7]=.5+(images[key+"_n"]/255-.5)*.76
            if key=="pants": patch[:,:,4]+=.083*weave
            if key!="eyes":
                patch[:,:,5]+=.046*grain
                patch[:,:,8]+=.057*grain
            if key.startswith("face"): patch[:,:,8]-=.13
            if key=="eyes": patch[:,:,8]=.23
            if key=="boots": patch[:,:,8]-=.18
    for kind,im,q,size in [("diff",data[:,:,:4],83,2048),("nor",data[:,:,4:7],76,1536),("arm",data[:,:,7:],67,1024)]:
        img=Image.fromarray(np.uint8(np.clip(im*255,0,255)))
        img.resize((size,size),Image.Resampling.LANCZOS).save(src/(kind+".webp"),quality=q,method=5)


if __name__=="__main__":
    import sys
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    folder=Path(sys.argv[1])
    prepare(folder)
    atlas(folder)
    sys.exit()

import bpy, bmesh, base64
from mathutils import Matrix, Vector
import glb
import weapons as G

BONES = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"] + [f"{b}_{s}" for s in "lr" for b in ("clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball")]
CLIPS = {"idle": ("rifle-idle", 1), "run": ("rifle-run", 1), "walk": ("rifle-walk", 1), "back": ("walk-backwards", 1), "left": ("strafe-left", 1), "right": ("strafe-right", 1), "sprint": ("sprint", 1), "crouch": ("crouch-idle", 1), "sneak": ("crouch-walk", 1), "air": ("jump-air", 1), "land": ("jump-land", 0), "slide": ("slide", 1), "deathA": ("death-a", 0), "deathB": ("death-b", 0), "deathC": ("death-c", 0), "win": ("victory", 1),
         "throw": ("grenade-throw", 0), "melee": ("melee-hook", 0), "reload": ("rifle-reload", 0), "hit": ("hit-chest", 0)}

class Kit:
    """Loft cross sections in millimetres about Y, or X for arms. +Z faces forward."""
    def __init__(self, far=False):
        self.swatches = list(PALETTE); self.far = far; self.v = []; self.f = []; self.uv = []; self.j = []; self.bone = "head"

    def loft(self, mat, rows, x=0, z=0, sides=12, square=.8, arm=False, warp=None, closed=True):
        n = max(4, sides//2) if self.far else sides
        base = len(self.v); tile = self.swatches.index(mat)
        def power(a): return math.copysign(abs(a)**square,a)
        for i, row in enumerate(rows):
            h, w, d, *shift = row
            for j in range(n+1):
                a = (j/n-.5)*math.tau + (math.pi/n if n==4 or (self.swatches != SWATCHES and square<.62) else 0)
                xx = x+w*power(math.sin(a)) + (shift[1] if len(shift)>1 else 0)
                zz = z+d*power(math.cos(a)) + (shift[0] if shift else 0)
                p = (h,-xx,zz) if arm else (xx,h,zz)
                if warp: p = warp(p,a,i)
                self.v.append(p); self.j.append(BONES.index(self.bone))
                self.uv.append(((tile%4+.0625+.875*j/n)/4,(tile//4+.9375-.875*i/(len(rows)-1))/4))
                k = len(self.v)-1
                if i and j: self.f.extend([(k-n-2,k-n-1,k),(k-n-2,k,k-1)])
        last = base+(len(rows)-1)*(n+1)
        for j in range(1,n-1):
            self.f.append((base,base+j+1,base+j))
            if closed: self.f.append((last,last+j,last+j+1))

    def pad(self, mat, x,y,z,w,h,d, box=.32, sides=8, **kw):
        b = min(w,h,d)*.17
        rows = [(y-h/2,w*.435,d*.435),(y-h/2+b,w/2,d/2),(y+h/2-b,w/2,d/2),(y+h/2,w*.435,d*.435)]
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


def badge(k,mat,center,u,v):
    """Embroidered field with planar UVs. u cross v points out of the garment."""
    p=np.array(center); u=np.array(u)*.5; v=np.array(v)*.5; tile=k.swatches.index(mat)
    start=len(k.v)
    for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]:
        k.v.append(p+u*a+v*b); k.j.append(BONES.index(k.bone))
        k.uv.append(((tile%4+.5+.43*a)/4,(tile//4+.5-.43*b)/4))
    k.f.extend([(start,start+1,start+2),(start,start+2,start+3)])


def binding(k,p,f,uv,weights,colours,arm,scout):
    """Cut identification tape and knee straps into the garment. Share
    locations and skin influences across the seams to prevent poke-through."""
    axis=0 if arm else 1
    bounds=([277,347,375] if scout else [277,347]) if arm else [421,449,704,738] if not k.far else [421,449]
    mats=["team","trim"] if arm else ["ink",None,"ink"]
    field=np.column_stack([p,uv,weights,colours])
    def split(poly,limit):
        lo=[]; hi=[]; a=poly[-1]
        for b in poly:
            u,v=abs(a[axis]),abs(b[axis])
            if (u<limit)!=(v<limit):
                edge=a+(b-a)*((limit-u)/(v-u))
                lo.append(edge); hi.append(edge)
            (lo if v<limit else hi).append(b)
            a=b
        return lo,hi
    def panel(poly,mat):
        if len(poly)<3: return
        start=len(k.v)
        for j,row in enumerate(poly):
            x,y,z=row[:3]
            k.v.append(row[:3]); k.weights.append(row[5:-3])
            if mat is None or mats[mat] is None:
                k.uv.append(row[3:5]); k.colours.append(row[-3:])
            else:
                tile=k.swatches.index(mats[mat])
                angle=math.atan2(y-1444,z+70) if arm else math.atan2(abs(x)-89,z-3)
                u=.5+angle/math.tau; v=(abs(row[axis])-bounds[mat])/(bounds[mat+1]-bounds[mat])
                k.uv.append((.5+(tile%4+.08+.84*u)/16,.5+(tile//4+.08+.84*v)/16))
                k.colours.append([.57]*3)
            if j>1: k.f.append((start,start+j-1,start+j))
    val=abs(p[f,axis])
    crossing=(val.max(1)>bounds[0])&(val.min(1)<bounds[-1])
    for triangle in f[crossing]:
        poly=field[triangle]
        for j,bound in enumerate(bounds):
            left,poly=split(poly,bound)
            panel(left,j-1 if j else None)
            if not poly: break
        panel(poly,None)
    return f[~crossing]


def basis(a,b,pole):
    axis=unit(b-a); cross=unit(np.cross(axis,pole))
    return np.stack([axis,np.cross(cross,axis),cross],1)


def retarget(v,a,b,p,q,axis,up,width=100):
    m=(v-a)@basis(a,b,axis)
    m*=np.array([np.linalg.norm(q-p)/np.linalg.norm(b-a),width,width])
    return p+m@basis(p,q,up).T


def reduce_mesh(v,f,uv,w,budget):
    """Collapse in posed space, interpolating UVs and skin weights together."""
    if len(f)>budget:
        mesh=bpy.data.meshes.new("cloth")
        mesh.from_pydata((v*.001).tolist(),[],f.tolist())
        mesh.uv_layers.new().data.foreach_set("uv",np.ascontiguousarray(uv,np.float32).ravel())
        obj=bpy.data.objects.new("cloth",mesh); bpy.context.collection.objects.link(obj)
        # Preserve topology through the collapse. A nearest-surface transfer
        # can pick up the other leg's weights at tight inner-thigh folds.
        groups=[obj.vertex_groups.new(name=str(b)) for b in range(w.shape[1])]
        for j,b in zip(*np.nonzero(w>.0001)):
            groups[b].add([int(j)],float(min(1,w[j,b])),"REPLACE")
        dec=obj.modifiers.new("reduce","DECIMATE"); dec.ratio=budget/len(f); dec.use_collapse_triangulate=True
        evaluated=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        result=evaluated.data
        v=np.array([p.co[:] for p in result.vertices])*1000
        f=np.array([t.vertices[:] for t in result.polygons])
        uv=np.array([p.uv[:] for p in result.uv_layers[0].data]).reshape(-1,3,2)
        w=np.zeros((len(v),len(groups)))
        for j,p in enumerate(result.vertices):
            for group in p.groups: w[j,group.group]=group.weight
        w/=np.maximum(.0001,w.sum(1,keepdims=True))
        bpy.data.objects.remove(obj,do_unlink=True); bpy.data.meshes.remove(mesh)
    corners,index=np.unique(np.column_stack([f.ravel(),uv.reshape(-1,2)]),axis=0,return_inverse=True)
    ids=corners[:,0].astype(int)
    return v[ids],index.reshape(-1,3),corners[:,1:],w[ids]


def clothing(k,i,m,key,limit):
    v=m[key+"_v"]; f=m[key+"_f"]; uv=m[key+"_uv"]; w=m[key+"_w"]
    names=m["names"]; weights=np.zeros((len(v),len(BONES)))
    def influence(*prefix):
        return w[:,[name.startswith(prefix) for name in names]].sum(1)
    def joint(name): return m[name][0]
    eye=joint("eye.L")*[0,1,1]
    if key in ("face","helmet","eyes"):
        p=(v-eye)*[105,102,103]+[0,1688,96]
        weights[:,5]=1
        if key=="helmet":
            # M1's separate knotted net has more than 30k vertices. Keep the
            # solid steel shell and elastic band underneath it, without netting.
            keep=(f.min(1)>=30464)&(p[f,1].min(1)>1692)
            f=f[keep]; uv=uv[keep]
            shell=p[np.unique(f)]
            lo,hi=shell.min(0),shell.max(0)
            p=(p-(lo+hi)/2)*[225,113,280]/(hi-lo)+[0,1766,18]
        if key=="face":
            jaw=np.clip((1670-p[:,1])/65,0,1)
            p[:,0]*=1+jaw*[-.057,.061,.048,-.024][i]
            p[:,2]+=np.exp(-(p[:,0]/17)**2-((p[:,1]-1650)/19)**2)*[2,-2,3,6][i]
            keep=(p[f,1].min(1)>1518)&(p[f,1].max(1)<1761)
            keep&=(abs(p[f,0]).max(1)<101)
            f=f[keep]; uv=uv[keep]
            uv=(uv-[.65625,.25])/[.34375,.5]
            uv[((uv<0)|(uv>1)).any((1,2))]=[.45,.55]
            # Keep the lips sealed as the decimator removes the mouth interior.
            lips=(abs(p[:,0])<30)&(p[:,2]>72)&(abs(p[:,1]-1613)<8)
            p[lips,1]=1613+(p[lips,1]-1613)*.64
            if i==2:
                # Beard adds a few millimetres to the jaw and chin.
                beard=np.clip((1630-p[:,1])/48,0,1)*np.clip((p[:,2]+3)/62,0,1)
                p[:,2]+=beard*6
                p[:,1]-=beard*5
            key+=str(i)
            weights[:,5]=np.clip((p[:,1]-1485)/95,0,1)
            weights[:,4]=1-weights[:,5]
    elif key=="shirt":
        shoulder=joint("upperarm01.L")
        p=(v-shoulder*[0,1,1])*[96,502/(shoulder[1]-joint("upperleg01.L")[1]),102]+[0,1446,-40]
        weights[:,3]=influence("spine01","spine02","breast","neck","jaw","head")
        weights[:,2]=influence("spine03","spine04"); weights[:,1]=influence("spine05")
        weights[:,0]=influence("pelvis","upperleg")
        for side,s,b in [("L",1,7),("R",-1,15)]:
            upper,elbow,wrist=[joint(a+"."+side) for a in ("upperarm01","lowerarm01","wrist")]
            shoulder=np.array([174*s,1446,-65]); bend=np.array([470*s,1444,-73]); cuff=np.array([758*s,1439,-68])
            pole=unit(elbow-upper)-unit(wrist-elbow)
            arm=retarget(v,upper,elbow,shoulder,bend,pole,[0,0,-1])
            fore=retarget(v,elbow,wrist,bend,cuff,pole,[0,0,-1])
            def armweight(*pref):
                return w[:,[a.startswith(pref) and a.endswith("."+side) for a in names]].sum(1)
            weights[:,b-1]=armweight("clavicle","shoulder")
            weights[:,b]=armweight("upperarm")
            weights[:,b+1]=armweight("lowerarm","wrist","metacarpal")
            amount=weights[:,b:b+2].sum(1)
            t=np.clip(weights[:,b+1]/np.maximum(.001,amount),0,1)
            posed=arm+(fore-arm)*t[:,None]
            p+=(posed-p)*np.minimum(1,amount[:,None])
        x,y,z=p.T; r=abs(x)
        # Room at the biceps, dart at the inside elbow, narrow tabbed cuffs.
        sleeve=np.clip((r-162)/90,0,1)
        fold=np.exp(-((r-461)/108)**2)+.74*np.exp(-((r-240)/72)**2)+.65*np.exp(-((r-675)/63)**2)
        phase=.122*r+.031*z+.042*y
        loose=sleeve*(.14+.097*fold*(np.sin(phase)+.52*np.sin(phase*1.81)))
        p[:,1]+=loose*(y-1444)
        p[:,2]+=loose*(z+69)
        cuff=np.clip((r-643)/65,0,1)
        p[:,0]-=np.sign(x)*32*cuff
        p[:,1]-=(y-1440)*.19*cuff
        p[:,2]-=(z+68)*.19*cuff
        p[:,2]+=6*np.sin(.124*y+.016*x)*np.exp(-((y-1050)/94)**2)
    else:
        hip,knee,ankle=[joint(a+".L") for a in ("upperleg01","lowerleg01","foot")]
        y=v[:,1]; s=np.sign(v[:,0])
        p=v.copy()
        p[:,0]=v[:,0]*100-s*np.interp(y,[ankle[1],knee[1],hip[1],hip[1]+.4],
            [ankle[0]*100-89,knee[0]*100-89,hip[0]*100-89,0])*np.minimum(1,abs(v[:,0])/.9)
        p[:,1]=np.interp(y,[m["boots_v"][:,1].min(),ankle[1],knee[1],hip[1],hip[1]+2],[0,98,526,932,1135])
        p[:,2]=v[:,2]*100-np.interp(y,[ankle[1],knee[1],hip[1],hip[1]+1],[ankle[2]*100+48,knee[2]*100-19,hip[2]*100,29])
        if key=="boots":
            # Align the lasted shoe with the ball joint. Thicken the uppers
            # over the trouser hem and leave clearance for the rubber sole.
            high=np.clip((p[:,1]-60)/80,0,1)
            p[:,0]=89*s+(p[:,0]-(101-5*high)*s)*(1.11+.5*high)
            p[:,2]=-46+(p[:,2]+46)*(1+.13*(i<2)+.26*high)
            p[:,1]=p[:,1]*.94+15
        if key=="pants":
            p[:,2]+=5*np.sin(.12*p[:,1]+.032*p[:,0])*np.exp(-((p[:,1]-513)/105)**2)
            taper=np.clip((p[:,1]-890)/95,0,1)
            p[:,2]-=taper*(32+.13*p[:,2])
            cuff=np.clip((243-p[:,1])/70,0,1)
            p[:,0]=s*89+(p[:,0]-s*89)*(1-.38*cuff)
            p[:,2]=-35+(p[:,2]+35)*(1-.38*cuff)
            p[:,1]+=cuff*45
            gathers=np.exp(-((p[:,1]-243)/88)**2)+.7*np.exp(-((p[:,1]-520)/96)**2)
            gathers+=.62*np.exp(-((p[:,1]-820)/88)**2)
            phase=.115*p[:,1]+.047*p[:,0]+.029*p[:,2]
            ease=.21*np.clip((875-p[:,1])/95,0,1)
            fold=1+ease+gathers*(.107*np.sin(phase)+.056*np.sin(phase*1.9))
            fold+=.16*np.exp(-((p[:,1]-227)/32)**2)
            p[:,0]=s*89+(p[:,0]-s*89)*fold
            p[:,2]*=fold
            p[:,1]=np.minimum(p[:,1],990+np.maximum(0,p[:,1]-990)*.15)
        weights[:,0]=influence("pelvis","spine")
        for side,b in [(1,10),(-1,18)]:
            weights[:,b]=influence("upperleg")*(side==s)
            weights[:,b+1]=influence("lowerleg")*(side==s)
            weights[:,b+2]=influence("foot","toe")*(side==s)
    if key in ("shirt","pants"):
        # Fit both layers to one elliptical waist block at the belt line.
        x,y,z=p.T
        a,b=k.waist
        target=1/np.maximum(.5,np.hypot(x/a,(z+28)/b))
        tight=np.clip((89-abs(y-979))/51,0,1)
        factor=1+tight*(target-1)
        p[:,0]*=factor
        p[:,2]=(z+28)*factor-28
        weights*=1-tight[:,None]
        weights[:,0]+=tight
    p,f,uv,weights=reduce_mesh(p,f,uv,weights,limit)
    # Remove lining enclosed by the carrier and the hidden rear halves of
    # the eyeballs. Keep an overlap at moving seams for the extreme poses.
    x,y,z=p.T
    if key=="shirt":
        inside=(abs(x)<101)&(y>1090)&(y<1330)
        f=f[~inside[f].all(1)]
    if key=="eyes": f=f[~(z[f]<99).all(1)]
    if key=="boots": f=f[~(y[f]<27).all(1)]
    colours=np.ones_like(p)
    if key.startswith("face"):
        x,y,z=p.T
        shade=np.clip((1770-y)/90,.41,1)*np.clip((y-1520)/80,.5,1)
        # Fade hairline to the nape below the headgear.
        fade=np.clip((y-1580)/64,0,1)*np.clip((-z+57)/37,0,1)
        colours*=(.68*shade[:,None])*[1,.99,.97]*(1-.92*fade[:,None])
        if i==1:
            colours*=[.83,.75,.73]
            colours[z<40]=[.024,.03,.033]
        if i==3: colours*=[.73,.8,.81]
        if i==2: colours*=1-.50*np.clip((1644-y)/41,0,1)[:,None]*np.clip((z-12)/40,0,1)[:,None]
    if key=="shirt": colours*=(k.sleeve/179)**2.2
    if key=="pants": colours*=[[.34,.31,.22],[.16,.19,.21],[.148,.169,.17],[.22,.25,.18]][i]
    if key=="boots":
        colours*=[.34,.35,.37]
        colours[p[:,1]<53]*=.35
    if key in ("boots","pants"):
        x,y,z=p.T
        dust=(np.clip((155-y)/110,0,1)+np.exp(-((y-502)/70)**2)*np.clip(z/90,0,1))
        colours+=np.maximum(0,dust*(.19+.12*np.sin(x*.538+y*.109)))[:,None]*[.9,.71,.54]
    tx,ty,size=TILES[key]
    uv=(np.clip(uv,.002,.998)*size+[tx,ty])/2048
    if key in ("shirt","pants"):
        f=binding(k,p,f,uv,weights,colours,key=="shirt",i==0)
    ids,index=np.unique(f,return_inverse=True)
    k.f.extend((index.reshape(-1,3)+len(k.v)).tolist()); k.v.extend(p[ids])
    k.uv.extend(uv[ids]); k.weights.extend(weights[ids]); k.colours.extend(colours[ids])


def headscarf(k,far):
    """Single bias-cut panel from the shoulders round the face and over
    the crown. The lower drape follows the clavicles instead of the chin."""
    rows=[(1428,189,174,0,-29),(1451,179,164,0,-20),(1474,147,147,0,-14),
          (1514,129,142,0,-4),(1539,121,132,0,0),(1563,106,119,0,10),
          (1586,96,110,.23,17),(1614,94,107,.58,23),(1648,96,108,.76,25),
          (1691,95,108,.81,27),(1717,88,104,.64,30),(1728,86,101,.29,30),
          (1739,85,100,0,30),(1762,78,90,0,29),(1788,58,73,0,26),
          (1804,33,45,0,24),(1811,1,1,0,22)]
    n=10 if far else 24
    tile=k.swatches.index("shell")
    start=len(k.v)
    for j,(height,width,depth,opening,offset) in enumerate(rows):
        for u in range(n+1):
            a=opening+(math.tau-2*opening)*u/n
            fall=max(0,min(1,(1650-height)/175))
            folds=fall*(9*math.sin(7*a+.59*j)+7*math.cos(4*a+.23*j))
            x=(width+folds)*math.sin(a); z=offset+(depth+folds)*math.cos(a)
            y=height-fall*(38*math.cos(a)+24*math.sin(2*a+j*.51))
            k.v.append((x,y,z))
            k.j.append(5 if j>=6 else 4 if j>=3 else 3)
            k.uv.append(((tile%4+.075+.85*u/n)/4,(tile//4+.93-.86*j/(len(rows)-1))/4))
            b=len(k.v)-1
            if j and u: k.f.extend([(b-n-2,b-n-1,b),(b-n-2,b,b-1)])
    # Turn the binding inside the hood around the temples and under the
    # chin. Blend into the face behind the cheek line, even when seen obliquely.
    for sign in (0,n):
        inner=len(k.v)
        for j in range(5,14):
            outer=start+sign+j*(n+1)
            x,y,z=k.v[outer]
            k.v.append((0,y,54 if j in (5,6) else 39))
            k.j.append(k.j[outer]); k.uv.append(k.uv[outer])
            b=len(k.v)-1
            if b==inner: continue
            for tri in [(b-1,outer-n-1,outer),(b-1,outer,b)]:
                k.f.append(tri[::-1] if sign else tri)
    if not far:
        for sign in (0,n):
            pts=[k.v[start+sign+j*(n+1)] for j in range(6,13)]
            pipe(k,"ink",pts,[4]*7,[4]*7,[0,0,1],8)
    badge(k,"team",[0,1674,-85],[-80,0,0],[0,24,0])


def field_cap(k,far):
    # Six-panel crown, with the rear adjustment tape below the occiput.
    def cut(p,a,j):
        x,y,z=p
        return x,y+(z-10)*.21,z
    k.loft("ink",[(1692,93,111),(1712,96,115),(1736,95,113),(1766,87,101),(1796,64,73),(1812,12,13)],z=18,sides=40,warp=cut)
    k.loft("team",[(1693,96,114),(1711,98,117)],z=18,sides=36,warp=cut)
    def bill(p,a,j):
        x,y,z=p
        return x,y-17*(x/87)**2-.07*(z-134),z
    k.loft("pine",[(1726,85,60),(1733,87,61)],z=134,sides=28,square=.68,warp=bill)
    badge(k,"flag",[0,1756,134],[47,0,0],[0,26,0])


def hardware(i,far):
    k=Kit(True); heavy=i==2; vest=["pine","shell","pine","sand"][i]
    def pad(mat,x,y,z,w,h,d,bevel=False,**opts):
        k.far=far or not bevel
        if bevel and not far and "sides" not in opts: opts["sides"]=6
        k.pad(mat,x,y,z,w,h,d,**opts); k.far=True
    k.bone="spine_03"
    k.loft(vest,[(1112,151,122),(1130,165,143),(1285,168,143),(1376,143,140),(1430,110,128)],z=-31,sides=28,square=.58)
    # The flexible cummerbund overlaps both the armour and the bloused shirt.
    bridge=len(k.v)
    k.loft("ink",[(986,157,114),(1007,162,122),(1032,165,125),(1093,170,138),(1178,171,149)],z=-28,sides=20 if far else 32,square=.84)
    k.loft(vest,[(1006,158,121),(1016,165,126),(1105,173,145),(1140,172,147)],z=-28,sides=20 if far else 32,square=.77)
    if not far:
        for h,a,b in [(1033,170,134),(1068,173,140),(1101,176,146)]:
            k.loft(vest,[(h-10,a,b),(h+10,a,b)],z=-28,sides=32,square=.76)
        for s in [-1,1]:
            for x in [-99,-50,0,50,99]:
                pad("ink",x,1060,-28+s*(141-.0013*x*x),13,99,11)
    bridge_end=len(k.v)
    for s in [-1,1]:
        x=s*99
        pipe(k,"ink",[(x,1343,109),(x,1432,92),(x,1504,23),(x,1514,-50),(x,1478,-139),(x,1401,-175),(x,1312,-177)],
             [23,25,29,29,31,24,24],[12,12,14,16,15,12,10],(1,0,0),12,.4)
        pad(vest,0,1272,s*152-31,273,306,49,True,box=.38)
        pad("team",0,1367,s*183-31,151,56,12)
        if not far:
            pad("steel",x,1385,150,48,45,16)
            pad("ink",x,1385,158,33,31,9)
            pad(vest,x,1340,154,36,65,10)
            for r in range(3):
                pad("shell" if heavy else "hood",0,1268+24*r,s*179-31,240,16,12)
                for x in (-72,-24,24,72):
                    badge(k,vest,[x,1268+24*r,s*186-31],[s*8,0,0],[0,18,0])
            for j in [-1,1]:
                pad("ink",j*85,1285,s*185-31,8,75,8)
        pad("ink",s*159,1185,-27,42,125,121)
        pad(vest,s*166,1204,14,50,105,46)
        if not far:
            for y in (1220,1255,1290):
                pad("ink",s*161,y,-18,19,22,175)
            badge(k,"patch",[s*174,1213,-34],[0,0,-65*s],[0,55,0])
    for x in ([-94,-31,32,95] if heavy else [-66,0,66] if i!=3 else [-32,32]):
        pad(vest,x,1184,164,60,130,61,True)
        if not far:
            pad("ink",x,1250,164,49,25,38)
            pad("hood",x,1228,188,63,44,30,True)
            pad("ink",x,1170,195,11,95,8)
            pad("steel",x,1206,201,23,21,10)
            for dx in (-21,21):
                badge(k,"hood",[x+dx,1165,196],[3,0,0],[0,74,0])
            pad("ink",x,1204,202,18,30,7)
            badge(k,"steel",[x,1203,207],[10,0,0],[0,10,0])
    pad("ink",-108,1301,-224,71,167,63,True)
    pad("shell",-108,1269,-235,77,85,56)
    if i!=0: pad("ink",-128,1452,-227,9,158,10)
    if i==1:
        pad("leather",30,1231,-236,220,274,101,True)
        pad("ink",30,1224,-282,178,219,31,True)
        pad("gold",30,1240,-300,89,13,5)
    elif i==3:
        pad(vest,25,1232,-224,99,275,72,True)
        pad("ink",95,1250,-214,44,314,50,True)
    else: pad(vest,32,1236,-226,187,218,68,True)
    if not far and i in (0,2):
        for y in (1190,1222,1254,1286): pad("ink",35,y,-263,164,19,12)
        for x in (-28,39,98): pad(vest,x,1238,-268,16,122,9)
        badge(k,"flag",[29,1317,-265],[-66,0,0],[0,35,0])
    k.bone="pelvis"
    k.waist=np.array([156.,113.])*[[.91,.88],[.95,.93],[1,1],[.97,.95]][i]
    k.loft("ink",[(950,157,115),(955,163,121),(999,163,121),(1004,157,115)],z=-28,sides=24 if far else 32,square=1)
    pad("steel",0,976,95,70,43,17,True)
    pad("ink",0,976,104,47,26,8)
    if not far:
        for x in (-110,-65,65,110):
            pad(vest,x,976,-28+119*math.sqrt(1-(x/163)**2),23,62,25)
        for x in (-58,58):
            pad(vest,x,963,-147,109,87,53,True)
            pad("ink",x,982,-174,106,26,10)
    for s in (-1,1):
        side="_l" if s==1 else "_r"
        k.bone="pelvis"
        pad(vest,s*166,960,-26,61,101,117,True)
        pad("ink",s*190,977,-26,23,41,115)
        k.bone="thigh"+side
        pad(vest,s*172,741,0,65,151,133,True)
        pad("ink",s*199,787,0,29,52,138,True)
        if not far:
            for z in [-40,40]:
                pad("hood",s*208,752,z,9,117,24)
                pad("steel",s*213,759,z,10,20,21)
                pad("ink",s*220,759,z,6,11,14)
            pad("ink",s*174,849,0,19,123,36)
        k.bone="calf"+side
        pad("ink",s*89,495,83,116,132,50,box=.58,sides=16)
        pad("shell",s*89,498,114,91,102,44,True,box=.7)
        if not far:
            for y in (474,498,522): badge(k,"ink",[s*89,y,135],[55,0,0],[0,6,0])
        k.bone="foot"+side
        k.loft("ink",[(1,54,144),(19,60,152),(32,58,147)],x=s*90,z=34,sides=20,square=.65)
        k.loft("ink",[(169,61,72),(204,61,72)],x=s*89,z=-42,sides=12)
        pad("ink",s*89,132,29,56,97,31)
        if not far:
            for r in range(4):
                for d in (-1,1):
                    x=s*89; y=107+17*r; z=49-3*r
                    badge(k,"steel",[x,y,z],[47,d*16,-d*3],[0,6,-1])
        k.bone="lowerarm"+side
        def wrist(mat,rows):
            k.loft(mat,[(a*s,w,d) for a,w,d in rows[::s]],x=-1440,z=-68,arm=True,sides=16 if far else 24,square=.96)
        wrist("ink",[(677,46,44),(695,46,43),(705,36,32),(737,31,25),(757,25,20)])
        if not far:
            wrist("trim" if s<0 else "leather",[(704,40,35),(733,36,31)])
            if s>0:
                pad("steel",720,1441,-100,38,38,14,True,box=.8)
                pad("ink",720,1441,-109,34,34,9,True,box=.9)
                badge(k,"chalk",[720,1441,-115],[-29,0,0],[0,29,0])
                k.uv[-4:]=[(1.5+u*.5,1+v*.5) for u,v in [(0,1),(1,1),(1,0),(0,0)]]
    # Loose folds of the neck wrap overlap the jacket collar.
    k.bone="neck_01"
    def folds(p,a,j):
        x,y,z=p
        return (x,y-36*max(0,math.cos(a))**3+8*math.sin(3*a+j*.57),z)
    if i!=1:
        k.loft("net" if i>1 else "wrap",[(1480,109,135),(1502,128,142),(1510,119,135),(1526,114,132),(1544,104,103),(1551,108,107),(1570,95,111),(1577,82,88),(1546,51,55)],z=-19,sides=32,warp=folds,closed=False)
    k.bone="head"
    if i==1: headscarf(k,far)
    if i==3: field_cap(k,far)
    if i==0:
        # A tied low bun, tucked under the rear rim.
        k.loft("ink",[(1576,12,14),(1588,38,38),(1619,49,51),(1657,36,41),(1666,15,23)],z=-68,sides=28)
        k.loft("leather",[(1640,34,32),(1651,36,33)],z=-71,sides=22)
    if i in (0,2):
        pad("ink",0,1757,156,41,56,18,True)
        pad("steel",0,1751,165,30,33,10)
        pad("ink",0,1747,172,20,18,7)
        if not far:
            k.loft("team",[(1722,114,142),(1737,113,141)],z=18,sides=48,square=1)
            if heavy:
                k.loft("ink",[(1747,109,135),(1772,104,130)],z=18,sides=44,square=1)
            else:
                for sign in (-1,1):
                    pad("steel",sign*12,1774,164,7,7,7)
    for s in (-1,1):
        if i==1: continue
        # Recessed ear seal and moulded outer cup. The yoke meets the helmet rail.
        rows=[(69,36,28),(74,42,33),(88,42,33),(89,37,30),(104,35,29),(111,28,20)]
        if far: rows=rows[1::2]
        k.loft("ink",[(x*s,h,d) for x,h,d in rows[::s]],x=-1658,z=9,sides=24,square=.87,arm=True)
        if not far:
            k.loft(vest,[(x*s,h,d) for x,h,d in [(92,35,31),(105,32,26),(113,20,17)][::s]],x=-1659,z=10,sides=24,square=.87,arm=True)
            pipe(k,"ink",[(s*105,1650,-15),(s*111,1684,-5),(s*(96 if i==3 else 105),1720,13),(s*77,1754,10)],[4,4,8,8],[5,6,13,14],[0,0,1],10)
            pad("steel",s*109,1650,-13,9,10,11)
        if i==3: continue
        pad("ink",s*111,1742,16,13,27,110,True)
        pad("team",s*119,1743,15,8,14,78)
        if not far:
            for z in (-29,57): pad("steel",s*121,1742,z,9,11,11)
            pipe(k,"ink",[(s*86,1723,61),(s*76,1658,50),(s*66,1617,54),(s*43,1585,76),(s*21,1579,91),(0,1578,96)],
                 [8,7,7,8,9,10],[3]*6,[0,0,1],10,.48)
        if heavy:
            def angle(p,a,j):
                x,y,z=p
                return (x,y,z-.46*(abs(x)-49)-.35*(y-1771))
            pad("ink",s*54,1771,135,71,54,35,True,box=.54,warp=angle)
            pad("chalk",s*54,1771,150,63,43,17,True,box=.52,warp=angle)
    if not far and i!=1:
        pipe(k,"ink",[(-106,1650,19),(-110,1628,68),(-81,1603,114),(-39,1609,133)],[3]*4,[3]*4,[0,1,0])
        pad("ink",-34,1609,133,28,13,14,True,box=.7)
    # The carrier fits the different shoulder and rib cage widths.
    v=np.asarray(k.v); ids=np.asarray(k.j)
    v[ids==3]*=[[.85,1,.87],[.91,1,.94],[1,1,1],[.94,1,.94]][i]
    v[ids==0]*=np.array([k.waist[0]/156,1,k.waist[1]/113])
    k.v=list(v)
    weights=np.eye(len(BONES))[k.j]
    t=np.clip((v[bridge:bridge_end,1]-997)/136,0,1)
    weights[bridge:bridge_end,0]=1-t
    weights[bridge:bridge_end,3]=t
    if i==1:
        # Ease the folds between the mobile head and the shoulders.
        scarf=(ids==4)
        weights[scarf,5]=np.clip((v[scarf,1]-1460)/110,0,1)
        weights[scarf,4]=1-weights[scarf,5]
    k.weights=list(weights); k.colours=list(np.ones((len(k.v),3)))
    k.far=far
    k.uv=list(np.array(k.uv)*.25+.5)
    return k


def read_arm(path):
    """Read the numeric buffers written by hand_mesh.save before meshopt."""
    from hand_mesh import BONES as fingers, PARENT
    buf=path.read_bytes()
    end=20+int.from_bytes(buf[12:16],"little")
    doc=json.loads(buf[20:end])
    def read(idx):
        a=doc["accessors"][idx]; view=doc["bufferViews"][a["bufferView"]]
        width={"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4}[a["type"]]
        typ=np.dtype({5126:"<f4",5123:"<u2",5121:"u1"}[a["componentType"]])
        offset=end+8+view["byteOffset"]+a.get("byteOffset",0)
        return np.ndarray((a["count"],width),typ,buf,offset,(view.get("byteStride",width*typ.itemsize),typ.itemsize))
    nodes={n["name"]:n for n in doc["nodes"]}
    heads=np.array([nodes[b]["translation"] for b in fingers])
    for b,j in enumerate(PARENT):
        if j>=0: heads[b]+=heads[j]
    axes=nodes["hands"]["extras"]
    mesh=doc["meshes"][0]["primitives"][0]
    attr=mesh["attributes"]; v=read(attr["POSITION"])*1000
    f=read(mesh["indices"]).reshape(-1,3)
    uv=read(attr["TEXCOORD_0"])/65535
    j=read(attr["JOINTS_0"]); w=read(attr["WEIGHTS_0"])/255
    weights=np.zeros((len(j),len(fingers)))
    np.add.at(weights,(np.arange(len(j))[:,None],j),w)
    # Weld the UV and hard-normal seams for decimation, retain corner UVs.
    take=f[(v[f,0].max(1)>-25)&(uv[f,1].max(1)<.755)]
    _,ids,idx=np.unique(np.round(v*10),axis=0,return_index=True,return_inverse=True)
    tri=idx.ravel()[take]
    good=np.diff(np.sort(tri),axis=1).min(1)>0
    return (v[ids],tri[good],uv[take[good]],weights[ids]),heads,axes


def grip_library(src):
    solved=json.loads((src/"hands/grips.json").read_text())
    poses={}; sockets={}
    for gun,variants in solved.items():
        sockets[gun]={}
        for key in ("right","left","foregrip","angled"):
            if key not in variants: continue
            g=variants[key]; right=key=="right"
            name=f"{gun}_{key}"
            poses[name]=(g["a"],right)
            # Reflect the right hand in local space, and the wrist in gun space.
            p=np.array(g["p"])*([-1,1,1] if right else 1)
            q=np.array(g["q"])*([1,-1,-1,1] if right else 1)
            sockets[gun][key]=dict(p=p.tolist(),q=q.tolist(),name=name)
    poses["open"]=(np.zeros((19,2)),False)
    poses["openR"]=(np.zeros((19,2)),True)
    poses["fist"]=poses["bx14_foregrip"]
    return poses,sockets


def bake_grips(W,src):
    from hand_mesh import PARENT, unit
    mesh,heads,axes=read_arm(src/"hands/hands_raw.glb")
    poses,_=grip_library(src)
    paint=W.material("field",*[str(src/(key+".webp")) for key in ("field","field_nor","field_arm")])
    for suffix,budget in [("",916),("_far",216)]:
        v,f,uv,w=reduce_mesh(*mesh,budget)
        print("GLOVE",suffix,len(v),"verts",len(f),"tris")
        v*=.001
        for name,(angles,right) in poses.items():
            matrices=[]
            for b,parent in enumerate(PARENT):
                m=Matrix.Identity(4)
                if parent>=0:
                    curl,spread=np.radians(angles[b])
                    m=matrices[parent] @ Matrix.Translation(heads[b]) @ Matrix.Rotation(spread,4,Vector(axes["spread"][b])) @ Matrix.Rotation(curl,4,Vector(axes["curl"][b])) @ Matrix.Translation(-heads[b])
                matrices.append(m)
            M=(w@np.array(matrices).reshape(len(matrices),16)).reshape(-1,4,4)
            p=np.einsum("ijk,ik->ij",M[:,:3,:3],v)+M[:,:3,3]
            tri=p[f]
            normal=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
            _,idx=np.unique(v,axis=0,return_inverse=True)
            n=np.zeros_like(p)
            for j in range(3): np.add.at(n,idx.ravel()[f[:,j]],normal)
            n=unit(n[idx.ravel()])
            if right:
                p[:,0]*=-1; n[:,0]*=-1
            colours=np.full((len(v),4),1.); colours[:,3]=.36
            W.mesh("glove_"+name+suffix,p,n,f[:,::-1] if right else f,[paint]*len(f),uv=uv,color=colours)



def wardrobe(out,work,joint,parent,pack,src):
    W=glb.Writer()
    mat=W.material("operator",*[str(src/(key+".webp")) for key in ("diff","nor","arm")])
    inv=[]
    for b in BONES:
        x,y,z=joint[b]; m=np.eye(4); m[:3,3]=(-x,-z,y); inv.append(m)
    par=[BONES.index(parent[b]) if parent[b] in BONES else -1 for b in BONES]
    sleeve_colours=np.load(src/"sleeves.npy")
    for i in range(4):
        with np.load(src/f"person{i}.npz") as file: model=dict(file)
        for far in (False,True):
            k=hardware(i,far)
            k.sleeve=sleeve_colours[i]
            for key,near,low in [("face",2110,180),("eyes",300,0),("shirt",2450,422),("pants",1875,345),("boots",715,155),("helmet",480,120)]:
                if (far and not low) or (key=="helmet" and i in (1,3)): continue
                clothing(k,i,model,key,low if far else near)
            v,n,uv,f,ao=k.bake()
            if len(f)>(3500 if far else 14000): raise ValueError(f"Triangle budget exceeded for {i}: {len(f)}")
            ao*=np.array(k.colours)
            ao[:len(k.j)]*=.53
            ao[:len(k.j)]*=.88+.12*np.sin(v[:len(k.j),1,None]*217)
            skin=np.array(k.weights)
            j=np.zeros((len(v),4),int); weights=np.zeros_like(j,dtype=float)
            j[:,:2]=np.argsort(-skin,axis=1)[:,:2]
            weights[:,:2]=np.take_along_axis(skin,j[:,:2],axis=1)
            weights/=np.maximum(.0001,weights.sum(1,keepdims=True))
            if weights.sum(1).min()<.99: raise ValueError("Unbound vertex")
            name=f"look{i}"+("_far" if far else "")
            # Writer.skinned welds corners. Recover its vertex order for baked AO.
            flat = np.concatenate([np.round(v*1e5),np.round(n*127),np.round(uv*65535),j,np.round(weights*255)],1)
            first = np.unique(flat,axis=0,return_index=True)[1]
            prev = len(W.j["nodes"]); skin = W.j.get("skins")
            W.skinned(name,v,n,uv,j,weights,f,mat,BONES,par,inv)
            W.j["meshes"][-1]["primitives"][0]["attributes"]["COLOR_0"] = W.accessor(np.round(ao[first]*255).astype(np.uint8),"VEC3",5121,True)
            if skin:
                W.j["skins"] = skin; W.j["nodes"][prev:] = W.j["nodes"][-1:]
                W.j["scenes"][0]["nodes"][-2:] = [prev]
    bake_grips(W,src)
    W.save(work+"/operator_raw.glb"); pack(work+"/operator_raw.glb",out+"/operator.glb")
    if (Path(out)/"operator.glb").stat().st_size>2600000: raise ValueError("Operator size budget exceeded")


def build(source, out, work, pack):
    # Target skeleton and clips first; both files reset the scene.
    G.clear(); bpy.ops.import_scene.gltf(filepath=source + "/m2m/model.glb"); rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]; joint = {b.name: tuple(rig.matrix_world @ b.head_local) for b in rig.data.bones}; parent = {b.name: b.parent.name if b.parent else None for b in rig.data.bones}; frame = {b.name: rig.matrix_world @ b.matrix_local for b in rig.data.bones}
    moves(source, out, parent, frame, joint)
    wardrobe(out,work,joint,parent,pack,Path(source))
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
    at = [[round(float(c), 5) for c in (joint[b][0], joint[b][2], -joint[b][1])] for b in BONES]; json.dump(dict(bones=BONES, parents=[BONES.index(parent[b]) if parent[b] in BONES else -1 for b in BONES], bind=at, clips=clips, grips=grip_library(Path(source))[1]), open(out + "/moves.json", "w"), separators=(",", ":")); print("MOVES", len(clips), "clips", total, "bytes")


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
