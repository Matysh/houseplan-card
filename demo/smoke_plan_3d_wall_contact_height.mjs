import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';
import { makeDeviceContactsFixture } from './golden/device-contacts.mjs';
import { reportPageErrors } from './serve.mjs';

const output = resolve(process.argv[2]??'artifacts/process-next/wall-contact-height');
mkdirSync(output,{recursive:true});
const {page,browser} = await startIsoPaintScene({width:1100,height:900,configureFixture(fixture){
  Object.assign(fixture,makeDeviceContactsFixture());
  const space=fixture.config.spaces[0];
  space.cell_cm=5;space.view_box=[0,0,1,1];
  space.rooms=[{id:'room',poly:[[.1,.1],[.9,.1],[.9,.9],[.1,.9]]}];
  space.walls=[];space.wall_segments=[];space.openings=[];space.decor=[];
  space.settings={...space.settings,wall_section_height_cm:140};
  space.partitions=[{id:'low-wall',a:[.5,.25],b:[.5,.75],cm:20,height_cm:60},
    {id:'full-wall',a:[.75,.25],b:[.75,.75],cm:20}];
  fixture.config.settings={...fixture.config.settings,volumetric_view:true,filter_seeded:true,known_devices:[],new_device_ids:[]};
  fixture.config.markers=['probe','control'].map(id=>({id,binding:'virtual',space:space.id,icon:'mdi:star',
    display:'static_icon',size:2,height_cm:70,value_badge:{enabled:false}}));
  const support=20/5/2*(1000/240)+45*.64375;
  fixture.layout={probe:{s:space.id,x:.5+support/1000,y:.5},control:{s:space.id,x:.75+support/1000,y:.5}};
}});
const evidence=[];
try {
  await page.locator('houseplan-card canvas[data-hp-plan-3d-ready]').waitFor();
  const initialLayout=await page.evaluate(()=>JSON.stringify(window.__isoPaint._layout));
  const sample=async name=>{
    await settleIsoPaint(page);
    await page.waitForFunction(()=>window.__isoPaint._plan3dHost.world.glassMeshes.size===2);
    const data=await page.evaluate(()=>{
      const card=window.__isoPaint,contacts=card._deviceContacts,world=card._plan3dHost.world;
      return Object.fromEntries(['probe','control'].map(id=>{
        const ids=new Set([id]);
        const contact=contacts.volumeOutlines(ids)[0].outline;
        const free=contacts.volumeOutlines(ids,undefined,()=>false)[0].outline;
        const actual=world.glassMeshes.get(id).key.split('|').slice(5).join('|');
        const body=world.markers.group.children.find(mesh=>mesh.userData.plan3dPick?.id===id);
        return [id,{actual,contact,free,attached:Object.keys(contacts.scene.shapes.get(id).walls).length>0,
          markerHeight:card._serverCfg.markers.find(marker=>marker.id===id).height_cm,
          renderedHeight:card._renderDevices.find(device=>device.id===id)?.marker?.height_cm,bodyTop:body?.position.y}];
      }));
    });
    evidence.push({name,data});
    await page.screenshot({path:resolve(output,name+'.png')});
    assert.ok(data.probe.attached&&data.control.attached,'both keep the saved planar wall contact');
    assert.notEqual(data.probe.free,data.probe.contact,'the reference outlines actually differ');
    assert.equal(data.control.actual,data.control.contact,'ordinary wall still intersects the body');
    assert.equal(await page.evaluate(()=>JSON.stringify(window.__isoPaint._layout)),initialLayout);
    return data.probe;
  };
  const update=async (markerHeight,wallHeight)=>{
    await page.evaluate(async({markerHeight,wallHeight})=>{
      const card=window.__isoPaint,next=structuredClone(card._serverCfg);
      next.markers.find(marker=>marker.id==='probe').height_cm=markerHeight;
      const edge=next.spaces[0].plan_graph.edges.find(edge=>edge.id==='low-wall');
      edge.props={...edge.props,height_cm:wallHeight};
      const request=card.hass.callWS;
      card.hass.callWS=async message=>message.type==='houseplan/config/get'
        ? {config:next,rev:card._cfgRev+1,can_write:true,device_contact_api:1,plan_graph_api:1}
        : message.type==='houseplan/layout/get' ? {layout:card._layout,rev:card._layoutRev} : request(message);
      await card._loadFromServer();await card.updateComplete;
    },{markerHeight,wallHeight});
  };
  let probe=await sample('above-low-wall');assert.equal(probe.actual,probe.free);
  await update(55,60);probe=await sample('partial-overlap');assert.equal(probe.actual,probe.contact);
  await update(70,60);probe=await sample('raised-again');assert.equal(probe.actual,probe.free);
  await update(70,100);probe=await sample('wall-raised');assert.equal(probe.actual,probe.contact);
  await update(70,60);probe=await sample('wall-lowered');assert.equal(probe.actual,probe.free);
  assert.deepEqual(await page.evaluate(()=>window.__isoPaintWrites),[]);
  assert.equal(await reportPageErrors(),false);
  console.log('3D wall/body height overlap updates the native outline without moving planar contacts');
} finally {
  writeFileSync(resolve(output,'result.json'),JSON.stringify(evidence,null,2));
  await browser.close();
}
