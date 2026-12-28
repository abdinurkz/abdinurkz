import {
  CanvasTexture, CatmullRomCurve3, CylinderGeometry, DoubleSide, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, SRGBColorSpace,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { clamp, smoothstep, TAU } from "../math";
import { ink, prop, TONES } from "../props";
import { Sight, type Cue, type Spot } from "./Sight";

const CAMELS = 5;
/** The toys are a little bigger than in the model file. */
const SIZE = 1.35;
/** The steps that each camel walks through, one after another. */
const STEPS = 4;
/** The size of the loop, sideways and into the picture. */
const [WIDE, DEEP] = [2.6, 2.3];

/** Signs for the steps: a new client, a check, a limit and a card. */
const signs: ((g: CanvasRenderingContext2D) => void)[] = [
  (g) => {
    g.beginPath();
    g.arc(0, -16, 17, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(-33, 38);
    g.bezierCurveTo(-33, 2, 33, 2, 33, 38);
    g.fill();
  },
  (g) => {
    g.beginPath();
    g.moveTo(0, -40);
    g.quadraticCurveTo(18, -27, 34, -27);
    g.quadraticCurveTo(36, 22, 0, 42);
    g.quadraticCurveTo(-36, 22, -34, -27);
    g.quadraticCurveTo(-18, -27, 0, -40);
    g.moveTo(-14, 1);
    g.lineTo(-3, 13);
    g.lineTo(17, -11);
    g.stroke();
  },
  (g) => {
    g.beginPath();
    g.arc(0, 14, 34, Math.PI, 0);
    g.moveTo(0, 14);
    g.lineTo(18, -10);
    g.stroke();
    g.beginPath();
    g.arc(0, 14, 7, 0, TAU);
    g.fill();
  },
  (g) => {
    g.beginPath();
    g.roundRect(-40, -27, 80, 54, 10);
    g.stroke();
    g.fillRect(-40, -13, 80, 13);
    g.fillRect(-28, 10, 22, 7);
  },
];

function signTexture(i: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d")!;
  const [cloth, thread] = [["#0f8296", "#c92b26", "#7d2a66", "#c97d16"][i], "#fdf1da"];
  g.fillStyle = "#f0b64a";
  g.beginPath();
  g.arc(128, 128, 126, 0, TAU);
  g.fill();
  g.fillStyle = cloth;
  g.beginPath();
  g.arc(128, 128, 110, 0, TAU);
  g.fill();
  g.translate(128, 128);
  g.scale(1.55, 1.55);
  g.strokeStyle = g.fillStyle = thread;
  g.lineWidth = 9;
  g.lineCap = g.lineJoin = "round";
  signs[i](g);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Wind-up camels on a loop. Once the key is turned, the work goes round by itself. */
export class Caravan extends Sight {
  private readonly bodies: InstancedMesh;
  private readonly keys: InstancedMesh;
  private readonly wheels: InstancedMesh;
  private readonly lamps: { material: MeshStandardMaterial; mark: MeshStandardMaterial; at: number }[] = [];
  private readonly holder = new Object3D();
  private readonly child = new Object3D();
  private readonly place = new Vector3();
  private readonly next = new Vector3();
  private run = 0;

  constructor(spot: Spot) {
    super(spot);
    const { atmosphere, kit } = spot;
    const wood = `
      float grain = texture2D(uNoise, vec2(vAt.y * 1.7 + vAt.x * 0.9, vAt.z * 0.35) * 2.2).a;
      float rings = texture2D(uNoise, vec2(vAt.y * 5.0 + vAt.x * 3.0, vAt.z * 0.5)).g;`;
    const toy = prop(atmosphere, { color: "#ffffff", vertexColors: true, roughness: 0.52, envMapIntensity: 0.5 }, {
      key: "camel",
      color: `${wood}
        vec3 body = mix(${ink("#d79a5a")}, ${ink("#a9672f")}, smoothstep(0.35, 0.75, rings * 0.7 + grain * 0.4));
        // Dark wool on the humps, the throat and the top of the head.
        float hump = smoothstep(0.69, 0.75, vAt.y + (grain - 0.5) * 0.05) * step(vAt.z, 0.36);
        float throat = smoothstep(0.035, -0.015, vAt.y - 0.5 - (vAt.z - 0.42) * 0.75 + (grain - 0.5) * 0.06) * smoothstep(0.29, 0.34, vAt.z) * step(0.3, vAt.y);
        float crown = smoothstep(0.895, 0.91, vAt.y) * step(0.5, vAt.z) * step(abs(vAt.x), 0.038);
        body = mix(body, ${ink("#5a2c1a")} * (0.7 + 0.6 * grain), clamp(hump + throat + crown, 0.0, 1.0));
        // A red rug between the humps, with gold edges.
        float along = abs(vAt.z + 0.006);
        float rug = step(along, 0.098) * step(0.44, vAt.y) * step(vAt.y, 0.74);
        float trim = max(step(0.082, along), step(vAt.y, 0.462));
        float dots = smoothstep(0.024, 0.019, length(vec2(mod(vAt.z + 0.031, 0.05) - 0.025, vAt.y - 0.52)));
        vec3 cloth = mix(${ink("#c92b26")}, ${ink("#f3c15c")}, max(trim, dots));
        body = mix(body, cloth, rug);
        // The board under its feet, and two eyes.
        body = mix(body, ${ink("#0f8296")} * (0.8 + 0.3 * grain), step(vAt.y, 0.126));
        float eye = length(vec2(vAt.y - 0.862, vAt.z - 0.622));
        body = mix(body, vec3(0.02, 0.01, 0.01), smoothstep(0.0165, 0.0135, eye) * step(0.03, abs(vAt.x)));
        body = mix(body, vec3(1.6), smoothstep(0.0055, 0.004, length(vec2(vAt.y - 0.867, vAt.z - 0.626))) * step(0.03, abs(vAt.x)));
        diffuseColor.rgb = body;`,
    });
    const painted = prop(atmosphere, { color: "#ffffff", vertexColors: true, roughness: 0.5 }, {
      key: "wheel",
      color: `
        float r = length(vAt.yz);
        float spoke = smoothstep(0.5, 0.42, abs(fract(atan(vAt.y, vAt.z) * 0.9549) - 0.5) * 2.0 - 0.35);
        diffuseColor.rgb = r > 0.066 ? ${ink("#7a3a1c")} : r < 0.026 ? ${ink("#f0b64a")} : mix(${ink("#c92b26")}, ${ink("#f3d9a4")}, spoke);`,
    });
    const brass = prop(atmosphere, { color: TONES.gold, vertexColors: true, metalness: 0.85, roughness: 0.3 }, { key: "prop" });
    this.bodies = new InstancedMesh(kit("camel"), toy, CAMELS);
    this.keys = new InstancedMesh(kit("key"), brass, CAMELS);
    this.wheels = new InstancedMesh(kit("wheel"), painted, CAMELS * 4);
    for (const mesh of [this.bodies, this.keys, this.wheels]) {
      mesh.frustumCulled = false;
      this.add(mesh);
    }

    // The track: planks on two rails.
    const plank = prop(atmosphere, { color: "#8a5230", roughness: 0.85 }, { key: "plank", color: `${wood}\ndiffuseColor.rgb *= 0.7 + 0.5 * grain;` });
    const count = 42;
    const planks = new InstancedMesh(new RoundedBoxGeometry(0.62 * SIZE, 0.045, 0.17, 2, 0.015), plank, count);
    for (let i = 0; i < count; i++) {
      this.stand((i + 0.5) / count, 0.02);
      this.holder.rotateY(Math.sin(i * 7.3) * 0.05);
      this.holder.updateMatrix();
      planks.setMatrixAt(i, this.holder.matrix);
    }
    planks.frustumCulled = false;
    this.add(planks);
    const rail = new CatmullRomCurve3(Array.from({ length: 28 }, (_, i) => this.loop(i / 28).clone()), true);
    for (const s of [-1, 1]) {
      const line = rail.getPoints(120).slice(0, -1);
      const shifted = line.map((p, i) => {
        const q = line[(i + 1) % line.length];
        const [dx, dz] = [q.x - p.x, q.z - p.z];
        const l = Math.hypot(dx, dz) || 1;
        return new Vector3(p.x + (dz / l) * 0.185 * SIZE * s, p.y + 0.052, p.z - (dx / l) * 0.185 * SIZE * s);
      });
      this.add(new Mesh(new RailGeometry(shifted), brass));
    }
    this.mow(this.loop(0).clone().add(this.loop(0.5)).multiplyScalar(0.5), 3.2, 0.16);

    // The gates, each with a round sign that faces the reader.
    const frame = prop(atmosphere, { color: "#ffffff", vertexColors: true, roughness: 0.6 }, {
      key: "gate",
      color: `
        float at = vAt.y < 1.0 ? vAt.y : 1.0 + abs(atan(vAt.x, vAt.y - 1.0)) * 0.45;
        diffuseColor.rgb = mix(${ink("#c92b26")}, ${ink("#f3e4cb")}, step(0.5, fract(at * 4.6 + (vAt.x > 0.0 ? 0.0 : 0.5))));
        if (vAt.y > 1.44 || (abs(vAt.y - 1.0) < 0.07 && abs(vAt.x) > 0.43)) diffuseColor.rgb = ${ink("#f0b64a")};`,
    });
    for (let i = 0; i < STEPS; i++) {
      const at = i / STEPS + 0.056;
      const gate = new Group();
      const arch = new Mesh(kit("gate"), frame);
      this.stand(at);
      gate.position.copy(this.holder.position);
      arch.rotation.y = this.holder.rotation.y;
      gate.scale.setScalar(SIZE);
      const texture = signTexture(i);
      const mark = prop(atmosphere, { map: texture, emissiveMap: texture, emissive: "#ffffff", emissiveIntensity: 0, roughness: 0.7, side: DoubleSide, transparent: true, alphaTest: 0.5 }, { key: "sign" });
      const sign = new Mesh(new PlaneGeometry(0.62, 0.62), mark);
      const back = new Mesh(new CylinderGeometry(0.3, 0.3, 0.05, 32).rotateX(Math.PI / 2).translate(0, 0, -0.03), prop(atmosphere, { color: TONES.wood, roughness: 0.7 }, { key: "prop" }));
      const board = new Group().add(sign, back);
      board.position.y = 1.8;
      board.rotation.y = this.facing;
      const lamp = prop(atmosphere, { color: "#ffcf8a", emissive: "#ff9a3a", emissiveIntensity: 0, roughness: 0.4 }, { key: "prop" });
      gate.add(arch, board);
      this.lamps.push({ material: lamp, mark, at });
      this.add(gate);
    }
  }

  /** A point on the loop, by its share of the way round. */
  private loop(t: number) {
    const a = t * TAU;
    return this.place.copy(this.at(4.35 + Math.cos(a) * WIDE, 3.7 + Math.sin(a) * DEEP));
  }

  /** Puts the holder on the loop, facing the way it goes. */
  private stand(t: number, up = 0) {
    const from = this.holder.position.copy(this.loop(t));
    this.next.copy(this.loop(t + 0.004));
    from.y += up;
    this.holder.rotation.set(0, Math.atan2(this.next.x - from.x, this.next.z - from.z), 0);
    this.holder.scale.setScalar(1);
    this.holder.updateMatrix();
  }

  play({ into, past }: Cue, time: number, dt: number) {
    const going = smoothstep(0.3, 0.6, into);
    this.run += dt * going * 0.034;
    const base = this.run + into * 0.12 + past * 0.1;
    const { holder, child } = this;
    for (let i = 0; i < CAMELS; i++) {
      const t = base + i / CAMELS;
      this.stand(t, 0.08);
      holder.rotation.z = Math.sin(time * 5 + i * 2) * 0.02 * going;
      holder.scale.setScalar(SIZE);
      holder.updateMatrix();
      this.bodies.setMatrixAt(i, holder.matrix);
      child.position.set(0, 0.76, -0.006);
      child.rotation.set(0, i + base * 90, 0);
      child.updateMatrix();
      child.matrix.premultiply(holder.matrix);
      this.keys.setMatrixAt(i, child.matrix);
      for (let w = 0; w < 4; w++) {
        const right = w % 2 ? 1 : -1;
        child.position.set(right * 0.186, 0.085, w < 2 ? 0.26 : -0.26);
        // One turn of the wheel for each length of its rim.
        child.rotation.set((base * TAU * (WIDE + DEEP)) / 2 / (0.085 * SIZE), right > 0 ? 0 : Math.PI, 0, "YXZ");
        if (right < 0) child.rotation.x *= -1;
        child.updateMatrix();
        child.matrix.premultiply(holder.matrix);
        this.wheels.setMatrixAt(i * 4 + w, child.matrix);
      }
    }
    for (const mesh of [this.bodies, this.keys, this.wheels]) mesh.instanceMatrix.needsUpdate = true;
    // A sign lights up while a camel walks under it.
    for (const { mark, at } of this.lamps) {
      const gap = Math.abs(((((at - base) * CAMELS) % 1) + 1.5) % 1 - 0.5) / CAMELS;
      mark.emissiveIntensity = going * (0.22 + 1.5 * clamp(1 - gap / 0.05));
    }
  }
}

/** A thin round rail along a closed line of points. */
class RailGeometry extends CylinderGeometry {
  constructor(line: Vector3[]) {
    const sides = 6;
    super(0.018, 0.018, 1, sides, line.length, true);
    const p = this.getAttribute("position");
    const n = this.getAttribute("normal");
    const dir = new Vector3();
    const out = new Vector3();
    const up = new Vector3();
    for (let j = 0; j <= line.length; j++) {
      const at = line[j % line.length];
      dir.subVectors(line[(j + 1) % line.length], line[(j - 1 + line.length) % line.length]).normalize();
      out.set(dir.z, 0, -dir.x).normalize();
      up.crossVectors(dir, out);
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * TAU;
        const k = j * (sides + 1) + i;
        const [c, s] = [Math.cos(a), -Math.sin(a)];
        n.setXYZ(k, out.x * c + up.x * s, out.y * c + up.y * s, out.z * c + up.z * s);
        p.setXYZ(k, at.x + n.getX(k) * 0.018, at.y + n.getY(k) * 0.018, at.z + n.getZ(k) * 0.018);
      }
    }
  }
}
