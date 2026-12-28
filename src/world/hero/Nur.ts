import {
  Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Object3D, PointLight, Quaternion, SphereGeometry, Vector3,
  type InstancedBufferGeometry, type Material,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { createHeroMaterials, furShells, heroUniforms, type HeroMaterials } from "./materials";

const JOINTS = [
  "hips", "chest", "neck", "arm_L", "arm_R", "forearm_L", "forearm_R", "hand_L", "hand_R",
  "leg_L", "leg_R", "foot_L", "foot_R", "plume", "staff",
] as const;
type Joint = (typeof JOINTS)[number];
type Pose = Partial<Record<Joint, [number, number, number]>> & {
  /** How far the hips sink, in metres. */
  drop?: number;
};

export type Action = "wave" | "raise" | "light" | "sit" | "cheer" | "point";
export type Face = "smile" | "laugh" | "calm";

const damp = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const TAU = Math.PI * 2;
const QUARTER_TURN = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
/** Metres covered by one full step cycle, matched to the leg length so that feet don't slide. */
const STRIDE = 0.82;

/** Held gestures. Each is a set of joint angles that may change over time. */
const gestures: Record<Action, (t: number) => Pose> = {
  wave: (t) => ({
    arm_L: [-0.35, 0.1, 2.35 + Math.sin(t * 7) * 0.1],
    forearm_L: [-0.25, 0, 0.35 + Math.sin(t * 7 + 0.6) * 0.42],
    hand_L: [0, 0, Math.sin(t * 7 + 1.2) * 0.25],
    chest: [0, 0, -0.06 + Math.sin(t * 7) * 0.015],
    neck: [0.02, 0, 0.13],
  }),
  raise: (t) => ({
    arm_R: [-2.2 + Math.sin(t * 1.3) * 0.03, 0, 0.42],
    forearm_R: [-0.34, 0, 0],
    staff: [0.1, 0, 0.1],
    chest: [-0.1, -0.08, 0.05],
    neck: [-0.2, -0.05, 0],
    arm_L: [0.12, 0, 0.3],
  }),
  light: (t) => ({
    arm_R: [-1.5 + Math.sin(t * 2) * 0.02, 0, 0.1],
    forearm_R: [-0.2, 0, 0],
    staff: [0.72, 0, 0.04],
    chest: [0.2, -0.16, 0],
    neck: [-0.24, 0.08, 0],
    leg_L: [-0.32, 0, 0],
    leg_R: [0.3, 0, 0],
    foot_R: [0.18, 0, 0],
    arm_L: [0.45, 0, 0.42],
  }),
  sit: (t) => ({
    drop: 0.262,
    leg_L: [-1.46, -0.2, 0.05],
    leg_R: [-1.46, 0.2, -0.05],
    foot_L: [0.12 + Math.sin(t * 1.9) * 0.12, 0, 0],
    foot_R: [0.12 + Math.sin(t * 1.9 + 2) * 0.12, 0, 0],
    chest: [0.05, 0, 0],
    neck: [0.03, 0, 0],
    arm_L: [-0.55, 0, 0.16],
    forearm_L: [-0.75, 0, -0.2],
    arm_R: [-0.3, 0.3, -0.36],
    forearm_R: [-1.1, 0, 0],
    staff: [0, 0, 0.16],
  }),
  cheer: (t) => ({
    arm_L: [-0.2, 0, 2.7 + Math.sin(t * 9) * 0.12],
    arm_R: [-2.6, 0, 0.5],
    forearm_R: [-0.2, 0, 0],
    staff: [-0.1, 0, 0.3 + Math.sin(t * 9) * 0.08],
    chest: [-0.12, 0, Math.sin(t * 9) * 0.05],
    neck: [-0.22, 0, 0],
    drop: -Math.abs(Math.sin(t * 5.2)) * 0.16,
    leg_L: [-0.15 * Math.abs(Math.sin(t * 5.2)), 0, 0.1],
    leg_R: [0.25 * Math.abs(Math.sin(t * 5.2)), 0, -0.1],
  }),
  point: (t) => ({
    arm_L: [-1.5 + Math.sin(t * 1.4) * 0.03, 0.35, 0.1],
    forearm_L: [-0.08, 0, 0],
    chest: [0, 0.2, 0],
    neck: [-0.03, 0.1, 0],
  }),
};

/** Turns packed integer positions back into metres from the part's own pivot, which the shaders rely on. */
function unpack(mesh: Mesh) {
  mesh.updateMatrix();
  const packed = mesh.geometry.getAttribute("position");
  const position = new Float32Array(packed.count * 3);
  const v = new Vector3();
  for (let i = 0; i < packed.count; i++) v.fromBufferAttribute(packed, i).applyMatrix4(mesh.matrix).toArray(position, i * 3);
  mesh.geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  mesh.position.set(0, 0, 0);
  mesh.quaternion.identity();
  mesh.scale.set(1, 1, 1);
}

/** The hero: a model, a skeleton moved by code, and the light in the lantern. */
export class Nur extends Group {
  /** Metres walked. Moving this moves the legs. */
  walked = 0;
  speed = 0;
  /** Where to look, in world space. */
  readonly gaze = new Vector3(0, 1, 10);
  gazeWeight = 0;
  face: Face = "smile";
  /** From 0, the traveller, to 1, the white-bearded elder. */
  elder = 0;
  readonly light = new PointLight("#ffcf8a", 0, 11, 1);
  readonly lanternWorld = new Vector3();
  lanternPower = 1;

  private readonly weights = new Map<Action, { now: number; goal: number }>();
  private readonly joints = {} as Record<Joint, Object3D>;
  private readonly rest = new Map<Object3D, Vector3>();
  private readonly angles = new Map<Joint, Vector3>();
  private readonly work = new Map<Joint, Vector3>();
  private nodes = new Map<string, Object3D>();
  private lantern = new Object3D();
  private flame = new Mesh(new SphereGeometry(0.034, 20, 14), new MeshBasicMaterial({ color: new Color(9, 5.6, 2.2) }));
  private time = 0;
  private drop = 0;
  private blinkAt = 2;
  private elderShown = -1;
  private readonly swing = { x: 0, z: 0, vx: 0, vz: 0 };
  private readonly hookBefore = new Vector3();
  private readonly hookSpeed = new Vector3();
  private readonly look = { yaw: 0, pitch: 0 };
  private readonly q = new Quaternion();
  private readonly r = new Quaternion();
  private readonly v = new Vector3();
  private first = true;

  static async load(url: string, options: { furLayers: number; textureScale: number }) {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    return new Nur(gltf.scene, options);
  }

  private constructor(model: Object3D, { furLayers, textureScale }: { furLayers: number; textureScale: number }) {
    super();
    this.name = "Nur";
    const materials = createHeroMaterials(textureScale);
    const meshes: Mesh[] = [];
    model.updateMatrixWorld(true);
    model.traverse((node) => {
      this.nodes.set(node.name, node);
      if (node instanceof Mesh) meshes.push(node);
    });
    for (const mesh of meshes) {
      unpack(mesh);
      this.dress(mesh, materials, furLayers);
    }
    this.add(model);

    for (const name of JOINTS) {
      const node = this.nodes.get(name);
      if (!node) throw new Error(`The model has no joint called ${name}`);
      this.joints[name] = node;
      this.rest.set(node, node.position.clone());
      node.rotation.order = name.startsWith("arm") ? "ZXY" : "YXZ";
      this.angles.set(name, new Vector3());
      this.work.set(name, new Vector3());
    }

    // The staff rides in the right hand, a little above its foot so that it can touch the ground.
    const hand = this.joints.hand_R;
    const staff = this.joints.staff;
    hand.add(staff);
    staff.position.set(0, -0.062, 0.235);
    this.rest.set(staff, staff.position.clone());

    this.lantern = this.nodes.get("lantern")!;
    this.flame.position.y = -0.165;
    this.light.position.y = -0.165;
    this.lantern.add(this.flame, this.light);
    this.showElder(0);
  }

  /** How many times a boot has touched the ground. */
  get steps() {
    return Math.floor((this.walked / STRIDE) * 2 + 0.5);
  }

  /** Starts or stops a gesture. */
  act(action: Action, on: boolean | number) {
    const entry = this.weights.get(action) ?? { now: 0, goal: 0 };
    entry.goal = Number(on);
    this.weights.set(action, entry);
  }

  /** Jumps to the current pose, with no easing from the last one. */
  settle() {
    this.first = true;
  }

  update(dt: number) {
    const time = (this.time += dt);
    heroUniforms.uTime.value = time;
    this.pose(time, dt);
    this.expression(time, dt);
    this.updateWorldMatrix(true, true);
    this.hang(dt);
    this.first = false;
  }

  private pose(time: number, dt: number) {
    const stride = (this.walked / STRIDE) * TAU;
    const pace = Math.min(1, Math.abs(this.speed) / 0.7);
    const run = Math.min(1, Math.max(0, (Math.abs(this.speed) - 1.9) / 2));
    const s = Math.sin(stride);
    const c = Math.cos(stride);
    const breath = Math.sin(time * 1.55);
    const idle = 1 - pace;
    const w = this.work;
    const set = (joint: Joint, x: number, y = 0, z = 0) => w.get(joint)!.set(x, y, z);

    const reach = lerp(0.56, 0.82, run) * pace;
    set("hips", 0.03 * pace + 0.1 * run, -0.1 * s * pace, 0.05 * c * pace + idle * Math.sin(time * 0.6) * 0.012);
    set("chest", 0.03 * pace + 0.12 * run + breath * 0.012, 0.2 * s * pace + idle * Math.sin(time * 0.37) * 0.04, -0.045 * c * pace);
    set("neck", -0.05 * pace - 0.14 * run - breath * 0.014 + idle * Math.sin(time * 0.71) * 0.025, -0.1 * s * pace + idle * Math.sin(time * 0.43 + 1) * 0.08, idle * Math.sin(time * 0.53) * 0.03);
    set("leg_L", -reach * s);
    set("leg_R", reach * s);
    set("foot_L", reach * s * 0.62 - Math.max(0, -c) * 0.1 * pace + Math.max(0, -s) * 0.28 * pace);
    set("foot_R", -reach * s * 0.62 - Math.max(0, c) * 0.1 * pace + Math.max(0, s) * 0.28 * pace);
    set("arm_L", 0.52 * s * pace + 0.04 + breath * 0.01, 0, 0.2 + 0.08 * run + breath * 0.012);
    set("forearm_L", -0.3 - 0.35 * pace * (0.5 - 0.5 * s) - 0.7 * run, 0, 0);
    set("hand_L", 0, 0, 0);
    set("arm_R", -0.22 + 0.1 * s * pace, 0.3, -0.42);
    set("forearm_R", -1.18 + 0.06 * s * pace, 0, 0);
    set("hand_R", 0);
    set("staff", 0.05 + 0.1 * s * pace, 0, 0.13);
    set("plume", 0.16 * s * pace + Math.sin(time * 1.8) * 0.05, 0, 0.1 * c * pace + Math.sin(time * 1.3) * 0.04);

    let drop = (0.012 - 0.03 * Math.abs(c)) * pace - 0.05 * run * Math.abs(c) + idle * (0.004 + breath * 0.003);
    const lift = { L: Math.max(0, c) * lerp(0.055, 0.1, run) * pace, R: Math.max(0, -c) * lerp(0.055, 0.1, run) * pace };

    for (const [action, entry] of this.weights) {
      entry.now = this.first ? entry.goal : damp(entry.now, entry.goal, 6.5, dt);
      if (entry.now < 0.002) continue;
      const pose = gestures[action](time);
      const k = entry.now * entry.now * (3 - 2 * entry.now);
      for (const joint of JOINTS) {
        const target = pose[joint];
        const now = w.get(joint)!;
        if (target) now.set(lerp(now.x, target[0], k), lerp(now.y, target[1], k), lerp(now.z, target[2], k));
      }
      if (pose.drop !== undefined) drop = lerp(drop, pose.drop, k);
      if (action === "sit" || action === "cheer") {
        lift.L *= 1 - k;
        lift.R *= 1 - k;
      }
    }

    this.updateLook(dt);
    const neck = w.get("neck")!;
    neck.x += this.look.pitch;
    neck.y += this.look.yaw * 0.78;
    w.get("chest")!.y += this.look.yaw * 0.2;

    const rate = this.first ? 1e6 : 15;
    for (const joint of JOINTS) {
      const now = this.angles.get(joint)!;
      const goal = w.get(joint)!;
      now.set(damp(now.x, goal.x, rate, dt), damp(now.y, goal.y, rate, dt), damp(now.z, goal.z, rate, dt));
      this.joints[joint].rotation.set(now.x, now.y, now.z);
    }
    this.holdStaff();
    this.drop = damp(this.drop, drop, this.first ? 1e6 : 18, dt);
    const hips = this.rest.get(this.joints.hips)!;
    this.joints.hips.position.y = hips.y - this.drop;
    for (const side of ["L", "R"] as const) {
      const leg = this.joints[`leg_${side}`];
      leg.position.y = this.rest.get(leg)!.y + lift[side];
    }

    // The coat gives way to the legs.
    const hem = heroUniforms.uHem.value;
    const legL = -this.angles.get("leg_L")!.x;
    const legR = -this.angles.get("leg_R")!.x;
    hem[0] = -this.swing.z * 0.03;
    hem[1] = -0.05 * pace * Math.sign(this.speed || 1) - 0.05 * run;
    hem[2] = Math.max(-0.12, Math.min(0.13, legL * 0.13));
    hem[3] = Math.max(-0.12, Math.min(0.13, legR * 0.13));
  }

  /** The staff's angles are given in Nur's own frame, and the wrist bends to match them. */
  private holdStaff() {
    const lean = this.joints.staff.rotation;
    const hand = this.joints.hand_R;
    this.q.setFromEuler(lean).multiply(QUARTER_TURN);
    hand.quaternion.identity();
    for (const name of ["forearm_R", "arm_R", "chest", "hips"] as const) {
      hand.quaternion.multiply(this.r.copy(this.joints[name].quaternion).invert());
    }
    hand.quaternion.multiply(this.q);
    this.joints.staff.rotation.set(Math.PI / 2, 0, 0);
  }

  private updateLook(dt: number) {
    let yaw = 0;
    let pitch = 0;
    if (this.gazeWeight > 0.001) {
      this.v.copy(this.gaze);
      this.worldToLocal(this.v);
      this.v.y -= 1.05;
      yaw = Math.atan2(this.v.x, this.v.z);
      if (Math.abs(yaw) > 2.1) yaw = 0;
      yaw = Math.max(-0.95, Math.min(0.95, yaw)) * this.gazeWeight;
      pitch = Math.max(-0.42, Math.min(0.42, -Math.atan2(this.v.y, Math.hypot(this.v.x, this.v.z)))) * this.gazeWeight;
    }
    const rate = this.first ? 1e6 : 5;
    this.look.yaw = damp(this.look.yaw, yaw, rate, dt);
    this.look.pitch = damp(this.look.pitch, pitch, rate, dt);
  }

  private expression(time: number, dt: number) {
    if (time > this.blinkAt + 0.16) this.blinkAt = time + 1.6 + Math.random() * 3.4;
    const blink = time > this.blinkAt ? Math.sin(((time - this.blinkAt) / 0.16) * Math.PI) : 0;
    const happy = this.face === "laugh";
    const open = Math.max(0.06, (1 - blink) * (happy ? 0.86 : 1));
    const shut = this.elder > 0.5 || this.face === "calm";
    for (const side of ["L", "R"]) {
      const eye = this.nodes.get(`eye_${side}`)!;
      eye.scale.y = open;
      eye.visible = !shut;
      this.nodes.get(`lid_${side}`)!.visible = shut;
      const brow = this.nodes.get(`brow_${side}`)!;
      brow.position.y = (this.browRest[side] ??= brow.position.y) + (happy ? 0.014 : 0) + Math.sin(time * 0.9) * 0.0015;
    }
    this.nodes.get("mouth_smile")!.visible = !happy;
    this.nodes.get("mouth_laugh")!.visible = happy;
    const near = Math.round(this.elder * 100) / 100;
    if (near !== this.elderShown) this.showElder(near);
    void dt;
  }
  private readonly browRest: Record<string, number> = {};

  private showElder(k: number) {
    this.elderShown = k;
    heroUniforms.uElder.value = k;
    const pop = k <= 0 ? 0 : 1 + Math.sin(Math.min(1, k) * Math.PI) * 0.18 - (1 - k);
    for (const name of ["fur_beard", "fur_moustache"]) {
      const node = this.nodes.get(name)!;
      node.visible = k > 0.02;
      node.scale.setScalar(Math.max(0.001, pop));
    }
    for (const side of ["L", "R"]) {
      this.nodes.get(`browElder_${side}`)!.visible = k > 0.5;
      this.nodes.get(`brow_${side}`)!.visible = k <= 0.5;
    }
  }

  /** The lantern hangs from the hook and swings when the hook moves. */
  private hang(dt: number) {
    const hook = this.v;
    this.lantern.getWorldPosition(hook);
    const step = Math.min(dt, 1 / 30);
    if (this.first || dt <= 0) {
      this.swing.x = this.swing.z = this.swing.vx = this.swing.vz = 0;
      this.hookSpeed.set(0, 0, 0);
    } else {
      const vx = (hook.x - this.hookBefore.x) / dt;
      const vz = (hook.z - this.hookBefore.z) / dt;
      const ax = (vx - this.hookSpeed.x) / dt;
      const az = (vz - this.hookSpeed.z) / dt;
      this.hookSpeed.set(vx, 0, vz);
      const pull = 46;
      const cap = (n: number) => Math.max(-26, Math.min(26, n));
      this.swing.vx += (-this.swing.x * pull - this.swing.vx * 2.1 + cap(az) * 1.5) * step;
      this.swing.vz += (-this.swing.z * pull - this.swing.vz * 2.1 - cap(ax) * 1.5) * step;
      this.swing.x = Math.max(-0.9, Math.min(0.9, this.swing.x + this.swing.vx * step));
      this.swing.z = Math.max(-0.9, Math.min(0.9, this.swing.z + this.swing.vz * step));
    }
    this.hookBefore.copy(hook);
    this.lantern.parent!.getWorldQuaternion(this.q).invert();
    this.lantern.rotation.set(this.swing.x + Math.sin(this.time * 1.1) * 0.02, 0, this.swing.z);
    this.lantern.quaternion.premultiply(this.q);
    this.lantern.updateMatrixWorld(true);
    this.flame.getWorldPosition(this.lanternWorld);
    const flicker = 0.92 + 0.05 * Math.sin(this.time * 9.1) + 0.03 * Math.sin(this.time * 23.7);
    this.light.intensity = 1.35 * this.lanternPower * flicker;
    this.flame.scale.setScalar((0.75 + 0.35 * this.lanternPower) * (0.96 + 0.06 * flicker));
  }

  private dress(mesh: Mesh, m: HeroMaterials, furLayers: number) {
    const name = mesh.name.replace(/_mesh$/, "");
    const byName: [RegExp, Material][] = [
      [/^skin/, m.skin], [/^eye/, m.eye], [/^glint/, m.glint], [/^browElder/, m.browElder], [/^(brow|lid)/, m.brow],
      [/^mouth_smile/, m.mouth], [/^mouth_laugh/, m.laugh], [/^tongue/, m.tongue],
      [/^felt_crown/, m.crown], [/^felt_coat/, m.coat], [/^felt_sleeve/, m.cuff], [/^felt_upper/, m.wool],
      [/^cloth_collar/, m.collar], [/^cloth_(sash|knot)/, m.sash], [/^cloth_leg/, m.trousers],
      [/^leather_strap/, m.strap], [/^leather_boot/, m.boot], [/^sole/, m.sole],
      [/^bag/, m.bag], [/^metal_laptop/, m.laptop], [/^plume/, m.plume],
      [/^wood/, m.wood], [/^brass/, m.brass], [/^glass/, m.glass],
      [/^fur_hat/, m.furBase], [/^fur_(beard|moustache)/, m.beardBase],
    ];
    mesh.material = byName.find(([pattern]) => pattern.test(name))?.[1] ?? m.wool;
    mesh.castShadow = !/^(glint|glass|eye|brow|lid|mouth|tongue)/.test(name);
    mesh.receiveShadow = !/^(glint|glass)/.test(name);
    mesh.frustumCulled = false;
    if (name.startsWith("fur_")) {
      const layers = name === "fur_hat" ? furLayers : Math.ceil(furLayers * 0.6);
      const shells = new Mesh(furShells(mesh.geometry, layers) as InstancedBufferGeometry, name === "fur_hat" ? m.fur : m.beard);
      shells.name = `${name}_shells`;
      shells.receiveShadow = true;
      shells.frustumCulled = false;
      mesh.add(shells);
    }
  }
}
