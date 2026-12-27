# Cinematic finish: glow, warm-cool split, embers, vignette. key_grade.py <in> <out> [w h]
import sys, numpy as np; from PIL import Image, ImageFilter
src, out = sys.argv[1:3]; im = Image.open(src).convert("RGB"); W, H = im.size; a = np.asarray(im, np.float32) / 255; rng = np.random.default_rng(7)
def blur(x, r): # wide blurs on a small copy
    k = max(1, int(r / 6)); s = Image.fromarray((np.clip(x, 0, 1) * 255).astype(np.uint8)).resize((W // k, H // k), Image.BOX).filter(ImageFilter.GaussianBlur(r / k)); return np.asarray(s.resize((W, H), Image.BICUBIC), np.float32) / 255
lum = a @ np.array([.26, .64, .10], np.float32)
# Local contrast first, then the tone curve.
b = blur(a, W * .012); a = np.clip(a + (a - b) * .28, 0, 1); lum = a @ np.array([.26, .64, .10], np.float32)
a = np.clip((a - .035) / .955, 0, 1); a = a ** 1.10; a = a + .16 * (a - .42) * a * (1 - a) * 4
lum = (a @ np.array([.26, .64, .10], np.float32))[..., None]; g = np.clip(lum, 0, 1)
a = lum + (a - lum) * 1.06
shadow, light = (1 - g) ** 2.4, g ** 1.5; a = a + shadow * np.array([-.020, .004, .026], np.float32) + light * np.array([.018, .004, -.022], np.float32)
hot = np.clip((a - .80) / .20, 0, 1); a = 1 - (1 - np.clip(a, 0, 1)) * (1 - blur(hot, W * .008) * .18) * (1 - blur(hot * np.array([1, .72, .45], np.float32), W * .035) * .24)
# Sun haze from the upper left.
y, x = np.mgrid[0:H, 0:W].astype(np.float32); d = np.hypot((x / W - .10) * 1.6, y / H - .55); flare = np.exp(-(d / .42) ** 2)[..., None] * np.array([1, .50, .18], np.float32) * .10; a = 1 - (1 - np.clip(a, 0, 1)) * (1 - flare)
# Embers: sharp ones near focus and a few large soft ones close to the lens.
e = np.zeros((H, W, 3), np.float32)
def ember(cx, cy, r, power, stretch, ang):
    R = int(r * 4 + 4 + stretch); x0, x1, y0, y1 = max(0, int(cx - R)), min(W, int(cx + R)), max(0, int(cy - R)), min(H, int(cy + R))
    if x1 <= x0 or y1 <= y0: return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32); u = (xx - cx) * np.cos(ang) + (yy - cy) * np.sin(ang); v = -(xx - cx) * np.sin(ang) + (yy - cy) * np.cos(ang); u = np.sign(u) * np.maximum(np.abs(u) - stretch * .5, 0)
    k = np.exp(-(u * u + v * v) / (2 * (r * .5) ** 2)) * power; e[y0:y1, x0:x1] += k[..., None] * np.array([1, .46 + .2 * rng.random(), .12], np.float32)
s = W / 2176
for _ in range(150): ember(rng.random() * W, H * (1 - rng.random() ** .8), (1.1 + 2.1 * rng.random() ** 2) * s, .5 + .6 * rng.random(), rng.random() * 9 * s, -1.1 + rng.random() * .8)
for _ in range(13): ember(rng.random() * W, H * rng.random(), (9 + 16 * rng.random()) * s, .10 + .10 * rng.random(), 0, 0)
a = 1 - (1 - a) * (1 - np.clip(e, 0, 1)) * (1 - np.clip(blur(np.clip(e, 0, 1), 7 * s) * .7, 0, 1))
v = np.hypot((x / W - .56) / .78, (y / H - .47) / .80); a = a * (1 - .55 * np.clip(v - .42, 0, 1) ** 1.35)[..., None]
low = np.clip((y / H - .62) / .38, 0, 1) * np.clip(1 - x / W / .55, 0, 1); a = a * (1 - .42 * low)[..., None]    # a quieter corner for the page title
a = a + rng.normal(0, .0045, (H, W, 1)).astype(np.float32); Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(out)
