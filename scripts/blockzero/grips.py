"""Closes the first-person hands around every weapon.

Each gun becomes a signed distance field. A least-squares solve then moves the
wrist and bends the finger joints until pads and palm rest on the surface, the
trigger finger reaches the trigger and nothing sinks in."""
import json
import numpy as np
from scipy import ndimage as nd
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation
from hand_mesh import BONES, PARENT, FINGERS, measure, read, skeleton, subdivide, unit

LO, HI, CELL = np.array([-.10, -.19, -.62]), np.array([.10, .17, .26]), .002


def load(folder, name, keep=None, at=(0, 0, 0)):
    data = np.fromfile(f"{folder}/{name}.f32", np.float32); index = json.load(open(f"{folder}/{name}.json")); return np.concatenate([data[a:a + n].reshape(-1, 3, 3) for k, (a, n) in index.items() if keep is None or k in keep]) + np.array(at)


def solid(tris, close=2):
    """Filled voxels of a triangle soup. Small gaps close, the trigger guard stays open."""
    shape = np.ceil((HI - LO) / CELL).astype(int); grid = np.zeros(shape, bool); a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]; longest = np.max([np.linalg.norm(b - a, axis=1), np.linalg.norm(c - a, axis=1), np.linalg.norm(c - b, axis=1)], 0)
    for n in range(1, 400):
        pick = (np.ceil(longest / (CELL * .6)).clip(1, 399)).astype(int) == n
        if not pick.any(): continue
        i, j = np.meshgrid(np.arange(n + 1), np.arange(n + 1)); ok = i + j <= n; u, w = i[ok] / n, j[ok] / n; p = a[pick][:, None] + u[None, :, None] * (b - a)[pick][:, None] + w[None, :, None] * (c - a)[pick][:, None]; q = np.floor((p.reshape(-1, 3) - LO) / CELL).astype(int); q = q[((q >= 0) & (q < shape)).all(1)]; grid[tuple(q.T)] = True
    shut = nd.binary_closing(np.pad(grid, 4), iterations=close)[4:-4, 4:-4, 4:-4] | grid; label, _ = nd.label(~shut); return label != label[0, 0, 0]


def field(voxels):
    """Distance to the surface in metres, negative inside, sampled trilinearly."""
    d = (nd.distance_transform_edt(~voxels) - nd.distance_transform_edt(voxels)).astype(np.float32) * CELL; return lambda p: nd.map_coordinates(d, ((p - LO) / CELL - .5).T, order=1, mode="nearest")


class Hand:
    """The left hand as a batch of skinned points. A pose is a wrist position in mm, a rotation vector and joint angles in degrees."""
    # Joint, axis (0 curl, 1 spread), least, most, relaxed, stiffness.
    JOINTS = [(4, 0, -20, 45, 5, .04), (4, 1, -40, 45, 0, .04), (5, 0, -10, 55, 12, .04), (6, 0, -15, 75, 18, .04)]
    JOINTS += [(k, 0, -12, 92, 48, .02) for k in (7, 10, 13, 16)] + [(k, 0, 0, 105, 55, .02) for k in (8, 11, 14, 17)] + [(k, 0, -6, 72, 30, .03) for k in (9, 12, 15, 18)]
    JOINTS += [(7, 1, -10, 16, 0, .10), (10, 1, -8, 8, 0, .14), (13, 1, -8, 8, 0, .12), (16, 1, -16, 8, 0, .10), (2, 0, 0, 9, 3, .15), (3, 0, 0, 15, 5, .12)]

    def __init__(s, source):
        base = subdivide(read(source)); f = base["f"]; base["tri"] = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]); m = measure(base); s.m = m; s.heads, s.curl, s.spread = skeleton(m)
        s.at = [(b, a) for b, a, *_ in s.JOINTS]; s.low, s.high, s.rest, s.stiff = (np.array([j[k] for j in s.JOINTS], float) for k in (2, 3, 4, 5))
        v, palm, along, finger = m["v"], -m["back"], m["along"], m["finger"]; s.near = np.flatnonzero(v[:, 0] > -.05); where = np.full(len(v), -1); where[s.near] = np.arange(len(s.near))
        # Fabric is thicker than skin; flesh gives a little.
        s.v, s.w = v[s.near], m["w"][s.near]; s.give = np.where((along[s.near] > 1.75) & (finger[s.near] >= 0), -.0006, .0004)
        pad = lambda k, a, b: where[np.flatnonzero((finger == k) & (along > a) & (along < b) & (palm > .78))]; s.pads = {(k, j): pad(k, *r) for k in range(5) for j, r in enumerate(((.35, .75), (1.3, 1.75), (2.25, 2.7)))}
        x, y = v[:, 0], v[:, 1]; flat = palm > .7; s.palm = [where[np.flatnonzero(flat & (np.hypot(x - a, y - b) < .009))] for a, b in ((.028, -.024), (.05, -.027), (.078, -.020), (.082, .004), (.034, .018), (.055, .002))]
        s.tails = m["tails"]; s.segments = [(k, j) for bones in FINGERS.values() for j, k in enumerate(bones)]

    def bones(s, x):
        """Skinning matrices (rotation, offset) for a batch of poses."""
        K, B = len(x), len(BONES); angle = np.zeros((K, B, 2))
        for i, (b, a) in enumerate(s.at): angle[:, b, a] = np.radians(x[:, 6 + i])
        def turn(axis, t): c, q = np.cos(t)[..., None, None], np.sin(t)[..., None, None]; o = np.zeros(axis.shape + (3,)); o[:, 0, 1], o[:, 0, 2], o[:, 1, 0], o[:, 1, 2], o[:, 2, 0], o[:, 2, 1] = -axis[:, 2], axis[:, 1], axis[:, 2], -axis[:, 0], -axis[:, 1], axis[:, 0]; return np.eye(3) + q * o + (1 - c) * (o @ o)
        local = turn(s.spread, angle[:, :, 1]) @ turn(s.curl, angle[:, :, 0]); R, T = np.zeros((K, B, 3, 3)), np.zeros((K, B, 3)); root = Rotation.from_rotvec(x[:, 3:6]).as_matrix()
        for b in range(B):
            p = PARENT[b]
            if p < 0: R[:, b], T[:, b] = root, x[:, :3] / 1000
            else: R[:, b] = R[:, p] @ local[:, b]; T[:, b] = T[:, p] + R[:, p] @ (s.heads[b] - s.heads[p])
        return R, T, T - np.einsum("kbij,bj->kbi", R, s.heads)

    def skin(s, x, v=None, w=None):
        v, w = (s.v, s.w) if v is None else (v, w); R, _, T = s.bones(x); return np.einsum("nb,kbij,nj->kni", w, R, v, optimize=True) + np.einsum("nb,kbi->kni", w, T)


def solve(hand, sdf, start, wrist=(.05, .10), target=None, pull=None, contact=(1, 1, 1, 1, 1), palm=(1,) * 6, elbow=None, rounds=2, relaxed=None, far=20, touch=None, leash=.4):
    """Settles one hand. touch is the surface to hold when it is only part of what is in the way. target puts a fingertip somewhere, pull weighs its three axes, contact weighs each finger's grip."""
    first = np.array(start, float); rest = hand.rest if relaxed is None else np.array(relaxed, float); q0 = Rotation.from_rotvec(first[3:6]).as_matrix(); soft = lambda d: np.maximum(d, 0) / (1 + np.maximum(d, 0) / far)
    curls = {k: [hand.at.index((b, 0)) for b in bones] for k, bones in enumerate(FINGERS.values())}
    def residual(x):
        K = len(x); p = hand.skin(x); d = sdf(p.reshape(-1, 3)).reshape(K, -1) * 1000 - hand.skin_mm; out = [np.minimum(d, 0) * 1.4]; d = d if touch is None else touch(p.reshape(-1, 3)).reshape(K, -1) * 1000 - hand.skin_mm
        for (k, j), pick in hand.pads.items(): out.append(soft(np.sort(d[:, pick], 1)[:, :5].mean(1, keepdims=True)) * contact[k] * (.45, .6, 1.3)[j])
        for weight, pick in zip(palm, hand.palm): out.append(soft(np.sort(d[:, pick], 1)[:, :5].mean(1, keepdims=True)) * weight * .5)
        a = x[:, 6:]; out.append((a - rest) * hand.stiff); move = x[:, :3] - first[:3]; out.append(move * wrist[0]); out.append(np.maximum(np.abs(move) - 28, 0) * leash); R, T, _ = hand.bones(x); out.append((R[:, 1] - q0).reshape(K, 9) * 40 * wrist[1] * 57 / 40)
        # The last joint follows the middle one, as tendons make it.
        for k in range(1, 5): i, j = curls[k][1:]; out.append((a[:, [j]] - a[:, [i]] * .55) * .05)
        # Neighbouring fingers move together, so one that finds no surface still curls.
        for k, tie in ((1, .0 if target is not None else .018), (2, .04), (3, .045)): out.append((a[:, curls[k][:2]] - a[:, curls[k + 1][:2]]) * tie)
        ends = np.stack([T[:, b] + (R[:, b] @ ((hand.heads[hand.next[b]] if hand.next[b] else hand.tails[b]) - hand.heads[b])) for b in range(4, 19)], 1); c0, c1 = T[:, 4:], ends
        for i, j in hand.pairs: out.append(np.minimum(gap(c0[:, i], c1[:, i], c0[:, j], c1[:, j]) * 1000 - hand.room[i, j], 0)[:, None] * .8)
        if target is not None: finger, at = target; tip = p[:, hand.pads[finger, 2]].mean(1); out.append((tip - at) * 1000 * np.asarray(pull if pull is not None else (.3, 1.2, 1.2)))
        if elbow is not None: arm = unit(T[:, 1] - elbow); bend = np.degrees(np.arccos(np.clip((arm * R[:, 1, :, 0]).sum(1), -1, 1))); out.append(np.maximum(bend - 28, 0)[:, None] * .12)
        return np.concatenate(out, 1)
    lo, hi = np.concatenate([np.full(6, -np.inf), hand.low]), np.concatenate([np.full(6, np.inf), hand.high]); step = np.concatenate([[.05] * 3, [.0008] * 3, [.08] * len(hand.at)]); x = np.clip(first, lo + 1e-6, hi - 1e-6)
    f = lambda x: residual(x[None])[0]
    def slope(x): e = np.where(x + step > hi, -step, step); r = residual(np.concatenate([x[None], x + np.diag(e)])); return ((r[1:] - r[0]) / e[:, None]).T
    for _ in range(rounds): r = least_squares(f, x, slope, bounds=(lo, hi), x_scale=np.concatenate([[3] * 3, [.05] * 3, [8] * len(hand.at)]), loss="linear", max_nfev=60); x = r.x
    d = sdf(hand.skin(x[None])[0]) * 1000 - hand.skin_mm; return x, dict(cost=round(float(r.cost), 1), deep=round(float(-d.min()), 2), tips=[round(float(d[hand.pads[k, 2]].min()), 1) for k in range(5)], shift=np.round(x[:3] - first[:3], 1).tolist())


def gap(p0, p1, q0, q1):
    """Distance between two batches of segments."""
    u, v, w = p1 - p0, q1 - q0, p0 - q0; a, b, c, d, e = (u * u).sum(1), (u * v).sum(1), (v * v).sum(1), (u * w).sum(1), (v * w).sum(1); D = np.maximum(a * c - b * b, 1e-12); s = np.clip((b * e - c * d) / D, 0, 1); t = np.clip((b * s + e) / c, 0, 1); s = np.clip((b * t - d) / a, 0, 1); return np.linalg.norm(w + u * s[:, None] - v * t[:, None], axis=1)


def prepare(hand):
    hand.skin_mm = hand.give * 1000; hand.next = {b: 0 for b in range(19)}
    for bones in FINGERS.values(): hand.next[bones[0]], hand.next[bones[1]] = bones[1], bones[2]
    owner = [k for k in range(5) for _ in range(3)]; hand.pairs = [(i, j) for i in range(15) for j in range(i + 1, 15) if owner[i] != owner[j] and not (owner[i] == 0 and i == 0) and not (i % 3 == 0 and j % 3 == 0)]
    wide = np.array([.0105, .0098, .0088, .0098, .0088, .0078, .0098, .0088, .0078, .0095, .0085, .0076, .0085, .0076, .0068]) * 1000; hand.room = (wide[:, None] + wide[None]) * .92; return hand


# Where the trigger finger rests (y, z in mm), read off each gun's side view.
TRIGGER = dict(bx14=(8, -49), koi9=(55, -1), breach12=(36, -27), longbow=(33, -53), m9=(-17, -68), vectors=(2, -46), sunbird=(24, -53), scout=(18, -43), magnum=(-11, -43), tern=(17, -43), osprey=(17, -43), wasp=(17, -43), nightjar=(17, -43), gale12=(17, -43), heron=(17, -43))
# Support centres that differ from the gun's own socket.
SUPPORT = dict(tern=(0, 30, -205), koi9=(0, 32, -112))
ELBOWS = lambda arm: (np.array([.23, -.38, .38]), np.array([-.25, -.40, .34])) if arm["hold"] == "pistol" else (np.array([.30, -.46, .22]), np.array([-.30, -.50, .18]))
OPTIONS = dict(none="left", foregrip="foregrip", angled="angled")


def frame(x, z):
    x = unit(np.array(x, float)); z = np.array(z, float); z = unit(z - x * (x @ z)); return Rotation.from_matrix(np.stack([x, np.cross(z, x), z], 1)).as_rotvec()


def start(hand, wrist, x, z, **joints):
    a = hand.rest.copy()
    for name, value in joints.items(): bone, axis = name.rsplit("_", 1); a[hand.at.index((BONES.index(bone), int(axis)))] = value
    return np.concatenate([np.asarray(wrist, float) * 1000, frame(x, z), a])


def firing(hand, tris, arm, name):
    """The hand on the grip, solved as a left hand on the mirrored gun."""
    sdf = field(solid(tris * [-1, 1, 1])); y, z = TRIGGER[name]; grip = np.array(arm["sockets"]["grip"]); hip = np.array(arm["hip"]); elbow = (ELBOWS(arm)[0] - hip) * [-1, 1, 1]; best = None
    stock = name in ("breach12", "scout"); starts = ((-.034, .078, -.25), (-.040, .084, -.4), (-.034, .070, -.1), (-.042, .075, -.55)) if stock else ((-.022, .080, -.12), (-.026, .072, .02), (-.03, .088, -.3))
    lifts = (.024,) if stock else (.014, .024, .034) if arm["hold"] == "pistol" else (.014,)
    for lift, (dx, dz, tilt) in ((l, s) for l in lifts for s in starts):
        s = start(hand, grip + [dx, lift, dz], (.12, tilt, -1), (1, 0, .1), index1_0=22, index2_0=34, index3_0=18, thumb1_1=6); found = solve(hand, sdf, s, target=(1, np.array([-.001, y / 1000, z / 1000])), pull=(.5, 1.1, 1.3), contact=(.8, 0, 1, 1, .9), elbow=elbow, relaxed=s[6:])
        if best is None or found[1]["cost"] < best[1]["cost"]: best = found
    return best


def supporting(hand, tris, arm, name, mount, right=None, handle=None):
    sockets, hip = arm["sockets"], np.array(arm["hip"]); elbow = ELBOWS(arm)[1] - hip; pistol = arm["hold"] == "pistol" and not arm.get("foregrip"); starts = []; best = None
    if pistol:
        tris = np.concatenate([tris, right]); c = np.array(sockets["grip"]); starts = [start(hand, c + np.array(o), x, (.9, .1, -.4), thumb1_1=16, thumb1_0=-6, **{f"{f}{k}_0": v for f in ("index", "middle", "ring", "pinky") for k, v in ((1, m), (2, n), (3, 22))}) for o, x in (((-.072, -.004, .052), (.55, -.1, -.83)), ((-.066, -.018, .060), (.4, .0, -.92)), ((-.080, .004, .046), (.65, -.2, -.75))) for m, n in ((58, 40), (40, 56))]
    elif mount == "foregrip": c = np.array(sockets["under"]) - [0, .052, 0]; starts = [start(hand, c + np.array(o), x, (1, 0, z), **bend) for o, x, z in (((-.036, .006, .072), (.12, .05, -1), .1), ((-.044, .0, .066), (.3, .1, -1), .3), ((-.040, .010, .060), (.05, .15, -1), .05)) for bend in (dict(zip((f"{f}{j}_0" for f in ("index", "middle", "ring", "pinky") for j in (1, 2, 3)), (b, c_, d) * 4)) for b, c_, d in ((62, 78, 40), (28, 40, 20)))]
    elif name == "koi9": c = np.array(SUPPORT[name]) / 1000; starts = [start(hand, c + np.array(o), x, z) for o, x, z in (((-.04, .0, .078), (.25, .1, -1), (1, .1, .2)), ((-.045, -.03, .07), (.3, .3, -1), (1, .3, .2)))]
    else:
        c = np.array(SUPPORT.get(name, np.array(sockets["left"]) * 1000), float) / 1000 if mount == "none" else np.array(sockets["under"]) - [0, .022, 0]
        starts = [start(hand, c - unit(np.array(x)) * .066 - unit(np.array(z)) * .016, x, z, index1_0=36, middle1_0=40, thumb1_1=12) for x, z in (((.72, .06, -.70), (.30, .95, .1)), ((.55, .12, -.83), (.55, .83, .1)), ((.86, .10, -.5), (.12, 1, .05)))]
    sdf = field(solid(tris)); touch = field(solid(handle)) if mount == "foregrip" else None
    for s in starts:
        found = solve(hand, sdf, s, touch=touch, leash=.8 if pistol else .4, wrist=(.035, .06), contact=(1, 1, 1, 1, .9), elbow=elbow, relaxed=s[6:])
        if best is None or found[1]["cost"] < best[1]["cost"]: best = found
    return best


def reach(hand, c, x, z, along=.07, off=.03, **joints):
    """A start with the palm turned to a point."""
    return start(hand, np.array(c) - unit(np.array(x, float)) * along - unit(np.array(z, float)) * off, x, z, **joints)


def working(hand, folder, name, arm, tris, parts):
    """Hands that leave the grip: on the magazine, the slide or the bolt handle."""
    out, notes = {}, {}; hip = np.array(arm["hip"]); left, right = (e - hip for e in ELBOWS(arm)[::-1]); right = right * [-1, 1, 1]
    def settle(key, starts, blocked, touch=None, **more):
        found = min((solve(hand, blocked, s, touch=touch, wrist=(.04, .06), relaxed=s[6:], **more) for s in starts), key=lambda f: f[1]["cost"]); out[key], notes[key] = record(hand, found[0]), found[1]
    if "mag" in parts:
        mag = load(folder, name, ["mag"]); lo, hi = mag.min((0, 1)), mag.max((0, 1)); touch = field(solid(mag)); wide = (hi[0] - lo[0]) / 2
        if arm["hold"] == "pistol": settle("mag", [reach(hand, (0, lo[1], (lo[2] + hi[2]) / 2), x, z, .070, .022, index1_0=30, middle1_0=38) for x, z in (((.6, .1, -.8), (.2, .95, .1)), ((.4, .3, -.85), (.6, .75, .1)))], touch, elbow=left, contact=(1, .8, 1, 1, .8))
        elif lo[1] > -.03: settle("mag", [reach(hand, (0, lo[1], (lo[2] + hi[2]) / 2), x, z, .070, .020, index1_0=36, middle1_0=40) for x, z in (((.6, .1, -.8), (.3, .95, .1)), ((.4, .2, -.88), (.5, .85, .1)))], field(solid(tris)), elbow=left)
        else: settle("mag", [reach(hand, (0, lo[1] + .055, lo[2] + .02), x, z, .074, wide + .022) for x, z in (((.15, .25, -1), (1, .1, .1)), ((.3, .35, -.9), (1, .2, .3)))], field(solid(tris)), touch, elbow=left)
    if "slide" in parts:
        lo, hi = (lambda s: (s.min((0, 1)), s.max((0, 1))))(load(folder, name, ["slide"])); settle("rack", [reach(hand, (0, hi[1], hi[2] - .045), x, z, .076, .026, index1_0=40, middle1_0=44, ring1_0=46, pinky1_0=48) for x, z in (((.9, .05, -.45), (.1, -1, 0)), ((.8, .25, -.55), (.35, -.95, .1)))], field(solid(tris)), field(solid(load(folder, name, ["slide"]))), elbow=left)
    if arm["action"] == "bolt":
        bolt = load(folder, name, ["bolt"]) * [-1, 1, 1]; knob = bolt.reshape(-1, 3); knob = knob[knob[:, 0] < knob[:, 0].min() + .012].mean(0); settle("bolt", [reach(hand, knob, x, z, .098, .024, index1_0=42, index2_0=52, thumb1_1=14, middle1_0=58) for x, z in (((.3, .35, -.9), (.95, .1, .3)), ((.45, .1, -.85), (.7, .6, .3)), ((.2, .5, -.8), (1, -.2, .1)))], field(solid(tris * [-1, 1, 1])), field(solid(bolt)), elbow=right, contact=(1.3, 1.3, .7, .2, 0), palm=(0,) * 6);
    return out, notes


def tools(hand, folder):
    """Poses on things the free hand carries, each in the thing's own space."""
    frag, knife = (load(folder, "attachments", [k]) for k in ("frag", "knife")); a = np.arange(20) / 20 * 2 * np.pi; ring = np.stack([np.cos(a) * .0093, np.sin(a) * .0093], 1); wall = lambda z: np.concatenate([ring, np.full((20, 1), z)], 1); near, far = wall(.03), wall(-.03); turn = lambda r: np.roll(r, -1, 0); hub = lambda z: np.tile([0., 0, z], (20, 1)); shell = np.concatenate([np.stack(t, 1) for t in ((near, turn(near), far), (turn(near), turn(far), far), (near, turn(near), hub(.03)), (far, turn(far), hub(-.03)))])
    one = lambda s, tris, **more: record(hand, solve(hand, field(solid(tris)), s, wrist=(.03, .05), relaxed=s[6:], **more)[0])
    return dict(frag=one(reach(hand, (0, 0, 0), (.1, .15, -1), (1, .1, .1), .080, .046, index1_0=42), frag), knife=one(reach(hand, (0, 0, .05), (0, 1, 0), (-1, 0, 0), .076, .032, index1_0=62, middle1_0=64, ring1_0=66, pinky1_0=66), knife[knife[:, :, 2].min(1) > -.012]), shell=one(reach(hand, (0, 0, 0), (.45, .3, -.8), (.5, .8, .2), .115, .022, index1_0=44, middle1_0=48, ring1_0=62, pinky1_0=64, thumb1_1=12), shell, contact=(1.3, 1.1, 1, 0, 0), palm=(0,) * 6))


def record(hand, x):
    """Wrist position in tenths of a millimetre, rotation in ten-thousandths, then joint angles in tenths of a degree."""
    return np.concatenate([x[:3] * 10, Rotation.from_rotvec(x[3:6]).as_quat() * 1e4, x[6:] * 10]).round().astype(int).tolist()


def hold(job):
    """Every way one gun is held."""
    name, arm, source, folder = job; hand = prepare(Hand(source)); parts = [k for k in json.load(open(f"{folder}/{name}.json")) if k not in ("native", "irons")]; tris = load(folder, name, parts); out, notes = {}, {}
    x, notes["right"] = firing(hand, tris, arm, name); out["right"] = record(hand, x); full = hand.skin(x[None], hand.m["v"], hand.m["w"])[0] * [-1, 1, 1]; t = hand.m["tri"]; right = full[t][full[t][:, :, 2].max(1) < HI[2] - .02]
    edge = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1); e, count = np.unique(edge, axis=0, return_counts=True); rim = e[count == 1]; right = np.concatenate([right, np.stack([full[rim[:, 0]], full[rim[:, 1]], np.repeat(full[rim.ravel()].mean(0)[None], len(rim), 0)], 1)])
    pistol = arm["hold"] == "pistol"; mounts = ["none"] if pistol else ["none", "foregrip", "angled"]
    for mount in mounts:
        extra = [load(folder, "attachments", [mount], arm["sockets"]["under"])] if mount != "none" else []; x, notes[mount] = supporting(hand, np.concatenate([tris, *extra]), arm, name, mount, right, *extra); out[OPTIONS[mount]] = record(hand, x)
    more, extra = working(hand, folder, name, arm, tris, parts); print(name, {k: (n["cost"], n["deep"]) for k, n in (notes | extra).items()}, flush=True); return name, out | more


def every(arms, source, folder):
    from multiprocessing import Pool
    with Pool(min(16, len(arms))) as pool: guns = dict(pool.map(hold, [(k, a, source, folder) for k, a in arms.items()], 1))
    hand = prepare(Hand(source)); return dict(joints=[list(j) for j in hand.at], grips=guns, tools=tools(hand, folder))
