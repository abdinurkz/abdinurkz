import { AdditiveBlending, BufferGeometry, CanvasTexture, Float32BufferAttribute, LinearFilter, Points, ShaderMaterial, SRGBColorSpace, Vector3, type IUniform } from "three";
import { Cairn } from "../beacon";
import { random, smoothstep } from "../math";
import { Screen } from "../screen";
import { CALL, drawCall } from "./call";
import { Dolls } from "./dolls";
import { Sight, type Cue, type Spot } from "./Sight";

/** How much bigger the picture is than the one in the yurt. */
const SIZE = 1.2;

/** Two fires that can see and hear each other across the steppe. */
export class Signal extends Sight {
  private readonly far: Cairn;
  private readonly friend: Dolls;
  private readonly screen: Screen;
  private readonly pen: CanvasRenderingContext2D;
  private readonly picture: CanvasTexture;
  private readonly power = { value: 0 };
  private readonly family = getComputedStyle(document.documentElement).getPropertyValue("--font-rubik") || "Rubik, sans-serif";
  private shown = -1;

  constructor(spot: Spot) {
    super(spot);
    const { atmosphere, flame, scale } = spot;
    this.far = new Cairn(9, atmosphere);
    this.far.scale.setScalar(1.15);
    const hill = this.at(13.6, 21);
    this.far.place(hill.x, hill.y, hill.z);
    this.fires.push({ fire: this.far.fire, spread: 0 });
    this.add(this.far);
    const stand = this.at(12, 19.6);
    this.friend = new Dolls(atmosphere, [{ place: stand, yaw: Math.atan2(spot.foot.x - stand.x, spot.foot.z - stand.z), size: 1.7, coat: "#2f6f4e" }], this.far.flame, 2);
    this.add(this.friend);
    this.mow(hill, 2, 0.3);

    const canvas = document.createElement("canvas");
    canvas.width = CALL.width;
    canvas.height = CALL.height;
    this.pen = canvas.getContext("2d")!;
    this.picture = new CanvasTexture(canvas);
    this.picture.colorSpace = SRGBColorSpace;
    this.picture.minFilter = LinearFilter;
    this.picture.generateMipmaps = false;
    const at = this.at(3.85, 2.4, 2.6);
    const source = flame.clone().sub(at).applyAxisAngle(new Vector3(0, 1, 0), -this.facing).divideScalar(SIZE);
    this.screen = new Screen(atmosphere, source);
    this.screen.position.copy(at);
    this.screen.rotation.y = this.facing;
    this.screen.scale.setScalar(SIZE);
    const { uFrom, uTo, uTurn } = this.screen.uniforms;
    uFrom.value = uTo.value = this.picture;
    uTurn.value = 1;
    this.add(this.screen);

    // Voices and faces fly between the fires as sparks, in both directions at once.
    const rnd = random(77);
    const count = 150;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute("aSeed", new Float32BufferAttribute(Array.from({ length: count * 4 }, () => rnd()), 4));
    const stream = new Points(geometry, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { ...(atmosphere.uniforms as unknown as Record<string, IUniform>), uFrom: { value: flame }, uTo: { value: this.far.flame }, uPower: this.power, uScale: scale },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform vec3 uFrom, uTo;
        uniform float uTime, uPower, uScale;
        varying float vHeat, vWay;
        void main() {
          vWay = step(0.5, aSeed.w);
          float t = fract(aSeed.x + uTime * (0.1 + 0.035 * aSeed.y));
          vHeat = smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.94, t);
          // The line reaches the far fire before anything comes back.
          vHeat *= vWay > 0.5 ? smoothstep(0.55, 0.9, uPower) : step(t, uPower * 1.8);
          float k = mix(t, 1.0 - t, vWay);
          vec3 p = mix(uFrom, uTo, k);
          float turn = k * 22.0 + aSeed.z * 1.4 + vWay * 3.14 + uTime * 0.8;
          float wide = (0.1 + 0.16 * aSeed.y) * sin(k * 3.1416);
          p.y += 15.0 * k * (1.0 - k) + sin(turn) * wide;
          p.x += cos(turn) * wide;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (0.05 + 0.06 * aSeed.z) * uScale * step(0.01, vHeat) / max(-mv.z, 0.5);
        }`,
      fragmentShader: /* glsl */ `
        varying float vHeat, vWay;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          vec3 c = mix(vec3(1.0, 0.62, 0.24), vec3(0.42, 0.86, 1.0), vWay);
          gl_FragColor = vec4(c * (smoothstep(0.45, 0.1, d) * 2.2 + pow(max(1.0 - d, 0.0), 2.0) * 0.6) * vHeat, 1.0);
        }`,
    }));
    stream.frustumCulled = false;
    stream.renderOrder = 7;
    this.add(stream);
  }

  play({ into, past }: Cue, time: number) {
    this.power.value = smoothstep(0.28, 0.62, into);
    const answer = smoothstep(0.44, 0.56, into);
    this.far.set(answer, time);
    this.fires[0].spread = answer * 14;
    this.friend.joy.value = answer;
    this.friend.glow.value.setRGB(1, 0.55, 0.22).multiplyScalar(1.2 * answer);
    this.screen.uniforms.uPower.value = smoothstep(0.5, 0.74, into) * (1 - smoothstep(0.02, 0.2, past));
    this.screen.visible = this.screen.uniforms.uPower.value > 0.001;
    const frame = Math.floor(time * CALL.rate);
    if (!this.screen.visible || frame === this.shown) return;
    this.shown = frame;
    drawCall(this.pen, frame / CALL.rate, this.family);
    this.picture.needsUpdate = true;
  }
}
