# Turns one exported operator into compact coloured geometry for the shareable GLB.
# Edges are split only where the artwork changes, so faces and weave keep their detail.
import json, struct, sys, base64, numpy as np; from PIL import Image
glb, T, look, gun, out = sys.argv[1:6]; look = int(look); Image.MAX_IMAGE_PIXELS = None; LIMIT = int(sys.argv[6]) if len(sys.argv) > 6 else 21000
b = open(glb, "rb").read(); n = struct.unpack_from("<I", b, 12)[0]; j = json.loads(b[20:20+n]); bin_ = b[20+n+8:]
def acc(i):
    a = j["accessors"][i]; v = j["bufferViews"][a["bufferView"]]; k = {"SCALAR":1,"VEC2":2,"VEC3":3,"VEC4":4}[a["type"]]; t = {5126:"<f4",5125:"<u4",5123:"<u2"}[a["componentType"]]; o = v.get("byteOffset",0)+a.get("byteOffset",0)
    return np.frombuffer(bin_, t, a["count"]*k, o).reshape(-1,k) if k>1 else np.frombuffer(bin_, t, a["count"], o)
lin = lambda x: np.where(x <= .04045, x/12.92, ((x+.055)/1.055)**2.4)
def load(name, size, mode="RGB"): return np.asarray(Image.open(f"{T}/{name}").convert(mode).resize((size,size), Image.LANCZOS), np.float32)/255
def sample(img, uv): h, w = img.shape[:2]; x = np.clip(uv[:,0]*w-.5,0,w-1.001); y = np.clip(uv[:,1]*h-.5,0,h-1.001); i, k = x.astype(int), y.astype(int); fx, fy = (x-i)[:,None], (y-k)[:,None]; return (img[k,i]*(1-fx)+img[k,i+1]*fx)*(1-fy)+(img[k+1,i]*(1-fx)+img[k+1,i+1]*fx)*fy
P, U, I, S_, M = [], [], [], [], []; base = 0; groups = []
tex = { "body": (load(f"look{look}_col.png",2048), load(f"look{look}_pbr.png",1024), load(f"look{look}_mask.png",1024)) }
tile = Image.open(f"{T}/operator_2.webp").convert("RGB"); w = tile.width//2; tile.crop(((look%2)*w,(look//2)*w,(look%2)*w+w,(look//2)*w+w)).save(f"{T}/glove_{look}.png")
arm = load("operator_3.webp",512); g = load(f"glove_{look}.png",512); tex["glove"] = (g*arm[...,:1], np.dstack([arm[...,1],arm[...,2],0*arm[...,0]]), None)
for name in (gun, "attachments"): o = load(name+"_1.webp",512); tex[name] = (load(name+"_0.webp",768), np.dstack([o[...,1],o[...,2],0*o[...,0]]), None)
for node in j["nodes"]:
    if "mesh" not in node: continue
    p = j["meshes"][node["mesh"]]["primitives"][0]; at = p["attributes"]; pos = acc(at["POSITION"]); uv = acc(at["TEXCOORD_0"]).copy(); idx = acc(p["indices"]).reshape(-1,3).astype(np.int64); name = node["name"]
    key = "body" if name.startswith("body") else "glove" if name.startswith("glove") else "attachments" if name.split("_")[1] in ("holo","foregrip","reflex","scope","suppressor") else gun
    if key == "body": uv = uv*2-np.array([look%2, look//2])
    groups.append((key, pos, uv, idx, acc(at["NORMAL"]))); print(name, key, len(pos), len(idx))
def refine(pos, uv, idx, img, budget, least=.0022):
    for level in range(4):
        e = np.sort(np.concatenate([idx[:,[0,1]], idx[:,[1,2]], idx[:,[2,0]]]),1); u, inv = np.unique(e, axis=0, return_inverse=True); inv = inv.reshape(3,-1).T
        a, c = u[:,0], u[:,1]; mid = (uv[a]+uv[c])/2; length = np.linalg.norm(pos[a]-pos[c],axis=1); ca, cc = sample(img,uv[a]), sample(img,uv[c]); err = np.zeros(len(u))
        for t in (.25,.5,.75): err = np.maximum(err, np.abs(sample(img, uv[a]*(1-t)+uv[c]*t)-(ca*(1-t)+cc*t)).sum(1))
        score = err*np.sqrt(length/.01); score[length < least*2] = 0; room = budget-len(pos)
        if room < 50: break
        cut = max(.09, np.sort(score)[::-1][min(room, len(score)-1)]); split = score > cut
        if not split.any(): break
        new = np.full(len(u), -1); new[split] = len(pos)+np.arange(split.sum()); pos = np.concatenate([pos, (pos[a]+pos[c])[split]/2]); uv = np.concatenate([uv, mid[split]]); tri = []
        m = new[inv]; k = (m>=0).sum(1)
        tri.append(idx[k==0]); q = k==3; A,B,C = idx[q].T; x,y,z = m[q].T; tri += [np.stack(s,1) for s in ((A,x,z),(x,B,y),(z,y,C),(x,y,z))]
        for r in range(3):
            i0, i1, i2 = r, (r+1)%3, (r+2)%3; q = (k==1)&(m[:,r]>=0); A,B,C = idx[q][:,i0],idx[q][:,i1],idx[q][:,i2]; x = m[q][:,r]; tri += [np.stack((A,x,C),1), np.stack((x,B,C),1)]
            q = (k==2)&(m[:,r]<0); A,B,C = idx[q][:,i0],idx[q][:,i1],idx[q][:,i2]; y, z = m[q][:,i1], m[q][:,i2]; tri += [np.stack((A,B,y),1), np.stack((A,y,z),1), np.stack((z,y,C),1)]
        idx = np.concatenate(tri); print("  level", level, len(pos), len(idx))
    return pos, uv, idx
V, F, Col, Mat, Nor = [], [], [], [], []; off = 0
for key, pos, uv, idx, nor in groups:
    img, pbr, mask = tex[key]; budget = LIMIT if key == "body" else len(pos)*(1.6 if key == "glove" else 1.35)
    pos, uv, idx = refine(pos, uv, idx, img, int(budget)); c = lin(sample(img, uv)); m = sample(pbr, uv); tint = np.zeros(len(pos)) if key != "body" else m[:,2]
    # Hair strands and lashes are cut out in the game; here only their solid part stays.
    if mask is not None: keep = sample(mask, uv)[:,0][idx].mean(1) > .5; idx = idx[keep]
    # Face groups: 0 cloth and skin, 1 metal and polymer, 2 the parts that take the accent.
    face = np.where(key in ("body","glove"), 0, 1)*np.ones(len(idx), int); fn = np.zeros((len(pos),3)); hard = key not in ('body','glove')
    if hard: fn[:len(nor)] = np.round(nor*1.4) # keeps machined edges crisp
    Nor.append(fn); face[(tint[idx].mean(1) > .55)] = 2; V.append(pos); Col.append(c); F.append(idx+off); Mat.append(face); off += len(pos)
V, Col, F, Mat, Nor = map(np.concatenate, (V, Col, F, Mat, Nor))
# Weld what the texture seams had split, keeping colour borders apart.
key = np.concatenate([np.round(V*2500).astype(int), np.round(Col*20).astype(int), Nor.astype(int)],1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); V, Col, F = V[first], Col[first], inv[F]; ok = (F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2]); F, Mat = F[ok], Mat[ok]
order = np.argsort(Mat, kind="stable"); F, Mat = F[order], Mat[order]; counts = [int((Mat==i).sum()) for i in range(3)]
# Renumber by first use, so neighbouring indices stay close and pack well.
flat = F.ravel(); _, fi = np.unique(flat, return_index=True); seq = flat[np.sort(fi)]; re = np.full(len(V), -1); re[seq] = np.arange(len(seq)); F = re[F]; V, Col = V[seq], Col[seq]
lo, hi = V.min(0), V.max(0); q = np.round((V-lo)/(hi-lo).max()*16383).astype(np.int64); srgb = np.where(Col<=.0031308, Col*12.92, 1.055*np.maximum(Col,1e-9)**(1/2.4)-.055); cq = np.clip(np.round(srgb*127),0,127).astype(np.int64)
def pack(values):
    z = np.where(values<0, -2*values-1, 2*values); o = bytearray()
    for v in z.tolist():
        while v > 127: o.append(v&127|128); v >>= 7
        o.append(v)
    return bytes(o)
d = lambda x: np.diff(x, axis=0, prepend=np.zeros((1,)+x.shape[1:],np.int64)); high = np.maximum.accumulate(np.concatenate([[0],F.ravel()[:-1]+1]))
blob = pack(d(q).ravel())+pack(d(cq).ravel())+pack(high-F.ravel()); print("vertices", len(V), "triangles", len(F), counts, "bytes", len(blob), "size", hi-lo)
head = { "vertices": len(V), "faces": counts, "low": [round(float(x),4) for x in lo], "span": round(float((hi-lo).max()),4) }
open(out,"w").write("// Baked from the in-game operator by scripts/blockzero/keyart/bake_model.py. Do not edit.\nexport const shape = "+json.dumps(head)+";\nexport const data = \""+base64.b64encode(blob).decode()+"\";\n")
