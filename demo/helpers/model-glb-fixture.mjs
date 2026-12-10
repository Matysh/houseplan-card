import { createHash } from 'node:crypto';

/** A small asymmetric solid, without externally sourced geometry or textures. */
export function modelGlbFixture({ repetitions = 1, materials, rgba } = {}) {
  const vertices = new Float32Array([
    0,0,0, 1.5,0,0, 0,0,.75,
    0,0,0, .3,1.2,.2, 1.5,0,0,
    1.5,0,0, .3,1.2,.2, 0,0,.75,
    0,0,.75, .3,1.2,.2, 0,0,0,
  ]);
  const position = Buffer.from(vertices.buffer);
  const colors = rgba ? Buffer.from(Array.from({ length: vertices.length / 3 }, () => rgba).flat()) : null;
  const raw = colors ? Buffer.concat([position, colors]) : position;
  const extensionsUsed = [...new Set((materials ?? []).flatMap(material => Object.keys(material.extensions ?? {})))];
  const model = { min: [0,0,0], max: [1.5,1.2,.75], triangles: 4 * repetitions, packets: 1, texels: 0 };
  const json = {
    asset: { version: '2.0' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    buffers: [{ byteLength: raw.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: position.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: vertices.length / 3, type: 'VEC3',
      min: model.min, max: model.max }],
    materials: materials ?? [{ doubleSided: true, pbrMetallicRoughness: {
      baseColorFactor: [.85,.18,.05,1], metallicFactor: 0, roughnessFactor: 1,
    } }],
    meshes: [{ primitives: Array.from({ length: repetitions }, () => ({
      attributes: { POSITION: 0, ...(colors ? { COLOR_0: 1 } : {}) }, material: 0,
    })) }],
    ...(extensionsUsed.length ? { extensionsUsed } : {}),
  };
  if (colors) {
    json.bufferViews.push({ buffer: 0, byteOffset: position.length, byteLength: colors.length });
    json.accessors.push({ bufferView: 1, componentType: 5121, normalized: true, count: colors.length / 4, type: 'VEC4' });
    model.packets = repetitions;
  }
  if (materials?.[0]?.alphaMode === 'BLEND') model.packets = repetitions * (materials[0].doubleSided ? 2 : 1);
  return fixtureGlb(json, raw, model, "asymmetric.glb");
}

function fixtureGlb(json, raw, model, name) {
  let text = JSON.stringify(json);
  text = text.padEnd(Math.ceil(text.length / 4) * 4, ' ');
  const encoded = Buffer.from(text);
  const out = Buffer.alloc(28 + encoded.length + raw.length);
  out.write('glTF'); out.writeUInt32LE(2,4); out.writeUInt32LE(out.length,8);
  out.writeUInt32LE(encoded.length,12); out.writeUInt32LE(0x4e4f534a,16); encoded.copy(out,20);
  out.writeUInt32LE(raw.length,20 + encoded.length); out.writeUInt32LE(0x004e4942,24 + encoded.length);
  raw.copy(out,28 + encoded.length);
  const asset_id = createHash('sha256').update(out).digest('hex');
  const row = { asset_id, name, mime: 'model/gltf-binary',
    url: '/api/houseplan/content/assets/_/' + asset_id + '.glb', bytes: out.length, model, used_by: [] };
  return { bytes: out, row };
}

/** A translucent floor-contact tray, or an opaque plate with its top above the floor. */
export function modelGlbFloorContactFixture({ opaqueRaised = false } = {}) {
  const y = opaqueRaised ? .15 : 0;
  const positions = new Float32Array([
    0,y,0, 0,y,1, 1,y,1, 0,y,0, 1,y,1, 1,y,0,
    0,0,0, 1,0,0, 1,.15,0, 0,0,0, 1,.15,0, 0,.15,0,
  ]);
  const data = Buffer.from(positions.buffer);
  const model = { min:[0,0,0], max:[1,Math.fround(.15),1], triangles:4, packets:opaqueRaised?1:2, texels:0 };
  const json = {
    asset: {version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    buffers:[{byteLength:data.length}], bufferViews:[{buffer:0,byteLength:data.length}],
    accessors:[{bufferView:0,componentType:5126,count:12,type:'VEC3',min:model.min,max:model.max}],
    extensionsUsed:['KHR_materials_unlit'],
    materials:[{alphaMode:opaqueRaised?'OPAQUE':'BLEND',doubleSided:true,extensions:{KHR_materials_unlit:{}},
      pbrMetallicRoughness:{baseColorFactor:[1,.03,.01,opaqueRaised?1:.75]}}],
    meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],
  };
  return fixtureGlb(json, data, model, opaqueRaised?'low-opaque-plate.glb':'floor-contact.glb');
}


/** Two slanted, double-sided triangles with useful alpha variation on either side of a wall. */
export function blendGlbFixture() {
  return texturedModelGlbFixture({alphaMode: 'BLEND'});
}

export function texturedModelGlbFixture({alphaMode = 'OPAQUE', color: baseColor, litBlend = false, differentTexture = false} = {}) {
  const blend = alphaMode === 'BLEND';
  const unlit = blend && !litBlend;
  const channel = unlit ? 2 : 0;
  const position = new Float32Array([
    0,0,0, 2,0,.3, 2,1.2,.3, 0,0,0, 2,1.2,.3, 0,1.2,0,
  ]);
  const texCoord = new Float32Array([0,0, 1,0, 1,1, 0,0, 1,1, 0,1]);
  const color = new Uint8Array([255,255,255,115, 255,255,255,235, 255,255,255,235,
    255,255,255,115, 255,255,255,235, 255,255,255,115]);
  const image = Buffer.from(
    differentTexture
      ? 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFUlEQVR4nGP0X3D0PwMDAwMTAxQAACjyArcsZ+JLAAAAAElFTkSuQmCC'
      : 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP4pSzw//dciTsMMAYAVGgJcSy9f1gAAAAASUVORK5CYII=',
    'base64',
  );
  const blocks = [Buffer.from(position.buffer), Buffer.from(texCoord.buffer), Buffer.from(color), image];
  let byteOffset = 0;
  const bufferViews = blocks.map(block => {
    const view = { buffer: 0, byteOffset, byteLength: block.length };
    byteOffset += block.length;
    return view;
  });
  const raw = Buffer.concat([...blocks, Buffer.alloc((4 - byteOffset % 4) % 4)]);
  const model = { min: [0,0,0], max: [2,1.2,.3], triangles: 2, packets: blend ? 2 : 1, texels: 4 };
  const json = {
    asset: { version: '2.0' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    buffers: [{ byteLength: raw.length }], bufferViews,
    accessors: [
      { bufferView: 0, componentType: 5126, count: 6, type: 'VEC3', min: model.min, max: model.max },
      { bufferView: 1, componentType: 5126, count: 6, type: 'VEC2' },
      { bufferView: 2, componentType: 5121, count: 6, type: 'VEC4', normalized: true },
    ],
    images: [{ bufferView: 3, mimeType: 'image/png' }], textures: [{ sampler: 0, source: 0 }],
    samplers: [{ minFilter: 9728, magFilter: 9728, wrapS: 33071, wrapT: 33071 }],
    ...(unlit ? { extensionsUsed: ['KHR_materials_unlit'] } : {}),
    materials: [{ alphaMode, doubleSided: true,
      ...(unlit ? { extensions: { KHR_materials_unlit: {} } } : {}),
      pbrMetallicRoughness: { baseColorTexture: { index: 0, texCoord: channel }, ...(baseColor ? {baseColorFactor: baseColor} : {}) } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, [`TEXCOORD_${channel}`]: 1, COLOR_0: 2 }, material: 0 }] }],
  };
  return fixtureGlb(json, raw, model, blend ? 'blend.glb' : 'lit-texture.glb');
}
