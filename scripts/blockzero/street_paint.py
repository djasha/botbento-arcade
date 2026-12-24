"""Bake the optional 2K studio maps and the resident street uniform atlas.
Run with the same source tree and Python environment as rocketbox_paint.
The original head swatches come from rocketbox_paint.armour, or the 4K
horizontal strips from the previous release if the scans are unavailable.
"""
import sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image
from rocketbox_layout import CAST
from rocketbox_paint import uniform, armour

root = Path(__file__).resolve().parents[2]
src, work = map(Path, sys.argv[1:3])
out = root / "public/blockzero/weapons"
rng = np.random.default_rng(431)
cv2.setNumThreads(4)
size = 2048
y, x = np.indices((size, size), dtype=np.float32)
atlas = Image.new("RGBA", (2048, 2048), (33, 38, 40, 128))
relief = Image.new("RGB", atlas.size, (128, 128, 181))


def noise(n, m=None):
    return cv2.resize(rng.standard_normal((m or n, n), dtype=np.float32), (size, size), interpolation=cv2.INTER_CUBIC)


def byte(a):
    return np.clip(a, 0, 255).astype(np.uint8)


def bake(name, color, surface, look=None, head=False):
    rgb = Image.fromarray(byte(color[:, :, :3]))
    xy = surface[:, :, :2].astype(np.float32) - 128
    z = np.sqrt(np.maximum(0, 127**2 - (xy * xy).sum(2))) + 128
    normal = Image.fromarray(byte(np.dstack((xy + 128, z))))
    roughness = Image.fromarray(byte(surface[:, :, 2]))
    for key, im in zip(("diff", "nor", "rough"), (rgb, normal, roughness)):
        im.save(out / f"{name}_{key}.webp", quality=92, method=5)
    if look is not None:
        i = look - 5
        at = ((i % 2) * 1024 + (0 if head else 512), i // 2 * 1024)
        atlas.paste(Image.fromarray(byte(color)).resize((512, 1024)), at)
        relief.paste(Image.fromarray(byte(surface)).resize((512, 1024)), at)


def texture(folder, key, suffix, mode):
    return np.array(Image.open(next((src / "av" / folder).glob(f"*_{key}_{suffix}*.tga"))).convert(mode).resize((size,size)))


def issue():
    for look, i in enumerate([0, 1, 2, 0, 3]):
        model = CAST[i][0]
        color = texture(model, "body", "color", "RGBA")
        surface = texture(model, "body", "normal", "RGB")
        spec = texture(model, "body", "specular", "L").astype(np.float32)
        uniform(i, "body", color, surface, spec, rng)
        if look == 3:
            color[:, :, :3] = byte(color[:, :, :3] * [0.81, 1.13, 1.22])
        twill = np.sin(x * 2.24 + y * 1.43)
        surface[:, :, 2] = byte(213 - .86 * spec + twill*5 + noise(172)*4)
        surface[:, :, 0] = byte(surface[:, :, 0] + twill * 6)
        bake(f"look{look}", color, surface)
        if look == 3:
            continue  # Nova and Vex use the same hard goods.
        if (src/"tex/fabric_leather_01_diff.jpg").is_file():
            color, surface = armour(src/"tex", i)
        else:
            def strip(suffix):
                return np.array(Image.open(src/f"look{i}{suffix}.webp").crop((0,0,2048,2048)))
            color, surface = strip(""), strip("_surface")
        bake(f"kit{i}", color, surface)


def face():
    name = "Male_Adult_07"
    color = texture(name, "head", "color", "RGBA").astype(np.float32)
    normal = texture(name, "head", "normal", "RGB").astype(np.float32)
    spec = texture(name, "head", "specular", "L")
    u, v = np.abs(x / 3.2 - 320), y / 3.2
    # Follow the jaw and upper lip of the original UV chart. Separate the
    # close-cut temples, heavy beard and more translucent cheek stubble.
    def fade(t):
        return np.clip(.5 + t/5, 0, 1)
    jaw = fade(v - np.interp(u,[0,15,38,72,111,136],[285,286,278,260,222,185]))
    jaw *= fade(np.interp(u,[0,40,93,131,145],[343,338,304,269,249])-v)*fade(139-u)
    lip = fade(1-np.abs((v-242-.004*u*u)/5.8)*6+5)*fade(48-u)
    goatee = fade(14-u)*fade(v-271)*fade(288-v)
    beard = np.maximum.reduce([jaw, lip, goatee])
    brow = fade(77-u)*fade(u-13)*fade(7-abs(v-(159-.11*u+.009*(u-46)**2)))
    strands = noise(1130,385)
    ink = np.clip((.61 + strands*.17 + noise(1710)*.14)*beard+.38*brow, 0, .95)
    color[:, :, :3] *= (1-ink[:, :, None]) * [1.01,.964,.94]
    color[:, :, :3] *= (1-.31*fade(130-v)*(color[:, :, 0]<112))[:, :, None]
    color[:,:,3] = np.where((v<116)&(color[:,:,0]<105),105,90)
    pores = noise(1170)
    normal[:,:,0] += pores*5 + strands*beard*17
    normal[:,:,1] += noise(1100)*5
    normal[:,:,2] = np.clip(183-.52*spec + pores*8 + beard*34,108,220)
    bake("head7", color, normal, 7, True)


def fabric(look, head):
    # Each garment occupies a continuous strip. The first half of the coat
    # wraps shoulder to zip, the other half wraps zip to opposite shoulder.
    u,v = x / size, y / size
    thread = np.sin(x * 2.7 + .44*y)*np.sin(y*2.6-.13*x)
    grain = noise(1320)
    cloud = noise(21) + .57*noise(46) + .28*noise(110)
    color = np.full((size,size,4),128.,np.float32)
    surface = np.full((size,size,3),128.,np.float32)
    surface[:,:,2] = 177
    if head:
        color[:,:,:3] = [34,30,42] if look==5 else [141,10,26]
        color[:,:,:3] *= (1+.058*cloud)[:,:,None]
        surface[:,:,2] = 188
    else:
        field = np.select([cloud>.98, cloud>.18, cloud<-.68], [0,1,2], 3)
        purple = np.array([[186,52,125],[113,36,107],[41,20,55],[71,32,86]])
        charcoal = np.array([[60,57,67],[41,40,46],[24,22,29],[32,30,35]])
        coat = np.where((u>.5)[:,:,None],purple[field],charcoal[field])
        color[:,:,:3] = coat if look==5 else [34,34,38]
        surface[:,:,2] = 194 if look==5 else 146
        leg = (v>.53)&(v<.87)
        color[leg,:3] = [53,57,71] if look==5 else [91,85,63]
        surface[leg,2] = 211
        if look==5:
            color[leg,:3] += (3*np.sin(2*x+1.45*y)+4*cloud)[leg,None]
        # Edging, ribbed cuffs, ceramic, plated hardware, glass and enamel.
        palette = [
            ([15,15,19],190),([229,226,216],183),([124,126,133],79),([231,171,69],58),
            ([11,16,24],38),([165,162,157],168),([67,63,65],159),([94,22,34],149),
            ([255,253,250],88),([164,56,228] if look==5 else [255,255,255],54),
            ([32,24,22],205),([7,5,10],235),([82,78,58],183),([160,100,73],153),
            ([30,29,32],195),([200,199,195],192)]
        for n,(rgb,rough) in enumerate(palette):
            sl = np.s_[1792+(n//8)*128:1920+(n//8)*128,(n%8)*256:(n%8+1)*256]
            color[sl][:,:,:3] = rgb
            surface[sl][:,:,2] = rough
            if n==9: color[sl][:,:,3] = 116
            if n==13: color[sl][:,:,3] = 90
        color[(v<.53)&(v>.47),3]=219
    # Off-axis puckering breaks up the silhouette folds and the broad highlights.
    t = y + 30*np.sin(14*u + 7*v) + 9*noise(9,23)
    relief = np.sin(.063*t) + .38*np.sin(.14*t)
    amount = .20 if head else np.where(v<.87,1.,.03)
    dye = 1 + .048*grain + .045*thread + .028*noise(115) + .075*amount*relief
    color[:,:,:3] *= dye[:,:,None]
    dy,dx = np.gradient(relief)
    surface[:,:,0] += grain*5 + thread*7 - dx*amount*173
    surface[:,:,1] += noise(1024)*5 + thread*6 + dy*amount*202
    surface[:,:,2] += 4*grain + 6*cloud
    bake(("head" if head else "look")+str(look), color, surface, look, head)


if "issue" in sys.argv:
    issue()
else:
    for i in (5,6,7):
        if i!=7: fabric(i,False)
        else:
            for sheet in (atlas,relief): sheet.paste(sheet.crop((1536,0,2048,1024)),(512,1024))
        if i==7: face()
        else: fabric(i,True)
    atlas.save(work / "street.webp",quality=84,method=5)
    relief.save(work / "street_surface.webp",quality=78,method=5)
