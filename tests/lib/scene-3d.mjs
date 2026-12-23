/**
 * Looking at the 3D plan (houseplan-card#1922). Positions are asked of the
 * scene the product has painted, in centimetres of the plan and above the
 * floor: a vertical ray says what stands at a point and how high it is.
 * Colours come from the picture on the screen.
 *
 * The scene is not a declared hook. It is read here, and in
 * isometric-product, because a canvas has no elements to ask.
 */
import { expect } from '@playwright/test';
import { PNG } from 'pngjs';
import { hp } from './hooks.mjs';

const canvas = (host) => host.locator('canvas[data-hp-plan-3d]');

/** The 3D plan is painted completely and rests. */
export async function painted(host) {
  await expect(canvas(host)).toHaveAttribute('data-hp-plan-3d-ready', '', { timeout: 30_000 });
  await expect.poll(() => host.evaluate((card) => {
    const r = card._plan3dHost;
    const input = r?.presentation?.world;
    const wanted = (input?.modelShapes ?? []).map((shape) => shape.asset_id);
    return !!r?.viewport?.painted?.complete && wanted.every((id) => input.modelAssets?.has(id)) && !r.world.furnitureLoading;
  }), { message: '3D is painted with every model', timeout: 30_000 }).toBe(true);
  // the camera flight and the light come to rest
  let last;
  await expect.poll(async () => {
    const now = await host.evaluate((card) => JSON.stringify(card._plan3dHost.viewport.painted.camera.matrixWorld.elements));
    const rests = now === last;
    last = now;
    return rests;
  }, { message: 'the camera rests', intervals: [250, 250, 250] }).toBe(true);
}

export async function switch3d(host, on) {
  if ((await canvas(host).count() > 0) !== on) await host.locator(hp('view-3d')).first().click();
  if (on) await painted(host); else await expect(canvas(host)).toHaveCount(0);
}

/** What a vertical ray meets at a point of the plan, from above: `[{ part, height }]` in cm. */
export async function above(host, [x, y]) {
  return host.evaluate((card, [px, py]) => {
    const { world, viewport } = card._plan3dHost;
    const PER_CM = 1000 / 240;
    const point = viewport.painted.camera.position.clone();
    const parts = { walls: world.structure, openings: world.openings, furniture: world.furniture, stairs: world.stairs, strips: world.ribbons,
      models: world.labModels?.group, skylights: world.roofWindows?.group, batches: world.furnitureBatches?.group, floor: world.rooms };
    const [X, Z] = [px * PER_CM, py * PER_CM];
    const hits = [];
    const visible = (mesh) => { for (let node = mesh; node; node = node.parent) if (!node.visible) return false; return true; };
    for (const [part, group] of Object.entries(parts)) {
      let top = -Infinity;
      group?.traverse?.((mesh) => {
        const position = mesh.isMesh && visible(mesh) && mesh.geometry?.getAttribute?.('position');
        if (!position) return;
        mesh.updateWorldMatrix(true, false);
        const index = mesh.geometry.index;
        const range = mesh.geometry.drawRange;
        const count = Math.min(index?.count ?? position.count, range.start + range.count);
        // the same chair drawn many times is one mesh with a place for each
        for (let copy = 0; copy < (mesh.isInstancedMesh ? mesh.count : 1); copy++) {
        const place = mesh.matrixWorld.clone();
        if (mesh.isInstancedMesh) { const own = place.clone(); mesh.getMatrixAt(copy, own); place.multiply(own); }
        const at = (i) => { point.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(place); return [point.x, point.y, point.z]; };
        for (let i = range.start; i + 2 < count; i += 3) {
          const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
          const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
          if (Math.abs(area) < 1e-9) continue; // a vertical face
          const v = ((X - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (Z - a[2])) / area;
          const w = ((b[0] - a[0]) * (Z - a[2]) - (X - a[0]) * (b[2] - a[2])) / area;
          if (v < 0 || w < 0 || v + w > 1) continue;
          top = Math.max(top, a[1] + v * (b[1] - a[1]) + w * (c[1] - a[1]));
        }
        }
      });
      if (top > -Infinity) hits.push({ part, height: Math.round(top / PER_CM * 10) / 10 });
    }
    return hits.sort((a, b) => b.height - a.height);
  }, [x, y]);
}
/** Height of one part at a point; null where it is not there. */
export const heightOf = async (host, part, at) => (await above(host, at)).find((hit) => hit.part === part)?.height ?? null;

/** Where a point of the plan is on the screen. */
export async function onScreen(host, [x, y, height = 0]) {
  return host.evaluate((card, [px, py, ph]) => {
    const { viewport } = card._plan3dHost;
    const camera = viewport.painted.camera;
    const point = camera.position.clone().set(px, ph, py).multiplyScalar(1000 / 240).project(camera);
    const box = card._plan3dHost.canvas.getBoundingClientRect();
    return { x: box.x + (point.x + 1) / 2 * box.width, y: box.y + (1 - point.y) / 2 * box.height };
  }, [x, y, height]);
}

/** The colour the screen shows at a point of the plan: [r, g, b]. */
export async function colourAt(page, host, at) {
  const p = await onScreen(host, at);
  const shot = PNG.sync.read(await page.screenshot({ clip: { x: Math.round(p.x) - 1, y: Math.round(p.y) - 1, width: 3, height: 3 } }));
  return [...shot.data.subarray(16, 19)];
}
