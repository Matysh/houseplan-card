// #230: two historical grids describing the same physical wall must give
// the same hatch in the current writer, at every zoom, in both renderers.
import assert from 'node:assert/strict';
import { launch, checkAll, finish } from './serve.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import { wallKey } from '../test-build/wall-thickness.js';

const configFor = async (id,cell) => {
  const scale=5/cell;
  const poly=[[.1,.1],[.9,.1],[.9,.9],[.1,.9]].map(p=>p.map(value=>value*scale));
  const walls=poly.map((a,i)=>{const b=poly[(i+1)%poly.length];return {a,b,key:wallKey(a,b,1/240),cm:15};});
  return (await currentCoordinateFixture({config:currentGraphFixture({
    spaces:[{id,title:id,cell_cm:cell,view_box:[0,0,scale,scale],
      rooms:[{id:'room',poly}],walls,settings:{show_borders:true}}],
    markers:[],settings:{filter_seeded:true,volumetric_view:false},
  })})).config;
};
const reference=await configFor('hatch-reference',5);
const coarse=await configFor('hatch-coarse',25);
const config={...reference,spaces:[...reference.spaces,...coarse.spaces]};
const {page,browser}=await launch({width:1720,height:1000});
const out={};
try {
  await prepareDesktopControls(page);
  await page.evaluate(async config=>{
    const hp=window.__hpTest;
    await hp.setServerConfig(config);
    await hp.setLayout({});
    await hp.switchSpace('hatch-reference');
    await hp.setMode('plan');
  },config);
  const card=page.locator('houseplan-card').first();
  const settle=()=>page.evaluate(()=>window.__hpTest.settled());
  const read=selector=>selector.evaluate(node=>({
    width:Number(node.getAttribute('width')),
    height:Number(node.getAttribute('height')),
    transform:node.getAttribute('patternTransform'),
    stroke:Number(node.querySelector('path').getAttribute('stroke-width')),
    line:node.querySelector('path').getAttribute('d'),
  }));
  const pattern=card.locator('#hp-wall-hatch').first();
  const painted=card.locator('.wallbody[fill="url(#hp-wall-hatch)"]').first();
  await painted.waitFor();
  // A 9.6 cm step and 2.4 cm stroke in a drawing basis of 1000 per 240 cm.
  const physical={width:40,height:40,transform:'rotate(45)',stroke:10,line:'M0 0 L0 40'};
  const first=await read(pattern);
  assert.deepEqual(first,physical);
  const beforeZoom=await page.evaluate(()=>window.__card._zoom);
  // The header omits the zoom buttons at this width, so zoom with the wheel over the plan.
  const stage=await card.locator('.stage').boundingBox();
  await page.mouse.move(stage.x+stage.width/2,stage.y+stage.height/2);
  await page.mouse.wheel(0,-240);
  await page.waitForFunction(old=>!window.__card._cameraTransition.active&&window.__card._zoom>old,beforeZoom);
  out.realZoomDoesNotChangeThePattern=JSON.stringify(await read(pattern))===JSON.stringify(first);
  await page.evaluate(()=>window.__hpTest.switchSpace('hatch-coarse'));
  await settle();
  await painted.waitFor();
  assert.deepEqual(await read(pattern),physical);
  await page.evaluate(async()=>{
    await customElements.whenDefined('houseplan-space-card');
    const staticCard=document.createElement('houseplan-space-card');
    staticCard.setConfig({type:'custom:houseplan-space-card',space:'hatch-coarse'});
    staticCard.style.width='600px';
    staticCard.hass=window.__card.hass;
    document.body.append(staticCard);
  });
  const staticCard=page.locator('houseplan-space-card');
  const staticPaint=staticCard.locator('.wallbody[fill="url(#hp-wall-hatch)"]').first();
  await staticPaint.waitFor();
  assert.deepEqual(await read(staticCard.locator('#hp-wall-hatch').first()),physical);
  out.bothRenderersAndBothArchivedGridScalesAgree=true;
  checkAll(out);
} finally {
  await finish(browser,out);
}
