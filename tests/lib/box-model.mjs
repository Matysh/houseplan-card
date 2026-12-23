/**
 * The user's own 3D model of the action tests (houseplan-card#1922): a plain
 * box, 100 × 80 × 50 cm, 12 triangles, one material, as a self-contained GLB.
 * Built here, so that its size and place are plain to read.
 */
export function boxModel([w, h, d] = [1, 0.5, 0.8]) {
  const [x, z] = [w / 2, d / 2];
  const faces = [
    [[0, 0, 1], [[-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z]]],
    [[0, 0, -1], [[x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z]]],
    [[1, 0, 0], [[x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z]]],
    [[-1, 0, 0], [[-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z]]],
    [[0, 1, 0], [[-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z]]],
    [[0, -1, 0], [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]]],
  ];
  const bytes = (list) => Buffer.from(list.buffer);
  const parts = [
    bytes(new Float32Array(faces.flatMap(([, corners]) => corners.flat()))),
    bytes(new Float32Array(faces.flatMap(([normal]) => [normal, normal, normal, normal].flat()))),
    bytes(new Uint16Array(faces.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((corner) => i * 4 + corner)))),
  ];
  const views = parts.map((part, i) => ({ buffer: 0, byteOffset: parts.slice(0, i).reduce((sum, p) => sum + p.length, 0), byteLength: part.length }));
  const document = {
    asset: { version: '2.0', generator: 'houseplan-e2e' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Box' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [{ name: 'plain', pbrMetallicRoughness: { baseColorFactor: [0.75, 0.35, 0.2, 1], metallicFactor: 0, roughnessFactor: 0.9 } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-x, 0, -z], max: [x, h, z] },
      { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' },
    ],
    bufferViews: views, buffers: [{ byteLength: Buffer.concat(parts).length }],
  };
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const chunk = (type, data, fill) => {
    const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4, fill)]);
    return Buffer.concat([u32(padded.length), Buffer.from(type), padded]);
  };
  const body = Buffer.concat([chunk('JSON', Buffer.from(JSON.stringify(document)), 0x20), chunk('BIN\0', Buffer.concat(parts), 0)]);
  return Buffer.concat([Buffer.from('glTF'), u32(2), u32(12 + body.length), body]);
}
