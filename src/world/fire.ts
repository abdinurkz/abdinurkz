import {
  AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Mesh, PlaneGeometry, Points, ShaderMaterial, type IUniform, type Vector3,
} from "three";
import type { Atmosphere } from "./atmosphere";
import { random } from "./math";

/** A flame that always turns to face the camera. Its origin is at the base of the fire. */
export function createFlame(atmosphere: Atmosphere, size: number, seed = 0) {
  const power = { value: 1 };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { ...(atmosphere.uniforms as unknown as Record<string, IUniform>), uPower: power, uSize: { value: size }, uSeed: { value: seed } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uSize, uPower;
      void main() {
        vUv = uv;
        vec3 base = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 view = cameraPosition - base;
        vec3 across = normalize(vec3(view.z, 0.0, -view.x));
        vec3 up = normalize(vec3(0.0, 1.0, 0.0) + normalize(view) * vec3(0.0, 0.35, 0.0) - vec3(view.x, 0.0, view.z) * 0.0);
        float grow = 0.25 + 0.75 * uPower;
        vec3 p = base + across * (uv.x - 0.5) * uSize * 1.15 * grow + up * (uv.y - 0.08) * uSize * 1.7 * grow;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D uNoise;
      uniform float uTime, uPower, uSeed;
      void main() {
        vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
        float t = uTime * 0.62 + uSeed * 7.0;
        float a = texture2D(uNoise, vec2(p.x * 0.22 + uSeed, p.y * 0.26 - t * 0.55)).r;
        float b = texture2D(uNoise, vec2(p.x * 0.5 - uSeed, p.y * 0.5 - t * 0.95)).g;
        float n = a * 0.62 + b * 0.38;
        p.x += (n - 0.5) * 1.35 * p.y + sin(uTime * 2.1 + uSeed) * 0.08 * p.y;
        float width = 0.6 * pow(max(1.0 - p.y, 0.0), 0.75) * smoothstep(-0.04, 0.16, p.y) + 0.04;
        float body = 1.0 - abs(p.x) / width;
        float lick = body + (n - 0.52) * (1.1 + p.y * 1.7) - p.y * 0.32;
        float flame = smoothstep(0.02, 0.5, lick) * smoothstep(0.0, 0.07, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y));
        float core = smoothstep(0.42, 0.98, lick + (0.3 - p.y) * 0.5);
        vec3 c = mix(vec3(1.0, 0.13, 0.015), vec3(1.0, 0.4, 0.06), smoothstep(0.1, 0.6, lick));
        c = mix(c, vec3(1.0, 0.72, 0.3), core);
        float halo = exp(-dot(vec2(p.x, p.y * 1.3 - 0.35), vec2(p.x, p.y * 1.3 - 0.35)) * 4.2) * 0.16
          * smoothstep(1.0, 0.6, abs(vUv.x * 2.0 - 1.0)) * smoothstep(1.0, 0.7, vUv.y) * smoothstep(0.0, 0.12, vUv.y);
        gl_FragColor = vec4((c * flame * (1.7 + 2.1 * core) + vec3(1.0, 0.36, 0.09) * halo) * uPower, 1.0);
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return { mesh, power };
}

/** Sparks that rise from a set of fires. Each fire's strength is read from its own number. */
export function createSparks(places: Vector3[], strengths: { value: number }[], atmosphere: Atmosphere, each: number, scale: { value: number }) {
  const rnd = random(23);
  const position: number[] = [];
  const seed: number[] = [];
  const which: number[] = [];
  places.forEach((place, i) => {
    for (let k = 0; k < each; k++) {
      position.push(place.x, place.y, place.z);
      seed.push(rnd(), rnd(), rnd());
      which.push(i);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("aSeed", new Float32BufferAttribute(seed, 3));
  geometry.setAttribute("aWhich", new Float32BufferAttribute(which, 1));
  const powers = { value: strengths.map((s) => s.value) };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { ...(atmosphere.uniforms as unknown as Record<string, IUniform>), uPowers: powers, uScale: scale },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      attribute float aWhich;
      uniform float uTime, uScale;
      uniform float uPowers[${Math.max(1, places.length)}];
      varying float vHeat;
      void main() {
        float life = fract(uTime * (0.16 + aSeed.x * 0.2) + aSeed.y);
        float power = uPowers[int(aWhich + 0.5)];
        vec3 p = position;
        float drift = uTime * 0.7 + aSeed.z * 30.0;
        p.x += (aSeed.x - 0.5) * 0.5 + (sin(drift + life * 7.0) * 0.34 + life * 1.5) * life;
        p.z += (aSeed.z - 0.5) * 0.5 + (cos(drift * 0.8 + life * 6.0) * 0.34 + life * 0.7) * life;
        p.y += life * (1.9 + aSeed.y * 2.6);
        vHeat = power * smoothstep(0.0, 0.08, life) * (1.0 - life);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.022 + 0.03 * aSeed.z) * uScale * step(0.02, power) / max(-mv.z, 0.4);
      }`,
    fragmentShader: /* glsl */ `
      varying float vHeat;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(mix(vec3(1.0, 0.25, 0.05), vec3(1.0, 0.75, 0.35), vHeat) * smoothstep(1.0, 0.15, d) * vHeat * 3.2, 1.0);
      }`,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 7;
  points.onBeforeRender = () => {
    strengths.forEach((s, i) => (powers.value[i] = s.value));
  };
  return points;
}

/** Motes around the camera: fireflies at night, petals and seeds by day. */
export function createMotes(count: number, atmosphere: Atmosphere, scale: { value: number }) {
  const rnd = random(5);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(Array.from({ length: count * 3 }, () => rnd()), 3));
  geometry.setAttribute("aSeed", new Float32BufferAttribute(Array.from({ length: count * 3 }, () => rnd()), 3));
  const uniforms = { uCenter: { value: { x: 0, y: 0, z: 0 } }, uNight: { value: 1 }, uAmount: { value: 1 }, uPetal: { value: new Color("#ffc9c4") } };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...(atmosphere.uniforms as unknown as Record<string, IUniform>), ...uniforms, uScale: scale },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform vec3 uCenter;
      uniform float uTime, uScale, uNight, uAmount;
      varying float vGlow;
      varying float vTurn;
      varying float vNight;
      void main() {
        vec3 box = vec3(18.0, 5.0, 18.0);
        vec3 drift = mix(vec3(uTime * (0.6 + aSeed.x * 0.6), -uTime * (0.12 + aSeed.y * 0.16), uTime * 0.32),
          vec3(sin(uTime * 0.21 + aSeed.x * 30.0) * 1.4, sin(uTime * 0.33 + aSeed.y * 30.0) * 0.6, cos(uTime * 0.17 + aSeed.z * 30.0) * 1.4), step(0.5, uNight));
        vec3 p = position * box + drift;
        p = mod(p - uCenter + box * 0.5, box) + uCenter - box * 0.5;
        p.y += 1.9;
        vNight = step(0.5, uNight);
        float pulse = pow(0.5 + 0.5 * sin(uTime * (0.9 + aSeed.y) + aSeed.z * 40.0), 3.0);
        vGlow = mix(1.0, pulse, vNight) * uAmount * step(aSeed.x, mix(0.75, 0.6, vNight));
        vTurn = uTime * (1.0 + aSeed.x * 2.0) + aSeed.y * 6.28;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vGlow *= smoothstep(1.4, 3.2, -mv.z);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = mix(0.075, 0.07, vNight) * (0.6 + aSeed.z * 0.7) * uScale / max(-mv.z, 0.5);
      }`,
    fragmentShader: /* glsl */ `
      varying float vGlow;
      varying float vTurn;
      varying float vNight;
      uniform vec3 uPetal, uSkyLight, uSunColor;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = length(q) * 2.0;
        if (vNight > 0.5) {
          float a = (smoothstep(0.3, 0.0, d) * 2.4 + pow(max(1.0 - d, 0.0), 2.5) * 0.4) * vGlow;
          gl_FragColor = vec4(vec3(1.0, 0.86, 0.42) * 1.5, clamp(a, 0.0, 1.0));
        } else {
          vec2 r = vec2(q.x * cos(vTurn) - q.y * sin(vTurn), q.x * sin(vTurn) + q.y * cos(vTurn));
          r.y /= 0.35 + 0.65 * abs(sin(vTurn * 1.7));
          float petal = smoothstep(0.42, 0.34, length(r * vec2(1.0, 1.55 + r.x * 1.3)));
          gl_FragColor = vec4(uPetal * (uSkyLight + uSunColor * 0.35), petal * vGlow);
        }
      }`,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 8;
  return { points, uniforms };
}
