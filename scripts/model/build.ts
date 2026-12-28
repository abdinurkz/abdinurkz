/**
 * Sculpts the models and writes them to public/models. Run it with `npm run model`.
 * Pass a name, `nur`, `name` or `road`, to build only that one.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { Document, NodeIO, type Node } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { quantize, reorder } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import { sculpt } from "./mesh.ts";
import { letters } from "./name.ts";
import { parts as nur, type Part } from "./nur.ts";
import { parts as road } from "./road.ts";

async function build(parts: Part[], file: string) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const nodes = new Map<string, Node>();
  let triangles = 0;

  for (const part of parts) {
    const origin = parts.find((p) => p.name === part.parent)?.pivot ?? [0, 0, 0];
    const node = doc.createNode(part.name).setTranslation([
      part.pivot[0] - origin[0],
      part.pivot[1] - origin[1],
      part.pivot[2] - origin[2],
    ]);
    if (part.extras) node.setExtras(part.extras);
    nodes.set(part.name, node);
    if (part.parent) nodes.get(part.parent)!.addChild(node);
    else scene.addChild(node);
    if (!part.field || !part.options) continue;

    const mesh = await sculpt(part.field, part.options);
    if (!mesh.index.length) throw new Error(`${part.name} is empty: its surface lies outside its bounds`);
    for (let i = 0; i < mesh.position.length; i++) mesh.position[i] -= part.pivot[i % 3];
    const accessor = (array: Float32Array | Uint32Array, type: "VEC2" | "VEC3" | "SCALAR") =>
      doc.createAccessor().setArray(array as never).setType(type).setBuffer(buffer);
    const primitive = doc.createPrimitive()
      .setIndices(accessor(mesh.index, "SCALAR"))
      .setAttribute("POSITION", accessor(mesh.position, "VEC3"))
      .setAttribute("NORMAL", accessor(mesh.normal, "VEC3"))
      .setAttribute("COLOR_0", accessor(mesh.color.map((c) => Math.min(1, c)), "VEC3"));
    if (mesh.uv) primitive.setAttribute("TEXCOORD_0", accessor(mesh.uv, "VEC2"));
    // The mesh sits in a child, because quantizing moves and scales the node that holds it.
    node.addChild(doc.createNode(`${part.name}_mesh`).setMesh(doc.createMesh(part.name).addPrimitive(primitive)));
    triangles += mesh.index.length / 3;
  }

  await MeshoptEncoder.ready;
  await doc.transform(
    reorder({ encoder: MeshoptEncoder }),
    quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8, quantizeTexcoord: 12 }),
  );
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const io = new NodeIO()
    .registerExtensions([KHRMeshQuantization, EXTMeshoptCompression])
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  const out = await io.writeBinary(doc);
  mkdirSync("public/models", { recursive: true });
  writeFileSync(`public/models/${file}.glb`, out);
  console.log(`${file}.glb: ${triangles} triangles, ${(out.byteLength / 1024).toFixed(0)} KB`);
}

const only = process.argv[2];
if (!only || only === "nur") await build(nur, "nur");
if (!only || only === "name") await build(await letters("ABDINUR"), "name");
if (!only || only === "road") await build(road, "road");
