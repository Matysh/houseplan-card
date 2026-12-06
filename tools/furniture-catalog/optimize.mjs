/** Run offline on the GLBs selected from the owner package. */
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { join as pathJoin } from 'node:path';
import { NodeIO, Accessor } from '@gltf-transform/core';
import { weld, simplify, join, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const args = process.argv.slice(2);
const compact = args.includes('--compact');
const [directory, output] = args.filter(value => value !== '--compact');
if (!directory || !output) throw Error('Usage: node optimize.mjs <source-glbs> <output-glbs>');
const io = new NodeIO();
await mkdir(output, { recursive: true });
await MeshoptSimplifier.ready;
for (const name of (await readdir(directory)).filter(name => /^[a-z0-9_]{1,32}\.glb$/.test(name)).sort()) {
  const document = await io.readBinary(await readFile(pathJoin(directory, name)));
  const root = document.getRoot();
  const buffer = root.listBuffers()[0];
  const materials = new Map();
  const primitives = () => root.listMeshes().flatMap(mesh => mesh.listPrimitives());
  const count = () => primitives().reduce((sum, primitive) => sum + primitive.getIndices().getCount() / 3, 0);
  const oldTriangles = count();
  for (const primitive of primitives()) {
    const source = primitive.getMaterial();
    if (!source || source.getBaseColorTexture()) throw Error(`Unsupported material in ${name}`);
    const color = source.getBaseColorFactor();
    const mode = source.getAlphaMode();
    const key = [mode, source.getDoubleSided()].join('/');
    const material = materials.get(key) ?? document.createMaterial(key)
      .setAlphaMode(mode).setDoubleSided(source.getDoubleSided())
      .setMetallicFactor(0).setRoughnessFactor(1);
    materials.set(key, material);
    const data = new Float32Array(primitive.getAttribute('POSITION').getCount() * 4);
    for (let offset = 0; offset < data.length; offset += 4) data.set(color, offset);
    primitive.setAttribute('COLOR_0', document.createAccessor()
      .setBuffer(buffer).setType(Accessor.Type.VEC4).setArray(data));
    primitive.setAttribute('TEXCOORD_0', null).setMaterial(material);
  }
  if (oldTriangles > (compact ? 800 : 9000)) {
    await document.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: compact ? 0.30 : 0.65, error: 0.002 }));
  }
  await document.transform(join(), prune());
  const triangles = count(), packets = primitives().length;
  if (triangles > 9000 || packets > 3) throw Error(`Over budget: ${name}`);
  await writeFile(pathJoin(output, name), await io.writeBinary(document));
  console.log(`${name}: ${triangles} triangles, ${packets} packets`);
}
