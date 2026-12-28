import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial,
  Vector2, type IUniform,
} from "three";
import { atmosphereGLSL, type Atmosphere } from "./atmosphere";
import { landGLSL, steppeGLSL, type LandUniforms } from "./ground";
import { random } from "./math";

/**
 * Grass, feather grass and tulips. Each kind is one instanced mesh that covers a square around the
 * camera's subject. Plants that fall off one side of the square reappear on the other, so a fixed
 * number of them can cover the whole steppe.
 */
export type Field = Mesh<InstancedBufferGeometry, ShaderMaterial> & { userData: { full: number } };

const fieldGLSL = /* glsl */ `
  attribute vec4 aSeed;
  uniform vec2 uCenter;
  uniform float uSize;
  uniform sampler2D uNoise;
  ${atmosphereGLSL}
  ${landGLSL}
  ${steppeGLSL}
  /**
   * Finds the foot of this plant, and the share of its full size that it has there. It says no to plants out of view
   * and to those with no room to grow, before the costly part of the work. They keep a place outside the picture.
   */
  bool plant(out vec3 root, out float share) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vec2 at = aSeed.xy * uSize;
    at += floor((uCenter - at) / uSize + 0.5) * uSize;
    root = vec3(at.x, landHeight(at), at.y);
    share = 0.0;
    vec4 seen = projectionMatrix * viewMatrix * vec4(root, 1.0);
    vec2 room = vec2(0.9, 1.3) * vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
    if (abs(seen.x) > seen.w + room.x || seen.y > seen.w || seen.y < -seen.w - room.y) return false;
    vec2 d = abs(at - uCenter) / (uSize * 0.5);
    share = (1.0 - smoothstep(0.72, 0.98, max(d.x, d.y))) * mayGrow(at);
    return share > 0.0;
  }
  vec2 windAt(vec2 xz) {
    float gust = texture2D(uNoise, xz * 0.011 + uTime * vec2(-0.021, 0.013)).r;
    float flutter = texture2D(uNoise, xz * 0.06 + uTime * vec2(-0.07, 0.04)).g;
    return vec2(0.86, 0.5) * ((gust - 0.36) * 1.5 + (flutter - 0.5) * 0.7);
  }
  /** Pushes plants away from the hero's feet and the visitor's pointer. */
  vec2 brush(vec2 xz) {
    vec2 a = xz - uHero.xz;
    vec2 b = xz - uPointer.xz;
    float da = length(a) + 0.001;
    float db = length(b) + 0.001;
    return a / da * smoothstep(0.75, 0.1, da) * 1.1 + b / db * smoothstep(1.7, 0.0, db) * uPointer.w * 0.9;
  }
  float heroShade(vec3 p) {
    vec2 a = p.xz - uHero.xz;
    return 1.0 - 0.55 * exp(-dot(a, a) * 5.0);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  void main() { gl_FragColor = vec4(vColor, 1.0); }
`;

function field(
  base: BufferGeometry, count: number, size: number, atmosphere: Atmosphere, land: LandUniforms, vertexShader: string, seed: number, name: string,
): Field {
  const geometry = new InstancedBufferGeometry();
  geometry.index = base.index;
  for (const [key, attribute] of Object.entries(base.attributes)) geometry.setAttribute(key, attribute);
  const rnd = random(seed);
  // A jittered grid spreads plants more evenly than pure chance does.
  const side = Math.ceil(Math.sqrt(count));
  const order = Array.from({ length: side * side }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const cell = order[i];
    seeds[i * 4] = ((cell % side) + rnd()) / side;
    seeds[i * 4 + 1] = (Math.floor(cell / side) + rnd()) / side;
    seeds[i * 4 + 2] = rnd();
    seeds[i * 4 + 3] = rnd();
  }
  geometry.setAttribute("aSeed", new InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: {
      ...(atmosphere.uniforms as unknown as Record<string, IUniform>),
      ...(land as unknown as Record<string, IUniform>),
      uCenter: { value: new Vector2() },
      uSize: { value: size },
    },
    vertexShader: `${fieldGLSL}\nvarying vec3 vColor;\n${vertexShader}`,
    fragmentShader,
  });
  const mesh = new Mesh(geometry, material) as unknown as Field;
  mesh.frustumCulled = false;
  // Grass is quick to draw and hides much of what is behind it, so it goes first and the ground, mountains and sky go last.
  mesh.renderOrder = -1;
  mesh.name = name;
  mesh.userData.full = count;
  return mesh;
}

/** A tapering strip: x runs from -1 to 1 across it, y from 0 at the root to 1 at the tip. */
function strip(segments: number) {
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < segments; i++) position.push(-1, i / segments, 0, 1, i / segments, 0);
  position.push(0, 1, 0);
  for (let i = 0; i < segments - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  index.push(segments * 2 - 2, segments * 2 - 1, segments * 2);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
}

export function createGrass(count: number, size: number, coarse: boolean, atmosphere: Atmosphere, land: LandUniforms) {
  return field(strip(coarse ? 2 : 3), count, size, atmosphere, land, /* glsl */ `
    void main() {
      vec3 root;
      float share;
      vColor = vec3(0.0);
      if (!plant(root, share)) return;
      float y = position.y;
      float off = abs(root.x - roadAt(root.z));
      float clump = texture2D(uNoise, root.xz * 0.045).r;
      float tall = (0.13 + 0.3 * aSeed.z * aSeed.z + 0.34 * smoothstep(0.42, 0.78, clump)) * ${coarse ? "1.25" : "1.0"};
      tall *= smoothstep(0.42, 1.3, off + (aSeed.w - 0.5) * 0.45) * share;
      if (tall < 0.01) return;
      vec2 fire = firelight(root);
      tall *= 1.0 + 0.22 * max(fire.x, uSpring);
      float turn = aSeed.w * 6.2832;
      vec2 facing = vec2(cos(turn), sin(turn));
      vec2 lean = windAt(root.xz) * 0.55 + brush(root.xz) + facing.yx * (aSeed.z - 0.4) * 0.45;
      // Blades close to the eye stay thin, and far ones widen so that they don't shimmer.
      float away = distance(root, cameraPosition);
      float width = ${coarse ? "mix(0.007, 0.024, smoothstep(5.0, 26.0, away))" : "mix(0.0055, 0.0105, smoothstep(2.0, 11.0, away))"} * (0.7 + 0.6 * aSeed.z);
      vec3 p = root;
      p.xz += facing * position.x * width * (1.0 - y * y) + lean * tall * y * y;
      p.y += tall * y * (1.0 - 0.28 * dot(lean, lean) * y);
      vec3 n = normalize(vec3(-lean.x * y * 0.7, 1.0, -lean.y * y * 0.7) + vec3(facing.y, 0.0, -facing.x) * position.x * 0.35);
      vec3 albedo = steppeColor(root.xz, max(uSpring, fire.x)) * mix(0.42, 1.18, y) * (0.82 + 0.36 * aSeed.w);
      vec3 light = lightAt(p, n);
      float open = pastLetters(root);
      vec3 view = normalize(p - cameraPosition);
      float through = pow(max(dot(view, uSunDir), 0.0), 3.0) * y * y;
      vec3 c = albedo * light * mix(1.0, open, 0.55) * mix(heroShade(p), 1.0, y * 0.7);
      c += albedo * uSunColor * through * 1.35 * open;
      c += vec3(1.0, 0.66, 0.26) * fire.y * y * 0.75;
      vColor = haze(c, p, 1.0);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, coarse ? 5 : 3, coarse ? "grassFar" : "grassNear");
}

/** Feather grass: long silver plumes that show the wind. */
export function createFeatherGrass(count: number, size: number, atmosphere: Atmosphere, land: LandUniforms) {
  return field(strip(6), count, size, atmosphere, land, /* glsl */ `
    void main() {
      vec3 root;
      float share;
      vColor = vec3(0.0);
      if (!plant(root, share)) return;
      float y = position.y;
      float off = abs(root.x - roadAt(root.z));
      float drift = smoothstep(0.5, 0.66, texture2D(uNoise, root.xz * 0.023 + 0.37).g);
      float tall = (0.5 + 0.42 * aSeed.z) * drift * smoothstep(0.9, 2.0, off) * share;
      if (tall < 0.01) return;
      float turn = aSeed.w * 6.2832;
      vec2 facing = vec2(cos(turn), sin(turn));
      vec2 lean = windAt(root.xz) * 1.15 + brush(root.xz) + vec2(0.34, 0.2) + facing * 0.16;
      float plume = smoothstep(0.34, 0.6, y) * (1.0 - smoothstep(0.86, 1.0, y) * 0.8);
      float width = 0.0035 + 0.017 * plume;
      vec3 p = root;
      vec3 view = normalize(p - cameraPosition);
      vec2 across = normalize(vec2(-view.z, view.x));
      p.xz += across * position.x * width + lean * tall * y * y * 0.95;
      p.y += tall * (y - 0.36 * y * y * min(dot(lean, lean) + 0.45, 1.2));
      vec2 fire = firelight(root);
      vec3 albedo = mix(vec3(0.42, 0.42, 0.24), vec3(0.95, 0.92, 0.84), plume);
      vec3 light = lightAt(p, normalize(vec3(-lean.x * 0.4, 1.0, -lean.y * 0.4)));
      float open = pastLetters(root);
      float through = pow(max(dot(view, uSunDir), 0.0), 2.5) * plume;
      vec3 c = albedo * light * 0.85 * mix(1.0, open, 0.5) + albedo * uSunColor * through * 0.9 * open;
      c += vec3(1.0, 0.7, 0.34) * fire.y * y * 0.8;
      vColor = haze(c, p, 1.0);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, 9, "featherGrass");
}

/** A tulip as numbers: which part a vertex belongs to, how far along it, which side, and which petal. */
function tulip() {
  const position: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  const sheet = (kind: number, along: number, across: number, which: number) => {
    const start = position.length / 3;
    for (let j = 0; j <= along; j++)
      for (let i = 0; i <= across; i++) {
        position.push((i / across) * 2 - 1, j / along, which);
        part.push(kind);
      }
    for (let j = 0; j < along; j++)
      for (let i = 0; i < across; i++) {
        const a = start + j * (across + 1) + i;
        const b = a + across + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
  };
  sheet(0, 2, 1, 0);
  sheet(1, 3, 1, 0);
  sheet(1, 3, 1, 1);
  for (let i = 0; i < 6; i++) sheet(2, 4, 2, i);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(position, 3));
  g.setAttribute("aPart", new Float32BufferAttribute(part, 1));
  g.setIndex(index);
  return g;
}

/** Wild tulips, which come from this steppe. They open wherever the light arrives. */
export function createTulips(count: number, size: number, atmosphere: Atmosphere, land: LandUniforms) {
  return field(tulip(), count, size, atmosphere, land, /* glsl */ `
    attribute float aPart;
    void main() {
      vec3 root;
      float share;
      vColor = vec3(0.0);
      if (!plant(root, share)) return;
      float off = abs(root.x - roadAt(root.z));
      float patchy = smoothstep(0.4, 0.62, texture2D(uNoise, root.xz * 0.031 + 0.11).r + (aSeed.z - 0.5) * 0.3);
      share *= patchy * smoothstep(0.62, 1.15, off);
      if (share < 0.02) return;
      vec2 fire = firelight(root);
      float awake = max(fire.x, smoothstep(aSeed.z * 0.7, aSeed.z * 0.7 + 0.3, uSpring));
      float open = smoothstep(0.35, 1.0, awake);
      float size = (0.8 + 0.5 * aSeed.w) * share * (0.24 + 0.76 * awake);
      float turn = aSeed.w * 6.2832;
      vec2 lean = windAt(root.xz) * 0.42 + brush(root.xz) * 0.8 + vec2(cos(turn), sin(turn)) * 0.1;
      float tall = 0.3 * size;
      vec3 local = vec3(0.0);
      vec3 n = vec3(0.0, 1.0, 0.0);
      vec3 albedo;
      float y = position.y;
      float glow = 0.0;
      if (aPart < 0.5) {
        local = vec3(position.x * 0.0055 * size, y * tall, 0.0);
        albedo = vec3(0.26, 0.42, 0.16);
      } else if (aPart < 1.5) {
        float a = turn + position.z * 2.6;
        float w = sin(min(y * 1.25 + 0.12, 1.0) * 3.0) * 0.026 * size;
        float out1 = 0.13 * size * y;
        local = vec3(cos(a) * out1 - sin(a) * position.x * w, (0.2 * y - 0.09 * y * y) * size, sin(a) * out1 + cos(a) * position.x * w);
        albedo = mix(vec3(0.17, 0.36, 0.2), vec3(0.36, 0.55, 0.26), y);
      } else {
        float ring = mod(position.z, 2.0);
        float a = turn + position.z * 1.0472;
        float flare = mix(0.02, 0.5 - ring * 0.16, open);
        float belly = sin(y * 2.3) * 0.043;
        float radius = (belly + y * y * flare * 0.062 + ring * 0.0025) * size;
        float w = sin(min(y * 1.08 + 0.16, 1.0) * 2.95) * 0.036 * size;
        float cupY = (y * 0.105 - y * y * flare * 0.02 - abs(position.x) * 0.008) * size;
        float bend = position.x * w / max(radius, 0.012);
        a += clamp(bend, -0.72, 0.72);
        local = vec3(cos(a) * radius, tall + cupY, sin(a) * radius);
        n = normalize(vec3(cos(a), 0.55, sin(a)));
        vec3 red = mix(vec3(0.86, 0.035, 0.03), vec3(1.0, 0.16, 0.05), aSeed.w);
        vec3 gold = vec3(1.0, 0.62, 0.06);
        vec3 pale = vec3(1.0, 0.72, 0.6);
        vec3 tone = aSeed.z < 0.74 ? red : aSeed.z < 0.9 ? gold : pale;
        albedo = mix(vec3(0.95, 0.66, 0.1), tone, smoothstep(0.02, 0.34, y)) * (0.72 + 0.36 * y);
        glow = y;
      }
      float sway = local.y / 0.3;
      vec3 p = root + local;
      p.xz += lean * sway * sway * 0.12;
      vec3 light = lightAt(p, n);
      vec3 view = normalize(p - cameraPosition);
      float through = pow(max(dot(view, uSunDir), 0.0), 2.0) * glow;
      float sun = pastLetters(root);
      vec3 c = albedo * light * mix(1.0, sun, 0.5) * mix(0.55, 1.0, clamp(local.y * 6.0, 0.0, 1.0));
      c += albedo * uSunColor * through * 0.8 * sun;
      c += albedo * glow * (fire.y * 1.6 + fire.x * 0.16);
      vColor = haze(c, p, 1.0);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, 17, "tulips");
}
