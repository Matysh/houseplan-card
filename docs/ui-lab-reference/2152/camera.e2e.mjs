// Run from the repository root against a local, built UI Lab.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(path.resolve('package.json'))('playwright');
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
let folder;
const url = process.env.HP_UI_LAB_URL || 'http://127.0.0.1:8891/';
assert(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname));
const launch = () => chromium.launchPersistentContext(folder, {
    headless: true, ...(fs.existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' }), viewport: { width: 980, height: 680 }, args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling']
});
const names = ['screen', 'main', 'card'];
const base = fs.readFileSync('demo/ui-lab/app.mjs', 'utf8');
const cardCode = `
  const panel=document.createElement('hui-view');panel.style.display='block';
  document.querySelector('#product').replaceChildren(panel);
  const card=document.createElement('houseplan-card');
  card.style.cssText='display:block;width:960px;height:640px';
  card.setConfig({type:'custom:houseplan-card',language:'ru',view:'MODE'});
  card.hass=mock.hass;panel.append(card);mock.attach(card);
  await card.updateComplete;
`;
const fixture = await (await fetch(new URL('/fixture.json', url))).json();
const appCard = base.slice(0, base.indexOf('  const panel = document.createElement')) + cardCode + base.slice(base.indexOf('  window.__lab ='));
const before = new Map();
const initial = new Map();
const modes = ['iso', 'flat'];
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
    }, mode, { timeout: 35000 });
    await page.waitForTimeout(650);
};
async function run(ctx, kind, mode, restart) {
    const key = kind + '-' + mode;
    const f = structuredClone(fixture), cfg = f.config;
    cfg.settings = {
        ...cfg.settings, volumetric_view: mode === 'iso', external_screens: {
            version: 3, next_id: 2, screens: [{
                    id: 1, space: cfg.spaces[0].id, idle: 0, cycle: 0, lock_camera: false, default_view: { view: mode, rotation: 90, zoom: 1.35, summary: 'hide', center_summary: false, font_scale: null, icon_scale: null }, space_views: {}
                }]
        }
    };
    const page = await ctx.newPage();
    page.setDefaultTimeout(75000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message.slice(0, 120)));
    try {
        await page.route('**/fixture.json', r => r.fulfill({ json: f }));
        if (kind === 'card')
            await page.route('**/app.mjs', r => r.fulfill({ contentType: 'text/javascript', body: appCard.replace("'MODE'", "'" + mode + "'") }));
        await page.goto(url + (kind === 'screen' ? '?hpprofile=1' : ''), { waitUntil: 'domcontentloaded' });
        await ready(page, mode);
        let first = await get(page);
        if (kind === 'screen' && first.profile !== 1)
            throw Error('missing profile');
        if (restart) {
            compare(key, before.get(key), first, 'restart');
            if (kind !== 'screen')
                return;
            await page.evaluate(() => window.__lab.card._fitAll());
            await page.waitForTimeout(1100);
            compare(key, initial.get(key), await get(page), 'profile-fit');
            await page.reload({ waitUntil: 'domcontentloaded' });
            await ready(page, mode);
            compare(key, initial.get(key), await get(page), 'reload-after-fit');
            return;
        }
        assert.equal(first.profile, kind === 'screen' ? 1 : null);
        // The initial 3D preset has no free-camera pose until navigation.
        if (kind === 'screen') {
            assert.equal(first.rotation, 90);
            assert.equal(first.cam[0], 1.35);
        }
        assert(!first.locked);
        initial.set(key, first);
        const d = names.indexOf(kind) + 1;
        if (mode === 'flat') {
            const rect = await page.evaluate(() => {
                const c = window.__lab.card;
                c._stepZoom(1);
                return c._stageEl.getBoundingClientRect().toJSON();
            });
            await page.waitForTimeout(580);
            const x = rect.x + rect.width * .42, y = rect.y + rect.height * .42;
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + d * 27, y - 36, { steps: 5 });
            await page.mouse.up();
        }
        else
            await page.evaluate(d => {
                const h = window.__lab.card._navigation3d;
                h.navigate('orbit', 42 * d, -18);
                h.releaseOrbit(performance.now());
                h.navigate('pan', 30 * d, 20);
                h.settleGesture();
                h.navigate('dolly', 2, 0, .4, .6);
            }, d);
        await page.waitForTimeout(mode === 'flat' ? 580 : 1550);
        const moved = await get(page);
        console.log(key, 'moved', JSON.stringify(moved));
        assert.notDeepEqual(moved.cam, first.cam, key + ' navigation had no effect');
        if (mode === 'flat') {
            assert.notEqual(moved.cam[0], first.cam[0]);
            assert.notDeepEqual(moved.cam.slice(1), first.cam.slice(1));
        }
        else {
            assert.equal(moved.cam.length, 10);
            assert(moved.cam.every(Number.isFinite));
            assert(moved.stored);
        }
        before.set(key, moved);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await ready(page, mode);
        const again = await get(page);
        compare(key, moved, again, 'reload');
        assert.deepEqual(errors, []);
    }
    catch (e) {
        console.error(key, errors);
        throw e;
    }
    finally {
        await page.close();
    }
}
for (const mode of modes) {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hp-camera-e2e-'));
    try {
        for (const restart of [false, true]) {
            const ctx = await launch();
            try {
                for (const kind of names)
                    await run(ctx, kind, mode, restart);
            }
            finally {
                await ctx.close();
            }
        }
    }
    finally {
        fs.rmSync(folder, { recursive: true, force: true, maxRetries: 4 });
    }
}
