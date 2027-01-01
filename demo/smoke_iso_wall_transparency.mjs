/** #1518: native settings, per-space persistence and 3D wall compositing. */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { launch, checkAll, finish, requirePinnedBrowser } from './serve.mjs';

const reviewDir = process.env.HP_WALL_TRANSPARENCY_REVIEW_DIR;
if (reviewDir) {
  requirePinnedBrowser('#1518 wall transparency visual comparison');
  await mkdir(reviewDir,{recursive:true});
}
const { page,browser } = await launch({ width:1400,height:940 },1,[],{reducedMotion:'reduce'});
const out={}, frames=[];
const stage=page.locator('houseplan-card .stage');
const TOP='#9d6a39', SIDE='#2f786e';

try {
  await page.evaluate(async ({top,side}) => {
    Object.assign(document.getElementById('host').style,{width:'100%',maxWidth:'none'});
    await window.__hpTest.setServerConfig(cfg => {
    const s = cfg.spaces.find(item => item.id==='f1');
    s.plan_url=null;
    // Include straight, joined and diagonal masonry, an opening's lower and
    // upper wall segments, two column shapes and recognizable objects behind it.
    s.partitions=[
      {id:'wt-front',a:[.15,.70],b:[.82,.70],cm:25},
      {id:'wt-corner',a:[.82,.70],b:[.90,.46],cm:22},
      {id:'wt-diagonal',a:[.21,.34],b:[.51,.59],cm:18},
    ];
    s.openings=[
      {id:'wt-window',type:'window',x:.42135,y:.70,angle:0,length:.12,host:{kind:'partition',id:'wt-front',t:.405}},
      {id:'wt-door',type:'door',x:.6793,y:.70,angle:0,length:.10,host:{kind:'partition',id:'wt-front',t:.79}},
    ];
    s.stairs=[{id:'wt-stairs',kind:'straight',direction:'forward',x:.34,y:.605,length:.11,width:.05,angle:90,
      target_space_id:cfg.spaces.find(space=>space.id!=='f1').id}];
    s.wall_columns=[
      {id:'wt-circle',shape:'circle',center:[.72,.45],cm:42},
      {id:'wt-square',shape:'square',center:[.28,.56],cm:38,angle:30},
    ];
    s.decor=[
      {id:'wt-sofa',kind:'furniture',symbol:'sofa',x:.48,y:.632,w:.22,h:.08,color:'#80302b',opacity:1,width_cm:2},
      {id:'wt-desk',kind:'furniture',symbol:'desk',x:.36,y:.42,w:.13,h:.09,color:'#7d654b',opacity:1,width_cm:2},
    ];
    s.settings={...s.settings,show_borders:true,show_names:false,room_color:top,room_opacity:.55,
      wall_fill:{c:side,a:.38},bg_mode:'static',fill_mode:'custom',custom_fill:{c:'#cc9668',a:.35},glow_enabled:false,sun_rays:false};
    delete s.settings.transparent_walls_3d;
    cfg.settings={...cfg.settings,bg_mode:'static',sun_rays:false,volumetric_view:false};
    return cfg;
    });
  },{top:TOP,side:SIDE});
  const settle=()=>page.evaluate(()=>window.__hpTest.settled());
  const setIso=async on=>{
    const revision=await page.evaluate(on=>{
      const cfg=structuredClone(window.__card._serverCfg);
      cfg.settings={...cfg.settings,volumetric_view:on};
      return window.__pushServerConfig(cfg);
    },on);
    // The first complete WebGL frame has its own 12 s budget. On a shared
    // software renderer the generic 5 s editor/floor wait can expire first.
    await page.waitForFunction(({on,revision})=>{
      const card=window.__card, stage=card.renderRoot.querySelector('.stage');
      return card._cfgRev>=revision && !!stage && !stage.inert
        && stage.classList.contains('projection-iso')===on && (!on || card._spatial.hasCurrentPaint());
    },{on,revision},{timeout:12_000});
    await settle();
  };
  const capture=async id=>{
    if(reviewDir) await page.locator('houseplan-card [data-hp="toast"]').waitFor({state:'hidden'});
    const buffer=await stage.screenshot({animations:'disabled'});
    if(reviewDir){
      const file=id+'.png';
      await writeFile(join(reviewDir,file),buffer);
      frames.push({id,file,sha256:createHash('sha256').update(buffer).digest('hex')});
    }
    return buffer;
  };
  const signature=()=>stage.evaluate(el=>{
    const card=window.__card, world=card._plan3dHost?.world;
    const materialList=group=>group?.children.filter(mesh=>group!==world?.structure || mesh.renderOrder!==-1)
      .flatMap(mesh=>[mesh.material].flat()
      .filter(material=>mesh.geometry.attributes.position.count>0).map(material=>({
        color:material.color.getHexString(), opacity:material.opacity, depthWrite:material.depthWrite,
      })))??[];
    return {
      rotation:el.dataset.hpPlanRotation, yaw:el.querySelector('.plan-svg')?.dataset.yaw,
      mode:world?'iso':'flat', masonry:materialList(world?.structure), surfaces:materialList(world?.openings),
      wallBase:world?.wallBase.children.length??0,
      background:getComputedStyle(el).getPropertyValue('--wall-fill-op'),
      stairLinks:el.querySelectorAll('[data-hp="stair"][data-id="wt-stairs"][role="link"]').length,
    };
  });
  const uses=(frame,color,opacity)=>frame.masonry.some(material=>material.color===color &&
    material.opacity===opacity && material.depthWrite===(opacity===1));
  const opaque=frame=>frame.masonry.length>0 &&
    frame.masonry.every(material=>material.opacity===1&&material.depthWrite);
  const setMaterial=async (percent, side=.38, top=.55) => {
    await page.evaluate(({percent,side,top}) => window.__hpTest.setServerConfig(cfg=>{
      const settings=cfg.spaces.find(s=>s.id==='f1').settings;
      if(percent===undefined)delete settings.wall_transparency_3d;
      else settings.wall_transparency_3d=percent;
      settings.wall_fill={...settings.wall_fill,a:side};
      settings.room_opacity=top;
      return cfg;
    }),{percent,side,top});
    await settle();
  };
  const theme=async dark=>{
    await page.emulateMedia({colorScheme:dark?'dark':'light',reducedMotion:'reduce'});
    await page.evaluate(dark=>{
      const c=window.__card;
      c.hass={...c.hass,themes:{...c.hass.themes,darkMode:dark}};
      c.style.setProperty('--card-background-color',dark?'#1b222d':'#f7f7f4');
      return window.__hpTest.setServerConfig(cfg=>{
        cfg.spaces.find(space=>space.id==='f1').settings.bg_color=dark?'#202832':'#f7f7f4';
        return cfg;
      });
    },dark);
    await settle();
  };
  const open3d = () => page.evaluate(async () => {
    const {__hpTest:hp,__card:c}=window;
    await c._ensureEditorRuntime();
    c._editorRuntime._openSpaceDialog('edit','f1','3d');
    await hp.settled();
  });
  const fixtureFlatBefore=await signature();
  await open3d();
  const control=await page.evaluate(()=>{
    const c=window.__card;
    const otherBefore=JSON.stringify(c._serverCfg.spaces.find(s=>s.id!=='f1').settings);
    const dialog=c.renderRoot.querySelector('hp-dialog[data-kind="space"]');
    const input=dialog.querySelector('[data-field="wall-transparency-3d"]');
    const section=input?.closest('[data-settings-section]');
    return {off:input?.value==='0', in3d:section?.dataset.settingsSection==='3d' && input?.type==='number',
      controlsClean:!dialog.querySelector('[data-field="space-transparent-walls-3d"],[data-field="space-opening-accent-3d"]'),
      bounds:input?.min==='0' && input?.max==='100' && input?.step==='1', otherBefore};
  });
  out.defaultOff=control.off;
  out.controlAmong3dSettings=control.in3d && control.controlsClean;
  out.numericBounds=control.bounds;
  if(reviewDir){
    const data=await page.screenshot({animations:'disabled'});
    await writeFile(join(reviewDir,'settings.png'),data);
    frames.push({id:'settings',file:'settings.png',sha256:createHash('sha256').update(data).digest('hex')});
  }
  const input = page.locator('houseplan-card [data-field="wall-transparency-3d"]');
  await input.fill('-1');
  out.clampedLow=await input.inputValue()==='0';
  await input.fill('150');
  out.clampedHigh=await input.inputValue()==='100';
  await input.fill('35');
  await input.blur();
  const saved=await page.evaluate(async()=>{
    const {__hpTest:hp,__card:c}=window;
    const dialog=c.renderRoot.querySelector('hp-dialog[data-kind="space"]');
    await hp.settled();
    dialog.querySelector('[data-hp="dialog-confirm"]').click();
    await hp.waitForWrites();
    await hp.settled();
    const read=await c.planHost.request({type:'houseplan/config/get'});
    const s=read.config.spaces.find(s=>s.id==='f1');
    const reopened=await hp.openSpaceDialog('edit','f1');
    const percent=reopened.querySelector('[data-field="wall-transparency-3d"]').value;
    await hp.close(reopened,{via:'cancel'});
    return {percentSaved:s.settings.wall_transparency_3d,percent,wall:s.settings.wall_fill,top:s.settings.room_opacity,
      other:JSON.stringify(read.config.spaces.find(s=>s.id!=='f1').settings)};
  });
  out.savedAndReopened=saved.percentSaved===35&&saved.percent==='35';
  out.keptColoursAndOtherSpace=saved.wall.c===SIDE&&saved.wall.a===.38&&saved.top===.55&&saved.other===control.otherBefore;
  out.flatIsIdentical=JSON.stringify(await signature())===JSON.stringify(fixtureFlatBefore);
  await setIso(true);
  const savedIso=await signature();
  out.savedOptionIsLive=savedIso.mode==='iso'&&uses(savedIso,'ffffff',.65)&&uses(savedIso,'a2a8ae',.65);
  await page.evaluate(()=>window.__hpTest.setMode('plan'));
  out.planEditorKeepsFlat=(await signature()).mode==='flat';
  // Leaving the editor builds the 3D scene again: the wait of setIso applies here too.
  await page.evaluate(()=>window.__hpTest.setMode('view',{floorTimeoutMs:12_000}));
  out.viewRestoresLocalOption=uses(await signature(),'ffffff',.65);

  const cameraYaw=async()=>Number((await signature()).yaw);
  const initialYaw=await cameraYaw();
  const oppositeYaw=(initialYaw+180)%360;
  for(const dark of [false,true]){
    const name=dark?'dark':'light';
    await theme(dark);
    if(dark) for(let turn=0;turn<8&&(await cameraYaw())%360!==oppositeYaw;turn++){
      const previous=await cameraYaw();
      await page.locator('houseplan-card [data-hp="rotate-right"]').click();
      await page.waitForFunction(previous=>Number(window.__card.renderRoot.querySelector('.plan-svg')?.dataset.yaw)!==previous,previous);
      await settle();
    }
    await settle();
    await setMaterial(undefined);
    const before=await signature(), opaqueImage=await capture(name+'-white-base');
    await setMaterial(0);
    const off=await signature();
    out[name+'DefaultMatchesOff']=JSON.stringify(before)===JSON.stringify(off)&&opaque(off);
    await setMaterial(45);
    const after=await signature(), transparent=await capture(name+'-transparent');
    out[name+'ExpectedViewDirection']=Number(after.yaw)%360===(dark?oppositeYaw:initialYaw%360);
    out[name+'TranslucentCapsAndSides']=uses(after,'a2a8ae',.55)&&uses(after,'ffffff',.55);
    out[name+'OpeningMaterialsUnchanged']=JSON.stringify(before.surfaces)===JSON.stringify(after.surfaces)
      &&after.surfaces.length>0;
    out[name+'CameraUnchanged']=before.rotation===after.rotation&&before.yaw===after.yaw;
    out[name+'UniqueStairTarget']=after.stairLinks===1;
    out[name+'PixelsDiffer']=!opaqueImage.equals(transparent);
  }
  await setMaterial(0,1,1);
  const solid=await signature(), solidImage=await capture('opaque');
  out.fullOpacityDrawsBoth=uses(solid,'a2a8ae',1)&&uses(solid,'ffffff',1);
  await setMaterial(0,0,.2);
  out.hatchingAndFillAffectOnly2d=JSON.stringify(await signature())===JSON.stringify(solid);
  await setMaterial(100,.38,.55);
  const clear=await signature(), clearImage=await capture('transparent');
  out.fullyTransparentMasonryKeepsOpenings=clear.surfaces.length>0&&!clearImage.equals(solidImage)
    &&clear.wallBase===0 && clear.masonry.every(material=>material.opacity===0 || !['a2a8ae','ffffff'].includes(material.color));
  if (!out.fullyTransparentMasonryKeepsOpenings) console.log({clear});
  await open3d();
  await input.fill('45');
  await page.evaluate(async()=>{
    const hp=window.__hpTest;
    const closed = await hp.close(window.__card.renderRoot.querySelector('hp-dialog[data-kind="space"]'),{via:'cancel'});
    closed.confirm?.querySelector('[data-hp="dialog-confirm"]')?.click();
    await hp.settled();
  });
  const afterCancel=await signature();
  out.cancelKeepsFullyTransparent=afterCancel.background==='0' && afterCancel.wallBase===0;
  await open3d();
  await input.fill('');
  await input.blur();
  out.emptyResetsPercent=await input.inputValue()==='0';
  const disabled = await page.evaluate(async()=>{
    const {__hpTest:hp,__card:c}=window;
    const dialog=c.renderRoot.querySelector('hp-dialog[data-kind="space"]');
    dialog.querySelector('[data-hp="dialog-confirm"]').click();
    await hp.waitForWrites();
    await hp.settled();
    const read=await c.planHost.request({type:'houseplan/config/get'});
    return read.config.spaces.find(s=>s.id==='f1').settings;
  });
  out.zeroThroughFormRestoresBacking=(disabled.wall_transparency_3d??0)===0
    &&disabled.wall_fill.a===.38&&disabled.room_opacity===.55&&opaque(await signature());
  if(reviewDir) await writeFile(join(reviewDir,'frames.json'),JSON.stringify({
    node:process.version,chromium:browser.version(),viewport:page.viewportSize(),dpr:1,frames,
  },null,2)+'\n');
  checkAll(out);
  await finish(browser,out);
} catch(error){
  await browser.close();
  throw error;
}
