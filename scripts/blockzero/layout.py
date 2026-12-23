"""Test Site layout: one description that produces both the visible geometry and
the collision boxes. Coordinates are game space: +x east, +y up, +z south, metres.
Pure Python so `python3 scripts/blockzero/layout.py` can refresh colliders alone."""
import json, math, os, sys

CONCRETE, WOOD, METAL, PLASTER, GLASS, DIRT, FABRIC, CLIP = range(8)
CORAL, TEAL = (0.82, 0.21, 0.115), (0.045, 0.37, 0.40)
CREAM, WHITE, DARK = (0.90, 0.79, 0.60), (0.93, 0.92, 0.89), (0.055, 0.06, 0.07)
AMBER, STEEL, NAVY = (0.96, 0.44, 0.02), (0.42, 0.44, 0.47), (0.055, 0.10, 0.17)
WALNUT, MINT, RUST = (0.33, 0.17, 0.085), (0.56, 0.80, 0.70), (0.45, 0.19, 0.09)


class Map:
    def __init__(self):
        self.prims, self.colliders, self.props, self.lights, self.texts = [], [], [], [], []
        self.frame = (0.0, 0.0, 0.0, 0.0)  # x, y, z, yaw

    # Transforms -----------------------------------------------------------
    def at(self, x, z, yaw=0, y=0):
        outer = self
        class Frame:
            def __enter__(s): s.old = outer.frame; outer.frame = (x, y, z, yaw)
            def __exit__(s, *_): outer.frame = s.old
        return Frame()

    def point(self, x, y, z):
        ox, oy, oz, a = self.frame
        c, s = math.cos(a), math.sin(a)
        return ox + x * c + z * s, oy + y, oz - x * s + z * c

    # Primitives -----------------------------------------------------------
    def solid(self, x0, x1, y0, y1, z0, z1, mat=CONCRETE, kind=0, yaw=0):
        x, y, z = self.point((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
        a = self.frame[3] + yaw
        self.colliders.append([round(v, 4) for v in (x, y, z, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, a)] + [kind, mat])

    def box(self, x0, x1, y0, y1, z0, z1, surface="paint", tint=WHITE, solid=None, bevel=0.0, faces=None, uv=0, skip=()):
        """faces: {'+x': (surface, tint)} overrides one side."""
        x0, x1 = min(x0, x1), max(x0, x1); z0, z1 = min(z0, z1), max(z0, z1)
        self.prims.append(dict(kind="box", b=(x0, x1, y0, y1, z0, z1), frame=self.frame, surface=surface, tint=tint, bevel=bevel, faces=faces or {}, uv=uv, skip=skip))
        if solid is not None: self.solid(x0, x1, y0, y1, z0, z1, solid)

    def mesh(self, verts, faces, surface="paint", tint=WHITE, smooth=False):
        self.prims.append(dict(kind="mesh", v=[self.point(*p) for p in verts], f=faces, surface=surface, tint=tint, smooth=smooth, frame=self.frame))

    def tube(self, points, r, surface="metal", tint=STEEL, n=10, cap=True):
        self.prims.append(dict(kind="tube", p=[self.point(*p) for p in points], r=r, n=n, surface=surface, tint=tint, cap=cap, frame=self.frame))

    def cyl(self, x, y, z, r, h, axis="y", surface="paint", tint=WHITE, n=24, solid=None, r2=None):
        d = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}[axis]
        a = [x - d[0] * h / 2, y - d[1] * h / 2, z - d[2] * h / 2]; b = [x + d[0] * h / 2, y + d[1] * h / 2, z + d[2] * h / 2]
        self.prims.append(dict(kind="cyl", a=self.point(*a), b=self.point(*b), r=r, r2=r if r2 is None else r2, n=n, surface=surface, tint=tint, frame=self.frame))
        if solid is not None:
            e = [r * .86 if not d[i] else h / 2 for i in range(3)]
            self.solid(x - e[0], x + e[0], y - e[1], y + e[1], z - e[2], z + e[2], solid)

    def text(self, body, x, y, z, size, face="+z", surface="paint", tint=WHITE, depth=.02, bold=True, tube=0):
        """face is the direction the lettering looks toward, in the local frame."""
        a = {"+z": 0, "+x": math.pi / 2, "-z": math.pi, "-x": -math.pi / 2, "up": 0}[face]
        self.texts.append(dict(body=body, p=self.point(x, y, z), yaw=self.frame[3] + a, up=face == "up", size=size, surface=surface, tint=tint, depth=depth, tube=tube))

    def prop(self, id, x, z, yaw=0, y=0, scale=1, solid=None, mat=FABRIC):
        px, py, pz = self.point(x, y, z)
        self.props.append(dict(id=id, p=(px, py, pz), yaw=self.frame[3] + yaw, scale=scale))
        for s in solid or []:
            with self.at(px, pz, self.frame[3] + yaw, py): self.solid(*s, mat)

    def light(self, x, y, z, power, tint=(1, .83, .6), size=.5):
        self.lights.append(dict(p=self.point(x, y, z), power=power, tint=tint, size=size))

    # Architecture ---------------------------------------------------------
    def wall(self, axis, at, a0, a1, y0, y1, t, plus, minus, holes=(), mat=PLASTER, trim=WHITE):
        """Wall centred on `at`; `plus`/`minus` are (surface, tint) for its two broad sides.
        holes: (a0, a1, y0, y1, kind) with kind window | door | open."""
        def put(u0, u1, v0, v1):
            if u1 - u0 < 1e-3 or v1 - v0 < 1e-3: return
            h = t / 2
            if axis == "x": self.box(at - h, at + h, v0, v1, u0, u1, "stucco", WHITE, mat, 0, {"+x": plus, "-x": minus, "+z": plus, "-z": plus})
            else: self.box(u0, u1, v0, v1, at - h, at + h, "stucco", WHITE, mat, 0, {"+z": plus, "-z": minus, "+x": plus, "-x": plus})
        cur = a0
        for h in sorted(holes):
            put(cur, h[0], y0, y1); put(h[0], h[1], y0, h[2]); put(h[0], h[1], h[3], y1); cur = h[1]
        put(cur, a1, y0, y1)
        for h in holes:
            u0, u1, v0, v1, kind = h
            if kind == "open": continue
            w, d = .075, t / 2 + .035
            def bar(p0, p1, q0, q1, dd=d):
                if axis == "x": self.box(at - dd, at + dd, q0, q1, p0, p1, "paint", trim, None, .008)
                else: self.box(p0, p1, q0, q1, at - dd, at + dd, "paint", trim, None, .008)
            bar(u0 - w, u0 + .012, v0 - (w if kind == "window" else 0), v1 + w); bar(u1 - .012, u1 + w, v0 - (w if kind == "window" else 0), v1 + w)
            bar(u0 - w, u1 + w, v1 - .012, v1 + w)
            if kind == "window": bar(u0 - w * 1.5, u1 + w * 1.5, v0 - w, v0 + .02, d + .06)

    def stairs(self, axis, a0, a1, b0, b1, y0, y1, surface="oak", side=("stucco", WHITE), n=15):
        """Climbs from a0 to a1 along axis between b0..b1."""
        rise, run = (y1 - y0) / n, (a1 - a0) / n
        for i in range(n):
            p, q = a0 + run * i, a0 + run * (i + 1); top = y0 + rise * (i + 1)
            lo, hi = min(p, q), max(p, q)
            args = (lo, hi, y0, top, b0, b1) if axis == "x" else (b0, b1, y0, top, lo, hi)
            f = {"+y": (surface, WHITE)}
            self.box(*args, side[0], side[1], None, 0, f)
        L, W = abs(a1 - a0), b1 - b0
        yaw = (0 if a1 > a0 else math.pi) if axis == "x" else (-math.pi / 2 if a1 > a0 else math.pi / 2)
        cx, cz = ((a0 + a1) / 2, (b0 + b1) / 2) if axis == "x" else ((b0 + b1) / 2, (a0 + a1) / 2)
        self.solid(cx - L / 2, cx + L / 2, y0, y1, cz - W / 2, cz + W / 2, WOOD, 1, yaw)

    def rail(self, x0, z0, x1, z1, y, h=1.0, tint=WHITE, solid=True):
        L = math.hypot(x1 - x0, z1 - z0); n = max(1, round(L / .16)); a = math.atan2(-(z1 - z0), x1 - x0)
        cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
        px, py, pz = self.point(cx, y, cz)
        with self.at(px, pz, self.frame[3] + a, py):
            self.box(-L / 2, L / 2, h - .06, h, -.04, .04, "paint", tint, None, .01)
            self.box(-L / 2, L / 2, .08, .13, -.025, .025, "paint", tint)
            for i in range(n + 1):
                x = -L / 2 + L * i / n; w = .045 if i in (0, n) else .014
                self.box(x - w, x + w, 0, h - .05, -w, w, "paint", tint, skip=("+y", "-y"))
            if solid: self.solid(-L / 2, L / 2, 0, h, -.05, .05, WOOD)

    def fence(self, x0, z0, x1, z1, h=2.35, tint=(.78, .60, .44)):
        L = math.hypot(x1 - x0, z1 - z0); a = math.atan2(-(z1 - z0), x1 - x0)
        with self.at((x0 + x1) / 2, (z0 + z1) / 2, a):
            n = max(1, round(L / .19)); w = L / n
            for i in range(n):
                k = (i * 7919 + int(abs(x0 * 31 + z0 * 17))) % 11
                x = -L / 2 + w * i; top = h - .035 * (k % 4); j = 1 - .05 * (k % 5)
                self.box(x + .006, x + w - .006, .05, top, -.014, .014, "planks", tuple(c * j for c in tint), None, 0, uv=k * .13, skip=("+x", "-x", "-y"))
            m = max(1, round(L / 2.6))
            for i in range(m + 1):
                x = -L / 2 + L * i / m
                self.box(x - .055, x + .055, 0, h + .04, .014, .12, "planks", tuple(c * .85 for c in tint))
            for y in (.42, h - .45): self.box(-L / 2, L / 2, y - .05, y + .05, .014, .06, "planks", tuple(c * .8 for c in tint), skip=("+x", "-x", "-z"))
            self.solid(-L / 2, L / 2, 0, h, -.06, .09, WOOD)


FLOOR2, CEIL2 = 3.2, 6.05


def slab(m, x0, x1, z0, z1, y0, y1, hole, top, under, mat=WOOD):
    """Floor slab with one rectangular stair opening."""
    parts = [(x0, x1, z0, z1)]
    if hole:
        a, b, c, d = hole
        parts = [(x0, x1, z0, c), (x0, x1, d, z1), (x0, a, c, d), (b, x1, c, d)]
    for p in parts:
        if p[1] - p[0] > 1e-3 and p[3] - p[2] > 1e-3:
            m.box(p[0], p[1], y0, y1, p[2], p[3], "stucco", WHITE, mat, 0, {"+y": top, "-y": under})


def roof(m, x0, x1, z0, z1, y, tint, over=.55, rise=1.15):
    """Low mid-century gable, ridge along z."""
    c = (x0 + x1) / 2; X0, X1, Z0, Z1 = x0 - over, x1 + over, z0 - over, z1 + over; t = .16
    for s, a, b in ((1, X0, c), (-1, c, X1)):
        ya, yb = (y - .12, y + rise) if s == 1 else (y + rise, y - .12)
        m.mesh([(a, ya + t, Z0), (b, yb + t, Z0), (b, yb + t, Z1), (a, ya + t, Z1), (a, ya, Z0), (b, yb, Z0), (b, yb, Z1), (a, ya, Z1)],
               [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)], "roof", tint)
    for z in (z0, z1):
        m.mesh([(x0, y - .02, z - .08), (x1, y - .02, z - .08), (c, y + rise - .05, z - .08), (x0, y - .02, z + .08), (x1, y - .02, z + .08), (c, y + rise - .05, z + .08)],
               [(2, 1, 0), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], "siding", tint=WHITE)
    m.solid(X0, X1, y, y + .3, Z0, Z1, WOOD)
    m.solid(c - 2.6, c + 2.6, y + .3, y + rise, Z0, Z1, WOOD)


def house_west(m):
    out, inn, trim = ("siding", CORAL), ("stucco", CREAM), WHITE
    x0, x1, z0, z1, t = -25, -14, -7, 5, .22
    warm = ("stucco", (.95, .80, .62)); mint = ("stucco", (.66, .82, .74))
    m.box(x0 - .1, x1 + .1, -.3, .02, z0 - .1, z1 + .1, "concrete", (.8, .8, .78), CONCRETE, 0, {"+y": ("laminate", WHITE)})
    # Ground floor shell
    m.wall("x", x1, z0, z1, .02, 3.0, t, out, warm, [(-3.6, -2.2, .02, 2.25, "door"), (.4, 3.8, .85, 2.3, "window")])
    m.wall("x", x0, z0, z1, .02, 3.0, t, inn, out, [(1.9, 3.3, .02, 2.25, "door"), (-5.6, -3.4, 1.05, 2.2, "window")])
    m.wall("z", z0, x0 + t / 2, x1 - t / 2, .02, 3.0, t, inn, out, [(-23.6, -21.8, 1.05, 2.2, "window")])
    m.wall("z", z1, x0 + t / 2, x1 - t / 2, .02, 3.0, t, out, warm, [(-19.7, -18.3, .02, 2.25, "door")])
    # Kitchen partition
    m.wall("x", -20.4, -5.45, .6, .02, 3.0, .14, warm, mint, [(-3.1, -1.6, .02, 2.25, "door")])
    m.wall("z", .6, x0 + .11, -20.47, .02, 3.0, .14, warm, mint, [(-23.4, -21.9, .02, 2.25, "door")])
    # Stairs climb west along the north wall
    m.stairs("x", -15.1, -20.1, -6.89, -5.5, .02, FLOOR2)
    hole = (-20.1, -15.6, -6.89, -5.5)
    slab(m, x0 + .11, x1 - .11, z0 + .11, z1 - .11, 3.0, FLOOR2, hole, ("herring", WHITE), ("stucco", WHITE))
    for a in ((x0 - .11, x0 + .11, z0 - .11, z1 + .11), (x1 - .11, x1 + .11, z0 - .11, z1 + .11), (x0, x1, z0 - .11, z0 + .11), (x0, x1, z1 - .11, z1 + .11)):
        m.box(a[0], a[1], 3.0, FLOOR2, a[2], a[3], "siding", CORAL, PLASTER)
    m.box(x1 + .10, x1 + .16, 3.0, 3.18, z0 - .13, z1 + .13, "paint", trim); m.box(x0 - .16, x0 - .10, 3.0, 3.18, z0 - .13, z1 + .13, "paint", trim)
    # Upper floor
    m.wall("x", x1, z0, z1, FLOOR2, CEIL2, t, out, inn, [(-4.6, -2.4, FLOOR2 + .95, FLOOR2 + 2.2, "window"), (.9, 2.3, FLOOR2, FLOOR2 + 2.2, "door")])
    m.wall("x", x0, z0, z1, FLOOR2, CEIL2, t, ("stucco", (.52, .66, .75)), out, [(-2.2, .2, FLOOR2 + .95, FLOOR2 + 2.2, "window")])
    m.wall("z", z0, x0 + t / 2, x1 - t / 2, FLOOR2, CEIL2, t, inn, out, [(-18.6, -16.8, FLOOR2 + 1.05, FLOOR2 + 2.1, "window")])
    m.wall("z", z1, x0 + t / 2, x1 - t / 2, FLOOR2, CEIL2, t, out, inn, [(-21.6, -20.1, FLOOR2 + .75, FLOOR2 + 2.2, "window")])
    m.wall("x", -20.1, -2.9, z1 - .11, FLOOR2, CEIL2, .14, inn, ("stucco", (.52, .66, .75)), [(-1.6, -.2, FLOOR2, FLOOR2 + 2.2, "door")])
    m.box(x0, x1, CEIL2, CEIL2 + .12, z0, z1, "stucco", WHITE, PLASTER)
    m.rail(-20.05, -5.42, -15.6, -5.42, FLOOR2); m.rail(-15.55, -6.85, -15.55, -5.45, FLOOR2)
    roof(m, x0, x1, z0, z1, CEIL2 + .1, (.34, .30, .30))
    # Balcony over the front yard; south end is open for the drop.
    m.box(-13.89, -11.3, FLOOR2 - .2, FLOOR2, -.6, 4.4, "deck", (.8, .68, .55), WOOD)
    m.rail(-11.36, -.55, -11.36, 4.3, FLOOR2); m.rail(-13.8, -.55, -11.36, -.55, FLOOR2)
    for z in (-.45, 4.25): m.box(-11.45, -11.33, 0, FLOOR2 - .2, z - .06, z + .06, "paint", trim, WOOD)
    m.box(-14.0, -12.9, 0, .16, -3.7, -2.1, "concrete", (.85, .84, .8), CONCRETE)
    m.box(-26.0, -25.1, 0, .16, 1.8, 3.4, "concrete", (.85, .84, .8), CONCRETE)
    # Garage flank
    gx0, gx1, gz1 = -23.6, -15.0, 11.0
    m.box(gx0 - .1, gx1 + .6, -.3, .015, 5.1, gz1 + .1, "concrete", (.72, .72, .72), CONCRETE)
    m.wall("x", gx1, 5.11, gz1, 0, 3.0, .2, out, ("stucco", (.74, .72, .68)), [(5.9, 10.3, 0, 2.45, "door")])
    m.wall("x", gx0, 5.11, gz1, 0, 3.0, .2, ("stucco", (.74, .72, .68)), out, [(7.4, 8.9, 0, 2.25, "door")])
    m.wall("z", gz1, gx0 - .1, gx1 + .1, 0, 3.0, .2, out, ("stucco", (.74, .72, .68)), [(-20.4, -18.2, 1.25, 2.2, "window")])
    m.box(gx0 - .35, gx1 + .45, 3.0, 3.2, 5.11, gz1 + .35, "stucco", WHITE, WOOD, 0, {"+y": ("roof", (.42, .40, .40)), "+x": ("paint", trim), "-x": ("paint", trim), "+z": ("paint", trim)})
    m.box(gx1 - 2.1, gx1 - .2, 2.62, 2.7, 6.0, 10.2, "corrugated", (.9, .88, .84))
    # Furniture, ground floor
    m.prop("sofa_02", -16.4, 3.75, math.pi, y=.02, solid=[(-1.05, 1.05, 0, .72, -.45, .45)])
    m.prop("mid_century_lounge_chair", -18.35, -1.0, 1.1, y=.02, solid=[(-.36, .36, 0, .75, -.38, .38)])
    m.prop("modern_coffee_table_01", -16.7, 2.15, 0, y=.02, solid=[(-.55, .55, 0, .4, -.3, .3)], mat=WOOD)
    m.prop("television_02", -15.05, -1.35, -math.pi / 2, y=.52)
    m.box(-15.35, -14.75, .02, .52, -2.0, -.55, "oak", (.75, .55, .42), WOOD, .01)
    m.box(-18.4, -15.3, .021, .035, .75, 3.2, "fabric", (.80, .34, .20))
    m.prop("potted_plant_01", -14.75, 4.45, .4, y=.02)
    # Kitchen
    m.box(-24.85, -24.2, .02, .92, -6.85, -.9, "paint", MINT, WOOD, .012); m.box(-24.88, -24.15, .92, .97, -6.88, -.85, "concrete", (.95, .94, .92), None, .008)
    m.box(-24.2, -21.0, .02, .92, -6.85, -6.2, "paint", MINT, WOOD, .012); m.box(-24.2, -20.95, .92, .97, -6.88, -6.15, "concrete", (.95, .94, .92), None, .008)
    for i in range(6): m.box(-24.195, -24.18, .12, .82, -5.95 + i * .84, -5.17 + i * .84, "paint", (.62, .86, .76), None, .008); m.box(-24.18, -24.155, .68, .70, -5.7 + i * .84, -5.42 + i * .84, "metal", STEEL)
    m.box(-24.88, -24.86, .97, 1.02, -6.8, -.9, "tile", WHITE); m.box(-24.885, -24.87, .97, 2.0, -3.3, -.9, "tile", WHITE)
    m.box(-24.85, -24.45, 1.75, 2.45, -3.2, -.95, "paint", (.62, .86, .76), None, .012)
    m.box(-21.35, -20.55, .02, 1.85, -6.1, -5.5, "paint", (.90, .87, .80), METAL, .05)
    m.box(-20.58, -20.52, .9, 1.4, -5.98, -5.93, "metal", STEEL)
    m.box(-23.3, -21.7, .02, .9, -3.6, -2.6, "paint", WHITE, WOOD, .012); m.box(-23.4, -21.6, .9, .95, -3.7, -2.5, "oak", WHITE, None, .01)
    m.box(-24.7, -24.32, .97, 1.22, -4.8, -4.2, "paint", CORAL, None, .04)
    m.box(-24.75, -20.55, .021, .03, -6.8, .5, "tile", (.86, .90, .86))
    # Upper rooms
    m.box(-16.2, -14.25, FLOOR2 + .02, FLOOR2 + .5, 2.75, 4.7, "fabric", (.92, .90, .84), FABRIC, .06); m.box(-16.2, -15.2, FLOOR2 + .5, FLOOR2 + .56, 2.7, 4.72, "fabric", TEAL, None, .03)
    m.box(-14.75, -14.3, FLOOR2 + .5, FLOOR2 + .66, 2.95, 4.55, "fabric", WHITE, None, .06)
    m.prop("wooden_military_crate", -14.75, -4.3, .1, y=FLOOR2, solid=[(-.42, .42, 0, .5, -.3, .3)], mat=WOOD)
    m.prop("ammo_box", -14.75, -4.2, .5, y=FLOOR2 + .5)
    m.prop("metal_office_desk", -23.9, 3.6, math.pi / 2, y=FLOOR2, solid=[(-.75, .75, 0, .76, -.38, .38)], mat=METAL)
    m.prop("drawer_cabinet", -20.55, 3.9, -math.pi / 2, y=FLOOR2, solid=[(-.4, .4, 0, .8, -.25, .25)], mat=WOOD)
    m.prop("modern_arm_chair_01", -23.6, -4.9, .7, y=FLOOR2, solid=[(-.38, .38, 0, .7, -.38, .38)])
    m.box(-24.6, -21.4, FLOOR2 + .001, FLOOR2 + .015, -2.5, 1.5, "fabric", (.22, .36, .46))
    # Garage dressing
    m.prop("metal_tool_chest", -22.9, 10.4, math.pi / 2, solid=[(-.36, .36, 0, 1.0, -.25, .25)], mat=METAL)
    m.prop("portable_generator", -16.3, 10.2, .3, solid=[(-.36, .36, 0, .55, -.3, .3)], mat=METAL)
    m.prop("barrel_03", -23.05, 6.0, 0, solid=[(-.28, .28, 0, .88, -.28, .28)], mat=METAL); m.prop("barrel_03", -22.4, 5.75, 1, solid=[(-.28, .28, 0, .88, -.28, .28)], mat=METAL)
    m.box(-21.4, -17.8, .92, .99, 10.05, 10.8, "oak", (.7, .55, .45), WOOD, .01)
    for x in (-21.3, -17.95): m.box(x, x + .1, 0, .92, 10.1, 10.75, "planks", (.8, .65, .5), WOOD)
    m.box(-20.2, -18.6, 0, 1.15, 7.0, 8.2, "crate", (.95, .78, .55), WOOD, .01)
    m.text("BENTO SPARES", -19.4, .55, 8.215, .17, "+z", "paint", DARK, .004)
    for p in ((-17, 2.93, -1), (-22.6, 2.93, -3.1), (-22.6, 2.93, 2.8), (-19.3, 2.93, 8)): m.light(*p, 26)
    for p in ((-17, CEIL2 - .07, 1), (-22.6, CEIL2 - .07, 1)): m.light(*p, 24)


def house_east(m):
    out, inn = ("siding", TEAL), ("stucco", (.90, .88, .80))
    clay = ("stucco", (.88, .60, .42)); trim = WHITE
    x0, x1, z0, z1, t = 14, 25, -5, 7, .22
    m.box(x0 - .1, x1 + .1, -.3, .02, z0 - .1, z1 + .1, "concrete", (.8, .8, .78), CONCRETE, 0, {"+y": ("herring", WHITE)})
    m.wall("x", x0, z0, z1, .02, 3.0, t, inn, out, [(2.3, 3.7, .02, 2.25, "door"), (-3.9, -.5, .85, 2.3, "window")])
    m.wall("x", x1, z0, z1, .02, 3.0, t, out, inn, [(-2.4, .4, .02, 2.3, "door"), (2.6, 4.2, 1.05, 2.2, "window")])
    m.wall("z", z0, x0 + t / 2, x1 - t / 2, .02, 3.0, t, inn, out, [(18.2, 19.6, .02, 2.25, "door")])
    m.wall("z", z1, x0 + t / 2, x1 - t / 2, .02, 3.0, t, out, clay, [(15.4, 17.6, 1.05, 2.2, "window")])
    m.wall("x", 20.2, -4.89, 5.2, .02, 3.0, .14, inn, clay, [(-3.6, -2.2, .02, 2.25, "door"), (2.6, 4.4, .02, 2.25, "door")])
    # Stairs climb west (toward the street) along the south wall
    m.stairs("x", 24.3, 19.3, 5.4, 6.89, .02, FLOOR2)
    hole = (19.3, 23.8, 5.4, 6.89)
    slab(m, x0 + .11, x1 - .11, z0 + .11, z1 - .11, 3.0, FLOOR2, hole, ("laminate", (.92, .84, .78)), ("stucco", WHITE))
    for a in ((x0 - .11, x0 + .11, z0 - .11, z1 + .11), (x1 - .11, x1 + .11, z0 - .11, z1 + .11), (x0, x1, z0 - .11, z0 + .11), (x0, x1, z1 - .11, z1 + .11)):
        m.box(a[0], a[1], 3.0, FLOOR2, a[2], a[3], "siding", TEAL, PLASTER)
    m.box(x0 - .16, x0 - .10, 3.0, 3.18, z0 - .13, z1 + .13, "paint", trim); m.box(x1 + .10, x1 + .16, 3.0, 3.18, z0 - .13, z1 + .13, "paint", trim)
    m.wall("x", x0, z0, z1, FLOOR2, CEIL2, t, clay, out, [(2.4, 4.8, FLOOR2 + .95, FLOOR2 + 2.2, "window"), (-2.5, -1.1, FLOOR2, FLOOR2 + 2.2, "door")])
    m.wall("x", x1, z0, z1, FLOOR2, CEIL2, t, out, inn, [(-.8, 1.6, FLOOR2 + .95, FLOOR2 + 2.2, "window")])
    m.wall("z", z0, x0 + t / 2, x1 - t / 2, FLOOR2, CEIL2, t, inn, out, [(20.8, 22.6, FLOOR2 + .95, FLOOR2 + 2.1, "window")])
    m.wall("z", z1, x0 + t / 2, x1 - t / 2, FLOOR2, CEIL2, t, out, inn, [(16.0, 17.8, FLOOR2 + 1.05, FLOOR2 + 2.1, "window")])
    m.wall("x", 19.3, -4.89, 2.9, FLOOR2, CEIL2, .14, inn, clay, [(.2, 1.6, FLOOR2, FLOOR2 + 2.2, "door")])
    m.box(x0, x1, CEIL2, CEIL2 + .12, z0, z1, "stucco", WHITE, PLASTER)
    m.rail(19.35, 5.32, 23.8, 5.32, FLOOR2); m.rail(23.85, 5.4, 23.85, 6.85, FLOOR2)
    roof(m, x0, x1, z0, z1, CEIL2 + .1, (.30, .32, .34))
    m.box(11.3, 13.89, FLOOR2 - .2, FLOOR2, -4.4, .6, "deck", (.8, .68, .55), WOOD)
    m.rail(11.36, -4.3, 11.36, .55, FLOOR2); m.rail(11.36, .55, 13.8, .55, FLOOR2)
    for z in (-4.25, .45): m.box(11.33, 11.45, 0, FLOOR2 - .2, z - .06, z + .06, "paint", trim, WOOD)
    m.box(12.9, 14.0, 0, .16, 2.2, 3.8, "concrete", (.85, .84, .8), CONCRETE); m.box(18.0, 19.8, 0, .16, -6.0, -5.1, "concrete", (.85, .84, .8), CONCRETE)
    # Studio (front)
    m.prop("metal_office_desk", 16.4, -3.9, 0, y=.02, solid=[(-.75, .75, 0, .76, -.38, .38)], mat=METAL)
    m.box(16.0, 16.8, .82, 1.3, -4.2, -4.14, "paint", DARK, None, .012); m.box(16.03, 16.77, .85, 1.27, -4.139, -4.13, "screen", (.25, .85, 1)); m.box(16.32, 16.48, .76, .86, -4.25, -4.1, "metal", STEEL)
    m.box(17.0, 17.3, .78, 1.15, -4.2, -3.85, "paint", CREAM, None, .02)
    m.prop("sofa_03", 19.45, .3, -math.pi / 2, y=.02, solid=[(-1.0, 1.0, 0, .72, -.45, .45)])
    m.prop("modern_coffee_table_02", 17.6, .3, math.pi / 2, y=.02, solid=[(-.5, .5, 0, .4, -.35, .35)], mat=WOOD)
    m.box(16.5, 18.9, .021, .035, -1.4, 2.0, "fabric", (.13, .42, .46))
    m.prop("potted_plant_02", 14.6, 6.4, 0, y=.02); m.prop("modern_wooden_cabinet", 17.4, 6.55, math.pi, y=.02, solid=[(-.8, .8, 0, .8, -.24, .24)], mat=WOOD)
    # Kitchen (back)
    m.box(20.35, 21.0, .02, .92, -1.9, 2.3, "paint", (.90, .50, .28), WOOD, .012); m.box(20.3, 21.05, .92, .97, -1.95, 2.35, "concrete", (.25, .26, .28), None, .008)
    for i in range(4): m.box(21.0, 21.015, .12, .82, -1.85 + i * 1.03, -.88 + i * 1.03, "paint", (.95, .58, .36), None, .008); m.box(21.015, 21.04, .68, .70, -1.5 + i * 1.03, -1.2 + i * 1.03, "metal", STEEL)
    m.box(20.3, 20.33, .97, 1.9, -1.9, 2.3, "tile", WHITE)
    m.box(20.35, 21.05, .02, 1.85, -4.8, -4.0, "paint", (.78, .84, .84), METAL, .05); m.box(21.05, 21.1, .9, 1.4, -4.2, -4.15, "metal", STEEL)
    m.prop("dining_table", 23.0, 2.6, math.pi / 2, y=.02, solid=[(-.9, .9, 0, .76, -.45, .45)], mat=WOOD)
    # Upper
    m.prop("wooden_military_crate", 14.75, 5.3, .2, y=FLOOR2, solid=[(-.42, .42, 0, .5, -.3, .3)], mat=WOOD)
    m.box(17.3, 19.2, FLOOR2 + .02, FLOOR2 + .5, -4.75, -2.9, "fabric", (.90, .88, .82), FABRIC, .06); m.box(17.3, 19.2, FLOOR2 + .5, FLOOR2 + .56, -4.0, -2.88, "fabric", CORAL, None, .03)
    m.box(17.45, 19.05, FLOOR2 + .5, FLOOR2 + .66, -4.7, -4.3, "fabric", WHITE, None, .06)
    m.prop("metal_office_desk", 23.9, -3.4, -math.pi / 2, y=FLOOR2, solid=[(-.75, .75, 0, .76, -.38, .38)], mat=METAL)
    m.prop("modern_arm_chair_01", 20.3, -1.7, 1.2, y=FLOOR2, solid=[(-.38, .38, 0, .7, -.38, .38)])
    m.box(20.4, 23.6, FLOOR2 + .001, FLOOR2 + .015, -1.6, 2.4, "fabric", (.80, .42, .20))
    # Patio backyard with pergola
    m.box(25.1, 30.6, -.2, .05, -3.6, 4.2, "patio", WHITE, CONCRETE)
    for x, z in ((26.4, -3.3), (30.3, -3.3), (26.4, 3.9), (30.3, 3.9)): m.box(x - .07, x + .07, .05, 2.6, z - .07, z + .07, "paint", trim, WOOD, .01)
    for z in (-3.3, 3.9): m.box(26.1, 30.6, 2.6, 2.78, z - .05, z + .05, "paint", trim)
    for i in range(12): m.box(26.35 + i * .36, 26.41 + i * .36, 2.78, 2.92, -3.7, 4.3, "paint", trim)
    m.prop("outdoor_table_chair_set_01", 28.4, 2.2, .4, y=.05, solid=[(-.45, .45, 0, .75, -.45, .45)], mat=WOOD)
    for p in ((17, 2.93, 0), (22.8, 2.93, -.5), (22.8, 2.93, 3.6)): m.light(*p, 26)
    for p in ((16.8, CEIL2 - .07, 1), (22.6, CEIL2 - .07, .5)): m.light(*p, 24)


def wheel(m, x, y, z, r=.5, w=.3, axis="x"):
    s = lambda d: (x + d, y, z) if axis == "x" else (x, y, z + d)
    m.cyl(*s(0), r, w, axis, "rubber", (.05, .05, .055), 28); m.cyl(*s(0), r * .82, w * 1.03, axis, "rubber", (.075, .075, .08), 28)
    m.cyl(*s(0), r * .55, w * 1.08, axis, "metal", (.55, .56, .58), 20); m.cyl(*s(0), r * .2, w * 1.2, axis, "metal", (.3, .3, .32), 12)


def bus(m):
    """Walk-through delivery bus. Local +x is the nose; aisle runs the full length."""
    L0, L1, W, F = -5.2, 4.6, 1.36, .42
    m.box(L0, L1, .28, F, -W, W, "paint", DARK, METAL, .02, {"+y": ("rubber", (.13, .13, .14))})
    m.box(L0 - .75, L0, .0, .21, -.6, .6, "metal", STEEL, METAL, .01)
    yel = AMBER
    windows = [(-4.5, -3.3), (-3.1, -1.9), (-1.7, -.5), (-.3, .9), (1.1, 2.3)]
    for s in (-1, 1):
        o, i = s * W, s * (W - .07); lo, hi = min(o, i), max(o, i)
        spans = windows if s < 0 else windows
        end = L1 if s < 0 else 3.0     # curbside door gap at the front right
        m.box(L0, end, F, 1.28, lo, hi, "paint", yel, METAL, .012, {("-z" if s > 0 else "+z"): ("paint", (.80, .78, .72))})
        inner = {("-z" if s > 0 else "+z"): ("paint", (.80, .78, .72))}
        if s < 0: m.box(L0, L1, 2.12, 2.62, lo, hi, "paint", yel, METAL, .012, inner)
        else: m.box(L0, 3.0, 2.12, 2.62, lo, hi, "paint", yel, METAL, .012, inner); m.box(3.0, L1, 2.4, 2.62, lo, hi, "paint", yel, METAL, .012, inner)
        edges = [L0] + [v for w in spans for v in w] + [3.0 if s > 0 else 2.5]
        for a, b in zip(edges[::2], edges[1::2]): m.box(a, b, 1.28, 2.12, lo, hi, "paint", yel, METAL, .01)
        if s < 0: m.box(4.35, L1, 1.28, 2.12, lo, hi, "paint", yel, METAL, .01)
        else: m.box(4.4, L1, F, 2.4, lo, hi, "paint", yel, METAL, .01)
        for a, b in spans:
            for q in ((a, b, 1.26, 1.31), (a, b, 2.09, 2.14), (a - .02, a + .03, 1.26, 2.14), (b - .03, b + .02, 1.26, 2.14)): m.box(q[0], q[1], q[2], q[3], o - .02, o + .02, "rubber", DARK)
        for y in (.72, 1.12): m.box(L0 + .05, end - .05, y, y + .055, o - .012, o + .012, "paint", DARK)
        m.box(L0 + .05, L1 - .05, 2.3, 2.34, o - .012, o + .012, "paint", DARK)
        m.text("BOTBENTO DELIVERY", -.3, 2.44, s * (W + .012), .22, "+z" if s > 0 else "-z", "paint", DARK, .006)
        m.text("FRESH BOTS · HOT DROPS", -1.2, .92, s * (W + .012), .15, "+z" if s > 0 else "-z", "paint", DARK, .006)
        for x in (-3.4, 3.2): wheel(m, x, .5, s * (W - .16), .5, .34, "z"); m.cyl(x, .52, s * (W - .02), .6, .06, "z", "rubber", DARK, 24)
    # Rounded roof
    n = 10; prof = [(-W * math.cos(math.pi * k / n), 2.6 + .42 * math.sin(math.pi * k / n) ** .7) for k in range(n + 1)]
    v = [(L0, y, z) for z, y in prof] + [(L1, y, z) for z, y in prof]; k = n + 1
    m.mesh(v, [(i, i + 1, i + 1 + k, i + k) for i in range(n)], "paint", (.95, .90, .80), True)
    m.mesh([(L0, y - .06, z * .96) for z, y in prof] + [(L1, y - .06, z * .96) for z, y in prof], [(i + k, i + 1 + k, i + 1, i) for i in range(n)], "paint", (.78, .77, .72), True)
    for x, f in ((L0, 1), (L1, -1)):
        pts = [(x, y, z) for z, y in prof]; order = list(range(n + 1)); m.mesh(pts, [tuple(order if f > 0 else order[::-1])], "paint", yel)
    m.solid(L0, L1, 2.62, 3.0, -W, W, METAL)
    # Rear frame with folded-open doors
    for z in (-1, 1):
        m.box(L0, L0 + .08, F, 2.62, z * .62, z * W, "paint", yel, METAL, .01)
        m.box(L0 - .62, L0 - .02, F, 2.5, z * W - .03, z * W + .03, "paint", yel, METAL, .012)
        m.box(L0 - .03, L0, 1.55, 1.75, z * 1.0 - .13, z * 1.0 + .13, "emissive", (1, .10, .03), None, .01)
    m.box(L0, L0 + .08, 2.42, 2.62, -W, W, "paint", yel, METAL)
    # Nose: hood, grille, lamps, windshield frame
    m.box(L1, L1 + 1.0, .5, 1.42, -1.12, 1.12, "paint", yel, METAL, .12); m.box(L1 + 1.0, L1 + 1.05, .72, 1.28, -.68, .68, "rubber", DARK)
    for i in range(6): m.box(L1 + 1.04, L1 + 1.07, .76 + i * .09, .80 + i * .09, -.66, .66, "metal", (.62, .63, .65))
    for z in (-.88, .88): m.cyl(L1 + 1.03, 1.05, z, .15, .08, "x", "metal", (.7, .7, .72), 20); m.cyl(L1 + 1.05, 1.05, z, .125, .08, "x", "emissive", (1, .93, .74), 20)
    m.box(L1 + .95, L1 + 1.2, .34, .56, -1.28, 1.28, "metal", (.30, .31, .33), METAL, .03)
    m.box(L1 - .08, L1, F, 1.42, -W, W, "paint", yel, METAL); m.box(L1 - .08, L1, 2.3, 2.62, -W, W, "paint", yel, METAL)
    for z in (-W, -.04, W - .1): m.box(L1 - .08, L1, 1.42, 2.3, z, z + .1, "paint", yel, METAL)
    m.box(L1 - .05, L1 - .035, 1.42, 2.3, -W + .1, W - .1, "glass", (.55, .75, .82), GLASS)
    m.text("ROUTE 0", L1 + .01, 2.47, 0, .2, "+x", "emissive", (1, .72, .25), .008)
    # Interior: driver seat, benches either side of a 1.05 m aisle
    m.box(3.1, 3.55, F, F + .5, -1.1, -.6, "fabric", DARK, None, .04); m.box(3.0, 3.12, F + .5, F + 1.1, -1.1, -.6, "fabric", DARK, None, .04)
    m.cyl(4.05, 1.45, -.85, .2, .03, "x", "rubber", DARK, 20)
    for i in range(5):
        x = -4.35 + i * 1.3
        for s in (-1, 1):
            a, b = sorted((s * .56, s * 1.27))
            m.box(x - .24, x + .24, F + .28, F + .44, a, b, "fabric", (.10, .34, .36), None, .04); m.box(x - .32, x - .22, F + .4, F + .92, a, b, "fabric", (.10, .34, .36), None, .04)
            m.box(x - .2, x + .2, F, F + .28, a + .06, b - .06, "metal", STEEL); m.solid(x - .32, x + .24, F, F + .9, a, b, FABRIC)
    for s in (-1, 1): m.tube([(-5.0, 2.45, s * .55), (4.2, 2.45, s * .55)], .018, "metal", (.75, .75, .77), 8)
    m.light(-2.6, 2.55, 0, 9); m.light(1.6, 2.55, 0, 9)


def truck(m):
    """Armoured bento cargo truck. Local +x is the cab; the box is open at the rear."""
    W, B0, B1, F = 1.38, -4.6, 1.5, .62; g = (.20, .255, .235); band = (.80, .29, .12)
    m.box(B0, 4.0, .36, F, -W + .1, W - .1, "paint", DARK, METAL, .02, {"+y": ("metal", (.33, .34, .36))})
    for s in (-1, 1):
        lo, hi = sorted((s * W, s * (W - .09)))
        m.box(B0, B1, F, 3.12, lo, hi, "paint", g, METAL, .015, {("-z" if s > 0 else "+z"): ("metal", (.42, .44, .46))})
        for i in range(5): x = B0 + .25 + i * 1.35; m.box(x, x + .1, F + .05, 3.05, s * W - .035, s * W + .035, "paint", tuple(c * .8 for c in g), None, .01)
        m.box(B0 + .02, B1 - .02, 1.42, 1.62, s * W - .016, s * W + .016, "paint", band)
        m.text("BOTBENTO ARMORED", -1.5, 2.25, s * (W + .036), .34, "+z" if s > 0 else "-z", "paint", (.92, .86, .72), .006)
        m.text("LUNCH IS SECURE", -1.5, 1.86, s * (W + .036), .17, "+z" if s > 0 else "-z", "paint", (.92, .86, .72), .006)
        for x in (-3.3, -2.15, 3.1): wheel(m, x, .56, s * (W - .2), .56, .36, "z")
        m.box(-1.5, 1.2, .3, .66, s * (W - .32) - .16, s * (W - .32) + .16, "metal", (.28, .29, .31), None, .03)
    m.box(B0, B1, 3.05, 3.2, -W, W, "paint", tuple(c * .9 for c in g), METAL, .03); m.box(B1 - .09, B1, F, 3.12, -W, W, "paint", g, METAL)
    # Rear: open doors and a loading ramp
    for s in (-1, 1): m.box(B0 - 1.18, B0 - .02, F, 3.02, s * W - .035, s * W + .035, "paint", g, METAL, .015)
    m.mesh([(B0, F, -1.0), (B0, F, 1.0), (B0 - 1.7, .02, 1.0), (B0 - 1.7, .02, -1.0), (B0, F - .06, -1.0), (B0, F - .06, 1.0), (B0 - 1.7, 0, 1.0), (B0 - 1.7, 0, -1.0)], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (3, 0, 4, 7)], "metal", (.45, .46, .48))
    m.solid(B0 - 1.7, B0, 0, F, -1.0, 1.0, METAL, 1)
    # Cargo
    m.box(.35, 1.35, F, F + 1.05, -1.2, -.1, "crate", (.95, .78, .55), WOOD, .012); m.box(-2.3, -1.3, F, F + .8, .35, 1.22, "crate", (.95, .78, .55), WOOD, .012)
    m.box(.5, 1.3, F, F + .75, .3, 1.15, "paint", band, METAL, .04)
    # Cab
    m.box(1.75, 4.15, F, 1.72, -1.28, 1.28, "paint", g, METAL, .09); m.box(1.75, 3.55, 1.7, 2.72, -1.22, 1.22, "paint", g, METAL, .10)
    m.mesh([(3.56, 1.8, -1.05), (3.56, 1.8, 1.05), (3.56, 2.55, 1.05), (3.56, 2.55, -1.05)], [(0, 3, 2, 1)], "glassdark", (.06, .10, .12))
    for s in (-1, 1): m.box(2.2, 3.3, 1.85, 2.5, s * 1.215 - .012, s * 1.215 + .012, "glassdark", (.06, .10, .12)); m.box(2.15, 3.35, .8, 1.66, s * 1.285 - .01, s * 1.285 + .01, "paint", tuple(c * 1.15 for c in g), None, .008); m.box(3.5, 3.58, 1.75, 2.25, s * 1.45 - .1, s * 1.45 + .1, "rubber", DARK, None, .02)
    m.box(4.12, 4.2, .85, 1.4, -.75, .75, "rubber", DARK); m.box(4.1, 4.42, .4, .78, -1.34, 1.34, "metal", (.26, .27, .29), METAL, .04)
    for i in range(5): m.box(4.18, 4.22, .9 + i * .1, .94 + i * .1, -.72, .72, "metal", STEEL)
    for z in (-1.0, 1.0): m.box(4.12, 4.18, 1.05, 1.3, z - .17, z + .17, "emissive", (1, .93, .74), None, .02)
    for z in (-.6, 0, .6): m.box(2.4, 2.6, 2.72, 2.82, z - .12, z + .12, "emissive", (1, .55, .1), None, .02)
    m.light(-1.6, 2.98, 0, 8)


def container(m, tint, label):
    """6 m test container, open at one end."""
    L, W, H = 3.03, 1.22, 2.6
    for s in (-1, 1):
        lo, hi = sorted((s * W, s * (W - .06)))
        m.box(-L, L, .1, H - .06, lo, hi, "corrugated", tint, METAL)
        m.box(-L, L, H - .14, H, s * W - .05, s * W + .05, "paint", tuple(c * .8 for c in tint), None, .01); m.box(-L, L, .02, .16, s * W - .05, s * W + .05, "paint", tuple(c * .8 for c in tint), None, .01)
        m.text(label, 0, 1.55, s * (W + .055), .42, "+z" if s > 0 else "-z", "paint", (.95, .92, .85), .01)
    m.box(-L, L, H - .08, H, -W, W, "corrugated", tint, METAL); m.box(-L, L, .02, .12, -W, W, "planks", (.7, .55, .42), WOOD)
    m.box(L - .06, L, .1, H - .06, -W, W, "corrugated", tint, METAL)
    for x in (-L, L):
        for s in (-1, 1): m.box(x - .08, x + .08, 0, H + .01, s * W - .08, s * W + .08, "paint", tuple(c * .75 for c in tint), None, .015)
    for s in (-1, 1):
        with m.at(*(lambda p: (p[0], p[2]))(m.point(-L, 0, s * W)), m.frame[3] + (s * .35)): m.box(-1.15, 0, .12, H - .1, -.035, .035, "corrugated", tint, METAL)


def crate(m, x, z, s=1.0, yaw=0, y=0, tint=(.95, .78, .55), label=None):
    px, py, pz = m.point(x, y, z)
    with m.at(px, pz, m.frame[3] + yaw, py):
        h = s / 2; m.box(-h, h, 0, s, -h, h, "crate", tint, WOOD, .012)
        for e in (-1, 1):
            for w in (.05,):
                for zz in (-1, 1): m.box(e * h - .02, e * h + .02, 0, s, zz * (h - w) - w, zz * (h - w) + w, "planks", tint); m.box(zz * (h - w) - w, zz * (h - w) + w, 0, s, e * h - .02, e * h + .02, "planks", tint)
                m.box(e * h - .021, e * h + .021, s - .1, s, -h, h, "planks", tint); m.box(-h, h, s - .1, s, e * h - .021, e * h + .021, "planks", tint)
        if label: m.text(label, 0, s * .45, h + .008, .15 * s, "+z", "paint", DARK, .004); m.text(label, 0, s * .45, -h - .008, .15 * s, "-z", "paint", DARK, .004)


def guardrail(m, pts):
    for a, b in zip(pts, pts[1:]):
        L = math.hypot(b[0] - a[0], b[1] - a[1]); y = math.atan2(-(b[1] - a[1]), b[0] - a[0])
        with m.at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, y):
            for h, r in ((.62, .055), (.74, .055)): m.tube([(-L / 2, h, 0), (L / 2, h, 0)], r, "metal", (.74, .75, .76), 8)
            m.box(-L / 2, L / 2, .58, .80, .02, .05, "metal", (.70, .71, .72)); m.box(-.06, .06, 0, .82, .04, .16, "planks", (.7, .6, .5)); m.solid(-L / 2, L / 2, 0, .82, -.06, .1, METAL)


def planter(m, x0, x1, z0, z1, h=.62):
    m.box(x0, x1, 0, h, z0, z1, "concrete", (.90, .87, .80), CONCRETE, .02); m.box(x0 + .1, x1 - .1, h, h + .02, z0 + .1, z1 - .1, "sand", (.6, .48, .4))


def build():
    m = Map()
    # Ground: desert apron, lawns, road and walks
    m.box(-34, 34, -.5, -.02, -19, 19, "sand", WHITE, None, 0)
    m.solid(-60, 60, -1, 0, -40, 40, DIRT)
    m.mesh([(-9.2, 0, -18.2), (9.2, 0, -18.2), (9.2, 0, 18.2), (-9.2, 0, 18.2)], [(3, 2, 1, 0)], "asphalt", WHITE)
    for s in (-1, 1):
        a, b = sorted((s * 9.2, s * 9.45)); m.box(a, b, -.1, .1, -18.2, 18.2, "concrete", (.86, .85, .82), CONCRETE, .015)
        a, b = sorted((s * 9.45, s * 11.0)); m.mesh([(a, .06, -18.2), (b, .06, -18.2), (b, .06, 18.2), (a, .06, 18.2)], [(3, 2, 1, 0)], "paving", WHITE); m.solid(a, b, -.1, .06, -18.2, 18.2)
    m.mesh([(-14, .03, -9), (-11, .03, -9), (-11, .03, 5), (-14, .03, 5)], [(3, 2, 1, 0)], "grass", WHITE); m.mesh([(11, .03, -5), (14, .03, -5), (14, .03, 9), (11, .03, 9)], [(3, 2, 1, 0)], "grass", WHITE)
    m.mesh([(-15, .035, 5.6), (-11, .035, 5.6), (-11, .035, 10.6), (-15, .035, 10.6)], [(3, 2, 1, 0)], "paving", (.95, .95, .95))
    m.mesh([(-33, .015, -8), (-25.1, .015, -8), (-25.1, .015, 10), (-33, .015, 10)], [(3, 2, 1, 0)], "grass", WHITE); m.mesh([(25.1, .015, -10), (33, .015, -10), (33, .015, 8), (25.1, .015, 8)], [(3, 2, 1, 0)], "grass", WHITE)
    for z in range(-16, 18, 4):
        if abs(z) > 9: m.box(-.07, .07, .001, .006, z - .9, z + .9, "paint", (.92, .72, .20))
    m.text("TEST SITE 0", 0, .004, 11.6, 1.0, "up", "paint", (.86, .84, .78), .003)
    # Perimeter
    for z in (-18, 18): m.fence(-33, z, 33, z) if z < 0 else m.fence(33, z, -33, z)
    m.fence(-33, 18, -33, -18); m.fence(33, -18, 33, 18)
    for b in ((-33.6, -33, -18, 18), (33, 33.6, -18, 18), (-33, 33, -18.6, -18), (-33, 33, 18, 18.6)): m.solid(b[0], b[1], 0, 14, b[2], b[3], CLIP)
    # Yard dividers with offset gates
    m.fence(-25, -18, -25, -13.6); m.fence(-25, -11.6, -25, -7.1); m.fence(-23.6, 11.1, -23.6, 13.2); m.fence(-23.6, 15.2, -23.6, 18)
    m.fence(25, 18, 25, 13.6); m.fence(25, 11.6, 25, 7.1); m.fence(25, -5.1, 25, -8.4); m.fence(25, -10.4, 25, -13.2); m.fence(25, -15.2, 25, -18)
    m.fence(-14, -13.8, -14, -18); m.fence(14, 13.8, 14, 18); m.fence(16.5, -9.0, 16.5, -13.6)
    house_west(m); house_east(m)
    with m.at(-1.9, -4.0, math.radians(-82)): bus(m)
    with m.at(3.5, 5.4, math.radians(100)): truck(m)
    # North lane
    m.prop("covered_car", -5.6, -14.4, .35, solid=[(-.95, .95, 0, .95, -2.2, 2.2), (-.8, .8, .9, 1.45, -1.2, 1.3)], mat=METAL)
    crate(m, 6.6, -13.2, 1.15, .2, label="TEST LOT 07"); crate(m, 7.7, -12.5, .85, -.3); crate(m, 6.75, -13.1, .75, .5, 1.15)
    m.prop("concrete_road_barrier_02", 2.2, -11.6, .15, solid=[(-1.0, 1.0, 0, .85, -.28, .28)], mat=CONCRETE); m.prop("concrete_road_barrier_02", -10.2, -12.2, 1.35, solid=[(-1.0, 1.0, 0, .85, -.28, .28)], mat=CONCRETE)
    guardrail(m, [(-9, -16.6), (-5, -17.35), (0, -17.55), (5, -17.35), (9, -16.6)])
    crate(m, -18.5, -10.6, 1.1, .1, label="BENTO 12"); crate(m, -17.3, -10.9, .8, .5); planter(m, -22.8, -19.9, -13.2, -12.2)
    crate(m, 20.8, -10.4, 1.1, -.15, label="TEST LOT 12"); crate(m, 20.9, -11.6, 1.1, .05)
    # South lane
    with m.at(-4.6, 14.2, math.radians(12)): container(m, (.80, .30, .16), "BENTO 0-7")
    crate(m, -8.9, 13.0, 1.0, .2, label="FRAGILE BOTS"); crate(m, -9.5, 14.2, 1.0, -.1); crate(m, -9.2, 13.6, .8, .4, 1.0)
    guardrail(m, [(9, 16.6), (5, 17.35), (1, 17.55)])
    m.prop("concrete_road_barrier_02", 9.9, 12.4, 1.75, solid=[(-1.0, 1.0, 0, .85, -.28, .28)], mat=CONCRETE)
    crate(m, 18.6, 10.8, 1.1, .1, label="TEST LOT 03"); crate(m, 17.4, 11.1, .8, .5); planter(m, 19.9, 22.8, 13.4, 14.4)
    crate(m, -19.4, 14.4, 1.1, .2); crate(m, -18.2, 14.8, .85, -.3)
    # Yards
    planter(m, -12.9, -11.7, -8.6, -5.4); planter(m, 11.7, 12.9, 5.4, 8.6)
    m.prop("wooden_picnic_table", -29.3, 6.4, .3, solid=[(-.9, .9, 0, .75, -.7, .7)], mat=WOOD)
    m.prop("exterior_aircon_unit", -25.45, -.6, -math.pi / 2, solid=[(-.45, .45, 0, .8, -.2, .2)], mat=METAL)
    m.prop("fire_hydrant", -10.3, 9.6, .4, y=.06, solid=[(-.16, .16, 0, .8, -.16, .16)], mat=METAL); m.prop("metal_trash_can", 10.4, -7.2, 0, y=.06, solid=[(-.25, .25, 0, .9, -.25, .25)], mat=METAL)
    m.prop("plastic_crate_01", 8.2, -11.3, .4); m.prop("cardboard_box_01", -8.2, 12.2, .8)
    # Vegetation
    for i, (id, x, z, s) in enumerate([("quiver_tree_01", -31.6, -15.6, 1.0), ("quiver_tree_02", 31.4, 15.8, 1.0), ("quiver_tree_02", -29.8, 15.9, .9), ("quiver_tree_01", 29.6, -16.2, .9),
        ("wild_rooibos_bush", -12.3, -7.9, 1.0), ("wild_rooibos_bush", -12.3, -6.3, 1.01), ("wild_rooibos_bush", 12.3, 6.2, 1.01), ("wild_rooibos_bush", 12.3, 7.8, 1.01), ("wild_rooibos_bush", -21.9, -12.7, 1.16), ("wild_rooibos_bush", -20.7, -12.7, 1.16), ("wild_rooibos_bush", 21.0, 13.9, 1.16), ("wild_rooibos_bush", 22.1, 13.9, 1.16),
        ("wild_rooibos_bush", -32.0, -4.5, 1.45), ("wild_rooibos_bush", 32.0, 6.8, 1.45), ("wild_rooibos_bush", -32.1, 9.2, 1.45), ("wild_rooibos_bush", 31.9, -7.5, 1.45)]):
        m.prop(id, x, z, i * 1.7, y=.6 if abs(x) in (12.3, 21.9, 20.7, 21.0, 22.1) else 0, scale=s)
        if id.startswith("quiver"): m.solid(x - .18, x + .18, 0, 3, z - .18, z + .18, WOOD)
    for i, (x, z) in enumerate([(-28, -10.5), (28.5, 10.2), (-26.4, -15.5), (26.6, 16), (-13.2, 16.4), (12.6, -16.4), (-31.5, 13), (31.2, -12.4)]): m.prop(("rock_07", "rock_09")[i % 2], x, z, i * 2.1, scale=.8 + .12 * (i % 3), solid=[(-.35, .35, 0, .35, -.35, .35)], mat=CONCRETE)
    # Street lamps
    for x, z, a in ((-10.4, -9.6, 0), (10.4, 9.8, math.pi)):
        with m.at(x, z, a): m.cyl(0, 2.2, 0, .06, 4.4, "y", "metal", (.16, .17, .18), 12, METAL); m.tube([(0, 4.3, 0), (.25, 4.62, 0), (.7, 4.72, 0), (1.15, 4.68, 0)], .04, "metal", (.16, .17, .18), 8); m.cyl(1.25, 4.6, 0, .2, .14, "y", "metal", (.16, .17, .18), 16, r2=.08); m.cyl(1.25, 4.515, 0, .15, .03, "y", "emissive", (1, .85, .6), 16)
    # Neon sign over the north fence
    with m.at(0, -18.25):
        for x in (-4.6, 4.6): m.box(x - .12, x + .12, 0, 6.6, -.12, .12, "metal", (.20, .21, .23), None, .01)
        for x in (-4.6, 4.6): m.tube([(x, 5.4, -.05), (x, .1, -1.8)], .05, "metal", (.2, .21, .23), 8)
        m.box(-5.1, 5.1, 3.0, 6.5, -.1, .08, "paint", NAVY, None, .03); m.box(-5.2, 5.2, 6.5, 6.62, -.16, .2, "paint", CORAL, None, .02); m.box(-5.2, 5.2, 2.9, 3.0, -.16, .2, "paint", CORAL, None, .02)
        m.text("BLOCK ZERO", 0, 5.35, .16, 1.32, "+z", "neon", (1, .36, .16), .03, tube=.028); m.text("POPULATION", -1.15, 3.72, .16, .62, "+z", "neon", (.15, .85, .92), .03, tube=.018)
        m.box(2.0, 4.3, 3.25, 4.4, .08, .13, "paint", (.02, .03, .04), None, .02)
    return m


HARDPOINTS = [
    dict(id="center", name="Delivery Bus", p=[-1.6, 0, -3.6], r=4.2), dict(id="west", name="Coral House", p=[-17, 0, .4], r=4.0),
    dict(id="north", name="Neon Lane", p=[3.2, 0, -13.6], r=4.2), dict(id="east", name="Teal House", p=[17.2, 0, .6], r=4.0), dict(id="south", name="Bento Yard", p=[1.4, 0, 13.6], r=4.2)]
SPAWNS = dict(
    alpha=[[-31, 0, z, -90] for z in (-6, -3.5, -1, 1.5, 4)] + [[-28.6, 0, z, -90] for z in (-5, -2, 9.5)],
    bravo=[[31.6, .05 if -3.6 < z < 4.2 else 0, z, 90] for z in (6, 3.5, 1, -1.5, -4.5)] + [[28.6, 0, z, 90] for z in (5.6, -5.6, -9.5)],
    ffa=[[-31, 0, -3, -90], [31, 0, 5.4, 90], [-29, 0, 12.5, -45], [29, 0, -13, 135], [-20.5, 0, -15.6, -90], [20.5, 0, 15.8, 90], [-11.9, 0, 15.6, -40], [11.6, 0, -15.8, 140],
         [-22.3, 3.2, 2.0, -90], [22.6, 3.2, .4, 90], [0.6, 0, -15.8, 180], [6.6, 0, 15.8, 0], [-22.4, .02, 4.0, -90], [23.8, .02, -3.6, 90]])
MANNEQUINS = [[-12.4, .03, -1.0, -90], [-12.6, .03, 3.4, -60], [12.5, .03, 1.4, 90], [12.6, .03, -2.8, 70], [-27.2, .015, -4.6, 0], [27.6, .05, -1.6, 90], [-10.2, .06, 6.2, -100], [10.2, .06, -10.6, 100], [-15.9, .02, 4.55, 180], [21.9, .02, 4.4, 200], [-6.9, 0, 9.6, 10], [6.8, 0, -8.2, 170]]


def waypoints(m):
    """Extra navigation points where the 1.2 m grid is too coarse: stairs and vehicle aisles."""
    pts = [(x, 0, -6.2) for x in (-14.7, -15.6)] + [(-15.1 - k * 5 / 5, k * 3.2 / 5, -6.2) for k in range(1, 5)] + [(x, FLOOR2, -6.2) for x in (-20.6, -21.6)]
    pts += [(x, 0, 6.15) for x in (24.65, 24.4)] + [(24.3 - k, k * 3.2 / 5, 6.15) for k in range(1, 5)] + [(x, FLOOR2, 6.15) for x in (18.8, 17.8)]
    pts += [(-14, FLOOR2, 1.6), (-19.95, FLOOR2, -.9), (14, FLOOR2, -1.8), (19.3, FLOOR2, .9), (-20.4, 0, -2.35), (20.2, 0, -2.9), (20.2, 0, 3.5), (-19, 0, 5), (18.9, 0, -5), (-14, 0, -2.9), (14, 0, 3), (-22.65, 0, .6)]
    with m.at(-1.9, -4.0, math.radians(-82)):
        pts += [m.point(x, .42 if x > -5.2 else .2, 0) for x in (-6.4, -5.6, -4.6, -3.6, -2.6, -1.6, -.6, .4, 1.4, 2.4, 3.3)] + [m.point(3.7, .42, z) for z in (.5, 1.1)] + [m.point(3.7, 0, z) for z in (1.9, 2.6)]
    with m.at(3.5, 5.4, math.radians(100)):
        pts += [m.point(x, .62 if x > -4.6 else .3, z) for x, z in ((-6.9, 0), (-6.1, 0), (-5.3, 0), (-4.4, 0), (-3.4, -.4), (-2.4, -.5), (-1.4, -.4), (-.4, 0))]
    return [[round(v, 3) for v in p] for p in pts]


def manifest(m):
    return dict(waypoints=waypoints(m), uvScale=32,
        id="testsite", name="Test Site", version=1, blurb="A nuclear-age cul-de-sac wired for war games.",
        size=[66, 36], bounds=[[-33, 0, -18], [33, 14, 18]], sun=dict(dir=SUN, color=[1.0, .80, .56], intensity=6.0),
        haze=dict(color=[.86, .72, .60], density=.0048), exposure=1.0,
        files=dict(world="world.glb", light="light.webp", sky="sky.webp", collision=None, navmesh="navmesh.json"), light=dict(scale=6),
        colliders=m.colliders, spawns=SPAWNS, hardpoints=HARDPOINTS, mannequins=MANNEQUINS,
        sign=dict(p=[3.15, 3.825, -18.1], yaw=0, size=[2.1, 1.0]),
        indoor=[[-25, -.2, -7, -14, 6.1, 5], [-23.6, -.2, 5, -15, 3, 11], [14, -.2, -5, 25, 6.1, 7]],
        zones=[["Coral House", -25, -14, -7, 5], ["Garage", -23.6, -15, 5, 11], ["Teal House", 14, 25, -5, 7], ["Neon Lane", -14, 14, -18, -9.6], ["Bento Yard", -14, 14, 9.6, 18], ["Center", -11, 11, -9.6, 9.6], ["Alpha Yard", -33, -25, -18, 18], ["Bravo Patio", 25, 33, -18, 18]],
        cameras=dict(menu=[[-9.5, 5.4, 15.5], [1.2, 1.6, -3.5]], overview=[[-14.5, 9.5, 16.8], [2.5, .6, -3.0]]))


SUN = [0.60, 0.47, 0.66]  # toward the sun, normalised below
_l = math.sqrt(sum(v * v for v in SUN)); SUN = [round(v / _l, 5) for v in SUN]

if __name__ == "__main__":
    out = os.path.join(os.path.dirname(__file__), "../../public/blockzero/maps/testsite/manifest.json")
    m = build()
    with open(out, "w") as f: json.dump(manifest(m), f, separators=(",", ":"))
    print(len(m.colliders), "colliders", len(m.prims), "prims", len(m.props), "props", os.path.getsize(out), "bytes")
