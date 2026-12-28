import { CanvasTexture, InstancedBufferAttribute, InstancedBufferGeometry, LatheGeometry, Mesh, RepeatWrapping, ShaderMaterial, Vector2, type IUniform } from "three";
import { atmosphereGLSL } from "../atmosphere";
import { horns } from "../hero/ornament";
import { clamp, random, smoothstep } from "../math";
import { DOLL_HEIGHT, Dolls, type Doll } from "./dolls";
import { Sight, type Cue, type Spot } from "./Sight";

/** A strip of horns, white on black. */
function pattern() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  g.fillRect(0, 0, 128, 128);
  g.translate(64, 108);
  horns(g, 104, "#fff", 0.13);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  return texture;
}

/** A crowd in which everyone has one small light. Together the lights rise. */
export class Lanterns extends Sight {
  private readonly crowd: Dolls;
  private readonly uniforms = { uRise: { value: 0 }, uSpread: { value: 0 }, uGone: { value: 0 } };

  constructor(spot: Spot) {
    super(spot);
    const { atmosphere, foot } = spot;
    const rnd = random(61);
    const people: (Doll & { size: number })[] = [];
    for (let tries = 0; people.length < 44 && tries < 4000; tries++) {
      const [a, r] = [rnd() * Math.PI * 2, 1.55 + 5.4 * Math.sqrt(rnd())];
      const [aside, deeper] = [Math.cos(a) * r * 1.15 + 1, Math.sin(a) * r];
      const place = this.at(aside, deeper);
      // The road, the stones, the banner and the way that Nur comes stay free.
      const out = (place.x - foot.x) * spot.side;
      if (out < -0.9 || Math.hypot(aside, deeper) < 1.5 || Math.hypot(aside - 1, deeper - 1.3) < 0.7) continue;
      if (Math.hypot(aside - 1.1, deeper + 1.2) < 1.15 || (deeper < -1 && aside > 0.2 && aside < 2.4)) continue;
      if (people.some((other) => other.place.distanceTo(place) < 0.66)) continue;
      people.push({ place, yaw: Math.atan2(foot.x - place.x, foot.z - place.z) + (rnd() - 0.5) * 0.7, size: 0.86 + rnd() * 0.42 });
    }
    this.mow(this.at(2, 1), 5, 0.45);
    this.crowd = new Dolls(atmosphere, people, spot.flame, 8);
    this.add(this.crowd);

    // One lantern on every hat, and more from people who stand too far away to be seen.
    const places = people.map(({ place, size }) => [place.x, place.y + DOLL_HEIGHT * size + 0.02, place.z]);
    for (let i = 0; i < 46; i++) {
      const p = this.at(-7 + rnd() * 26, 7 + rnd() * 15, -0.6);
      places.push([p.x, p.y, p.z]);
    }
    const body = new LatheGeometry([[0.1, 0], [0.165, 0.004], [0.196, 0.03], [0.206, 0.1], [0.204, 0.22], [0.184, 0.3], [0.128, 0.375], [0.06, 0.41], [0, 0.416]].map(([r, y]) => new Vector2(r, y)), 20);
    const geometry = new InstancedBufferGeometry();
    geometry.index = body.index;
    geometry.setAttribute("position", body.getAttribute("position"));
    geometry.setAttribute("normal", body.getAttribute("normal"));
    geometry.setAttribute("aPlace", new InstancedBufferAttribute(new Float32Array(places.flat()), 3));
    geometry.setAttribute("aSeed", new InstancedBufferAttribute(new Float32Array(places.flatMap(() => [rnd(), rnd(), rnd(), rnd()])), 4));
    const lanterns = new Mesh(geometry, new ShaderMaterial({
      side: 2,
      uniforms: { ...(atmosphere.uniforms as unknown as Record<string, IUniform>), ...this.uniforms, uPattern: { value: pattern() }, uFire: { value: spot.flame } },
      vertexShader: /* glsl */ `
        attribute vec3 aPlace;
        attribute vec4 aSeed;
        uniform float uRise, uSpread, uGone;
        uniform vec3 uFire;
        varying vec3 vAt, vPos, vOut;
        varying float vLit, vHue;
        ${atmosphereGLSL}
        void main() {
          float away = distance(aPlace.xz, uFire.xz);
          vLit = smoothstep(0.0, 1.6, uSpread - away * 0.72 - aSeed.w * 1.4);
          float go = clamp(uRise * 1.5 - aSeed.x * 0.5, 0.0, 1.0);
          float up = go * go * (3.0 - 2.0 * go);
          float turn = aSeed.y * 6.28 + sin(uTime * 0.3 + aSeed.z * 20.0) * 0.4;
          float tilt = sin(uTime * 0.8 + aSeed.x * 30.0) * 0.09 * min(up * 6.0, 1.0);
          mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
          vec3 p = position * (0.95 + 0.4 * aSeed.z) * (1.0 - uGone);
          p.xz = spin * p.xz;
          p.x += p.y * tilt;
          vec3 n = normal;
          n.xz = spin * n.xz;
          vAt = position;
          vOut = n;
          vHue = aSeed.w;
          p += aPlace;
          p.y += up * (5.0 + 13.0 * aSeed.y) + sin(uTime * 0.7 + aSeed.z * 30.0) * 0.14 * min(up * 5.0, 1.0);
          p.x += up * (1.4 + 4.0 * aSeed.z) + sin(uTime * 0.23 + aSeed.x * 20.0) * 0.5 * up;
          p.z -= up * (aSeed.x - 0.2) * 6.0;
          vPos = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vAt, vPos, vOut;
        varying float vLit, vHue;
        uniform sampler2D uPattern;
        ${atmosphereGLSL}
        void main() {
          float v = vAt.y / 0.416;
          float a = atan(vAt.x, vAt.z) / 6.2832;
          float thread = texture2D(uPattern, vec2(a * 9.0, clamp((v - 0.2) / 0.42, 0.0, 1.0))).r * step(0.2, v) * step(v, 0.62);
          float edge = max(step(abs(v - 0.18), 0.018), step(abs(v - 0.65), 0.018));
          vec3 paper = mix(vec3(0.92, 0.82, 0.66), vHue < 0.33 ? vec3(0.9, 0.32, 0.12) : vHue < 0.6 ? vec3(0.95, 0.6, 0.2) : vec3(0.92, 0.82, 0.66), 0.6);
          paper = mix(paper, vec3(0.42, 0.05, 0.04), max(thread, edge) * 0.92);
          float flame = exp(-pow((v - 0.3) * 1.9, 2.0));
          float flicker = 0.92 + 0.08 * sin(uTime * 9.0 + vHue * 60.0);
          vec3 glow = paper * mix(vec3(1.0, 0.36, 0.09), vec3(1.0, 0.62, 0.26), flame) * (0.8 + 1.5 * flame) * flicker;
          vec3 c = mix(paper * lightAt(vPos, normalize(vOut)) * 0.8, glow, vLit);
          gl_FragColor = vec4(haze(c, vPos, 0.7), 1.0);
        }`,
    }));
    lanterns.frustumCulled = false;
    this.add(lanterns);
  }

  play({ into, past }: Cue) {
    this.uniforms.uSpread.value = smoothstep(0.24, 0.62, into) * 22;
    this.uniforms.uRise.value = clamp((into - 0.42) / 0.58) * 0.55 + past * 0.45;
    // Before the next chapter they are only specks among the stars.
    this.uniforms.uGone.value = smoothstep(0.45, 0.95, past);
    this.crowd.joy.value = smoothstep(0.34, 0.6, into) * (1 - 0.7 * past);
    this.crowd.glow.value.setRGB(1, 0.55, 0.22).multiplyScalar(0.5 * smoothstep(0.26, 0.6, into) * (1 - past));
  }
}
