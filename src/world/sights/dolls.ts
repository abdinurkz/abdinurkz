import { Color, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Object3D, Vector2, type Vector3 } from "three";
import type { Atmosphere } from "../atmosphere";
import { random } from "../math";
import { ink, prop } from "../props";

export type Doll = { place: Vector3; yaw: number; size?: number; coat?: string };

const COATS = ["#c92b26", "#0f8296", "#d98a22", "#7d2a66", "#2f6f4e", "#2f4f9e"];
export const DOLL_HEIGHT = 0.82;
const outline = [
  [0, 0], [0.148, 0], [0.165, 0.016], [0.164, 0.09], [0.146, 0.2], [0.124, 0.31], [0.1, 0.375], [0.074, 0.408],
  [0.094, 0.44], [0.118, 0.48], [0.127, 0.525], [0.123, 0.566], [0.15, 0.572], [0.156, 0.6], [0.146, 0.632], [0.118, 0.68],
  [0.078, 0.74], [0.036, 0.79], [0.02, 0.805], [0.026, 0.822], [0.018, 0.84], [0, 0.846],
] as const;

/** Wooden peg people in felt coats. They have no arms, so they rock and hop when they are glad. */
export class Dolls extends InstancedMesh {
  /** How much they move, from 0 to 1. */
  readonly joy: { value: number };
  /** The colour of the lamp that shines on them, which can be a fire, a screen or their own lantern. */
  readonly glow: { value: Color };

  constructor(atmosphere: Atmosphere, dolls: Doll[], lamp: Vector3, seed = 1) {
    const joy = { value: 0 };
    const glow = { value: new Color(0, 0, 0) };
    const geometry = new LatheGeometry(outline.map(([r, y]) => new Vector2(r, y)), 26);
    super(geometry, prop(atmosphere, { roughness: 0.72 }, {
      key: "doll",
      uniforms: { uJoy: joy, uLampColor: glow, uLamp: { value: lamp } },
      vertexHead: "attribute vec3 aCoat;\nattribute float aSeed;\nuniform float uJoy;\nvarying vec3 vCoat;\nvarying vec3 vPlace;\nvarying vec3 vOut;",
      vertex: `
        vCoat = aCoat;
        float beat = uTime * (2.6 + aSeed * 0.8) + aSeed * 40.0;
        float rock = sin(beat) * 0.11 * uJoy;
        transformed.xy += vec2(-transformed.y, transformed.x) * rock;
        transformed.y += pow(abs(sin(beat)), 1.4) * 0.09 * uJoy * step(0.35, aSeed);
        vPlace = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        vOut = normalize(mat3(modelMatrix * instanceMatrix) * normal);`,
      fragmentHead: "varying vec3 vCoat;\nvarying vec3 vPlace;\nvarying vec3 vOut;\nuniform vec3 uLampColor;\nuniform vec3 uLamp;",
      color: `
        float a = atan(vAt.x, vAt.z);
        float y = vAt.y;
        float grain = texture2D(uNoise, vAt.xy * 2.4 + vCoat.rg * 7.0).a;
        vec3 gold = ${ink("#f0b64a")};
        // The coat: two front edges, a belt and a hem.
        vec3 felt = vCoat * (0.82 + 0.3 * grain);
        float front = smoothstep(0.14, 0.12, abs(a)) - smoothstep(0.07, 0.05, abs(a));
        float hem = smoothstep(0.06, 0.055, y) * smoothstep(0.03, 0.035, y);
        float belt = smoothstep(0.213, 0.218, y) * smoothstep(0.248, 0.243, y);
        felt = mix(felt, gold, max(max(front, hem), belt * 0.95));
        // The face.
        vec3 skin = ${ink("#e6a273")} * (0.92 + 0.12 * grain);
        vec2 f = vec2(abs(a) * 0.125, y - 0.522);
        skin = mix(skin, ${ink("#e0604f")}, smoothstep(0.026, 0.008, length(f - vec2(0.078, -0.024))) * 0.65);
        skin = mix(skin, vec3(0.03, 0.012, 0.02), smoothstep(0.0155, 0.0125, length((f - vec2(0.046, 0.004)) * vec2(1.0, 0.85))));
        float smile = abs(length(vec2(f.x, f.y + 0.012)) - 0.026);
        skin = mix(skin, vec3(0.2, 0.03, 0.03), smoothstep(0.005, 0.0025, smile) * step(f.y, -0.024) * step(abs(a), 0.5));
        // The hat, white felt with a dark brim and a red tassel.
        vec3 hat = ${ink("#f3e8d2")} * (0.86 + 0.2 * grain);
        float curl = abs(fract(a * 1.909 + 0.5) - 0.5) * 2.0;
        hat = mix(hat, vCoat * 0.62, step(y, 0.633) * step(0.3, abs(curl - 0.5) * 2.0 + abs(y - 0.602) * 22.0 - 0.1));
        hat = mix(hat, ${ink("#c92b26")}, step(0.803, y));
        diffuseColor.rgb = y < 0.41 ? felt : y < 0.569 ? skin : hat;`,
      glow: `
        vec3 toLamp = uLamp - vPlace;
        float seen = max(dot(normalize(vOut), normalize(toLamp)) * 0.75 + 0.25, 0.0);
        totalEmissiveRadiance += diffuseColor.rgb * uLampColor * seen / (1.0 + dot(toLamp, toLamp) * 0.05);`,
    }), dolls.length);
    this.joy = joy;
    this.glow = glow;
    const rnd = random(seed);
    const holder = new Object3D();
    const coats: number[] = [];
    const seeds: number[] = [];
    dolls.forEach(({ place, yaw, size = 1, coat }, i) => {
      holder.position.copy(place);
      holder.rotation.y = yaw;
      holder.scale.setScalar(size);
      holder.updateMatrix();
      this.setMatrixAt(i, holder.matrix);
      new Color(coat ?? COATS[Math.floor(rnd() * COATS.length)]).toArray(coats, i * 3);
      seeds.push(rnd());
    });
    geometry.setAttribute("aCoat", new InstancedBufferAttribute(new Float32Array(coats), 3));
    geometry.setAttribute("aSeed", new InstancedBufferAttribute(new Float32Array(seeds), 1));
    this.frustumCulled = false;
  }
}
