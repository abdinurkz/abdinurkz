import {
  Color, DirectionalLight, HalfFloatType, HemisphereLight, Object3D, PCFShadowMap, PerspectiveCamera, PMREMGenerator, PointLight, Raycaster,
  Scene, Vector2, Vector3, Vector4, WebGLRenderer, type Mesh, type ShadowMaterial, type Texture,
} from "three";
import {
  BlendFunction, BloomEffect, EffectComposer, EffectPass, NoiseEffect, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from "postprocessing";
import { Atmosphere, MAX_BEACONS } from "./atmosphere";
import { Beacon, createBoulder, type BannerStyle } from "./beacon";
import { Constellation } from "./constellation";
import { Director, STARS_TURN, type Moment } from "./director";
import { createMotes, createSparks } from "./fire";
import { createMountains, createShadowPatch, Ground, landUniforms, MAX_CLEARINGS, type LandUniforms } from "./ground";
import { heroUniforms } from "./hero/materials";
import { Nur, type Action } from "./hero/Nur";
import { Land, layoutFor, YURT_RADIUS } from "./land";
import { createAppleTree, Eagle } from "./life";
import { clamp, damp, lerp, smoothstep } from "./math";
import { Name } from "./name";
import { restOf, type Plan } from "./plan";
import type { Fire } from "./props";
import { Governor, type Quality } from "./quality";
import { Screen } from "./screen";
import { createSight, loadKit, type Kit, type Sight, type SightName } from "./sights";
import { createSky, noiseTexture } from "./sky";
import { createFeatherGrass, createGrass, createTulips, type Field } from "./vegetation";
import { Yurt } from "./yurt";

/** A fire on the road: its banner, and what stands beside it. */
export type FireStyle = BannerStyle & { sight?: SightName };

export type WorldOptions = {
  canvas: HTMLCanvasElement;
  plan: Plan;
  name: string;
  /** The fires on the road, in order. */
  fires: FireStyle[];
  /** How many names the constellation carries. */
  stars: number;
  pictures: { texture: Texture; tint: string }[];
  quality: Quality;
  onLoad?: (done: number) => void;
};

/** What there is to hear in the world at one moment. */
export type Heard = {
  /** How near the closest fire is, from 0 to 1, and its place in the window, from -1, left, to 1, right. */
  fire: number;
  side: number;
  wind: number;
  /** These only count, so that a change in them is something to hear. */
  steps: number;
  lit: number;
  stars: number;
  strikes: number;
  cheers: number;
};

const NEAR_FIELD = 25;
const FAR_FIELD = 84;
/** Sights further along the road than this are neither drawn nor moved, in metres. */
const SEEN_FROM = 50;
/** Windows narrower than this, as a share of their height, are framed as tall ones. The styles of the page use the same number. */
const TALL = 1.1;
/** The most milliseconds that drawing may take. A screen shows 60 frames a second, so this leaves 2 of its 16 for the rest of the page. */
const BUDGET = 14.5;

/** The whole scene. Each frame is drawn from one number: how far the story has come. */
export class World {
  readonly camera = new PerspectiveCamera(38, 1, 0.12, 900);
  readonly director: Director;
  readonly constellation: Constellation;
  /** How much Nur has turned into the elder, from 0 to 1. */
  elder = 0;
  /** How hard the drums of the music strike at this moment, from 0 to 1. The fires answer them. */
  pulse = 0;
  readonly heard: Heard = { fire: 0, side: 0, wind: 0, steps: 0, lit: 0, stars: 0, strikes: 0, cheers: 0 };
  /** The visitor's pointer, from -1 to 1 on both axes. */
  readonly pointer = new Vector2(0, 0);
  pointerActive = false;

  private readonly scene = new Scene();
  private readonly atmosphere = new Atmosphere();
  private readonly land: Land;
  private readonly landUniforms: LandUniforms;
  private readonly ground: Ground;
  private readonly renderer: WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloom: BloomEffect;
  private readonly sun = new DirectionalLight("#fff", 1);
  private readonly fill = new HemisphereLight("#fff", "#333", 1);
  /** Real lights are costly, so two of them move between all the fires. */
  private readonly fireLights = [0, 1].map(() => new PointLight("#ff9a4a", 0, 26, 1.3));
  private readonly beacons: Beacon[];
  private readonly sights: { sight: Sight; fire: number; s: number }[] = [];
  private readonly yurt: Yurt;
  private readonly screen: Screen;
  private readonly eagle: Eagle;
  private readonly tree: Object3D;
  private readonly fields: { field: Field; size: number }[];
  private readonly shadowPatch: Mesh;
  private readonly motes: ReturnType<typeof createMotes>;
  private readonly pointScale = { value: 1000 };
  private readonly governor: Governor;
  private readonly vignette = new VignetteEffect({ offset: 0.24, darkness: 0.52 });
  private readonly skies: { hour: number; texture: Texture }[] = [];
  /** What can't be seen from inside the yurt. */
  private readonly outside: Object3D[];
  /** The yurt and the fires stay out of the first view. */
  private readonly reveal: number;
  private readonly boulder: Mesh;
  private readonly size = { width: 1, height: 1 };
  private readonly ray = new Raycaster();
  private readonly v = new Vector3();
  private readonly w = new Vector3();
  private time = 0;
  private lastS: number | null = null;
  private speed = 0;
  private back = 0;
  private burst = 0;
  private pointerPower = 0;

  static async create(options: WorldOptions) {
    let done = 0;
    const step = <T,>(work: Promise<T>) => work.then((result) => {
      options.onLoad?.((done += 1 / 3));
      return result;
    });
    const atmosphere = new Atmosphere();
    const [nur, name, kit] = await Promise.all([
      step(Nur.load("/models/nur.glb", { furLayers: options.quality.fur, textureScale: options.quality.texture })),
      step(Name.load("/models/name.glb", options.name, atmosphere)),
      step(loadKit("/models/road.glb")),
    ]);
    return new World(options, atmosphere, nur, name, kit);
  }

  private constructor(private readonly options: WorldOptions, atmosphere: Atmosphere, private readonly nur: Nur, private readonly name: Name, kit: Kit) {
    const { quality, plan, fires } = options;
    this.governor = new Governor(quality);
    this.atmosphere = atmosphere;
    atmosphere.uniforms.uNoise.value = noiseTexture();
    this.renderer = new WebGLRenderer({ canvas: options.canvas, antialias: false, stencil: false, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    // Asking for the errors of a shader makes the page wait for it.
    this.renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";

    const land = (this.land = new Land(layoutFor(fires.length)));
    const ground = (this.landUniforms = landUniforms(land, name.shadow));
    const director = (this.director = new Director(plan, land));
    const { scene } = this;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(quality.shadow, quality.shadow);
    Object.assign(this.sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 60 });
    this.sun.shadow.bias = -0.0007;
    this.sun.shadow.normalBias = 0.02;
    scene.add(this.sun, this.sun.target, this.fill, ...this.fireLights);

    const mountains = createMountains(land, atmosphere, quality.detail);
    this.ground = new Ground(land, atmosphere, ground, quality.step);
    this.shadowPatch = createShadowPatch(ground, new Vector3());
    scene.add(createSky(atmosphere), mountains, this.ground, this.shadowPatch, nur, name);

    this.beacons = fires.map((style, i) => {
      const beacon = new Beacon(i, style, atmosphere, director.sides[i]);
      const at = director.places[i];
      beacon.place(at.x, at.y, at.z);
      scene.add(beacon);
      return beacon;
    });
    const sparks = createSparks(
      this.beacons.map((b) => b.bowl.clone().add(b.position)), this.beacons.map((b) => b.power), atmosphere, quality.sparks, this.pointScale,
    );

    fires.forEach(({ sight: which }, i) => {
      if (!which) return;
      const foot = director.places[i];
      const sight = createSight(which, { atmosphere, land, kit, foot, flame: this.beacons[i].flame, side: director.sides[i], scale: this.pointScale });
      this.sights.push({ sight, fire: i, s: land.layout.beacons[i] });
      scene.add(sight);
    });

    const floor = land.height(0, -land.layout.yurt);
    this.yurt = new Yurt(atmosphere);
    this.yurt.place(0, floor, -land.layout.yurt);
    const clearings = [new Vector4(0, -land.layout.yurt, YURT_RADIUS, 0), ...this.sights.flatMap(({ sight }) => sight.clearings)];
    clearings.slice(0, MAX_CLEARINGS).forEach((place, i) => ground.uClearings.value[i].copy(place));
    this.screen = new Screen(atmosphere);
    this.screen.position.set(0, 2.32, -0.55);
    this.constellation = new Constellation(options.stars, atmosphere, 19, this.pointScale);
    this.constellation.position.copy(this.yurt.position);
    this.constellation.rotation.y = STARS_TURN;
    this.yurt.add(this.screen);
    scene.add(sparks, this.yurt, this.constellation);

    this.boulder = createBoulder(atmosphere);
    scene.add(this.boulder);
    this.tree = createAppleTree(atmosphere, quality.detail);
    this.tree.position.copy(director.tree);
    this.eagle = new Eagle(atmosphere);
    this.eagle.scale.setScalar(1.5);
    scene.add(this.tree, this.eagle);

    this.fields = [
      { field: createGrass(quality.grass, NEAR_FIELD, false, atmosphere, ground), size: NEAR_FIELD },
      { field: createGrass(quality.farGrass, FAR_FIELD, true, atmosphere, ground), size: FAR_FIELD },
      { field: createFeatherGrass(quality.feathers, 46, atmosphere, ground), size: 46 },
      { field: createTulips(quality.tulips, 34, atmosphere, ground), size: 34 },
    ];
    for (const { field } of this.fields) scene.add(field);
    this.motes = createMotes(quality.motes, atmosphere, this.pointScale);
    scene.add(this.motes.points);
    this.outside = [mountains, this.ground, name, ...this.fields.map((f) => f.field), sparks, this.motes.points];
    this.reveal = plan.beats[0].end + 0.3;

    this.bakeSkies();
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.92, luminanceSmoothing: 0.25, intensity: 0.85, radius: 0.72, levels: 7 });
    const grain = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
    grain.blendMode.opacity.value = 0.04;
    this.composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType, multisampling: quality.samples });
    this.composer.addPass(new RenderPass(scene, this.camera));
    this.composer.addPass(new EffectPass(this.camera, this.bloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), this.vignette, grain));
    // The glow is soft, so half of the pixels are enough for it.
    this.bloom.luminancePass.resolution.scale = 0.5;
    // Nothing reads the depth of the finished scene, and keeping it is slow on some graphics chips.
    Object.assign(this.composer.inputBuffer, { resolveDepthBuffer: false, storeMultisampledDepthBuffer: false });
  }

  /**
   * Gets everything ready behind the first picture, so that nothing has to stop and load on the way. It also finds
   * out how fast this device is, on the scenes that take the most work.
   */
  async prepare() {
    const { renderer, scene, camera, composer, governor } = this;
    const stops = this.options.plan.beats.map(restOf);
    this.set(stops[stops.length - 1], 0);
    renderer.setRenderTarget(composer.inputBuffer);
    const compiled = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await compiled;
    for (const stop of stops.toReversed()) {
      // A slow frame gets a second chance, because at first a scene still has things to load.
      while ((await this.measure(stop)) > BUDGET && (await this.measure(stop)) > BUDGET && governor.lower()) this.applyStep();
    }
  }

  /** Draws a frame, and says how many milliseconds of work it was. */
  private async measure(time: number) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    // Some browsers tell how long the graphics chip was busy. In the others, the time of the whole frame has to do.
    const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    const query = timer && gl.createQuery();
    const from = performance.now();
    if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    this.frame(time, 0);
    if (query) gl.endQuery(timer.TIME_ELAPSED_EXT);
    // Reading a pixel makes the browser wait until the frame is drawn.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    const whole = performance.now() - from;
    await new Promise((resume) => setTimeout(resume));
    if (!query) return whole;
    const known = gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(timer.GPU_DISJOINT_EXT);
    const busy = known ? gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6 : whole;
    gl.deleteQuery(query);
    return Math.min(busy, whole);
  }

  /** Small blurred copies of the sky for reflections on brass and glass, one for each part of the night. */
  private bakeSkies() {
    const maker = new PMREMGenerator(this.renderer);
    const scene = new Scene();
    scene.add(createSky(this.atmosphere));
    for (const hour of [0, 0.42, 0.8, 0.95]) {
      this.atmosphere.set(hour);
      this.skies.push({ hour, texture: maker.fromScene(scene, 0.02, 1, 600).texture });
    }
    maker.dispose();
  }

  resize(width: number, height: number, ratio: number) {
    Object.assign(this.size, { width, height });
    const tall = width / height < TALL;
    this.name.arrange(tall, this.landUniforms.uLettersBox.value);
    this.director.frame({ tall, aspect: width / height, nameWidth: this.name.width, nameTall: this.name.tall });
    this.boulder.position.copy(this.director.boulder);
    this.screen.scale.setScalar(tall ? 0.76 : 1);
    const spread = tall ? 0.72 : 1;
    this.constellation.scale.set(spread, 1, spread);
    this.constellation.updateMatrixWorld();
    this.governor.fit(ratio);
    this.applyStep();
  }

  private applyStep() {
    const { pixels, samples, plants } = this.governor.step;
    this.renderer.setPixelRatio(pixels);
    this.composer.multisampling = samples;
    this.composer.setSize(this.size.width, this.size.height, false);
    for (const { field } of this.fields) field.geometry.instanceCount = Math.round(field.userData.full * plants);
  }

  /** Draws one frame. `time` is the place in the story and `dt` the seconds since the last frame. */
  frame(time: number, dt: number) {
    if (dt > 0 && this.governor.sample(dt * 1000)) this.applyStep();
    const step = Math.min(dt, 0.1);
    this.set(time, step);
    this.renderer.info.reset();
    this.composer.render(step);
  }

  /** Moves everything to its place at this point in the story. */
  private set(time: number, step: number) {
    this.time += step;
    const { atmosphere, nur } = this;
    const u = atmosphere.uniforms;
    u.uTime.value = this.time;
    const m = this.director.at(time);
    atmosphere.set(m.hour);
    u.uSpring.value = m.spring;

    this.placeNur(m, step);
    this.placeCamera(time, m);
    this.light(m);

    this.name.glow.value = m.letters;
    this.name.nurGlow.value = m.nurLetters;
    this.name.sweep.value = m.sweep;
    // From the last hill the name is seen from behind, so by then it has turned around.
    this.name.rotation.y = m.tree ? Math.PI : 0;
    this.boulder.visible = m.nur.s < 20;
    this.yurt.visible = time > this.reveal;
    for (const beacon of this.beacons) beacon.visible = time > this.reveal;
    for (const { sight, fire, s } of this.sights) {
      sight.visible = time > this.reveal && !m.inside && Math.abs(m.nur.s - s) < SEEN_FROM;
      if (sight.visible) sight.play(m.fires[fire], this.time, step);
    }
    this.yurt.set(m.door, m.hearth, clamp((m.hour - 0.68) / 0.12), this.time);
    this.constellation.shown.value = m.stars;
    this.constellation.visible = m.stars > 0.001;
    this.showScreen(m);
    this.tree.visible = m.tree > 0;
    this.eagle.visible = m.hour < 0.2 || m.tree > 0;
    this.eagle.fly(m.tree ? this.v.copy(this.director.tree).add(this.w.set(-9, 9, 20)) : this.v.set(-4, 11, -26), m.tree ? 9 : 12, this.time);
    for (const thing of this.outside) thing.visible = !m.inside;
    this.ground.look(this.camera);

    for (const { field, size } of this.fields) {
      const ahead = this.camera.getWorldDirection(this.v);
      ahead.y = 0;
      ahead.normalize();
      field.material.uniforms.uCenter.value.set(this.camera.position.x + ahead.x * size * 0.4, this.camera.position.z + ahead.z * size * 0.4);
    }
    const { uniforms } = this.motes;
    Object.assign(uniforms.uCenter.value, { x: nur.position.x, y: nur.position.y, z: nur.position.z });
    uniforms.uNight.value = m.spring > 0.3 ? 0 : 1;
    uniforms.uAmount.value = m.spring > 0.3 ? smoothstep(0.6, 1, m.spring) : smoothstep(0.1, 0.24, m.hour);

    this.listen(m);

    this.vignette.darkness = lerp(0.52, 0.12, m.spring);
  }

  private placeNur(m: Moment, dt: number) {
    const { nur } = this;
    const { x, y, z, yaw, s } = m.nur;
    const moved = this.lastS === null ? 0 : s - this.lastS;
    // Jumps in the story shouldn't look like a sprint.
    const jumped = Math.abs(moved) > 3;
    this.lastS = s;
    if (dt > 0) this.speed = jumped ? 0 : damp(this.speed, moved / dt, 9, dt);
    // Nur turns around when the reader scrolls back.
    this.back = jumped ? 0 : damp(this.back, this.speed < -0.35 ? 1 : 0, 7, dt);
    const pace = Math.abs(this.speed);
    nur.speed = Math.min(pace, 5);
    nur.walked += Math.min(Math.abs(moved), 1) / Math.max(1, pace / 2.6);
    nur.position.set(x, y, z);
    nur.rotation.y = yaw + this.back * Math.PI;
    this.burst = Math.max(0, this.burst - dt);
    const cheer = Math.max(m.acts.cheer, this.burst > 0 ? 1 : 0);
    for (const [action, weight] of Object.entries(m.acts) as [Action, number][]) nur.act(action, action === "cheer" ? cheer : weight * (1 - Math.min(1, this.burst * 4) * (action === "sit" ? 0 : 1)));
    nur.face = this.burst > 0 ? "laugh" : m.nur.face;
    nur.elder = Math.max(m.nur.elder, this.elder);
    nur.lanternPower = m.nur.lantern + (this.burst > 0 ? 0.8 : 0);
    heroUniforms.uThread.value = m.nur.thread;
    if (jumped) nur.settle();

    // Nur looks at the visitor's pointer, or at the camera.
    const reach = this.pointerActive ? 1 : 0;
    this.pointerPower = damp(this.pointerPower, reach, 3, dt);
    this.v.set(this.pointer.x * 0.9, this.pointer.y * 0.9, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    nur.gaze.copy(this.camera.position).addScaledVector(this.v, 3.4 * this.pointerPower);
    const talking = Math.max(m.acts.wave, m.acts.cheer * 0.7, m.acts.sit * 0.35, this.burst > 0 ? 1 : 0);
    nur.gazeWeight = clamp(talking + this.pointerPower * 0.45);
    nur.update(dt);
    this.atmosphere.uniforms.uHero.value.copy(nur.position);
    const lantern = this.atmosphere.uniforms.uLantern.value;
    lantern.set(nur.lanternWorld.x, nur.lanternWorld.y, nur.lanternWorld.z, nur.lanternPower);
  }

  private placeCamera(time: number, m: Moment) {
    const { camera } = this;
    const { width, height } = this.size;
    const view = this.director.look(time);
    const calm = 1 - m.inside * 0.6;
    const turn = view.turn - this.pointer.x * 0.035 * this.pointerPower * calm + Math.sin(this.time * 0.21) * 0.006;
    const rise = view.rise - this.pointer.y * 0.018 * this.pointerPower * calm + Math.sin(this.time * 0.17 + 1) * 0.004;
    camera.position.set(
      view.target.x + Math.sin(turn) * Math.cos(rise) * view.far,
      view.target.y + Math.sin(rise) * view.far,
      view.target.z + Math.cos(turn) * Math.cos(rise) * view.far,
    );
    camera.up.set(0, 1, 0);
    if (!m.inside) {
      const land = this.land.height(camera.position.x, camera.position.z) + 0.42;
      camera.position.y = Math.max(camera.position.y, land);
    }
    this.v.set(-Math.sin(turn) * Math.cos(rise), -Math.sin(rise), -Math.cos(turn) * Math.cos(rise));
    camera.lookAt(this.w.copy(camera.position).add(this.v));
    camera.fov = view.fov;
    camera.aspect = width / height;
    camera.setViewOffset(width, height, (-view.at[0] * width) / 2, (view.at[1] * height) / 2, width, height);
    camera.updateMatrixWorld();
    this.pointScale.value = (height * this.renderer.getPixelRatio()) / (2 * Math.tan((view.fov * Math.PI) / 360));

    // The pointer's place on the land, where it parts the grass.
    const p = this.atmosphere.uniforms.uPointer.value;
    p.w = this.pointerPower;
    if (this.pointerPower > 0.01) {
      this.ray.setFromCamera(this.pointer, camera);
      const { origin, direction } = this.ray.ray;
      const reach = direction.y < -0.01 ? Math.min((origin.y - this.nur.position.y) / -direction.y, 40) : 40;
      this.v.copy(origin).addScaledVector(direction, reach);
      p.set(this.v.x, this.v.y, this.v.z, this.pointerPower);
    }
  }

  private light(m: Moment) {
    const u = this.atmosphere.uniforms;
    const { sun, fill, nur, scene } = this;
    const hidden = 1 - m.inside;
    sun.position.copy(nur.position).addScaledVector(u.uSunDir.value, 24);
    sun.target.position.copy(nur.position);
    sun.color.copy(u.uSunColor.value);
    const strength = Math.max(sun.color.r, sun.color.g, sun.color.b, 0.001);
    sun.color.multiplyScalar(1 / strength);
    sun.intensity = strength * Math.PI * 0.62 * hidden;
    fill.color.copy(u.uSkyLight.value);
    fill.groundColor.copy(u.uGroundLight.value);
    fill.intensity = Math.PI * lerp(0.75, 0.42, m.inside);
    this.shadowPatch.position.set(nur.position.x, 0, nur.position.z);
    this.shadowPatch.visible = !m.inside;
    (this.shadowPatch.material as ShadowMaterial).opacity = clamp(0.16 + strength * 0.13, 0.2, 0.42);
    heroUniforms.uRim.value.copy(u.uSkyLight.value).lerp(u.uGlow.value, 0.35).multiplyScalar(lerp(1.5, 0.8, m.spring) * lerp(1, 0.5, m.inside));

    let sky = this.skies[0];
    for (const s of this.skies) if (Math.abs(s.hour - m.hour) < Math.abs(sky.hour - m.hour)) sky = s;
    scene.environment = sky.texture;
    scene.environmentIntensity = 0.55;

    const fires: Fire[] = [];
    const ahead = this.camera.getWorldDirection(this.w);
    u.uFires.value = 0;
    const burn = (fire: Fire, spread: number) => {
      if (fire.power > 0.01) fires.push(fire);
      // The light of a fire far behind the reader falls on nothing in view, so it fades out and leaves its place to others.
      const { x, y, z } = fire.place;
      const near = smoothstep(-45, -25, this.v.set(x, y, z).sub(this.camera.position).dot(ahead));
      if (u.uFires.value === MAX_BEACONS || near === 0 || (fire.power <= 0.01 && spread <= 0)) return;
      u.uBeacons.value[u.uFires.value].set(x, y, z, (near * fire.power) / 11);
      u.uReach.value[u.uFires.value++] = spread;
    };
    this.beacons.forEach((beacon, i) => {
      beacon.set(m.fires[i].power, this.time, this.pulse);
      beacon.fire.power *= lerp(1, 0.35, m.spring);
      burn(beacon.fire, m.fires[i].reach);
    });
    for (const { sight } of this.sights) if (sight.visible) for (const { fire, spread } of sight.fires) if (fire.power > 0.01) burn(fire, spread);
    if (m.hearth > 0.01) fires.push(this.yurt.fire);
    const pull = ({ place, power }: Fire) => power / (4 + (place.x - nur.position.x) ** 2 + (place.z - nur.position.z) ** 2);
    fires.sort((a, b) => pull(b) - pull(a));
    this.heard.fire = fires[0] ? clamp(pull(fires[0]) / 1.4) : 0;
    this.heard.side = fires[0] ? clamp(this.v.copy(fires[0].place as Vector3).project(this.camera).x, -1, 1) : 0;
    this.fireLights.forEach((light, i) => {
      const fire = fires[i];
      light.intensity = fire?.power ?? 0;
      if (!fire) return;
      light.position.set(fire.place.x, fire.place.y, fire.place.z);
      light.distance = fire.reach;
    });
  }

  private listen(m: Moment) {
    const { heard } = this;
    heard.wind = m.inside ? 0.1 + 0.5 * m.stars : lerp(0.7, 0.5, m.spring);
    heard.steps = this.nur.steps;
    heard.lit = m.fires.filter(({ power }) => power > 0.12).length;
    heard.stars = this.constellation.visible ? this.constellation.lit : 0;
    heard.strikes = this.sights.reduce((sum, { sight }) => sum + sight.strikes, 0);
  }

  private showScreen(m: Moment) {
    const { uniforms } = this.screen;
    const { pictures } = this.options;
    this.screen.visible = m.screen.power > 0.001;
    if (!this.screen.visible) return;
    const [from, to] = [pictures[m.screen.from], pictures[m.screen.to]];
    uniforms.uFrom.value = from.texture;
    uniforms.uTo.value = to.texture;
    uniforms.uTurn.value = m.screen.turn;
    uniforms.uPower.value = m.screen.power;
    uniforms.uTint.value.lerpColors(this.tint.set(from.tint), this.tint2.set(to.tint), m.screen.turn);
  }
  private readonly tint = new Color();
  private readonly tint2 = new Color();

  /** Where a star with a name is on the page, in CSS pixels, and how clearly to show it. */
  star(i: number, out: { x: number; y: number; power: number }) {
    this.constellation.localToWorld(this.v.copy(this.constellation.places[i])).project(this.camera);
    out.x = ((this.v.x + 1) / 2) * this.size.width;
    out.y = ((1 - this.v.y) / 2) * this.size.height;
    out.power = this.constellation.visible && this.v.z < 1 ? this.constellation.strength(i) : 0;
    return out;
  }

  /** Is this point of the page on Nur? Takes the same -1 to 1 axes as `pointer`. */
  touches(point: Vector2) {
    this.ray.setFromCamera(point, this.camera);
    this.v.copy(this.nur.position).y += 0.85;
    return this.ray.ray.distanceSqToPoint(this.v) < 0.55;
  }

  /** A jump and a laugh. */
  cheer() {
    this.burst = 1.5;
    this.heard.cheers++;
  }

  /** The number of triangles in the last frame. */
  get triangles() {
    return this.renderer.info.render.triangles;
  }

  dispose() {
    this.composer.dispose();
    this.renderer.dispose();
  }
}
