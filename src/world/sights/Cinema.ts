import {
  CanvasTexture, Color, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, LinearFilter, Mesh, Object3D, PlaneGeometry, ShaderMaterial, Shape,
  SRGBColorSpace, Vector3, type IUniform,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { atmosphereGLSL } from "../atmosphere";
import { smoothstep } from "../math";
import { ink, prop, TONES } from "../props";
import { createBeam } from "../screen";
import { Dolls, type Doll } from "./dolls";
import { drawFilm, FILM } from "./film";
import { Sight, type Cue, type Spot } from "./Sight";

const [WIDE, TALL] = [2.35, 4.17];
/** The lower edge of the picture, above the ground. */
const LIFT = 0.55;

const slate = (w: number, h: number, r: number) => {
  const shape = new Shape();
  const [x, y] = [w / 2, h / 2];
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return shape;
};

/** An open-air cinema with a screen in the shape of a phone. */
export class Cinema extends Sight {
  private readonly pen: CanvasRenderingContext2D;
  private readonly film: CanvasTexture;
  private readonly power = { value: 0 };
  private readonly audience: Dolls;
  private readonly reels: Mesh[] = [];
  private readonly family = getComputedStyle(document.documentElement).getPropertyValue("--font-rubik") || "Rubik, sans-serif";
  private shown = -1;
  private started = 0;

  constructor(spot: Spot) {
    super(spot);
    const { atmosphere, kit } = spot;
    const { facing } = this;
    /** A place in front of the screen. */
    const hall = (aside: number, closer: number) => this.at(3.75 + aside, 5 - closer);

    const canvas = document.createElement("canvas");
    canvas.width = FILM.width;
    canvas.height = FILM.height;
    this.pen = canvas.getContext("2d")!;
    this.film = new CanvasTexture(canvas);
    this.film.colorSpace = SRGBColorSpace;
    this.film.generateMipmaps = false;
    this.film.minFilter = LinearFilter;

    const wall = new Group();
    wall.position.copy(hall(0, 0));
    wall.rotation.y = facing;
    const middle = LIFT + TALL / 2;
    const case_ = new Mesh(
      new ExtrudeGeometry(slate(WIDE + 0.2, TALL + 0.44, 0.3), { depth: 0.09, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 10 }).translate(0, middle, -0.13),
      prop(atmosphere, { color: "#3b1b3f", roughness: 0.45, metalness: 0.2 }, { key: "prop" }),
    );
    const picture = new Mesh(new PlaneGeometry(WIDE, TALL).translate(0, middle, 0.002), new ShaderMaterial({
      uniforms: { ...(atmosphere.uniforms as unknown as Record<string, IUniform>), uFilm: { value: this.film }, uPower: this.power },
      vertexShader: `varying vec2 vUv; varying vec3 vPos; void main() { vUv = uv; vPos = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vPos;
        uniform sampler2D uFilm, uNoise;
        uniform float uPower;
        ${atmosphereGLSL}
        void main() {
          vec2 q = abs(vUv - 0.5) * vec2(${WIDE.toFixed(2)}, ${TALL.toFixed(2)}) * 2.0;
          vec2 corner = q - vec2(${(WIDE - 0.36).toFixed(2)}, ${(TALL - 0.36).toFixed(2)});
          if (length(max(corner, 0.0)) > 0.36) discard;
          vec3 cloth = vec3(0.7, 0.66, 0.6) * lightAt(vPos, vec3(0.0, 0.3, 0.95)) * 0.55;
          vec3 film = texture2D(uFilm, vUv).rgb;
          float beat = floor(uTime * 14.0);
          float scratch = smoothstep(0.004, 0.0, abs(vUv.x - fract(sin(beat * 12.9) * 43.7))) * step(0.62, fract(sin(beat * 7.1) * 91.3));
          float dust = smoothstep(0.79, 0.86, texture2D(uNoise, vUv * vec2(0.9, 1.6) + fract(beat * vec2(0.37, 0.71))).a);
          float shade = 1.0 - 0.42 * pow(length((vUv - 0.5) * vec2(1.25, 1.3)), 2.0);
          float flicker = 0.93 + 0.07 * fract(sin(beat * 3.7) * 57.1);
          vec3 light = (film * (1.0 - dust * 0.5) + scratch * 0.22) * shade * flicker * 1.55;
          gl_FragColor = vec4(haze(mix(cloth, light, uPower), vPos, 0.5), 1.0);
        }`,
    }));
    const gold = prop(atmosphere, { color: TONES.gold, metalness: 0.75, roughness: 0.32 }, { key: "prop" });
    const speaker = new Mesh(new RoundedBoxGeometry(0.42, 0.05, 0.03, 3, 0.014).translate(0, LIFT + TALL + 0.11, 0.005), gold);
    const poles = [-1, 1].map((s) => new Mesh(new CylinderGeometry(0.05, 0.06, middle + 0.4, 10).translate(s * 0.8, middle / 2 + 0.1, -0.2), prop(atmosphere, { color: TONES.wood, roughness: 0.75 }, { key: "prop" })));
    wall.add(case_, picture, speaker, ...poles);
    this.add(wall);

    // Cushions in rows, like the plan of a hall. Not every seat is sold.
    const [columns, rows] = [4, 3];
    const seats = new InstancedMesh(
      new RoundedBoxGeometry(0.64, 0.15, 0.6, 3, 0.07),
      prop(atmosphere, { color: "#ffffff", roughness: 0.9 }, {
        key: "seat",
        color: `
          float rim = max(abs(vAt.x) / 0.32, abs(vAt.z) / 0.3);
          float lozenge = abs(vAt.x) * 3.4 + abs(vAt.z) * 3.6;
          float thread = max(smoothstep(0.03, 0.0, abs(rim - 0.76)), max(smoothstep(0.06, 0.0, abs(lozenge - 0.52)), step(lozenge, 0.2)));
          diffuseColor.rgb *= 0.8 + 0.3 * texture2D(uNoise, vAt.xz * 3.0).a;
          diffuseColor.rgb = mix(diffuseColor.rgb, ${ink("#f3c98a")} / max(vColor.rgb, 0.05), thread * step(0.02, vAt.y));`,
      }),
      columns * rows,
    );
    const guests: Doll[] = [];
    const holder = new Object3D();
    const empty = new Set([2, 7]);
    for (let i = 0; i < columns * rows; i++) {
      const [c, r] = [i % columns, Math.floor(i / columns)];
      const at = hall((c - (columns - 1) / 2) * 0.84, 1.85 + r * 0.92);
      holder.position.copy(at).y += 0.06;
      holder.rotation.y = facing;
      holder.updateMatrix();
      seats.setMatrixAt(i, holder.matrix);
      seats.setColorAt(i, new Color((c + r) % 2 ? "#0f8296" : "#c92b26"));
      if (empty.has(i)) continue;
      at.y += 0.12;
      // They all watch the film, except for one who looks for the light behind them.
      guests.push({ place: at, yaw: facing + Math.PI + (i === 9 ? 2.7 : Math.sin(i * 5) * 0.16), size: 0.92 + Math.sin(i * 3.3) * 0.1 });
    }
    this.audience = new Dolls(atmosphere, guests, wall.position.clone().setY(wall.position.y + middle), 12);
    this.add(seats, this.audience);
    this.mow(hall(0, 2.7), 2.5, 0.12);
    this.mow(hall(0, 0.4), 1.5, 0.3);

    // The projector behind the last row, and its beam.
    const machine = new Group();
    machine.position.copy(hall(1.55, 5));
    const aim = Math.atan2(wall.position.x - machine.position.x, wall.position.z - machine.position.z);
    machine.rotation.y = aim;
    machine.scale.setScalar(1.25);
    const body = new Mesh(kit("projector"), prop(atmosphere, { color: "#ffffff", vertexColors: true, roughness: 0.42, metalness: 0.35 }, {
      key: "projector",
      color: `diffuseColor.rgb = vAt.y < 0.86 ? ${ink("#8a5230")} : (vAt.z > 0.225 || vAt.y > 1.19 || vAt.x < -0.127) ? ${ink("#f0b64a")} : ${ink("#7c1f2b")};`,
    }));
    machine.add(body);
    for (const z of [0.17, -0.2]) {
      const reel = new Mesh(kit("reel"), prop(atmosphere, { color: "#e8d9bd", vertexColors: true, metalness: 0.6, roughness: 0.35 }, { key: "prop" }));
      reel.position.set(0.09, 1.4, z);
      this.reels.push(reel);
      machine.add(reel);
    }
    this.add(machine);
    this.mow(machine.position, 0.6, 0.3);
    machine.updateMatrix();
    wall.updateMatrix();
    const lens = new Vector3(0, 1.05, 0.42).applyMatrix4(machine.matrix);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new Vector3((x * WIDE) / 2, middle + (y * TALL) / 2, 0.03).applyMatrix4(wall.matrix));
    this.add(createBeam(atmosphere, lens, corners, { uPower: this.power, uTint: { value: new Color("#ffc98a") } }, 1.5));
  }

  play({ into, past }: Cue, time: number) {
    const on = smoothstep(0.26, 0.36, into);
    if (into < 0.2) this.started = time;
    // An old lamp warms up unevenly.
    this.power.value = on * (0.9 + 0.1 * Math.sin(time * 40)) * (on < 1 ? 0.6 + 0.4 * Math.sin(on * 24) : 1);
    this.audience.joy.value = 0.3 * smoothstep(0.5, 0.8, into) * (1 - past * 0.6);
    this.audience.glow.value.setRGB(1, 0.6, 0.34).multiplyScalar(this.power.value * 1.15);
    for (const reel of this.reels) reel.rotation.x = time * 2.4 * Math.sign(on);
    if (!on) return;
    const frame = Math.floor((time - this.started) * FILM.rate);
    if (frame === this.shown) return;
    this.shown = frame;
    drawFilm(this.pen, frame / FILM.rate, this.family);
    this.film.needsUpdate = true;
  }
}
