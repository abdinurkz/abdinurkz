import { ClampToEdgeWrapping, DataTexture, HalfFloatType, LinearFilter, RedFormat, DataUtils, Vector3 } from "three";
import { clamp, fbm, noise, smoothstep } from "./math";

/**
 * The shape of the steppe. The road starts at the name, runs towards -Z past the beacons and the yurt,
 * and climbs a hill at the far end, from which the whole way back can be seen.
 */
export type Layout = {
  /** Metres along the road at which each beacon stands. */
  beacons: number[];
  yurt: number;
  /** The top of the last hill. */
  summit: number;
};

export const YURT_RADIUS = 5;
/** How far the name stands from the middle of the road. */
export const SIGN_GAP = 1.9;
const FIRST = 25;
const GAP = 21;

export function layoutFor(fires: number): Layout {
  const beacons = Array.from({ length: fires }, (_, i) => FIRST + i * GAP);
  const yurt = FIRST + fires * GAP + 6;
  return { beacons, yurt, summit: yurt + 46 };
}

/** The land, sampled by the hero, the camera, the props and, through a texture, the grass. */
export class Land {
  readonly bounds: { x0: number; x1: number; z0: number; z1: number };

  constructor(readonly layout: Layout) {
    this.bounds = { x0: -80, x1: 80, z0: -(layout.summit + 70), z1: 50 };
  }

  /** Sideways position of the road at a given distance. */
  roadX(s: number) {
    const start = smoothstep(7, 28, s);
    const arrive = 1 - smoothstep(this.layout.yurt - 22, this.layout.yurt - 7, s) * (1 - smoothstep(this.layout.yurt + 7, this.layout.yurt + 24, s));
    return (Math.sin(s * 0.071) * 4.6 + Math.sin(s * 0.031 + 1.4) * 4.2 - 4.1) * start * arrive;
  }

  road(s: number, out = new Vector3()) {
    const x = this.roadX(s);
    const z = -s;
    return out.set(x, this.height(x, z), z);
  }

  /** The direction of travel, as a turn around the Y axis. */
  heading(s: number) {
    const dx = this.roadX(s + 0.4) - this.roadX(s - 0.4);
    return Math.atan2(dx, -0.8);
  }

  /** `road` is where the road runs at this Z, for loops that already know it. */
  height(x: number, z: number, road = this.roadX(-z)) {
    const s = -z;
    const off = Math.abs(x - road);
    const { yurt, summit } = this.layout;
    let h = fbm(x * 0.021 + 3.1, z * 0.021, 3) * 4.4 + noise(x * 0.12, z * 0.12) * 0.22;
    // A wide valley keeps the road level and lets the land rise on both sides.
    h *= smoothstep(1.5, 26, off);
    h += smoothstep(14, 62, off) * 3.6;
    h += noise(s * 0.05, 4.2) * 0.5 * smoothstep(8, 20, s);
    // Level ground for the name, which stands on the left of the road, and for the yurt.
    h *= smoothstep(5, 19, Math.hypot(Math.max(0, x - 3, -21 - x), s * 0.8));
    h *= smoothstep(YURT_RADIUS + 1.5, YURT_RADIUS + 12, Math.hypot(x, s - yurt));
    // The last hill.
    const climb = Math.hypot(x * 0.62, Math.max(0, summit - s) * 1, Math.max(0, s - summit) * 0.8);
    h += 9.5 * Math.exp(-(climb * climb) / 620);
    // The worn track.
    h -= (1 - smoothstep(0.35, 1.15, off)) * 0.05;
    return h;
  }

  /** Heights for the shaders, over the bounds of the land. */
  heightTexture(w: number, h: number) {
    const { x0, x1, z0, z1 } = this.bounds;
    const data = new Uint16Array(w * h);
    for (let j = 0; j < h; j++) {
      const z = z0 + ((j + 0.5) / h) * (z1 - z0);
      const road = this.roadX(-z);
      for (let i = 0; i < w; i++) data[j * w + i] = DataUtils.toHalfFloat(this.height(x0 + ((i + 0.5) / w) * (x1 - x0), z, road));
    }
    const texture = new DataTexture(data, w, h, RedFormat, HalfFloatType);
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
    texture.needsUpdate = true;
    return texture;
  }

  /** The road's sideways position for the shaders, by distance along Z. */
  roadTexture(size: number) {
    const { z0, z1 } = this.bounds;
    const data = new Uint16Array(size);
    for (let i = 0; i < size; i++) data[i] = DataUtils.toHalfFloat(this.roadX(-(z0 + ((i + 0.5) / size) * (z1 - z0))));
    const texture = new DataTexture(data, size, 1, RedFormat, HalfFloatType);
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  /** How far a point lies inside the mapped land, for fading things out at its edge. */
  inside(x: number, z: number) {
    const { x0, x1, z0, z1 } = this.bounds;
    return clamp(Math.min(x - x0, x1 - x, z - z0, z1 - z) / 12);
  }
}
