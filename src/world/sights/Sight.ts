import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3, Vector4 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { Atmosphere } from "../atmosphere";
import type { Land } from "../land";
import type { Fire } from "../props";

/** Gives the shape of a toy or a stone by its name in the model file. */
export type Kit = (name: string) => BufferGeometry;

export async function loadKit(url: string): Promise<Kit> {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  scene.updateMatrixWorld(true);
  return (name) => {
    let found: Mesh | null = null;
    scene.getObjectByName(name)?.traverse((child) => {
      if (child instanceof Mesh) found = child;
    });
    if (!found) throw new Error(`The kit has no ${name}`);
    // The file stores small whole numbers. Copies that are drawn many times need real sizes.
    const { geometry, matrixWorld } = found as Mesh;
    const made = new BufferGeometry();
    made.setIndex(geometry.index);
    for (const key of ["position", "normal", "color"]) {
      const from = geometry.getAttribute(key);
      const values = new Float32Array(from.count * 3);
      for (let i = 0; i < from.count; i++) values.set([from.getX(i), from.getY(i), from.getZ(i)], i * 3);
      made.setAttribute(key, new Float32BufferAttribute(values, 3));
    }
    return made.applyMatrix4(matrixWorld);
  };
}

/** Where a sight stands. */
export type Spot = {
  atmosphere: Atmosphere;
  land: Land;
  kit: Kit;
  /** The foot of the fire that it belongs to. */
  foot: Vector3;
  /** The fire itself, above the bowl. */
  flame: Vector3;
  /** The side of the road: 1 is right and -1 is left. */
  side: number;
  /** Turns a size in metres into pixels for points of light. */
  scale: { value: number };
};

/** How far a sight has come. */
export type Cue = {
  /** From 0 to 1 while the chapter's words are on the screen. */
  into: number;
  /** From 0 to 1 on the way to the next chapter. */
  past: number;
  /** How far the firelight has spread, in metres. */
  reach: number;
};

/** The reader looks across the road at every sight from this angle, in radians away from the road's direction. */
export const ACROSS = 0.9;

/** Something to see beside one of the fires. It comes to life once Nur has lit it. */
export abstract class Sight extends Group {
  /** Places with short grass: X, Z, a radius, and how much of the grass is left. */
  readonly clearings: Vector4[] = [];
  /** Fires of its own, and how far their light has spread over the land, in metres. */
  readonly fires: { fire: Fire; spread: number }[] = [];
  /** How often something in it has come down hard enough to hear. */
  strikes = 0;

  constructor(protected readonly spot: Spot) {
    super();
  }

  /** The turn that makes something face the reader. */
  protected get facing() {
    return -this.spot.side * ACROSS;
  }

  /**
   * A place on the land as the reader sees it, in metres from the fire: sideways, away from the words, and
   * deeper into the picture.
   */
  protected at(aside: number, deeper: number, up = 0) {
    const { foot, side, land } = this.spot;
    const x = foot.x + side * (aside * Math.cos(ACROSS) + deeper * Math.sin(ACROSS));
    const z = foot.z + aside * Math.sin(ACROSS) - deeper * Math.cos(ACROSS);
    return new Vector3(x, land.height(x, z) + up, z);
  }

  /** Keeps the grass short around a place. */
  protected mow(place: Vector3, radius: number, left = 0.3) {
    this.clearings.push(new Vector4(place.x, place.z, radius, left));
  }

  abstract play(cue: Cue, time: number, dt: number): void;
}
