import { fitVisibleView } from './helpers/view-controls.mjs';
// #1003: mounted production renderer, synthetic data only. No product patches.
import {launch,check,checkAll,finish} from './serve.mjs';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
const dir=process.env.HP_CONTACT_ARTIFACTS||'artifacts/1003/reflow';
mkdirSync(dir,{recursive:true});
const lateFont=readFileSync(new URL('../src/pdf/pdf-font.generated.ts',import.meta.url),'utf8')
  .match(/PDF_FONT_BASE64 = "([^"]+)"/)[1];
for(const [name,width,height,dpr] of [['desktop',1400,1000,1],['tablet',900,1100,2],['mobile',390,844,3]]){
  const {page,browser}=await launch({width,height},dpr,[],{hasTouch:true});
  try{
    await page.addStyleTag({content:'#host{width:calc(100% - 16px);max-width:100%;}'});
    await page.evaluate(async()=>{
      const c=window.__card,space=c._space;
      c.hass={...c.hass,entities:{...c.hass.entities,
        'sensor.row_a':{entity_id:'sensor.row_a',disabled_by:null},
        'sensor.row_b':{entity_id:'sensor.row_b',disabled_by:null}},states:{...c.hass.states,
        'sensor.row_a':{entity_id:'sensor.row_a',state:'23.1',attributes:{unit_of_measurement:'°C'}},
        'sensor.row_b':{entity_id:'sensor.row_b',state:'52',attributes:{unit_of_measurement:'%'}}}};
      await window.__hpTest.setServerConfig(cfg=>{
        cfg.spaces=cfg.spaces.filter(s=>s.id===space);
        Object.assign(cfg.spaces[0],{rooms:[],wall_segments:[],walls:[],partitions:[],openings:[],wall_columns:[],decor:[]});
        delete cfg.spaces[0].plan_url;
        cfg.settings={...cfg.settings,bg_mode:'static',volumetric_view:false};
        cfg.markers=['a','b'].map(id=>({id:'lg_sensor.row_'+id,binding:'entity:sensor.row_'+id,space,name:'Synthetic row '+id,
          icon:id==='a'?'mdi:thermometer':'mdi:water-percent',display:'icon',tap_action:'info',
          value_badge:{enabled:true,position:'right',source:{kind:'entity_state',entity_id:'sensor.row_'+id}}}));
        return cfg;
      });
      await window.__hpTest.setLayout({'lg_sensor.row_a':{s:space,x:.4,y:.4},'lg_sensor.row_b':{s:space,x:.4,y:.65}});
    });
    await page.waitForFunction(()=>window.__card._deviceContacts?.scene?.shapes.has('lg_sensor.row_a'));
    await page.evaluate(async()=>{
      const c=window.__card,a=c._deviceContacts.scene.shapes.get('lg_sensor.row_a').marker;
      await window.__hpTest.setLayout(l=>({...l,'lg_sensor.row_b':{...l['lg_sensor.row_b'],y:(a.y+a.diameter*1.125)/1000}}));
      const original=c.hass.callWS;window.__contactWrites=[];
      c.hass={...c.hass,callWS:async m=>{
        if(/houseplan\/(config|layout)\/(set|update|delete)$/.test(m.type))window.__contactWrites.push(m);
        return original(m);
      }};
    });
    const settle=async()=>{await page.evaluate(async()=>{await window.__card.updateComplete;await document.fonts.ready;
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});};
    await settle();
    const state=()=>page.evaluate(()=>{
      const c=window.__card,scene=c._deviceContacts.scene,path=c.renderRoot.querySelector('.device-contact-contour');
      const shapes=['lg_sensor.row_a','lg_sensor.row_b'].map(id=>scene.shapes.get(id)),length=path?.getTotalLength()??0;
      const stage=c.renderRoot.querySelector('.stage').getBoundingClientRect(),view=c._viewOr(c._baseVb());
      const registration=shapes.map(s=>{
        const r=c.renderRoot.querySelector(`[data-id="${s.marker.id}"]`).getBoundingClientRect();
        const x=stage.left+(s.marker.x-view.x)/view.w*stage.width;
        const y=stage.top+(s.marker.y-view.y)/view.h*stage.height;
        return Math.hypot(r.x+r.width/2-x,r.y+r.height/2-y);
      });
      // Inspect actual SVG ink at each row centre, not unexpanded text boxes.
      const points=Array.from({length:2001},(_,i)=>path?.getPointAtLength(length*i/2000));
      const edge=shapes.map(s=>Math.max(...points.filter(p=>p&&Math.abs(p.y-s.marker.y)<.5).map(p=>p.x)));
      return {members:scene.component('lg_sensor.row_a'),edge,step:Math.abs(edge[0]-edge[1]),registration,
        dash:path?.getAttribute('stroke-dasharray'),path:path?.getAttribute('d'),
        markers:shapes.map(s=>s.marker),work:{...c._deviceContacts.work},
        layout:structuredClone(c._layout),writes:window.__contactWrites.length,history:c._devicePositionHistory.size,
        text:[...c.renderRoot.querySelectorAll('.dev[data-id^="lg_sensor.row_"] .value-badge')].map(n=>n.textContent.trim())};
    });
    const before=await state();
    checkAll({[name+':connected']:before.members.length===2,[name+':physical-solid']:before.dash==='none'});
    for(const value of ['123.1','-123.1','unavailable','23.1']){
      await page.evaluate(value=>{const c=window.__card;c.hass={...c.hass,states:{...c.hass.states,
        'sensor.row_a':{...c.hass.states['sensor.row_a'],state:value}}};},value);
      await page.waitForFunction(value=>{
        const text=window.__card.renderRoot.querySelector('[data-id="lg_sensor.row_a"] .value-badge')?.textContent??'';
        return value==='unavailable'?text.includes('—'):text.includes(value);
      },value);
      await settle();const after=await state();
      checkAll({[`${name}:${value}:no-step`]:after.members.length===2&&Number.isFinite(after.step)&&after.step<.01,
        [`${name}:${value}:no-write`]:after.writes===before.writes,
        [`${name}:${value}:no-history`]:after.history===before.history,
        [`${name}:${value}:authored-unchanged`]:JSON.stringify(after.layout)===JSON.stringify(before.layout)});
    }
    check(name+':no-drift',(await state()).markers,before.markers);
    await page.evaluate(()=>{const c=window.__card;c.hass={...c.hass,states:{...c.hass.states,
      'sensor.row_a':{...c.hass.states['sensor.row_a'],state:'123.1'}}};});
    await page.waitForFunction(()=>window.__card.renderRoot.querySelector('[data-id="lg_sensor.row_a"] .value-badge')?.textContent.includes('123.1'));
    await settle();
    if(name==='desktop'){
      await page.evaluate(()=>{const c=window.__card;c.style.fontFamily='HouseplanContactLate, monospace';c.requestUpdate();});
      await settle();const fallback=await state();
      await page.evaluate(async base64=>{
        const font=new FontFace('HouseplanContactLate',`url(data:font/ttf;base64,${base64})`);
        document.fonts.add(font);await document.fonts.load('20px HouseplanContactLate');await document.fonts.ready;
      },lateFont);await settle();const loaded=await state();
      checkAll({'late-font-remeasures':loaded.work.measurements>fallback.work.measurements,
        'late-font-keeps-common-edge':loaded.members.length===2&&loaded.step<.01,
        'late-font-no-write':loaded.writes===fallback.writes});
      await page.evaluate(()=>{const c=window.__card;c.style.fontFamily='';c.hass={...c.hass,themes:{...c.hass.themes,darkMode:true}};});
      await settle();
    }
    const cameraBase=await state();
    let wheelStep=0;
    const stage=await page.locator('houseplan-card').locator('.stage').boundingBox();
    await page.mouse.move(stage.x+stage.width/2,stage.y+stage.height/2);
    for(const targetStep of [-5,-1,0,5]){
      while(wheelStep!==targetStep){const direction=Math.sign(targetStep-wheelStep);await page.mouse.wheel(0,-direction*100);wheelStep+=direction;await settle();}
      const zoom=+(1.15**targetStep).toFixed(3);
      await settle();const after=await state();
      checkAll({[`${name}:${zoom}:same-ink`]:after.path===cameraBase.path,
        [`${name}:${zoom}:no-measure`]:after.work.measurements===cameraBase.work.measurements,
        [`${name}:${zoom}:no-rebuild`]:after.work.rebuilds===cameraBase.work.rebuilds});
    }
    await fitVisibleView(page);await settle();
    if(name==='mobile'){
      await page.waitForFunction(()=>!window.__card._cameraTransition.active);
      const input=await page.context().newCDPSession(page);
      const pinch=await page.evaluate(()=>{const c=window.__card,r=c.renderRoot.querySelector('.stage').getBoundingClientRect();
        return{x:r.left+r.width/2,y:r.top+70,ratio:.83/c._zoom};});
      const touches=d=>[{id:11,x:pinch.x-d/2,y:pinch.y},{id:12,x:pinch.x+d/2,y:pinch.y}];
      const pre=await state();
      await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touches(80)});
      for(let i=1;i<=8;i++)await input.send('Input.dispatchTouchEvent',{
        type:'touchMove',touchPoints:touches(80*(1+(pinch.ratio-1)*i/8))});
      await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await settle();
      const post=await state(),zoom=await page.evaluate(()=>window.__card._zoom);
      if(Math.abs(zoom-.83)>=.001)console.log('mobile native pinch diagnostic',{pinch,zoom});
      checkAll({'mobile-native-pinch-exact-083':Math.abs(zoom-.83)<.001,
        'mobile-native-pinch-keeps-ink':post.path===pre.path&&post.step<.01,
        'mobile-native-pinch-no-write':post.writes===pre.writes});
      await page.setViewportSize({width:844,height:390});await settle();
      const landscape=await state();
      checkAll({'mobile-landscape-keeps-common-edge':landscape.members.length===2&&landscape.step<.01,
        'mobile-landscape-no-write':landscape.writes===pre.writes});
      await page.setViewportSize({width,height});await settle();
      await input.detach();
    }
    await page.screenshot({path:`${dir}/${name}.png`,fullPage:true});
    writeFileSync(`${dir}/${name}.json`,JSON.stringify({before,after:await state(),viewport:{width,height,dpr}},null,2));
    if(name==='desktop'){
      await page.evaluate(()=>window.__hpTest.setMode('devices'));await settle();
      await page.evaluate(()=>window.__hpTest.openMarkerDialog('lg_sensor.row_a'));
      const dialog=page.locator('hp-dialog[data-kind="marker"]');
      await dialog.locator('[data-section-target="appearance"]').click();
      const savedBefore=await state();
      await dialog.locator('#marker-size').fill('1.2');
      await dialog.locator('#marker-size').dispatchEvent('change');
      check('size-draft-does-not-write',(await state()).writes,savedBefore.writes);
      await dialog.locator('.btn[data-hp="dialog-cancel"]').click();
      await page.locator('hp-dialog[data-kind="confirm"] [data-hp="dialog-confirm"]').click();
      await page.waitForFunction(()=>!window.__card._markerDialog);await settle();
      check('size-cancel-does-not-write',(await state()).writes,savedBefore.writes);
      await page.evaluate(()=>window.__hpTest.openMarkerDialog('lg_sensor.row_a'));
      await dialog.locator('[data-section-target="appearance"]').click();
      await dialog.locator('#marker-size').fill('1.2');await dialog.locator('#marker-size').dispatchEvent('change');
      await dialog.locator('[data-hp="dialog-confirm"]').click();
      await page.waitForFunction(()=>!window.__card._markerDialog);
      await page.evaluate(()=>window.__hpTest.waitForWrites());await settle();
      writeFileSync(`${dir}/size-save.json`,JSON.stringify(await page.evaluate(()=>({
        config:window.__card._serverCfg,layout:window.__card._layout,
        ids:[...window.__card._deviceContacts.scene.shapes.keys()],
        writes:window.__contactWrites,
      })),null,2));
      const saved=await state();
      checkAll({'size-save-materialises-both-bases':['lg_sensor.row_a','lg_sensor.row_b'].every(id=>saved.layout[id].contact_basis?.v===1),
        'size-save-one-pair-write':saved.writes===savedBefore.writes+1,
        'size-save-core-registered':saved.registration.every(error=>error<.1)});
      // A new card must not depend on the previous instance's measured graph.
      await page.evaluate(()=>{
        const old=window.__card,next=document.createElement('houseplan-card');
        next.setConfig({...old._config});next.hass=old.hass;old.remove();
        document.getElementById('host').append(next);window.__card=next;
      });
      await page.waitForFunction(()=>window.__card._loadOk&&window.__card._deviceContacts?.scene?.shapes.has('lg_sensor.row_a'));
      await settle();const cold=await state();
      checkAll({'size-cold-same-layout':isDeepStrictEqual(cold.layout,saved.layout),
        'size-cold-same-geometry':JSON.stringify(cold.markers)===JSON.stringify(saved.markers),
        'size-cold-no-write':cold.writes===saved.writes});
      // A finite masonry barrier leaves room for the current column, not a
      // larger one. Drive the actual size control, never replace the solver.
      const barrierY=Math.max(...cold.markers.map(m=>m.y+m.box.bottom))+20;
      await page.evaluate(async y=>{
        await window.__hpTest.setServerConfig(cfg=>{
          cfg.spaces[0].partitions=[{id:'tight-row',a:[.1,y/1000],b:[.9,y/1000],cm:5}];return cfg;
        });
      },barrierY);await settle();
      const tightBefore=await state();
      check('tight-initially-connected',tightBefore.members.length,2);
      const saveSize=async value=>{
        await page.evaluate(()=>window.__hpTest.openMarkerDialog('lg_sensor.row_a'));
        await dialog.locator('[data-section-target="appearance"]').click();
        await dialog.locator('#marker-size').fill(value);await dialog.locator('#marker-size').dispatchEvent('change');
        await dialog.locator('[data-hp="dialog-confirm"]').click();
        await page.waitForFunction(()=>!window.__card._markerDialog);await page.evaluate(()=>window.__hpTest.waitForWrites());await settle();
      };
      await saveSize('3');const released=await state();
      const masonrySafe=await page.evaluate(()=>{
        const scene=window.__card._deviceContacts.scene;
        const vertices=scene.masonry.flat(2),ys=vertices.map(p=>p[1]);
        const top=Math.min(...ys),bottom=Math.max(...ys);
        return [...scene.shapes.values()].every(s=>{
          const m=s.marker,b=m.box;
          return m.y+b.bottom<=top+.01||m.y+b.top>=bottom-.01;
        });
      });
      const storedSize=await page.evaluate(()=>window.__card._serverCfg.markers.find(m=>m.id==='lg_sensor.row_a').size);
      const resizeStatus=await page.evaluate(()=>window.__card._deviceContacts.resizeStatus);
      checkAll({'tight-size-request-is-saved':storedSize===3,
        'tight-limits-visible-size':released.markers[0].diameter>=before.markers[0].diameter &&
          released.markers[0].diameter<before.markers[0].diameter*3 && resizeStatus==='limited',
        'tight-keeps-contact':released.members.length===2,'tight-no-masonry-overlap':masonrySafe});
      await page.evaluate(()=>window.__hpTest.setMode('view'));await settle();
      const notice = page.locator('[data-hp="device-resize-status"]');
      await notice.waitFor({ state: 'visible' });
      check('tight-visible-size-explanation', (await notice.textContent()).trim(), 'Icon sizes are limited to keep their contacts.');
      const captureServer = () => page.evaluate(() => {
        const { _serverCfg: config, _layout: layout, hass: { entities, states } } = window.__card;
        return { config, layout, entities, states };
      });
      const restrictedServer = await captureServer();
      await notice.waitFor({ state: 'hidden', timeout: 6500 });
      await page.evaluate(async () => {
        const card = window.__card;
        card.requestUpdate();
        await card.updateComplete;
      });
      check('resize-limit-remains-after-expiry', await page.evaluate(() => window.__card._deviceContacts.resizeStatus), 'limited');
      check('resize-notice-stays-hidden-after-rerender', await notice.isVisible(), false);
      await page.evaluate(()=>window.__hpTest.setMode('devices'));await settle();
      await saveSize('1.2');const restored=await state();
      checkAll({'tight-shrink-restores-contact':restored.members.length===2,
        'tight-shrink-restores-points':JSON.stringify(restored.markers)===JSON.stringify(tightBefore.markers)});

      const unrestrictedServer = await captureServer();
      const demoHtml = readFileSync(new URL('./srv/demo.html', import.meta.url), 'utf8');
      const reloadWithServer = async (fixture, expectedStatus) => {
        // The stock synthetic WS store lives in the document. Seed its next
        // instance with the saved server data so this is an actual reload.
        const seed = JSON.stringify(fixture).replaceAll('<', '\\u003c');
        const anchor = 'const server=createFixtureStore(config,layout,';
        if (demoHtml.split(anchor).length !== 2 || demoHtml.split('const SERVICES=').length !== 2)
          throw new Error('Cannot seed the fixture store for the reload');
        const html = demoHtml
          .replace(anchor, () => `const saved = ${seed};
Object.assign(ENTITIES, saved.entities);
const server=createFixtureStore(saved.config,saved.layout,`)
          .replace('const SERVICES=', 'Object.assign(STATES, saved.states);\nconst SERVICES=');
        await page.route('**/demo.html', route => route.fulfill({ contentType: 'text/html', body: html }), { times: 1 });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(status => {
          const card = window.__card;
          return card?._booting === false && card._deviceContacts?.scene?.shapes.has('lg_sensor.row_a')
            && card._deviceContacts.resizeStatus === status;
        }, expectedStatus, { timeout: 15000 });
      };
      await reloadWithServer(restrictedServer, 'limited');
      await notice.waitFor({ state: 'visible' });
      check('resize-notice-reappears-on-page-reload', (await notice.textContent()).trim(),
        'Icon sizes are limited to keep their contacts.');
      await notice.waitFor({ state: 'hidden', timeout: 6500 });
      await reloadWithServer(unrestrictedServer, null);
      check('resize-notice-stays-hidden-without-limit-on-page-reload', await notice.isVisible(), false);
    }
    if(name==='mobile'){
      const target=await page.evaluate(()=>{const n=window.__card.renderRoot.querySelector('[data-id="lg_sensor.row_b"]'),r=n.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};});
      await page.touchscreen.tap(target.x,target.y);await settle();
      check('mobile:own-core-action',await page.evaluate(()=>window.__card._infoCard?.id),'lg_sensor.row_b');
      await page.keyboard.press('Escape');
    }
  } finally {await finish(browser);}
}
