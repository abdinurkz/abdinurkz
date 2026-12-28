import {
  CanvasTexture, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, LatheGeometry, Mesh, PlaneGeometry, SRGBColorSpace,
  Vector2, Vector3, type BufferGeometry,
} from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Atmosphere } from "./atmosphere";
import { createFlame } from "./fire";
import { horns } from "./hero/ornament";
import { noise, random } from "./math";
import { prop, TONES, type Fire } from "./props";

export type BannerStyle = { mark: string; cloth: string; ink: string };

let ball: BufferGeometry | null = null;

/** A rounded field stone. */
function stone(radius: number, seed: number) {
  ball ??= mergeVertices(new IcosahedronGeometry(1, 4).deleteAttribute("uv").deleteAttribute("normal"));
  const g = ball.clone();
  const p = g.getAttribute("position");
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const lump = 1 + 0.16 * noise(v.x * 1.5 + seed * 3.1, v.y * 1.5 + v.z * 1.3) + 0.05 * noise(v.x * 4 + seed, v.z * 4 - v.y * 3);
    v.multiplyScalar(radius * lump);
    v.y *= 0.62;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** A flat-topped rock, just big enough to stand on. */
export function createBoulder(atmosphere: Atmosphere) {
  const g = stone(1, 41);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const y = p.getY(i) * 1.35 + 0.02;
    // Worn flat where Nur stands, with a softer shoulder around it.
    const worn = Math.min(y, BOULDER_TOP - Math.hypot(x, z) ** 2 * 0.16 + (y - BOULDER_TOP) * 0.1);
    p.setXYZ(i, x * 0.8, worn, z * 0.72);
  }
  g.computeVertexNormals();
  const mesh = new Mesh(g, rock(atmosphere));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
export const BOULDER_TOP = 0.5;

const rock = (atmosphere: Atmosphere) =>
  prop(atmosphere, { color: "#b3a095", roughness: 0.88 }, {
    key: "stone",
    color: `
      float speck = texture2D(uNoise, vAt.xz * 0.9 + vAt.y * 0.7).a;
      float moss = texture2D(uNoise, vAt.xz * 0.35 + vAt.y * 0.2).r;
      diffuseColor.rgb *= 0.76 + 0.3 * speck;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.44, 0.2), smoothstep(0.52, 0.72, moss) * 0.6);
      diffuseColor.rgb *= 0.62 + 0.38 * smoothstep(0.0, 0.5, vAt.y);`,
  });

/** Cloth with a mark, edged with horns. The mark is one to three letters. */
function bannerTexture({ mark, cloth, ink }: BannerStyle) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 1152;
  const g = c.getContext("2d")!;
  g.fillStyle = cloth;
  g.fillRect(0, 0, 512, 1152);
  g.strokeStyle = ink;
  g.lineWidth = 9;
  g.strokeRect(34, 34, 444, 1084);
  g.fillStyle = ink;
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  let size = 300;
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-rubik") || "Rubik, sans-serif";
  do g.font = `900 ${(size -= 8)}px ${family}`;
  while (g.measureText(mark).width > 380 && size > 60);
  g.fillText(mark, 256, 420 + size * 0.34);
  g.save();
  g.translate(256, 840);
  horns(g, 215, ink, 0.1);
  g.scale(1, -1);
  g.translate(0, 16);
  horns(g, 215, ink, 0.1);
  g.restore();
  g.save();
  g.translate(256, 150);
  g.scale(1, -1);
  horns(g, 78, ink, 0.13);
  g.restore();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A pile of stones with a bowl of fire on top. */
export class Cairn extends Group {
  /** From 0, cold, to 1, burning. */
  readonly power = { value: 0 };
  /** The top of the bowl, from the foot of the stones. */
  readonly bowl = new Vector3();
  /** The middle of the fire in the world. */
  readonly flame = new Vector3();
  readonly fire: Fire = { place: this.flame, power: 0, reach: 26 };
  private readonly flames;

  constructor(index: number, atmosphere: Atmosphere) {
    super();
    const rnd = random(100 + index * 17);
    const stones = [];
    let y = 0.1;
    for (let i = 0; i < 6; i++) {
      const r = 0.62 - i * 0.072;
      const g = stone(r, index * 7 + i);
      g.rotateY(rnd() * 6.3).translate((rnd() - 0.5) * 0.12, y, (rnd() - 0.5) * 0.12);
      y += r * 0.62 * 0.92 + (r - 0.072) * 0.62 * 0.62;
      stones.push(g);
    }
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rnd();
      stones.push(stone(0.16 + rnd() * 0.2, index * 5 + i + 30).translate(Math.cos(a) * (0.72 + rnd() * 0.3), 0.04, Math.sin(a) * (0.72 + rnd() * 0.3)));
    }
    const cairn = new Mesh(mergeGeometries(stones), rock(atmosphere));
    cairn.castShadow = cairn.receiveShadow = true;
    this.add(cairn);

    const top = y + 0.1;
    const bowl = new Mesh(
      new LatheGeometry(
        [[0, 0], [0.13, 0.01], [0.17, 0.05], [0.13, 0.1], [0.3, 0.2], [0.42, 0.34], [0.455, 0.42], [0.42, 0.42], [0.36, 0.33], [0.2, 0.24], [0, 0.22]].map(([a, b]) => new Vector2(a, b)),
        40,
      ),
      prop(atmosphere, { color: TONES.bronze, metalness: 0.75, roughness: 0.42, side: DoubleSide }, { key: "prop" }),
    );
    bowl.position.y = top - 0.12;
    bowl.castShadow = true;
    this.add(bowl);
    this.bowl.set(0, top + 0.2, 0);

    this.flames = [0, 1, 2].map((i) => {
      const flame = createFlame(atmosphere, [1.35, 0.85, 0.75][i], index + i * 0.37);
      flame.mesh.position.copy(this.bowl).add(new Vector3([0, 0.17, -0.15][i], [-0.02, -0.03, -0.03][i], [0, 0.06, 0.1][i]));
      this.add(flame.mesh);
      return flame;
    });
  }

  /** Stands the cairn on the land. */
  place(x: number, y: number, z: number) {
    this.position.set(x, y, z);
    this.flame.set(x, y + this.bowl.y * this.scale.y + 0.55, z);
  }

  /** `pulse` is how hard a drum strikes at this moment, from 0 to 1. The fire leaps with it. */
  set(power: number, time: number, pulse = 0) {
    this.power.value = power;
    const flicker = 0.9 + 0.07 * Math.sin(time * 11 + this.position.z) + 0.05 * Math.sin(time * 27.1) + 0.24 * pulse;
    this.fire.power = power * 11 * flicker;
    for (const flame of this.flames) {
      flame.power.value = power * (1 + 0.17 * pulse);
      flame.mesh.visible = power > 0.01;
    }
  }
}

/** A cairn with a tall banner beside it, which opens when the fire burns. */
export class Beacon extends Cairn {
  private readonly unfurl = { value: 0 };

  constructor(index: number, style: BannerStyle, atmosphere: Atmosphere, side: number) {
    super(index, atmosphere);
    const pole = new Group();
    pole.position.set(side * 1.5, 0, -0.35);
    const wood = prop(atmosphere, { color: TONES.wood, roughness: 0.7 }, { key: "prop" });
    const mast = new Mesh(new CylinderGeometry(0.032, 0.045, 4.3, 10).translate(0, 2.15, 0), wood);
    const arm = new Mesh(new CylinderGeometry(0.022, 0.022, 1.3, 8).rotateZ(Math.PI / 2).translate(side * 0.56, 3.98, 0), wood);
    const knob = new Mesh(new IcosahedronGeometry(0.085, 3).translate(0, 4.36, 0), prop(atmosphere, { color: TONES.gold, metalness: 0.8, roughness: 0.3 }, { key: "prop" }));
    const cloth = new Mesh(
      new PlaneGeometry(1.08, 2.43, 12, 30).translate(0, -1.215, 0),
      prop(atmosphere, { map: bannerTexture(style), roughness: 0.85, side: DoubleSide }, {
        key: "banner",
        uniforms: { uUnfurl: this.unfurl },
        vertexHead: "uniform float uUnfurl;",
        vertex: `
          float down = -position.y / 2.43;
          float rolled = clamp((down - uUnfurl) * 14.0, 0.0, 1.0);
          transformed.y = -min(down, uUnfurl + 0.015 * down) * 2.43;
          transformed.z += rolled * 0.06 * sin(down * 60.0);
          float wave = sin(uTime * 2.2 - down * 5.0 + position.x * 2.6) * 0.62 + sin(uTime * 3.7 - down * 8.0 + position.x * 5.0) * 0.38;
          transformed.z += wave * 0.17 * down * uUnfurl + down * down * 0.22 * uUnfurl;
          transformed.x += sin(uTime * 1.4 - down * 3.0) * 0.05 * down * uUnfurl;
          objectNormal = normalize(vec3(-cos(uTime * 2.2 - down * 5.0 + position.x * 2.6) * 0.32 * down, 0.12, 1.0));
          vNormal = normalize(normalMatrix * objectNormal);`,
      }),
    );
    cloth.position.set(side * 0.62, 3.95, 0.02);
    for (const m of [mast, arm, knob, cloth]) {
      m.castShadow = true;
      m.receiveShadow = m !== cloth;
      pole.add(m);
    }
    this.add(pole);
  }

  override set(power: number, time: number, pulse = 0) {
    super.set(power, time, pulse);
    this.unfurl.value = Math.max(0.04, Math.min(1, (power - 0.12) * 1.35));
  }
}
