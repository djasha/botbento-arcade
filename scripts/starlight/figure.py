"""The couture figure: MakeHuman's CC0 base mesh, morphed into a long fashion-plate
silhouette standing on tiptoe, with a small game skeleton and four heads.

Everything downstream (garments, hats, shoes) is modelled around `Figure`."""
import json, os
from pathlib import Path
import numpy as np

MH = Path(os.environ.get("MAKEHUMAN", "~/opbuild/dl")).expanduser()
TARGETS = MH / "mhgit/src/makehuman/data/targets"
PACK = MH / "mhpacks/makehuman_system_assets"
BODY = 13380   # vertices of the human itself; helpers follow

BONES = ["hips", "spine", "chest", "neck", "head", "clavL", "armL", "foreL", "handL", "clavR", "armR", "foreR", "handR",
         "thighL", "shinL", "footL", "toeL", "thighR", "shinR", "footR", "toeR"]
PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19]
B = {b: i for i, b in enumerate(BONES)}

# (target, weight). Sides are applied to both.
BASE = [("macrodetails/caucasian-female-young", .45), ("macrodetails/african-female-young", .25), ("macrodetails/asian-female-young", .3),
        ("macrodetails/universal-female-young-averagemuscle-minweight", .55), ("macrodetails/universal-female-young-averagemuscle-averageweight", .45),
        ("macrodetails/height/female-young-averagemuscle-averageweight-maxheight", .55),
        ("macrodetails/proportions/female-young-averagemuscle-averageweight-idealproportions", .7),
        ("neck/neck-scale-vert-incr", .35), ("neck/neck-scale-horiz-decr", .5), ("torso/torso-scale-horiz-decr", .15),
        ("armslegs/upperlegs-height-incr", .55), ("armslegs/lowerlegs-height-incr", .75)]
FACE = [("eyes/?-eye-scale-incr", .85), ("eyes/?-eye-height2-incr", .35), ("nose/nose-scale-horiz-decr", .45), ("nose/nose-point-up", .3), ("nose/nose-volume-decr", .35),
        ("mouth/mouth-upperlip-volume-incr", .5), ("mouth/mouth-lowerlip-volume-incr", .5), ("mouth/mouth-angles-up", .3), ("chin/chin-triangle", .35), ("cheek/?-cheek-bones-incr", .4),
        ("eyes/?-eye-corner2-up", .35)]
HEADS = {
    "celine": [("macrodetails/caucasian-female-young", .5), ("macrodetails/african-female-young", -.2), ("macrodetails/asian-female-young", -.3), ("head/head-oval", .5), ("nose/nose-curve-concave", .3)],
    "sora": [("macrodetails/caucasian-female-young", -.4), ("macrodetails/african-female-young", -.25), ("macrodetails/asian-female-young", .65), ("head/head-round", .25)],
    "amara": [("macrodetails/caucasian-female-young", -.4), ("macrodetails/african-female-young", .7), ("macrodetails/asian-female-young", -.3), ("mouth/mouth-scale-horiz-incr", .3)],
    "ren": [("macrodetails/caucasian-female-young", -.25), ("macrodetails/african-female-young", -.25), ("macrodetails/asian-female-young", .5), ("head/head-square", .55), ("chin/chin-width-incr", .4),
            ("mouth/mouth-upperlip-volume-incr", -.45), ("mouth/mouth-lowerlip-volume-incr", -.35), ("eyes/?-eye-scale-incr", -.4), ("nose/nose-scale-vert-incr", .3)],
}


def target(name):
    out = np.zeros((19158, 3))
    for side in (("l", "r") if "?" in name else ("",)):
        for line in open(TARGETS / (name.replace("?", side) + ".target")):
            if line[0] != "#" and line.strip():
                i, *d = line.split(); out[int(i)] += [float(x) for x in d]
    return out


def load_obj(path):
    v, vt, faces, group = [], [], [], ""
    for line in open(path):
        p = line.split()
        if not p: continue
        if p[0] == "v": v.append([float(x) for x in p[1:4]])
        elif p[0] == "vt": vt.append([float(x) for x in p[1:3]])
        elif p[0] == "g": group = p[1] if len(p) > 1 else ""
        elif p[0] == "f":
            c = [q.split("/") for q in p[1:]]; faces.append(([int(q[0]) - 1 for q in c], [int(q[1]) - 1 if len(q) > 1 and q[1] else 0 for q in c], group))
    return np.array(v), np.array(vt), faces


def rot(axis, angle):
    axis = np.asarray(axis, float) / np.linalg.norm(axis); a = np.radians(angle); K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


def smooth(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)


class Figure:
    def __init__(s):
        s.v0, s.uv, s.faces = load_obj(MH / "mh/base.obj")
        skel = json.load(open(MH / "mh/default.mhskel")); weights = json.load(open(MH / "mh/default_weights.mhw"))["weights"]
        s.joints, s.bones = skel["joints"], skel["bones"]
        v = s.v0 + sum(target(t) * w for t, w in BASE + FACE)
        s.heads = {k: sum(target(t) * w for t, w in spec) for k, spec in HEADS.items()}
        J = lambda name, end="head": v[s.joints[s.bones[name][end]]].mean(0)
        # Full MakeHuman weights drive the rest-pose edit, then fold into the game bones.
        names = list(weights); W = np.zeros((len(v), len(names)))
        for k, n in enumerate(names):
            for i, w in weights[n]: W[i, k] = w
        W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
        s.names, s.fullW = names, W
        chain = {n: s.bones[n]["parent"] for n in s.bones}
        def under(root):
            keep = set()
            for n in s.bones:
                p = n
                while p:
                    if p == root: keep.add(n); break
                    p = chain[p]
            return keep
        def bend(pivot, R, members):
            nonlocal v
            m = np.array([n in members for n in names]); w = W[:, m].sum(1, keepdims=True); moved = (v - pivot) @ R.T + pivot; v = v * (1 - w) + moved * w
            # Joint cubes are unweighted helpers: carry them with the bone they mark.
            for n in members:
                for end in ("head", "tail"):
                    if n == root_bone and end == "head": continue
                    ids = [i for i in s.joints[s.bones[n][end]] if W[i].sum() < .5 and i not in done]
                    v[ids] = moved[ids]; done.update(ids)
        for side, sx in (("L", 1), ("R", -1)):
            # Tiptoe stance: one arched line from shin to toes, like a couture mannequin.
            for root_bone, angle in (("foot." + side, 47), ("toe1-1." + side, None)):
                done = set()
                if angle: bend(J(root_bone), rot([1, 0, 0], angle), under(root_bone))
            toes = set().union(*(under(f"toe{k}-1.{side}") for k in range(1, 6))); root_bone, done = "none", set()
            pivot = np.mean([J(f"toe{k}-1.{side}") for k in range(1, 6)], 0); bend(pivot, rot([1, 0, 0], -46), toes)
            # Relaxed fingers.
            for f, curls in ((2, (12, 20, 12)), (3, (18, 24, 14)), (4, (22, 28, 16)), (5, (26, 28, 16)), (1, (4, 10, 12))):
                for k, a in enumerate(curls, 1):
                    root_bone, done = f"finger{f}-{k}.{side}", set(); a0, a1 = J(root_bone), J(root_bone, "tail"); along = a1 - a0
                    knuckle = J("finger5-1." + side) - J("finger2-1." + side); axis = knuckle if f != 1 else np.cross(along, knuckle)
                    bend(a0, rot(axis, a * (1 if f != 1 else .6) * sx), under(root_bone))
        s.scale = .1
        v = v * s.scale; s.v = v
        # Collapse to the game skeleton.
        def fold(n):
            side = n[-1] if n[-2:] in (".L", ".R") else ""
            while n:
                b = n.split(".")[0]
                if b in ("head",): return "head"
                if b.startswith("neck"): return "neck"
                if b in ("spine01", "spine02"): return "chest"
                if b in ("spine03", "spine04"): return "spine"
                if b in ("spine05", "root", "pelvis"): return "hips"
                if b in ("clavicle", "shoulder01"): return "clav" + side
                if b.startswith("upperarm"): return "arm" + side
                if b.startswith("lowerarm"): return "fore" + side
                if b in ("wrist",): return "hand" + side
                if b.startswith("upperleg"): return "thigh" + side
                if b.startswith("lowerleg"): return "shin" + side
                if b == "foot": return "foot" + side
                if b.startswith("toe"): return "toe" + side
                n = chain[n]
            return "hips"
        s.W = np.zeros((len(v), len(BONES)))
        for k, n in enumerate(names): s.W[:, B[fold(n)]] += W[:, k]
        Jm = lambda name, end="head": v[s.joints[s.bones[name][end]]].mean(0)
        P = np.zeros((len(BONES), 3)); src = {"hips": "root", "spine": "spine04", "chest": "spine02", "neck": "neck01", "head": "head"}
        for b, n in src.items(): P[B[b]] = Jm(n)
        for S in "LR":
            for b, n in (("clav", "clavicle"), ("arm", "upperarm01"), ("fore", "lowerarm01"), ("hand", "wrist"), ("thigh", "upperleg01"), ("shin", "lowerleg01"), ("foot", "foot")): P[B[b + S]] = Jm(n + "." + S)
            P[B["toe" + S]] = np.mean([Jm(f"toe{k}-1.{S}") for k in range(1, 6)], 0)
        P[B["hips"]][1] = (P[B["thighL"]][1] + P[B["spine"]][1]) / 2
        # Stand on the floor.
        floor = v[:BODY, 1].min(); v[:, 1] -= floor; P[:, 1] -= floor
        s.P = P; s.height = v[:BODY, 1].max()
        s.group = {}
        for k, (f, t, g) in enumerate(s.faces): s.group.setdefault(g, []).append(k)
        s.tights = np.unique([i for k in s.group["helper-tights"] for i in s.faces[k][0]])

    def head_shape(s, key):
        """Body positions with one character's head, blended out below the jaw."""
        d = s.heads[key] * s.scale; neck, head = s.P[B["neck"]], s.P[B["head"]]
        w = smooth((s.v[:, 1] - neck[1]) / (head[1] - neck[1])); w *= (s.W[:, B["head"]] + s.W[:, B["neck"]] > .3) | (s.W.sum(1) < .5)
        # Remove the body-wide shift the macro targets carry.
        anchor = np.argsort(np.linalg.norm(s.v[:BODY] - head, axis=1))[:200]; d = d - d[anchor].mean(0)
        return s.v + d * w[:, None]

    def fit(s, mhclo, v):
        """Position a MakeHuman proxy (hair, eyes, lashes) on the morphed body."""
        refs, scale, reading, obj = [], {}, False, None
        for line in open(mhclo):
            p = line.split()
            if not p: continue
            if p[0] == "obj_file": obj = Path(mhclo).parent / p[1]
            elif p[0] in ("x_scale", "y_scale", "z_scale"): scale[p[0][0]] = (int(p[1]), int(p[2]), float(p[3]))
            elif p[0] == "verts": reading = True
            elif reading:
                try: refs.append([float(x) for x in p]) if len(p) in (1, 9) else None
                except ValueError: reading = False
        k = np.array([abs(v[scale[a][0], i] - v[scale[a][1], i]) / scale[a][2] if a in scale else s.scale for i, a in enumerate("xyz")])
        out = np.array([v[int(r[0])] if len(r) == 1 else v[int(r[0])] * r[3] + v[int(r[1])] * r[4] + v[int(r[2])] * r[5] + np.array([r[6], r[7], r[8]]) * k for r in refs])
        _, uv, faces = load_obj(obj)
        return out, uv, faces


def normals(v, tris):
    n = np.zeros_like(v); f = np.cross(v[tris[:, 1]] - v[tris[:, 0]], v[tris[:, 2]] - v[tris[:, 0]])
    for i in range(3): np.add.at(n, tris[:, i], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def tri(faces): return np.array([(f[0], f[i], f[i + 1]) for f in faces for i in range(1, len(f) - 1)])
