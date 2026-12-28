import {
  BufferGeometry, Float32BufferAttribute, Mesh, PlaneGeometry, ShaderMaterial, ShadowMaterial, Vector3, Vector4, type IUniform,
  type Texture,
} from "three";
import { atmosphereGLSL, type Atmosphere } from "./atmosphere";
import type { Land } from "./land";
import { fbm, ridges, smoothstep } from "./math";

export const MAX_CLEARINGS = 12;

/** Uniforms and shader code for reading the land inside a shader. */
export function landUniforms(land: Land, letters: Texture | null) {
  const { x0, x1, z0, z1 } = land.bounds;
  return {
    uHeights: { value: land.heightTexture(384, 768) },
    uRoad: { value: land.roadTexture(512) },
    uBounds: { value: [x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)] },
    uLetters: { value: letters },
    /** Width, height, and place on Z and X of the name, for its long shadow. */
    uLettersBox: { value: new Vector4(1, 1, 0, 0) },
    /** Round places with short grass: X, Z, a radius, and how much of the grass is left. */
    uClearings: { value: Array.from({ length: MAX_CLEARINGS }, () => new Vector4(0, 0, 0, 1)) },
  };
}
export type LandUniforms = ReturnType<typeof landUniforms>;

export const landGLSL = /* glsl */ `
  uniform sampler2D uHeights, uRoad, uLetters;
  uniform vec4 uBounds;
  uniform vec4 uLettersBox;
  uniform vec4 uClearings[${MAX_CLEARINGS}];
  float landHeight(vec2 xz) { return texture2D(uHeights, (xz - uBounds.xy) * uBounds.zw).r; }
  float roadAt(float z) { return texture2D(uRoad, vec2((z - uBounds.y) * uBounds.w, 0.5)).r; }
  float mayGrow(vec2 xz) {
    float left = 1.0;
    for (int i = 0; i < ${MAX_CLEARINGS}; i++) {
      vec4 c = uClearings[i];
      if (c.z <= 0.0) break;
      left = min(left, mix(c.w, 1.0, smoothstep(c.z, c.z + 0.6, distance(xz, c.xy))));
    }
    return left;
  }

  /** Light from the low sun that slips past the letters of the name. */
  float pastLetters(vec3 p) {
    float run = (uLettersBox.z - p.z) / min(uSunDir.z, -0.02);
    if (run < 0.0 || run > 60.0 || uSunDir.z > -0.05) return 1.0;
    vec3 hit = p + uSunDir * run;
    vec2 uv = vec2((hit.x - uLettersBox.w) / uLettersBox.x + 0.5, hit.y / uLettersBox.y);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < -0.2 || uv.y > 1.0) return 1.0;
    float solid = texture2D(uLetters, vec2(uv.x, max(uv.y, 0.02))).r;
    return 1.0 - solid * 0.85 * exp(-run * 0.045);
  }
`;

const axis = (from: number, to: number, dense: number, step: number) => {
  const stops = [0];
  let v = 0;
  let gap = step;
  while (v < to) {
    v += gap;
    if (v > dense) gap *= 1.13;
    stops.push(Math.min(v, to));
  }
  const back = [];
  v = 0;
  gap = step;
  while (v > from) {
    v -= gap;
    if (v < -dense) gap *= 1.13;
    back.unshift(Math.max(v, from));
  }
  return [...back, ...stops];
};

export function createGround(land: Land, atmosphere: Atmosphere, uniforms: LandUniforms, step: number) {
  const { summit } = land.layout;
  const xs = axis(-300, 300, 12, step);
  const zs: number[] = [];
  for (let z = -(summit + 30); z <= 30; z += step * 1.15) zs.push(z);
  let gap = step * 1.15;
  let [lo, hi] = [zs[0], zs[zs.length - 1]];
  while (hi < 330) zs.push((hi += gap *= 1.16));
  gap = step * 1.15;
  while (lo > -(summit + 330)) zs.unshift((lo -= gap *= 1.16));

  const position: number[] = [];
  const index: number[] = [];
  for (const z of zs) {
    const road = land.roadX(-z);
    for (const x of xs) position.push(x, land.height(x, z, road), z);
  }
  for (let j = 0; j < zs.length - 1; j++)
    for (let i = 0; i < xs.length - 1; i++) {
      const a = j * xs.length + i;
      index.push(a, a + xs.length, a + 1, a + 1, a + xs.length, a + xs.length + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();

  const material = new ShaderMaterial({
    uniforms: { ...(atmosphere.uniforms as unknown as Record<string, IUniform>), ...(uniforms as unknown as Record<string, IUniform>) },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      varying vec3 vNormal;
      void main() {
        vPos = position;
        vNormal = normal;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vPos;
      varying vec3 vNormal;
      uniform sampler2D uNoise;
      ${atmosphereGLSL}
      ${landGLSL}
      ${steppeGLSL}
      void main() {
        vec3 n = normalize(vNormal);
        float off = abs(vPos.x - roadAt(vPos.z));
        vec2 fire = firelight(vPos);
        vec3 grass = steppeColor(vPos.xz, max(uSpring, fire.x)) * 0.72;
        float grit = texture2D(uNoise, vPos.xz * 0.9).a;
        float worn = 1.0 - smoothstep(0.42, 1.05, off + (texture2D(uNoise, vPos.xz * 0.35).r - 0.5) * 0.7);
        worn *= 1.0 - smoothstep(14.0, 34.0, vPos.z);
        vec3 earth = mix(vec3(0.33, 0.215, 0.15), vec3(0.5, 0.36, 0.25), texture2D(uNoise, vPos.xz * 0.22).g) * (0.86 + grit * 0.28);
        vec3 albedo = mix(grass, earth, worn);
        vec3 light = lightAt(vPos, n);
        vec3 sun = uSunColor * max(dot(n, uSunDir), 0.0);
        light -= sun * (1.0 - pastLetters(vPos));
        vec3 c = albedo * light;
        c += vec3(1.0, 0.62, 0.22) * fire.y * 0.5 * (0.6 + 0.4 * grit);
        gl_FragColor = vec4(haze(c, vPos, 1.0), 1.0);
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "ground";
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  return mesh;
}

/** The colour of the steppe at a place, from dry night grass to spring. Shared by the ground and the blades. */
export const steppeGLSL = /* glsl */ `
  vec3 steppeColor(vec2 xz, float spring) {
    float patches = texture2D(uNoise, xz * 0.013).r;
    float detail = texture2D(uNoise, xz * 0.071).g;
    vec3 dry = mix(vec3(0.36, 0.33, 0.2), vec3(0.56, 0.47, 0.27), smoothstep(0.3, 0.75, patches * 0.7 + detail * 0.4));
    vec3 fresh = mix(vec3(0.24, 0.41, 0.13), vec3(0.6, 0.62, 0.2), smoothstep(0.32, 0.72, patches * 0.6 + detail * 0.45));
    return mix(dry, fresh, spring);
  }
`;

/** A patch of land around the hero that shows only shadows. */
export function createShadowPatch(uniforms: LandUniforms, center: Vector3) {
  const material = new ShadowMaterial({ opacity: 0.5, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `uniform sampler2D uHeights;\nuniform vec4 uBounds;\nvarying vec2 vFrom;\n${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      `vec3 transformed = position;
       vFrom = position.xz;
       vec4 onLand = modelMatrix * vec4(position, 1.0);
       transformed.y = texture2D(uHeights, (onLand.xz - uBounds.xy) * uBounds.zw).r + 0.015;`,
    );
    // Long shadows fade out before the edge of the patch.
    shader.fragmentShader = `varying vec2 vFrom;\n${shader.fragmentShader}`.replace(
      "#include <fog_fragment>",
      "gl_FragColor.a *= smoothstep(4.4, 1.6, length(vFrom));\n#include <fog_fragment>",
    );
  };
  const geometry = new PlaneGeometry(9, 9, 40, 40).rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.name = "shadowPatch";
  mesh.position.set(center.x, 0, center.z);
  return mesh;
}

/** A ring of mountains around the whole steppe. */
export function createMountains(land: Land, atmosphere: Atmosphere, detail: number) {
  const middle = -land.layout.summit / 2;
  const reach = land.layout.summit / 2;
  const [columns, rows] = [Math.round(520 * detail), Math.round(46 * detail)];
  const position: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    for (let i = 0; i <= columns; i++) {
      const a = (i / columns) * Math.PI * 2;
      const r = 150 + t * 210;
      const x = Math.sin(a) * r;
      const z = middle + Math.cos(a) * (r + reach);
      const crest = ridges(x / 118 + 7.3, z / 118 + 2.1, 6);
      const range = 0.5 + 0.5 * smoothstep(-0.5, 0.6, fbm(x / 210 + 3, z / 210, 2));
      const profile = smoothstep(0, 0.62, t) * (1 - smoothstep(0.84, 1, t) * 0.5);
      position.push(x, -4 + crest * crest * 128 * profile * range + profile * 8, z);
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const a = j * (columns + 1) + i;
      const b = a + columns + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // The ring closes on itself, so its first and last columns share their normals.
  const normal = geometry.getAttribute("normal");
  for (let j = 0; j <= rows; j++) {
    const [first, last] = [j * (columns + 1), j * (columns + 1) + columns];
    const n = new Vector3().fromBufferAttribute(normal, first).add(new Vector3().fromBufferAttribute(normal, last)).normalize();
    normal.setXYZ(first, n.x, n.y, n.z);
    normal.setXYZ(last, n.x, n.y, n.z);
  }
  const material = new ShaderMaterial({
    uniforms: atmosphere.uniforms as unknown as Record<string, IUniform>,
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      varying vec3 vNormal;
      void main() {
        vPos = position;
        vNormal = normal;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vPos;
      varying vec3 vNormal;
      uniform sampler2D uNoise;
      ${atmosphereGLSL}
      void main() {
        vec3 n = normalize(vNormal);
        float grain = texture2D(uNoise, vPos.xz * 0.012 + vPos.y * 0.01).r;
        float fine = texture2D(uNoise, vPos.xz * 0.05 + vPos.y * 0.03).g;
        vec3 rock = mix(vec3(0.2, 0.19, 0.26), vec3(0.4, 0.33, 0.33), grain);
        rock = mix(rock, vec3(0.3, 0.34, 0.2), (1.0 - smoothstep(4.0, 26.0, vPos.y)) * 0.8);
        float snow = smoothstep(17.0, 34.0, vPos.y + (grain - 0.5) * 26.0 + (fine - 0.5) * 14.0) * smoothstep(0.24, 0.56, n.y + (fine - 0.5) * 0.4);
        vec3 albedo = mix(rock, vec3(0.9, 0.93, 1.0), snow);
        vec3 light = mix(uGroundLight, uSkyLight, n.y * 0.5 + 0.5) * 1.15 + uSunColor * pow(max(dot(n, uSunDir) * 0.92 + 0.08, 0.0), 1.2) * 1.25;
        gl_FragColor = vec4(haze(albedo * light, vPos, 0.62), 1.0);
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "mountains";
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}
