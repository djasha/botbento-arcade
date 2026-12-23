"""Fitted CC0 MakeHuman clothing retargeted to the Mesh2Motion action rig.

First run python -I scripts/blockzero/operator_mesh.py SOURCE (NumPy, Pillow, SciPy).
SOURCE/mh has hm08 base.obj, default.mhskel, default_weights.mhw and the
MakeHuman data/targets/macrodetails directory. SOURCE/mhpacks has the expanded
CC0 packs from https://static.makehumancommunity.org/assets/assetpacks.html.
SOURCE/hands contains hands_raw.glb from hand_mesh.save, hands_0..3.webp,
hands_arm.webp and hands_nor.webp from hand_paint and grips.json from grips.py.
Only numeric arrays and textures pass to Blender. No plugins or asset scripts.
"""
import json, math, sys
from pathlib import Path
import numpy as np

PARTS={"shirt":("shirts01","clothes/toigo_fisherman_sweater"),
       "pants":("pants01","clothes/toigo_wool_pants")}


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
    mh=src/"mh"; packs=src/"mhpacks"
    rig=json.loads((mh/"default.mhskel").read_text())
    weights=json.loads((mh/"default_weights.mhw").read_text())["weights"]
    rest,_,_=obj(mh/"base.obj",True)
    W=np.zeros((len(rest),len(weights)))
    for j,values in enumerate(weights.values()):
        for v,w in values: W[v,j]=w
    parts={key:read_part(packs/pack/folder) for key,(pack,folder) in PARTS.items()}
    for i in looks:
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
        for key,(f,tex,ind,bary,offset,scale) in parts.items():
            size=[abs(body[int(a),j]-body[int(b),j])/length for j,(a,b,length) in enumerate(scale)]
            v=(body[ind]*bary).sum(1)+offset*size
            w=np.maximum(0,(W[ind]*bary).sum(1))
            emit(key,v,w,f,tex)
        np.savez(src/f"person{i}.npz",**save)


# Shared tailor's palette. Each swatch has a gutter for mip filtering.
PALETTE = dict(ink="34373b", leather="6b5446", steel="60696a", gold="b18c60",
               team="c2c3bf", flag="ede6cc", patch="46513c", trim="982932",
               sand="c3a37b", pine="687053", chalk="fffbef", denim="4f6071",
               paint="485257", lens="86b5c2", rubber="282a29", shell="485257")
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
        if name in ("pine","sand","team","denim"):
            cloth=np.sin(x*.46+y*1.72)*np.sin(y*1.6-x*.34)
            rib=(x%31<3)|(y%31<3)
            stitch=(abs(border-.066)<.01)&(x%11<7)
            piping=np.exp(-((border-.021)/.019)**2)
            relief+=.82*cloth-.29*rib+stitch*.86+piping*1.2
            rgb+=(34*stitch+21*piping+grain*5)[...,None]
            rgb*=(1+.054*cloth-.105*rib-.32*np.exp(-np.abs(border)*15))[...,None]
        rgb*=(1+.08*field+.08*grain)[...,None]
        dy,dx=np.gradient(relief*.35)
        rough=.21 if name=="chalk" else .34 if metal else .57 if name=="ink" else .65 if name=="leather" else .86
        arm=np.stack([1-.13*np.exp(-abs(border)*20),rough+.05*grain, np.full(x.shape,.65 if metal or name=="chalk" else 0)],2)
        hard=name in ("ink","steel","gold","rubber","paint","chalk","shell","lens","leather")
        if hard:
            # Powder coat, ABS, glass, metal. No woven bump on optics.
            glass=name in ("chalk","lens")
            rgb[:]=[27,43,46] if name=="chalk" else list(bytes.fromhex(hexcol))
            if name=="paint":
                scratch=(border<.08)&(np.sin(x*.3+y*2.1)>.94)&(field>1)
                rgb[scratch]+=57
            rgb+=(0 if glass else 3.5*grain[...,None])
            gain=0 if glass else .008 if name=="paint" else .004
            dx=gain*grain; dy=gain*field
            arm[:,:,1]=.145 if glass else .73 if name=="paint" else rough+.014*grain
        mask=np.full_like(x,255 if name=="team" else 0 if name=="lens" else 64 if hard else 128)
        tiles.append(np.dstack([rgb/255,mask/255,.5-dx,.5+dy,np.ones_like(x),arm]))
    return np.array(tiles).reshape(4,4,256,256,10).transpose(0,2,1,3,4).reshape(1024,1024,10)


TILES=dict(shirt=(1024,0,1024),pants=(0,1024,1024))


def project(src,key,size):
    """Project high mesh fields onto the shared low UV parameterization.
    Do not cast across the inner elbow or between the legs at tight folds."""
    from scipy.ndimage import distance_transform_edt
    with np.load(src/(key+"_bake.npz")) as high:
        corners=high["uv"]*size-.5
        fields=np.concatenate((high["xy"],high["ao"][...,None],high["curve"][...,None],high["pos"]),2)
    result=np.zeros((size,size,7))
    for start in range(0,len(corners),2048):
        tri=corners[start:start+2048]
        lo=np.ceil(tri.min(1)).astype(int)
        extent=np.maximum(0,np.floor(tri.max(1)).astype(int)-lo+1)
        count=extent.prod(1)
        idx=np.repeat(np.arange(len(tri)),count)
        offset=np.arange(len(idx))-(count.cumsum()-count)[idx]
        x,y=lo[idx].T; y+=offset//extent[idx,0]; x+=offset%extent[idx,0]
        a,b,c=tri[idx].transpose(1,2,0)
        bu,bv=b-a; cu,cv=c-a; du,dv=np.array([x,y])-a
        det=bu*cv-cu*bv
        det[np.abs(det)<1e-9]=1e-9
        u,v=(cv*du-cu*dv)/det,(bu*dv-bv*du)/det
        keep=(u>=0)&(v>=0)&(u+v<=1)
        result[y[keep],x[keep]]=np.einsum("ni,nij->nj",np.stack((1-u-v,u,v),1)[keep],fields[start+idx[keep]])
    hit=result[:,:,2]>0
    iy,ix=distance_transform_edt(~hit,return_distances=False,return_indices=True)
    return result[iy,ix].transpose(2,0,1),distance_transform_edt(hit)


def combat_cloth(src,key,patch,rng,noise):
    from scipy.ndimage import gaussian_filter
    side=len(patch); yy,xx=np.indices((side,side))
    (nx,ny,ao,curve,x,y,z),edge=project(src,key,side)
    # Material IDs follow the cut in model space, independently of UV packing.
    if key=="shirt":
        border=np.minimum(103-abs(abs(x)-467),-z-59+.23*(y-1440))
        band=abs(x)-650
        # Double-stitched raglan yoke, curved underarm seam.
        yoke=abs(x)-170-.54*(y-1440)+.17*(z+65)
        yoke=np.where((y>1330)&(abs(x)>113),yoke,500)
        seam=abs(y-1432-.08*z)+(abs(x)<218)*300
    else:
        border=np.minimum(118-abs(y-509),z-17+.12*(abs(x)-89))
        band=268-y
        yoke=np.minimum(500,np.abs(y-891+.61*abs(x))+(z<7)*500)
        seam=np.abs(z+6+.11*(y-540))+(abs(x)<104)*300
    ids=np.where(border>0,1,np.where(band>0,2,0))
    line=np.minimum(np.minimum(edge*1.6,np.abs(border)),np.minimum(np.abs(band),seam))
    line=np.minimum(line,abs(yoke))
    stitch=np.exp(-((line-4)/1.35)**2)+np.exp(-((line-9)/1.27)**2)
    stitches=stitch*((xx+yy*.8)%6<4)
    # Independent stepped fields keep hard boundaries after mip filtering.
    grid=np.s_[yy//3*3,xx//3*3]
    islands=noise(xx.shape,45,37)[grid]
    fleck=noise(xx.shape,13,131)[grid]
    cam=np.select([islands+.45*fleck>1.07,islands+.33*fleck<-.67,fleck>1.48],[25,-30,-51],0)
    wear=np.clip(curve*.43,-.28,.24)
    grain=rng.normal(size=x.shape)
    relief=-1.22*np.exp(-(line/1.55)**2)+.63*stitches
    gy,gx=np.gradient(gaussian_filter(relief,.62))
    grey=177+np.where(ids==0,cam,-34)+grain*5.6+32*stitches+24*relief+65*wear
    dust=np.exp(-((y-510)/80)**2)*np.clip(z/80,0,1)+np.clip((315-y)/135,0,1)
    patch[:,:,:3]=(grey[...,None]+dust[...,None]*[20,12,3])/255
    patch[:,:,4]=.5+np.clip(.73*nx-gx*.61,-.45,.45)
    patch[:,:,5]=.5+np.clip(.73*ny+gy*.61,-.45,.45)
    patch[:,:,6]=.5+np.sqrt(np.maximum(.001,.25-((patch[:,:,4:6]-.5)**2).sum(2)))
    patch[:,:,7]=np.clip(ao*1.07+np.minimum(wear,0)*.81,.36,1)
    patch[:,:,8]=np.choose(ids,[.87,.68,.77])+.09*wear


PANELS=("molle","kangaroo","pack","radio","cargo","knee","closure","admin",
        "gusset","trauma","elastic","zipper","strap","edging","rubber","mag")


def relief_atlas():
    """Orthographic high-to-low relief bake for repeated sewn panels. Composite
    overlapping bevelled surfaces in millimetres at twice the final density."""
    from scipy.ndimage import gaussian_filter,laplace
    rng=np.random.default_rng(421)
    tiles=[]
    for name in PANELS:
        y,x=np.indices((512,512))/2-8
        grain=rng.standard_normal(x.shape)
        h=np.zeros_like(x); dye=np.full_like(x,153); ids=np.zeros(x.shape,int)
        def part(cx,cy,w,d,rise,light=150,mat=0,rounding=5,angle=0,stitched=False):
            u,v=x-cx,y-cy
            if angle: u,v=u*math.cos(angle)+v*math.sin(angle),v*math.cos(angle)-u*math.sin(angle)
            a,b=np.abs(u)-w/2+rounding,np.abs(v)-d/2+rounding
            edge=rounding-np.hypot(np.maximum(a,0),np.maximum(b,0))-np.minimum(np.maximum(a,b),0)
            cover=edge>0
            ids[cover]=mat; dye[cover]=light
            h[:]+=rise*np.clip(edge/2.6,0,1)
            if stitched:
                loop=np.exp(-((edge-4.3)/1.06)**2)
                thread=loop*((np.where(a>b,v,u)+1)%6<4)
                h[:]+=thread*.88-.55*loop
                dye[:]+=58*thread-28*loop
        def clasp(x,y):
            part(x,y,68,53,5,54,1,8)
            part(x,y,53,38,-3,29,3)
            part(x,y-6,43,17,3,93,1)
            for i in [-1,1]: part(x+i*29,y,7,23,2,112,1,2)
            for j in (-5,0,5): part(x,y+j-6,30,2,1,120,1,1)
        part(120,120,236,236,2,158,0,11,stitched=True)
        if name in ("molle","pack","admin","strap","elastic"):
            for j in range(4):
                for i in range(4):
                    part(36+i*56,32+57*j,55,40,3,137+(i+j)%3*8,0,2,stitched=True)
                    part(9+i*56,32+57*j,4,40,-1,104,0,2)
            if name=="pack":
                part(120,54,202,73,4,119,0,10,stitched=True)
                part(120,54,162,43,3,64,3)
            if name=="admin":
                part(120,120,198,160,6,165,0,9,stitched=True)
                for j in range(3):
                    for i in range(4): part(54+i*44,83+j*36,32,9,-3,55,3)
            if name=="elastic":
                for i in range(4): part(34+i*57,120,26,226,3,84,3,3,stitched=True)
        elif name in ("closure","cargo","kangaroo","gusset","trauma","zipper"):
            for u in (39,201): part(u,119,34,230,3,116,0,3,stitched=True)
            if name in ("cargo","closure","kangaroo"):
                part(120,42,230,83,5,171,0,12,stitched=True)
                part(120,106,43,207,4,112,0,3,stitched=True)
                clasp(120,104)
            if name=="trauma":
                part(120,120,120,208,6,54,3,9,stitched=True)
                for j in range(5): part(120,70+j*26,109,16,2,89,3)
                part(120,95,38,165,4,128,1)
            if name in ("zipper","gusset"):
                part(120,120,56,236,-1.6,47,3)
                for j in range(26):
                    part(112,5+9*j,17,6,3,124,1,2)
                    part(128,9+9*j,17,6,3,124,1,2)
                part(120,78,44,43,5,112,2)
                part(120,118,29,74,4,181,2)
                part(120,128,15,33,-3,40,3)
        elif name=="radio":
            part(120,120,196,225,3,55,1,12)
            for j in range(9): part(120,130+j*9,137,5,-2,23,3,2)
            part(120,65,156,61,4,109,1)
            part(120,65,140,45,-2,37,2)
            for i in range(8): part(65+i*15,65,9,23,1,160,1,1)
        elif name=="edging":
            for i in [17,221]:
                part(120,i,254,24,3,105,0,3,stitched=True)
            for i in [62,168]:
                part(i,120,43,253,1.7,135,0,1,stitched=True)
            h+=1.8*np.sin(x*.082+.021*y)*np.sin(y*.066+.019*x)
        elif name in ("knee","rubber","mag"):
            for j in range(3):
                part(120,120,224-j*27,225-j*34,3,114-j*14,1,39)
            for j in range(4): part(120,71+j*31,125,13,-2,41,3)
            for i in (23,217):
                for j in (44,196): part(i,j,13,13,2,115,2,6)
        h=gaussian_filter(h,1.1)
        gy,gx=np.gradient(h)
        norm=np.sqrt(1+gx*gx+gy*gy)
        cavity=-laplace(h)*1.62
        occ=np.exp(-np.maximum(0,gaussian_filter(h,7)-h)*.31)
        edge=np.clip(cavity,-.72,.69)
        tone=dye+grain*13+edge*(55+grain*22)
        rough=np.choose(ids,[.84,.54,.32,.56])
        tiles.append(np.dstack([tone/255]*3+[np.full_like(x,.502),.5-.5*gx/norm,.5+.5*gy/norm,
                       .5+.5/norm,occ,rough-.13*edge,(ids==2)*.78]).reshape(256,2,256,2,10).mean((1,3)))
    return np.array(tiles).reshape(4,4,256,256,10).transpose(0,2,1,3,4).reshape(1024,1024,10)


def woven(tile,kind,rng):
    """Sew the repeating field and selvedge on a 2x loom. Each scarf chart
    spans a quarter turn, with 12 diamonds across about 170 mm of cotton."""
    from scipy.ndimage import gaussian_filter
    h,w=tile.shape[:2]
    y,x=np.indices((h*2,w*2))*.5
    u=(x-16)/(w-32); v=(y-16)/(h-32)
    # Warp and weft jitter together. Stitches overhang the crossings.
    a=u*12+.022*np.sin(y*.27)+.024*np.sin(x*.11)
    b=v*10+.018*np.sin(.24*x+.14*y)
    def repeat(t): return abs(t-np.round(t))
    def thread(t,along):
        d=repeat(t)
        return np.clip((.14-d)*19,0,1)*(.79+.21*np.cos(along*math.tau*3))
    net=np.maximum(thread(a+b,a-b),thread(a-b,a+b))
    warp=np.cos(x*1.35)*np.sin(y*1.55)+.37*np.sin(y*2.8+x*.45)
    noise=rng.normal(size=x.shape)
    if kind=="cap":
        # Six crown panels, felled seams with twin rows of topstitching.
        d=repeat(u*6)*80
        seam=np.exp(-(d/1.4)**2)
        dashed=np.exp(-((d-3)/.85)**2)*((y%5)<3)
        hem=np.exp(-((v-.943)/.006)**2)*((x%6)<4)
        eye=np.hypot((repeat(u*6)-.5)*80,(v-.425)*125)
        stitch=dashed+hem+np.exp(-((eye-3.4)/.8)**2)
        height=.68*stitch-.84*seam-np.exp(-(eye/2.6)**4)
        base=[65,72,68]; dye=[35,36,36]
        ink=seam+(eye<2.5)-1.3*stitch
    else:
        edge=abs(v-.834)
        # The olive branch runs between two parallel black rails.
        phase=math.tau*a*.5
        branch=(v-.835)*380-6*np.sin(phase)
        leaf=(a%1)-.5
        axis=abs(leaf)-.25
        tangent=branch*np.sign(leaf)
        shape=(axis/.23)**2+((tangent-8-24*axis)/4.8)**2
        olive=np.maximum(np.clip(1.5-shape,0,1),np.clip(2.8-abs(branch),0,1))
        rails=(abs(edge-.076)<.011)|(abs(edge-.104)<.005)|(abs(edge-.13)<.004)
        if kind=="tatreez":
            # Counted cross-stitch diamonds with an eight-pointed rosette.
            dx=np.abs(np.round((a%2-1)*10)); dy=np.abs(np.round((v-.834)*100))
            flower=((dx+dy==8)|(dx+dy==5)|((dx==dy)&(dx<4))|((dx*dy==0)&(dx+dy<5)))
            cross=np.clip(1.3-abs(repeat(a*10)-repeat(v*100-83.4))*3,0,1)
            ink=np.maximum(flower*cross,rails*.92)+net*.115
            base=[123,37,56]; dye=[254,216,147]
        else:
            ink=np.where(edge<.14,np.maximum(olive,rails),net)
            base=[238,226,199]; dye=[24,22,25]
        height=ink*.84-.24*np.exp(-((v-.97)/.006)**2)
    ink=gaussian_filter(ink,.8)
    rgb=base+ink[...,None]*(np.array(dye)-base)
    rgb+=(noise*7+warp*8+3*np.sin(y*.64))[...,None]
    dy,dx=np.gradient(gaussian_filter(height,1.2)+.10*warp)
    def half(a): return a.reshape(h,2,w,2,-1).mean((1,3))
    tile[:,:,:3]=half(rgb)/255
    tile[:,:,4:6]=.5+half(np.stack([-dx,dy],2))*.63
    tile[:,:,6]=np.sqrt(np.maximum(.01,.25-((tile[:,:,4:6]-.5)**2).sum(2)))+.5
    tile[:,:,8]=.88


def boot_leather(tile,rng):
    """Mirror the stitched quarters about the tongue, from the welt up."""
    from scipy.ndimage import gaussian_filter
    y,x=np.indices(tile.shape[:2])
    a=abs(x-128); h=240-y
    grain=rng.normal(size=a.shape)
    thread=np.cos(x*1.51+.23*y)*np.cos(y*1.62)
    # Nubuck toe cap, heel counter, a ribbed ankle insert and a pull tab.
    toe=53-.31*a-h
    heel=h-77-.48*(a-86)
    ankle=abs(h-131)-44+.86*abs(a-57)
    tab=abs(a-108)-5
    saddle=abs(a-36+.12*(h-81))-6
    seam=np.minimum(np.abs(toe),np.where(a>63,np.abs(heel),300))
    seam=np.minimum(seam,np.where(h>72,abs(tab),300))
    seam=np.minimum(seam,np.minimum(abs(ankle),np.where(h>47,abs(saddle),300)))
    stitch=np.exp(-((seam-2.2)/.87)**2)*(np.cos((a+y*.79)*1.52)>-.42)
    rib=np.exp(-((h%14-7)/2.2)**2)*(ankle<0)
    relief=-np.exp(-seam**2)+.6*stitch-.52*rib+.07*grain
    wear=gaussian_filter(grain,3)*62+grain*7+thread*8*(ankle<0)
    wear+=np.clip((65-h)/38,0,1)*(24+grain*3)+49*stitch
    shade=wear+relief*26-20*(toe>0)-26*(ankle<0)-21*((heel<0)&(a>63))-15*(saddle<0)
    tile[:,:,:3]=([102,85,69]+shade[...,None])/255
    dy,dx=np.gradient(gaussian_filter(relief,.54))
    tile[:,:,4:6]=.5+.48*np.stack([-dx,dy],2)
    tile[:,:,6]=.5+np.sqrt(np.maximum(.001,.25-((tile[:,:,4:6]-.5)**2).sum(2)))
    tile[:,:,7]=np.clip(1+.24*relief,.5,1)
    tile[:,:,8]=.71+.18*(ankle<0)+.05*grain
    tile[:,:,3]=64/255


def atlas(src):
    from PIL import Image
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
    data[:1024,:1024]=relief_atlas()
    data[1024:1536,1024:1536]=swatches().reshape(512,2,512,2,10).mean((1,3))
    # Transfer the wristwatch dial from the forearm strip to the kit atlas.
    for suffix,channels in [("0",slice(0,3)),("arm",slice(7,10))]:
        im=Image.open(src/f"hands/hands_{suffix}.webp").convert("RGB")
        box=tuple(round(a*im.width) for a in (.642,SLEEVE+.122,.758,SLEEVE+.238))
        data[1280:1536,1792:2048,channels]=np.array(im.crop(box).resize((256,256),Image.Resampling.LANCZOS))/255
    for key,(x,y,size) in TILES.items():
        combat_cloth(src,key,data[y:y+size,x:x+size],rng,noise)
    woven(data[1536:,1024:1536],"keffiyeh",rng)
    woven(data[1536:,1536:],"tatreez",rng)
    woven(data[1024:1280,1536:],"cap",rng)
    boot_leather(data[1280:1536,1536:1792],rng)
    for kind,im,q,size in [("diff",data[:,:,:4],88,2048),("nor",data[:,:,4:7],83,2048),("arm",data[:,:,7:],78,2048)]:
        img=Image.fromarray(np.uint8(np.clip(im*255,0,255)))
        img.resize((size,size),Image.Resampling.LANCZOS).save(src/(kind+".webp"),quality=q,method=5)


if __name__=="__main__":
    import subprocess
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    if "--cloth" not in sys.argv:
        folder=Path(sys.argv[1]).resolve()
        prepare(folder)
        subprocess.run(["blender","-b","-noaudio","--python-exit-code","1","-P",__file__,"--","--cloth",str(folder)],check=True)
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
                a = (j/n-.5)*math.tau + (math.pi/n if n==4 or (square<.62) else 0)
                xx = x+w*power(math.sin(a)) + (shift[1] if len(shift)>1 else 0)
                zz = z+d*power(math.cos(a)) + (shift[0] if shift else 0)
                p = (h,-xx,zz) if arm else (xx,h,zz)
                if warp: p = warp(p,a,i)
                self.v.append(p); self.j.append(BONES.index(self.bone))
                self.uv.append(((tile%4+.0625+.875*j/n)/4,(tile//4+.9375-.875*i/(len(rows)-1))/4))
                k = len(self.v)-1
                if i and j: self.f.extend([(k-n-2,k-n-1,k),(k-n-2,k,k-1)])
        # A cap has no vertical extent in the cylindrical chart. Give it
        # its own disk to avoid streaked or singular tangent frames.
        for high in range(2 if closed else 1):
            ring=base+high*(len(rows)-1)*(n+1)
            cap=len(self.v)
            for j in range(n):
                a=math.tau*j/n
                self.v.append(self.v[ring+j]); self.j.append(self.j[ring+j])
                self.uv.append(((tile%4+.5+.36*math.sin(a))/4,(tile//4+.5+.36*math.cos(a))/4))
            for j in range(1,n-1):
                self.f.append((cap,cap+j,cap+j+1) if high else (cap,cap+j+1,cap+j))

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
    bounds=([277,347,375] if scout else [277,347]) if arm else [421,426,444,449,704,710,732,738] if not k.far else [421,449]
    if not arm and k.look==0: return f
    jacket=not arm and k.look==3
    if jacket: bounds=[844,854,865,1050]
    mats=["team","trim"] if arm else ["ink"]*3+[None]+["ink"]*3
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
            if jacket and mat is not None:
                # Sew the long jacket hem to the pants so it follows the
                # thigh weights even on a raised knee during a mantle.
                out=unit(np.array([x,0,z+21]))
                ease=min(1,(y-844)/10,(965-y)/78)
                k.v[-1]=k.v[-1]+out*max(0,ease)*9
                k.uv.append(row[3:5])
                k.colours.append((k.sleeve/179)**2.2*[.27,.68,1][mat])
            elif mat is None or mats[mat] is None or (not arm and k.look==1 and x>0 and mat>2):
                k.uv.append(row[3:5]); k.colours.append(row[-3:])
            else:
                tile=k.swatches.index(mats[mat])
                angle=math.atan2(y-1444,z+70) if arm else math.atan2(abs(x)-89,z-3)
                u=.5+angle/math.tau; v=(abs(row[axis])-bounds[mat])/(bounds[mat+1]-bounds[mat])
                # Lift tape clear of the fabric and shape the rolled edge.
                if not arm and not k.far:
                    v=(y-421)/28 if mat<3 else (y-704)/34
                    axis3=np.array([x-math.copysign(89,x),0,z-6])
                    k.v[-1]=k.v[-1]+unit(axis3)*(6.5*min(1,v*6,(1-v)*6))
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


def subdivide(p,f,uv,w):
    # Explicit midpoints preserve UV cuts and vertex correspondence across
    # tailoring sizes. Smooth only the position channel.
    edges,remap=np.unique(np.sort(np.stack([f,np.roll(f,-1,1)],2).reshape(-1,2)),axis=0,return_inverse=True)
    mids=len(p)+remap.reshape(-1,3)
    a,b,c=f.T; d,e,g=mids.T
    faces=np.stack([(a,d,g),(d,b,e),(g,e,c),(d,e,g)]).transpose(2,0,1).reshape(-1,3)
    corners=np.concatenate((uv,(uv+np.roll(uv,-1,1))*.5),1)
    tex=corners[:,[[0,3,5],[3,1,4],[5,4,2],[3,4,5]]].reshape(-1,3,2)
    extend=lambda x:np.concatenate((x,x[edges].mean(1)))
    v=extend(p)
    return v+.39*laplace(v,faces),faces,tex,extend(w)


def laplace(v,f):
    a,b=f.ravel(),np.roll(f,-1,1).ravel()
    mean=np.zeros_like(v)
    np.add.at(mean,a,v[b]-v[a]); np.add.at(mean,b,v[a]-v[b])
    return mean/np.maximum(1,np.bincount(f.ravel(),minlength=len(v))[:,None]*2)


def simulate(key,p,f,uv,w,src):
    """Pinned pattern on the posed collision lining. Expand the rest lengths
    between the pin lines so loose cloth buckles against the lining."""
    import bpy
    p,f,uv,w=subdivide(p,f,uv,w)
    scene=bpy.context.scene
    scene.frame_set(1)
    scene.gravity=(0,-9.81,0)
    def surface(name,v):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata((v*.001).tolist(),[],f.tolist())
        obj=bpy.data.objects.new(name,mesh); scene.collection.objects.link(obj)
        return obj
    cloth=surface("Shell",p)
    normals=np.array([v.normal[:] for v in cloth.data.vertices])
    # The inner collision cage is fitted from the same weighted proxy on
    # the posed hm08 body. Offset the lining to allow for cloth thickness.
    lining=surface("Lining",p-normals*7)
    lining.modifiers.new("Body","COLLISION")
    lining.collision.thickness_outer=.002
    x,y,z=p.T; r=np.abs(x)
    if key=="shirt":
        slack=.95*np.exp(-((r-466)/113)**2)+.84*np.exp(-((r-609)/59)**2)
        slack+=.81*np.exp(-((r-224)/63)**2-((y-1390)/74)**2)
        slack+=.72*np.exp(-((y-1064)/86)**2)
        slack*=np.clip((689-r)/30,0,1)
    else:
        slack=np.exp(-((y-534)/114)**2)+.94*np.exp(-((y-278)/77)**2)
        slack+=.78*np.exp(-((y-822)/84)**2)
        slack*=np.clip((r-15)/28,0,1)*np.clip((y-189)/36,0,1)
    slack=np.clip(slack,0,1)
    pins=cloth.vertex_groups.new(name="Anchors")
    ease=cloth.vertex_groups.new(name="Ease")
    for i,t in enumerate(slack):
        pins.add([i],float(max(.025,1-t*1.85)),"REPLACE")
        ease.add([i],float(t),"REPLACE")
    sim=cloth.modifiers.new("Compressed ripstop","CLOTH")
    s=sim.settings; s.quality=5; s.mass=.21
    s.vertex_group_mass=pins.name; s.pin_stiffness=12
    s.tension_stiffness=22; s.compression_stiffness=18; s.bending_stiffness=.12
    s.vertex_group_shrink=ease.name; s.shrink_min=0; s.shrink_max=-.154
    sim.collision_settings.distance_min=.0025
    sim.collision_settings.collision_quality=3
    deps=bpy.context.evaluated_depsgraph_get()
    for frame in range(1,17):
        scene.frame_set(frame)
        final=cloth.evaluated_get(deps).data
    delta=np.array([v.co[:] for v in final.vertices])*1000-p
    for obj in (lining,cloth): bpy.data.objects.remove(obj,do_unlink=True)
    # Retain the normal displacement, not the gravitational shift, so
    # the body can bend in both directions from its neutral bind pose.
    disp=(normals*delta).sum(1)
    print("DRAPE",key, np.percentile(disp,[0,5,50,95,100]),flush=True)
    # Sculpt compressed seams into the simulated surface. The two sets
    # of bias folds run into each other where cloth stacks at a joint.
    if key=="shirt":
        along=r; across=y-1444; depth=z+70
        bunch=np.exp(-((r-465)/121)**2)*np.clip(.86+depth/172,.42,1.22)
        bunch+=.77*np.exp(-((r-615)/64)**2)
        bunch+=.85*np.exp(-((r-246)/63)**2-((y-1392)/77)**2)
    else:
        along=y; across=r-89; depth=z-4
        bunch=np.exp(-((y-530)/125)**2)*np.clip(.82-depth/157,.46,1.2)
        bunch+=1.13*np.exp(-((y-288)/79)**2)+.83*np.exp(-((y-819)/103)**2)
        bunch*=np.clip((r-16)/27,0,1)
    phase=.104*along+.039*across+.026*depth+np.sign(x)+.81*np.sin(.045*depth-.012*along)
    bias=.146*along-.071*across+.019*depth+.72*np.sin(.053*across)
    crease=6.9*np.cos(phase)-2.9*np.cos(2*phase)+4.8*np.cos(bias)
    # Keep the press line at the front of the knee clear for the cup.
    bunch*=.68 if key=="shirt" else .60
    off=np.clip(disp,-6,11)*slack+bunch*crease
    np.save(src/(key+"_drape.npy"),normals*off[:,None])
    v,faces,tex,_=subdivide(p+normals*off[:,None],f,uv,w)
    flat,_,_,_=subdivide(p,f,uv,w)
    hi=Kit(); hi.v=v; hi.f=faces.tolist(); hi.uv=tex
    _,n,_,_,ao=hi.bake()
    curve=-(laplace(v,faces)*n).sum(1)
    # Differential frames of the low surface in the same UV charts.
    rest=surface("Rest",p)
    restn=np.array([v.normal[:] for v in rest.data.vertices])
    bpy.data.objects.remove(rest,do_unlink=True)
    _,_,_,rn=subdivide(p,f,uv,restn)
    unit_rows=lambda a:a/np.maximum(.000001,np.linalg.norm(a,axis=-1,keepdims=True))
    rn=unit_rows(rn)
    a,b=np.diff(flat[faces],axis=1).transpose(1,0,2)
    u,t=np.diff(tex,axis=1).transpose(1,0,2)
    parity=np.sign(u[:,0]*t[:,1]-u[:,1]*t[:,0])[:,None]
    tang=unit_rows((a*t[:,1,None]-b*u[:,1,None])*parity)[:,None,:]
    ref=rn[faces]; tang=unit_rows(tang-ref*(ref*tang).sum(2,keepdims=True))
    bitang=np.cross(ref,tang)*parity[:,None,:]
    xy=np.stack([(tang*n[faces]).sum(2),-(bitang*n[faces]).sum(2)],2)
    np.savez(src/(key+"_bake.npz"),uv=tex,xy=xy,ao=ao[faces,0],curve=curve[faces],pos=flat[faces])


def drape(src):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k=Kit(); k.waist=[156,113]
    with np.load(src/"person2.npz") as file: model=dict(file)
    for key in ("shirt","pants"):
        simulate(key,*clothing(k,2,model,key,None),src)


def clothing(k,i,m,key,limit):
    v=m[key+"_v"]; f=m[key+"_f"]; uv=m[key+"_uv"]; w=m[key+"_w"]
    names=m["names"]; weights=np.zeros((len(v),len(BONES)))
    def influence(*prefix):
        return w[:,[name.startswith(prefix) for name in names]].sum(1)
    def joint(name): return m[name][0]
    if key=="shirt":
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
        loose=sleeve*([-.086,-.069,.049,-.034][i]+.038*fold*(np.sin(phase)+.52*np.sin(phase*1.81)))
        p[:,1]+=loose*(y-1444)
        p[:,2]+=loose*(z+69)
        cuff=np.clip((r-643)/65,0,1)
        p[:,0]-=np.sign(x)*32*cuff
        p[:,1]-=(y-1440)*.19*cuff
        p[:,2]-=(z+68)*.19*cuff
        if i==0:
            p[:,0]-=np.sign(x)*np.maximum(0,r-504)*.64
        if i==1:
            high=np.clip((y-1480)/67,0,1)*np.clip((128-r)/34,0,1)
            p[:,1]-=high*46
        # Compress the torso under the rigid breastplate.
        tight=np.clip((166-abs(x))/36,0,1)*np.clip((1436-y)/61,0,1)
        p[:,2]-=tight*np.maximum(0,z-[83,86,102,92][i])
        p[:,2]+=4*np.sin(.124*y+.016*x)*np.exp(-((y-1050)/94)**2)
    else:
        hip,knee,ankle=[joint(a+".L") for a in ("upperleg01","lowerleg01","foot")]
        y=v[:,1]; s=np.sign(v[:,0])
        p=v.copy()
        p[:,0]=v[:,0]*100-s*np.interp(y,[ankle[1],knee[1],hip[1],hip[1]+.4],
            [ankle[0]*100-89,knee[0]*100-89,hip[0]*100-89,0])*np.minimum(1,abs(v[:,0])/.9)
        p[:,1]=np.interp(y,[ankle[1]-.86,ankle[1],knee[1],hip[1],hip[1]+2],[0,98,526,932,1135])
        p[:,2]=v[:,2]*100-np.interp(y,[ankle[1],knee[1],hip[1],hip[1]+1],[ankle[2]*100+48,knee[2]*100-19,hip[2]*100,29])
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
        ease=[.046,.066,.124,.062][i]*np.clip((875-p[:,1])/95,0,1)
        fold=1+ease+gathers*(.052*np.sin(phase)+.026*np.sin(phase*1.9))
        fold+=.16*np.exp(-((p[:,1]-227)/32)**2)
        p[:,0]=s*89+(p[:,0]-s*89)*fold
        p[:,2]*=fold
        p[:,1]=np.minimum(p[:,1],990+np.maximum(0,p[:,1]-990)*.15)
        weights[:,0]=influence("pelvis","spine")
        for side,b in [(1,10),(-1,18)]:
            weights[:,b]=influence("upperleg")*(side==s)
            weights[:,b+1]=influence("lowerleg")*(side==s)
            weights[:,b+2]=influence("foot","toe")*(side==s)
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
    if limit is None: return p,f,uv,weights
    p,f,uv,weights=subdivide(p,f,uv,weights)
    p+=k.drape[key]
    if key=="pants":
        x,y,z=p.T
        # Follow the hip contour under the belt. Center the upper
        # thighs over the femurs without flattening the knee folds.
        blend=np.clip((y-612)/185,0,1)*np.clip((947-y)/66,0,1)
        z-=blend*(17+19*np.clip((z+39)/144,0,1))
        x*=1-.065*blend*np.clip((y-747)/76,0,1)
        y[:]=np.minimum(y,987)
        # Gather the pants inside the padded ankle ring.
        tight=np.clip((224-y)/24,0,1)
        x-=(x-np.sign(x)*89)*.53*tight
        z-=(z+39)*.49*tight
        y-=14*np.exp(-((y-227)/39)**2)
        cup=np.clip((112-abs(y-501))/43,0,1) if i!=0 else 0
        p[:,2]-=cup*np.maximum(0,z-76)
    # Relax the silhouette before decimation. Keep the sharp creases
    # in the tangent projection instead of aliasing them on long edges.
    p+=.24*laplace(p,f)
    p,f,uv,weights=reduce_mesh(p,f,uv,weights,limit)
    colours=np.ones_like(p)
    if key=="shirt": colours*=(k.sleeve/179)**2.2
    else:
        colours*=[[.32,.26,.167],[.109,.116,.128],[.135,.165,.197],[.13,.126,.117]][i]
        x,y,z=p.T
        dust=(np.clip((155-y)/110,0,1)+np.exp(-((y-502)/70)**2)*np.clip(z/90,0,1))
        colours+=np.maximum(0,dust*(.19+.12*np.sin(x*.538+y*.109)))[:,None]*[.9,.71,.54]
    tx,ty,size=TILES[key]
    uv=(np.clip(uv,.002,.998)*size+[tx,ty])/2048
    f=binding(k,p,f,uv,weights,colours,key=="shirt",i==0)
    ids,index=np.unique(f,return_inverse=True)
    k.f.extend((index.reshape(-1,3)+len(k.v)).tolist()); k.v.extend(p[ids])
    k.uv.extend(uv[ids]); k.weights.extend(weights[ids]); k.colours.extend(colours[ids])


def panel(k,name,center,width,height,depth,colour=(1,1,1),turn=0,radius=8):
    """Stitched, rolled edges and a dedicated front UV chart. Positive turn
    wraps the pouch from the front towards the left side of the wearer."""
    tile=PANELS.index(name)
    start=len(k.v); cx,cy,cz=center
    ca,sa=math.cos(turn),math.sin(turn)
    soft=name in ("cargo","pack","closure","kangaroo")
    if soft: radius=max(radius,min(width,height)*.19)
    corners=1 if k.coarse else 2 if width<=72 or name in ("gusset","elastic","molle","strap") else 3
    r=min(radius,width*.36,height*.35)
    lip=min(8 if soft else 3,r*.58,depth*.4)
    rings=[(0,-depth),(0,0)] if k.coarse else [(1,-depth),(0,-lip),(lip,0)]
    n=4*corners
    for row,(inset,z) in enumerate(rings):
        for j in range(n):
            q=j//corners
            angle=q*math.pi/2+math.pi*.5*((j%corners)/(corners-1) if corners>1 else .5)
            x=(width/2-r)*(1 if q in (0,3) else -1)+(r-inset)*math.cos(angle)
            y=(height/2-r)*(1 if q<2 else -1)+(r-inset)*math.sin(angle)
            # Flare the bellows towards the flap and cup the patella.
            dz=z
            if name=="knee": dz-=21*(2*x/width)**2+9*(2*y/height)**2
            if name in ("cargo","pack","closure","kangaroo"):
                dz+=min(8,depth*.12)*(y/height+math.cos(2*angle)*.24)
                x*=.96+.11*y/height
                y+=min(7,height*.052)*((x*2/width)**2-.91)+x*.024
                dz-=min(11,depth*.20)*(x*2/width)**2
            k.v.append((cx+x*ca+dz*sa,cy+y,cz-x*sa+dz*ca))
            k.j.append(BONES.index(k.bone))
            u=.5+x/width; v=.5-y/height
            k.uv.append(((tile%4+.03125+.9375*u)*.5-2,(tile//4+.03125+.9375*v)*.5-2))
            if row:
                b=len(k.v)-1; a=b-1 if j else b+n-1
                if row!=1: k.f.extend([(a-n,b-n,b),(a-n,b,a)])
    a=len(k.v)-n
    for j in range(1,n-1):
        if name!="knee" and not soft: k.f.append((a,a+j,a+j+1))
        if name in ("cargo","pack","radio","kangaroo","molle","closure"):
            k.f.append((start,start+j+1,start+j))
    if name=="knee" or soft:
        rise=min(7,depth*.14) if soft else 0
        k.v.append((cx+rise*sa,cy,cz+rise*ca)); k.j.append(BONES.index(k.bone))
        k.uv.append(((tile%4+.5)*.5-2,(tile//4+.5)*.5-2))
        for j in range(n): k.f.append((a+n,a+j,a+(j+1)%n))
    # The depth of the pouch needs a separate chart. A front projection
    # produces a streak of one texel all along the gusset.
    edge=PANELS.index("edging")
    for j in range(n):
        a=start+j; b=start+(j+1)%n
        base=len(k.v)
        for idx,u,v in ((a,0,1),(b,1,1),(b+n,1,0),(a+n,0,0)):
            k.v.append(k.v[idx]); k.j.append(k.j[idx])
            k.uv.append(((edge%4+.04+.92*u)*.5-2,(edge//4+.04+.92*v)*.5-2))
        k.f.extend([(base,base+1,base+2),(base,base+2,base+3)])
    k.paint.append((start,len(k.v),colour))


def scarf(k,i,far):
    """Bias-cut outer wrap, returning inside at the collar. A separate chart
    per quadrant keeps the stitched diamonds small right round the neck."""
    k.bone="neck_01"
    wide=i==1
    n=12 if far else 28 if i==2 else 40
    # height, half-width, depth, distance down the cloth
    rows=[(1467,119,146,1),(1487,134,160,.84),(1500,126,148,.70),
          (1506,113,132,.63),(1518,124,150,.55),(1532,119,142,.45),
          (1537,101,121,.38),(1540,113,131,.31),(1556,109,126,.21),
          (1569,99,110,.14),(1570,85,98,.09),(1557,65,79,.04),(1500,46,56,0)]
    if far: rows=rows[::2]
    def point(a,row):
        h,w,d,t=row; co=math.cos(a); si=math.sin(a)
        front=max(0,co); hem=t**2
        # Pull one corner right down over the engineer's chest.
        tip=max(0,1-abs(a-.07)/1.54)**1.18
        fold=math.sin(4*a+7*t)+.42*math.sin(7*a-2*t)
        w+=fold*4; d+=fold*4
        if wide:
            w+=50*hem; d+=(23+22*front)*hem
            h-=110*tip*hem+26*(1-t)+4-27*front**2*(1-hem)
            d+=21*front*hem
        if i==0: w*=.91; d*=.96
        if i==3: h+=8; d*=.93
        h-=front**2*(30+20*t)+9*math.sin(a*2+t*4)-6*fold
        return w*si,h,d*co-14
    start=len(k.v)
    for q in range(4):
        for j,row in enumerate(rows):
            for r in range(n//4+1):
                u=r/(n//4); a=math.pi*((q+u)*.5-1)
                k.v.append(point(a,row)); k.j.append(4)
                k.uv.append(((1 if i==0 else 0)+(16+480*u)/512,1+(16+480*row[3])/512))
                if j and r:
                    b=len(k.v)-1; c=b-n//4-1
                    k.f.extend([(c-1,c,b),(c-1,b,b-1)])
    k.paint.append((start,len(k.v),[[1.28,1.02,.98],[1.25,1.27,1.29],[1.10,.89,.79],[.61,.70,.49]][i]))
    if not far:
        for j,a in enumerate(np.linspace(-1.31,1.31,11 if i==2 else 21)):
            x,y,z=point(a,rows[0]); length=(25 if wide else 17)+6*math.sin(j*4)
            first=len(k.v)
            k.loft("sand",[(y-length,2.7,2.2,4,2*math.sin(j)),(y-6,1.6,1.6,3),
                            (y-3,3.6,3.6,3),(y+4,2.3,2.3,1)],x=x,z=z,sides=8)
            if i!=0 and j%2: k.paint.append((first,len(k.v),[.044,.06,.085]))
    k.loft("ink",[(1432,72,88),(1472,76,86),(1488,60,64)],z=-14,sides=24)


def field_cap(k,far):
    # A short fitted crown. The front lower edge curves up to clear the eyes.
    rows=[(1692,87,102),(1697,89,104),(1719,89,103),(1750,85,97),
          (1778,76,86),(1796,61,72),(1809,40,48),(1815,19,24),(1817,3,4)]
    def crown(p,a,j):
        x,y,z=p; c=max(0,math.cos(a))
        return x,y+(43*c**1.45+6*math.sin(a)**2)*max(0,(1817-y)/125),z+12*c*max(0,(1817-y)/125)
    n=18 if far else 42
    start=len(k.v)
    k.loft("pine",rows[::2] if far else rows,z=11,sides=2*n,square=1,warp=crown)
    for j in range(len(rows[::2] if far else rows)):
        for r in range(n+1):
            k.uv[start+j*(n+1)+r]=(1+(16+480*r/n)/512,(16+224*(1-j/(4 if far else 8)))/512)
    # Curved visor, including the underside and the bound outside edge.
    def brim(u,t):
        return (u*(80-5*t),1738-22*u*u-6*t,119-58*u*u+t*(76+24*u*u-36*u**8))
    n=8 if far else 20
    for level in (-1,1):
        for j in range(3):
            for r in range(n+1):
                x,y,z=brim(2*r/n-1,j/2)
                k.v.append((x,y+level*2.2,z)); k.j.append(5)
                k.uv.append((1+(24+460*r/n)/512,(153+39*j)/512))
                if r and j:
                    b=len(k.v)-1; a=b-n-1
                    for tri in [(a-1,b-1,b),(a-1,b,a)]: k.f.append(tri[::level])
    for t in ([1] if far else [1,.91,.83]):
        pts=[brim(a,t) for a in np.linspace(-1,1,n+1)]
        w=3 if t==1 else .66
        if t<1: pts=[(x,y+2.25,z) for x,y,z in pts]
        pipe(k,"rubber" if t==1 else "steel",pts,[w]*len(pts),[w]*len(pts),[0,1,0],8)
    if not far:
        k.loft("ink",[(1814,9,9),(1818,9,9),(1821,6,6)],z=11,sides=20)
        k.pad("ink",0,1701,-94,78,16,10)
        k.pad("steel",19,1701,-101,14,17,6)
        badge(k,"flag",[0,1763,124],[41,0,0],[0,21,-6])


def headgear(k,i,far,pad):
    k.bone="head"
    if i==3: field_cap(k,far)
    if i==1:
        # Slim acetate frame. Use atlas alpha to select the coating
        # within the same draw after the heads have been shaded.
        for s in (-1,1):
            frame=[]
            for a in np.linspace(0,math.tau,11 if far else 21):
                x=35+26*math.cos(a)
                frame.append((s*x,1689+15*math.sin(a)+.05*(x-35),126-.005*x*x))
            pipe(k,"ink",frame,[1.35]*len(frame),[1.38]*len(frame),[0,0,1],8)
            pipe(k,"ink",[(s*60,1695,108),(s*71,1693,83),(s*77,1680,9)],[1.8]*3,[1.7]*3,[0,1,0],8)
            if not far:
                start=len(k.v)
                for xyz in [(s*35,1689,120),*frame]:
                    k.v.append(xyz); k.j.append(5)
                    k.uv.append(((1.5+(abs(xyz[0])-35)/100)/4,(3.5-(xyz[1]-1689)/65)/4))
                for j in range(1,len(frame)): k.f.append((start,start+j,start+j+1)[::s])
        pipe(k,"ink",[(-10,1696,125),(0,1699,128),(10,1696,125)],[1.7]*3,[1.7]*3,[0,1,0],8)
        pad("ink",-79,1659,12,14,26,19,True,box=.83)
        if not far:
            pipe(k,"rubber",[(-78,1660,14),(-75,1645,6),(-65,1620,-4),(-54,1585,-8),(-41,1490,-15)],[1.45]*5,[1.45]*5,[1,0,0],8)
        return
    if i==2:
        def highcut(p,a,j):
            x,y,z=p
            return x,y+(18*math.sin(a)**6+15*math.cos(a))*max(0,1-(y-1696)/83),z
        rows=[(1693,105,131),(1697,113,138),(1711,114,139),(1742,110,130),(1775,98,117),
              (1796,79,92),(1811,54,63),(1819,26,31),(1821,3,4)]
        k.loft("paint",rows[::2] if far else rows,z=19,sides=24 if far else 56,square=.96,warp=highcut)
        k.loft("rubber",[(1702,115,141),(1717,115,141)],z=19,sides=24 if far else 48,square=.96,warp=highcut)
        if not far:
            k.loft("ink",[(1747,112,134),(1771,105,126)],z=19,sides=44,square=1)
            pad("ink",0,1578,90,62,23,27,True,box=.65)
            pad("shell",0,1579,104,49,14,10)
            for s in (-1,1):
                pad("ink",s*79,1715,77,31,29,31,True)
                pad("steel",s*11,1770,166,7,7,7)
                pipe(k,"ink",[(s*90,1718,62),(s*78,1658,50),(s*68,1617,57),(s*46,1585,80),(s*21,1578,93)],
                     [8,7,7,8,10],[3]*5,[0,0,1],10,.48)
                pipe(k,"ink",[(s*86,1695,-46),(s*76,1635,-10),(s*64,1612,63)],[7]*3,[3]*3,[1,0,0],8)
        pad("ink",0,1748,157,39,53,18,True)
        pad("steel",0,1743,168,28,32,10)
        pad("ink",0,1741,175,20,17,7)
    elif not far:
        # The headband arcs over the hair or cap, with a padded crown.
        angles=np.linspace(-1.45,1.45,17)
        h=155 if i==3 else 138
        pts=[((97 if i==3 else 92)*math.sin(a),1666+h*math.cos(a),-6) for a in angles]
        pipe(k,"ink",pts,[9 if i==3 else 6]*17,[3]*17,[0,0,1],8)
        pipe(k,"shell",pts[5:12],[11]*7,[5]*7,[0,0,1],8)
    for s in (-1,1):
        rows=[(71,36,27),(75,40,31),(87,40,31),(89,36,28),(102,34,27),(108,26,20)]
        if far: rows=rows[1::2]
        scale=.82 if i==0 else 1
        k.loft("rubber",[(x*s,h*scale,d*scale) for x,h,d in rows[::s]],x=-1658,z=9,sides=16 if far else 32,square=.93,arm=True)
        if not far:
            k.loft("shell",[(x*s,h*scale,d*scale) for x,h,d in [(92,33,30),(105,31,25),(111,20,17)][::s]],x=-1659,z=10,sides=32,square=.9,arm=True)
            pipe(k,"ink",[(s*105,1650,-13),(s*112,1684,-5),(s*(104 if i==2 else 91),1714,-6)],[3,4,5],[4,5,6],[0,0,1],10)
            pad("steel",s*109,1651,-12,8,10,10)
        if i!=2: continue
        pad("ink",s*112,1740,16,13,27,117,True)
        pad("rubber",s*119,1741,15,8,13,78)
        if not far:
            for z in (-34,-10,31,63): pad("steel",s*122,1742,z,8,10,10)
        # Sweep a curved lens and rubber gasket around the high-cut shell.
        for material,edge,depth in [("ink",36,137),("chalk",31,149)]:
            start=len(k.v)
            rows=[(-13,edge-4,edge*.56),(0,edge,edge*.66),(9,edge-2,edge*.63),(11,edge-5,edge*.56)]
            k.loft(material,rows[::3] if far else rows,sides=16 if far else 32,square=.57)
            for j in range(start,len(k.v)):
                x,h,y=k.v[j]
                x+=54*s
                k.v[j]=(x,1764-y,depth+h-.0049*(x*x-2500)+.33*y)

    if not far:
        pipe(k,"ink",[(-106,1650,19),(-110,1628,68),(-81,1603,114),(-39,1609,133)],[1.48]*4,[1.48]*4,[0,1,0])
        pad("rubber",-34,1609,133,22,11,11,True,box=.86)


def hardware(i,far):
    k=Kit(True); k.coarse=far; k.paint=[]; k.look=i
    heavy=i==2; vest=["pine","sand","shell","leather"][i]
    dye=np.array([[.43,.46,.35],[.72,.54,.35],[.28,.33,.38],[.53,.384,.24]][i])
    def pad(mat,x,y,z,w,h,d,bevel=False,**opts):
        k.far=far or not bevel
        k.pad(mat,x,y,z,w,h,d,**opts); k.far=True
    def cord(points,width=2,mat="ink"):
        pipe(k,mat,points,[width]*len(points),[width]*len(points),[0,0,1],8)
    def buckle(x,y,z,w):
        pad("ink",x,y,z,w,26,12)
        for s in (-1,1):
            pad("steel",x+s*.39*w,y,z+7,5,23,7)
            pad("shell",x,y+s*11,z+7,w,5,7)
        pad("ink",x,y,z+9,.55*w,10,7)
    k.bone="spine_03"
    bridge=bridge_end=len(k.v)
    if heavy:
        k.loft(vest,[(1096,154,128),(1130,166,141),(1270,171,143),(1371,147,137),(1430,108,122)],z=-31,sides=32,square=.64)
        bridge=len(k.v)
        k.loft("ink",[(990,155,113),(1009,157,119),(1093,164,131),(1169,173,145)],z=-28,sides=24 if far else 40,square=.71)
        panel(k,"admin",(0,1064,117),223,111,31,dye)
        panel(k,"molle",(0,1064,-173),212,108,31,dye,math.pi)
        if not far:
            for s in (-1,1):
                panel(k,"elastic",(s*176,1072,-16),174,117,41,dye,s*math.pi/2)
                panel(k,"gusset",(s*134,1062,83),68,107,35,dye,s*.72)
        bridge_end=len(k.v)
    else:
        # A short, tensioned cross strap for the lighter rigs.
        waist=[1207,1174,0,1184][i]
        k.loft(vest,[(waist-24,150,114),(waist-20,156,118),(waist+21,159,121),
                     (waist+25,153,115)],z=-15,sides=24 if far else 44,square=.84)
    top=[1400,1296,1425,1336][i]
    bottom=[1174,1117,1121,1150][i]
    width=[242,263,269,254][i]
    front=[137,137,151,131][i]
    back=[-154,-162,-213,-170][i]
    for s in (-1,1):
        x=s*(99 if heavy else 110)
        path=[(x,top-30,front-10),(x,1408,99),(x,1474,63),(x,1507,16),
              (x,1517,-55),(x,1494,-115),(x,1440,-161),(x,1320,back+20),(x,1194,back+35)]
        if heavy: path.pop(1)
        else:
            path[2:]=[(x,1462,56),(x,1496,9),(x,1508,-59),(x,1484,-111),
                      (x,1434,-154),(x,1314,-142),(x,waist,-105)]
        w=29 if heavy else 21 if i==0 else 17
        pipe(k,vest,path,[w]*len(path),[11 if heavy else 8]*len(path),(1,0,0),12,.41)
        if not far:
            pad("ink",x,top-23,front+7,w*2,44,16)
            buckle(x,top-26,front+16,w*2)
        if heavy:
            panel(k,"cargo",(s*187,1185,-33),119,134,68,dye,s*math.pi/2)
            if not far:
                panel(k,"trauma",(s*203,1211,37),55,134,37,dye,s*math.pi/2)
                pad("ink",s*209,1269,39,10,13,68)
                badge(k,"patch",[s*190,1195,-64],[0,0,-41*s],[0,52,0])
            # Rounded deltoid shell attached to the upper arm.
            k.bone="upperarm_l" if s>0 else "upperarm_r"
            k.loft("paint",[(s*a,r,r*.97) for a,r in [(164,52),(202,81),(248,77),(262,65)][::s]],
                   x=-1452,z=-65,sides=16 if far else 28,arm=True)
            if not far:
                k.loft("rubber",[(s*a,r,r*.97) for a,r in [(242,79),(252,78),(255,71)][::s]],
                       x=-1452,z=-65,sides=28,arm=True)
                badge(k,"patch",[s*219,1535,-65],[48,0,0],[0,0,-42])
            k.bone="spine_03"
    panel(k,"molle",(0,(top+bottom)*.5,front),width,top-bottom,60 if heavy else 39,dye,radius=30)
    pad("team",0,top-47,front+5,137,49,9)
    if not far:
        for r in range(3 if heavy else 1):
            y=top-90-22*r
            pad(vest,0,y,front+5,width-23,14,8)
            for j in (-89,-45,0,45,89): pad("ink",j,y,front+10,5,16,5)
    if heavy:
        panel(k,"molle",(0,1273,back),269,304,60,dye,math.pi,23)
        panel(k,"radio",(-111,1292,-256),65,164,62,[.62,.64,.68],math.pi)
        if not far:
            for x in (-115,-96): k.loft("ink",[(1369,8,8),(1389,8,8)],x=x,z=-234,sides=16)
            k.loft("ink",[(1368,7,7),(1414,6,6),(1525,3,3)],x=-128,z=-224)
            cord([(-87,1375,-227),(-74,1427,-201),(-53,1467,-149),(-66,1495,-101)],4)
            cord([(-58,1412,-214),(-50,1449,-228),(51,1449,-228),(60,1412,-214)],8)
    if i==0:
        panel(k,"zipper",(0,1408,109),27,92,36,dye)
        panel(k,"closure",(57,1230,168),90,91,41,dye,radius=15)
        if not far:
            panel(k,"radio",(-80,1295,162),51,93,32,[.47,.53,.48])
            cord([(-88,1340,151),(-99,1399,119),(-128,1459,57),(-142,1495,-3),
                  (-122,1502,-89),(-88,1432,-157),(-59,1347,-202)],5,"pine")
            badge(k,"patch",[51,1226,177],[45,0,0],[0,30,0])
    if i==1:
        # Hard-backed tablet and keeper, placket and hanging tool roll.
        panel(k,"cargo",(0,1168,177),217,129,61,[.54,.40,.25],radius=19)
        bridge=len(k.v)
        panel(k,"strap",(0,1065,110),31,144,36,dye)
        if not far: panel(k,"zipper",(0,1065,115),19,144,13,dye)
        bridge_end=len(k.v)
        if not far:
            panel(k,"admin",(0,1161,186),154,63,16,dye)
            for x in (-86,86): buckle(x,1175,178,32)
        k.loft("sand",[(1131,36,38),(1146,44,43),(1316,43,44),(1333,35,36)],x=167,z=-16,sides=24)
        for y in (1174,1282):
            k.loft("ink",[(y,46,45),(y+17,46,45)],x=167,z=-16,sides=22)
    if i!=3:
        w,h,d=[(131,205,45),(198,238,71),(226,297,122)][i]
        x=28 if heavy else 0
        y=[1294,1271,1261][i]; z=back-d
        panel(k,"pack",(x,y,z),w,h,d+42,dye,math.pi,36)
        if i==0 and not far:
            for s in (-1,1):
                pipe(k,"pine",[(s*104,1362,-149),(s*58,1357,-161),(s*31,1350,-190)],
                     [13]*3,[5]*3,(0,1,0),10,.43)
        if i==2: panel(k,"molle",(x,1197,z-23),w-22,132,28,dye,math.pi,19)
        pad("team",x,y+h*.34,z-8,min(139,w-23),40,11)
        if not far:
            for sign in (-1,1):
                r=x+sign*(w*.5-11)
                panel(k,"zipper",(r,y,z-12),18,h-49,27,dye,math.pi)
                pad("steel",r,y+27,z-19,9,20,8)
            if i==1:
                for j in range(4):
                    points=[(71*math.sin(a),1238+73*math.cos(a),z-15-j*8+3*math.sin(3*a+j)) for a in np.linspace(0,math.tau,25)]
                    cord(points,6,"rubber" if j<3 else "leather")
                for s in (-1,1): pad("sand",s*70,1237,z-26,25,24,65,True)
            else: badge(k,"flag",[x,y+h*.126,z-10],[-64,0,0],[0,34,0])
    else:
        # Collapsed hood and a cross-body sling leading to the side bag.
        panel(k,"zipper",(0,1377,109),21,157,32,[.29,.32,.26])
        def hood(p,a,j):
            x,y,z=p
            return x,y+11*math.sin(a*3+.7*j)+.24*z,z+.002*x*x
        k.loft("pine",[(1320,63,43),(1379,131,73),(1443,170,94),(1474,148,70),
                       (1491,163,99),(1518,144,90),(1496,101,59),(1440,51,35)],z=-129,sides=24 if far else 48,warp=hood)
        # Fit the back tape to the loose folds under the shoulder blades.
        pad("team",0,1347,-219,127,42,18,True,sides=12,
            warp=lambda p,a,j:(p[0],p[1],p[2]+.0068*p[0]**2-.24*(p[1]-1347)))
        pipe(k,"leather",[(-119,1431,-153),(12,1303,-192),(129,1161,-105),(163,1031,-55)],
             [21]*4,[7]*4,[1,1,0],12,.48)
        k.bone="pelvis"
        panel(k,"cargo",(225,972,-62),181,172,80,dye,1.87,30)
        k.bone="spine_03"
    for x in ([-93,-31,31,93] if heavy else [-68,0,68] if i==3 else []):
        y=1180 if heavy else 1193
        z=front+48
        panel(k,"kangaroo",(x,y,z),59,120,56,dye,radius=12)
        if not far:
            panel(k,"mag",(x,y+69,z-14),51,55,32,[.27,.26,.24])
            pad("ink",x,y+99,z-31,53,9,35)
            cord([(x-23,y+40,z+4),(x-15,y+76,z-6),(x-11,y+104,z-14),
                  (x+11,y+104,z-14),(x+15,y+76,z-6),(x+23,y+40,z+4)],2.7)
            pad(vest,x,y+104,z-12,16,11,12)
            buckle(x,y+10,z+3,21)
    k.bone="pelvis"
    k.waist=np.array([156.,113.])*[[.86,.83],[.88,.86],[1,1],[.94,.91]][i]
    half=27 if heavy else 18
    k.loft("ink",[(977-half,157,115),(982-half,163,121),(972+half,163,121),(977+half,157,115)],
           z=-28,sides=24 if far else 36,square=1)
    if far: pad("steel",0,976,95,63,32,17)
    else:
        buckle(0,978,99,58)
        for x in (-110,-65,65,110):
            offset=119*math.sqrt(1-(x/163)**2)
            pad(vest,x,976,-28+offset,18,half*2+6,25)
            pad(vest,x,976,-28-offset,18,half*2+6,25)
        if heavy:
            panel(k,"cargo",(38,935,-182),165,151,62,dye,math.pi)
            panel(k,"closure",(-79,962,-155),69,93,48,dye,math.pi+.48)
    for s in (-1,1):
        side="_l" if s==1 else "_r"
        k.bone="pelvis"
        if heavy or (i==1 and s>0):
            panel(k,"closure",(s*191,961,-26),111,101,59,dye,s*math.pi/2)
        k.bone="thigh"+side
        if heavy or (i==1 and s<0):
            outer=202 if heavy else 189
            panel(k,"cargo",(s*outer,742,4),129,152,55,dye,s*math.pi/2)
            if not far:
                panel(k,"gusset",(s*(outer-21),735,67),47,135,20,dye)
                pad(vest,s*(outer+2),788,1,13,38,126)
                for z in [-40,40]: pad("ink",s*(outer+10),783,z,11,21,19)
                pipe(k,"ink",[(s*(outer-21),787,1),(s*(outer-24),865,1),
                              (s*(158 if heavy else 140),975,-19)],
                     [17,17,16],[7,7,6],[0,0,1],10,.51)
        k.bone="calf"+side
        if i!=0:
            panel(k,"knee",(s*89,505,103),101 if heavy else 91,119 if heavy else 106,43,[.45,.47,.49],radius=24)
            if not far:
                for r in (-1,1): pad("steel",s*89+r*37,511,91,7,7,8)
        k.bone="foot"+side
        # Last, toe rand, padded collar and tongue are continuous through
        # the ankle. Blend the tall quarters into the calf below.
        shoe=len(k.v); x=s*89
        k.loft("ink",[(7,55,144,30),(15,60,150,30),(28,58,149,30)],x=x,sides=18 if far else 32,square=.68)
        last=[(22,57,147,30),(49,57,145,30),(68,55,129,24),
              (85,53,102,0),(119,49,78,-21),(162,47,73,-35),(210,50,69,-35),(236,45,63,-34)]
        start=len(k.v)
        k.loft("leather",last[::2]+[last[-1]] if far else last,x=x,sides=16 if far else 32,square=.75)
        for j in range(start,len(k.v)):
            u,v=k.uv[j]
            k.uv[j]=(1+(4*u-1)*.5,.5+2*v)
        if not far:
            k.loft("ink",[(24,58,149,31),(39,58,147,31),(51,57,141,29)],x=x,sides=32,square=.67)
            k.loft("ink",[(182,48,72),(188,52,76),(209,53,75),(219,49,70)],x=x,z=-35,sides=32,square=.71)
            pipe(k,"ink",[(x,73,128),(x,94,88),(x,124,53),(x,167,39),(x,201,42)],
                 [31,32,32,32,30],[9,10,11,10,8],[1,0,0],12,.49)
            for y,z,dy,dz in [(85,122,12,-19),(99,99,13,-16),(114,81,13,-14),
                              (130,65,15,-7),(147,58,16,-5),(165,53,16,0)]:
                for d in (-1,1):
                    badge(k,"sand",[x,y,z+1],[50,d*dy,d*dz],[0,5,-3])
                    pad("steel",x+d*25,y-dy/2,z-dz/2-2,10,10,11)
            for r in range(6):
                pad("rubber",x,5,-81+44*r,103 if r>2 else 89,10,30)
        for j in range(shoe,len(k.v)):
            xx,yy,zz=k.v[j]
            # Narrow heel counter, sprung toe and a pronounced arch.
            heel=np.clip((-zz-15)/85,0,1)
            toe=np.clip((zz-119)/62,0,1)**2
            arch=math.exp(-((zz+14)/39)**2)
            xx=x+(xx-x)*(.80 if i<2 else .87)*(1-.14*heel-.105*arch)
            yy+=min(1,max(0,(75-yy)/40))*(10*toe+7*arch)
            k.v[j]=(xx,yy,(zz+48)*(.85 if i<2 else .95)-48)
        k.paint.append((shoe,len(k.v),[.98,.93,.81] if i in (0,1) else [.70,.80,.88]))
        k.bone="lowerarm"+side
        def wrist(mat,rows):
            k.loft(mat,[(a*s,w,d) for a,w,d in rows[::s]],x=-1440,z=-68,arm=True,sides=16 if far else 24,square=.96)
        if i==0:
            start=len(k.v)
            wrist("denim",[(568,41,41),(591,43,42),(614,39,38),(621,41,40),
                           (638,37,38),(669,34,34),(674,36,33),(711,33,31)])
            k.paint.append((start,len(k.v),[.56,.43,.27]))
            wrist("pine",[(555,53,53),(563,58,57),(572,54,54),(583,57,58),(595,49,48),(599,42,43)])
        if i==3 and not far:
            # Bias wrap with an overlapping diagonal at the wrist.
            start=len(k.v)
            def wrap(p,a,j):
                x,y,z=p
                return x+s*13*math.sin(a+.52*j),y,z
            rows=[]
            for a in range(543,674,26):
                size=53-(a-543)*.077
                rows.extend([(s*a,size,size),(s*(a+7),size+1,size+1),(s*(a+24),size-3,size-3)])
            k.loft("pine",rows[::s],x=-1440,z=-68,arm=True,sides=24,square=.96,warp=wrap)
            k.paint.append((start,len(k.v),[.52,.53,.43]))
        wrist("ink",[(677,46,44),(695,46,43),(705,36,32),(737,31,25),(757,25,20)])
        if not far:
            wrist("trim" if s<0 else "leather",[(704,40,35),(733,36,31)])
            if s>0:
                pad("steel",720,1441,-100,38,38,14,True,box=.8)
                pad("ink",720,1441,-109,34,34,9,True,box=.9)
                badge(k,"chalk",[720,1441,-115],[-29,0,0],[0,29,0])
                k.uv[-4:]=[(1.5+u*.5,.5+v*.5) for u,v in [(0,1),(1,1),(1,0),(0,0)]]
    scarf(k,i,far)
    headgear(k,i,far,pad)
    # The carrier fits the different shoulder and rib cage widths.
    v=np.asarray(k.v); ids=np.asarray(k.j)
    v[ids==3]*=[[.81,1,.84],[.836,1,.88],[1,1,1],[.908,1,.914]][i]
    v[ids==0]*=np.array([k.waist[0]/156,1,k.waist[1]/113])
    k.v=list(v)
    weights=np.eye(len(BONES))[k.j]
    for thigh in (10,18):
        # Keep the upper tab of each drop-leg strap on the moving belt.
        tabs=ids==thigh
        t=np.clip((v[tabs,1]-828)/130,0,1)
        weights[tabs,thigh]=1-t
        weights[tabs,0]=t
    for foot in (12,20):
        upper=ids==foot
        t=np.clip((v[upper,1]-86)/108,0,1)
        weights[upper,foot]=1-t
        weights[upper,foot-1]=t
    t=np.clip((v[bridge:bridge_end,1]-997)/136,0,1)
    weights[bridge:bridge_end,0]=1-t
    weights[bridge:bridge_end,3]=t
    # Pin the fringe to the chest while the neck turns.
    neck=ids==4
    t=np.clip((v[neck,1]-1420)/112,0,1)
    weights[neck,3]=1-t
    weights[neck,4]=t
    colours=np.ones((len(k.v),3))
    for start,end,dye in k.paint: colours[start:end]=dye
    # Pale road dust catches the raised rand and heel.
    dust=np.clip((84-v[:,1])/57,0,1)*(.79+.21*np.sin(.37*v[:,2]+.19*v[:,0]))
    colours+=dust[:,None]*[.23,.14,.057]
    k.weights=list(weights); k.colours=list(colours)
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
    folds={key:np.load(src/(key+"_drape.npy")) for key in ("shirt","pants")}
    sleeve_colours=np.load(src/"sleeves.npy")
    for i in range(4):
        with np.load(src/f"person{i}.npz") as file: model=dict(file)
        for lod in ("","_far"):
            far=lod=="_far"; k=hardware(i,far)
            k.sleeve=sleeve_colours[i]; k.drape=folds
            for key,near,low in (("shirt",3380 if i==2 else 3910,638),("pants",2530 if i==2 else 3140,485)):
                clothing(k,i,model,key,low if far else near)
            v,n,uv,f,ao=k.bake()
            if len(f)>(3500 if far else 18000):
                raise ValueError(f"look{i}{lod} exceeds triangle budget ({len(f)})")
            ao*=np.array(k.colours)
            ao[:len(k.j)]*=.53
            ao[:len(k.j)]*=.88+.12*np.sin(v[:len(k.j),1,None]*217)
            skin=np.array(k.weights)
            j=np.zeros((len(v),4),int); weights=np.zeros_like(j,dtype=float)
            j[:,:2]=np.argsort(-skin,axis=1)[:,:2]
            weights[:,:2]=np.take_along_axis(skin,j[:,:2],axis=1)
            weights/=np.maximum(.0001,weights.sum(1,keepdims=True))
            if weights.sum(1).min()<.99: raise ValueError("Unbound vertex")
            name=f"look{i}"+lod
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
    if (Path(out)/"operator.glb").stat().st_size>4000000: raise ValueError("Operator size budget exceeded")


def build(source, out, work, pack):
    # Target skeleton and clips first; both files reset the scene.
    G.clear(); bpy.ops.import_scene.gltf(filepath=source + "/m2m/model.glb"); rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]; joint = {b.name: tuple(rig.matrix_world @ b.head_local) for b in rig.data.bones}; parent = {b.name: b.parent.name if b.parent else None for b in rig.data.bones}; frame = {b.name: rig.matrix_world @ b.matrix_local for b in rig.data.bones}
    moves(source, out, parent, frame, joint)
    wardrobe(out,work,joint,parent,pack,Path(source))
    dummy(source,out,work,pack)


def unit(v): return v / max(np.linalg.norm(v),1e-9)


def pipe(k,mat,pts,width,depth,across,n=12,box=.84):
    pts = np.array(pts,float); axes=[]
    for i,p in enumerate(pts):
        axis = unit(pts[min(len(pts)-1,i+1)]-pts[max(0,i-1)])
        out = unit(np.cross(across,axis)); side = np.cross(axis,out)
        axes.append(np.stack((side,axis,out),1))
    def bend(p,a,i): return pts[i]+axes[i]@p
    k.loft(mat,[(0,w,d) for w,d in zip(width,depth)],sides=n,square=box,warp=bend)
    return axes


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
        g = group[i]
        x,y,z = me.vertices[i].co
        if (.27<abs(x)<.32 and 1.14<z<1.36) or abs(x)<.086 and 1.24<z<1.37 or abs(x)<.065 and 1.592<z<1.658:
            return (.98,.215,.03,.39)
        if g.startswith(("thigh","calf","foot","ball")): return (.215,.235,.244,.45)
        return (.44,.46,.47,.44)
    no = [tuple(c.vector) for c in me.corner_normals]; three = lambda p: (p[0], p[2], -p[1])
    for part in ("head", "body"):
        F = [p for p in me.polygons if (sum(group[i].startswith(("head", "neck")) for i in p.vertices) >= 2) == (part == "head")]; v, n, c = [], [], []; pivot = np.array((0, 1.55 if part == "head" else 0, 0))
        for p in F:
            for li, i in zip(p.loop_indices, p.vertices): v.append(np.array(three(me.vertices[i].co)) - pivot); n.append(three(no[li])); c.append(colour(i))
        W.mesh("dummy_" + part, v, n, [(k, k + 1, k + 2) for k in range(0, len(v), 3)], [0] * len(F), color=c)
    print("DUMMY", top, W.stats); W.save(work + "/dummy_raw.glb"); pack(work + "/dummy_raw.glb", out + "/dummy.glb")


if __name__=="__main__": drape(Path(sys.argv[-1]))
