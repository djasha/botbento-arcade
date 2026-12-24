"""Bake Rocketbox photographic charts with Poly Haven OpenGL normal and ARM maps.

Run with Python, Pillow, OpenCV and NumPy. SOURCE/av/<avatar> contains the
Microsoft-Rocketbox Export files, SOURCE/tex contains denim_fabric_05 and
metal_plate_02 {diff,nor,arm}.jpg. Put the Poly Haven brown_leather 2K JPGs
(albedo, nor_gl, arm) in WORK as brown_leather_<channel>.jpg.
"""
from io import BytesIO
from pathlib import Path
import sys

import cv2
import numpy as np
from PIL import Image
from cyber.wardrobe import ROOT, OPERATORS, VANGUARD, PEOPLE, RECT
from rocketbox_paint import woven

source, work = map(Path, sys.argv[1:3])
out = ROOT / "weapons"
cv2.setNumThreads(4)


def byte(a):
    return np.uint8(np.clip(a, 0, 255))


def read(path, size, mode="RGB"):
    with Image.open(path) as image:
        return np.array(image.convert(mode).resize(size, Image.Resampling.LANCZOS), np.float32)


def scan(name, size):
    leather = name == "brown_leather"
    folder = work if leather else source / "tex"
    channels = ("albedo", "nor_gl", "arm") if leather else ("diff", "nor", "arm")
    a, n, arm = [read(folder / f"{name}_{c}.jpg", size) for c in channels]
    light = a.mean(2)
    return light / light.mean(), n[:, :, :2] - 128, arm[:, :, 1] - arm[:, :, 1].mean()


def photograph(name, key, size):
    path = source / "av" / name
    def load(kind, mode="RGB"):
        return read(next(path.glob(f"*_{key}_{kind}*.tga")), size, mode)
    return load("color"), load("normal")[:, :, :2], load("specular", "L")


def face(name, size, look):
    rgb, n, spec = photograph(name, "head", size)
    y, x = np.indices(rgb.shape[:2], np.float32) / size[0]
    lum = rgb.mean(2)
    blonde = rgb[:, :, 1] - rgb[:, :, 2] > 22
    # Preserve the original eyebrow, iris and lip colours. Lift shadows in
    # the eye sockets just enough for the studio key and baked occlusion.
    rgb += .78 * (rgb - cv2.GaussianBlur(rgb, (0, 0), 1.8))
    if look < 20:
        rgb = .86*rgb + .14*lum[:, :, None]
        rgb *= [.94, .96, 1.065]
        n = 128 + 1.36*(n-128)
    alpha = np.full_like(lum, 90)  # skin in the operator shader
    if look == 8:
        # Bleached hair on the source. Follow the hairline and the separate bun.
        hair = (y < .11 + 2.85 * (x - .5)**2) & (y < .31) & blonde
        hair |= (x > .63) & (y > .63)
        mask = cv2.GaussianBlur(hair.astype(np.float32), (0, 0), 2)
        crest = np.clip(1.7-6*abs(x-.54), 0, 1)*np.clip((.15-y)*20,0,1)
        dye = [.19, .095, .108] + crest[:, :, None]*[.25, -.022, .023]
        rgb += mask[:, :, None] * (lum[:, :, None] * dye - rgb)
        alpha[hair] = 70
    elif look in (9, 10, 13, 14, 15, 16, 17, 18, 19):
        hair = (lum < 72) & ((abs(x - .5) > .18) | (y < .134) | ((x > .35) & (y > .68)))
        alpha[hair] = 70
        if look == 10:
            rgb[hair] *= [.67, .72, .98]
    elif look == 11:
        alpha[(y > .82) & (x > .36)] = 160
    elif look == 12:
        hat = (lum > 16) & (y < .22) & (abs(x - .5) > .15)
        rgb[hat] *= [.42, .46, .48]
    return np.dstack([rgb, alpha, n, np.clip(198 - .55 * spec, 102, 200)])


def camouflage(size):
    # Three scales of angular city blocks, printed across the collar and coat.
    rng = np.random.default_rng(219)
    field = sum(cv2.resize(rng.normal(size=(n, n)), size, interpolation=cv2.INTER_NEAREST) * weight
                for n, weight in ((9, .54), (23, .32), (57, .14)))
    return np.array([[27,32,39], [46,54,60], [75,84,86], [102,108,103]])[np.digitize(field, [-.52,.14,.72])]


def garment(name, key, size, look, dye):
    rgb, n, spec = photograph(name, key, size)
    gray = rgb.mean(2)
    original = rgb
    y, x = np.indices(gray.shape, np.float32) / size[0]
    trouser = (y > .55) & (abs(x-.5) > .18) if name.startswith("Female") else (y < .43) & (abs(x-.5) > .19)
    if name.startswith(("Military", "Police", "Medical", "Security")):
        # Remove agency patches and name tapes from the field uniforms.
        emblem = (rgb.max(2) - rgb.min(2) > (24 if look == 11 else 52)) & (y < .7)
        mask = cv2.dilate(np.uint8(emblem), np.ones((9, 9), np.uint8))
        gray = cv2.inpaint(gray, mask, 6, cv2.INPAINT_TELEA)
        for i in range(2):
            n[:, :, i] = cv2.inpaint(n[:, :, i], mask, 6, cv2.INPAINT_TELEA)
        if name.startswith("Military"):
            trouser = (y > .67) & (abs(x-.5) > .19)
            gray = .42*gray + .58*cv2.GaussianBlur(gray, (0,0), 6)
    leather = scan("brown_leather", size)
    denim = scan("denim_fabric_05", size)
    grain, bump, gloss = [np.where(trouser[:, :, None] if i == 1 else trouser, b, a)
                          for i, (a, b) in enumerate(zip(leather, denim))]
    # Keep folds, stitching and material boundaries while compressing the
    # original large colour changes (including the two-tone windbreaker).
    soft = cv2.GaussianBlur(gray, (0,0), 4)
    base = np.median(gray[gray > 10])
    value = np.power(np.maximum(0, gray / base), .68) + .54*(gray-soft)/(soft+18)
    value *= np.clip(1 + .74 * (grain-1), .5, 1.48)
    if look in (9, 22):
        value = .5 + .42*value
    if look in (8, 9, 10):
        # Fine grain rides the photographed wrinkles in the lining.
        value += .32*(leather[0]-1)
    if look < 20 and key == "body":
        # Broad, irregular compression folds survive the match mip levels.
        # Keep the photographed high frequencies on top of this relief.
        offset = cv2.GaussianBlur(n[:, :, 1], (0,0), 8) - 128
        phase = 79*y + 1.5*np.sin(x*15+y*8) + .041*offset
        fold = np.sin(phase) + .42*np.sin(phase*1.97+11*x)
        dy, dx = np.gradient(fold)
        value *= 1 + .086*fold
        n[:, :, 0] -= 118*dx
        n[:, :, 1] += 105*dy
    if look == 19:
        dye = camouflage(size)
    if look in (14, 15, 16, 17, 18, 19):
        value = .19 + .78*value
    pigment = np.where(trouser[:, :, None], [39, 48, 57], dye)
    rgb = pigment * np.clip(value[:, :, None], .17, 2.1)
    if look >= 20:
        hands = (y > .82) & (abs(x-.5) > .22) if look != 21 else (y < .27) & (abs(x-.5) > .30)
        hands &= (original[:, :, 0] - original[:, :, 2] > 37) & (original[:, :, 0] > 115)
        rgb[hands] = original[hands] * .81
    rough = np.clip(157 + 37*trouser - spec*.36 + gloss*.43, 110, 209)
    rough = cv2.GaussianBlur(rough, (5,5), 1.15)
    return np.dstack([rgb, np.full_like(gray, 128), n + .48*bump, rough])


def trim(key, size, look, dye):
    y, x = np.indices(size[::-1], np.float32)
    a = np.full((*x.shape, 7), [32, 33, 38, 128, 128, 128, 166], np.float32)
    if key in ("scarf", "tatreez"):
        if look == 12 or look == 16 and key == "tatreez":
            cotton = np.zeros((640, 640, 9), np.float32)
            woven(cotton, key, np.random.default_rng(901 + look))
            if key == "tatreez":
                cotton = cv2.resize(cotton[436:626], size)
            a[:, :, :3] = cotton[:, :, :3] * (172 if key == "scarf" else 206)
            a[:, :, 4:6] = cotton[:, :, 4:6] * 255
            a[:, :, 6] = 206
        elif key == "scarf" and look in (8, 10, 14, 17, 19):
            folder = source / "av" / (VANGUARD if look>=14 else OPERATORS)[look][1]
            hair = read(next(folder.glob("*_opacity_color.tga")), size, "RGBA")
            a[:, :, :3] = hair[:, :, :3] * ([.49, .098, .168] if look == 8 else [.63, .66, .94] if look == 10 else [.82, .78, .74])
            a[:, :, 3] = hair[:, :, 3] * .28
        return a
    leds = [[38, 191, 207], [241, 140, 42], [215, 45, 147], [215, 93, 20], [187, 137, 63], [103, 158, 191],
            [27, 215, 225], [86, 189, 108], [236, 136, 45], [255, 122, 15], [229, 89, 36], [90, 176, 232]]
    colors = dict(steel=[131, 142, 145], vent=[12, 14, 17], rubber=[24, 27, 30], optic=[19, 40, 49],
                  seam=[53, 55, 57], led=leds[look-8], paint=[196, 126, 41], leather=dye,
                  plate=[65, 75, 80] if look == 11 else [52, 58, 62], strap=[42, 46, 47])
    if look >= 14:
        colors["plate"] = [[32,52,52],[32,36,42],[89,87,64],[47,55,68],[33,32,33],[49,57,61]][look-14]
        colors["paint"] = [[42,103,96],[44,51,48],[122,103,69],[174,27,47],[134,66,39],[93,111,116]][look-14]
        if look == 19 and key == "leather":
            colors[key] = camouflage(size)
    a[:, :, :3] = colors[key]
    if key == "led":
        a[:, :, 6] = 9
        return a
    if key == "optic":
        a[:, :, 3] = 160
        a[:, :, 6] = 79
        return a
    metal = key in ("steel", "plate", "vent", "paint", "seam")
    grain, bump, gloss = scan("metal_plate_02" if metal else "denim_fabric_05" if key == "strap" else "brown_leather", size)
    a[:, :, :3] *= np.clip(grain[:, :, None], .46, 1.66)
    a[:, :, 4:6] += bump * .67
    a[:, :, 6] = np.clip((90 if metal else 141 if key == "leather" else 186) + .73*gloss, 78, 210)
    if key == "leather":
        # Parallel seams and staggered stitches across the stand collar.
        selvedge = np.minimum(x, size[0]-x)
        double = (abs(selvedge-29)<2) | (abs(selvedge-42)<2)
        a[double, :3] *= .46
        a[(abs(selvedge-35)<2) & (y%13 < 9), :3] *= 2
        a[(y > 84) & (y < 90), :3] *= .46
        a[(y > 94) & (y < 98) & (x%9 < 6), :3] *= 1.5
    if key == "rubber":
        a[:, :, :3] *= (1+.135*np.cos((y+1.3*np.sin(.17*x))*1.15))[:, :, None]
        a[:, :, 6] = 189
    if key == "strap":
        # The match shader reads 219 as a team-colour tab. Two worn
        # bands on the shoulder webbing keep the front and rear readable.
        band = (np.abs(y-289)<20) | (np.abs(y-325)<7)
        a[band, :3] = (a[band, :3]*2.5 + 35)
        a[band, 3] = 219
        border = np.minimum(x, size[0]-1-x)
        a[border < 17, :3] *= .48
        a[(abs(border-20)<3) & (y % 21 < 13), :3] *= 2.1
        a[:, :, :3] *= (1 + .15*np.cos(y*1.52))[:, :, None]
    if key == "plate":
        edge = np.minimum.reduce([x, y, size[0]-1-x, size[1]-1-y])
        a[(edge < 18) & (grain > .98), :3] *= 1.7
        a[(edge > 24) & (edge < 30), :3] *= .47
        if look == 11:
            hazard = (x < 144) & (x > 40) & (y > 132) & (y < 374) & ((y+.62*x)%75 < 37) & (grain > .72)
            a[hazard, :3] = [193, 125, 45]
    return a


def save_maps(tile, stem, sizes, quality):
    xy = tile[:, :, 4:6] - 128
    normal = np.dstack([xy + 128, 128 + np.sqrt(np.maximum(0, 127**2 - (xy*xy).sum(2)))])
    total = 0
    for key, pixels, side, q in zip(("diff","nor","rough"), (tile[:, :, :3], normal, tile[:, :, 6]), sizes, quality):
        image = Image.fromarray(byte(pixels)).resize((side, side), Image.Resampling.LANCZOS)
        buf = BytesIO()
        image.save(buf, format="WEBP", quality=q, method=5)
        (out / f"{stem}_{key}.webp").write_bytes(buf.getvalue())
        total += buf.tell()
    return total


def operators(cast, pack):
    # Both studio tiers and the resident match atlas share the same chart.
    side = 640 if pack == "vanguard" else 672
    match = np.zeros((3*side, 4*side, 7), np.uint8)
    for look, (body, head) in cast.items():
        dye = [[37,40,46], [52,61,51], [40,43,54], [50,55,63], [53,62,48], [32,36,45],
               [23,64,54], [27,31,35], [91,86,58], [44,52,68], [93,55,37], [58,69,76]][look-8]
        master = np.zeros((2048, 2048, 7), np.float32)
        for key, (x,y,w,h) in RECT.items():
            if key == "head":
                a = face(head, (w,h), look)
            elif key == "body" or key == "equipment" and look in (11,12,13,15):
                a = garment(body, key, (w,h), look, dye)
            elif key == "equipment":
                continue
            else:
                a = trim(key, (w,h), look, dye)
            master[y:y+h, x:x+w] = a
        save_maps(master, f"op{look}", [2048]*3, [90, 85, 85])
        total = 15000  # reserve the thumbnail budget before rendering
        for q in range(84, 17, -5):
            size = save_maps(master, f"head{look}", (1024, 768, 768), (q, q-8, q-12))
            if size + total <= 150000:
                break
        print(look, "studio", q, size, size+total, flush=True)
        x, y = (look % 2)*2*side, (look-min(cast))//2*side
        atlas = np.dstack([np.asarray(Image.open(out / f"op{look}_diff.webp")), byte(master[:, :, 3]),
                           np.asarray(Image.open(out / f"op{look}_nor.webp"))[:, :, :2],
                           np.asarray(Image.open(out / f"op{look}_rough.webp"))[:, :, 0]])
        for channels in (slice(0, 4), slice(4, 7)):
            match[y:y+side, x:x+side, channels] = cv2.resize(atlas[:, :, channels], (side, side), interpolation=cv2.INTER_AREA)
    Image.fromarray(match[:, :, :4]).save(work / f"{pack}.webp", quality=79, method=6)
    Image.fromarray(match[:, :, 4:]).save(work / f"{pack}_surface.webp", quality=72, method=6)


def pedestrians():
    atlas = np.empty((1024, 1536, 7), np.uint8)
    for i, name in enumerate(PEOPLE):
        color = [[67, 72, 66], [92, 61, 49], [52, 62, 78]][i]
        x = i * 512
        atlas[:512,x:x+512] = byte(face(name, (512,512), 20+i))
        atlas[512:,x:x+512] = byte(garment(name, "body", (512,512), 20+i, color))
    Image.fromarray(atlas[:, :, :3]).save(work / "pedestrians.webp", quality=86, method=5)
    atlas[:, :, 3] = 255
    normal = np.dstack([atlas[:, :, 4:6], atlas[:, :, 3]])
    arm = np.dstack([atlas[:, :, 3], atlas[:, :, 6], np.zeros_like(atlas[:, :, 3])])
    for key, pixels in [("nor", normal), ("arm", arm)]:
        Image.fromarray(pixels).resize((1152,768)).save(work / f"pedestrians_{key}.webp", quality=75, method=5)


if __name__ == "__main__":
    if "vanguard" in sys.argv:
        operators(VANGUARD, "vanguard")
        sys.exit()
    if "operators" not in sys.argv:
        pedestrians()
    if "pedestrians" not in sys.argv:
        operators(OPERATORS, "cyber")
