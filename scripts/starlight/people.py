"""Skin, faces, eyes, hair and the split body, painted and packed for the four stylists.

Face detail starts from one soft CC0 MakeHuman community texture; skin tone, lips, lids,
liner, blush and iris are painted here so each character has an original look."""
import subprocess
from pathlib import Path
import bpy
import numpy as np
from figure import B, BODY, MH, PACK, smooth, tri
from cloth import Cloth, join, tube

SKIN = MH / "mhpacks/skins01/skins/onlytheghosts_young_eurasian_female/young_eurasian_female_diffuse.png"
RED = MH / "mhpacks/skins01/skins/toigo_light_skin_with_makeup"
CAST = {
    "celine": dict(tone=(.93, .71, .60), lip=(.80, .16, .27), lid=(.86, .50, .52), blush=(.92, .42, .42), iris=(.25, .48, .62), hair="long01", dye=(.92, .70, .44), brow=(.55, .38, .24)),
    "sora": dict(tone=(.90, .69, .54), lip=(.74, .22, .36), lid=(.52, .36, .74), blush=(.90, .45, .45), iris=(.36, .24, .55), hair="ponytail01", dye=(.30, .20, .42), brow=(.14, .09, .12)),
    "amara": dict(tone=(.42, .235, .155), lip=(.55, .10, .16), lid=(.78, .50, .16), blush=(.58, .20, .14), iris=(.32, .17, .07), hair="braid01", dye=(.20, .12, .09), brow=(.06, .035, .03)),
    "ren": dict(tone=(.80, .575, .43), lip=(.66, .36, .33), lid=(.50, .36, .32), blush=(.80, .45, .38), iris=(.15, .33, .30), hair="bob01", dye=(.16, .22, .25), brow=(.07, .06, .07)),
}
FACE = (.735, .275, .985, .690)   # u0, v0, u1, v1 of the face, ears and throat in the MakeHuman layout
FW, FH = 640, 1064
EYE = 192


def load(path, size=None):
    im = bpy.data.images.load(str(path)); im.colorspace_settings.name = "Non-Color"
    if size: im.scale(*size)
    w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(h, w, 4)[::-1].copy()


def save(a, path, quality=86):
    a = np.clip(a, 0, 1); a = a if a.shape[2] == 4 else np.concatenate([a, np.ones(a.shape[:2] + (1,))], 2); h, w = a.shape[:2]; im = bpy.data.images.new("out", w, h, alpha=True); im.colorspace_settings.name = "Non-Color"; im.pixels.foreach_set(a[::-1].astype(np.float32).ravel()); im.filepath_raw = str(path) + ".png"; im.file_format = "PNG"; im.save(); bpy.data.images.remove(im)
    subprocess.run(["cwebp", "-quiet", "-q", str(quality), "-alpha_q", "90", "-m", "6", "-sharp_yuv", str(path) + ".png", "-o", str(path) + ".webp"], check=True); Path(str(path) + ".png").unlink(); return Path(str(path) + ".webp")


def blur(a, r):
    k = np.exp(-np.linspace(-2.2, 2.2, 2 * r + 1) ** 2); k /= k.sum()
    for ax in (0, 1):
        p = np.pad(a, [(r, r) if i == ax else (0, 0) for i in range(a.ndim)], "edge"); a = np.apply_along_axis(lambda x: np.convolve(x, k, "valid"), ax, p)
    return a


def sample(a, u, v):
    h, w = a.shape[:2]; x, y = np.clip(u * w - .5, 0, w - 1.001), np.clip((1 - v) * h - .5, 0, h - 1.001); i, j = x.astype(int), y.astype(int); fx, fy = (x - i)[..., None], (y - j)[..., None]
    return a[j, i] * (1 - fx) * (1 - fy) + a[j, i + 1] * fx * (1 - fy) + a[j + 1, i] * (1 - fx) * fy + a[j + 1, i + 1] * fx * fy


def face_masks(F):
    """Lips and eyes located once from a made-up skin, then kept as clean shapes."""
    red = load(next(RED.glob("*.png"))); U, V = np.meshgrid(np.linspace(FACE[0], FACE[2], FW), np.linspace(FACE[3], FACE[1], FH)); c = sample(red, U, V)[..., :3]
    lips = blur(smooth((c[..., 0] - c[..., 1] - .42) / .18), 4); lips[:FH // 3] = 0; eyes = blur(smooth((c[..., 2] - c[..., 0] + .06) / .14), 3); near = blur(smooth((.36 - c.mean(-1)) / .12), 3)
    x = np.linspace(0, 1, FW)[None]; y = np.linspace(0, 1, FH)[:, None]; ys, xs = np.nonzero(lips > .5); return dict(lips=lips, eyes=eyes, dark=near, lx=xs.mean() / FW, ly=ys.mean() / FH, x=x, y=y)


def paint_face(F, who, M, detail):
    c = CAST[who]; tone = np.array(c["tone"]); x, y = M["x"], M["y"]; mean = blur(detail, 40); soft = np.clip(detail / np.maximum(mean, .05), .55, 1.25) ** (.8 if who != "amara" else .6); wide = np.clip(mean / np.median(mean.reshape(-1, 3), 0), .82, 1.12)
    cx, cy = .45, M["ly"]; face = np.exp(-(((x - cx) / .33) ** 4 + ((y - cy) / .19) ** 4))[..., None]; img = tone * (1 + (soft * wide - 1) * face)
    lay = lambda m, col, k: img * (1 - np.clip(m, 0, 1)[..., None] * k) + np.array(col) * np.clip(m, 0, 1)[..., None] * k
    for ey in M["ey"]:
        img = lay(np.exp(-(((x - M["ex"] + .035) / .075) ** 2 + ((y - ey) / .040) ** 2)), c["lid"], .70 if who != "ren" else .30)
        img = lay(np.exp(-(((x - M["ex"] - .17) / .11) ** 2 + ((y - ey - np.sign(ey - cy) * .028) / .034) ** 2)), c["blush"], .46 if who != "ren" else .16)
    for ey in M["ey"]:  # Brows: a tapered arch of fine strokes.
        d = (y - ey) / .062; out = d * np.sign(ey - cy); arch = M["ex"] - .098 + .030 * np.maximum(out - .15, 0) ** 2 + .012 * np.maximum(-out - .3, 0); wide = .013 * smooth((1.15 - out) / .9) * smooth((out + 1.05) / .3) + 1e-4
        img = lay(np.exp(-((x - arch) / wide) ** 2) * (np.abs(d) < 1.15) * (.72 + .28 * np.sin(y * FH * 1.1 + x * 260)), c["brow"], .34)
    img = lay(blur(M["dark"], 5) * 1.3, (.05, .025, .03), .95); lip = M["lips"]; img = lay(lip, c["lip"], .86 if who != "ren" else .45); img = np.clip(img + (lip * np.exp(-((x - M["lx"] - .035) / .016) ** 2 - ((y - cy) / .030) ** 2))[..., None] * .34, 0, 1); return img


def iris(c):
    n = EYE; y, x = np.mgrid[0:n, 0:n] / n - .5; r = np.hypot(x, y); a = np.arctan2(y, x); col = np.ones((n, n, 3)) * [.95, .93, .92]; col -= (smooth((r - .30) / .2) * .10)[..., None] * [0, 1, 1]; k = smooth((.235 - r) / .015)[..., None]; streak = .75 + .35 * np.sin(a * 31 + np.sin(a * 7) * 2) * smooth(r / .2); ir = np.array(c) * streak[..., None] * (.8 + 1.1 * smooth((y + .12) / .3))[..., None] * smooth((.262 - r) / .06)[..., None]
    col = col * (1 - k) + ir * k; p = smooth((.105 - r) / .012)[..., None]; col = col * (1 - p) + .015 * p; ring = np.exp(-((r - .228) / .016) ** 2)[..., None]; col *= 1 - .6 * ring; low = (np.exp(-((r - .165) / .045) ** 2) * smooth((y - .02) / .12))[..., None]; col = np.clip(col + low * np.array(c) * 1.1, 0, 1)
    for dx, dy, s, g in ((-.072, -.088, .058, 1), (.080, .075, .030, .75), (-.005, -.135, .016, .8)): h = (smooth((s - np.hypot(x - dx, y - dy)) / .012) * g)[..., None]; col = col * (1 - h) + h
    return col


class People:
    def __init__(s, fig, work):
        s.F, s.work = fig, Path(work); s.work.mkdir(parents=True, exist_ok=True); U, V = np.meshgrid(np.linspace(FACE[0], FACE[2], FW), np.linspace(FACE[3], FACE[1], FH)); s.detail = blur(sample(load(SKIN), U, V)[..., :3], 2); s.M = face_masks(fig); F = fig
        # Eye positions come from the mesh, not from pixels.
        def at(p): i = [(k, a) for k in F.group["body"] for a in range(len(F.faces[k][0]))]; vs = np.array([F.faces[k][0][a] for k, a in i]); d = np.linalg.norm(F.v[vs] - p, axis=1); k, a = i[int(d.argmin())]; u = F.uv[F.faces[k][1][a]]; return (u[0] - FACE[0]) / (FACE[2] - FACE[0]), (FACE[3] - u[1]) / (FACE[3] - FACE[1])
        pts, _, _ = F.fit(PACK / "eyes/low-poly/low-poly.mhclo", F.v); e = [pts[pts[:, 0] * k > 0].mean(0) + [0, 0, .02] for k in (1, -1)]; q = [at(p) for p in e]; s.M["ex"] = (q[0][0] + q[1][0]) / 2; s.M["ey"] = (q[0][1], q[1][1]); print("eyes", q, "lips", s.M["lx"], s.M["ly"])
    def corner(s, v, faces, uv, w):
        """Weld per-corner texture coordinates into a Cloth."""
        key, rows, f = {}, [], []
        for ids, ts in faces:
            g = []
            for i, t in zip(ids, ts):
                if (i, t) not in key: key[(i, t)] = len(rows); rows.append((i, t))
                g.append(key[(i, t)])
            f.append(g)
        i, t = np.array(rows).T; return Cloth(v[i], w[i], uv[t], f)
    def head(s, who):
        """Two cloths, skin+eyes and hair+lashes+brows, with their atlases."""
        F, c = s.F, CAST[who]; v = F.head_shape(who); face = s.corner(v, [F.faces[k][:2] for k in F.group["body"]], F.uv, F.W).clip(lambda q: q.v[:, 1] - 1.790)
        face.v -= face.normal() * (.0022 * smooth((1.812 - face.v[:, 1]) / .008))[:, None]
        AH = FH + EYE; uv = face.uv; uu = np.clip((uv[:, 0] - FACE[0]) / (FACE[2] - FACE[0]), .004, .996); vv = np.clip((FACE[3] - uv[:, 1]) / (FACE[3] - FACE[1]), .002, .998); throat = face.v[:, 1] < 1.9; face.uv = np.stack([uu, (vv * FH) / AH], 1); face.uv[throat] = [.004, (FH - 3) / AH]
        # Scalp and mouth sock sit outside the crop: flat tone.
        off = (uv[:, 0] < FACE[0]) | (uv[:, 1] < FACE[1]) | (uv[:, 1] > FACE[3]); face.uv[off & ~throat] = [.004, .002]
        pts, euv, ef = F.fit(PACK / "eyes/low-poly/low-poly.mhclo", v); ew = np.zeros((len(pts), len(F.W[0]))); ew[:, B["head"]] = 1; eyes = Cloth(pts, ew, np.zeros((len(pts), 2)), [f[0] for f in ef])
        for k in (1, -1):
            m = pts[:, 0] * k > 0; q = pts[m]; mid = (q.max(0) + q.min(0)) / 2; r = (q.max(0) - q.min(0)).max() / 2; look = np.array([0, 0, 1.]); p = (q - mid) / r; eyes.uv[m] = np.stack([(EYE * (.5 + p[:, 0] * .5)) / FW, (FH + EYE * (.5 - p[:, 1] * .5)) / AH], 1)
        img = np.ones((AH, FW, 3)) * c["tone"]; img[:FH] = paint_face(F, who, s.M, s.detail); img[FH:, :EYE] = iris(c["iris"]); tone = np.array(c["tone"]); img[:6, :8] = tone; img[FH - 8:FH, :8] = tone; k = np.minimum.reduce([smooth(np.linspace(0, 1, FW) / .05)[None].repeat(FH, 0), smooth(np.linspace(1, 0, FW) / .05)[None].repeat(FH, 0), smooth(np.linspace(0, 1, FH) / .03)[:, None].repeat(FW, 1), smooth(np.linspace(1, 0, FH) / .03)[:, None].repeat(FW, 1)])[..., None]; img[:FH] = img[:FH] * k + tone * (1 - k)
        skin = join(face, eyes); full = Cloth(v, F.W, F.uv[:1].repeat(len(v), 0), [f[0] for k in F.group["body"] for f in [F.faces[k]]]); skin.like = full.v, full.normal(); save(img, s.work / f"{who}_face", 90)
        H, STRIP, S = 840, 896, 1024; name = c["hair"]; tex = load(PACK / f"hair/{name}/{name}_diffuse.png", (S, H)); lum = tex[..., :3].mean(-1, keepdims=True); a = tex[..., 3:]; m = (lum * a).sum() / max(a.sum(), 1); dye = np.array(c["dye"])
        row = (lum * a).sum((1, 2)) / np.maximum(a.sum((1, 2)), 1); row = np.convolve(np.pad(np.where(row > .02, row, m), 30, "edge"), np.ones(61) / 61, "valid"); lum = lum * (m / row[:, None, None]) ** (.85 if who == "celine" else 0)  # No dip-dyed ends.
        streak = np.clip(.42 + .60 * lum / m, 0, min(1.45, 1.06 / dye.max())); atlas = np.zeros((S, S, 4)); atlas[:H, :, :3] = dye * streak; atlas[:H, :, 3:] = a; parts = []
        # A strip of clean combed strands for the sculpted locks and braids.
        rng = np.random.default_rng(3); v_ = np.linspace(0, 1, STRIP - H)[:, None]; u_ = np.linspace(0, 1, S)[None]; comb = sum(np.sin(v_ * f + u_ * k + q) for f, k, q in zip(rng.uniform(60, 260, 9), rng.uniform(-9, 9, 9), rng.uniform(0, 6, 9))) / 9; atlas[H:STRIP, :, :3] = dye * np.clip(.92 + .42 * comb + .30 * np.sin(u_ * 19) ** 8, .4, 1.5)[..., None]; atlas[H:STRIP, :, 3] = 1
        for path, x0, w_, col, gain in ((f"hair/{name}/{name}", 0, S, None, 1), ("eyebrows/eyebrow006/eyebrow006", 0, 512, c["brow"], 2.4), ("eyelashes/eyelashes03/eyelashes03", 512, 512, (.02, .012, .015), 1.5)):
            p, puv, pf = F.fit(PACK / (path + ".mhclo"), v); q = s.corner(p, [f[:2] for f in pf], puv, np.eye(len(F.W[0]))[[B["head"]] * len(p)])
            if col is None: q.uv = np.stack([q.uv[:, 0], (1 - q.uv[:, 1]) * H / S], 1); q.w = s.hang(q); q.inflate(.005); s.style(who, q); q = join(q, *s.sculpt(who, q, H / S, (STRIP - H) / S))
            else:
                t = load((PACK / path).with_suffix(".png"), (w_, S - STRIP)); atlas[STRIP:, x0:x0 + w_, :3] = col; atlas[STRIP:, x0:x0 + w_, 3] = np.clip(t[..., 3] * gain, 0, 1); q.uv = np.stack([(x0 + q.uv[:, 0] * w_) / S, (STRIP + (1 - q.uv[:, 1]) * (S - STRIP)) / S], 1); q.v[:, 2] += .0026 if 'brow' in path else .0012
            parts.append(q)
        crownv = parts[0].v; near = np.array([np.linalg.norm(crownv - q, axis=1).min() for q in face.v]); skin.paint[:len(face.v), 1] = smooth((.034 - near) / .014) * np.maximum(smooth((face.v[:, 1] - F.height + .075) / .02), smooth((.055 - face.v[:, 2]) / .02)) * smooth((face.v[:, 1] - 2.02) / .03)
        # Colour bleeds under transparent texels so filtered edges stay clean.
        for ch in range(3): atlas[:H, :, ch] = np.where(a[..., 0] > .05, atlas[:H, :, ch], dye[ch] * .6)
        save(atlas, s.work / f"{who}_hair", 82); return skin, join(*parts)
    def style(s, who, q):
        """Reshape the base hair: Hollywood waves for Celine, a fringe swept clear of the eyes for Ren."""
        x, y, z = q.v.T
        if who == "celine":
            k = smooth((2.13 - y) / .22); y2 = np.where(y < 2.02, 2.02 - (2.02 - y) * .60, y); wave = np.sin((2.16 - y2) * 46) * k; sg = np.sign(x) * smooth(np.abs(x) / .03); q.v = np.stack([x * (1 + .10 * k) + sg * wave * .014, y2, z + wave * .010 * smooth((z + .02) / .08) - .012 * k * (z > .02)], 1)
        if who == "ren":
            a, r = np.arctan2(x, z - .05), np.hypot(x, z - .05); k = smooth((2.185 - y) / .07) * smooth((a + 1.35) / .5) * smooth((.35 - a) / .4); a = a - .52 * k; r = r * (1 - .05 * k); q.v = np.stack([np.sin(a) * r, y, .05 + np.cos(a) * r], 1)
    def sculpt(s, who, q, v0, dv):
        """Solid locks on top of the hair cards, mapped to the combed strip."""
        out = []; w = np.zeros((1, q.w.shape[1])); w[0, B["head"]] = 1
        def lock(path, r, n=6, flat=.55, hang=False):
            c = tube(path, r, w[0], n, flat=flat); around, along = c.uv[:, 0].copy(), c.uv[:, 1].copy(); c.uv = np.stack([.03 + along * .94, v0 + dv * (.08 + .84 * np.abs(2 * (around % 1) - 1))], 1); c.paint[:, 0] = 1; c.w = s.hang(c) if hang else c.w; out.append(c)
        if who == "sora":  # A high, wrapped ponytail falling in soft waves.
            root = np.array([0, 2.190, -.062]); a = np.linspace(0, 2 * np.pi, 15); lock(np.stack([np.cos(a) * .030, root[1] + .012 + np.sin(a) * .012, root[2] - .012 + np.sin(a) * .026], 1), .010, 6, .8)
            for i, (sx, out_, ph) in enumerate(((0, .118, 0), (.45, .100, .8), (-.45, .100, 1.5), (.85, .078, 2.4), (-.85, .078, 3.1), (.25, .070, 4.0), (-.25, .070, 4.9))):
                t = np.linspace(0, 1, 18); drop = .60 - .05 * abs(sx) - .03 * (i % 3); arc = np.sin(np.minimum(1, t * 3.2) * np.pi / 2); p = np.stack([sx * .052 * arc + sx * .040 * t + .012 * np.sin(t * 13 + ph) * t, root[1] + .055 * np.sin(np.minimum(1, t * 3) * np.pi) * (1 - .3 * abs(sx)) - drop * np.maximum(0, t - .10) ** 1.12, root[2] - out_ * arc - .010 * np.sin(t * 13 + ph + .6) * t], 1); lock(p, (.006 + .024 * np.sin(np.minimum(1, t * 1.25 + .12) * np.pi) ** .6 * (1 - .45 * t)), 6, .62, True)
        if who == "amara":  # A woven crown around the head.
            n = 100; a = np.linspace(0, 2 * np.pi, n); y = 2.112 + .058 * np.cos(a); ang = np.arctan2(q.v[:, 0], q.v[:, 2] - .045); rad = np.hypot(q.v[:, 0], q.v[:, 2] - .045); r = np.array([max(rad[(np.abs(np.angle(np.exp(1j * (ang - b)))) < .20) & (np.abs(q.v[:, 1] - h) < .020)], default=.1) for b, h in zip(a, y)]); r = np.array([np.mean(np.take(r[:-1], range(i - 5, i + 6), mode="wrap")) for i in range(n)]); r = np.minimum(r, .132) + .004
            for k in range(3): ph = a * 9 + k * 2 * np.pi / 3; rr = r + .0085 * np.sin(2 * ph); lock(np.stack([np.sin(a) * rr, y + .0165 * np.sin(ph), .045 + np.cos(a) * rr], 1), .0118, 5, .85)
        return out
    def hang(s, q):
        """Long hair follows the head at the crown and the chest at the ends, with sway."""
        F = s.F; k = smooth((F.P[B["head"]][1] - .02 - q.v[:, 1]) / .22); w = np.zeros_like(q.w); w[:, B["head"]] = 1 - k * .75; w[:, B["chest"]] = k * .75; q.paint[:, 2] = k; return w
    def body(s, T):
        """The canonical body in regions, so a garment can hide exactly what it covers."""
        F = s.F; skin, tights = T.skin, T.tights; P = F.P; arm = T.arm; out = {}
        def cut(c, *fields):  # One field at a time: a combined minimum would nibble corners off.
            for f in fields: c = c.clip(f)
            return c
        above = lambda y: lambda c: c.v[:, 1] - y
        below = lambda y: lambda c: y - c.v[:, 1]
        trunk = lambda k: lambda c: k - arm(c)
        pt = lambda c, b: P[[B[b + "L"] if q > 0 else B[b + "R"] for q in c.v[:, 0]]]
        fore = lambda c: ((c.v - pt(c, "fore")) * (pt(c, "hand") - pt(c, "fore"))).sum(1); wrist = lambda c: ((c.v - pt(c, "hand")) * (pt(c, "hand") - pt(c, "fore"))).sum(1)
        out["torso"] = cut(tights, below(1.742), above(1.115), trunk(.5)).hem(.005, 1, .008)
        out["bodice"] = q = cut(tights, below(1.75), above(1.45), trunk(.5)); q.v -= q.normal() * (.0068 * smooth((q.v[:, 1] - 1.67) / .06))[:, None]  # Settles onto the skin before the neckline.
        out["shoulders"] = cut(skin, below(1.803), above(1.735), trunk(.52)); arms = cut(skin, lambda c: arm(c) - .48)
        out["upperarms"] = cut(arms, lambda c: .001 - fore(c)); out["forearms"] = cut(arms, fore, lambda c: .0035 - wrist(c)); out["hands"] = cut(arms, lambda c: wrist(c) + .001)
        out["thighs"] = cut(skin, below(1.14), above(.70), trunk(.5)); out["shins"] = cut(skin, below(.70), above(.19), trunk(.5)); out["feet"] = cut(skin, below(.19), trunk(.5))
        for n, c in out.items():
            if n != "torso": c.like = skin.v, skin.normal()
        return out
