// Run from the repository root against a local, built UI Lab.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(path.resolve('package.json'))('playwright');
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hp-profile-e2e-'));
const url = process.env.HP_UI_LAB_URL || 'http://127.0.0.1:8891/';
assert(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname));
const launch = () => chromium.launchPersistentContext(folder, {
    headless: true, ...(fs.existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' }), viewport: { width: 980, height: 680 }, args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling']
});
const fixture = await (await fetch(new URL('/fixture.json', url))).json();
function compare(key, expected, actual, action) {
    for (const field of ['space', 'projection', 'profile', 'rotation'])
        assert.equal(actual[field], expected[field], key + ' ' + action + ' ' + field);
    assert.equal(actual.cam.length, expected.cam.length);
    assert(actual.cam.every((n, i) => Math.abs(n - expected.cam[i]) < 0.0001), key + ' ' + action + ' ' + JSON.stringify([expected.cam, actual.cam]));
    console.log('PASS', key, action, JSON.stringify(actual.cam));
}
const get = async (page) => page.evaluate(() => {
    const c = window.__lab.card, v = c._view ?? c._cameraView(c._baseVb()), p = c._plan3dHost?.freeCameraPose;
    const r = a => a.map(x => +x.toFixed(5));
    return {
        space: c._space, projection: c._renderProjection, scope: c._cardViewport.addressed, profile: c._externalScreen.profile ?? null, locked: !!c._cameraLocked, rotation: c._rotation, cam: p ? r([...p.position, ...p.focus, p.yaw, p.elevation, p.lens[0], p.lens[5]]) : r([c._zoom, v.x + v.w / 2, v.y + v.h / 2]), stored: !!c._savedCardViewport()
    };
});
const ready = async (page, mode) => {
    await page.waitForFunction(mode => {
        const c = window.__lab?.card;
        return c?._loadOk && !c._booting && !c._modeTransitionBusy && c._renderProjection === mode && c._stageEl?.clientHeight > 1 && !c._floorPreparation?.pending && (mode === 'flat' || c._plan3dHost?.canvas.hasAttribute('data-hp-plan-3d-ready'));
    }, mode, { timeout: 90000 });
    await page.waitForTimeout(650);
};
const ctx = await launch();
const p = await ctx.newPage();
p.on('pageerror', e => console.log('error', e.message.slice(0, 150)));
p.setDefaultTimeout(50000);
const f = structuredClone(fixture), cfg = f.config;
const row = {
    id: 1, space: cfg.spaces[0].id, idle: 0, cycle: 0, lock_camera: false, default_view: { view: 'flat', rotation: 90, zoom: 1.35, summary: 'hide', center_summary: false, font_scale: null, icon_scale: null }, space_views: {}
};
cfg.settings = {
    ...cfg.settings, volumetric_view: false, external_screens: { version: 3, next_id: 3, screens: [row, { ...row, id: 2 }] }
};
await p.route('**/fixture.json', r => r.fulfill({ json: f }));
await p.route('**/mock-ha.mjs', r => r.fulfill({
    contentType: 'text/javascript', body: fs.readFileSync('demo/ui-lab/mock-ha.mjs', 'utf8').replace('saved?.config || fixture.config', 'fixture.config')
}));
const open = async (id = 1) => {
    await p.goto(url + '?hpprofile=' + id, { waitUntil: 'domcontentloaded' });
    await ready(p, 'flat');
    const snapshot = await get(p);
    assert.equal(snapshot.profile, id);
    return snapshot;
};
const move = async () => {
    await p.evaluate(() => window.__lab.card._stepZoom(1));
    await p.waitForTimeout(600);
    return get(p);
};
try {
    const base = await open();
    const chosen = await move();
    assert(chosen.stored);
    assert.notDeepEqual(base.cam, chosen.cam);
    compare('profile', { ...base, profile: 2 }, await open(2), 'separate-id');
    compare('profile', chosen, await open(), 'return');
    await p.evaluate(() => window.__lab.card._toggleDoubleFit());
    await p.waitForTimeout(900);
    compare('profile', base, await get(p), 'double-tap');
    compare('profile', base, await open(), 'double-tap-reload');
    await move();
    row.default_view.zoom = 1.6;
    row.default_view.rotation = 180;
    const updated = await open();
    assert.equal(updated.cam[0], 1.6);
    assert.equal(updated.rotation, 180);
    assert(!updated.stored);
    console.log('PASS profile changed-defaults');
    await move();
    row.lock_camera = true;
    const locked = await open();
    assert(locked.locked && !locked.stored);
    compare('profile', updated, locked, 'locked');
    row.lock_camera = false;
    compare('profile', updated, await open(), 'unlocked');
    await move();
    row.space = null;
    row.cycle = 20;
    const cycle = await open();
    assert(await p.evaluate(() => window.__lab.card._effectiveCycle > 0));
    assert(!cycle.stored);
    const during = await move();
    assert(!during.stored);
    compare('profile', cycle, await open(), 'carousel');
    row.cycle = 0;
    row.idle = 25;
    const idleBase = await open();
    const recent = await move();
    assert(recent.stored);
    const deadline = () => p.evaluate(() => window.__lab.card._cyclePausedUntil);
    const until = await deadline();
    await p.waitForTimeout(1200);
    compare('profile', recent, await open(), 'idle-reload');
    assert(Math.abs(await deadline() - until) < 100, 'idle deadline changed on reload');
    await p.waitForTimeout(Math.max(0, until - Date.now()) + 1500);
    compare('profile', idleBase, await get(p), 'idle-expired');
    row.idle = 4;
    await open();
    assert((await move()).stored);
    await p.goto('about:blank');
    await p.waitForTimeout(4350);
    compare('profile', idleBase, await open(), 'expired-while-away');
    row.idle = 0;
    await open();
    assert((await move()).stored);
    row.default_view.center_summary = true;
    assert(!(await open()).stored);
    console.log('PASS profile changed-centering');
}
finally {
    await ctx.close();
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 4 });
}
