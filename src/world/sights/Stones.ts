import { CanvasTexture, Mesh, PlaneGeometry, ShaderMaterial, AdditiveBlending } from "three";
import { clamp, random, smoothstep, TAU } from "../math";
import { prop } from "../props";
import { Dolls } from "./dolls";
import { Sight, type Cue, type Spot } from "./Sight";

/** The size of each stone, as in the model. */
const SLABS = [{ width: 1.16, height: 2.5 }, { width: 1.3, height: 3.1 }, { width: 1.16, height: 2.3 }];
const [W, H] = [512, 1216];

type Pen = CanvasRenderingContext2D;
/** Strokes that look carved. They are signs of our own and spell nothing. */
const runes: number[][][] = [
  [[0, 0, 0, 10], [0, 1, 5, 4], [0, 4.5, 5, 7.5]],
  [[3, 0, 3, 10], [0, 3, 3, 0], [6, 3, 3, 0]],
  [[0, 0, 6, 10], [6, 0, 0, 10]],
  [[1, 0, 1, 10], [5, 0, 5, 10], [1, 6, 5, 4]],
  [[0, 0, 4, 5], [4, 5, 0, 10]],
  [[3, 0, 3, 10], [3, 0, 6.5, 3], [3, 10, -0.5, 7]],
  [[0, 0, 0, 10], [0, 0, 5, 2.5], [5, 2.5, 0, 5]],
  [[0, 5, 3, 0], [3, 0, 6, 5], [6, 5, 3, 10], [3, 10, 0, 5]],
  [[3, 0, 3, 10], [0, 3, 6, 7]],
  [[0, 0, 0, 10], [0, 10, 5, 7]],
  [[0, 0, 3, 5], [6, 0, 3, 5], [3, 5, 3, 10]],
  [[2, 0, 2, 10]],
];

/** The writing on one stone. Red says where it is carved, green when it lights up, and blue marks the seal. */
class Writing {
  readonly canvas = document.createElement("canvas");
  private readonly g: Pen;
  private readonly rnd;

  constructor(seed: number) {
    this.canvas.width = W;
    this.canvas.height = H;
    this.g = this.canvas.getContext("2d")!;
    this.g.fillRect(0, 0, W, H);
    this.g.lineCap = this.g.lineJoin = "round";
    this.rnd = random(seed);
  }

  private tone(when: number, seal = 0) {
    this.g.strokeStyle = this.g.fillStyle = `rgb(255, ${Math.round(clamp(when) * 255)}, ${seal * 255})`;
  }

  line(x: number, y: number, width: number, size: number, from: number, to: number) {
    const { g, rnd } = this;
    let at = x;
    while (at < x + width - size * 0.5) {
      if (rnd() < 0.16) {
        at += size * 0.5;
        continue;
      }
      this.tone(from + ((to - from) * (at - x)) / width);
      g.lineWidth = size * 0.145;
      const rune = runes[Math.floor(rnd() * runes.length)];
      g.beginPath();
      for (const [ax, ay, bx, by] of rune) {
        g.moveTo(at + (ax * size) / 10, y + (ay * size) / 10);
        g.lineTo(at + (bx * size) / 10, y + (by * size) / 10);
      }
      g.stroke();
      at += size * (0.62 + rnd() * 0.24);
    }
  }

  /** What comes in and what goes out, month by month. */
  budget(x: number, y: number, width: number, tall: number, from: number, to: number) {
    const { g } = this;
    const step = width / 12;
    const comes = [0.42, 0.5, 0.46, 0.58, 0.64, 0.6, 0.7, 0.66, 0.78, 0.84, 0.9, 1];
    const goes = [0.5, 0.42, 0.55, 0.4, 0.46, 0.62, 0.44, 0.5, 0.4, 0.52, 0.46, 0.6];
    this.tone(from);
    g.fillRect(x - 6, y - 3, width + 4, 7);
    for (let i = 0; i < 12; i++) {
      this.tone(from + ((to - from) * (i + 1)) / 13);
      g.beginPath();
      g.roundRect(x + i * step, y - 14 - comes[i] * tall, step * 0.6, comes[i] * tall, 6);
      g.fill();
      g.lineWidth = 5;
      g.beginPath();
      g.roundRect(x + i * step + 2.5, y + 16, step * 0.6 - 5, goes[i] * tall * 0.62, 5);
      g.stroke();
    }
  }

  /** A clan's mark in a ring, which has served as a signature on the steppe for centuries. */
  seal(x: number, y: number, r: number) {
    const { g } = this;
    this.tone(0.96, 1);
    g.lineWidth = r * 0.12;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.stroke();
    g.lineWidth = r * 0.17;
    g.beginPath();
    g.arc(x, y - r * 0.16, r * 0.36, Math.PI * 0.94, Math.PI * 0.06, true);
    g.moveTo(x, y + r * 0.2);
    g.lineTo(x, y + r * 0.66);
    g.moveTo(x, y - r * 0.68);
    g.lineTo(x, y - r * 0.16);
    g.moveTo(x - r * 0.3, y + r * 0.46);
    g.lineTo(x + r * 0.3, y + r * 0.46);
    g.stroke();
  }
}

function writings() {
  const [left, width] = [92, 332];
  const letter = new Writing(3);
  letter.line(left, 250, width, 62, 0, 0.12);
  for (let i = 0; i < 9; i++) letter.line(left, 372 + i * 66, i === 8 ? width * 0.55 : width, 38, 0.14 + i * 0.08, 0.21 + i * 0.08);
  const budget = new Writing(9);
  budget.line(left, 236, width, 62, 0.02, 0.14);
  budget.budget(left, 640, width, 260, 0.16, 0.62);
  for (let i = 0; i < 3; i++) budget.line(left, 900 + i * 66, i === 2 ? width * 0.7 : width, 38, 0.64 + i * 0.08, 0.7 + i * 0.08);
  const signed = new Writing(27);
  signed.line(left, 280, width, 62, 0.08, 0.2);
  for (let i = 0; i < 4; i++) signed.line(left, 400 + i * 66, i === 3 ? width * 0.6 : width, 38, 0.24 + i * 0.12, 0.34 + i * 0.12);
  signed.seal(258, 840, 118);
  return [letter, budget, signed].map(({ canvas }) => {
    const texture = new CanvasTexture(canvas);
    texture.anisotropy = 4;
    return texture;
  });
}

/** Papers carved in stone: a document, a budget for twelve months, and a seal that signs them. */
export class Stones extends Sight {
  private readonly written = { value: 0 };
  private readonly stamp = { value: 0 };
  private readonly clerks: Dolls;
  private sealed: number | null = null;

  constructor(spot: Spot) {
    super(spot);
    const { atmosphere, kit, side } = spot;
    const { facing } = this;
    const near = (aside: number, closer: number) => this.at(4.1 + aside, 3.5 - closer);
    const texts = writings();
    // On the left of the road the row is mirrored, so the reading order turns around with it.
    const order = side > 0 ? [0, 1, 2] : [2, 1, 0];
    SLABS.forEach(({ width, height }, i) => {
      const slot = order[i] - 1;
      const stone = new Mesh(kit(`stone_${i}`), prop(atmosphere, { color: "#b9a99a", vertexColors: true, roughness: 0.9 }, {
        key: "written",
        uniforms: { uText: { value: texts[i] }, uWritten: this.written, uStamp: this.stamp },
        vertexHead: "varying float vFace;",
        vertex: "vFace = normal.z;",
        fragmentHead: "uniform sampler2D uText;\nuniform float uWritten, uStamp;\nvarying float vFace;",
        color: `
          float speck = texture2D(uNoise, vAt.xy * 0.8 + vAt.z).a;
          float patchy = texture2D(uNoise, vAt.xy * 0.24 + vAt.z * 0.3).r;
          diffuseColor.rgb *= 0.7 + 0.42 * speck;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.36, 0.13), smoothstep(0.56, 0.74, patchy) * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.33, 0.14), smoothstep(0.7, 0.0, vAt.y) * 0.5);
          vec2 page = vec2(vAt.x / ${width.toFixed(2)} + 0.5, vAt.y / ${height.toFixed(2)});
          vec3 text = texture2D(uText, page).rgb * smoothstep(0.6, 0.85, vFace);
          diffuseColor.rgb *= 1.0 - text.r * 0.62;`,
        glow: `
          float now = uWritten * 1.08;
          float when = text.g / max(text.r, 0.001);
          float isSeal = smoothstep(0.4, 0.9, text.b / max(text.r, 0.001));
          float lit = smoothstep(when - 0.012, when + 0.012, now) * (1.0 - isSeal);
          float fresh = smoothstep(0.09, 0.0, now - when) * lit;
          vec3 ember = mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.74, 0.34), 0.35 + 0.4 * fresh);
          totalEmissiveRadiance += ember * text.r * (lit * (0.95 + 0.12 * sin(uTime * 1.7 + vAt.y * 6.0)) + fresh * 2.4);
          totalEmissiveRadiance += vec3(1.0, 0.2, 0.07) * text.r * isSeal * smoothstep(0.0, 0.25, uStamp) * (1.7 + 4.0 * exp(-uStamp * 7.0));`,
      }));
      stone.position.copy(near(slot * 1.85 * side, slot ? 0.45 : 0));
      stone.scale.setScalar(1.18);
      stone.rotation.set(i === 1 ? 0 : -0.03, facing - slot * 0.24, [0.035, -0.012, -0.04][i]);
      this.add(stone);
      if (i < 2) return;
      // The seal lands with a flash.
      const flash = new Mesh(new PlaneGeometry(3.6, 3.6), new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uStamp: this.stamp },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `
          varying vec2 vUv; uniform float uStamp;
          void main() {
            float d = length(vUv);
            float ring = smoothstep(0.09, 0.0, abs(d - 0.2 - uStamp * 0.75)) * (1.0 - uStamp);
            float halo = pow(max(1.0 - d, 0.0), 3.0) * (0.12 + 0.9 * exp(-uStamp * 6.0));
            gl_FragColor = vec4(vec3(1.0, 0.36, 0.14) * (ring * 1.3 + halo) * smoothstep(0.0, 0.03, uStamp), 1.0);
          }`,
      }));
      flash.position.set(0, height * (1 - 840 / H), 0.2);
      flash.renderOrder = 4;
      stone.add(flash);
    });
    const watcher = (aside: number, closer: number, turned: number, size: number) => ({ place: near(aside, closer), yaw: facing + Math.PI + turned * side, size });
    this.clerks = new Dolls(atmosphere, [watcher(-1, 1.7, 0.35, 1.1), watcher(0.7, 1.9, -0.5, 0.95), watcher(1.25, 1.6, -0.2, 1.15)], near(0, 0).setY(spot.foot.y + 1.6), 5);
    this.add(this.clerks);
    this.mow(near(0, 0.9), 2.6, 0.22);
  }

  play({ into, past }: Cue, time: number) {
    this.written.value = smoothstep(0.24, 0.3, into) * clamp((into - 0.26) / 0.42);
    // The seal falls at its own speed, however fast the reader scrolls.
    if (into < 0.7) this.sealed = null;
    else if (this.sealed === null) {
      this.sealed = time;
      if (into < 1) this.strikes++;
    }
    this.stamp.value = this.sealed === null ? 0 : clamp((time - this.sealed) / 1.3);
    this.clerks.joy.value = smoothstep(0.7, 0.76, into) * (1 - past * 0.7);
    this.clerks.glow.value.setRGB(1, 0.5, 0.2).multiplyScalar(0.5 * this.written.value);
  }
}
