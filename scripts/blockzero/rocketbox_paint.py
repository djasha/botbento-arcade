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


def uniform(i, key, rgba, nor, rng):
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
        for x, y, r, b, dx, dy in cuts:
            for a in (rgba, nor):
                a[y * h // 512 : b * h // 512, x * w // 512 : r * w // 512] = a[
                    (y + dy) * h // 512 : (b + dy) * h // 512, (x + dx) * w // 512 : (r + dx) * w // 512
                ]
    rgb = rgba[:, :, :3].astype(np.float32)
    lum = rgb.mean(2)
    # Retain broad contact shadows and fine stitching, attenuate the ACU mid-band.
    blur = lambda s: cv2.GaussianBlur(lum, (0, 0), s)
    value = (0.64 * blur(5) + 0.36 * lum + 0.55 * (lum - blur(1.2))) / 116
    shirt, webbing = [
        ([100, 112, 78], [63, 72, 52]),
        ([172, 132, 91], [113, 64, 43]),
        ([65, 72, 80], [44, 48, 50]),
        ([56, 79, 66], [110, 91, 66]),
    ][i]
    y, x = np.indices((h, w))
    vest = (x > 310) & (x < 714) & (y < 735) if key == "body" else np.ones((h, w), bool)
    dye = np.where(vest[:, :, None], webbing, shirt)
    field = sum(
        cv2.resize(rng.normal(size=(s, s)), (w, h), interpolation=cv2.INTER_CUBIC) * a
        for s, a in [(14 + i * 3, 1), (39, 0.55), (86, 0.27)]
    )
    pattern = np.select([field > 0.92, field < -0.68], [1.28, 0.69], 1.0)
    value *= np.where(vest, 0.92 + 0.08 * pattern, pattern)
    if key == "body":
        # Both shoulder pocket panels, front and rear webbing.
        sleeve = ((x < 261) | (x > 763)) & (y > (509 if i == 3 else 556)) & (y < (592 if i == 3 else 638))
        panel = (abs(x - 512) < 132) & (((y > 565) & (y < 651)) | ((y > 146) & (y < 231)))
        mask = panel | sleeve
        rgba[mask, 3] = 255
        dye[mask] = [185, 185, 185]
        # Keep the suede quarters and laces separate from the printed fatigues.
        boots = (y > 873) & (abs(x - 512) > 98) & (abs(x - 512) < 300)
        dye[boots] = [[84, 68, 51], [101, 75, 52], [42, 40, 38], [72, 55, 41]][i]
        value[boots] = lum[boots] / 136
        if i == 3:
            skin = (rgb[:, :, 0] - rgb[:, :, 1] > 24) & (y > 648)
            dye[skin] = [146, 96, 69]
            rgba[skin, 3] = 90
    rgba[:, :, :3] = np.clip(value[:, :, None] * dye, 0, 255)


def paint(src, out, hands):
    rng = np.random.default_rng(901)
    atlas = Image.new("RGBA", (4096, 4096), (50, 50, 50, 128))
    normals = Image.new("RGB", atlas.size, (128, 128, 255))
    for i, (body, head) in enumerate(CAST):
        keys = ["body", "equipment", "head", "scarf", "trim"] + [
            ["opacity"],
            ["opacity"],
            ["helmet", "combat_knife"],
            ["pistol"],
        ][i]
        for key in keys:
            x, y, w, h = TILES[key]
            at = (x + i % 2 * 2048, y + i // 2 * 2048)
            if key in ("scarf", "trim"):
                # One of the two fabric charts is available for the wrist welt.
                if (key == "scarf") == (i == 0):
                    y0, x0 = np.indices((h, w))
                    rib = 3 * np.sin(0.56 * x0) + 2 * np.cos(0.14 * y0)
                    rib += 15 * ((abs(abs(y0 - 256) - 121) < 4) & (x0 % 11 < 7))
                    rgb = np.array([40, 41, 39]) + rib[:, :, None]
                    atlas.paste(Image.fromarray(np.uint8(np.dstack([rgb, np.full((h, w), 128)]))), at)
                    continue
                a = np.zeros((512, 512, 9))
                woven(a, "tatreez" if key == "trim" else "keffiyeh", rng)
                rgb = a[:, :, :3] * ([0.86, 0.89, 0.94] if i != 3 else [0.65, 0.62, 0.49])
                rgba = np.uint8(np.clip(np.dstack([rgb, np.full((h, w), 0.5)]) * 255, 0, 255))
                nor = np.uint8(a[:, :, 4:7] * 255)
            else:
                folder = src / (head if key in ("head", "opacity") else body)
                path = next(folder.glob("*_" + key + "_color*.tga"))
                rgba = np.array(Image.open(path).convert("RGBA").resize((w, h), Image.Resampling.LANCZOS))
                nor = np.full((h, w, 3), [128, 128, 255], dtype=np.uint8)
                if key == "opacity":
                    rgba[:, :, 3] = np.rint(rgba[:, :, 3] * 0.36)
                else:
                    rgba[:, :, 3] = 90 if key == "head" else 128
                    nor = np.array(
                        Image.open(next(folder.glob("*_" + key + "_normal.tga")))
                        .convert("RGB")
                        .resize((w, h))
                    )
                    if key in ("body", "equipment", "helmet"):
                        uniform(i, key, rgba, nor, rng)
            atlas.paste(Image.fromarray(rgba), at)
            normals.paste(Image.fromarray(nor), at)
    atlas.save(out / "diff.webp", quality=84, method=5)
    normals.resize((3072, 3072)).save(out / "nor.webp", quality=79, method=5)
    field = Image.new("RGB", (1280, 1280))
    for i in range(4):
        im = Image.open(hands / f"hands_{i}.webp")
        field.paste(
            im.convert("RGB").resize((640, 640), Image.Resampling.LANCZOS), (640 * (i % 2), 640 * (i // 2))
        )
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
