import { Color, MeshStandardMaterial, type IUniform, type MeshStandardMaterialParameters } from "three";
import { atmosphereGLSL, type Atmosphere } from "./atmosphere";

type Extra = {
  key: string;
  vertexHead?: string;
  vertex?: string;
  fragmentHead?: string;
  color?: string;
  glow?: string;
  uniforms?: Record<string, { value: unknown }>;
  /** How much of the haze to add, from 0 to 1. */
  haze?: string;
};

/** A fire that lights the standard materials around it. The world gives its few real lights to the nearest fires. */
export type Fire = { place: { x: number; y: number; z: number }; power: number; reach: number };

/**
 * A standard material for things built by hand. It adds a soft rim of sky light, so that they keep
 * their outline at night, and the same haze as the land. The extra code can move vertices, change
 * the colour or add a glow.
 */
export function prop(atmosphere: Atmosphere, parameters: MeshStandardMaterialParameters, extra: Extra = { key: "prop" }) {
  const material = new MeshStandardMaterial(parameters);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, atmosphere.uniforms as unknown as Record<string, IUniform>, extra.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nuniform float uTime;\nuniform sampler2D uNoise;\nvarying vec3 vAt;\n${extra.vertexHead ?? ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvAt = position;\n${extra.vertex ?? ""}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform sampler2D uNoise;\nvarying vec3 vAt;\n${atmosphereGLSL}\n${extra.fragmentHead ?? ""}`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n${extra.color ?? ""}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${extra.glow ?? ""}`)
      .replace(
        "#include <opaque_fragment>",
        `float rimEdge = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 3.0);
         outgoingLight += (uSkyLight * 0.8 + uHorizon * 0.35) * rimEdge * (0.25 + diffuseColor.rgb) * 0.8;
         outgoingLight = haze(outgoingLight, cameraPosition + (vec4(-vViewPosition, 0.0) * viewMatrix).xyz, ${extra.haze ?? "1.0"});
         #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => extra.key;
  return material;
}

/** Writes a colour as shader code. */
export const ink = (hex: string) => `vec3(${new Color(hex).toArray().map((v) => v.toFixed(4)).join(", ")})`;

export const TONES = {
  wool: new Color("#f3e4cb"),
  red: new Color("#c92b26"),
  sky: new Color("#0f93a8"),
  deep: new Color("#0b4f66"),
  gold: new Color("#f0b64a"),
  wood: new Color("#8a5230"),
  stone: new Color("#8d8791"),
  bronze: new Color("#c98a3c"),
};
