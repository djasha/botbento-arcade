// One flight model for launched rounds. The 120 Hz match and the 30 Hz room both
// step it at STEP, so a round lands on the same spot wherever it is decided.
export const STEP = 1 / 120;
/** Heights a burst looks over low rubble from, relative to where it went off. */
export const BURST = { frag: [0.25, 0.4], gl40: [0.04, 0.2] };

/** A round leaving (x,y,z) along a normalized sight line. */
export function round(kind, spec, x, y, z, dx, dy, dz) {
  return { kind, spec, x, y, z, vx: dx * spec.speed, vy: dy * spec.speed, vz: dz * spec.speed, fuse: spec.life, age: 0, spin: 0, rest: false };
}
/**
 * Moves a round by one step. `cast(x,y,z,dx,dy,dz,reach)` returns the nearest solid
 * as {t,nx,ny,nz} or null. `sweep(x,y,z,dx,dy,dz,reach)` returns the nearest body as
 * {t,struck,zone} or null. A solid closer than the arming distance only knocks the
 * round aside; it goes off shortly after. Returns null while flying, "bounce", or
 * the impact {struck,zone}. Callers count the fuse.
 */
export function flyRound(f, dt, cast, sweep) {
  const l = f.spec; f.age += dt; f.vy -= l.gravity * dt;
  const v = Math.hypot(f.vx, f.vy, f.vz) || 1, dx = f.vx / v, dy = f.vy / v, dz = f.vz / v, reach = v * dt;
  const h = cast(f.x, f.y, f.z, dx, dy, dz, reach + 0.05), wall = h ? { t: h.t, nx: h.nx, ny: h.ny, nz: h.nz } : null;
  const b = sweep?.(f.x, f.y, f.z, dx, dy, dz, wall ? wall.t : reach);
  const go = b ? b.t : wall ? Math.max(0, wall.t - 0.06) : reach;
  f.x += dx * go; f.y += dy * go; f.z += dz * go;
  if (b) return b;
  if (!wall) return null;
  if (f.age >= l.arm) return { struck: null };
  const { nx, ny, nz } = wall, n = f.vx * nx + f.vy * ny + f.vz * nz;
  f.vx = (f.vx - n * nx) * 0.6 * l.bounce - n * nx * l.bounce;
  f.vy = (f.vy - n * ny) * 0.6 * l.bounce - n * ny * l.bounce;
  f.vz = (f.vz - n * nz) * 0.6 * l.bounce - n * nz * l.bounce;
  f.fuse = Math.min(f.fuse, l.dud); f.nx = nx; f.ny = ny; f.nz = nz;
  return "bounce";
}
