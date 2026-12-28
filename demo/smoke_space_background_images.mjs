/** #1745: browser contract for screen backgrounds; storage transport is synthetic. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { expect } from 'playwright/test';
import { finish, launch } from './serve.mjs';

const { PNG } = createRequire(import.meta.url)('playwright-core/lib/utilsBundle');
const width = 200, height = 100;
const pngColors = [[22,160,91], [224,28,139], [241,107,9], [32,73,230], [248,193,23]];
const svgColors = [[105,64,200], [19,184,184], [233,62,54], [238,180,69], [51,100,213]];
const region = (x, y) => x < 40 ? 1 : x >= 160 ? 2 : y < 20 ? 3 : y >= 80 ? 4 : 0;
const raster = new PNG({ width, height });
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) raster.data.set([...pngColors[region(x, y)], 255], (y * width + x) * 4);
}
const rect = (x, y, w, h, color) =>
  '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="rgb('+color.join(',')+')" />';
const svg = shapes => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">'+shapes+'</svg>');
const vector = svg([
  rect(0,0,200,100,svgColors[0]), rect(0,0,40,100,svgColors[1]), rect(160,0,40,100,svgColors[2]),
  rect(40,0,120,20,svgColors[3]), rect(40,80,120,20,svgColors[4]),
].join(''));
const fixture = (name, buffer) => {
  const mimeType = name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/svg+xml';
  const asset_id = createHash('sha256').update(buffer).digest('hex');
  // The actual HA transport only accepts the captured multipart payload and
  // returns a content-addressed protected URL. Never return inline SVG.
  const url = '/api/houseplan/content/assets/_/'+asset_id+'.'+name.split('.').at(-1);
  return { file: { name, mimeType, buffer }, row: { asset_id, name, mime: mimeType, width, height, bytes: buffer.length, url }, signed: url+'?authSig=smoke-1745' };
};
const all = fixture('all.png', PNG.sync.write(raster));
const day = fixture('day.svg', vector);
const dusk = fixture('dusk.svg', svg(rect(0,0,200,100,[56,24,90])));
const night = fixture('night.svg', svg(rect(0,0,200,100,[16,31,78])));
const dawn = fixture('dawn.svg', svg(rect(0,0,200,100,[112,73,43])));
const second = fixture('garden.svg', svg(rect(0,0,200,100,[13,171,140])));
// Two lossless 20 × 10 WebP frames, 320 ms each, looping red/green.
const movingWebp = fixture('moving.webp', Buffer.from(
  'UklGRogAAABXRUJQVlA4WAoAAAACAAAAEwAACQAAQU5JTQYAAAAAAAAAAABBTk1GKgAAAAAAAAAAABMAAAkAAEABAAJWUDhMEQAAAC8TQAIAB1CQ6jek/4GI6H8AAEFOTUYqAAAAAAAAAAAAEwAACQAAQAEAAFZQOEwRAAAALxNAAgAHUORCtKf/gYjofwAA',
  'base64',
));
const movingSvg = fixture('moving.svg', svg(
  '<rect width="200" height="100" fill="#fa2021"><animate attributeName="fill" values="#fa2021;#10c83d" dur="0.64s" calcMode="discrete" repeatCount="indefinite" /></rect>',
));
const files = [all, day, dusk, night, dawn, second, movingWebp, movingSvg];
const phases = { day: { azimuth: 180, elevation: 42, rising: false },
  dusk: { azimuth: 265, elevation: -2, rising: false }, night: { azimuth: 0, elevation: -12, rising: false },
  dawn: { azimuth: 95, elevation: -2, rising: true } };

const { page, browser } = await launch({ width: 1280, height: 900 }, 1,
  ['--enable-unsafe-swiftshader'], { timezoneId: 'UTC', reducedMotion: 'reduce' });
page.setDefaultTimeout(11000);
const card = page.locator('#host > houseplan-card');
const staticCard = page.locator('houseplan-space-card[data-probe="1745"]');
const stage = card.locator('.stage.mode-view');
const back = (surface = stage) => surface.locator('.hp-space-background-image');
const dia = card.locator('hp-dialog[data-kind="space"][settings-layout]');
const mode = dia.locator('select[name="space-bg-mode"]');
const confirm = dia.locator('[data-hp="dialog-confirm"]');
const tick = () => page.evaluate(() => window.__hpTest.settled());
const transport = () => page.evaluate(() => {
  const p = window.__backgroundProbe;
  return { writes: p.writes, attempt: p.attempt, deletes: p.deletes, resolved: p.resolved };
});
const wire = (id = 'f1') => page.evaluate(id => window.__backgroundProbe.saved(id), id);
const switchSpace = id => page.evaluate(id => window.__hpTest.switchSpace(id), id);
const setSun = sun => page.evaluate(sun => window.__backgroundProbe.setSun(sun), sun);
const setLighting = (bgMode, moon) => page.evaluate(({ bgMode, moon }) => window.__hpTest.setServerConfig(cfg => {
  Object.assign(cfg.spaces.find(s => s.id === 'f1').settings, { bg_mode:bgMode, moon });
}), { bgMode, moon });
const useFile = (slot, file) => dia.locator('[data-hp="image-upload"][data-kind="space-background"][data-slot="'+slot+'"]').setInputFiles(file.file);
const removeFile = slot => dia.locator('[data-action="background-image-remove"][data-value="'+slot+'"]').click();
const show = async (file, surface = stage) => {
  await expect(back(surface)).toHaveAttribute('data-background-asset', file.row.asset_id);
  await expect(back(surface)).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => back(surface).evaluate(img => img.complete && img.naturalWidth > 0),
    { message: 'the signed image painted' }).toBe(true);
};
const open = async id => {
  await page.evaluate(id => window.__hpTest.openSpaceDialog('edit', id).then(() => null), id);
  await dia.locator('[data-section-target="background"]').click();
  await expect(mode).toBeVisible();
};
const save = async () => {
  await confirm.click();
  await expect(dia).toHaveCount(0, { timeout: 11000 });
  await page.evaluate(() => window.__hpTest.waitForWrites());
};
const cancel = async () => {
  await dia.locator('.hpf-footer [data-hp="dialog-cancel"]').click();
  await card.locator('hp-confirm hp-dialog [data-hp="dialog-confirm"]').click();
  await expect(dia).toHaveCount(0);
};

async function assertCover(file, colors) {
  for (const viewport of [{ width: 1420, height: 410 }, { width: 390, height: 830 }]) {
    await page.setViewportSize(viewport);
    await tick();
    await show(file);
    const geometry = await back().evaluate(img => {
      const style = getComputedStyle(img), a = img.getBoundingClientRect();
      const b = img.closest('.stage').getBoundingClientRect();
      return { fit: style.objectFit, pos: style.objectPosition, passive: style.pointerEvents,
        equalStage: [a.top - b.top, a.left - b.left, a.width - b.width, a.height - b.height]
          .every(delta => Math.abs(delta) <= 1), ratio: b.width / b.height };
    });
    assert.deepEqual({ ...geometry, ratio: 0 }, { fit: 'cover', pos: '50% 50%', passive: 'none', equalStage: true, ratio: 0 });
    const wide = viewport.width > 1000;
    assert.ok(wide ? geometry.ratio > 3.5 : geometry.ratio < 0.75, 'opposite physical crops: '+JSON.stringify(geometry));
    const image = PNG.sync.read(await stage.screenshot({ animations: 'disabled', scale: 'css' }));
    for (const [fx, fy, expected] of [[.035,.035,wide?colors[1]:colors[3]], [.965,.035,wide?colors[2]:colors[3]],
      [.035,.965,wide?colors[1]:colors[4]], [.965,.965,wide?colors[2]:colors[4]]]) {
      const at = (Math.floor(fy*image.height) * image.width + Math.floor(fx*image.width)) * 4;
      const color = [...image.data.subarray(at, at+3)];
      assert.ok(color.every((v,i) => Math.abs(v-expected[i]) <= 3), 'paint crop '+file.file.name+' '+viewport.width+' '+[fx,fy]+': expected '+expected+', got '+color);
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await tick();
}

const requests = [];
const gates = new Map();
const requestCount = file => requests.filter(url => url === file.signed).length;
const hold = file => {
  let release;
  gates.set(file, new Promise(resolve => { release = resolve; }));
  return () => { gates.delete(file); release(); };
};

async function seeBothFrames(file) {
  await show(file);
  const box = await stage.boundingBox();
  assert.ok(box);
  const seen = new Set();
  await expect.poll(async () => {
    const frame = PNG.sync.read(await page.screenshot({ clip:{x:box.x+25,y:box.y+55,width:2,height:2} }));
    const color = [...frame.data.subarray(0, 3)].join(',');
    if (color === '250,32,33' || color === '16,200,61') seen.add(color);
    return seen.size;
  }, { message:'both painted frames of '+file.file.name, timeout:3500, intervals:[73,79,97] }).toBe(2);
}
try {
  await page.addStyleTag({ content: '#host{width:min(100%,1440px);padding:0;margin:0 auto}' });
  await page.route('**/api/houseplan/content/assets/_/**', async route => {
    const request = new URL(route.request().url());
    requests.push(request.pathname + request.search);
    const file = files.find(item => item.signed === request.pathname + request.search);
    await gates.get(file);
    return file ? route.fulfill({ headers:{'cache-control':'no-store'}, contentType: file.file.mimeType,
      body: file.file.buffer }) : route.fulfill({ status: 401 });
  });
  await page.evaluate(async files => {
    const rows = files.map(file => file.row);
    const card = window.__card, base = card.hass;
    const stored = new Map(), probe = { writes:0, attempt:[], deletes:[], resolved:[], fail:null };
    window.__backgroundProbe = probe;
    const endpoints = {...base, callWS: async message => {
      if (message.type === 'houseplan/config/get') return { ...(await base.callWS(message)), decor_assets_api:1 };
      if (message.type === 'houseplan/config/set') probe.writes++;
      if (message.type === 'houseplan/assets/list') return { assets:[...stored.values()] };
      if (message.type === 'houseplan/assets/delete') probe.deletes.push(message.asset_id);
      if (message.type === 'houseplan/assets/resolve') {
        probe.resolved.push([...message.asset_ids]);
        return { assets:message.asset_ids.flatMap(id=>stored.has(id)?[stored.get(id)]:[]), missing:message.asset_ids.filter(id=>!stored.has(id)) };
      }
      if (message.type === 'houseplan/content/sign') {
        return { urls:Object.fromEntries(message.paths.map(path=>[
          path,[...stored.values()].some(asset=>asset.url===path)?path+'?authSig=smoke-1745':path,
        ])) };
      }
      return base.callWS(message);
    }, fetchWithAuth: async (path, init) => {
      if (path !== '/api/houseplan/assets/upload?purpose=background') return base.fetchWithAuth(path, init);
      const file = init?.body.get('file'), row = rows.find(candidate=>candidate.name===file?.name);
      const actual = file && btoa(String.fromCharCode(...new Uint8Array(await file.arrayBuffer())));
      if (init.method!=='POST' || !row || row.mime!==file.type || row.bytes!==file.size
        || actual!==files.find(candidate=>candidate.row===row)?.base64) {
        return Response.json({ error:'invalid_payload' },{status:400});
      }
      if (probe.fail === file.name) {
        probe.fail = null; probe.attempt.push([file.name,'rejected']);
        return Response.json({error:'invalid_image'},{status:400});
      }
      const reused = stored.has(row.asset_id);
      probe.attempt.push([file.name,reused?'reused':'uploaded']);
      stored.set(row.asset_id,row);
      return Response.json({asset:row,reused});
    }};
    probe.saved = async id => (await base.callWS({type:'houseplan/config/get'}))
      .config.spaces.find(s => s.id===id).settings.background_images;
    probe.setSun = sun => {
      const states = {...card.hass.states};
      if (sun) states['sun.sun'] = {entity_id:'sun.sun',state:sun.elevation>0?'above_horizon':'below_horizon',attributes:sun};
      else delete states['sun.sun'];
      card.hass = {...card.hass,states};
      const sc = document.querySelector('[data-probe="1745"]');
      if (sc) sc.hass = {...sc.hass,states};
    };
    probe.mountStatic = async () => {
      await customElements.whenDefined('houseplan-space-card');
      const sc = document.createElement('houseplan-space-card');
      sc.dataset.probe = '1745';
      sc.style.cssText = 'display:block;width:380px;position:fixed;left:0;top:0;z-index:90';
      sc.setConfig({type:'custom:houseplan-space-card',space:'f1'});
      sc.hass = {...endpoints,states:card.hass.states,user:{id:'background-viewer',is_admin:false},
        connection:{ connected:true,subscribeEvents:async()=>()=>{},subscribeMessage:async()=>()=>{} },
        callWS:async message => {
          const result = await endpoints.callWS(message);
          return message.type==='houseplan/config/get' ? {...result,can_write:false} : result;
        }};
      document.body.append(sc);
    };
    card.hass = endpoints;
    await window.__hpTest.setServerConfig(cfg => {
      Object.assign(cfg.settings, { bg_mode:'static', bg_color:'#233847', moon:false, volumetric_view:false });
      for (const space of cfg.spaces) space.settings = { ...space.settings, show_borders:true, bg_mode:'static' };
    });
  }, files.map(file => ({ row:file.row, base64:file.file.buffer.toString('base64') })));
  await setSun(phases.day);
  await open('f1');
  await expect(mode).toHaveValue('static');
  await mode.selectOption('single');
  await useFile('all', all);
  await expect(dia.locator('.hpf-background-thumb img')).toHaveAttribute('src', /^blob:/);
  assert.deepEqual((await transport()).attempt, []);
  await save();
  assert.deepEqual(await wire(), { mode:'single', all:all.row.asset_id });
  for (const phase of Object.values(phases)) {
    await setSun(phase);
    await show(all);
  }
  await assertCover(all, pngColors);
  console.log('AC1: raster cover measured at desktop/mobile; AC2: one image in all four HA phases');

  await open('f1');
  const beforeCancel = await transport();
  await useFile('all', second);
  await expect(dia.locator('.hpf-background-thumb img')).toHaveAttribute('src', /^blob:/);
  await cancel();
  await show(all);
  const afterCancel = await transport();
  assert.equal(afterCancel.writes, beforeCancel.writes);
  assert.deepEqual(afterCancel.attempt, beforeCancel.attempt);

  await open('f1');
  await mode.selectOption('phases');
  for (const file of [day,dusk,night,dawn]) await useFile(file.file.name.split('.')[0], file);
  await page.evaluate(() => { window.__backgroundProbe.fail = 'night.svg'; });
  await confirm.click();
  await expect(card.getByText(/Could not upload the image:/)).toBeVisible();
  await expect(confirm).toBeEnabled();
  assert.deepEqual(await wire(), { mode:'single', all:all.row.asset_id });
  assert.deepEqual((await transport()).attempt.slice(-4), [['dawn.svg','uploaded'],['day.svg','uploaded'],['dusk.svg','uploaded'],['night.svg','rejected']]);
  await save();
  assert.deepEqual((await transport()).attempt.slice(-4), [['dawn.svg','reused'],['day.svg','reused'],['dusk.svg','reused'],['night.svg','uploaded']]);
  const slots = { all:all.row.asset_id, day:day.row.asset_id, dusk:dusk.row.asset_id,
    night:night.row.asset_id, dawn:dawn.row.asset_id };
  assert.deepEqual(await wire(), { mode:'phases', ...slots });
  for (const file of [day,dusk,night,dawn]) {
    await setSun(phases[file.file.name.split('.')[0]]);
    await show(file);
    await expect(stage.locator('.hp-day-cycle-bg')).toHaveCount(0);
    await expect(stage.locator('.hp-moon')).toHaveCount(0);
  }
  await setSun(phases.day);
  await assertCover(day, svgColors);
  console.log('AC1: SVG viewBox cover measured at desktop/mobile; AC2: each HA phase; AC4: cancel and partial failure/retry');

  await page.evaluate(() => window.__backgroundProbe.mountStatic());
  const staticStage = staticCard.locator('.hp-static-stage');
  await show(day, staticStage);
  assert.equal(await staticStage.evaluate(el =>
    getComputedStyle(el.querySelector('.hp-static-plan-svg')).zIndex === '1' &&
    getComputedStyle(el.querySelector('.hp-space-background-image')).pointerEvents === 'none'), true);

  await page.clock.install({ time:new Date('2026-10-21T17:59:18Z') });
  await setSun(null);
  await show(day);
  await show(day, staticStage);
  // No HA update after the boundary, only scheduled browser timers.
  await page.clock.fastForward(73_000);
  await show(dusk);
  await show(dusk, staticStage);
  await setSun(phases.day);
  await show(day); await show(day, staticStage);

  // A retained static frame cannot carry its protected background to a new
  // HA account while that account's authoritative config is still pending.
  await staticCard.evaluate((sc, nextAssetId) => {
    const old = sc.hass;
    const foreign = { sign: [], configRequested: false, release: undefined };
    const blocked = new Promise(resolve => { foreign.release = resolve; });
    window.__backgroundProbe.foreign = foreign;
    sc.hass = { ...old, user: { id: 'foreign-viewer', is_admin: false },
      connection: { connected: true, subscribeEvents: async () => () => {}, subscribeMessage: async () => () => {} },
      callWS: async message => {
        if (message.type === 'houseplan/content/sign') foreign.sign.push(...message.paths);
        if (message.type !== 'houseplan/config/get') return old.callWS(message);
        foreign.configRequested = true;
        await blocked;
        const reply = await old.callWS(message);
        const config = structuredClone(reply.config);
        config.spaces.find(s => s.id === 'f1').settings.background_images = { mode: 'single', all: nextAssetId };
        return { ...reply, config };
      },
    };
  }, night.row.asset_id);
  await page.clock.runFor(200);
  assert.equal(await page.evaluate(() => window.__backgroundProbe.foreign.configRequested), true);
  await expect(staticStage.locator('.hp-space-background-image')).toHaveCount(0);
  assert.deepEqual(await page.evaluate(() => window.__backgroundProbe.foreign.sign
    .filter(path => path.includes('/content/assets/'))), []);
  await page.evaluate(() => window.__backgroundProbe.foreign.release());
  await page.clock.runFor(200);
  await show(night, staticStage);
  await show(day);
  await staticCard.evaluate(el => el.remove());
  console.log('AC2: both cards follow the no-sun clock; AC3: read-only static layer respects HA account changes');

  await page.evaluate(() => {
    const c = window.__card;
    c.hass = { ...c.hass, config:{ ...c.hass.config, latitude:55.75, longitude:37.62 } };
  });
  await setLighting('daynight', true);
  await setSun(phases.dusk);
  await show(dusk);
  const environment = stage.locator('.hp-day-cycle-env');
  await expect(environment.locator('.hp-moon.on')).toBeVisible();
  assert.equal(await environment.evaluate(el => {
    const img = el.querySelector('.hp-space-background-image'), base = el.querySelector('[data-day-cycle-layer].active'),
      glow = el.querySelector('div.active:not([data-day-cycle-layer]) .hp-day-cycle-sun'),
      moon = el.querySelector('.hp-moon'), plan = el.parentElement.querySelector('.zoomwrap');
    const precedes = (a,b) => !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    return !base && !glow && precedes(img,moon) && precedes(moon,plan)
      && getComputedStyle(el).zIndex==='0' && getComputedStyle(plan).zIndex==='1';
  }), true, 'uploaded image replaces the automatic sky; Moon and plan remain separate');
  await setLighting('static', false);
  await setSun(phases.day);
  await show(day);

  await page.evaluate(() => window.__hpTest.setVolumetricView(true));
  await expect(stage.locator('canvas[data-hp-plan-3d-ready]')).toBeVisible();
  await show(day);
  const beforeZoom = await back().boundingBox();
  const zoom = () => page.evaluate(() => window.__card._plan3dHost?.viewport.painted?.camera.position.toArray());
  const startingZoom = await zoom();
  assert.ok(startingZoom?.length === 3);
  await stage.hover({ position:{x:50,y:60} });
  await page.mouse.wheel(0,-510);
  await tick();
  await expect.poll(zoom, { message:'wheel reaches the plan through the background layer' }).not.toEqual(startingZoom);
  assert.deepEqual(await back().boundingBox(), beforeZoom);
  assert.equal(await stage.evaluate(el => {
    const img = el.querySelector('.hp-space-background-image'), plan = el.querySelector('.zoomwrap');
    return img.parentNode===el && !!(img.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING)
      && getComputedStyle(plan).zIndex==='1' && getComputedStyle(img).pointerEvents==='none';
  }), true);
  await page.evaluate(() => window.__hpTest.setMode('plan'));
  await expect(card.locator('.stage.mode-plan')).toBeVisible();
  await expect(card.locator('.hp-space-background-image')).toHaveCount(0);
  await page.evaluate(() => window.__hpTest.setMode('view'));
  await show(day);
  console.log('AC3: actual WebGL viewport, stationary background on zoom and no image in the editor');

  await switchSpace('garden');
  await expect(back()).toHaveCount(0);
  await open('garden');
  await mode.selectOption('single');
  await useFile('all', second);
  await save();
  await show(second);
  await switchSpace('f1');
  await show(day);
  await open('f1');
  await mode.selectOption('single');
  await expect(dia.locator('[data-settings-section="background"]')).toContainText(all.file.name);
  await save();
  assert.deepEqual(await wire(), { mode:'single', ...slots });
  await show(all);
  await open('f1');
  await useFile('all', second);
  await save();
  await show(second);
  await open('f1');
  await removeFile('all');
  await save();
  await expect(back()).toHaveCount(0);
  assert.equal(await stage.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(35, 56, 71)');
  assert.deepEqual(await wire(), { mode:'single',day:slots.day,dusk:slots.dusk,night:slots.night,dawn:slots.dawn });
  await open('f1');
  await mode.selectOption('phases');
  await removeFile('night');
  await save();
  await setSun(phases.night);
  await expect(back()).toHaveCount(0);
  await expect(stage.locator('[data-day-cycle-layer].active')).toHaveCount(1);
  await setSun(phases.day);
  await show(day);
  await switchSpace('garden');
  await show(second);
  assert.deepEqual(await wire('garden'), { mode:'single', all:second.row.asset_id });
  assert.deepEqual((await transport()).deletes, []);
  assert.ok(requests.length >= 5 && requests.every(url=>url.endsWith('?authSig=smoke-1745')));
  console.log('AC2: empty phase uses base, not another slot; AC3–4: different space, mode round-trip, successful replacement and detach without deleting a shared asset');
  // Delay the first response to observe the base and the real CSS fade.
  // The earlier clock checks use reduced motion, so enable animations here.
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await card.evaluate(c => {
    window.__backgroundProbe.arrivals = [];
    c.renderRoot.addEventListener('animationstart', event => {
      if (event.animationName === 'hp-space-background-arrive') {
        window.__backgroundProbe.arrivals.push(event.target.dataset.backgroundAsset);
      }
    });
  });
  const arrivals = () => page.evaluate(() => window.__backgroundProbe.arrivals);
  const releaseWebp = hold(movingWebp);
  await open('garden');
  await mode.selectOption('phases');
  await useFile('day', movingWebp);
  await useFile('dusk', movingSvg);
  await save();
  await expect.poll(() => requestCount(movingWebp)).toBe(1);
  await expect(back()).toHaveCount(0);
  assert.equal(await stage.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(35, 56, 71)');
  assert.deepEqual(await arrivals(), []);
  releaseWebp();
  await expect.poll(arrivals).toEqual([movingWebp.row.asset_id]);
  await seeBothFrames(movingWebp);

  await switchSpace('f1');
  await show(day);
  await switchSpace('garden');
  await show(movingWebp);
  await expect(back()).not.toHaveAttribute('data-background-arriving');
  assert.equal(requestCount(movingWebp), 1);

  const releaseSvg = hold(movingSvg);
  await setSun(phases.dusk);
  await expect.poll(() => requestCount(movingSvg)).toBe(1);
  await expect(back()).toHaveCount(0);
  await setSun(phases.day);
  await show(movingWebp);
  const svgDownload = page.waitForResponse(response => response.url().endsWith(movingSvg.signed));
  releaseSvg();
  await (await svgDownload).finished();
  await tick();
  await show(movingWebp);
  await setSun(phases.dusk);
  await seeBothFrames(movingSvg);
  await setSun(phases.day);
  await show(movingWebp);
  await setSun(phases.dusk);
  await show(movingSvg);
  await expect(back()).not.toHaveAttribute('data-background-arriving');
  assert.equal(requestCount(movingSvg), 1);
  assert.equal(requestCount(movingWebp), 1);
  console.log('1766: decoded cold fade, both animations in 3D, stale phase and warm floor/phase reuse');

  await page.evaluate(() => window.__hpTest.setVolumetricView(false));
  await expect(stage.locator('canvas[data-hp-plan-3d-ready]')).toHaveCount(0);
  await seeBothFrames(movingSvg);
  await setSun(phases.day);
  await seeBothFrames(movingWebp);

  await switchSpace('f1');
  await show(day);
  const gallery = slot => dia.locator('[data-action="background-image-gallery"][data-value="'+slot+'"]');
  await open('f1');
  await gallery('day').click();
  await expect(dia.getByRole('group', {name:'Already uploaded'})).toBeVisible();
  await expect(confirm).toBeDisabled();
  await dia.locator('.hpf-footer [data-hp="dialog-cancel"]').click();
  await expect(dia).toHaveCount(0);
  await open('f1');
  const beforeReuse = await transport();
  await gallery('day').click();
  await dia.locator('[data-action="background-image-select"][data-value="'+movingWebp.row.asset_id+'"]').click();
  await save();
  await show(movingWebp);
  await expect(back()).not.toHaveAttribute('data-background-arriving');
  assert.equal((await wire()).day, movingWebp.row.asset_id);
  assert.deepEqual((await transport()).attempt, beforeReuse.attempt);

  await open('f1');
  await mode.selectOption('single');
  await gallery('all').click();
  await dia.locator('[data-action="background-image-select"][data-value="'+movingSvg.row.asset_id+'"]').click();
  await save();
  await seeBothFrames(movingSvg);
  assert.equal((await wire()).all, movingSvg.row.asset_id);
  assert.equal((await wire('garden')).dusk, movingSvg.row.asset_id);
  assert.deepEqual((await transport()).attempt, beforeReuse.attempt);
  console.log('1766: both animations in 2D, gallery browsing leaves the draft unchanged and selection reuses the saved ID');
  await finish(browser);
} catch (error) {
  await browser.close().catch(() => {});
  throw error;
}
