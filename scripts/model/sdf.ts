/**
 * Signed distance fields: tiny building blocks for sculpting smooth, toy-like shapes.
 * A field maps a point to its distance from a surface: negative inside, positive outside.
 */
export type Field = (x: number, y: number, z: number) => number;

const { abs, atan2, cos, hypot, max, min, sin, sqrt } = Math;

export const clamp = (v: number, lo = 0, hi = 1) => max(lo, min(hi, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// Shapes -------------------------------------------------------------------

export const sphere = (r: number): Field => (x, y, z) => hypot(x, y, z) - r;

export const ellipsoid = (rx: number, ry: number, rz: number): Field => (x, y, z) => {
  const k0 = hypot(x / rx, y / ry, z / rz);
  const k1 = hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 === 0 ? -min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};

export const box = (hx: number, hy: number, hz: number, r = 0): Field => (x, y, z) => {
  const qx = abs(x) - hx + r;
  const qy = abs(y) - hy + r;
  const qz = abs(z) - hz + r;
  return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r;
};

/** A ring lying flat in the XZ plane. */
export const torus = (R: number, r: number): Field => (x, y, z) =>
  hypot(hypot(x, z) - R, y) - r;

/** A round-ended limb from a to b whose thickness runs from ra to rb. */
export const limb = (
  [ax, ay, az]: number[],
  [bx, by, bz]: number[],
  ra: number,
  rb = ra,
): Field => {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len2 = dx * dx + dy * dy + dz * dz || 1e-9;
  return (x, y, z) => {
    const px = x - ax;
    const py = y - ay;
    const pz = z - az;
    const t = clamp((px * dx + py * dy + pz * dz) / len2);
    return hypot(px - dx * t, py - dy * t, pz - dz * t) - mix(ra, rb, t);
  };
};

/** A tube that follows a polyline, with a radius given along its length (0 to 1). */
export const tube = (points: number[][], radius: (t: number) => number): Field => {
  const n = points.length - 1;
  const parts = Array.from({ length: n }, (_, i) =>
    limb(points[i], points[i + 1], radius(i / n), radius((i + 1) / n)),
  );
  return (x, y, z) => {
    let d = Infinity;
    for (const part of parts) d = min(d, part(x, y, z));
    return d;
  };
};

/** Turns a profile, given as a radius for each height, around the Y axis. */
export const lathe = (radius: (y: number, angle: number) => number, y0: number, y1: number, round = 0.01, slope = 0.85): Field =>
  (x, y, z) => {
    const r = hypot(x, z);
    const cy = clamp(y, y0, y1);
    const side = (r - radius(cy, atan2(x, z))) * slope;
    const cap = max(y0 - y, y - y1);
    const a = side + round;
    const b = cap + round;
    return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - round;
  };

// Combinations -------------------------------------------------------------

export const union = (...fields: Field[]): Field => (x, y, z) => {
  let d = Infinity;
  for (const f of fields) d = min(d, f(x, y, z));
  return d;
};

/** Joins shapes with a soft fillet of width k, like clay pressed together. */
export const blend = (k: number, ...fields: Field[]): Field => (x, y, z) => {
  let d = fields[0](x, y, z);
  for (let i = 1; i < fields.length; i++) {
    const e = fields[i](x, y, z);
    const h = max(k - abs(d - e), 0) / k;
    d = min(d, e) - h * h * h * k * (1 / 6);
  }
  return d;
};

/** Carves b out of a, with a soft edge of width k. */
export const carve = (k: number, a: Field, b: Field): Field => (x, y, z) => {
  const da = a(x, y, z);
  const db = -b(x, y, z);
  const h = max(k - abs(da - db), 0) / k;
  return max(da, db) + h * h * h * k * (1 / 6);
};

export const intersect = (k: number, a: Field, b: Field): Field =>
  carve(k, a, (x, y, z) => -b(x, y, z));

export const inflate = (f: Field, by: number): Field => (x, y, z) => f(x, y, z) - by;

// Placement ----------------------------------------------------------------

export const at = (px: number, py: number, pz: number, f: Field): Field => (x, y, z) =>
  f(x - px, y - py, z - pz);

/** Turns a shape by Euler angles, applied in X, Y, Z order. */
export const turn = (ax: number, ay: number, az: number, f: Field): Field => {
  const [cx, sx, cy, sy, cz, sz] = [cos(ax), sin(ax), cos(ay), sin(ay), cos(az), sin(az)];
  return (x, y, z) => {
    const x1 = x * cz + y * sz;
    const y1 = -x * sz + y * cz;
    const x2 = x1 * cy - z * sy;
    const z1 = x1 * sy + z * cy;
    return f(x2, y1 * cx + z1 * sx, -y1 * sx + z1 * cx);
  };
};

/** Mirrors the +X half onto the -X half. */
export const mirror = (f: Field): Field => (x, y, z) => f(abs(x), y, z);

export const displace = (f: Field, by: Field): Field => (x, y, z) => f(x, y, z) + by(x, y, z);

// Noise --------------------------------------------------------------------

const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** Smooth value noise from -1 to 1. */
export const noise = (x: number, y: number, z: number) => {
  const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const [u, v, w] = [f(x - ix), f(y - iy), f(z - iz)];
  const c = (a: number, b: number, d: number) => hash(ix + a, iy + b, iz + d);
  return (
    mix(
      mix(mix(c(0, 0, 0), c(1, 0, 0), u), mix(c(0, 1, 0), c(1, 1, 0), u), v),
      mix(mix(c(0, 0, 1), c(1, 0, 1), u), mix(c(0, 1, 1), c(1, 1, 1), u), v),
      w,
    ) * 2 - 1
  );
};

export { abs, atan2, cos, hypot, max, min, sin, sqrt };
