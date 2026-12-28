import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Group, Mesh, Points, ShaderMaterial, Vector3, type IUniform } from "three";
import type { Atmosphere } from "./atmosphere";
import { clamp } from "./math";

/** A pair of ram's horns, drawn in stars. Places run from -1 to 1. */
const stars: [number, number][] = [
  [0, -0.86], [0, -0.42], [0, 0.02],
  [0.2, 0.36], [0.5, 0.62], [0.82, 0.42], [0.76, 0.06], [0.46, 0.08],
  [-0.2, 0.36], [-0.5, 0.62], [-0.82, 0.42], [-0.76, 0.06], [-0.46, 0.08],
  [0.42, -0.5], [-0.42, -0.5],
];
const lines: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [2, 8], [8, 9], [9, 10], [10, 11], [11, 12], [1, 13], [1, 14],
];
/** The stars that carry a name, in the order the names are given. */
const named = [4, 9, 6, 11, 0, 3, 8, 5, 10, 13, 14];

const HEIGHT = 60;

/** What Nur works with, written in the sky above the yurt's open crown. */
export class Constellation extends Group {
  readonly shown = { value: 0 };
  readonly places: Vector3[];

  constructor(names: number, atmosphere: Atmosphere, spread: number, scale: { value: number }) {
    super();
    const at = (i: number) => new Vector3(stars[i][0] * spread, HEIGHT, stars[i][1] * spread);
    this.places = named.slice(0, names).map(at);
    const uniforms = { ...(atmosphere.uniforms as unknown as Record<string, IUniform>), uShown: this.shown, uScale: scale };

    const position: number[] = [];
    const along: number[] = [];
    const index: number[] = [];
    lines.forEach(([a, b], i) => {
      const [p, q] = [at(a), at(b)];
      const dir = q.clone().sub(p).normalize();
      p.addScaledVector(dir, 1);
      q.addScaledVector(dir, -1);
      const side = new Vector3(-dir.z, 0, dir.x).multiplyScalar(0.06);
      const start = position.length / 3;
      for (const [point, t] of [[p, 0], [q, 1]] as const)
        for (const s of [-1, 1]) {
          position.push(point.x + side.x * s, point.y, point.z + side.z * s);
          along.push(t, i / lines.length);
        }
      index.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
    });
    const threads = new BufferGeometry();
    threads.setAttribute("position", new Float32BufferAttribute(position, 3));
    threads.setAttribute("aAlong", new Float32BufferAttribute(along, 2));
    threads.setIndex(index);
    const lineMesh = new Mesh(threads, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2, uniforms,
      vertexShader: `attribute vec2 aAlong; varying vec2 vAlong; void main() { vAlong = aAlong; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vAlong; uniform float uShown;
        void main() {
          float mine = clamp(uShown * 1.7 - vAlong.y * 0.9, 0.0, 1.0);
          if (vAlong.x > mine) discard;
          gl_FragColor = vec4(vec3(0.8, 0.86, 1.0) * 0.85 * smoothstep(0.0, 0.1, mine), 1.0);
        }`,
    }));
    this.add(lineMesh);

    const dots = new BufferGeometry();
    dots.setAttribute("position", new Float32BufferAttribute(stars.flatMap((_, i) => at(i).toArray()), 3));
    dots.setAttribute("aOrder", new Float32BufferAttribute(stars.map((_, i) => i / stars.length), 1));
    const points = new Points(dots, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms,
      vertexShader: `
        attribute float aOrder; uniform float uShown, uScale, uTime; varying float vOn; varying float vSpin;
        void main() {
          vOn = smoothstep(aOrder * 0.55, aOrder * 0.55 + 0.25, uShown);
          vSpin = uTime * 0.3 + aOrder * 20.0;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (2.9 + 0.6 * sin(uTime * 1.6 + aOrder * 30.0)) * uScale * (0.4 + 0.6 * vOn) / -mv.z;
        }`,
      fragmentShader: `
        varying float vOn;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float d = length(q);
          float rays = max(smoothstep(0.075, 0.0, abs(q.x)) * (1.0 - abs(q.y)), smoothstep(0.075, 0.0, abs(q.y)) * (1.0 - abs(q.x)));
          float a = smoothstep(0.24, 0.12, d) * 2.4 + pow(max(1.0 - d, 0.0), 3.0) * 0.5 + rays * rays * 1.1;
          gl_FragColor = vec4(mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.88, 0.6), 0.5) * a * vOn, 1.0);
        }`,
    }));
    points.frustumCulled = lineMesh.frustumCulled = false;
    this.add(points);
  }

  /** How many of the names can be read. */
  get lit() {
    return this.places.filter((_, i) => this.strength(i) > 0.3).length;
  }

  /** How bright a name is at the current moment. */
  strength(i: number) {
    const start = 0.3 + (i / Math.max(1, this.places.length)) * 0.4;
    return clamp((this.shown.value - start) / 0.2);
  }
}
