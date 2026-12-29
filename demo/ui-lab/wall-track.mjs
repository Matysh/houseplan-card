/**
 * #1778 prototype: two wall-mounted copies of the ceiling track. The published model is turned with
 * its ceiling side to the wall and its three heads are swivelled on their stems to look into the
 * room and down, so the lab needs no new geometry and no new catalogue package.
 */
import { readFileSync } from 'node:fs';
import { digest } from './ha-runtime.mjs';

const SOURCE = 'light_track';
/** The heads in the published model: where they join their stems, and below which height each part starts. */
const HEADS = [-0.52, 0, 0.52], JOINT = [0.13, -0.0235], TILT = 25 * Math.PI / 180;
const HEAD_TOP = { 'furn.body': 0.19, 'furn.fittings': 0.1, 'furn.trim': 0.08, 'furn.lights': 1 };

/** Tilts a head towards the floor of a horizontal track; `aside` also turns it a quarter about its stem. */
const swivel = (aside, [x, y, z], [cx, cy, cz] = [0, 0, 0]) => {
  const dx = x - cx, dy = y - cy, dz = z - cz, sin = Math.sin(TILT), cos = Math.cos(TILT);
  const down = dy * cos + dz * sin, out = dz * cos - dy * sin;
  return aside ? [cx + out, cy + down, cz - dx] : [x, cy + down, cz + out];
};
const jointOf = ([x]) => [HEADS.reduce((a, b) => Math.abs(b - x) < Math.abs(a - x) ? b : a), ...JOINT];

/** The ceiling side goes to the wall (-Z): along the wall, then the same turned upright. */
const copies = {
  light_track_wall: { turn: ([x, y, z]) => [-x, -z, -y], aside: false, elevation: 200,
    name: { en: 'Wall track, horizontal', ru: 'Настенный трек, горизонтальный' } },
  light_track_wall_vertical: { turn: ([x, y, z]) => [z, -x, -y], aside: true, elevation: 90,
    name: { en: 'Wall track, vertical', ru: 'Настенный трек, вертикальный' } },
};
const round = value => Math.round(value * 1e4) / 1e4 || 0;

/** Swivels the heads, turns the model in place, then puts the base centre back at the origin. */
export function turnGlb(source, { turn, aside }) {
  const data = Buffer.from(source), jsonLength = data.readUInt32LE(12);
  const gltf = JSON.parse(data.subarray(20, 20 + jsonLength)), bin = 28 + jsonLength;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], positions = [];
  const open = index => {
    const accessor = gltf.accessors[index], view = gltf.bufferViews[accessor.bufferView];
    if (accessor.componentType !== 5126 || (view.byteStride ?? 12) !== 12) throw new Error('Unexpected track model layout');
    const at = bin + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    accessor.min = [Infinity, Infinity, Infinity]; accessor.max = [-Infinity, -Infinity, -Infinity];
    return { accessor, read: i => [0, 4, 8].map(n => data.readFloatLE(at + i * 12 + n)), write: (i, point) => point.forEach((value, n) => {
      const next = Math.fround(value);
      data.writeFloatLE(next, at + i * 12 + n * 4);
      accessor.min[n] = Math.min(accessor.min[n], next); accessor.max[n] = Math.max(accessor.max[n], next);
    }) };
  };
  for (const mesh of gltf.meshes) for (const { attributes, material } of mesh.primitives) {
    const position = open(attributes.POSITION), normal = open(attributes.NORMAL), top = HEAD_TOP[gltf.materials[material].name];
    for (let i = 0; i < position.accessor.count; i++) {
      const p = position.read(i), n = normal.read(i), head = p[1] < top;
      position.write(i, turn(head ? swivel(aside, p, jointOf(p)) : p));
      normal.write(i, turn(head ? swivel(aside, n) : n));
    }
    for (const n of [0, 1, 2]) { min[n] = Math.min(min[n], position.accessor.min[n]); max[n] = Math.max(max[n], position.accessor.max[n]); }
    positions.push(attributes.POSITION);
  }
  const shift = [-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2], move = point => point.map((value, n) => value + shift[n]);
  for (const index of positions) {
    const { accessor, read, write } = open(index);
    for (let i = 0; i < accessor.count; i++) write(i, move(read(i)));
  }
  let json = Buffer.from(JSON.stringify(gltf));
  json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
  const head = Buffer.from(data.subarray(0, 20)), rest = data.subarray(20 + jsonLength);
  head.writeUInt32LE(20 + json.length + rest.length, 8); head.writeUInt32LE(json.length, 12);
  return { glb: Buffer.concat([head, json, rest]), move, min: move(min), max: move(max) };
}

/** Adds the two items and their objects to a verified catalogue that already has the lamp fields. */
export function withWallTracks(furniture) {
  const { manifest } = furniture, source = manifest.items[SOURCE];
  if (!source?.light) return furniture;
  const items = { ...manifest.items }, rows = { ...manifest.objects }, objects = new Map(furniture.objects);
  const add = (body, kind, extra) => {
    const sha = digest(body);
    rows[sha] = { kind, bytes: body.length, ...extra }; objects.set(`${sha}.${kind}`, body);
    return sha;
  };
  const view = name => readFileSync(new URL(`./lamp-views/${name}`, import.meta.url));
  for (const [id, { turn, aside, elevation, name }] of Object.entries(copies)) {
    const { glb, move, min, max } = turnGlb(objects.get(`${source.model}.glb`), { turn, aside });
    const still = value => move(turn(value)).map(round), head = value => still(swivel(aside, value, jointOf(value)));
    const [width, height, depth] = max.map((value, n) => Math.round((value - min[n]) * 100));
    const { light } = source;
    items[id] = { ...source, name, width, depth, height, elevation,
      fallback: [{ ...source.fallback[0], top: height }],
      model: add(glb, 'glb', { model: { ...rows[source.model].model, min, max } }),
      preview: add(view(`${id}.webp`), 'webp'), mask: add(view(`${id}.png`), 'png'),
      light: { ...light, mount: { at: 'wall', point: still(light.mount.point) }, source: head(light.source),
        emitters: light.emitters.map(emitter => ({ ...emitter, center: head(emitter.center) })), axis: turn(swivel(aside, light.axis)).map(round) } };
  }
  return { ...furniture, manifest: { ...manifest, items, objects: rows }, objects };
}
