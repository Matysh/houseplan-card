import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, MeshStandardMaterial, PlaneGeometry, Scene, WebGLCoordinateSystem } from 'three';
import { RoomReflections, linkProbe } from '../test-build/finishes/room-probes.js';

test('linking probe materials leaves the first capture pending and restores the color target', () => {
  const probes = new RoomReflections();
  probes.configure([{ id:'a', geometry:[[[[0,0],[80,0],[80,80],[0,80]]]] }], [], 80);
  const scene = new Scene(), mesh = new Mesh(new PlaneGeometry(), new MeshStandardMaterial());
  const overlay = new Mesh(), room = probes.floor('a');
  linkProbe(mesh.material, room);
  scene.add(mesh, overlay);
  const previous = {}, clip = [];
  let target = previous, programs = 0, faces = 0, restored = false;
  const renderer = {
    coordinateSystem:WebGLCoordinateSystem, xr:{ enabled:false }, clippingPlanes:clip, autoClear:false,
    extensions:new Set(['KHR_parallel_shader_compile']), info:{ programs:[] },
    compile() {
      programs++;
      assert.notEqual(target, previous);
      assert.equal(overlay.visible, false);
    },
    getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget(texture) { target = texture; },
    render() { faces++; },
  };
  probes.mark();
  probes.render(renderer, scene, [overlay], () => {}, () => () => { restored = true; }, true);
  assert.equal(programs, 1);
  assert.equal(faces, 0);
  assert.equal(overlay.visible, true);
  assert.equal(restored, true);
  assert.equal(renderer.clippingPlanes, clip);
  assert.equal(target, previous);
  assert.equal(room.map.value, null);
  probes.render(renderer, scene, [overlay], () => {});
  assert.equal(faces, 6);
  assert.equal(programs, 1);
  assert.ok(room.map.value);
});
