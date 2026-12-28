import {
  BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Matrix4,
  Mesh, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, TubeGeometry, Vector3,
} from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Atmosphere } from "./atmosphere";
import { noise, random } from "./math";
import { prop } from "./props";

/** A golden eagle that circles on the morning air. */
export class Eagle extends Group {
  private readonly flap = { value: 0 };

  constructor(atmosphere: Atmosphere) {
    super();
    const position: number[] = [];
    const index: number[] = [];
    // Each wing is a sheet: s runs from shoulder to tip, c from the leading to the trailing edge.
    for (const side of [-1, 1]) {
      const start = position.length / 3;
      for (let i = 0; i <= 14; i++)
        for (let j = 0; j <= 4; j++) {
          const [s, c] = [i / 14, j / 4];
          const chord = 0.36 * (1 - s * 0.28) * (0.8 + 0.2 * Math.sin(s * 3.1));
          const finger = s > 0.66 ? 0.17 * Math.max(0, Math.sin((s - 0.66) * 46)) * c * c : 0;
          position.push(side * (0.07 + s * 1.05), 0, -0.12 - s * 0.1 + s * s * 0.17 + c * (chord - finger));
        }
      for (let i = 0; i < 14; i++)
        for (let j = 0; j < 4; j++) {
          const a = start + i * 5 + j;
          index.push(a, a + 1, a + 5, a + 1, a + 6, a + 5);
        }
    }
    const wings = new BufferGeometry();
    wings.setAttribute("position", new Float32BufferAttribute(position, 3));
    wings.setIndex(index);
    wings.computeVertexNormals();
    const body = mergeVertices(new IcosahedronGeometry(1, 3).deleteAttribute("uv").deleteAttribute("normal"));
    const p = body.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const tail = Math.max(0, z);
      const head = Math.max(0, -z);
      p.setXYZ(i, x * (0.1 - head * 0.035 + tail * tail * 0.09), y * (0.1 - head * 0.03) * (1 - tail * 0.75), z * 0.42);
    }
    body.computeVertexNormals();
    const material = prop(atmosphere, { color: "#ffffff", roughness: 0.8, side: DoubleSide }, {
      key: "eagle",
      uniforms: { uFlap: this.flap },
      vertexHead: "uniform float uFlap;",
      vertex: `
        float span = smoothstep(0.08, 1.1, abs(position.x));
        transformed.y += span * (0.16 + sin(uFlap - span * 1.3) * 0.36);
        transformed.x *= 1.0 - 0.07 * span * abs(sin(uFlap));`,
      color: `
        float gold = smoothstep(-0.2, -0.42, vAt.z) * step(abs(vAt.x), 0.12);
        float tipped = smoothstep(0.55, 1.1, abs(vAt.x));
        diffuseColor.rgb = mix(mix(vec3(0.27, 0.15, 0.08), vec3(0.1, 0.055, 0.04), tipped), vec3(0.72, 0.44, 0.14), gold);`,
    });
    for (const g of [mergeGeometries([wings, body].map((geometry) => geometry.toNonIndexed().deleteAttribute("normal")))]) {
      const smooth = mergeVertices(g);
      smooth.computeVertexNormals();
      const mesh = new Mesh(smooth, material);
      mesh.frustumCulled = false;
      this.add(mesh);
    }
  }

  /** Flies a slow circle around a point. */
  fly(center: Vector3, radius: number, time: number) {
    const a = time * 0.24;
    this.position.set(center.x + Math.sin(a) * radius, center.y + Math.sin(time * 0.31) * 0.7, center.z + Math.cos(a) * radius * 0.75);
    this.rotation.set(0.06 * Math.sin(time * 0.5), a - Math.PI / 2, 0.42, "YXZ");
    const beat = Math.max(0, Math.sin(time * 0.55));
    this.flap.value = time * 1.1 + beat * beat * 5.2;
  }
}

/** A tile of small apple flowers, close together, over the shade between them. */
function blossomTexture() {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#d58a9a";
  g.fillRect(0, 0, size, size);
  const rnd = random(31);
  const petals = ["#fff6f3", "#ffe9e6", "#ffd9dc", "#fbbfca", "#fff1ea"];
  const flower = (x: number, y: number, r: number, turn: number, color: string, shade: number) => {
    // The tile repeats, so a flower on one edge is drawn again on the other.
    for (const dx of [-size, 0, size])
      for (const dy of [-size, 0, size]) {
        if (x + dx < -r * 2 || x + dx > size + r * 2 || y + dy < -r * 2 || y + dy > size + r * 2) continue;
        g.save();
        g.translate(x + dx, y + dy);
        g.rotate(turn);
        g.fillStyle = `rgba(120, 40, 70, ${shade})`;
        g.beginPath();
        g.arc(r * 0.1, r * 0.16, r * 1.02, 0, Math.PI * 2);
        g.fill();
        for (let k = 0; k < 5; k++) {
          g.rotate((Math.PI * 2) / 5);
          const fade = g.createLinearGradient(0, 0, 0, -r);
          fade.addColorStop(0, "#f6a9ba");
          fade.addColorStop(0.45, color);
          fade.addColorStop(1, color);
          g.fillStyle = fade;
          g.beginPath();
          g.moveTo(0, 0);
          g.bezierCurveTo(-r * 0.62, -r * 0.28, -r * 0.5, -r * 1.02, 0, -r * 0.92);
          g.bezierCurveTo(r * 0.5, -r * 1.02, r * 0.62, -r * 0.28, 0, 0);
          g.fill();
        }
        g.fillStyle = "#f2b13c";
        g.beginPath();
        g.arc(0, 0, r * 0.15, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
  };
  for (let i = 0; i < 520; i++) {
    const late = i / 520;
    flower(rnd() * size, rnd() * size, 15 + rnd() * 9, rnd() * 6.28, petals[Math.floor(rnd() * petals.length)], 0.1 + 0.16 * late);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** A wild apple tree in blossom. Every apple in the world goes back to these hills. */
export function createAppleTree(atmosphere: Atmosphere, detail: number) {
  const rnd = random(77);
  const tree = new Group();
  const branches: BufferGeometry[] = [];
  const ends: { at: Vector3; size: number }[] = [];
  const grow = (from: Vector3, direction: Vector3, length: number, radius: number, depth: number) => {
    const points = [from.clone()];
    const heading = direction.clone();
    for (let i = 1; i <= 4; i++) {
      heading.x += (rnd() - 0.5) * 0.42;
      heading.z += (rnd() - 0.5) * 0.42;
      heading.y += 0.06;
      heading.normalize();
      points.push(points[i - 1].clone().addScaledVector(heading, length / 4));
    }
    const tube = new TubeGeometry(new CatmullRomCurve3(points), 8, 1, depth === 0 ? 10 : 6);
    const p = tube.getAttribute("position");
    const curve = new CatmullRomCurve3(points);
    const sides = depth === 0 ? 11 : 7;
    for (let i = 0; i < p.count; i++) {
      const t = Math.floor(i / sides) / 8;
      const c = curve.getPoint(t);
      const flare = depth === 0 ? 1 + 0.9 * Math.exp(-t * 9) : 1;
      const r = radius * (1 - t * 0.42) * flare;
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r);
    }
    branches.push(tube);
    const tip = points[4];
    if (depth >= 1) ends.push({ at: points[3], size: 0.5 + rnd() * 0.2 });
    if (depth >= 3) {
      ends.push({ at: tip, size: 0.55 + rnd() * 0.28 });
      return;
    }
    const forks = depth === 0 ? 4 : 3;
    const spin = rnd() * 6.28;
    for (let i = 0; i < forks; i++) {
      const a = spin + (i / forks) * Math.PI * 2 + (rnd() - 0.5) * 0.7;
      const spread = 0.75 + rnd() * 0.45;
      const out = new Vector3(Math.cos(a) * spread, 0.62 + rnd() * 0.35, Math.sin(a) * spread).add(heading.clone().multiplyScalar(0.5)).normalize();
      grow(tip, out, length * (0.62 + rnd() * 0.16), radius * 0.56, depth + 1);
    }
  };
  grow(new Vector3(0, -0.15, 0), new Vector3(0.12, 1, 0.04).normalize(), 1.75, 0.23, 0);
  const wood = new Mesh(mergeGeometries(branches), prop(atmosphere, { color: "#6b4a3c", roughness: 0.92 }, {
    key: "bark",
    color: `
      float rib = texture2D(uNoise, vec2(atan(vAt.x, vAt.z) * 0.9, vAt.y * 0.14)).g;
      diffuseColor.rgb *= 0.55 + 0.85 * smoothstep(0.3, 0.7, rib);`,
  }));
  wood.castShadow = wood.receiveShadow = true;
  tree.add(wood);

  const puff = mergeVertices(new IcosahedronGeometry(1, Math.round(4 + 4 * detail)).deleteAttribute("uv").deleteAttribute("normal"));
  const q = puff.getAttribute("position");
  for (let i = 0; i < q.count; i++) {
    const [x, y, z] = [q.getX(i), q.getY(i), q.getZ(i)];
    const k = 1 + 0.22 * noise(x * 2.6 + 4, y * 2.6 + z * 2.1) + 0.1 * noise(x * 6, z * 6 + y * 5);
    q.setXYZ(i, x * k, y * k * 0.8, z * k);
  }
  puff.computeVertexNormals();
  const blossom = prop(atmosphere, { color: "#ffffff", roughness: 0.9 }, {
    key: "blossom",
    uniforms: { uBlossom: { value: blossomTexture() } },
    vertexHead: "varying vec3 vTree;\nvarying vec3 vFace;",
    vertex: `
      transformed += normal * 0.035 * sin(uTime * 1.3 + instanceMatrix[3].x * 3.0 + position.y * 4.0);
      vTree = (instanceMatrix * vec4(position, 1.0)).xyz;
      vFace = normalize(mat3(instanceMatrix) * normal);`,
    fragmentHead: "uniform sampler2D uBlossom;\nvarying vec3 vTree;\nvarying vec3 vFace;",
    color: `
      vec3 side = pow(abs(vFace), vec3(5.0));
      side /= side.x + side.y + side.z;
      vec3 q = vTree * 1.05;
      vec3 petals = texture2D(uBlossom, q.zy).rgb * side.x + texture2D(uBlossom, q.xz).rgb * side.y + texture2D(uBlossom, q.xy).rgb * side.z;
      float deep = smoothstep(-0.8, 0.5, vAt.y);
      diffuseColor.rgb = petals * mix(vec3(0.62, 0.4, 0.58), vec3(1.06, 1.04, 1.04), deep);`,
    glow: `
      // Petals let the sun through.
      vec3 seen = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);
      float through = pow(max(dot(seen, uSunDir), 0.0), 2.0);
      totalEmissiveRadiance += diffuseColor.rgb * uSunColor * vec3(1.0, 0.78, 0.7) * (0.05 + through * 0.24);`,
  });
  const puffs = new InstancedMesh(puff, blossom, ends.length);
  const quaternion = new Quaternion();
  // The nearest ones are drawn first, seen from the last view of the story, so that they hide the rest from the start.
  const front = new Vector3(0.5, 0, -0.87);
  ends
    .map(({ at, size }) => {
      quaternion.setFromAxisAngle(new Vector3(rnd() - 0.5, 1, rnd() - 0.5).normalize(), rnd() * 6.28);
      return { near: at.dot(front), matrix: new Matrix4().compose(at, quaternion, new Vector3(size, size * 0.86, size)) };
    })
    .sort((a, b) => b.near - a.near)
    .forEach(({ matrix }, i) => puffs.setMatrixAt(i, matrix));
  puffs.castShadow = true;
  puffs.receiveShadow = true;
  tree.add(puffs);

  // Loose flowers around the clouds of blossom, so that its edge isn't smooth.
  const count = Math.round(5200 * detail);
  const flowers = new InstancedMesh(
    new PlaneGeometry(0.105, 0.105),
    prop(atmosphere, { color: "#ffffff", roughness: 0.85, side: DoubleSide }, {
      key: "flower",
      vertexHead: "varying vec2 vPetal;",
      vertex: "vPetal = uv * 2.0 - 1.0;",
      fragmentHead: "varying vec2 vPetal;",
      color: `
        float around = atan(vPetal.y, vPetal.x);
        float reach = 0.62 + 0.36 * abs(cos(around * 2.5));
        float from = length(vPetal);
        if (from > reach) discard;
        diffuseColor.rgb = mix(vec3(1.0, 0.75, 0.25), mix(vec3(1.0, 0.72, 0.78), vec3(1.0, 0.95, 0.94), smoothstep(0.2, 0.7, from)), smoothstep(0.1, 0.22, from));`,
      glow: "totalEmissiveRadiance += diffuseColor.rgb * (uSunColor * vec3(1.0, 0.76, 0.8) * 0.3 + uSkyLight * 0.12);\ndiffuseColor.rgb *= 0.3;",
    }),
    count,
  );
  const tint = new Color();
  const matrix = new Matrix4();
  for (let i = 0; i < count; i++) {
    const { at, size } = ends[Math.floor(rnd() * ends.length)];
    const [a, b] = [rnd() * 6.28, Math.acos(rnd() * 2 - 1)];
    const out = new Vector3(Math.sin(b) * Math.cos(a), Math.cos(b) * 0.84, Math.sin(b) * Math.sin(a));
    const place = at.clone().addScaledVector(out, size * (0.94 + rnd() * 0.24));
    quaternion.setFromUnitVectors(new Vector3(0, 0, 1), out.add(new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize());
    matrix.compose(place, quaternion, new Vector3().setScalar(0.7 + rnd() * 0.7));
    flowers.setMatrixAt(i, matrix);
    flowers.setColorAt(i, tint.setScalar(0.86 + rnd() * 0.2));
  }
  tree.add(flowers);
  return tree;
}
