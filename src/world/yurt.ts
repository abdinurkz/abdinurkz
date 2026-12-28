import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, CylinderGeometry, DoubleSide, Group, LatheGeometry,
  Mesh, RepeatWrapping, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Atmosphere } from "./atmosphere";
import { createFlame } from "./fire";
import { FELT, horns } from "./hero/ornament";
import { YURT_RADIUS } from "./land";
import { TAU } from "./math";
import { prop, TONES, type Fire } from "./props";

const WALL = 2.25;
export const CROWN_HEIGHT = 4.7;
export const CROWN_RADIUS = 1.15;
const DOOR = 0.2;

/** Height of the roof at a distance from the middle. */
const roof = (t: number) => {
  // From the top of the wall, up and over to the crown.
  const r = YURT_RADIUS + (CROWN_RADIUS - YURT_RADIUS) * (t * 0.82 + 0.18 * t * t);
  const y = WALL + (CROWN_HEIGHT - WALL) * Math.sin(t * Math.PI * 0.5) ** 0.92;
  return [r, y] as const;
};

const painted = (w: number, h: number, base: string, draw: (g: CanvasRenderingContext2D) => void, repeat = 1) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  draw(g);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.repeat.x = repeat;
  t.anisotropy = 8;
  return t;
};

const band = (g: CanvasRenderingContext2D, y: number, h: number, ground: string, ink: string, accent: string, count: number) => {
  const w = g.canvas.width;
  g.fillStyle = ground;
  g.fillRect(0, y, w, h);
  g.fillStyle = accent;
  g.fillRect(0, y, w, h * 0.06);
  g.fillRect(0, y + h * 0.94, w, h * 0.06);
  for (let i = 0; i < count; i++) {
    g.save();
    g.translate((w / count) * (i + 0.5), i % 2 ? y + h * 0.16 : y + h * 0.84);
    if (i % 2) g.scale(1, -1);
    horns(g, h * 0.78, i % 2 ? accent : ink, 0.11);
    g.restore();
  }
};

/** The workshop: a felt house with a lattice wall, a hearth, and a crown open to the stars. */
export class Yurt extends Group {
  readonly fire: Fire = { place: new Vector3(), power: 0, reach: 16 };
  private readonly leaves: Group[] = [];
  private readonly flames;
  private readonly glow = { value: 0 };

  constructor(atmosphere: Atmosphere) {
    super();
    this.name = "yurt";
    const add = (geometry: BufferGeometry, material: ReturnType<typeof prop>, cast = true, parent: Group = this) => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const wood = prop(atmosphere, { color: "#a8452b", roughness: 0.6 }, { key: "prop" });
    const plain = prop(atmosphere, { color: TONES.wood, roughness: 0.7 }, { key: "prop" });

    // Felt outside. The door is a gap in the wall that faces the road.
    const outerWall = painted(2048, 256, "#efe0c6", (g) => band(g, 14, 92, FELT.red, "#f3e4cb", FELT.gold, 44));
    const wallMaterial = prop(atmosphere, { map: outerWall, roughness: 0.92, side: DoubleSide }, {
      key: "yurt-wall",
      uniforms: { uInner: this.glow },
      fragmentHead: "uniform float uInner;",
      glow: "totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.46, 0.16) * uInner * (0.35 + 0.65 * texture2D(uNoise, vAt.xy * 0.1).r) * (gl_FrontFacing ? 1.0 : 0.0);",
    });
    add(new CylinderGeometry(YURT_RADIUS + 0.12, YURT_RADIUS + 0.16, WALL + 0.1, 96, 4, true, DOOR, TAU - DOOR * 2).translate(0, WALL / 2, 0), wallMaterial);

    const outerRoof = painted(2048, 512, "#efe0c6", (g) => {
      band(g, 392, 112, FELT.sky, "#f3e4cb", FELT.gold, 40);
      for (let i = 0; i < 8; i++) {
        g.save();
        g.translate((i + 0.5) * 256, 380);
        horns(g, 250, FELT.red, 0.075);
        g.restore();
      }
    });
    const profile = (lift: number) => Array.from({ length: 25 }, (_, i) => {
      const [r, y] = roof(i / 24);
      return new Vector2(r + lift, y + lift * 0.8);
    });
    const roofMaterial = prop(atmosphere, { map: outerRoof, roughness: 0.92, side: DoubleSide }, {
      key: "yurt-roof",
      uniforms: { uInner: this.glow },
      fragmentHead: "uniform float uInner;",
      glow: "totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.46, 0.16) * uInner * 0.7 * (0.35 + 0.65 * texture2D(uNoise, vAt.xz * 0.1).r) * (gl_FrontFacing ? 1.0 : 0.0);",
    });
    const shell = new LatheGeometry(profile(0.13), 96);
    add(shell, roofMaterial);

    // The lattice: two layers of slats that cross.
    const slats: BufferGeometry[] = [];
    for (const s of [-1, 1])
      for (let i = 0; i < 46; i++) {
        const a0 = (i / 46) * TAU;
        const points = Array.from({ length: 7 }, (_, k) => {
          const a = a0 + s * (k / 6) * 0.42;
          const r = YURT_RADIUS - 0.04 - (s > 0 ? 0.035 : 0);
          return new Vector3(Math.sin(a) * r, 0.05 + (k / 6) * (WALL - 0.1), Math.cos(a) * r);
        });
        const middle = Math.atan2(Math.sin(a0 + s * 0.21), Math.cos(a0 + s * 0.21));
        if (Math.abs(middle) < DOOR + 0.16) continue;
        slats.push(new TubeGeometry(new CatmullRomCurve3(points), 8, 0.021, 5));
      }
    add(mergeGeometries(slats), wood);

    // Roof poles, bent where they leave the wall.
    const poles: BufferGeometry[] = [];
    for (let i = 0; i < 56; i++) {
      const a = (i / 56) * TAU;
      const points = Array.from({ length: 9 }, (_, k) => {
        const [r, y] = roof(k / 8);
        return new Vector3(Math.sin(a) * (r - 0.05), y - 0.02, Math.cos(a) * (r - 0.05));
      });
      poles.push(new TubeGeometry(new CatmullRomCurve3(points), 12, 0.026, 6));
    }
    add(mergeGeometries(poles), wood);
    add(new TorusGeometry(YURT_RADIUS - 0.03, 0.05, 8, 96).rotateX(Math.PI / 2).translate(0, WALL, 0), wood);

    // The crown: a ring crossed by two sets of three arched bars.
    const crown: BufferGeometry[] = [new TorusGeometry(CROWN_RADIUS, 0.085, 12, 72).rotateX(Math.PI / 2).translate(0, CROWN_HEIGHT, 0)];
    for (const turn of [0, Math.PI / 2])
      for (const offset of [-0.17, 0, 0.17]) {
        const half = Math.sqrt(CROWN_RADIUS ** 2 - offset ** 2);
        const points = Array.from({ length: 9 }, (_, k) => {
          const t = (k / 8) * 2 - 1;
          const [x, z] = [t * half, offset * (0.55 + 0.45 * Math.abs(t))];
          return new Vector3(x * Math.cos(turn) - z * Math.sin(turn), CROWN_HEIGHT + (1 - t * t) * 0.34, x * Math.sin(turn) + z * Math.cos(turn));
        });
        crown.push(new TubeGeometry(new CatmullRomCurve3(points), 18, 0.024, 6));
      }
    add(mergeGeometries(crown.map((g) => g.toNonIndexed())), wood);

    // Woven bands around the inside.
    const inner = painted(2048, 128, FELT.red, (g) => band(g, 0, 128, "#9e1f22", "#f3e4cb", FELT.gold, 36));
    add(new CylinderGeometry(YURT_RADIUS - 0.09, YURT_RADIUS - 0.09, 0.3, 96, 1, true, DOOR, TAU - DOOR * 2).translate(0, WALL - 0.2, 0),
      prop(atmosphere, { map: inner, roughness: 0.9, side: DoubleSide }, { key: "prop" }), false);

    // The felt carpet.
    const rug = painted(1024, 1024, "#7c1a20", (g) => {
      g.translate(512, 512);
      const ring = (r: number, color: string, width: number) => {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.beginPath();
        g.arc(0, 0, r, 0, TAU);
        g.stroke();
      };
      ring(470, "#0b4f66", 70);
      ring(432, FELT.gold, 7);
      ring(506, FELT.gold, 7);
      ring(292, "#0b4f66", 8);
      ring(168, FELT.gold, 7);
      for (let i = 0; i < 24; i++) {
        g.save();
        g.rotate((i / 24) * TAU);
        g.translate(0, -442);
        horns(g, 56, "#f3e4cb", 0.12);
        g.restore();
      }
      for (let i = 0; i < 12; i++) {
        g.save();
        g.rotate((i / 12) * TAU);
        g.translate(0, -300);
        horns(g, 134, i % 2 ? "#f3e4cb" : FELT.gold, 0.1);
        g.restore();
      }
    });
    add(new CircleGeometry(YURT_RADIUS, 72).rotateX(-Math.PI / 2).translate(0, 0.045, 0), prop(atmosphere, { map: rug, roughness: 0.95 }, { key: "prop" }), false);

    // The hearth.
    const ring: BufferGeometry[] = [];
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU;
      ring.push(new RoundedBoxGeometry(0.27, 0.19, 0.19, 3, 0.07).rotateY(-a + 0.2).translate(Math.sin(a) * 0.52, 0.12, Math.cos(a) * 0.52));
    }
    for (const [a, tilt] of [[0.4, 0.3], [1.5, 0.34], [2.6, 0.3]]) ring.push(new CylinderGeometry(0.05, 0.055, 0.72, 8).rotateZ(Math.PI / 2 - tilt).rotateY(a).translate(0, 0.17, 0).toNonIndexed());
    add(mergeGeometries(ring.map((g) => (g.index ? g.toNonIndexed() : g))), prop(atmosphere, { color: "#6d6269", roughness: 0.9 }, { key: "prop" }));
    this.flames = [0, 1].map((i) => {
      const flame = createFlame(atmosphere, i ? 0.55 : 0.85, 3 + i);
      flame.mesh.position.set(i * 0.12, 0.14, i * 0.1);
      this.add(flame.mesh);
      return flame;
    });

    // Folded quilts and a chest against the wall.
    const quilts = ["#c92b26", "#0f93a8", "#f0b64a", "#7d2a66", "#f3e4cb"];
    for (const [a, n] of [[2.25, 5], [-2.3, 4], [2.72, 3]] as const) {
      const stack = new Group();
      stack.position.set(Math.sin(a) * 4.1, 0, Math.cos(a) * 4.1);
      stack.rotation.y = a + Math.PI;
      add(new RoundedBoxGeometry(1.35, 0.52, 0.72, 4, 0.05).translate(0, 0.28, 0), plain, true, stack);
      for (let i = 0; i < n; i++)
        add(new RoundedBoxGeometry(1.24 - i * 0.03, 0.17, 0.64, 4, 0.08).translate((i % 2) * 0.03, 0.63 + i * 0.165, 0),
          prop(atmosphere, { color: quilts[(i + n) % 5], roughness: 0.9 }, { key: "prop" }), true, stack);
      this.add(stack);
    }

    // The door.
    const frame = [
      new BoxGeometry(0.13, WALL + 0.1, 0.24).translate(-Math.sin(DOOR) * YURT_RADIUS, WALL / 2, 0),
      new BoxGeometry(0.13, WALL + 0.1, 0.24).translate(Math.sin(DOOR) * YURT_RADIUS, WALL / 2, 0),
      new BoxGeometry(2.3, 0.17, 0.28).translate(0, WALL + 0.03, 0),
      new BoxGeometry(2.3, 0.1, 0.26).translate(0, 0.05, 0),
    ];
    const z = Math.cos(DOOR) * YURT_RADIUS + 0.08;
    add(mergeGeometries(frame).translate(0, 0, z), wood);
    const panel = painted(256, 512, "#b2402b", (g) => {
      g.strokeStyle = FELT.gold;
      g.lineWidth = 8;
      g.strokeRect(24, 24, 208, 464);
      for (const y of [240, 460]) {
        g.save();
        g.translate(128, y);
        horns(g, 150, "#f3e4cb", 0.1);
        g.restore();
      }
    });
    for (const s of [-1, 1]) {
      const leaf = new Group();
      leaf.position.set(s * 0.93, 0, z);
      add(new BoxGeometry(0.93, WALL - 0.1, 0.06).translate(-s * 0.465, WALL / 2, 0), prop(atmosphere, { map: panel, roughness: 0.65 }, { key: "prop" }), true, leaf);
      this.add(leaf);
      this.leaves.push(leaf);
    }
  }

  place(x: number, y: number, z: number) {
    this.position.set(x, y, z);
    Object.assign(this.fire.place, { x, y: y + 0.85, z });
  }

  /** Opens the door and feeds the fire. */
  set(open: number, fire: number, day: number, time: number) {
    this.leaves[0].rotation.y = -open * 1.95;
    this.leaves[1].rotation.y = open * 1.95;
    const flicker = 0.9 + 0.06 * Math.sin(time * 9.7) + 0.05 * Math.sin(time * 23.3);
    this.fire.power = fire * 7.5 * flicker;
    this.glow.value = fire * 0.42 * (1 - day) * flicker;
    for (const flame of this.flames) {
      flame.power.value = fire;
      flame.mesh.visible = fire > 0.01;
    }
  }
}
