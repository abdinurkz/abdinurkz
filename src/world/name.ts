import { CanvasTexture, Group, LinearFilter, Mesh, Object3D, type Vector4 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { Atmosphere } from "./atmosphere";
import { SIGN_GAP } from "./land";
import { prop } from "./props";

/** Letters from this index on spell "nur", the light in the name. */
const LIGHT_FROM = 4;
const GAP = 0.16;

type Letter = { node: Object3D; x0: number; x1: number };

/** The name, standing in the grass beside the road like the sign at the edge of a town. */
export class Name extends Group {
  readonly glow = { value: 0 };
  readonly nurGlow = { value: 0 };
  /** Where the lantern's light first touches the name, and how far it has spread. */
  readonly sweep = { value: 0 };
  readonly shadow: CanvasTexture;
  width = 0;
  tall = 3;
  private readonly letters: Letter[] = [];
  private readonly canvas = document.createElement("canvas");
  private stacked: boolean | null = null;

  static async load(url: string, text: string, atmosphere: Atmosphere) {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    return new Name(gltf.scene, text, atmosphere);
  }

  private constructor(model: Object3D, text: string, atmosphere: Atmosphere) {
    super();
    this.name = "name";
    const material = (light: boolean) =>
      prop(atmosphere, { color: light ? "#e9cfc0" : "#dcc4c4", roughness: 0.7, vertexColors: true, envMapIntensity: 0.25 }, {
        key: `name-${light}`,
        haze: "0.35",
        uniforms: { uGlow1: light ? this.nurGlow : this.glow, uSweep: this.sweep },
        vertexHead: "varying vec3 vWorld;",
        vertex: "vWorld = (modelMatrix * vec4(position, 1.0)).xyz;",
        fragmentHead: "uniform float uGlow1;\nuniform float uSweep;\nvarying vec3 vWorld;",
        color: "diffuseColor.rgb *= 0.93 + 0.12 * texture2D(uNoise, vWorld.xy * 0.4).a;",
        glow: `
          float paper = 0.72 + 0.4 * texture2D(uNoise, vWorld.xy * 0.13 + vec2(0.0, uTime * 0.012)).r;
          float lift = 0.8 + 0.35 * smoothstep(3.2, 0.0, vWorld.y);
          float front = smoothstep(uSweep, uSweep - 2.4, -vWorld.x);
          float bevel = 1.0 - abs(dot(normal, normalize(vViewPosition)));
          // Like a paper lantern: bright in the middle, and deeper in colour where the surface turns away.
          float core = 1.0 - smoothstep(0.02, 0.55, bevel);
          vec3 warm = mix(vec3(1.0, 0.27, 0.045), vec3(1.0, 0.6, 0.22), core * paper * lift);
          totalEmissiveRadiance += warm * uGlow1 * front * paper * lift * (0.62 + 0.62 * core) * vColor.rgb;
          // The sun is behind the name, so its light runs along the rounded edges.
          vec3 seen = normalize(vWorld - cameraPosition);
          float against = pow(max(dot(seen, normalize(uSunDir * vec3(1.0, 0.3, 1.0))), 0.0), 3.0);
          float skyward = 0.4 + 0.6 * smoothstep(0.0, 3.0, vWorld.y);
          totalEmissiveRadiance += uSunColor * smoothstep(0.1, 0.5, bevel) * against * skyward * 0.85 * vColor.rgb;`,
      });
    const [plain, bright] = [material(false), material(true)];
    [...text].forEach((char, i) => {
      const source = model.getObjectByName(`letter_${char}`);
      if (!source) throw new Error(`The model has no letter ${char}`);
      const node = source.clone(true);
      const { x0, x1 } = source.userData as { x0: number; x1: number };
      node.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        child.material = i >= LIGHT_FROM ? bright : plain;
        // Their shadow on the grass comes from the picture below, so they don't need to cast a real one.
        child.receiveShadow = true;
      });
      this.letters.push({ node, x0, x1 });
      this.add(node);
    });
    this.shadow = new CanvasTexture(this.canvas);
    this.shadow.minFilter = LinearFilter;
    this.shadow.generateMipmaps = false;
  }

  /** Sets the name in one row on wide screens, and in two on tall ones, with its end beside the road. */
  arrange(stacked: boolean, box: Vector4) {
    if (stacked === this.stacked) return;
    this.stacked = stacked;
    const rows = stacked ? [this.letters.slice(0, LIGHT_FROM), this.letters.slice(LIGHT_FROM)] : [this.letters];
    const span = (row: Letter[]) => row.reduce((w, l) => w + l.x1 - l.x0 + GAP, -GAP);
    const widest = Math.max(...rows.map(span));
    rows.forEach((row, r) => {
      const scale = widest / span(row);
      let x = -widest / 2;
      const y = rows.slice(r + 1).reduce((h, lower) => h + (widest / span(lower)) * 3 + 0.3, 0);
      row.forEach((letter, i) => {
        const node = letter.node;
        node.scale.setScalar(scale);
        node.position.set(x - letter.x0 * scale, y - 0.04, 0);
        node.rotation.set(0, Math.sin(i * 2.3 + r) * 0.05, stacked ? 0 : Math.sin(i * 1.7) * 0.014);
        x += (letter.x1 - letter.x0 + GAP) * scale;
      });
    });
    this.width = widest;
    this.tall = rows.length === 1 ? 3 : (widest / span(rows[0])) * 3 + 0.3 + (widest / span(rows[1])) * 3;
    this.position.x = -(widest / 2 + SIGN_GAP);
    this.updateMatrixWorld(true);
    this.paintShadow();
    box.set(this.width + 1, this.tall + 0.3, this.position.z, this.position.x);
  }

  /** Draws the outline of the letters, which the grass uses to work out their shadow. */
  private paintShadow() {
    const { canvas } = this;
    canvas.width = 512;
    canvas.height = 128;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = "#fff";
    g.filter = "blur(1.5px)";
    const [sx, sy] = [512 / (this.width + 1), 128 / (this.tall + 0.3)];
    for (const { node } of this.letters) {
      node.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        const position = child.geometry.getAttribute("position");
        const index = child.geometry.index!;
        const m = child.matrixWorld.elements;
        const corner = (v: number) => {
          const [x, y, z] = [position.getX(v), position.getY(v), position.getZ(v)];
          const wx = m[0] * x + m[4] * y + m[8] * z + m[12] - this.position.x;
          const wy = m[1] * x + m[5] * y + m[9] * z + m[13] - this.position.y;
          return [256 + wx * sx, 128 - wy * sy];
        };
        g.beginPath();
        for (let i = 0; i < index.count; i += 3) {
          const [[ax, ay], [bx, by], [cx, cy]] = [0, 1, 2].map((k) => corner(index.getX(i + k)));
          // The front of the letter is enough for its outline.
          if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) >= 0) continue;
          g.moveTo(ax, ay);
          g.lineTo(bx, by);
          g.lineTo(cx, cy);
        }
        g.fill("nonzero");
      });
    }
    this.shadow.needsUpdate = true;
  }
}
