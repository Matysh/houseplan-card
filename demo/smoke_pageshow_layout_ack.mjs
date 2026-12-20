// #902: native released drag, real synthetic-server ACK and old paired read.
// No private card mutation or invented success response enters this witness.
import { launch, check, finish, requirePinnedBrowser } from './serve.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';

requirePinnedBrowser();
for (const kind of ['point','contact']) for (const order of ['ack-before-pair', 'pair-before-ack', 'settled-ack']) {
  const { page, browser } = await launch({ width: 1720, height: 1000 });
  try {
    await prepareDesktopControls(page);
    // Choose the physical contact target in a scene with no other grab
    // surfaces. The transaction under test uses the real demo server.
    await page.evaluate(async kind => {
      const hp = window.__hpTest, card=window.__card;
      await hp.waitForWrites();
      await hp.setServerConfig(cfg => ({...cfg,settings:{...cfg.settings,filter_seeded:true,volumetric_view:false},
        spaces:[{id:'f1',title:'Layout acknowledgement',coordinate_version:1,view_box:[0,0,5,5],
          rooms:[],walls:[],wall_segments:[],partitions:[],openings:[]}],markers:[
          ...Object.keys(card.hass.devices).filter(id=>!['d_light1','d_temp'].includes(id))
            .map(id=>({id,binding:`device:${id}`,hidden:true})),
          ...['d_light1','d_temp'].map(id=>({id,space:'f1',binding:`device:${id}`,display:'icon',
            value_badge:{enabled:false}})),
        ]}));
      await hp.waitForWrites();
      await hp.setLayout({d_light1:{s:'f1',x:1.5,y:1.5},d_temp:{s:'f1',x:3,y:kind==='point'?3:1.5}});
    },kind);
    const card = page.locator('houseplan-card');
    await card.locator('[data-hp="mode-tab"][data-mode="devices"]').click();
    await page.evaluate(() => window.__hpTest.settled());
    await page.waitForFunction(() => !window.__card._modeTransitionBusy);
    await card.locator('[data-hp="zoom-fit"]').click();
    await page.waitForFunction(() => !window.__card._cameraTransition.active
      && window.__card._deviceContacts?.scene?.shapes.has('d_temp'));
    await page.evaluate(() => window.__hpTest.waitForWrites());
    await page.evaluate(() => {
      const c = window.__card, original = c.hass.callWS;
      const proof = window.__ack902 = { writes: [], reads: [], original, holdPair: false };
      const writeGate = new Promise(resolve => { proof.releaseWrite = resolve; });
      const pairGate = new Promise(resolve => { proof.releasePair = resolve; });
      c.hass = { ...c.hass, callWS: async message => {
        if (['houseplan/layout/update','houseplan/layout/set'].includes(message.type)) {
          const row = { message: structuredClone(message), accepted: false };
          row.message.pos ??= structuredClone(message.layout?.d_light1);
          proof.writes.push(row);
          if (proof.writes.length === 1) await writeGate;
          const response = await original(message);
          row.response = structuredClone(response); row.accepted = true;
          return response;
        }
        const response = await original(message);
        if (proof.holdPair && ['houseplan/config/get', 'houseplan/layout/get'].includes(message.type)) {
          proof.reads.push({ type: message.type, response: structuredClone(response) });
          await pairGate;
        }
        return response;
      } };
    });
    const target = await page.evaluate(kind=>{
      const c=window.__card,root=c.renderRoot,scene=c._deviceContacts.scene;
      const core=root.querySelector('[data-id="d_light1"] .device-core').getBoundingClientRect();
      const from={x:core.x+core.width/2,y:core.y+core.height/2};
      if(!root.elementFromPoint(from.x,from.y)?.closest('[data-id="d_light1"]'))
        throw Error('native #902 core is not the hit target');
      if(kind==='point')return {from,to:{x:from.x+75,y:from.y+35}};
      const a=scene.shapes.get('d_light1').marker,b=scene.shapes.get('d_temp').marker;
      const depth=Math.min(a.diameter,b.diameter)*13/80-(a.diameter+b.diameter)*.009375;
      const p=new DOMPoint(b.x+b.box.left+depth-a.box.right,b.y)
        .matrixTransform(root.querySelector('svg.plan-svg').getScreenCTM());
      return {from,to:{x:p.x,y:p.y}};
    },kind);
    await page.mouse.move(target.from.x,target.from.y);await page.mouse.down();
    await page.mouse.move(target.to.x,target.to.y,{steps:10});
    await page.waitForFunction(({kind}) => {
      const drag=window.__card._deviceDrag;
      return drag?.moved && (kind==='point' || drag.contact?.hint?.kind==='device');
    },{kind},{timeout:5000});
    await page.mouse.up();
    await page.waitForFunction(() => window.__ack902.writes.length === 1);
    check(`${kind}:${order}: expected native transport`,await page.evaluate(() => window.__ack902.writes[0].message.type),
      kind==='point'?'houseplan/layout/update':'houseplan/layout/set');
    check(`${order}: released real drag is pending without history`, await page.evaluate(() =>
      !window.__ack902.writes[0].accepted && !window.__card._devicePositionHistory.canUndo));

    if (order === 'settled-ack') {
      await page.evaluate(() => window.__ack902.releaseWrite());
      await page.evaluate(() => window.__hpTest.waitForWrites());
    }
    await page.evaluate(() => {
      window.__ack902.holdPair = true;
      window.dispatchEvent(new PageTransitionEvent('pagehide'));
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await page.waitForFunction(() => window.__ack902.reads.length >= 2);
    if (order !== 'settled-ack') check(`${order}: held pair is really older than sent position`,
      await page.evaluate(() => {
        const p = window.__ack902;
        return JSON.stringify(p.reads.find(row => row.type === 'houseplan/layout/get').response.layout.d_light1)
          !== JSON.stringify(p.writes[0].message.pos);
      }));
    if (order === 'ack-before-pair') {
      await page.evaluate(() => window.__ack902.releaseWrite());
      await page.evaluate(() => window.__hpTest.waitForWrites());
    }
    await page.evaluate(() => { window.__ack902.holdPair = false; window.__ack902.releasePair(); });
    if (order === 'pair-before-ack') {
      await page.evaluate(() => window.__hpTest.settled());
      check(`${order}: old read does not invent an ACK or Undo`, await page.evaluate(() =>
        !window.__ack902.writes[0].accepted && !window.__card._devicePositionHistory.canUndo));
      await page.evaluate(() => window.__ack902.releaseWrite());
    }
    await page.evaluate(() => window.__hpTest.waitForWrites());
    await page.waitForFunction(() => !window.__card._loading);
    // Let the ordinary 200ms server echo reconcile too: it must not erase Undo.
    await page.waitForTimeout(250);
    await card.locator('[data-hp="mode-tab"][data-mode="devices"]').click();
    await page.waitForFunction(() => !window.__card._modeTransitionBusy);
    const accepted = await page.evaluate(async () => {
      const c = window.__card, p = window.__ack902;
      const saved = await p.original({ type: 'houseplan/layout/get' });
      const pos = p.writes[0].message.pos, view = c._view;
      const node = c.renderRoot.querySelector('[data-hp="device"][data-id="d_light1"]');
      return { exact: JSON.stringify(c._layout.d_light1) === JSON.stringify(p.writes[0].message.pos)
          && JSON.stringify(saved.layout.d_light1) === JSON.stringify(p.writes[0].message.pos),
        painted: !!node && !!view
          && Math.abs(parseFloat(node.style.left) - (pos.x * 1000 - view.x) / view.w * 100) < .001
          && Math.abs(parseFloat(node.style.top) - (pos.y * 1000 - view.y) / view.h * 100) < .001,
        undo: c._devicePositionHistory.canUndo, count: p.writes.length };
    });
    check(`${order}: accepted canonical position is still shown`, accepted.exact);
    check(`${order}: painted marker matches accepted coordinates`, accepted.painted);
    check(`${order}: one drag is one accepted write`, accepted.count, 1);
    check(`${order}: accepted move remains undoable`, accepted.undo);
    // A broken baseline must report the missing history, not hang on disabled UI.
    if (accepted.undo) {
      await card.locator('[data-device-position-history="undo"]').click();
      await page.evaluate(() => window.__hpTest.waitForWrites());
      check(`${order}: native Undo restores exact start in one write`, await page.evaluate(async () => {
        const p = window.__ack902, saved = await p.original({ type: 'houseplan/layout/get' });
        const pos = saved.layout.d_light1;
        return p.writes.length === 2 && pos?.s === 'f1' && pos.x === 1.5 && pos.y === 1.5
          && JSON.stringify(window.__card._layout.d_light1) === JSON.stringify(saved.layout.d_light1);
      }));
      await page.keyboard.press('Control+Shift+Z');
      await page.evaluate(() => window.__hpTest.waitForWrites());
      check(`${order}: native Redo restores exact accepted end in one write`, await page.evaluate(async () => {
        const p = window.__ack902, saved = await p.original({ type: 'houseplan/layout/get' });
        return p.writes.length === 3 && JSON.stringify(saved.layout.d_light1) === JSON.stringify(p.writes[0].message.pos)
          && JSON.stringify(window.__card._layout.d_light1) === JSON.stringify(saved.layout.d_light1);
      }));
    }
  } finally { await finish(browser); }
}
