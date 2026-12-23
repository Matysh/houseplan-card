/** Draw toolbar wall thickness (docs/WALL-THICKNESS.md §6): the native draw
 * path captures each edge's cm before promotion to a connected room face. */
import assert from 'node:assert/strict';
import { launch, checkAll, finish } from './serve.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';

const {page,browser}=await launch({width:1720,height:1000});
const host=page.locator('houseplan-card');
const out={};
const settle=()=>page.evaluate(()=>window.__hpTest.settled());
const waitWrites=()=>page.evaluate(()=>window.__hpTest.waitForWrites());
const state=()=>page.evaluate(()=>{
  const c=window.__card;
  return {space:structuredClone(c._curSpaceCfg),version:c._serverCfg.model_version,
    batch:c._wallFaceBatch?.candidates.length??0,preview:!!c.renderRoot.querySelector('.drawwall-preview'),
    geometry:c.renderRoot.querySelectorAll('[data-hp="wall"]').length};
});
const at=([x,y])=>host.evaluate((card,[x,y])=>{
  const root=card.renderRoot,svg=root.querySelector('svg.plan-svg');
  const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());
  const hit=root.elementFromPoint(p.x,p.y);
  return {x:p.x,y:p.y,hit:hit?.getAttribute('data-hp')??hit?.className?.baseVal??null,
    clear:!!hit?.closest('.stage')&&!hit.closest('button,input,select,hp-dialog')};
},[x,y]);
const drawPoint=async xy=>{
  const p=await at(xy);
  assert.ok(p.clear,`wall drawing must hit the painted plan: ${JSON.stringify(p)}`);
  await page.mouse.click(p.x,p.y);
  await waitWrites();await settle();
};
const nameRoom=async name=>{
  await page.evaluate(async name=>{
    const c=window.__card;
    if(!c._roomDialog)throw Error('Native wall closure did not offer a room');
    c._nameSel=name;c._areaSel='';c._saveRoom();
    await window.__hpTest.waitForWrites();
  },name);
  await settle();await waitWrites();
};

try{
  await prepareDesktopControls(page);
  await page.evaluate(async()=>{
    const c=window.__card;
    await window.__hpTest.setServerConfig(cfg=>({...cfg,model_version:10,
      spaces:[{id:c._space,title:'Wall thickness',coordinate_version:1,view_box:[0,0,5,5],
        rooms:[],walls:[],wall_segments:[],partitions:[],openings:[]}],markers:[],
      settings:{...cfg.settings,filter_seeded:true}}));
    await window.__hpTest.setLayout({});
    await window.__hpTest.setMode('plan');
    await window.__hpTest.setTool('draw');
  });
  await host.locator('[data-hp="zoom-fit"]').click();
  await page.waitForFunction(()=>!window.__card._cameraTransition.active);
  const field=host.locator('.editor-secondary.kind-tool .drawwall input');
  await field.waitFor();
  await field.focus();
  out.wallFocusUsesOnlyUnitFrame = await field.evaluate(input => {
    const inner = getComputedStyle(input), outer = getComputedStyle(input.closest('.hpf-unit'));
    return input.matches(':focus') && inner.borderTopWidth === '0px' && inner.outlineStyle === 'none'
      && inner.boxShadow === 'none' && outer.borderTopWidth === '1px' && outer.outlineStyle === 'none'
      && outer.boxShadow.includes('inset');
  });
  Object.assign(out,await host.evaluate(card=>{
    const root=card.renderRoot,field=root.querySelector('.editor-secondary.kind-tool .drawwall input');
    return {fieldDefault:['15','15.0'].includes(field.value),fieldInContextTray:!!field,
      fieldAbsentFromPrimaryBar:!root.querySelector('.editbar .drawwall input'),
      fieldTrayIsStageOverlay:field.closest('.editor-secondary-host')?.closest('.stage')===root.querySelector('.stage'),
      drawButtonNamedWalls:['Walls','Стены'].includes((root.querySelector('.editbar button.on')?.textContent||'').trim())};
  }));
  const first=[[1000,1000],[2000,1000],[2000,2000],[1000,2000]];
  await drawPoint(first[0]);
  const second=await at(first[1]);await page.mouse.move(second.x,second.y);await settle();
  out.previewWhileOpen=(await state()).preview;
  for(const p of [...first.slice(1),first[0]])await drawPoint(p);
  out.contourClosed=await page.evaluate(()=>!!window.__card._roomDialog);
  await nameRoom('ThickDraw');
  const saved=await state(),room=saved.space.rooms.find(r=>r.name==='ThickDraw');
  out.roomSaved=!!room;
  out.wallsApplied=saved.space.walls.length===4&&saved.space.walls.every(w=>w.cm===15);
  out.wallIdentityMaterialized=saved.version===11&&new Set(room?.wall_ids).size===4
    &&saved.space.wall_segments.length===4;
  out.bodyDrawn=saved.geometry>=1;

  await page.evaluate(()=>window.__hpTest.setTool('draw'));
  await field.fill('20');await page.keyboard.press('Tab');
  const x=Math.max(...room.poly.map(p=>p[0]))*1000;
  const top=Math.min(...room.poly.map(p=>p[1]))*1000,bottom=Math.max(...room.poly.map(p=>p[1]))*1000;
  for(const p of [[x,top],[x+1000,top],[x+1000,bottom],[x,bottom]])await drawPoint(p);
  const offered=await state();
  out.neighbourOfferedBeforeDuplicateClosingEdge=offered.batch===1&&offered.space.partitions.length===3;
  await nameRoom('Neighbour');
  const pair=(await state()).space;
  out.sharedKept=pair.walls.some(w=>w.cm===15)&&pair.walls.some(w=>w.cm===20);
  const a=pair.rooms.find(r=>r.name==='ThickDraw'),b=pair.rooms.find(r=>r.name==='Neighbour');
  const common=a?.wall_ids.filter(id=>b?.wall_ids.includes(id))??[];
  out.sharedIdentityKept=common.length===1&&pair.wall_segments.some(w=>w.id===common[0]&&w.cm===15);
  checkAll(out);
}finally{await finish(browser,out);}
