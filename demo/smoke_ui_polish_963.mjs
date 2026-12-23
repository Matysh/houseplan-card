import {prepareDesktopControls} from './helpers/desktop-controls.mjs';
// #963: ordinary user paths on synthetic data, with measured layout and negative lifecycle checks.
import {launchHaDialogFixture} from './helpers/ha-dialog-fixture.mjs';
import {UI_POLISH_963_HA_PIN} from './helpers/ui-polish-963-pin.mjs';
import {prepareUi963Page} from './helpers/ui-polish-963-reference.mjs';
import {assertFreshDemoBundle} from './bundle-freshness.mjs';
import {enforcePinnedBrowser} from '../scripts/browser-attestation.mjs';
import {checkAll,watchPage,finish} from './serve.mjs';
import {fileURLToPath} from 'node:url';
import {mkdirSync,writeFileSync} from 'node:fs';

const fixture=await launchHaDialogFixture({authentic:true,pin:UI_POLISH_963_HA_PIN,
  wheelPath:process.env.HP_UI_963_HA_WHEEL,extraModules:['33396','95788'],viewport:{width:1440,height:1000}});
const {page}=fixture,out={};watchPage(page);await enforcePinnedBrowser(fixture.browser);
const card=page.locator('houseplan-card'),panel=card.locator('[data-hp=properties-panel]');
const settle=()=>page.evaluate(()=>window.__hpTest.settled());
const mode=async value=>{await page.evaluate(value=>window.__hpTest.setMode(value),value);await page.waitForFunction(()=>!window.__card._modeTransitionBusy);};
try {
  await prepareUi963Page(page,fixture.url);
  await page.setViewportSize({width:2000,height:1000});
  await prepareDesktopControls(page);
  await assertFreshDemoBundle(page,fileURLToPath(new URL('..',import.meta.url)));
  const baseline=await page.evaluate(()=>JSON.stringify({config:window.__card._serverCfg,layout:window.__card._layout}));
  await mode('plan');await panel.waitFor();
  out.no_service_heading=await panel.locator('.hp-prop-heading,.hp-prop-clear').count()===0;
  out.section_headings_are_not_controls=await panel.locator('button.hp-prop-group-title').count()===0;
  out.panel_starts_at_card_top=await panel.evaluate(el=>Math.abs(el.getBoundingClientRect().top-el.closest('ha-card').getBoundingClientRect().top)<=1);
  out.panel_width=await panel.evaluate(el=>Math.round(el.getBoundingClientRect().width)===360);
  const wall=card.locator('[data-hp=partition][data-id=wall]');
  const wallBox=await wall.boundingBox();
  await wall.click({position:{x:wallBox.width*.25,y:wallBox.height/2}});await settle();await page.waitForTimeout(280);
  out.wall_keeps_A_B=JSON.stringify(await card.locator('.hp-prop-selection text').allTextContents())===JSON.stringify(['A','B']);
  const wallHeight=await panel.locator('.hp-prop-group.position').evaluate(el=>el.getBoundingClientRect().height);
  await card.locator('[data-hp=wall-column][data-id=column]').click();await settle();await page.waitForTimeout(280);
  out.position_shrinks_with_content=await panel.locator('.hp-prop-group.position').evaluate((el,wallHeight)=>el.getBoundingClientRect().height<wallHeight-20,wallHeight);
  out.hints_stay_in_flow=await panel.locator('.hp-prop-group > .hp-prop-hint').evaluateAll(nodes=>nodes.every(el=>getComputedStyle(el).position==='static'&&parseFloat(getComputedStyle(el).marginTop)===12));
  out.column_rotation_uses_shared_handle=await card.locator('.hp-column-frame .dtrot + .dtknob').count()===1;
  out.column_visual_smaller_than_hit=await card.locator('.hp-column-frame').count()>0&&await card.locator('.hp-column-frame').evaluate(el=>{const hit=el.querySelector('.dtrot'),knob=el.querySelector('.dtknob');return !!hit&&!!knob&&+hit.getAttribute('r')>=4*+knob.getAttribute('r');});
  const rooms=card.locator('[data-editor-group=rooms]');
  out.rooms_group_exists=await rooms.count()===1;
  if(await rooms.count()) {
    await rooms.click();await settle();
    out.rooms_order=JSON.stringify(await card.locator('[data-group-item]').evaluateAll(nodes=>nodes.map(el=>el.dataset.groupItem)))===JSON.stringify(['merge','split','resize','delroom']);
    await card.locator('[data-group-item=resize]').click();await settle();
    out.rooms_command_uses_native_tool=await page.evaluate(()=>window.__card._tool==='resize');
    await page.evaluate(()=>window.__hpTest.setTool('select'));
  }
  out.history_at_end=await card.locator('.planbar .editbar-end button').count()===3&&await card.locator('.planbar .editbar-tools button[data-hp-tooltip]').filter({has:page.locator('ha-icon[icon="mdi:undo-variant"]')}).count()===0;
  // #1051, approved UI-028 replaces the old whole-sheet pointer oracle.
  await page.mouse.move(0,0);
  out.plan_select_empty_default=await card.locator('.stage').evaluate(el=>getComputedStyle(el).cursor==='default');
  const contourPoint=await card.locator('.plan-svg').evaluate(el=>{const s=window.__ui963FixtureScale,p=new DOMPoint(400*s,100*s).matrixTransform(el.getScreenCTM());return{x:p.x,y:p.y};});
  await page.mouse.move(contourPoint.x,contourPoint.y);
  await page.waitForFunction(()=>window.__card.renderRoot.querySelector('.stage')?.hasAttribute('data-plan-select-hit'));
  out.plan_select_real_hit_pointer=await card.locator('.stage').evaluate(el=>getComputedStyle(el).cursor==='pointer');
  await card.locator('.opening[data-id=window] .op-hit').click();await settle();
  out.window_has_side_choices=await panel.locator('[data-property=flip_h]').count()===0&&await panel.locator('[data-property=flip_v] .hp-prop-choices button').count()===2;
  out.window_side_names=await panel.locator('[data-property=flip_v]').innerText().then(text=>text.includes('Gallery')&&text.includes('Наружу'));
  out.only_wall_endpoint_captions=await card.locator('.hp-prop-selection text').count()===0;
  await mode('decor');
  out.shapes_group_exists=await card.locator('[data-editor-group=shapes]').count()===1;
  if(await card.locator('[data-editor-group=shapes]').count()) {
    await card.locator('[data-editor-group=shapes]').click();await settle();
    out.shapes_order=JSON.stringify(await card.locator('[data-group-item]').evaluateAll(nodes=>nodes.map(el=>el.dataset.groupItem)))===JSON.stringify(['line','rect','ellipse']);
    await card.locator('[data-group-item=rect]').click();await settle();
    out.shape_command_uses_native_tool=await page.evaluate(()=>window.__card._decorTool==='rect');
    await page.evaluate(()=>window.__hpTest.setTool('select'));
  }
  out.stairs_dim_only_with_architecture=await card.locator('.hp-stairs-layer').evaluate(el=>Math.abs(parseFloat(getComputedStyle(el).opacity)-.35)<.001);
  out.decor_not_dimmed=await card.locator('.decorlayer').evaluate(el=>getComputedStyle(el).opacity==='1');
  out.decor_history_at_end=await card.locator('.decorbar .editbar-end button').count()===3;
  const tip=card.locator('.hp-chrome-tooltip');
  const tooltipExits=[];
  // Escape/leave retire semantics immediately; the accepted Kit exit is140ms.
  // Observe actual finalization rather than racing a150ms wall-clock sleep.
  const tooltipClosed=async reason=>{
    const sample=await tip.evaluate(el=>({
      hiddenIntent:el.getAttribute('aria-hidden')==='true',
      pointerInert:getComputedStyle(el).pointerEvents==='none',
      animations:el.getAnimations().map(animation=>({
        duration:animation.effect?.getComputedTiming().duration,
        iterations:animation.effect?.getTiming().iterations,
      })),
    }));
    const id=await tip.getAttribute('id');
    const descriptionRetired=!(await zoom.getAttribute('aria-describedby')||'').split(/\s+/).includes(id);
    // This is an observation deadline, not the motion oracle checked below.
    await tip.waitFor({state:'hidden',timeout:1000});
    const popoverRetired=await tip.evaluate(el=>!el.matches(':popover-open'));
    tooltipExits.push({reason,...sample,descriptionRetired,popoverRetired});
    return sample.hiddenIntent&&sample.pointerInert&&descriptionRetired&&popoverRetired
      &&sample.animations.every(animation=>animation.duration===140&&animation.iterations===1);
  };
  const zoom=card.locator('[data-hp=zoom-in]');
  // #1070 adds two quarter-turn controls to the same group; every target stays 44px.
  out.zoom_target_sizes=await card.locator('.zoomctl button').evaluateAll(nodes=>nodes.length===5&&nodes.every(el=>{const r=el.getBoundingClientRect();return r.width===44&&r.height===44;}));
  // #976 supersedes the cropped half-gear reference with the complete glyph.
  out.summary_complete_controls=await card.locator('.summary-control').evaluate(el=>{const first=el.firstElementChild,icon=first.querySelector('svg');return first.getBoundingClientRect().width===44&&el.lastElementChild.getBoundingClientRect().width===44&&getComputedStyle(first).overflow==='visible'&&icon.getBoundingClientRect().width===24;});
  const zoomBorders=await card.locator('.zoomctl button').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).borderColor));
  await zoom.hover();await page.waitForTimeout(180);out.tooltip_delay=!(await tip.isVisible());
  out.zoom_hover_affects_only_owner=await card.locator('.zoomctl button').evaluateAll((nodes,borders)=>nodes.every((el,i)=>el.dataset.hp==='zoom-in'?getComputedStyle(el).borderColor!==borders[i]:getComputedStyle(el).borderColor===borders[i]),zoomBorders);
  await page.waitForTimeout(220);out.tooltip_opens=await tip.isVisible();
  await page.mouse.move(0,0);out.tooltip_dismisses=await tooltipClosed('pointer leave');
  for(let i=0;i<100;i++){
    await page.keyboard.press('Tab');
    if(await zoom.evaluate(el=>el===el.getRootNode().activeElement))break;
  }
  await page.waitForTimeout(350);out.tooltip_keyboard=await tip.isVisible()&&await zoom.getAttribute('aria-label')!==null;
  await page.keyboard.press('Escape');out.tooltip_escape=await tooltipClosed('Escape');
  await zoom.hover();await page.waitForTimeout(80);await page.mouse.move(0,0);await page.waitForTimeout(340);out.no_retired_tooltip=!(await tip.isVisible());
  await mode('view');out.stairs_restore_opacity=await card.locator('.hp-stairs-layer').evaluate(el=>getComputedStyle(el).opacity==='1');
  out.user_text_preserved=(await card.locator('.decorlayer').textContent()).includes('Keep this note');
  out.room_labels_preserved=(await card.locator('.roomlabel').allTextContents()).some(text=>text.includes('Gallery'));
  out.visual_actions_preserve_data=await page.evaluate(baseline=>JSON.stringify({config:window.__card._serverCfg,layout:window.__card._layout})===baseline,baseline);
  const lamp=card.locator('.dev[data-id=lamp]');
  out.value_badge_preserved=(await lamp.innerText()).includes('24');
  await lamp.hover();await page.waitForTimeout(350);
  const information=card.locator('[data-hp-live-tip]');
  out.information_tooltip_content=await information.isVisible()&&(await information.innerText()).includes('Reading lamp');
  out.information_tooltip_shared_surface=await information.evaluate(el=>{const s=getComputedStyle(el);return s.padding==='9px 11px'&&s.borderRadius==='9px'&&s.fontSize==='13px';});
  await page.mouse.move(0,0);
  await mode('plan');await card.locator('[data-hp=wall-column][data-id=column]').click();await settle();
  const originalColumn=await page.evaluate(()=>structuredClone(window.__card._spaceModel().wall_columns.find(c=>c.id==='column')));
  for(const scale of [0,1]){
    if(!await card.locator('.hp-column-frame').count()){
      await card.locator('[data-hp=wall-column][data-id=column]').click();await settle();
    }
    if(scale){await card.locator('[data-hp=zoom-out]').click();await page.waitForFunction(()=>!window.__card._cameraTransition.active);}
    const hit=await card.locator('.hp-column-frame .dtrot').boundingBox();
    const centre=await card.locator('[data-hp=wall-column][data-id=column]').boundingBox();
    const x=hit.x+hit.width*.7,y=hit.y+hit.height/2,cx=centre.x+centre.width/2,cy=centre.y+centre.height/2;
    out[`column_rotation_${scale}_native_hit`]=await card.evaluate((el,{x,y})=>el.shadowRoot.elementFromPoint(x,y)?.classList.contains('dtrot'),{x,y});
    await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(cx+(cy-y),cy,{steps:12});await page.mouse.up();await page.evaluate(()=>window.__hpTest.waitForWrites());await settle();
    const saved=await page.evaluate(()=>window.__card._spaceModel().wall_columns.find(c=>c.id==='column'));
    out[`column_rotation_${scale}_saved_angle`]=Math.abs(saved.angle-originalColumn.angle)>10;
    out[`column_rotation_${scale}_keeps_centre`]=JSON.stringify(saved.center)===JSON.stringify(originalColumn.center);
    await page.keyboard.press('Control+z');await page.evaluate(()=>window.__hpTest.waitForWrites());await settle();
    out[`column_rotation_${scale}_undo`]=await page.evaluate(original=>{const c=window.__card._spaceModel().wall_columns.find(c=>c.id==='column');return c.angle===original.angle&&JSON.stringify(c.center)===JSON.stringify(original.center);},originalColumn);
  }
  await card.locator('[data-hp=zoom-fit]').click();await page.waitForFunction(()=>!window.__card._cameraTransition.active);await settle();
  await page.emulateMedia({reducedMotion:'reduce'});
  const currentWallBox=await wall.boundingBox();await wall.click({position:{x:currentWallBox.width*.25,y:currentWallBox.height/2}});await settle();
  out.reduced_motion_no_section_animation=await panel.evaluate(el=>el.getAnimations({subtree:true}).every(a=>a.playState!=='running'));
  out.reduced_motion_summary_controls=await card.locator('.summary-control > button').evaluateAll(els=>els.length>0&&els.every(el=>getComputedStyle(el).transitionDuration.split(',').every(value=>parseFloat(value)===0)));
  await page.emulateMedia({reducedMotion:'no-preference'});
  const point=await card.locator('.plan-svg').evaluate(el=>{const s=window.__ui963FixtureScale,p=new DOMPoint(400*s,100*s).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y};});await page.mouse.click(point.x,point.y);await settle();
  out.contour_note_in_position=await panel.locator('.hp-prop-group.position .hp-prop-hint').innerText().then(text=>text.includes('A')&&text.includes('B'));
  out.contour_no_empty_features=await panel.locator('.hp-prop-group.features').evaluateAll(groups=>
    groups.every(group=>!!group.querySelector('.hp-prop-field')||!!group.querySelector('.hp-prop-hint')?.textContent.trim())
  );
  const deleteButton=panel.locator('.delete[aria-disabled=true]');await deleteButton.hover();await page.waitForTimeout(180);out.disabled_delete_delay=!(await tip.isVisible());
  await page.waitForTimeout(220);out.disabled_delete_reason=await tip.isVisible()&&(await tip.innerText()).includes('комнаты');
  out.disabled_delete_bounds=await tip.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=8&&r.right<=innerWidth-8&&r.width<=320;});
  const deleteBox=await deleteButton.boundingBox();await page.mouse.click(deleteBox.x+deleteBox.width/2,deleteBox.y+deleteBox.height/2);await settle();out.disabled_delete_preserves_wall=await page.evaluate(()=>window.__card._spaceModel().wall_segments.some(w=>w.id==='contour'));
  await zoom.hover();await page.waitForTimeout(350);out.context_change_has_visible_tooltip=await tip.isVisible();
  // A server epoch changes tooltip ownership without a pointer/focus dismissal
  // or replacing the header anchor. An armed-but-unpainted bubble alone can
  // independently fail its lazy-load validity check and miss hostUpdated.
  await page.evaluate(()=>window.__hpTest.setServerConfig(cfg=>{
    cfg.settings={...cfg.settings,tooltip_context_probe_1380:true};return cfg;
  }));
  await settle();await page.waitForTimeout(160);
  out.server_epoch_retires_visible_tooltip=!(await tip.isVisible());
  await page.mouse.move(0,0);await zoom.hover();await page.waitForTimeout(80);await mode('decor');await page.waitForTimeout(360);out.editor_change_retires_tooltip=!(await tip.isVisible());
  await mode('devices');out.devices_history_at_end=await card.locator('.devbar .editbar-end button').count()===3;
  const originalLanguage=await page.evaluate(()=>window.__card._config.language);
  const deviceHints={
    en:['Devices on the plan','Icon rules: which MDI icon devices get by name'],
    ru:['Устройства на плане','Правила иконок: какая MDI-иконка достаётся устройству по имени'],
    de:['Geräte auf dem Plan','Symbolregeln: welche MDI-Symbole Geräte nach Namen erhalten'],
    fr:['Appareils sur le plan','Règles d’icônes : quelle icône MDI attribuer aux appareils selon leur nom'],
  };
  let hintsPreserveData=true;
  for(const [language,hints] of Object.entries(deviceHints)){
    await page.mouse.move(0,0);
    await page.evaluate(language=>window.__card.setConfig({...window.__card._config,language}),language);
    await mode('devices');await settle();
    const hintBaseline=await page.evaluate(()=>JSON.stringify({config:window.__card._serverCfg,layout:window.__card._layout}));
    for(const [index,tool] of ['device-inbox','icon-rules'].entries()){
      const button=card.locator(`[data-tool=${tool}]`);
      await button.hover();await page.waitForTimeout(350);
      out[`devices_${language}_${tool}_meaningful_hint`]=await tip.isVisible()
        &&await tip.innerText()===hints[index]&&await button.innerText()!==hints[index]
        &&await button.getAttribute('aria-describedby')===await tip.getAttribute('id')
        &&await button.getAttribute('title')===null;
      await page.mouse.move(0,0);await page.waitForTimeout(150);
    }
    hintsPreserveData=hintsPreserveData&&await page.evaluate(baseline=>JSON.stringify({config:window.__card._serverCfg,layout:window.__card._layout})===baseline,hintBaseline);
  }
  await page.evaluate(language=>window.__card.setConfig({...window.__card._config,language}),originalLanguage);
  await mode('devices');await settle();
  out.device_hints_preserve_data=hintsPreserveData;
  await card.locator('[data-tool=device-inbox]').click();await settle();
  const inbox=card.locator('hp-dialog[data-kind=device-inbox]');
  const filter=inbox.locator('.device-inbox-space-filter hp-settings-select');
  out.inbox_actual_select=await filter.count()===1;
  const trigger=filter.locator('button');await trigger.click();await page.keyboard.press('Home');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await settle();
  out.inbox_keyboard_filter=await filter.locator('select').inputValue()==='space:other';
  await page.keyboard.press('Escape');await inbox.waitFor({state:'detached'});
  await mode('view');
  const headerLayouts = {};
  for(const width of [1280,760,390,280]) {
    await page.setViewportSize({width,height:900});await settle();
    out[`header_${width}_no_overflow`]=await card.locator('.head').evaluate(el=>el.scrollWidth<=el.clientWidth+1);
    if(width>480)out[`header_${width}_one_action_row`]=await card.locator('.header-actions').count()>0&&await card.locator('.header-actions').evaluate(el=>{const boxes=[...el.children].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.getBoundingClientRect());return boxes.length>0&&Math.max(...boxes.map(b=>b.top))-Math.min(...boxes.map(b=>b.top))<2;});
    else {
      // #1347 keeps up to two ordinary rows, then moves commands into one
      // shared menu. Retain geometry, touch targets and usable stage space.
      const layout=await card.evaluate(card=>{
        const root=card.renderRoot,head=root.querySelector('.head').getBoundingClientRect();
        const header=root.querySelector('.hdr').getBoundingClientRect(),stage=root.querySelector('.stage').getBoundingClientRect();
        const outer=card.getBoundingClientRect();
        const controls=[...root.querySelectorAll('.head button')].map(node=>({node,id:node.dataset.hp,rect:node.getBoundingClientRect(),visibility:getComputedStyle(node).visibility}))
          .filter(({rect,visibility})=>rect.width>0&&rect.height>0&&visibility!=='hidden');
        const sharedBorders=[];
        const overlaps=controls.some((a,i)=>controls.slice(i+1).some(b=>{
          const dx=Math.min(a.rect.right,b.rect.right)-Math.max(a.rect.left,b.rect.left),dy=Math.min(a.rect.bottom,b.rect.bottom)-Math.max(a.rect.top,b.rect.top);
          if(dx<=.5||dy<=.5)return false;
          // UI Kit segments intentionally share one 1px border, via -1px
          // margin. Only that exact seam between adjacent group members is
          // exempt; unrelated buttons and larger intersections still fail.
          const joined=a.node.parentElement===b.node.parentElement&&a.node.nextElementSibling===b.node
            &&a.node.parentElement.matches('.hpf-nav-modes,.hpf-icon-group')
            &&dx===1&&a.rect.top===b.rect.top&&a.rect.bottom===b.rect.bottom
            &&getComputedStyle(b.node).marginInlineStart==='-1px';
          if(joined)sharedBorders.push([a.id,b.id]);
          return !joined;
        }));
        return {phase:Number(root.querySelector('.hdr').dataset.panelFlow),head:head.toJSON(),header:header.toJSON(),stage:stage.toJSON(),outer:outer.toJSON(),viewportHeight:innerHeight,
          controls:controls.map(c=>({id:c.id,rect:c.rect.toJSON()})),overlaps,sharedBorders};
      });
      headerLayouts[width]=layout;
      out[`header_${width}_controls_do_not_overlap`]=layout.controls.length>0&&!layout.overlaps;
      out[`header_${width}_actions_reachable`]=layout.phase===6
        ? layout.controls.length===1&&layout.controls[0].id==='header-actions-trigger'
        : ['settings','pdf','support','hidden-devices','space-add','mode-tab'].every(id=>layout.controls.some(c=>c.id===id));
      if(layout.phase===6){
        await card.locator('[data-hp=header-actions-trigger]').click();
        const sheet=card.locator('[data-hp=header-actions-menu]:not([inert])');await sheet.waitFor();
        const commands=await sheet.locator('button').evaluateAll(nodes=>nodes.map(n=>({id:n.dataset.action,label:n.textContent.trim(),rect:n.getBoundingClientRect().toJSON()})));
        out[`header_${width}_menu_commands_and_targets`]=['settings','pdf','support','hidden-devices','space-add','mode-plan','mode-devices','mode-decor'].every(id=>commands.some(c=>c.id===id))
          &&commands.every(c=>c.label&&c.rect.width>=44&&c.rect.height>=44);
        await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});
      }
      out[`header_${width}_targets_44px_inside`]=layout.controls.every(({rect:r})=>r.width>=43.99&&r.height>=43.99&&r.left>=layout.head.left-1&&r.right<=layout.head.right+1&&r.top>=layout.head.top-1&&r.bottom<=layout.head.bottom+1);
      out[`phone_${width}_stage_accounts_for_header`]=layout.stage.height>100&&layout.stage.top>=layout.header.bottom-1
        &&layout.stage.bottom<=layout.outer.top+layout.viewportHeight+1&&layout.stage.bottom<=layout.outer.bottom+1;
    }
  }
  await page.setViewportSize({width:1440,height:1000});await settle();
  await zoom.hover();await page.waitForTimeout(80);
  const parent=await card.evaluateHandle(el=>el.parentElement),detached=await card.elementHandle();
  await detached.evaluate(el=>el.remove());await page.mouse.move(0,0);
  await parent.evaluate((el,card)=>el.append(card),detached);await parent.dispose();await detached.dispose();
  await page.waitForFunction(()=>window.__card.isConnected&&!window.__card._booting);await settle();await page.waitForTimeout(350);
  out.remount_retires_old_tooltip=!(await tip.isVisible());
  await page.mouse.move(0,0);await zoom.hover();await page.waitForTimeout(350);
  out.remount_tooltip_works=await tip.isVisible()&&await tip.count()===1;
  mkdirSync('artifacts/ui-polish-963',{recursive:true});writeFileSync('artifacts/ui-polish-963/behavior.json',JSON.stringify(out,null,2));
  writeFileSync('artifacts/ui-polish-963/header-layouts.json',JSON.stringify(headerLayouts,null,2));
  writeFileSync('artifacts/ui-polish-963/tooltip-exits.json',JSON.stringify(tooltipExits,null,2));
  console.log('Native tooltip exits',JSON.stringify(tooltipExits));
  await fixture.assertClean();checkAll(out);await finish(fixture.browser,out);
} finally {await fixture.close();}
