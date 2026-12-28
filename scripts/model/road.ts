/**
 * Toys and stones that stand beside the road: a wind-up camel, the gates it walks through,
 * a film projector and three standing stones. Units are metres.
 */
import type { SculptOptions } from "./mesh.ts";
import type { Part } from "./nur.ts";
import {
  abs, at, blend, box, carve, cos, displace, ellipsoid, hypot, limb, max, min, mirror, mix, noise, sin, smoothstep, sphere, torus, tube, turn,
  union, type Field,
} from "./sdf.ts";

type Bounds = SculptOptions["bounds"];
const part = (name: string, field: Field, bounds: Bounds, cell: number, triangles: number, shadeReach = 0.12): Part => ({
  name, pivot: [0, 0, 0], field, options: { bounds, cell, triangles, shadeReach, crease: [0.4, 0.32, 0.36] },
});

/** A disc or a drum around the X axis, with rounded edges. */
const drum = (radius: number, half: number, round: number): Field => (x, y, z) => {
  const a = hypot(y, z) - radius + round;
  const b = abs(x) - half + round;
  return min(max(a, b), 0) + hypot(max(a, 0), max(b, 0)) - round;
};

// The camel ------------------------------------------------------------------

const hump = (z: number, lean: number) => limb([0, 0.58, z], [0, 0.8, z + lean], 0.105, 0.042);
const leg = (z: number) => tube([[0.082, 0.46, z], [0.092, 0.31, z - 0.012], [0.09, 0.2, z + 0.008], [0.09, 0.13, z + 0.004]], (t) => (t < 0.7 ? mix(0.066, 0.032, t / 0.7) : mix(0.032, 0.044, (t - 0.7) / 0.3)));
const tufts = (amount: number, f: Field) => displace(f, (x, y, z) => amount * noise(x * 26, y * 21, z * 26));
const camel = union(
  blend(
    0.09,
    at(0, 0.5, -0.02, ellipsoid(0.145, 0.15, 0.32)),
    at(0, 0.49, 0.2, ellipsoid(0.125, 0.155, 0.145)),
    at(0, 0.5, -0.23, ellipsoid(0.128, 0.142, 0.14)),
    tufts(0.009, hump(0.155, 0.02)),
    tufts(0.009, hump(-0.17, -0.025)),
    tufts(0.006, tube([[0, 0.51, 0.29], [0, 0.45, 0.41], [0, 0.49, 0.53], [0, 0.63, 0.59], [0, 0.8, 0.58]], (t) => mix(0.105, 0.056, t))),
  ),
  blend(
    0.05,
    limb([0, 0.85, 0.565], [0, 0.808, 0.72], 0.069, 0.046),
    at(0, 0.79, 0.74, ellipsoid(0.05, 0.042, 0.048)),
    tufts(0.01, at(0, 0.915, 0.565, sphere(0.046))),
    mirror(limb([0.04, 0.89, 0.53], [0.075, 0.945, 0.515], 0.019, 0.011)),
  ),
  mirror(blend(0.02, leg(0.215), leg(-0.235))),
  blend(0.02, tube([[0, 0.57, -0.33], [0, 0.5, -0.385], [0, 0.4, -0.395]], () => 0.017), tufts(0.008, at(0, 0.37, -0.395, ellipsoid(0.03, 0.05, 0.03)))),
  at(0, 0.1, 0, box(0.165, 0.024, 0.37, 0.02)),
);
const wheel = blend(0.012, drum(0.085, 0.022, 0.012), mirror(at(0.02, 0, 0, sphere(0.024))));
const lobe = turn(Math.PI / 2, 0, 0, torus(0.062, 0.021));
const key = blend(0.03, limb([0, -0.12, 0], [0, 0.1, 0], 0.017), mirror(at(0.072, 0.165, 0, lobe)));

// The gate -------------------------------------------------------------------

const arch = [[-0.5, 0, 0], [-0.5, 0.5, 0], ...Array.from({ length: 13 }, (_, i) => [-cos((i / 12) * Math.PI) * 0.5, 1 + sin((i / 12) * Math.PI) * 0.42, 0]), [0.5, 0.5, 0], [0.5, 0, 0]];
const gate = blend(
  0.03,
  tube(arch, () => 0.042),
  mirror(at(0.5, 0.03, 0, ellipsoid(0.095, 0.06, 0.095))),
  mirror(at(0.5, 1, 0, sphere(0.066))),
  at(0, 1.44, 0, sphere(0.062)),
);

// The projector --------------------------------------------------------------

const across = (f: Field): Field => (x, y, z) => f(z, y, x);
const projector = union(
  blend(0.02, at(0, 1.02, 0, box(0.125, 0.155, 0.235, 0.035)), at(0, 1.05, 0.27, across(drum(0.064, 0.06, 0.012))), at(0, 1.05, 0.36, across(drum(0.05, 0.06, 0.01)))),
  blend(0.02, limb([0.05, 1.12, 0.1], [0.05, 1.4, 0.17], 0.02), limb([0.05, 1.12, -0.1], [0.05, 1.4, -0.2], 0.02)),
  blend(0.02, at(0, 0.83, 0, drum(0.05, 0.07, 0.02)), limb([0, 0.84, 0.03], [0.3, 0, 0.26], 0.024, 0.02), limb([0, 0.84, 0.03], [-0.3, 0, 0.26], 0.024, 0.02), limb([0, 0.84, -0.03], [0, 0, -0.42], 0.024, 0.02)),
  blend(0.01, limb([-0.12, 1, -0.05], [-0.18, 1, -0.05], 0.014), limb([-0.18, 1, -0.05], [-0.18, 0.9, -0.05], 0.012), limb([-0.18, 0.9, -0.05], [-0.25, 0.9, -0.05], 0.019)),
);
const holes = Array.from({ length: 5 }, (_, i) => at(0, cos((i / 5) * 2 * Math.PI) * 0.098, sin((i / 5) * 2 * Math.PI) * 0.098, drum(0.04, 0.1, 0.005)));
const reel = blend(0.012, carve(0.01, drum(0.168, 0.019, 0.01), union(...holes)), drum(0.028, 0.04, 0.01));

// The stones -----------------------------------------------------------------

/** A tall slab, worn at its edges and flat where the writing goes. */
const slab = (seed: number, width: number, height: number, lean: number): Field => {
  const [hx, hz] = [width / 2, 0.17];
  return (x, y, z) => {
    const narrow = 1 + 0.1 * (y / height - 0.4);
    const px = x * narrow;
    const crown = height - 0.3 * (px / hx) ** 2 - lean * (px / hx);
    const edge = smoothstep(hx * 0.98, hx * 0.72, abs(px)) * smoothstep(0.02, 0.3, crown - y);
    const face = smoothstep(0.08, 0.15, z) * edge;
    const rough = (0.05 * noise(x * 2.6 + seed * 7, y * 2.2, z * 3) + 0.018 * noise(x * 9, y * 8 + seed * 3, z * 9)) * (1 - face * 0.88);
    const qx = abs(px) - hx + 0.07;
    const qz = abs(z) - hz + 0.07;
    const qy = max(y - crown, -0.3 - y) + 0.07;
    return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - 0.07 + rough;
  };
};
export const STONES = [
  { width: 1.16, height: 2.5, lean: 0.12 },
  { width: 1.3, height: 3.1, lean: -0.05 },
  { width: 1.16, height: 2.3, lean: -0.14 },
];

export const parts: Part[] = [
  part("camel", camel, { min: [-0.22, 0.05, -0.47], max: [0.22, 1, 0.83] }, 0.0125, 5200),
  part("wheel", wheel, { min: [-0.07, -0.11, -0.11], max: [0.07, 0.11, 0.11] }, 0.008, 420, 0.03),
  part("key", key, { min: [-0.2, -0.16, -0.05], max: [0.2, 0.28, 0.05] }, 0.008, 900, 0.05),
  part("gate", gate, { min: [-0.63, -0.05, -0.12], max: [0.63, 1.54, 0.12] }, 0.02, 1500, 0.1),
  part("projector", projector, { min: [-0.36, -0.05, -0.48], max: [0.36, 1.46, 0.46] }, 0.0165, 3200, 0.14),
  part("reel", reel, { min: [-0.07, -0.19, -0.19], max: [0.07, 0.19, 0.19] }, 0.0085, 1500, 0.05),
  ...STONES.map(({ width, height, lean }, i) => part(`stone_${i}`, slab(i + 1, width, height, lean), { min: [-0.85, -0.3, -0.34], max: [0.85, height + 0.25, 0.34] }, 0.04, 1700, 0.25)),
];
