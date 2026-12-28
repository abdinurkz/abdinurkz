export const TAU = Math.PI * 2;
export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const ease = (t: number) => {
  const k = clamp(t);
  return k * k * k * (k * (k * 6 - 15) + 10);
};
/** Moves a value towards a goal at a rate that doesn't depend on the frame rate. */
export const damp = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);

/** A small seeded random generator, so that the steppe grows the same way every time. */
export function random(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

/** Smooth noise from -1 to 1. */
export function noise(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const u = f(x - ix);
  const v = f(y - iy);
  return (
    lerp(
      lerp(hash(ix, iy), hash(ix + 1, iy), u),
      lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), u),
      v,
    ) * 2 - 1
  );
}

export function fbm(x: number, y: number, octaves = 4) {
  let sum = 0;
  let amplitude = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y) * amplitude;
    [x, y] = [x * 1.8 + y * 0.9 + 17.3, y * 1.8 - x * 0.9 + 9.1];
    amplitude *= 0.5;
  }
  return sum;
}

/** Sharp crests, for mountains. */
export function ridges(x: number, y: number, octaves = 5) {
  let sum = 0;
  let amplitude = 0.5;
  let carry = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise(x, y));
    const crest = n * n * carry;
    sum += crest * amplitude;
    carry = clamp(crest * 1.6);
    [x, y] = [x * 1.75 + y * 1.05 + 31.7, y * 1.75 - x * 1.05 + 4.3];
    amplitude *= 0.5;
  }
  return sum;
}
