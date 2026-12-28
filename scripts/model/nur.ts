/**
 * Nur, the lantern bearer. An original character: a round little traveller in a felt coat,
 * a fox-fur hat and upturned boots, with a laptop in a saddlebag and a lantern on a crook.
 *
 * Units are metres in a toy's proportions. Nur stands on y = 0 and faces +Z.
 */
import type { Bounds, SculptOptions } from "./mesh.ts";
import {
  abs, at, atan2, blend, box, carve, clamp, cos, displace, ellipsoid, hypot, inflate, intersect,
  lathe, limb, max, min, mirror, mix, noise, sin, smoothstep, sphere, sqrt, torus, tube, turn, union,
  type Field,
} from "./sdf.ts";

export type Part = {
  name: string;
  parent?: string;
  /** Where the part turns, in the rest pose. */
  pivot: [number, number, number];
  field?: Field;
  options?: SculptOptions;
  extras?: Record<string, unknown>;
};

const around = (x: number, y: number, z: number, hx: number, hy = hx, hz = hx): Bounds => ({
  min: [x - hx, y - hy, z - hz],
  max: [x + hx, y + hy, z + hz],
});
const wrap = (y0: number, y1: number) => (x: number, y: number, z: number): [number, number] => [
  atan2(x, z) / (Math.PI * 2) + 0.5,
  (y - y0) / (y1 - y0),
];

/** The shape itself for the left side, or its mirror image for the right. */
const side = (f: Field, s: number): Field => (x, y, z) => f(x * s, y, z);

/** Reads a smooth curve through [y, value] stops. */
const curve = (stops: [number, number][]) => (y: number) => {
  if (y <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (y > stops[i][0]) continue;
    const p = stops[max(0, i - 2)][1];
    const [a, va] = stops[i - 1];
    const [b, vb] = stops[i];
    const n = stops[min(stops.length - 1, i + 1)][1];
    const t = (y - a) / (b - a);
    const [m0, m1] = [(vb - p) / 2, (n - va) / 2];
    const [t2, t3] = [t * t, t * t * t];
    return (2 * t3 - 3 * t2 + 1) * va + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * vb + (t3 - t2) * m1;
  }
  return stops[stops.length - 1][1];
};

// Head ---------------------------------------------------------------------

const EYE = { x: 0.128, y: 1.058 };

const skull = blend(
  0.07,
  at(0, 1.075, -0.005, ellipsoid(0.332, 0.298, 0.302)),
  mirror(at(0.14, 0.95, 0.125, ellipsoid(0.15, 0.12, 0.14))),
  at(0, 0.905, 0.13, ellipsoid(0.17, 0.115, 0.15)),
);
const socketed = carve(0.09, skull, mirror(at(EYE.x + 0.004, EYE.y + 0.03, 0.375, ellipsoid(0.085, 0.085, 0.075))));
const head = blend(
  0.028,
  socketed,
  at(0, 1.002, 0.3, ellipsoid(0.037, 0.031, 0.035)),
  at(0, 0.8, 0, limb([0, -0.04, 0], [0, 0.1, 0], 0.11, 0.12)),
);

/** How far forward a shape reaches at a given x and y. */
const front = (f: Field, x: number, y: number) => {
  let [outside, inside] = [0.6, 0];
  while (f(x, y, outside - 0.01) > 0 && outside > 0) outside -= 0.01;
  inside = outside - 0.01;
  for (let i = 0; i < 12; i++) {
    const middle = (outside + inside) / 2;
    if (f(x, y, middle) > 0) outside = middle;
    else inside = middle;
  }
  return outside;
};
const face = (x: number, y: number) => front(head, x, y);

const ring: Field = turn(-0.17, 0, 0, (x, y, z) => torus(0.315, 0.078)(x / 1.04, y / 1.05, z));
const furShape = blend(
  0.09,
  at(0, 1.25, -0.012, ring),
  mirror(at(0.338, 1.03, -0.01, turn(0, 0, 0.13, ellipsoid(0.066, 0.2, 0.125)))),
  at(0, 1.05, -0.26, ellipsoid(0.24, 0.17, 0.07)),
);
const fur = displace(furShape, (x, y, z) => noise(x * 13, y * 13, z * 13) * 0.009);

const crownBase = blend(
  0.09,
  at(0, 1.3, -0.01, ellipsoid(0.292, 0.31, 0.285)),
  limb([0, 1.5, -0.015], [-0.012, 1.655, -0.035], 0.085, 0.03),
);
const crown = intersect(
  0.02,
  displace(crownBase, (x, y, z) => {
    const puff = sqrt(abs(sin(atan2(x, z) * 3)) + 0.002);
    return -0.02 * puff * smoothstep(1.68, 1.5, y);
  }),
  (_x, y, z) => 1.245 + z * 0.15 - y,
);

/** A quill that sweeps back, with a soft vane on either side. */
const feather = (length: number, lean: number, sweep: number): Field => {
  const spine = (t: number) => [
    -0.012 + sin(lean) * length * t + 0.05 * lean * t * t,
    1.64 + cos(lean) * length * (t - 0.22 * t * t),
    -0.035 - sweep * t * t,
  ];
  const vane = tube(
    Array.from({ length: 12 }, (_, i) => spine(i / 11)),
    (t) => 0.004 + 0.036 * sqrt(max(0, sin(Math.PI * clamp(t * 1.02) ** 0.72))) * smoothstep(0.02, 0.3, t),
  );
  // Flatten the vane across the direction of the lean, so that it reads as a blade.
  return (x, y, z) => {
    const t = clamp((y - 1.64) / (length * 0.8));
    const c = spine(t);
    return max(vane(x, y, z), abs((z - c[2]) * 0.9 + (x - c[0]) * 0.12) - 0.0065);
  };
};
const plume = union(feather(0.25, -0.16, 0.13), feather(0.17, 0.42, 0.07));

const smile = tube(
  Array.from({ length: 13 }, (_, i) => {
    const t = (i / 12) * 2 - 1;
    const [x, y] = [t * 0.07, 0.914 + t * t * 0.03];
    return [x, y, face(x, y) + 0.002];
  }),
  (t) => mix(0.0062, 0.0095, sin(t * Math.PI)),
);
const laugh = intersect(
  0.008,
  at(0, 0.944, face(0, 0.92) - 0.012, ellipsoid(0.074, 0.072, 0.03)),
  (_x, y) => y - 0.946,
);
const tongue = at(0, 0.89, face(0, 0.9) + 0.004, ellipsoid(0.04, 0.019, 0.016));

const brow = (thick: number): Field => {
  const points = Array.from({ length: 9 }, (_, i) => {
    const t = (i / 8) * 2 - 1;
    const [x, y] = [EYE.x + t * 0.05, EYE.y + 0.112 - t * t * 0.014 + t * -0.005];
    return [x, y, face(x, y) + 0.004];
  });
  return tube(points, (t) => thick * mix(0.62, 1, sin(clamp(t * 0.85 + 0.12) * Math.PI)));
};

const eyeZ = face(EYE.x, EYE.y);
const eye = at(EYE.x, EYE.y, eyeZ - 0.004, turn(-0.04, -0.3, 0, ellipsoid(0.054, 0.076, 0.026)));
/** Both eyes catch the same light, so the highlights are not mirrored. */
const glints = (s: number) => {
  const surface = side(eye, s);
  const spot = (dx: number, dy: number, rx: number, ry: number) => {
    const [x, y] = [s * EYE.x + dx, EYE.y + dy];
    return at(x, y, front(surface, x, y) - 0.001, turn(-dy * 9, dx * 9 - s * 0.3, 0, ellipsoid(rx, ry, 0.0045)));
  };
  return union(spot(-0.017, 0.03, 0.0155, 0.0195), spot(0.019, -0.032, 0.0075, 0.009));
};

const beardShape = blend(
  0.07,
  mirror(at(0.2, 0.965, 0.13, ellipsoid(0.08, 0.11, 0.1))),
  at(0, 0.85, 0.19, ellipsoid(0.2, 0.09, 0.1)),
  limb([0, 0.83, 0.245], [0, 0.66, 0.31], 0.135, 0.095),
  limb([0, 0.66, 0.31], [0.012, 0.49, 0.33], 0.095, 0.018),
);
const beard = carve(
  0.03,
  displace(beardShape, (x, y) => 0.0055 * sin(x * 74 + sin(y * 24) * 1.6) * smoothstep(0.99, 0.86, y)),
  at(0, 0.93, 0.37, ellipsoid(0.125, 0.036, 0.1)),
);
const moustache = mirror(tube(
  Array.from({ length: 8 }, (_, i) => {
    const t = i / 7;
    const [x, y] = [0.012 + t * 0.135, 0.962 - t * t * 0.08];
    return [x, y, face(x, y) + 0.018 - t * 0.004];
  }),
  (t) => mix(0.031, 0.008, t * t),
));

// Body ---------------------------------------------------------------------

const COAT_R = curve([
  [0.24, 0.352], [0.3, 0.335], [0.4, 0.292], [0.5, 0.257], [0.58, 0.243], [0.66, 0.236], [0.73, 0.215], [0.79, 0.165], [0.83, 0.12],
]);
const folds = (y: number, a: number) =>
  smoothstep(0.54, 0.26, y) * (0.014 * cos(a * 8 + 0.4) + 0.006 * cos(a * 5 + 2.1));
const coatOuter = lathe((y, a) => COAT_R(y) + folds(y, a), 0.24, 0.82, 0.018);
const coatInner = lathe((y, a) => COAT_R(y) - 0.034 + folds(y, a), 0.1, 0.42, 0.03);
const slit: Field = (x, y, z) => {
  const width = 0.012 + smoothstep(0.47, 0.24, y) * 0.062;
  return max(abs(x - 0.004) - width, y - 0.44, 0.1 - z);
};
const placket = (x: number, y: number, z: number) => {
  if (z < 0) return 0;
  const open = 0.012 + smoothstep(0.47, 0.24, y) * 0.062;
  return smoothstep(0.052, 0.044, abs(abs(x - 0.004) - open - (y < 0.47 ? 0.022 : 0)));
};
const coatSmooth = carve(0.012, carve(0.012, coatOuter, coatInner), slit);
const coat = displace(coatSmooth, (x, y, z) => {
  const hem = smoothstep(0.302, 0.294, y);
  return -0.0075 * max(hem, placket(x, y, z));
});
const collar = carve(
  0.012,
  at(0, 0.812, -0.004, turn(-0.1, 0, 0, (x, y, z) => {
    const r = hypot(x, z) - 0.148;
    return hypot(max(abs(r) - 0.012, 0), max(abs(y) - 0.03, 0)) - 0.017;
  })),
  (x, y, z) => max(abs(x) - 0.03 - max(0, y - 0.79) * 0.9, -z),
);

const sash = displace(
  carve(0.004, lathe((y, a) => COAT_R(y) + 0.017 + 0.004 * cos((y - 0.545) * 190 + sin(a * 2)), 0.505, 0.587, 0.014), inflate(coatOuter, -0.012)),
  () => 0,
);
const tail = (dx: number, length: number): Field => {
  const [x0, z0] = [-0.118, 0.236];
  return (x, y, z) => {
    const t = clamp((0.55 - y) / length);
    const cx = x0 + dx * t;
    const cz = z0 + t * 0.075 + sin(t * 5) * 0.006;
    return box(0.027 + t * 0.012, length / 2, 0.009, 0.008)(x - cx, y - (0.55 - length / 2), z - cz) * 0.8;
  };
};
const knot = blend(0.02, at(-0.118, 0.548, 0.245, ellipsoid(0.042, 0.036, 0.03)), tail(-0.045, 0.2), tail(0.03, 0.165));

const strapPlane: Field = (x, y, z) => abs(x * 0.62 + (y - 0.655) * 0.785 + z * 0.02) - 0.021;
const strap = carve(
  0.004,
  intersect(0.008, lathe((y, a) => COAT_R(y) + folds(y, a) + 0.013, 0.42, 0.815, 0.012), strapPlane),
  inflate(coatOuter, -0.008),
);

const bagShape = blend(0.03, at(0, 0.585, -0.29, box(0.172, 0.135, 0.075, 0.055)), at(0, 0.5, -0.305, ellipsoid(0.17, 0.07, 0.085)));
const flap = intersect(
  0.01,
  inflate(bagShape, 0.012),
  (x, y, z) => max(0.555 + 0.42 * x * x * 6 * 0.5 - y, z + 0.235),
);
const bag = blend(0.006, bagShape, flap);
const laptop = at(0.012, 0.752, -0.292, turn(0.07, 0, -0.07, box(0.132, 0.092, 0.009, 0.008)));

const SHOULDER: [number, number, number] = [0.205, 0.722, 0];
const upperArm = limb([0, 0.005, 0], [0, -0.155, 0], 0.088, 0.084);
const sleeveBase = lathe((y, a) => mix(0.108, 0.082, smoothstep(-0.17, 0.02, y)) + 0.004 * cos(a * 5) * smoothstep(-0.02, -0.14, y), -0.165, 0.0, 0.016);
const foreArm = displace(
  carve(0.012, blend(0.03, sleeveBase, sphere(0.082)), at(0, -0.178, 0, ellipsoid(0.083, 0.055, 0.083))),
  (_x, y) => -0.007 * smoothstep(-0.112, -0.12, y),
);
const fist = blend(
  0.016,
  at(0, -0.052, 0, ellipsoid(0.05, 0.05, 0.052)),
  ...[-0.034, -0.0115, 0.0115, 0.034].map((z) => limb([0.028, -0.088, z], [-0.03, -0.082, z * 0.96], 0.019, 0.018)),
  limb([0.044, -0.036, 0.034], [0.03, -0.088, 0.05], 0.02, 0.0165),
  limb([0, 0, 0], [0, -0.04, 0], 0.036, 0.042),
);
const palm = blend(
  0.018,
  at(0, -0.05, 0, ellipsoid(0.036, 0.05, 0.05)),
  ...[-0.034, -0.0115, 0.0115, 0.034].map((z, i) =>
    limb([0, -0.075, z], [0.004, -0.122 - [0, 0.009, 0.009, 0.0][i], z * 1.2], 0.0185, 0.0165)),
  limb([0, -0.035, 0.036], [0.008, -0.07, 0.078], 0.02, 0.0165),
  limb([0, 0, 0], [0, -0.04, 0], 0.035, 0.04),
);

const LEG: [number, number, number] = [0.108, 0.36, 0];
const trouser = limb([0, 0.02, 0], [0, -0.17, 0.0], 0.09, 0.086);
const bootShape = blend(
  0.05,
  limb([0, -0.165, -0.004], [0, -0.26, -0.008], 0.091, 0.082),
  at(0, -0.29, 0.03, ellipsoid(0.084, 0.07, 0.125)),
  at(0.003, -0.292, 0.095, ellipsoid(0.078, 0.058, 0.082)),
  limb([0, -0.285, 0.15], [0, -0.232, 0.222], 0.04, 0.014),
);
const boot = displace(
  intersect(0.014, bootShape, (_x, y) => -0.345 - y),
  (_x, y) => -0.008 * smoothstep(-0.2, -0.192, y),
);
const bootCut = carve(0.01, boot, (_x, y) => -0.108 - y);
const sole = intersect(
  0.008,
  inflate((x, y, z) => bootShape(x, min(max(y, -0.31), -0.29), z), 0.009),
  (_x, y) => abs(y + 0.342) - 0.018,
);

// Lantern ------------------------------------------------------------------

/** Samples a smooth line through a few points. */
const spline = (points: number[][], samples: number) =>
  Array.from({ length: samples + 1 }, (_, i) => {
    const at = (i / samples) * (points.length - 1);
    const k = min(points.length - 2, Math.floor(at));
    const t = at - k;
    const [p0, p1, p2, p3] = [points[max(0, k - 1)], points[k], points[k + 1], points[min(points.length - 1, k + 2)]];
    return p1.map((_, a) =>
      0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t));
  });
const crookPoints = spline([
  [0, -0.8, 0], [0.006, -0.45, 0.004], [-0.004, -0.1, -0.003], [0.004, 0.25, -0.003], [0, 0.6, 0],
  [0, 0.76, 0.032], [0, 0.815, 0.12], [0, 0.755, 0.2], [0, 0.692, 0.176],
], 44);
export const HOOK: [number, number, number] = [0, 0.728, 0.2];
const staff = displace(
  tube(crookPoints, (t) => mix(0.0205, 0.0145, smoothstep(0.1, 0.95, t))),
  (x, y, z) => 0.0022 * noise(x * 40, y * 16, z * 40),
);
/** Repeats a shape n times around the Y axis. */
const spin = (n: number, f: Field): Field => (x, y, z) => {
  const step = (Math.PI * 2) / n;
  const a = atan2(x, z);
  const b = a - step * Math.round(a / step);
  const r = hypot(x, z);
  return f(r * sin(b), y, r * cos(b));
};
const ribs = spin(6, tube(
  Array.from({ length: 11 }, (_, i) => {
    const t = i / 10;
    return [0, -0.075 - t * 0.165, 0.034 + 0.062 * sin(Math.PI * (0.14 + t * 0.8))];
  }),
  () => 0.0068,
));
const cage = union(
  at(0, -0.018, 0, turn(Math.PI / 2, 0, 0, torus(0.018, 0.0052))),
  blend(0.012, at(0, -0.072, 0, ellipsoid(0.066, 0.024, 0.066)), at(0, -0.046, 0, ellipsoid(0.022, 0.02, 0.022))),
  at(0, -0.082, 0, torus(0.062, 0.008)),
  ribs,
  at(0, -0.158, 0, torus(0.0965, 0.0055)),
  blend(0.01, at(0, -0.248, 0, ellipsoid(0.056, 0.018, 0.056)), at(0, -0.238, 0, torus(0.05, 0.009))),
  at(0, -0.27, 0, sphere(0.013)),
);
const glass = at(0, -0.16, 0, ellipsoid(0.08, 0.079, 0.08));

// Assembly -----------------------------------------------------------------

const headAll = union(head, fur, crown, collar);
const bodyAll = union(coat, sash, knot, bag, collar, strap, at(0, 0.95, 0, sphere(0.2)));
const warm: [number, number, number] = [0.62, 0.3, 0.24];

/** Paints a soft spot of colour on the skin. */
const blush = (x: number, y: number, z: number): [number, number, number] => {
  const cheek = smoothstep(0.1, 0.02, hypot(abs(x) - 0.215, (y - 0.955) * 1.15, (z - 0.21) * 0.7));
  const nose = smoothstep(0.06, 0.01, hypot(x, y - 1.002, z - 0.33)) * 0.6;
  const k = max(cheek, nose);
  return [1, 1 - 0.34 * k, 1 - 0.36 * k];
};

export const parts: Part[] = [
  { name: "hips", pivot: [0, 0.4, 0] },
  { name: "chest", parent: "hips", pivot: [0, 0.42, 0] },
  { name: "neck", parent: "chest", pivot: [0, 0.82, 0] },

  { name: "skin_head", parent: "neck", pivot: [0, 0.82, 0], field: head,
    options: { bounds: around(0, 1.06, 0.02, 0.38, 0.36, 0.38), cell: 0.0082, triangles: 5200, shade: headAll, crease: warm, tint: blush } },
  { name: "eye_L", parent: "neck", pivot: [EYE.x, EYE.y, eyeZ], field: eye,
    options: { bounds: around(EYE.x, EYE.y, eyeZ, 0.08), cell: 0.0032, triangles: 700, crease: [1, 1, 1] } },
  { name: "eye_R", parent: "neck", pivot: [-EYE.x, EYE.y, eyeZ], field: side(eye, -1),
    options: { bounds: around(-EYE.x, EYE.y, eyeZ, 0.08), cell: 0.0032, triangles: 700, crease: [1, 1, 1] } },
  { name: "glint_L", parent: "eye_L", pivot: [EYE.x, EYE.y, eyeZ], field: glints(1),
    options: { bounds: around(EYE.x, EYE.y, eyeZ, 0.06), cell: 0.0018, triangles: 260, crease: [1, 1, 1] } },
  { name: "glint_R", parent: "eye_R", pivot: [-EYE.x, EYE.y, eyeZ],
    field: glints(-1),
    options: { bounds: around(-EYE.x, EYE.y, eyeZ, 0.06), cell: 0.0018, triangles: 260, crease: [1, 1, 1] } },
  ...[1, -1].map((s): Part => ({
    name: s > 0 ? "brow_L" : "brow_R", parent: "neck", pivot: [s * EYE.x, EYE.y + 0.1, face(EYE.x, EYE.y + 0.1)],
    field: side(brow(0.0165), s),
    options: { bounds: around(s * EYE.x, EYE.y + 0.1, 0.27, 0.09), cell: 0.0036, triangles: 420, crease: [1, 1, 1] },
  })),
  { name: "mouth_smile", parent: "neck", pivot: [0, 0.92, face(0, 0.92)], field: smile,
    options: { bounds: around(0, 0.92, face(0, 0.92), 0.09, 0.05, 0.05), cell: 0.0026, triangles: 420, crease: [1, 1, 1] } },
  { name: "mouth_laugh", parent: "neck", pivot: [0, 0.94, face(0, 0.94)], field: laugh,
    options: { bounds: around(0, 0.91, face(0, 0.91), 0.09, 0.07, 0.06), cell: 0.0032, triangles: 420, crease: [1, 1, 1] } },
  { name: "tongue", parent: "mouth_laugh", pivot: [0, 0.94, face(0, 0.94)], field: tongue,
    options: { bounds: around(0, 0.89, face(0, 0.9), 0.06, 0.04, 0.05), cell: 0.0032, triangles: 200, crease: [1, 1, 1] } },

  { name: "fur_hat", parent: "neck", pivot: [0, 0.82, 0], field: fur,
    options: { bounds: around(0, 1.1, 0, 0.46, 0.34, 0.44), cell: 0.0115, triangles: 3000, shade: headAll, shadeReach: 0.16, uv: wrap(0.8, 1.36) } },
  { name: "felt_crown", parent: "neck", pivot: [0, 0.82, 0], field: crown,
    options: { bounds: around(0, 1.42, 0, 0.36, 0.29, 0.36), cell: 0.0078, triangles: 4200, shade: union(crown, fur), uv: wrap(1.18, 1.7) } },
  { name: "plume", parent: "neck", pivot: [-0.012, 1.66, -0.035], field: plume,
    options: { bounds: around(0, 1.75, -0.08, 0.16, 0.15, 0.15), cell: 0.0045, triangles: 1300, crease: [0.75, 0.68, 0.62], uv: (x, y, z) => [x * 4 + 0.5, hypot(x + 0.012, y - 1.64, z + 0.035) / 0.27] } },
  { name: "fur_beard", parent: "neck", pivot: [0, 0.9, 0.2], field: beard,
    options: { bounds: around(0, 0.76, 0.2, 0.32, 0.34, 0.24), cell: 0.0085, triangles: 3000, shade: union(beard, head), uv: wrap(0.45, 1.08) } },
  { name: "fur_moustache", parent: "neck", pivot: [0, 0.96, 0.3], field: moustache,
    options: { bounds: around(0, 0.93, 0.28, 0.2, 0.1, 0.14), cell: 0.0045, triangles: 900, uv: wrap(0.85, 1.05) } },
  ...[1, -1].map((s): Part => ({
    name: s > 0 ? "browElder_L" : "browElder_R", parent: "neck", pivot: [s * EYE.x, EYE.y + 0.1, face(EYE.x, EYE.y + 0.1)],
    field: side(blend(0.01, brow(0.024), limb([EYE.x + 0.05, EYE.y + 0.083, face(EYE.x + 0.05, EYE.y + 0.083) + 0.012], [EYE.x + 0.088, EYE.y + 0.048, face(EYE.x + 0.088, EYE.y + 0.048) + 0.016], 0.018, 0.006)), s),
    options: { bounds: around(s * EYE.x, EYE.y + 0.09, 0.27, 0.12), cell: 0.0042, triangles: 420, crease: [1, 1, 1] },
  })),
  ...[1, -1].map((s): Part => ({
    name: s > 0 ? "lid_L" : "lid_R", parent: "neck", pivot: [s * EYE.x, EYE.y, eyeZ],
    field: side(tube(Array.from({ length: 9 }, (_, i) => {
      const t = (i / 8) * 2 - 1;
      const [x, y] = [EYE.x + t * 0.05, EYE.y - 0.012 + t * t * 0.022];
      return [x, y, face(x, y) + 0.002];
    }), (t) => mix(0.0055, 0.0085, sin(t * Math.PI))), s),
    options: { bounds: around(s * EYE.x, EYE.y, eyeZ, 0.08), cell: 0.0026, triangles: 300, crease: [1, 1, 1] },
  })),

  { name: "felt_coat", parent: "chest", pivot: [0, 0.42, 0], field: coat,
    options: { bounds: around(0, 0.53, 0, 0.42, 0.33, 0.42), cell: 0.0078, triangles: 9000, shade: bodyAll, shadeReach: 0.15, uv: wrap(0.22, 0.84) } },
  { name: "cloth_collar", parent: "chest", pivot: [0, 0.42, 0], field: collar,
    options: { bounds: around(0, 0.81, 0, 0.21, 0.09, 0.21), cell: 0.0058, triangles: 1300, shade: union(collar, head, coat) } },
  { name: "cloth_sash", parent: "chest", pivot: [0, 0.42, 0], field: sash,
    options: { bounds: around(0, 0.546, 0, 0.3, 0.07, 0.3), cell: 0.0068, triangles: 2200, shade: bodyAll } },
  { name: "cloth_knot", parent: "chest", pivot: [-0.118, 0.548, 0.24], field: knot,
    options: { bounds: around(-0.12, 0.46, 0.27, 0.12, 0.14, 0.1), cell: 0.0048, triangles: 1100, shade: bodyAll } },
  { name: "leather_strap", parent: "chest", pivot: [0, 0.42, 0], field: strap,
    options: { bounds: around(0, 0.63, 0, 0.32, 0.23, 0.32), cell: 0.0062, triangles: 1400, shade: bodyAll } },
  { name: "bag", parent: "chest", pivot: [0, 0.6, -0.25], field: bag,
    options: { bounds: around(0, 0.585, -0.29, 0.23, 0.2, 0.14), cell: 0.0075, triangles: 2600, shade: bodyAll,
      uv: (x, y) => [0.5 - x / 0.42, (y - 0.4) / 0.36] } },
  { name: "metal_laptop", parent: "bag", pivot: [0, 0.6, -0.25], field: laptop,
    options: { bounds: around(0.012, 0.752, -0.292, 0.17, 0.13, 0.06), cell: 0.0052, triangles: 700, shade: union(laptop, bag),
      uv: (x, y) => [0.5 - (x - 0.012) / 0.28, (y - 0.655) / 0.2] } },

  ...[1, -1].flatMap((s): Part[] => {
    const S = s > 0 ? "L" : "R";
    const elbow: [number, number, number] = [s * SHOULDER[0], SHOULDER[1] - 0.158, 0];
    const wrist: [number, number, number] = [elbow[0], elbow[1] - 0.142, 0];
    return [
      { name: `arm_${S}`, parent: "chest", pivot: [s * SHOULDER[0], SHOULDER[1], 0] },
      { name: `felt_upper_${S}`, parent: `arm_${S}`, pivot: [s * SHOULDER[0], SHOULDER[1], 0],
        field: at(s * SHOULDER[0], SHOULDER[1], 0, upperArm),
        options: { bounds: around(s * SHOULDER[0], SHOULDER[1] - 0.08, 0, 0.11, 0.19, 0.11), cell: 0.0088, triangles: 700 } },
      { name: `forearm_${S}`, parent: `arm_${S}`, pivot: elbow },
      { name: `felt_sleeve_${S}`, parent: `forearm_${S}`, pivot: elbow,
        field: at(...elbow, foreArm),
        options: { bounds: around(elbow[0], elbow[1] - 0.05, 0, 0.14, 0.16, 0.14), cell: 0.0072, triangles: 2200,
          uv: (x, y, z) => [atan2(x - elbow[0], z) / (Math.PI * 2) + 0.5, (y - elbow[1] + 0.18) / 0.28] } },
      { name: `hand_${S}`, parent: `forearm_${S}`, pivot: wrist },
      { name: `skin_hand_${S}`, parent: `hand_${S}`, pivot: wrist,
        field: at(...wrist, side(s > 0 ? palm : fist, s)),
        options: { bounds: around(wrist[0], wrist[1] - 0.06, 0, 0.09, 0.12, 0.11), cell: 0.0052, triangles: 1700, crease: warm, shadeReach: 0.05 } },
    ];
  }),

  ...[1, -1].flatMap((s): Part[] => {
    const S = s > 0 ? "L" : "R";
    const hip: [number, number, number] = [s * LEG[0], LEG[1], 0];
    return [
      { name: `leg_${S}`, parent: "hips", pivot: hip },
      { name: `cloth_leg_${S}`, parent: `leg_${S}`, pivot: hip, field: at(...hip, trouser),
        options: { bounds: around(hip[0], hip[1] - 0.07, 0, 0.12, 0.2, 0.12), cell: 0.011, triangles: 420, shade: coat } },
      { name: `foot_${S}`, parent: `leg_${S}`, pivot: [hip[0], hip[1] - 0.26, 0] },
      { name: `leather_boot_${S}`, parent: `foot_${S}`, pivot: [hip[0], hip[1] - 0.26, 0], field: at(...hip, bootCut),
        options: { bounds: around(hip[0], 0.13, 0.05, 0.13, 0.16, 0.2), cell: 0.0072, triangles: 2100, shadeReach: 0.07,
          tint: (_x, y) => (y > 0.166 ? [0.86, 0.5, 0.16] : [0.2, 0.085, 0.05]) } },
      { name: `sole_${S}`, parent: `foot_${S}`, pivot: [hip[0], hip[1] - 0.26, 0], field: at(...hip, sole),
        options: { bounds: around(hip[0], 0.02, 0.06, 0.13, 0.05, 0.22), cell: 0.0072, triangles: 800 } },
    ];
  }),

  // The staff and lantern are kept at their own origin and placed in the hand at run time.
  { name: "staff", pivot: [0, 0, 0] },
  { name: "wood_staff", parent: "staff", pivot: [0, 0, 0], field: staff,
    options: { bounds: { min: [-0.05, -0.84, -0.05], max: [0.05, 0.86, 0.26] }, cell: 0.0068, triangles: 2200, crease: [0.6, 0.5, 0.45] } },
  { name: "lantern", parent: "staff", pivot: HOOK },
  { name: "brass_cage", parent: "lantern", pivot: HOOK, field: at(...HOOK, cage),
    options: { bounds: around(HOOK[0], HOOK[1] - 0.14, HOOK[2], 0.12, 0.16, 0.12), cell: 0.0036, triangles: 4200, crease: [0.55, 0.45, 0.4], shadeReach: 0.03 } },
  { name: "glass", parent: "lantern", pivot: HOOK, field: at(...HOOK, glass),
    options: { bounds: around(HOOK[0], HOOK[1] - 0.16, HOOK[2], 0.1), cell: 0.0068, triangles: 700, crease: [1, 1, 1] } },
];
