"""Bake four uniforms and portraits. Run with isolated Python, Pillow, OpenCV and NumPy."""

import math
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image


def woven(tile, kind, rng):
    """Sew the repeating field and selvedge on a 2x loom. Each scarf chart
    spans a quarter turn, with 12 diamonds across about 170 mm of cotton."""

    def gaussian_filter(a, s):
        return cv2.GaussianBlur(a, (0, 0), s)

    h, w = tile.shape[:2]
    y, x = np.indices((h * 2, w * 2)) * 0.5
    u = (x - 16) / (w - 32)
    v = (y - 16) / (h - 32)
    # Warp and weft jitter together. Stitches overhang the crossings.
    a = u * 12 + 0.022 * np.sin(y * 0.27) + 0.024 * np.sin(x * 0.11)
    b = v * 10 + 0.018 * np.sin(0.24 * x + 0.14 * y)

    def repeat(t):
        return abs(t - np.round(t))

    def thread(t, along):
        d = repeat(t)
        return np.clip((0.14 - d) * 19, 0, 1) * (0.79 + 0.21 * np.cos(along * math.tau * 3))

    net = np.maximum(thread(a + b, a - b), thread(a - b, a + b))
    warp = np.cos(x * 1.35) * np.sin(y * 1.55) + 0.37 * np.sin(y * 2.8 + x * 0.45)
    noise = rng.normal(size=x.shape)

    edge = abs(v - 0.834)
    # The olive branch runs between two parallel black rails.
    phase = math.tau * a * 0.5
    branch = (v - 0.835) * 380 - 6 * np.sin(phase)
    leaf = (a % 1) - 0.5
    axis = abs(leaf) - 0.25
    tangent = branch * np.sign(leaf)
    shape = (axis / 0.23) ** 2 + ((tangent - 8 - 24 * axis) / 4.8) ** 2
    olive = np.maximum(np.clip(1.5 - shape, 0, 1), np.clip(2.8 - abs(branch), 0, 1))
    rails = (abs(edge - 0.076) < 0.011) | (abs(edge - 0.104) < 0.005) | (abs(edge - 0.13) < 0.004)
    if kind == "tatreez":
        # Counted cross-stitch diamonds with an eight-pointed rosette.
        dx = np.abs(np.round((a % 2 - 1) * 10))
        dy = np.abs(np.round((v - 0.834) * 100))
        flower = (dx + dy == 8) | (dx + dy == 5) | ((dx == dy) & (dx < 4)) | ((dx * dy == 0) & (dx + dy < 5))
        cross = np.clip(1.3 - abs(repeat(a * 10) - repeat(v * 100 - 83.4)) * 3, 0, 1)
        ink = np.maximum(flower * cross, rails * 0.92) + net * 0.115
        base = [123, 37, 56]
        dye = [254, 216, 147]
    else:
        ink = np.where(edge < 0.14, np.maximum(olive, rails), net)
        base = [238, 226, 199]
        dye = [24, 22, 25]
    height = ink * 0.84 - 0.24 * np.exp(-(((v - 0.97) / 0.006) ** 2))
    ink = gaussian_filter(ink, 0.8)
    rgb = base + ink[..., None] * (np.array(dye) - base)
    rgb += (noise * 7 + warp * 8 + 3 * np.sin(y * 0.64))[..., None]
    dy, dx = np.gradient(gaussian_filter(height, 1.2) + 0.10 * warp)

    def half(a):
        return a.reshape(h, 2, w, 2, -1).mean((1, 3))

    tile[:, :, :3] = half(rgb) / 255
    tile[:, :, 4:6] = 0.5 + half(np.stack([-dx, dy], 2)) * 0.63
    tile[:, :, 6] = np.sqrt(np.maximum(0.01, 0.25 - ((tile[:, :, 4:6] - 0.5) ** 2).sum(2))) + 0.5
    tile[:, :, 8] = 0.88


def uniform(i, key, rgba, nor, spec, rng):
    h, w = rgba.shape[:2]
    # Replace the tapes and sleeve badges on both colour and relief maps.
    if key in ("body", "helmet"):
        cuts = (
            [(308, 280, 346, 306, 46, 0)]
            if key == "helmet"
            else (
                [(72, 253, 110, 303, -39, 0), (399, 253, 438, 303, 39, 0)]
                if i == 3
                else [(67, 267, 106, 325, -41, 0), (405, 267, 444, 325, 41, 0), (238, 293, 246, 330, -17, 0)]
            )
        )
        if key == "body":
            # The rear carrier has a second, inverted name tape under the collar.
            cuts.append((241, 182, 270, 192, 0, 18))
        for x, y, r, b, dx, dy in cuts:
            for a in (rgba, nor, spec):
                a[y * h // 512 : b * h // 512, x * w // 512 : r * w // 512] = a[
                    (y + dy) * h // 512 : (b + dy) * h // 512, (x + dx) * w // 512 : (r + dx) * w // 512
                ]
    rgb = rgba[:, :, :3].astype(np.float32)
    lum = rgb.mean(2)
    # Retain broad contact shadows and fine stitching, attenuate the ACU mid-band.
    blur = lambda s: cv2.GaussianBlur(lum, (0, 0), s)
    value = (0.83 * blur(5) + 0.17 * lum + 0.62 * (lum - blur(1.2))) / 116
    shirt, webbing = [
        ([62, 72, 81], [42, 48, 53]),
        ([67, 85, 86], [34, 47, 51]),
        ([65, 72, 80], [44, 48, 50]),
        ([146, 122, 85], [87, 76, 56]),
    ][i]
    y, x = np.indices((h, w))
    x, y = x * 1024 / w, y * 1024 / h
    vest = (x > 310) & (x < 714) & (y < 735) if key == "body" else np.ones((h, w), bool)
    dye = np.where(vest[:, :, None], webbing, shirt)
    field = sum(
        cv2.resize(rng.normal(size=(s, s)), (w, h), interpolation=cv2.INTER_CUBIC) * a
        for s, a in [(22 + i * 2, 1), (52, 0.42), (132, 0.21)]
    )
    pattern = np.select([field > 1.34, field > .46, field < -.73], [1.31, 1.12, .76], .95)
    # Add a second ink with a different hue in the lightest printed islands.
    dye[(field > 1.34) & ~vest] += [10, 6, -2]
    value *= np.where(vest, 1.0, pattern)
    if key == "equipment":
        value = (blur(8) + 0.8 * (lum - blur(1.7))) / 116
    if key == "body":
        # Keep the suede quarters and laces separate from the printed fatigues.
        boots = (y > 873) & (abs(x - 512) > 98) & (abs(x - 512) < 300)
        dye[boots] = [[84, 68, 51], [101, 75, 52], [42, 40, 38], [72, 55, 41]][i]
        value[boots] = lum[boots] / 136
        dust = np.clip((y - 932) / 92, 0, 1) * boots
        dye += np.int32(dust[..., None] * [20, 17, 13])
        value *= 1 + .085 * np.exp(-((y - 798) / 38)**2) * ~vest
        spec[boots] = np.where(y[boots] > 995, 0, 64)
        if i == 3:
            skin = (rgb[:, :, 0] - rgb[:, :, 1] > 24) & (y > 648)
            dye[skin] = [146, 96, 69]
            value[skin] = lum[skin] / 128
            spec[skin] = 77
            rgba[skin, 3] = 90
    rgba[:, :, :3] = np.clip(value[:, :, None] * dye, 0, 255)


def trims(i):
    """Four small continuous charts in the spare scarf slot."""
    y, x = np.indices((512, 512))
    cloth = np.full((512, 512, 4), 128.0, float)
    cloth[:, :, :3] = [39, 39, 38]
    thread = 3 * np.sin(0.85 * x) + 3 * np.sin(0.72 * y + 0.21 * x)
    for top, h in [(128, 112), (240, 80)]:
        v = y - top
        edge = np.minimum(v, h - 1 - v)
        if top == 240:
            edge = np.minimum(edge, np.minimum(x // 3, (511 - x) // 3))
        field = edge >= 8
        cloth[field, :3] = [[58, 69, 78], [41, 61, 68], [105, 116, 124], [131, 119, 86]][i]
        cloth[field, 3] = 255
        cloth[(edge == 4) & (x % 9 < 6), :3] = 145
        cloth[(edge == 9) | (edge == 11), :3] *= 0.6
        if top == 128:
            stripe = (abs(v - 64) < 5) & ((x + v//2) % 88 < 37)
            cloth[stripe, :3] = [210, 154, 67]
            cloth[stripe, 3] = 128
            cloth[field, :3] *= (1 + 0.09 * np.sin(0.055 * x[field]) + 0.05 * np.cos(0.12 * x[field]))[
                :, None
            ]
    # Suede shaft with double stitching, eyelets and crossed cord.
    leather = np.array([[84, 68, 51], [101, 75, 52], [42, 40, 38], [72, 55, 41]][i])
    u = abs(x - 256)
    v = y - 320
    shaft = v >= 0
    cloth[shaft, :3] = leather
    cloth[shaft, :3] *= (
        0.93 + 0.08 * np.sin(x[shaft] * 0.076) + 0.045 * np.sin(y[shaft] * 0.25 + x[shaft] * 0.08)
    )[:, None]
    cloth[shaft & (u < 48), :3] *= 0.63
    cloth[shaft & ((v < 22) | (abs(u - 52) < 5) | (u > 220)), :3] *= 0.58
    cloth[shaft & ((v == 15) | (u == 60)) & ((x + y) % 9 < 6), :3] *= 1.6
    ring = np.hypot(u - 44, v % 36 - 18)
    cloth[shaft & (ring < 10), :3] = 24
    cloth[shaft & (abs(ring - 7) < 1.5), :3] = 85
    lace = np.minimum(abs((v + 0.413 * u) % 36 - 18), abs((v - 0.413 * u) % 36 - 18))
    cloth[shaft & (u < 45) & (lace < 6), :3] = 26
    cord = shaft & (u < 45) & (lace < 3.4)
    cloth[cord, :3] = leather * (1.08 + .12*np.sin(x[cord]*2.2 + y[cord]))[:, None]
    # Model the crimp of the leather, bevelled eyelets and round cord.
    fold = np.sin(.127*y + .9*np.sin(.063*x)) + .46*np.sin(.23*y + x*.046)
    cloth[shaft, :3] *= (1 + .083*fold[shaft])[:, None]
    height = fold*1.6 + 3*(u < 53) + 4*(v < 48) + .23*thread
    height += 2.8*np.exp(-((ring-7)/1.55)**2) - 4*(ring < 5)
    height += (u < 45)*6*np.exp(-(lace/3.4)**2)
    dy, dx = np.gradient(cv2.GaussianBlur(height, (5,5), 1))
    surface = np.full((512,512,3), [128,128,210], np.uint8)
    surface[shaft, :2] = np.clip(128 + 60*np.stack([-dx[shaft],dy[shaft]],1),0,255)
    surface[shaft, 2] = 161
    surface[shaft & (abs(ring-7)<2),2] = 84
    surface[cord,2] = 202
    cloth[:, :, :3] += thread[:, :, None]
    return Image.fromarray(np.uint8(np.clip(cloth, 0, 255))), Image.fromarray(surface)


def armour(tex, index):
    """Sixteen swatches from scanned surfaces, shared by all the rigid kit."""
    shell = [[53,61,66],[47,62,62],[85,89,87],[151,126,91]][index]
    cloth = [[43,47,49],[64,81,79],[81,80,70],[174,146,103]][index]
    colors = [[28,32,35],shell,[108,113,110],[196,103,24],[5,222,246],cloth,
              [16,19,23],[218,126,38],[66,72,73],[74,76,71],[155,158,140],cloth,
              [14,31,42],[211,194,154],[133,135,129],[201,249,255]]
    rgba = np.full((2048,2048,4),128,np.uint8)
    surface = np.full((2048,2048,3),128,np.uint8)
    samples = {}
    for k,color in enumerate(colors):
        name = ("denim_fabric_05" if k in (5,9,11) else "fabric_leather_01" if k in (0,6,10)
                else "metal_plate_02" if k in (2,8,14) else "rusty_painted_metal")
        if name not in samples:
            samples[name] = [np.array(Image.open(tex/(name+"_"+key+".jpg")).convert("RGB").resize((512,512)),float)
                             for key in ("diff","nor","arm")]
        diff,norm,arm = samples[name]
        y,x = divmod(k,4)
        s = np.s_[y*512:y*512+512,x*512:x*512+512]
        luma = diff.mean(2)
        value = np.clip(luma/luma.mean(),.5,1.6)
        rough = np.clip(arm[:,:,1],65,224)
        if k in (3,4,12,15):
            # Dielectric glazing has a graduated anti-glare coating.
            value = np.linspace(.39,1.12,512)[:,None]
            rough = 32
        else:
            surface[s][:,:,:2] = (norm[:,:,:2]-128)*(.42 if k in (1,2,8,14) else .83)+128
        rgba[s][:,:,:3] = np.clip(value[:,:,None]*color,0,255)
        surface[s][:,:,2] = rough
    return rgba,surface


def paint(src, out, hands, dest):
    rng = np.random.default_rng(901)
    atlas = Image.new("RGBA", (4096, 4096), (50, 50, 50, 128))
    normals = Image.new("RGB", atlas.size, (128, 128, 200))
    for i, (body, head) in enumerate(CAST):
        keys = ["body", "equipment", "head", "scarf", "trim"] + [
            [],
            [],
            ["combat_knife"],
            ["pistol"],
        ][i]
        hd = Image.new("RGB", (4096, 2048))
        relief = Image.new("RGB", hd.size)
        for key in keys:
            x, y, w, h = TILES[key]
            at = (x + i % 2 * 2048, y + i // 2 * 2048)
            if key in ("scarf", "trim"):
                # One of the two fabric charts is available for the wrist welt.
                if (key == "scarf") == (i == 0):
                    colour, finish = trims(i)
                    atlas.paste(colour, at)
                    normals.paste(finish, at)
                    continue
                a = np.zeros((512, 512, 9))
                woven(a, "tatreez" if key == "trim" else "keffiyeh", rng)
                rgb = a[:, :, :3] * ([0.86, 0.89, 0.94] if i != 3 else [0.65, 0.62, 0.49])
                rgba = np.uint8(np.clip(np.dstack([rgb, np.full((h, w), 0.5)]) * 255, 0, 255))
                nor = np.uint8(a[:, :, 4:7] * 255)
            else:
                if key in ("head", "body"):
                    w = h = 2048
                folder = src / body
                if key == "head":
                    rgba, nor = armour(src.parent/"tex",i)
                else:
                    rgba = np.array(Image.open(next(folder.glob("*_"+key+"_color*.tga"))).convert("RGBA").resize((w,h)))
                    rgba[:,:,3] = 128
                    nor = np.array(Image.open(next(folder.glob("*_"+key+"_normal.tga"))).convert("RGB").resize((w,h)))
                    # Store perceptual roughness instead of redundant tangent Z.
                    spec = np.array(Image.open(next(folder.glob("*_" + key + "_specular.tga")))
                                    .convert("L").resize((w, h)), np.float32)
                    if key in ("body", "equipment", "helmet"):
                        uniform(i, key, rgba, nor, spec, rng)
                    nor[:,:,2] = np.clip(215 - .88 * spec, 81, 218)
                if key in ("head", "body"):
                    origin = (0 if key == "head" else 2048, 0)
                    hd.paste(Image.fromarray(rgba[:,:,:3]),origin)
                    relief.paste(Image.fromarray(nor),origin)
                    rgba = cv2.resize(rgba,(1024,1024),interpolation=cv2.INTER_AREA)
                    nor = cv2.resize(nor,(1024,1024),interpolation=cv2.INTER_AREA)
            if key in ("scarf", "trim"):
                nor[:, :, 2] = 220
            atlas.paste(Image.fromarray(rgba), at)
            normals.paste(Image.fromarray(nor), at)
        hd.save(dest / f"look{i}.webp", quality=[79, 81, 84, 82][i], method=5)
        relief.save(dest / f"look{i}_surface.webp", quality=[73, 72, 71, 65][i], method=5)
    atlas.save(out / "diff.webp", quality=78, method=5)
    normals.resize((3072, 3072)).save(out / "nor.webp", quality=74, method=5)
    field = Image.new("RGB", (1280, 1280))
    for i in range(4):
        im = Image.open(hands / f"hands_{i}.webp")
        # Cover the exposed wrist and fingertips in the third-person atlas.
        pixels = np.array(im.convert("RGB").resize((640, 640), Image.Resampling.LANCZOS), dtype=float)
        y, x = np.indices((640, 640))
        # The same UV layout is shared by every kit. Sample it once to avoid
        # mistaking the sand fabric for skin on the engineer.
        if i == 0:
            skin = (pixels[:, :, 0] - pixels[:, :, 1] > 23) & (y < 482)
        pixels[skin] = np.clip(pixels[skin].mean(1)[:, None] / 155, 0.42, 1.4) * [42, 42, 41]
        field.paste(Image.fromarray(np.uint8(pixels)), (640 * (i % 2), 640 * (i // 2)))
    field.save(out / "field.webp", quality=90, method=5)
    for name, quality in [("nor", 83), ("arm", 80)]:
        im = Image.open(hands / f"hands_{name}.webp")
        im.resize((768, 768), Image.Resampling.LANCZOS).save(
            out / f"field_{name}.webp", quality=quality, method=5
        )


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from rocketbox_layout import CAST, TILES

    paint(*map(Path, sys.argv[1:]))
