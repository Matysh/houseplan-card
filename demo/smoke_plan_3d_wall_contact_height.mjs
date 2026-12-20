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
  space.coordinate_version=1;space.cell_cm=1;space.view_box=[0,0,5,5];
  space.rooms=[{id:'room',poly:[[.5,.5],[4.5,.5],[4.5,4.5],[.5,4.5]]}];
  space.walls=[];space.wall_segments=[];space.openings=[];space.decor=[];
  space.settings={...space.settings,wall_section_height_cm:140};
  space.partitions=[{id:'low-wall',a:[2.5,1.25],b:[2.5,3.75],cm:20,height_cm:60},
    {id:'full-wall',a:[3.75,1.25],b:[3.75,3.75],cm:20}];
  fixture.config.settings={...fixture.config.settings,volumetric_view:true,filter_seeded:true,known_devices:[],new_device_ids:[]};
  fixture.config.markers=['probe','control'].map(id=>({id,binding:'virtual',space:space.id,icon:'mdi:star',
    display:'static_icon',size:2,height_cm:70,value_badge:{enabled:false}}));
  fixture.config.markers.push({id:'badge',binding:'virtual',space:space.id,icon:'mdi:thermometer',display:'badge',size:2,height_cm:70,
    value_badge:{enabled:true,position:'right',source:{kind:'entity_state',entity_id:'sensor.contact_reference'}}},
    {id:'value',binding:'entity:sensor.contact_reference',space:space.id,display:'value',size:2,height_cm:70,value_badge:{enabled:false}});
  const support=20/2*(1000/240)+225*.64375;
  fixture.layout={probe:{s:space.id,x:2.5+support/1000,y:2.5},control:{s:space.id,x:3.75+support/1000,y:2.5}};
  fixture.layout.badge={s:space.id,x:2.5+support/1000,y:1.8};
  fixture.layout.value={s:space.id,x:2.5+support/1000,y:3.25};
}});
const evidence=[];
try {
  await page.locator('houseplan-card canvas[data-hp-plan-3d-ready]').waitFor();
  // Place the two value variants at the wall using their real measured shell,
  // before the recorded scenario starts. No product write or guessed font size.
  await page.evaluate(async()=>{
    const card=window.__isoPaint,layout=structuredClone(card._layout),request=card.hass.callWS;
    for(const id of ['badge','value']) {
      const marker=card._deviceContacts.reference(id);
      layout[id].x=(2500+20/2*(1000/240)-marker.box.left+marker.diameter*.009375)/1000;
    }
    card.hass.callWS=async message=>message.type==='houseplan/layout/get' ? {layout,rev:card._layoutRev+1}:request(message);
    await card._loadFromServer();await card.updateComplete;
  });
  const initialLayout=await page.evaluate(()=>JSON.stringify(window.__isoPaint._layout));
  const sample=async name=>{
    await settleIsoPaint(page);
    await page.waitForFunction(()=>window.__isoPaint._plan3dHost.world.glassMeshes.size===4);
    const data=await page.evaluate(()=>{
      const card=window.__isoPaint,contacts=card._deviceContacts,world=card._plan3dHost.world;
      return Object.fromEntries(['probe','control','badge','value'].map(id=>{
        const ids=new Set([id]);
        const contact=contacts.volumeOutlines(ids)[0].outline;
        const free=contacts.volumeOutlines(ids,undefined,()=>false)[0].outline;
        const actual=world.glassMeshes.get(id).key.split('|').slice(5).join('|');
        const body=world.markers.group.children.find(mesh=>mesh.userData.plan3dPick?.id===id);
        const bounds=meshes=>{
          const b=[Infinity,Infinity,-Infinity,-Infinity];
          for(const mesh of meshes){mesh.geometry.computeBoundingBox();const box=mesh.geometry.boundingBox;
            b[0]=Math.min(b[0],box.min.x+mesh.position.x);b[1]=Math.min(b[1],box.min.z+mesh.position.z);
            b[2]=Math.max(b[2],box.max.x+mesh.position.x);b[3]=Math.max(b[3],box.max.z+mesh.position.z);}
          return b;
        };
        const bodies=world.markers.group.children.filter(mesh=>mesh.userData.plan3dPick?.id===id&&mesh.userData.plan3dPick.geometryOnly);
        const inner=bounds(bodies),outer=bounds(world.glassMeshes.get(id).meshes);
        const gaps=[inner[0]-outer[0],inner[1]-outer[1],outer[2]-inner[2],outer[3]-inner[3]];
        return [id,{actual,contact,free,attached:Object.keys(contacts.scene.shapes.get(id).walls).length>0,
          faces:bodies.length,gaps,
          markerHeight:card._serverCfg.markers.find(marker=>marker.id===id).height_cm,
          renderedHeight:card._renderDevices.find(device=>device.id===id)?.marker?.height_cm,bodyTop:body?.position.y}];
      }));
    });
    evidence.push({name,data});
    await page.screenshot({path:resolve(output,name+'.png')});
    assert.ok(Object.values(data).every(item=>item.attached),'all keep the saved planar wall contact');
    assert.equal(data.badge.faces,2,'exercise the icon and its value badge');
    assert.equal(data.value.faces,1,'exercise the value-only pill');
    assert.notEqual(data.probe.free,data.probe.contact,'the reference outlines actually differ');
    assert.equal(data.control.actual,data.control.contact,'ordinary wall still intersects the body');
    assert.equal(await page.evaluate(()=>JSON.stringify(window.__isoPaint._layout)),initialLayout);
    return data;
  };
  const update=async (markerHeight,wallHeight)=>{
    await page.evaluate(async({markerHeight,wallHeight})=>{
      const card=window.__isoPaint,next=structuredClone(card._serverCfg);
      for(const id of ['probe','badge','value']) {
        const marker=next.markers.find(marker=>marker.id===id);
        if(markerHeight==null)delete marker.height_cm;else marker.height_cm=markerHeight;
      }
      const edge=next.spaces[0].plan_graph.edges.find(edge=>edge.id==='low-wall');
      edge.props={...edge.props,height_cm:wallHeight};
      const request=card.hass.callWS;
      card.hass.callWS=async message=>message.type==='houseplan/config/get'
        ? {config:next,rev:card._cfgRev+1,can_write:true,device_contact_api:1,plan_graph_api:1}
        : message.type==='houseplan/layout/get' ? {layout:card._layout,rev:card._layoutRev} : request(message);
      await card._loadFromServer();await card.updateComplete;
    },{markerHeight,wallHeight});
  };
  const check=(data,free)=>{
    for(const id of ['probe','badge','value']) {
      const item=data[id];assert.equal(item.actual,free?item.free:item.contact,id);
      if(free){assert.ok(item.gaps.every(gap=>gap>0),`${id} outline encloses actual body: ${item.gaps}`);
        assert.ok(Math.max(...item.gaps)-Math.min(...item.gaps)<1,`${id} uses the same shifted faces as its body: ${item.gaps}`);}
    }
  };
  check(await sample('above-low-wall'),true);
  await update(55,60);check(await sample('partial-overlap'),false);
  await update(70,60);check(await sample('raised-again'),true);
  await update(70,100);check(await sample('wall-raised'),false);
  await update(70,60);check(await sample('wall-lowered'),true);
  await page.locator('houseplan-card [data-hp="rotate-right"]').click();
  check(await sample('rotated-above-wall'),true);
  await update(60,60);check(await sample('on-wall-cap'),true);
  await update(null,60);check(await sample('automatic-height'),true);
  assert.deepEqual(await page.evaluate(()=>window.__isoPaintWrites),[]);
  assert.equal(await reportPageErrors(),false);
  console.log('3D wall/body height overlap updates the native outline without moving planar contacts');
} finally {
  writeFileSync(resolve(output,'result.json'),JSON.stringify(evidence,null,2));
  await browser.close();
}
