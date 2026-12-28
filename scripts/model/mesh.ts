import { MeshoptSimplifier } from "meshoptimizer";
import type { Field } from "./sdf.ts";
import { clamp } from "./sdf.ts";

export type Bounds = { min: number[]; max: number[] };
export type Mesh = {
  position: Float32Array;
  normal: Float32Array;
  color: Float32Array;
  uv?: Float32Array;
  index: Uint32Array;
};

const { hypot, max, min } = Math;

/** Naive surface nets: one vertex for each grid cell that the surface crosses. */
function surfaceNets(f: Field, { min: lo, max: hi }: Bounds, cell: number) {
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1;
  const ny = Math.ceil((hi[1] - lo[1]) / cell) + 1;
  const nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
  const values = new Float32Array(nx * ny * nz);
  for (let k = 0, i = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let l = 0; l < nx; l++, i++)
        values[i] = f(lo[0] + l * cell, lo[1] + j * cell, lo[2] + k * cell);

  const ids = new Int32Array(nx * ny * nz).fill(-1);
  const positions: number[] = [];
  const indices: number[] = [];
  const sy = nx;
  const sz = nx * ny;
  const corner = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1];
  const edges = [0, 1, 0, 2, 0, 4, 1, 3, 1, 5, 2, 3, 2, 6, 3, 7, 4, 5, 4, 6, 5, 7, 6, 7];

  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let l = 0; l < nx - 1; l++) {
        const o = l + j * sy + k * sz;
        let mask = 0;
        for (let c = 0; c < 8; c++) if (values[o + corner[c]] < 0) mask |= 1 << c;
        if (mask === 0 || mask === 255) continue;
        let [x, y, z, n] = [0, 0, 0, 0];
        for (let e = 0; e < 24; e += 2) {
          const [a, b] = [edges[e], edges[e + 1]];
          if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
          const [va, vb] = [values[o + corner[a]], values[o + corner[b]]];
          const t = va / (va - vb);
          x += (a & 1) + ((b & 1) - (a & 1)) * t;
          y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          z += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
          n++;
        }
        ids[o] = positions.length / 3;
        positions.push(lo[0] + (l + x / n) * cell, lo[1] + (j + y / n) * cell, lo[2] + (k + z / n) * cell);
      }

  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) indices.push(a, c, b, a, d, c);
    else indices.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let l = 1; l < nx - 1; l++) {
        const o = l + j * sy + k * sz;
        const inside = values[o] < 0;
        if (inside !== values[o + 1] < 0) quad(ids[o - sy - sz], ids[o - sz], ids[o], ids[o - sy], !inside);
        if (inside !== values[o + sy] < 0) quad(ids[o - 1 - sz], ids[o - 1], ids[o], ids[o - sz], !inside);
        if (inside !== values[o + sz] < 0) quad(ids[o - 1 - sy], ids[o - sy], ids[o], ids[o - 1], !inside);
      }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

const gradient = (f: Field, x: number, y: number, z: number, h: number) => {
  const gx = f(x + h, y, z) - f(x - h, y, z);
  const gy = f(x, y + h, z) - f(x, y - h, z);
  const gz = f(x, y, z + h) - f(x, y, z - h);
  const l = hypot(gx, gy, gz) || 1;
  return [gx / l, gy / l, gz / l];
};

/** How open the sky is above a point, from 0 (hidden) to 1 (clear). */
const openness = (f: Field, p: number[], n: number[], reach: number) => {
  let occluded = 0;
  let weight = 0;
  for (let i = 1; i <= 6; i++) {
    const h = (reach * i) / 6;
    const w = 1 / i;
    occluded += w * clamp((h - f(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h)) / h);
    weight += w;
  }
  return 1 - occluded / weight;
};

export type SculptOptions = {
  bounds: Bounds;
  cell: number;
  triangles: number;
  /** The shapes that can cast shade on this one. Defaults to the shape itself. */
  shade?: Field;
  shadeReach?: number;
  /** Colour in creases. White means no shading. */
  crease?: [number, number, number];
  tint?: (x: number, y: number, z: number) => [number, number, number];
  uv?: (x: number, y: number, z: number) => [number, number];
};

/** Turns a field into a light mesh with exact normals, baked shading and optional UVs. */
export async function sculpt(f: Field, o: SculptOptions): Promise<Mesh> {
  await MeshoptSimplifier.ready;
  const net = surfaceNets(f, o.bounds, o.cell);
  const ratio = (o.triangles * 3) / net.indices.length;
  let indices = net.indices;
  if (ratio < 1) {
    const target = Math.floor(o.triangles) * 3;
    [indices] = MeshoptSimplifier.simplify(net.indices, net.positions, 3, target, 0.02, []) as [Uint32Array<ArrayBuffer>, number];
  }

  // Keep the vertices still in use, and pull each one exactly onto the surface.
  const remap = new Map<number, number>();
  const pos: number[] = [];
  const index: number[] = [];
  for (const i of indices) {
    let id = remap.get(i);
    if (id === undefined) {
      let [x, y, z] = [net.positions[i * 3], net.positions[i * 3 + 1], net.positions[i * 3 + 2]];
      for (let s = 0; s < 3; s++) {
        const d = clamp(f(x, y, z), -o.cell, o.cell);
        const [gx, gy, gz] = gradient(f, x, y, z, o.cell * 0.3);
        x -= gx * d * 0.8;
        y -= gy * d * 0.8;
        z -= gz * d * 0.8;
      }
      id = pos.length / 3;
      pos.push(x, y, z);
      remap.set(i, id);
    }
    index.push(id);
  }

  const count = pos.length / 3;
  const normal: number[] = [];
  const color: number[] = [];
  const uv: number[] = [];
  const shade = o.shade ?? f;
  const crease = o.crease ?? [0.42, 0.36, 0.42];
  for (let i = 0; i < count; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const n = gradient(f, p[0], p[1], p[2], o.cell * 0.6);
    normal.push(...n);
    const open = openness(shade, p, n, o.shadeReach ?? 0.12);
    const tint = o.tint?.(p[0], p[1], p[2]) ?? [1, 1, 1];
    for (let c = 0; c < 3; c++) color.push(tint[c] * (crease[c] + (1 - crease[c]) * min(1, open * 1.15)));
    if (o.uv) uv.push(...o.uv(p[0], p[1], p[2]));
  }

  // A UV seam needs its own vertices, or one strip of triangles would smear across the texture.
  if (o.uv) {
    const twin = new Map<number, number>();
    for (let t = 0; t < index.length; t += 3) {
      const us = [0, 1, 2].map((c) => uv[index[t + c] * 2]);
      if (max(...us) - min(...us) < 0.5) continue;
      for (let c = 0; c < 3; c++) {
        const v = index[t + c];
        if (uv[v * 2] >= 0.5) continue;
        let id = twin.get(v);
        if (id === undefined) {
          id = pos.length / 3;
          for (const list of [pos, normal, color]) list.push(list[v * 3], list[v * 3 + 1], list[v * 3 + 2]);
          uv.push(uv[v * 2] + 1, uv[v * 2 + 1]);
          twin.set(v, id);
        }
        index[t + c] = id;
      }
    }
  }

  return {
    position: new Float32Array(pos),
    normal: new Float32Array(normal),
    color: new Float32Array(color),
    uv: o.uv ? new Float32Array(uv) : undefined,
    index: new Uint32Array(index),
  };
}
