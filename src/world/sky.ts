import { BackSide, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, RGBAFormat, ShaderMaterial, SphereGeometry, type IUniform } from "three";
import { atmosphereGLSL, type Atmosphere } from "./atmosphere";
import { random, smoothstep } from "./math";

/** Seamless noise for clouds, wind and patches of colour: soft, softer, and per-pixel. */
export function noiseTexture(size = 256) {
  const rnd = random(11);
  const lattice = (cells: number) => Float32Array.from({ length: cells * cells }, rnd);
  const sample = (grid: Float32Array, cells: number, u: number, v: number) => {
    const [x, y] = [u * cells, v * cells];
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [smoothstep(0, 1, x - ix), smoothstep(0, 1, y - iy)];
    const g = (i: number, j: number) => grid[((iy + j) % cells) * cells + ((ix + i) % cells)];
    return (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy;
  };
  const stack = (cells: number[]) => cells.map((c) => [lattice(c), c] as const);
  const [a, b, c] = [stack([4, 8, 16, 32, 64]), stack([6, 12, 24, 48, 96]), stack([3, 6, 12])];
  const read = (layers: ReturnType<typeof stack>, u: number, v: number) => {
    let [sum, weight, amplitude] = [0, 0, 1];
    for (const [grid, cells] of layers) {
      sum += sample(grid, cells, u, v) * amplitude;
      weight += amplitude;
      amplitude *= 0.55;
    }
    return sum / weight;
  };
  const data = new Uint8Array(size * size * 4);
  for (let j = 0, i = 0; j < size; j++)
    for (let k = 0; k < size; k++, i += 4) {
      const [u, v] = [k / size, j / size];
      data[i] = read(a, u, v) * 255;
      data[i + 1] = read(b, u, v) * 255;
      data[i + 2] = read(c, u, v) * 255;
      data[i + 3] = rnd() * 255;
    }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const hashGLSL = /* glsl */ `
  vec3 hash3(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
`;

export function createSky(atmosphere: Atmosphere) {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: atmosphere.uniforms as unknown as Record<string, IUniform>,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      /** A falling star now and then: where it is, with its brightness in w, and the way it goes. */
      varying vec4 vFalling;
      varying vec3 vAlong;
      uniform float uTime;
      ${hashGLSL}
      void main() {
        vec3 r = hash3(vec3(floor(uTime / 7.0), 4.0, 9.0));
        float at = fract(uTime / 7.0) * 7.0 / 0.8;
        vec3 from = normalize(vec3(r.x * 1.6 - 0.8, 0.5 + r.y * 0.4, -0.9));
        vec3 to = normalize(from + vec3(r.z * 0.7 - 0.35, -0.24, 0.1));
        vFalling = vec4(normalize(mix(from, to, min(at, 1.0))), at < 1.0 ? sin(at * 3.1416) : 0.0);
        vAlong = normalize(to - from);
        vDir = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position.z = gl_Position.w * 0.99999;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      varying vec4 vFalling;
      varying vec3 vAlong;
      uniform sampler2D uNoise;
      ${atmosphereGLSL}
      ${hashGLSL}
      vec3 starLayer(vec3 dir, float scale, float cut, float size) {
        vec3 q = dir * scale;
        vec3 id = floor(q);
        vec3 h = hash3(id);
        if (h.x < cut) return vec3(0.0);
        vec3 centre = normalize(id + 0.25 + 0.5 * h.yzx);
        float d = length(dir - centre) * scale;
        float twinkle = 0.7 + 0.3 * sin(uTime * (1.2 + h.y * 2.6) + h.z * 40.0);
        float power = (h.x - cut) / (1.0 - cut);
        vec3 tint = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.86, 0.68), step(0.72, h.z));
        return tint * smoothstep(size, 0.0, d) * (0.35 + 1.9 * power * power) * twinkle;
      }
      void main() {
        vec3 dir = normalize(vDir);
        vec3 c = skyColor(dir);
        float up = max(dir.y, 0.0);
        vec2 dome = dir.xz / (1.0 + max(dir.y, -0.2));

        if (uStars > 0.01 && dir.y > -0.02) {
          vec3 stars = starLayer(dir, 62.0, 0.8, 0.12) + starLayer(dir.zxy, 128.0, 0.82, 0.17) * 0.55;
          // The Milky Way, a long arch across the road.
          vec3 axis = normalize(vec3(0.82, 0.38, 0.42));
          float band = exp(-pow(dot(dir, axis) * 3.1, 2.0));
          float dust = texture2D(uNoise, dome * 0.85 + 0.2).r;
          float veins = texture2D(uNoise, dome * 2.3 + 0.6).g;
          float cloud = smoothstep(0.32, 0.9, dust * 0.75 + veins * 0.42) * band;
          stars += starLayer(dir.yzx, 210.0, 0.72, 0.26) * band * 0.5;
          vec3 glow = mix(vec3(0.16, 0.24, 0.46), vec3(0.62, 0.42, 0.5), smoothstep(0.45, 0.85, veins)) * cloud * 0.42;
          c += (stars + glow) * uStars * smoothstep(0.0, 0.22, up);

          if (vFalling.w > 0.0) {
            vec3 delta = dir - vFalling.xyz;
            float behind = dot(delta, -vAlong);
            float across = length(delta + vAlong * behind);
            float trail = smoothstep(0.16, 0.0, behind) * step(0.0, behind) * smoothstep(0.0022, 0.0, across);
            c += vec3(1.0, 0.95, 0.85) * trail * 2.2 * uStars * vFalling.w;
          }
        }

        // The moon while the stars are out, the sun when they are not. Their light only reaches the sky around them.
        float disc = dot(dir, uSunDir);
        float night = smoothstep(0.6, 0.95, uStars);
        if (disc > 0.88) {
          float moon = smoothstep(0.99925, 0.99945, disc);
          float seas = textureLod(uNoise, (dir.xy - uSunDir.xy) * 9.0, 0.0).r;
          c += night * (moon * mix(vec3(0.62, 0.7, 0.82), vec3(1.0, 0.99, 0.94), smoothstep(0.35, 0.65, seas)) * 1.25
            + vec3(0.3, 0.45, 0.7) * (pow(disc, 900.0) * 0.5 + pow(disc, 60.0) * 0.12));
          float day = 1.0 - smoothstep(0.0, 0.5, uStars);
          float low = 1.0 - smoothstep(0.05, 0.5, uSunDir.y);
          c += day * (smoothstep(0.99845, 0.9993, disc) * vec3(5.2, 3.7, 2.0) + uGlow * (pow(disc, 260.0) * 0.9 + pow(disc, 1400.0) * 0.8) * low);
        }

        // Long streaks of cloud, lit from below at both ends of the night.
        // The noise repeats a whole number of times around the horizon, so that there is no seam.
        vec2 streak = vec2(atan(dir.x, -dir.z) / 6.283185, up * 5.5);
        float wisps = textureLod(uNoise, streak * vec2(3.0, 0.32) + vec2(uTime * 0.0012, 0.12), 0.0).r * 0.65
          + textureLod(uNoise, streak * vec2(9.0, 0.9) + vec2(uTime * 0.0021, 0.4), 0.0).g * 0.45;
        float cover = smoothstep(0.55, 0.86, wisps) * smoothstep(0.015, 0.09, up) * (1.0 - smoothstep(0.2, 0.52, up));
        float facing = max(dot(normalize(vec3(dir.x, 0.0, dir.z)), uGlowDir), 0.0);
        vec3 lit = mix(mix(uMiddle, uZenith, 0.25), uGlow * 1.12, 0.25 + 0.75 * facing);
        c = mix(c, lit, cover * mix(0.72, 0.22, night));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const dome = new Mesh(new SphereGeometry(500, 48, 32), material);
  dome.frustumCulled = false;
  dome.renderOrder = 3;
  dome.name = "sky";
  return dome;
}
