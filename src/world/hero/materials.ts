import {
  Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, type BufferGeometry, type Material, type Texture,
} from "three";
import { bagPattern, coatPattern, crownPattern, cuffPattern, plumePattern, sunPattern } from "./ornament";

/** Values shared by everything Nur wears, so that light and wind move together. */
export const heroUniforms = {
  uTime: { value: 0 },
  /** A soft light from behind, which lifts Nur off the background. */
  uRim: { value: new Color(0.5, 0.6, 0.8) },
  /** How far the light has spread through the embroidery, from 0 to 1. */
  uThread: { value: 0 },
  uThreadColor: { value: new Color("#ffd684") },
  /** How the hem leans: sideways, forwards, and the swing of the two legs. */
  uHem: { value: [0, 0, 0, 0] },
  uWind: { value: 0.35 },
  /** Turns the fox fur silver as the elder appears. */
  uElder: { value: 0 },
};

type Patch = { vertex?: string; vertexHead?: string; fragment?: string; fragmentHead?: string; key: string };

/** Adds the rim light, and any extra shader code, to a standard material. */
function patch<M extends MeshStandardMaterial>(material: M, extra: Patch = { key: "plain" }): M {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, heroUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nuniform float uTime;\nuniform vec4 uHem;\nuniform float uWind;\n${extra.vertexHead ?? ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${extra.vertex ?? ""}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uRim;\nuniform float uThread;\nuniform vec3 uThreadColor;\nuniform float uTime;\n${extra.fragmentHead ?? ""}`)
      .replace("#include <map_fragment>", `#include <map_fragment>\n${extra.fragment ?? ""}`)
      .replace(
        "#include <opaque_fragment>",
        `float rimEdge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.2);
         float rimSky = 0.35 + 0.65 * saturate(normal.y * 0.6 + 0.5);
         outgoingLight += uRim * rimEdge * rimSky * (0.35 + diffuseColor.rgb);
         #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => extra.key;
  return material;
}

/** Threads that light up from the hem towards the shoulders as the story goes on. */
const threads = (material: MeshPhysicalMaterial, glow: Texture, extra: Partial<Patch> = {}) => {
  material.emissiveMap = glow;
  material.emissive = new Color(1, 1, 1);
  const compiled = patch(material, { key: `threads${extra.key ?? ""}`, ...extra });
  const base = compiled.onBeforeCompile;
  compiled.onBeforeCompile = (shader, renderer) => {
    base.call(compiled, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `float glowMask = texture2D(emissiveMap, vEmissiveMapUv).r;
       float reach = smoothstep(vEmissiveMapUv.y - 0.12, vEmissiveMapUv.y + 0.02, uThread * 1.14);
       float shimmer = 0.82 + 0.18 * sin(uTime * 1.7 + vEmissiveMapUv.x * 40.0 + vEmissiveMapUv.y * 9.0);
       totalEmissiveRadiance *= glowMask * reach * shimmer * uThreadColor * 1.15;`,
    );
  };
  return compiled;
};

const felt = (color: string, map?: Texture) =>
  new MeshPhysicalMaterial({
    color, map: map ?? null, roughness: 0.82, vertexColors: true,
    sheen: 0.55, sheenRoughness: 0.55, sheenColor: new Color(color).lerp(new Color("#ffffff"), 0.5),
  });

const vinyl = (color: string, roughness = 0.42, clearcoat = 0.4) =>
  new MeshPhysicalMaterial({ color, roughness, clearcoat, clearcoatRoughness: 0.32, vertexColors: true });

/** The hem follows the legs and the wind. The coat's origin sits at the waist. */
const hem = `
  float hemK = smoothstep(-0.02, -0.2, position.y);
  float front = smoothstep(-0.12, 0.3, position.z);
  float leg = position.x > 0.0 ? uHem.z : uHem.w;
  transformed.x += hemK * (uHem.x + sin(uTime * 2.1 + position.z * 9.0) * 0.006 * uWind);
  transformed.z += hemK * (uHem.y + mix(min(leg, 0.0), max(leg, 0.0), front) * smoothstep(0.0, 0.16, abs(position.x)));
  transformed.y += hemK * abs(leg) * 0.12 * smoothstep(0.02, 0.2, abs(position.x));
`;

export type HeroMaterials = ReturnType<typeof createHeroMaterials>;

export function createHeroMaterials(detail: number) {
  const coat = coatPattern(detail);
  const cuff = cuffPattern();
  const crown = crownPattern();
  const bag = bagPattern();
  const glass = new MeshBasicMaterial({ color: new Color(2.6, 1.9, 1.05), transparent: true, opacity: 0.55, depthWrite: false });
  const laptop = new MeshPhysicalMaterial({
    color: "#c9ced6", metalness: 0.75, roughness: 0.32, vertexColors: true,
    emissive: new Color("#ffe2a6"), emissiveMap: sunPattern(), emissiveIntensity: 2.2,
  });

  return {
    skin: patch(vinyl("#e9b186", 0.5, 0.28)),
    eye: patch(vinyl("#1a0c08", 0.12, 1)),
    glint: new MeshBasicMaterial({ color: new Color(1.5, 1.5, 1.5) }),
    brow: patch(vinyl("#24120d", 0.85, 0)),
    browElder: patch(vinyl("#f6f1e8", 0.7, 0)),
    mouth: patch(vinyl("#7c2f26", 0.5, 0.1)),
    laugh: patch(vinyl("#54121c", 0.6, 0)),
    tongue: patch(vinyl("#ef7466", 0.4, 0.3)),
    coat: threads(felt("#ffffff", coat.map), coat.glow, { key: "coat", vertex: hem }),
    wool: patch(felt("#f3e4cb")),
    cuff: threads(felt("#ffffff", cuff.map), cuff.glow, { key: "cuff" }),
    crown: threads(felt("#ffffff", crown.map), crown.glow, { key: "crown" }),
    collar: patch(felt("#0f93a8")),
    sash: patch(felt("#d5322b")),
    strap: patch(vinyl("#6b3a20", 0.55, 0.15)),
    bag: threads(felt("#ffffff", bag.map), bag.glow, { key: "bag" }),
    laptop: patch(laptop),
    trousers: patch(felt("#23325c")),
    boot: patch(vinyl("#ffffff", 0.38, 0.45)),
    sole: patch(vinyl("#f0dfc0", 0.6, 0.1)),
    plume: patch(new MeshPhysicalMaterial({ map: plumePattern(), roughness: 0.75, vertexColors: true, side: DoubleSide })),
    wood: patch(vinyl("#7d4726", 0.62, 0.12)),
    brass: patch(new MeshPhysicalMaterial({ color: "#f0b24c", metalness: 0.92, roughness: 0.27, vertexColors: true })),
    glass,
    furBase: patch(new MeshStandardMaterial({ color: "#8a3d14", roughness: 0.95, vertexColors: true })),
    fur: fur("#a8400f", "#ff8a2b", "#ffdfae", 0.046, "fox"),
    beardBase: patch(new MeshStandardMaterial({ color: "#cfc8ba", roughness: 0.95, vertexColors: true })),
    beard: fur("#c9c1b2", "#f4efe4", "#ffffff", 0.024, "beard"),
  } satisfies Record<string, Material>;
}

/** Fur is drawn as a stack of thin shells, each showing only the strands that reach it. */
function fur(root: string, middle: string, tip: string, length: number, key: string) {
  const material = new MeshStandardMaterial({ roughness: 0.86, vertexColors: true });
  const colors = { uRoot: { value: new Color(root) }, uMiddle: { value: new Color(middle) }, uTip: { value: new Color(tip) }, uLength: { value: length } };
  const compiled = patch(material, {
    key: `fur-${key}`,
    vertexHead: "attribute float aLayer;\nvarying float vLayer;\nvarying vec3 vRoot;\nuniform float uLength;",
    vertex: `
      vLayer = aLayer;
      vRoot = position;
      vec3 comb = vec3(sin(position.y * 9.0 + position.x * 5.0) * 0.25, -0.62, sin(position.x * 11.0) * 0.2);
      vec3 breeze = vec3(sin(uTime * 2.3 + position.y * 8.0), 0.0, cos(uTime * 1.9 + position.x * 7.0)) * 0.22 * uWind;
      transformed += (normal + (comb + breeze) * aLayer * aLayer) * uLength * aLayer;
    `,
    fragmentHead: `
      varying float vLayer;
      varying vec3 vRoot;
      uniform vec3 uRoot;
      uniform vec3 uMiddle;
      uniform vec3 uTip;
      uniform float uElder;
      vec3 strandHash(vec3 p) {
        p = fract(p * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yxz + 33.33);
        return fract((p.xxy + p.yxx) * p.zyx);
      }`,
    fragment: `
      vec3 grid = vRoot * 210.0;
      vec3 id = floor(grid);
      vec3 rnd = strandHash(id);
      float clump = 0.55 + 0.45 * sin(vRoot.x * 31.0 + sin(vRoot.y * 23.0) * 1.7) * sin(vRoot.z * 29.0 + vRoot.y * 19.0);
      float tall = mix(0.42, 1.0, rnd.x) * mix(0.72, 1.0, clump);
      float away = length(fract(grid) - 0.5 - (rnd - 0.5) * 0.35);
      if (vLayer > 0.02 && (vLayer > tall || away > 0.62 * (1.0 - vLayer / tall) + 0.1)) discard;
      vec3 strand = mix(uRoot, uMiddle, smoothstep(0.0, 0.55, vLayer));
      strand = mix(strand, uTip, smoothstep(0.55, 1.0, vLayer) * (0.35 + 0.65 * rnd.y));
      float gray = dot(strand, vec3(0.3, 0.55, 0.15));
      strand = mix(strand, vec3(0.93, 0.95, 1.0) * (gray * 1.1 + 0.12), uElder * 0.92);
      diffuseColor.rgb = strand * (0.38 + 0.62 * smoothstep(0.0, 0.7, vLayer)) * (0.88 + 0.24 * rnd.z);
    `,
  });
  const base = compiled.onBeforeCompile;
  compiled.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, colors);
    base.call(compiled, shader, renderer);
  };
  return compiled;
}

/** Copies a mesh into instanced layers for the fur material. */
export function furShells(geometry: BufferGeometry, layers: number) {
  const shells = new InstancedBufferGeometry();
  shells.index = geometry.index;
  for (const name of ["position", "normal", "color"]) {
    const attribute = geometry.getAttribute(name);
    if (attribute) shells.setAttribute(name, attribute);
  }
  shells.setAttribute(
    "aLayer",
    new InstancedBufferAttribute(new Float32Array(Array.from({ length: layers }, (_, i) => (i + 1) / layers)), 1),
  );
  shells.instanceCount = layers;
  geometry.computeBoundingSphere();
  shells.boundingSphere = geometry.boundingSphere!.clone();
  shells.boundingSphere.radius += 0.1;
  return shells;
}
