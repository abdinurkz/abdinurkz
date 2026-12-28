import {
  AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type IUniform, type Texture,
} from "three";
import type { Atmosphere } from "./atmosphere";

export const SCREEN = { width: 3.2, height: 2 };

/** A picture made of firelight, hanging in the smoke. */
export class Screen extends Group {
  readonly uniforms = {
    uFrom: { value: null as Texture | null },
    uTo: { value: null as Texture | null },
    /** How far the second picture has replaced the first. */
    uTurn: { value: 0 },
    uPower: { value: 0 },
    uTint: { value: new Color("#ffd9a0") },
  };

  /** `source` is the fire that throws the picture, seen from its middle. */
  constructor(atmosphere: Atmosphere, source = new Vector3(0, -2.05, 0.55)) {
    super();
    const uniforms = { ...(atmosphere.uniforms as unknown as Record<string, IUniform>), ...(this.uniforms as unknown as Record<string, IUniform>) };
    const picture = new Mesh(
      new PlaneGeometry(SCREEN.width, SCREEN.height, 24, 1),
      new ShaderMaterial({
        transparent: true, depthWrite: false, uniforms,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec3 p = position;
            p.z += p.x * p.x * 0.07;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: `
          varying vec2 vUv;
          uniform sampler2D uFrom, uTo, uNoise;
          uniform float uTurn, uPower, uTime;
          uniform vec3 uTint;
          void main() {
            float n = texture2D(uNoise, vUv * vec2(1.6, 1.0) * 0.55).r * 0.75 + texture2D(uNoise, vUv * 2.1).g * 0.35;
            float front = uTurn * 1.5 - 0.25;
            float change = smoothstep(front + 0.1, front - 0.1, n);
            vec2 drift = vec2(n - 0.5, 0.5 - n) * 0.05 * (1.0 - abs(uTurn * 2.0 - 1.0));
            vec3 c = mix(texture2D(uFrom, vUv + drift).rgb, texture2D(uTo, vUv + drift).rgb, change);
            float ember = smoothstep(0.1, 0.0, abs(n - front)) * step(0.01, uTurn) * step(uTurn, 0.99);
            vec2 q = abs(vUv * 2.0 - 1.0) * vec2(${(SCREEN.width / 2).toFixed(2)}, ${(SCREEN.height / 2).toFixed(2)});
            vec2 corner = q - vec2(${(SCREEN.width / 2 - 0.13).toFixed(2)}, ${(SCREEN.height / 2 - 0.13).toFixed(2)});
            float outside = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - 0.1;
            float shape = smoothstep(0.02, -0.012, outside);
            float grow = smoothstep(0.0, 0.7, uPower * 1.7 - n);
            float smoke = 0.93 + 0.1 * texture2D(uNoise, vUv * vec2(0.8, 0.5) + vec2(0.0, -uTime * 0.03)).r;
            vec3 light = c * smoke * 1.12 + vec3(1.0, 0.6, 0.2) * ember * 2.2;
            float edge = smoothstep(0.035, 0.0, abs(outside + 0.008)) * 0.7;
            gl_FragColor = vec4(light + uTint * edge, shape * grow * 0.97);
          }`,
      }),
    );
    picture.renderOrder = 5;
    this.add(picture);

    // The beam, from the flame to the four edges of the picture.
    const [w, h] = [SCREEN.width / 2, SCREEN.height / 2];
    const corners = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => new Vector3(x, y, x * x * 0.07));
    this.add(createBeam(atmosphere, source, corners, this.uniforms));
  }
}

type BeamUniforms = { uPower: { value: number }; uTint: { value: Color } };

/** Light with dust in it, from one point to the four corners of a picture. */
export function createBeam(atmosphere: Atmosphere, source: Vector3, corners: Vector3[], { uPower, uTint }: BeamUniforms, strength = 1) {
  const [position, fade] = [[] as number[], [] as number[]];
  corners.forEach((corner, i) => {
    position.push(...source.toArray(), ...corner.toArray(), ...corners[(i + 1) % 4].toArray());
    fade.push(1, 0, 0);
  });
  const cone = new BufferGeometry();
  cone.setAttribute("position", new Float32BufferAttribute(position, 3));
  cone.setAttribute("aFade", new Float32BufferAttribute(fade, 1));
  const beam = new Mesh(cone, new ShaderMaterial({
    transparent: true, depthWrite: false, side: 2, blending: AdditiveBlending,
    uniforms: { ...(atmosphere.uniforms as unknown as Record<string, IUniform>), uPower, uTint, uStrength: { value: strength } },
    vertexShader: `attribute float aFade; varying float vFade; varying vec3 vP; void main() { vFade = aFade; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying float vFade; varying vec3 vP;
      uniform sampler2D uNoise; uniform float uPower, uTime, uStrength; uniform vec3 uTint;
      void main() {
        float dust = texture2D(uNoise, vP.xy * 0.3 + vec2(uTime * 0.01, -uTime * 0.035)).r;
        gl_FragColor = vec4(uTint * (0.018 + 0.12 * vFade * vFade) * smoothstep(0.3, 0.8, dust) * uPower * uStrength, 1.0);
      }`,
  }));
  beam.renderOrder = 4;
  beam.frustumCulled = false;
  return beam;
}
