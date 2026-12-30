import { launch, check, finish } from './serve.mjs';

const { page, browser } = await launch({ width:1000, height:840 }, 1, [], {}, undefined, undefined, '/demo.html?tv-mount=1');
page.setDefaultTimeout(10000);
const mount = page.locator('button:is([data-action="decor-tv-mount"],[data-action="properties-tv-mount"]):visible');
const undo = page.locator('button[data-action="geometry-undo"]:visible');
const redo = page.locator('button[data-action="geometry-redo"]:visible');
const furniture = '.stage.mode-decor .decorlayer path.dfurniturehit:not(.dfurniturefill)[data-id="cabinet"][data-symbol="cabinet_tv"]:visible';

async function savedDecor() {
  return page.evaluate(async () => {
    await window.__hpTest.waitForWrites();
    const result = await window.__mkHass().callWS({ type:'houseplan/config/get' });
    return result.config.spaces.find(space => space.id === 'f1').decor;
  });
}

async function viewStand() {
  await page.waitForFunction(() => {
    const card = window.__card;
    return card.renderRoot.querySelector('canvas[data-hp-plan-3d-ready]')
      && card._plan3dHost?.viewport.painted?.camera
      && card._plan3dHost.world.furniture.children.some(mesh => mesh.name === 'furniture:tv:stand-base'
        && mesh.geometry.getAttribute('position').count > 0);
  });
  return page.evaluate(() => {
    const host = window.__card._plan3dHost;
    const camera = host.viewport.painted.camera;
    const all = host.world.furniture.children;
    const stand = all.find(mesh => mesh.name === 'furniture:tv:stand-base'
      && mesh.geometry.getAttribute('position').count > 0);
    const geometry=stand.geometry;
    geometry.computeBoundingBox();
    const p=geometry.boundingBox.getCenter(camera.position.clone()).project(camera);
    const box=host.canvas.getBoundingClientRect();
    const cabinet=all.filter(mesh=>mesh.name.startsWith('furniture:cabinet:'));
    const heights=meshes=>meshes.flatMap(mesh=>{
      mesh.geometry.computeBoundingBox();
      const box=mesh.geometry.boundingBox;return [box.min.y,box.max.y].filter(Number.isFinite);
    });
    const tvBottom=Math.min(...heights(all.filter(mesh=>mesh.name==='furniture:tv:stand-base')));
    return {x:box.left+(1+p.x)*box.width/2,y:box.top+(1-p.y)*box.height/2,
      tvBottom,cabinetTop:Math.max(...heights(cabinet))};
  });
}

async function selectCabinet() {
  await page.locator(furniture).waitFor();
  const point = await page.locator(furniture).evaluate(path => {
    const p = path.getPointAtLength(0).matrixTransform(path.getScreenCTM());
    return { x:p.x, y:p.y };
  });
  await page.mouse.click(point.x, point.y);
  await page.evaluate(() => window.__hpTest.settled());
  // The legacy TV is painted over the cabinet by design. Use the public
  // overlap chooser to select the cabinet rather than relying on SVG order.
  if (await page.evaluate(() => window.__card._decorSel) !== 'cabinet') {
    await page.locator('[data-hp="editor-hit-choices"]').click();
    await page.locator('.hpf-context-menu:not([inert]) [data-action="editor-context-candidate"][data-value="cabinet"]').click();
    await page.evaluate(() => window.__hpTest.settled());
  }
  check('cabinet selection owns the context actions', await page.evaluate(() => window.__card._decorSel), 'cabinet');
}

try {
  await page.evaluate(async () => {
    await window.__hpTest.setServerConfig(cfg => {
      const floor = cfg.spaces.find(space => space.id === 'f1');
      floor.settings = { ...floor.settings, show_borders:true };
      floor.decor = [
        { id:'tv', kind:'furniture', symbol:'tv', x:.205, y:.165, w:.09, h:.03, color:'#ab4e72' },
        { id:'cabinet', kind:'furniture', symbol:'cabinet_tv', x:.175, y:.15, w:.15, h:.06 },
      ];
    });
    await window.__hpTest.setVolumetricView();
  });
  const floor = await viewStand();
  await page.evaluate(() => window.__hpTest.setMode('decor'));
  await selectCabinet();
  check('a free cabinet offers no new legacy TV link', await mount.count(), 0);

  // A restored plan may still contain the legacy binding. Load that storage
  // shape through the real config facade and exercise its remaining controls.
  await page.evaluate(async () => {
    await window.__hpTest.setServerConfig(cfg => {
      const floor = cfg.spaces.find(space => space.id === 'f1');
      floor.decor.find(shape => shape.id === 'tv').tv_cabinet_id = 'cabinet';
    });
    await window.__hpTest.setMode('view');
  });
  check('the stored plan retains the legacy cabinet ID', (await savedDecor())[0].tv_cabinet_id, 'cabinet');
  const raised = await viewStand();
  check('mounted stand is projected above its former position', raised.y < floor.y - 5);
  check('the WebGL stand starts at the top of the cabinet',
    Number.isFinite(raised.cabinetTop) && Math.abs(raised.tvBottom - raised.cabinetTop) < .05);
  await page.evaluate(() => window.__hpTest.setMode('decor'));
  await selectCabinet();
  const originalX = (await savedDecor())[1].x;
  await page.keyboard.press('ArrowRight');
  const moved = await savedDecor();
  check('cabinet moved by the ordinary editor operation', moved[1].x > originalX);
  check('after movement the backend still retains the saved pair', moved[0].tv_cabinet_id, moved[1].id);
  check('the original TV size and style are preserved', [moved[0].w,moved[0].h,moved[0].color], [.09,.03,'#ab4e72']);

  await page.evaluate(() => window.__hpTest.setMode('view'));
  const translated = await viewStand();
  check('the raised TV follows the cabinet in WebGL 3D', translated.x > raised.x);
  await page.evaluate(() => window.__hpTest.setMode('decor'));
  await selectCabinet();
  check('linked cabinet offers the remove command', await mount.evaluate(button => button.getAttribute('aria-label') || button.textContent.trim()), 'Remove from TV cabinet');
  await mount.click();
  check('remove persists a free television', !Object.hasOwn((await savedDecor())[0], 'tv_cabinet_id'));
  check('the freed television is selected', await page.evaluate(() => window.__card._decorSel), 'tv');
  await undo.click();
  check('undoing removal restores the TV link', (await savedDecor())[0].tv_cabinet_id, 'cabinet');
  check('undoing removal moves the selection and handles to the cabinet', await page.evaluate(() => {
    const card = window.__card;
    const frame = card.renderRoot.querySelector('.dtfurnitureframe .dtbox');
    const cabinet = card._decorList.find(item => item.id === 'cabinet');
    return card._decorSel === cabinet.id && !!frame
      && Math.abs(Number(frame.getAttribute('x')) - cabinet.x * 1000) < .001
      && Math.abs(Number(frame.getAttribute('width')) - cabinet.w * 1000) < .001;
  }));
  await redo.click();
  check('redoing removal returns the TV to the floor', !Object.hasOwn((await savedDecor())[0], 'tv_cabinet_id'));
  await page.evaluate(() => window.__hpTest.setMode('view'));
  const detached = await viewStand();
  check('detaching lowers the TV without losing its new plan position',
    detached.y > translated.y + 5 && Math.abs(detached.x - translated.x) < 1);
} finally {
  await finish(browser);
}
