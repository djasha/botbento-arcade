# Unpacks the game's packed operator art into plain colour, normal and mask maps. maps.py <repo> <work>/tex
import json, os, struct, sys, numpy as np; from PIL import Image
C, T = sys.argv[1:3]; W = C + "/public/blockzero/weapons/"; Image.MAX_IMAGE_PIXELS = None; os.makedirs(T, exist_ok=True)
for name in ("operator", "attachments", "bx14", "osprey"):
    b = open(W + name + ".glb", "rb").read(); n = struct.unpack_from("<I", b, 12)[0]; j = json.loads(b[20:20+n]); body = b[20+n+8:]
    for i, im in enumerate(j["images"]): v = j["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); open(f"{T}/{name}_{i}.webp", "wb").write(body[o:o+v["byteLength"]])
ss = lambda a,b,x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
A = Image.open(T+"/operator_0.webp"); AN = Image.open(T+"/operator_1.webp").convert("RGB")
for n in range(4):
    q = (n%2, n//2); tile = A.crop((q[0]*2048,q[1]*2048,q[0]*2048+2048,q[1]*2048+2048)); nt = AN.crop((q[0]*1536,q[1]*1536,q[0]*1536+1536,q[1]*1536+1536)).resize((4096,4096),Image.LANCZOS)
    r,g,b,al = tile.split(); col = Image.merge("RGB",(r,g,b)).resize((4096,4096),Image.LANCZOS); col.paste(Image.open(W+f"look{n}.webp").convert("RGB"),(0,0)); nt.paste(Image.open(W+f"look{n}_surface.webp").convert("RGB"),(0,0))
    a = np.asarray(al.resize((4096,4096),Image.BICUBIC),np.float32)/255; s = np.asarray(nt,np.float32)/255
    cover = ss(.075,.26,a); skin = 1-ss(.015,.049,abs(a-.353)); hair = (1-ss(.305,.347,a))+ss(.378,.405,a)*(1-ss(.42,.465,a)); team = np.clip((a-.51)*2.05,0,1)
    rough = np.clip(s[...,2],.36,.91); rough = rough*(1-hair)+.5*hair; metal = (a>.46)*(1-ss(.38,.51,s[...,2]))*.7
    k = (.9*(1-skin)+.6*skin)[...,None]; xy = (s[...,:2]*2-1)*k; z = np.sqrt(np.maximum(.05,1-(xy**2).sum(-1))); nor = np.dstack([xy*.5+.5,z*.5+.5])
    save = lambda name,arr: Image.fromarray((np.clip(arr,0,1)*255+.5).astype(np.uint8)).save(f"{T}/look{n}_{name}.png",compress_level=1)
    col.save(f"{T}/look{n}_col.png",compress_level=1); save("nor",nor); save("mask",np.dstack([cover,skin,hair])); save("pbr",np.dstack([rough,metal,team])); print(n, skin.mean(), hair.mean(), team.mean())
