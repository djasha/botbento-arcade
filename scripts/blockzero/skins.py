"""Draw the Block Zero finish atlas. Run with Python, Pillow and NumPy.
Rows run down from the top left. Each 352 px repeat has 16 px of wrapped bleed.
"""
from pathlib import Path
from math import sin, cos, pi, tau
import numpy as np
from PIL import Image, ImageDraw, ImageColor

N = 352
rng = np.random.default_rng(47)
Y, X = np.mgrid[:N, :N] / N
atlas = Image.new("RGB", (1536, 1536), "#273139")


def field(a):
    if a.ndim == 2: a = np.repeat(a[..., None], 3, axis=2)
    return Image.fromarray(np.uint8(np.clip(a, 0, 255)))


def blend(a, b, k):
    c, d = (np.array(ImageColor.getrgb(x)) for x in (a, b))
    return c + (d-c)*k[..., None]


def put(index, im):
    tile = im.resize((N, N), Image.Resampling.LANCZOS)
    atlas.paste(Image.fromarray(np.pad(np.array(tile), ((16, 16), (16, 16), (0, 0)), "wrap")), (index%4*384, index//4*384))


class Pen:
    """Draw a motif across the seams using coordinates in a 352-unit repeat."""
    def __init__(self, bg):
        self.im = bg.resize((704, 704)) if isinstance(bg, Image.Image) else Image.new("RGB", (704, 704), bg)
        self.d = ImageDraw.Draw(self.im)

    def path(self, colour, points, width=0):
        for x in (-N, 0, N):
            for y in (-N, 0, N):
                xy = [(round((u+x)*2), round((v+y)*2)) for u, v in points]
                if width: self.d.line(xy, fill=colour, width=round(width*2), joint="curve")
                else: self.d.polygon(xy, fill=colour)

    def oval(self, colour, x, y, w, h, a=0, line=0):
        self.path(colour, [(x+w*cos(t)*cos(a)-h*sin(t)*sin(a), y+w*cos(t)*sin(a)+h*sin(t)*cos(a)) for t in np.linspace(0, tau, 33)], line)

    def star(self, colour, x, y, r):
        self.path(colour, [(x+cos(i*pi/8)*r*(.53 if i%2 else 1), y+sin(i*pi/8)*r*(.53 if i%2 else 1)) for i in range(16)])


# Carbon twill, contour survey, wave crests, limestone courses.
u, v = 12*(X+Y), 12*(Y-X)
f = np.where((np.floor(u)+np.floor(v))%4 < 2, u, v)
put(0, field(76+134*np.sin(pi*(f%1))**.7+26*np.cos(tau*f*4)))
a = tau*X; b = tau*Y
elev = np.sin(a+.7*np.sin(2*b))+np.cos(b*2+.6*np.sin(2*a))+.45*np.sin(3*a+b)+.2*np.sin(4*b-2*a)
put(1, field(149+elev*23+91*np.exp(-((elev*3.5%1-.5)/.114)**2)))
p = Pen("#454545")
for row in range(8):
    for col in range(4):
        x, y = col*88+row%2*44, row*44
        for j, gray in enumerate((245, 99, 221, 122, 195, 64)):
            r = 60-j*9
            p.path((gray,)*3, [(x+r*cos(t), y+r*sin(t)) for t in np.linspace(pi, tau, 35)], 9.5)
put(2, p.im)
v = 10*Y+.32*np.sin(a)+.22*np.sin(2*a+b)
u = 5*X+np.floor(v)*.5+.075*np.sin(b*5)
stone = rng.integers(125, 237, (10, 5))[np.floor(v).astype(int)%10, np.floor(u).astype(int)%5]
put(3, field(np.where((v%1 < .084) | (u%1 < .04), 62, stone-(v%1)*31)))

ivory, gold, red, ink = "#fff0c7", "#e5ac50", "#e83240", "#151726"
p = Pen("#13254d")
for x in range(0, N, 44):
    for y in range(0, N, 44):
        r = 20 if (x+y)%88 else 9
        p.star(gold if r == 20 else ivory, x, y, r)
        p.star("#286899", x, y, r*.56)
        p.oval(ivory, x+22, y+22, 2, 2)
put(4, p.im)

p = Pen("#d1caa0")
for i in range(3):
    x = i*N/3
    p.path("#564630", [(x+19*sin(t*pi/88), t) for t in range(-2, 357, 3)], 4)
    for y in range(0, N, 44):
        u = x+19*sin(y*pi/88)
        for s in (-1, 1):
            p.oval("#36633c" if s > 0 else "#75823c", u+s*21, y-16, 29, 8, -.63*s)
            p.path("#abac61", [(u, y), (u+37*s, y-27)], 1.5)
        p.oval("#30203a", u+10, y+6, 8, 12, -.32)
        p.oval("#928176", u+8, y+2, 2, 4)
put(5, p.im)

# Counted-thread stars alternate with cypresses. Each sample is an actual cross.
p = Pen("#241726")
for j in range(64):
    for i in range(64):
        x, y = i%32-16, j%32-16
        r = min(max(abs(x), abs(y)), (abs(x)+abs(y))*.707)
        colour = None
        if abs(y) >= 14: colour = ivory if (x+y)%3 == 0 else red
        elif abs(x) <= 10 and r < 10:
            colour = (red, ivory, red, gold, red, ink, red, red, ivory, red)[int(r)]
        elif 16-abs(x) <= (y+12)//4 and y < 11: colour = gold if y%5 == 0 else "#df2634"
        elif abs(x) == 16 and y >= 10: colour = ivory
        if colour:
            u, v = i*5.5, j*5.5
            for d in (-1, 1): p.path(colour, [(u-2.5, v-d*2.5), (u+2.5, v+d*2.5)], 2.2)
put(6, p.im)

p = Pen("#fcf6e9")
for i in range(8):
    for j in range(8):
        x, y = 44*i, 44*j
        for dx, dy in ((0, 0), (22, 22)):
            for s in (-1, 1): p.oval("#101520", x+dx+s*11, y+dy+11, 17, 4.7, s*pi/4)
for y in (0, 176):
    for d, w, col in ((0, 56, ink), (0, 47, ivory), (0, 4, ink)):
        p.path(col, [(0, y+d), (352, y+d)], w)
    for x in range(0, N, 22):
        for s in (-1, 1): p.oval(ink, x, y+10*s, 14, 5.7, s*.68)
put(7, p.im)

p = Pen("#102f30")
for j in range(4):
    for i in range(3):
        x, y = i*N/3+j%2*55, j*88+10
        angle = .32 if i%2 else -.32
        def local(u, v): return (x+u*cos(angle)-v*sin(angle), y+u*sin(angle)+v*cos(angle))
        for r, col in ((55, "#31ad5b"), (48, ivory), (43, "#ff3843")):
            p.path(col, [local(r*cos(t), r*sin(t)) for t in np.linspace(0, pi, 44)])
        for t in np.linspace(.3, pi-.3, 6): p.oval(ink, *local(31*cos(t), 31*sin(t)), 2.1, 4.2, t+angle+pi/2)
        p.oval(gold, x+56, y+46, 3, 3)
put(8, p.im)

grain = np.sin(26*b+2*np.cos(a)+.7*np.sin(3*a+b))*.08+.45+.17*np.sin(7*b+.7*np.sin(a))
p = Pen(field(blend("#552e25", "#d59a60", grain+rng.normal(0,.06,grain.shape))))
for j in range(4):
    for i in range(2):
        x, y = 176*i+j%2*88, j*88+35
        for c, w in ((ivory, 13), ("#272530", 9)):
            p.oval(c, x, y, 22, 17, -.22, w)
            p.path(c, [(x+20, y-4), (x+128, y-26)], w)
            for k in (41, 104, 120): p.path(c, [(x+k, y-.2*k-5), (x+k+4, y-.2*k+(18 if k>80 else 7))], w)
        p.path(gold, [(x+34, y-9), (x+97, y-22)], 1.5)
put(9, p.im)

# Jericho tree, fruit and limestone tesserae.
p = Pen("#ffdfac")
for i in (88, 264):
    for j in (0, 176):
        p.oval("#204e50", i, j+85, 80, 80, line=7)
        p.oval(gold, i, j+85, 70, 70, line=5)
        p.path("#6c3926", [(i-23, j+148), (i-6, j+132), (i-3, j+45), (i+7, j+132), (i+23, j+148)])
        for k in range(3):
            y = j+60+k*25
            for s in (-1, 1):
                x = i+s*(25+k*9)
                p.path("#6c3926", [(i, y+19), (x, y-5)], 6)
                p.oval("#187258", x, y-7, 21, 11, s*.45)
                p.oval("#c34329", x, y+8, 7, 7)
        p.oval("#385e37", i, j+40, 11, 16)
tiles = np.array(p.im.resize((N, N))).astype(float)
grout = ((X*44+.13*np.sin(4*b))%1 < .12) | ((Y*44+.1*np.sin(5*a))%1 < .12)
tiles[grout] *= .55
put(10, field(tiles))

p = Pen("#122655")
for j in range(8):
    for i in range(4):
        x, y = 88*i+j%2*44, j*44
        for r, colour in ((47, "#0d1b47"), (44, "#46e6cc"), (40, "#1361aa"), (34, "#163b87"), (29, "#7135a0"), (24, "#21aeb0"), (18, "#12204b"), (10, "#108789")):
            p.oval(colour, x, y, r, r*1.46)
        p.path("#85f3ca", [(x, y+28), (x, y+61)], 2)
put(11, p.im)
p = Pen(field(blend("#37245f", "#ff9750", .5-.5*np.cos(b))))
for i in range(12):
    x, y = i*119%N, 40+i*73%264
    p.path("#171936", [(x-20, y-8), (x-7, y-6), (x, y), (x+8, y-8), (x+19, y-12), (x+9, y-5), (x, y+6), (x-8, y-2)])
put(12, p.im)

streaks = rng.normal(0, .016, (N, 1))+.025*np.sin(19*b+np.sin(a*3))+.012*np.sin(32*b-a)
t = (X+2*Y+streaks)%1
put(13, field(np.select([(t < q)[..., None] for q in (.26, .5, .76)], [[16, 22, 28], [255, 251, 234], [0, 136, 79]], default=[222, 30, 54])))
# Dimpled foil under a raking light. Use wrapped distances for every hammer mark.
foil = np.zeros_like(X)
for _ in range(350):
    x, y, r = rng.random(3)
    dx, dy = (X-x+.5)%1-.5, (Y-y+.5)%1-.5
    foil += (dx+dy)*np.exp(-(dx*dx+dy*dy)/(.009+.025*r)**2)*2000
put(14, field(216+foil+rng.normal(0, 9, X.shape)))
atlas.save(Path(__file__).resolve().parents[2]/"public/blockzero/weapons/skins.webp", quality=54, method=6)
