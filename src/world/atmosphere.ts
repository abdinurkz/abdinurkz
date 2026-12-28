import { Color, Vector3, Vector4, type Texture } from "three";
import { clamp, ease, lerp } from "./math";

export const MAX_BEACONS = 8;

/** The light and colour of one hour. */
type Hour = {
  at: number;
  zenith: string;
  middle: string;
  horizon: string;
  /** The glow around the sun, on the side of the sky where it rises or sets. */
  glow: string;
  sun: string;
  sunPower: number;
  /** Direction of the main light: a compass turn from -Z, and a height, in degrees. */
  turn: number;
  height: number;
  sky: string;
  ground: string;
  stars: number;
  fog: number;
  exposure: number;
};

// Sunset behind the mountains, a clear night on the road, then a sunrise over the way back.
const hours: Hour[] = [
  { at: 0, zenith: "#1b3a72", middle: "#a95f86", horizon: "#ff9456", glow: "#ffc072", sun: "#ffa868", sunPower: 1.7, turn: 16, height: 6.6, sky: "#6f66a4", ground: "#553640", stars: 0.12, fog: 0.0042, exposure: 1 },
  { at: 0.12, zenith: "#0f2454", middle: "#5b4586", horizon: "#e06a6e", glow: "#ff9060", sun: "#d98a96", sunPower: 0.9, turn: 24, height: 14, sky: "#4a4c8e", ground: "#2e2444", stars: 0.45, fog: 0.0044, exposure: 1 },
  { at: 0.22, zenith: "#081538", middle: "#28296a", horizon: "#8f4a86", glow: "#d0617c", sun: "#8f8fdc", sunPower: 0.6, turn: 36, height: 28, sky: "#2b3676", ground: "#171a38", stars: 0.8, fog: 0.0048, exposure: 1 },
  { at: 0.34, zenith: "#04102a", middle: "#0c2a4c", horizon: "#1f5a72", glow: "#2d6f86", sun: "#8fb8ff", sunPower: 0.62, turn: 52, height: 42, sky: "#1c3a66", ground: "#0b1a2a", stars: 1, fog: 0.0052, exposure: 1 },
  { at: 0.66, zenith: "#050f2b", middle: "#122a55", horizon: "#2c5a7c", glow: "#3d6f92", sun: "#9cc0ff", sunPower: 0.62, turn: 118, height: 40, sky: "#223d6c", ground: "#0e1c2e", stars: 1, fog: 0.005, exposure: 1 },
  { at: 0.8, zenith: "#1c3f74", middle: "#c77f93", horizon: "#ffb27c", glow: "#ffd08c", sun: "#ffa978", sunPower: 1.9, turn: 222, height: 6, sky: "#8486b4", ground: "#5a4048", stars: 0.2, fog: 0.0032, exposure: 1 },
  { at: 1, zenith: "#1f86c2", middle: "#86cfe0", horizon: "#ffe6b4", glow: "#fff0c4", sun: "#fff0cf", sunPower: 2.9, turn: 224, height: 14, sky: "#a5d5e6", ground: "#7d8a55", stars: 0, fog: 0.0019, exposure: 1 },
];

const color = (hex: string) => new Color(hex);
const parsed = hours.map((h) => ({
  ...h,
  zenith: color(h.zenith), middle: color(h.middle), horizon: color(h.horizon), glow: color(h.glow),
  sun: color(h.sun), sky: color(h.sky), ground: color(h.ground),
}));

/** One set of uniforms, shared by every hand-written material. */
export class Atmosphere {
  readonly uniforms = {
    uTime: { value: 0 },
    uZenith: { value: new Color() },
    uMiddle: { value: new Color() },
    uHorizon: { value: new Color() },
    uGlow: { value: new Color() },
    uSunColor: { value: new Color() },
    uSunDir: { value: new Vector3(0, 1, 0) },
    uGlowDir: { value: new Vector3(0, 0, -1) },
    uSkyLight: { value: new Color() },
    uGroundLight: { value: new Color() },
    uStars: { value: 0 },
    uFog: { value: 0.004 },
    /** How far spring has come: 0 is a night steppe, 1 is full bloom. */
    uSpring: { value: 0 },
    uLantern: { value: new Vector4(0, 1, 0, 1) },
    uLanternColor: { value: new Color("#ffc47a") },
    /** Position of each beacon, with its brightness in w. */
    uBeacons: { value: Array.from({ length: MAX_BEACONS }, () => new Vector4(0, 0, 0, 0)) },
    /** How far each beacon's light has spread, in metres. */
    uReach: { value: new Array<number>(MAX_BEACONS).fill(0) },
    /** How many beacons there are to look at: the last one that burns, and all before it. */
    uFires: { value: 0 },
    uHero: { value: new Vector3() },
    uPointer: { value: new Vector4(0, 0, 0, 0) },
    uNoise: { value: null as Texture | null },
  };
  exposure = 1;

  /** Sets the time of the story, from sunset at 0 to morning at 1. */
  set(hour: number) {
    const h = clamp(hour);
    let i = 0;
    while (i < parsed.length - 2 && h > parsed[i + 1].at) i++;
    const [a, b] = [parsed[i], parsed[i + 1]];
    const t = ease((h - a.at) / (b.at - a.at));
    const u = this.uniforms;
    u.uZenith.value.lerpColors(a.zenith, b.zenith, t);
    u.uMiddle.value.lerpColors(a.middle, b.middle, t);
    u.uHorizon.value.lerpColors(a.horizon, b.horizon, t);
    u.uGlow.value.lerpColors(a.glow, b.glow, t);
    u.uSunColor.value.lerpColors(a.sun, b.sun, t).multiplyScalar(lerp(a.sunPower, b.sunPower, t));
    u.uSkyLight.value.lerpColors(a.sky, b.sky, t);
    u.uGroundLight.value.lerpColors(a.ground, b.ground, t);
    u.uStars.value = lerp(a.stars, b.stars, t);
    u.uFog.value = lerp(a.fog, b.fog, t);
    this.exposure = lerp(a.exposure, b.exposure, t);
    const turn = (lerp(a.turn, b.turn, t) * Math.PI) / 180;
    const height = (lerp(a.height, b.height, t) * Math.PI) / 180;
    u.uSunDir.value.set(Math.sin(turn) * Math.cos(height), Math.sin(height), -Math.cos(turn) * Math.cos(height));
    // The glow sits on the horizon: ahead at sunset, behind at sunrise.
    const side = h < 0.5 ? 0 : 1;
    u.uGlowDir.value.set(Math.sin(side ? turn : 0.12), 0.02, -Math.cos(side ? turn : 0.12)).normalize();
  }
}

/** Shader code for light, sky colour and haze. Include it once in each fragment or vertex shader that needs it. */
export const atmosphereGLSL = /* glsl */ `
  uniform float uTime;
  uniform vec3 uZenith, uMiddle, uHorizon, uGlow;
  uniform vec3 uSunColor, uSunDir, uGlowDir;
  uniform vec3 uSkyLight, uGroundLight;
  uniform float uStars, uFog, uSpring;
  uniform vec4 uLantern;
  uniform vec3 uLanternColor;
  uniform vec4 uBeacons[${MAX_BEACONS}];
  uniform float uReach[${MAX_BEACONS}];
  uniform int uFires;
  uniform vec3 uHero;
  uniform vec4 uPointer;

  vec3 skyColor(vec3 dir) {
    float up = max(dir.y, 0.0);
    vec3 c = mix(uHorizon, uMiddle, smoothstep(0.0, 0.2, up));
    c = mix(c, uZenith, smoothstep(0.1, 0.62, up));
    float toward = max(dot(normalize(vec3(dir.x, max(dir.y, 0.0) * 1.6, dir.z)), uGlowDir), 0.0);
    float t2 = toward * toward;
    float t7 = t2 * t2 * t2 * toward;
    float t14 = t7 * t7;
    c += uGlow * (t7 * 0.32 + t14 * t14 * t14 * 0.55) * (1.0 - smoothstep(0.0, 0.45, up));
    float away = max(-dot(normalize(vec3(dir.x, 0.0, dir.z)), uGlowDir), 0.0);
    return mix(c, mix(uMiddle, uZenith, 0.55), away * 0.55 * (1.0 - smoothstep(0.1, 0.5, up)));
  }

  /** How much of a beacon's light has arrived at a point: inside the reach, and on its moving edge. */
  vec2 firelight(vec3 p) {
    float inside = 0.0;
    float edge = 0.0;
    for (int i = 0; i < ${MAX_BEACONS}; i++) {
      if (i >= uFires) break;
      float r = uReach[i];
      if (r < 0.05) continue;
      float d = distance(p.xz, uBeacons[i].xz);
      inside = max(inside, (1.0 - smoothstep(r - 1.6, r, d)) * (1.0 - smoothstep(9.0, 24.0, d) * 0.85));
      edge += smoothstep(1.5, 0.0, abs(d - r + 0.6)) * (1.0 - smoothstep(12.0, 21.0, r));
    }
    return vec2(inside, min(edge, 1.5));
  }

  vec3 lanternLight(vec3 p, vec3 n) {
    vec3 to = uLantern.xyz - p;
    float d = length(to);
    return uLanternColor * uLantern.w * 1.5 * (0.35 + 0.65 * max(dot(n, to / d), 0.0)) / (0.6 + d * d * 0.55);
  }

  /** Everything but the lantern. It changes slowly from place to place, so large surfaces only need it at their corners. */
  vec3 openLight(vec3 p, vec3 n) {
    vec3 light = mix(uGroundLight, uSkyLight, n.y * 0.5 + 0.5);
    light += uSunColor * max(dot(n, uSunDir), 0.0);
    for (int i = 0; i < ${MAX_BEACONS}; i++) {
      if (i >= uFires) break;
      float power = uBeacons[i].w;
      if (power < 0.01) continue;
      vec3 to = uBeacons[i].xyz - p;
      float d2 = dot(to, to);
      light += vec3(1.0, 0.5, 0.18) * power * 15.0 * (0.4 + 0.6 * max(dot(n, to / sqrt(d2)), 0.0)) / (3.0 + d2);
    }
    return light;
  }

  vec3 lightAt(vec3 p, vec3 n) { return openLight(p, n) + lanternLight(p, n); }

  /** The colour of the air between the reader and a point, with how much of it there is in w. */
  vec4 airTo(vec3 p, float amount) {
    vec3 ray = p - cameraPosition;
    float d = length(ray);
    vec3 dir = ray / d;
    float f = 1.0 - exp(-d * uFog * amount);
    return vec4(skyColor(vec3(dir.x, max(dir.y, 0.015), dir.z)), clamp(f, 0.0, 1.0));
  }

  vec3 haze(vec3 c, vec3 p, float amount) {
    vec4 air = airTo(p, amount);
    return mix(c, air.rgb, air.w);
  }
`;
