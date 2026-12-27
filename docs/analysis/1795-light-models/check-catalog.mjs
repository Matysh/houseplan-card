// node check-catalog.mjs <specs.json> <manifest.json> <objects dir>
// Compares the authored light specs with the shipped manifest and the GLB bytes.
import { readFileSync } from 'node:fs';
const [specsPath, manifestPath, objects] = process.argv.slice(2);
const specs = JSON.parse(readFileSync(specsPath, 'utf8'));
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const list = (Array.isArray(specs) ? specs : Object.values(specs.items ?? specs))
  .filter((item) => manifest.items[item.id ?? item.key ?? item.symbol]?.category === 'lighting');
const glb = (file) => {
  const raw = readFileSync(file), length = raw.readUInt32LE(12);
  return { json: JSON.parse(raw.subarray(20, 20 + length)), bin: raw.subarray(28 + length) };
};
const TYPES = { 5121: ['readUInt8', 1], 5123: ['readUInt16LE', 2], 5125: ['readUInt32LE', 4], 5126: ['readFloatLE', 4] };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const read = ({ json, bin }, index) => {
  const a = json.accessors[index], v = json.bufferViews[a.bufferView], [fn, bytes] = TYPES[a.componentType];
  const width = SIZE[a.type], stride = v.byteStride ?? width * bytes, base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, j) => bin[fn](base + i * stride + j * bytes)));
};
const round = (v) => Math.round(v * 1000) / 1000;
const rows = [];
for (const spec of list) {
  const id = spec.id ?? spec.key ?? spec.symbol, item = manifest.items[id];
  const model = glb(`${objects}/${item.model}.glb`), { json } = model;
  const moved = json.nodes.filter((n) => n.translation || n.rotation || n.scale || n.matrix).length;
  const glow = [], all = [], materials = new Set();
  for (const mesh of json.meshes) for (const p of mesh.primitives) {
    const material = json.materials?.[p.material]?.name ?? `#${p.material}`;
    materials.add(material);
    const pos = read(model, p.attributes.POSITION); all.push(...pos);
    if (/lights/.test(material)) glow.push(...pos);
  }
  const bounds = (points) => points.length ? [0, 1, 2].map((k) => {
    let lo = Infinity, hi = -Infinity; for (const p of points) { lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k]); }
    return [round(lo), round(hi)];
  }) : null;
  const full = bounds(all), lamp = bounds(glow);
  const size = full.map(([a, b]) => b - a), nominal = [item.width, item.height, item.depth].map((v) => v / 100);
  const parts = spec.emitters ?? [spec.source];
  const point = (p) => Array.isArray(p) ? p : p.position ?? p.center ?? p.source;
  const inside = lamp && parts.every((p) => point(p).every((v, k) => v >= lamp[k][0] - .02 && v <= lamp[k][1] + .02));
  rows.push({ id, anchorAt: spec.anchorAt, sizeErrorCm: round(Math.max(...size.map((v, k) => Math.abs(v - nominal[k]))) * 100),
    moved, materials: [...materials].join(' '), glow: lamp ? JSON.stringify(lamp) : 'none', source: JSON.stringify(spec.source),
    emitters: spec.emitters?.length ?? 0, axis: spec.axis ? JSON.stringify(spec.axis) : '-', insideGlow: inside,
    finishes: item.finishes?.map((f) => f.key).join(' '), inManifest: ['mount', 'source', 'emitters', 'axis', 'anchorAt'].filter((k) => k in item).join(' ') || 'none' });
}
console.log(JSON.stringify(rows, null, 1));
