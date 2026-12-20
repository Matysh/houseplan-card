/** A device on its own must not consume the canvas on the first frame or Fit. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launchColdView, finish } from './serve.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';

const space = 'isolated-marker';
const fixture = await currentCoordinateFixture({
  config: {model_version:10,spaces:[{id:space,title:'Device only',cell_cm:5,
    view_box:[0,0,1,1],rooms:[],partitions:[],wall_segments:[]}],
    markers:[{id:'one',binding:'virtual',space,name:'Single virtual device',icon:'mdi:lamp'}],
    settings:{filter_seeded:true,known_devices:[],new_device_ids:[]}},
  layout:{one:{s:space,x:.4,y:.45}},
});
const template=readFileSync(new URL('./srv/demo.html',import.meta.url),'utf8');
const seed='const server=createFixtureStore(config,layout,';
assert.equal(template.split(seed).length,2,'replace only the mock server’s initial data');
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c');
const html=template.replace(seed,()=>`const server=createFixtureStore(${json(fixture.config)},${json(fixture.layout)},`);
const out=[];
for(const viewport of [{width:1280,height:900},{width:390,height:760}]) {
  const {page,browser}=await launchColdView(viewport);
  try {
    await page.route('**/demo.html',route=>route.fulfill({contentType:'text/html',body:html}),{times:1});
    await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(space=>{
      const card=window.__card;
      return card?._space===space&&!card._booting&&!card._bootFading&&!card._floorPreparation?.pending;
    },space);
    const marker=page.locator('houseplan-card [data-hp="device"][data-id="one"] .device-core');
    const stage=page.locator('houseplan-card .stage');
    await marker.waitFor();
    await page.evaluate(()=>window.__card.updateComplete);
    const read=async(label)=>{
      const [m,s]=await Promise.all([marker.boundingBox(),stage.boundingBox()]);
      assert.ok(m&&s,label);
      const ratio=m.width/Math.min(s.width,s.height);
      assert.ok(ratio>.08&&ratio<.35,`${label}: marker must occupy a usable share of the fitted stage (${ratio})`);
      assert.ok(m.x>=s.x-1&&m.y>=s.y-1&&m.x+m.width<=s.x+s.width+1&&m.y+m.height<=s.y+s.height+1,
        `${label}: the actual glyph is inside the stage: ${JSON.stringify({viewport,m,s,ratio})}`);
      out.push({viewport,label,ratio});
    };
    await read('initial View');
    const area=await stage.boundingBox();
    await page.mouse.dblclick(area.x+area.width*.08,area.y+area.height*.92);
    await page.waitForFunction(()=>!window.__card._cameraTransition.active);
    await read('native Fit');
  } finally { await finish(browser); }
}
console.log(JSON.stringify(out));
