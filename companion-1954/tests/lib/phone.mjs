/**
 * The prepared flat on a phone (houseplan-card#1954): the same plan and the
 * same comparison as in actions.mjs, driven by fingers alone. Touches go
 * through Chromium's own input, so the page gets what a finger gives it:
 * pointer events of the kind `touch`, no hover, and a click only after a tap.
 * A press of a mouse anywhere in a test fails that test.
 */
import { devices } from '@playwright/test';
import { FLAT, installFlat } from './actions-flat.mjs';
import { expect, Plan, test as base } from './actions.mjs';
import { aligned, Camera, onPicture, stageBox } from './camera.mjs';
import { headerActionTarget } from './header-actions.mjs';
import { HP, hp } from './hooks.mjs';
import { pixel } from './house-journey.mjs';
import { currentSpace, openPlan, settle } from './plan.mjs';

export { expect };
/** Upright and lying on its side; `width` and `height` are what the browser leaves to the page. */
export const SIZES = { upright: { width: 390, height: 780 }, sideways: { width: 844, height: 390 } };
/** Longer than the product's own hold (600 ms). */
const HOLD = 850;

const { defaultBrowserType, viewport, screen, ...android } = devices['Pixel 7'];
export const PHONE = { ...android, viewport: SIZES.upright };
const { defaultBrowserType: engine, viewport: its, screen: whole, ...iphone } = devices['iPhone 14'];
/**
 * The engine of every browser on an iPhone. Playwright gives it real taps, but
 * neither two fingers nor a long press: those are checked in Chromium.
 */
export const IPHONE = { ...iphone, viewport: SIZES.upright, browserName: 'webkit', launchOptions: { args: [] } };

/** Fingers on the glass: `down` puts them there, `move` leads them, `up` lifts them all. */
class Fingers {
  constructor(page) { this.page = page; }
  async send(type, points) {
    this.session ??= await this.page.context().newCDPSession(this.page);
    await this.session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id: id + 1, radiusX: 6, radiusY: 6, force: 1 })) });
  }
  down(...points) { return this.send('touchStart', points); }
  /** From one set of places to another, a frame at a time. */
  async move(from, to, steps = 10) {
    for (let i = 1; i <= steps; i++) {
      await this.send('touchMove', from.map((p, n) => ({ x: p.x + (to[n].x - p.x) * i / steps, y: p.y + (to[n].y - p.y) * i / steps })));
      await this.page.waitForTimeout(16);
    }
  }
  up() { return this.send('touchEnd', []); }
}
const pair = (middle, distance) => [{ x: middle.x - distance / 2, y: middle.y }, { x: middle.x + distance / 2, y: middle.y }];

export class PhoneCamera extends Camera {
  get fingers() { return this.plan.fingers; }
  async click(at) { await this.plan.click(at); }
  /** One finger pulls the plan exactly as far as it goes. */
  async pan(vector, { at } = {}) {
    const p = at ?? await this.spot([0.5, 0.85]);
    const before = await this.still(), end = { x: p.x + vector.dx, y: p.y + vector.dy };
    await this.fingers.down(p);
    await this.fingers.move([p], [end]);
    this.shifted(before, await this.still(), vector, 'under the finger');
    await this.fingers.up();
    const after = await this.still();
    this.shifted(before, after, vector, 'after the finger is lifted');
    await aligned(this.host);
    return after;
  }
  shifted(before, after, { dx, dy }, name) {
    for (const [i, p] of after.marks.entries()) {
      expect(Math.abs(p.x - before.marks[i].x - dx), `${name}: across`).toBeLessThan(2.5);
      expect(Math.abs(p.y - before.marks[i].y - dy), `${name}: down`).toBeLessThan(2.5);
    }
    expect(after.scale, `${name}: the scale is the same`).toBeCloseTo(before.scale, 4);
  }
  async doubleTap(at) { await this.plan.tapAt(at); await this.page.waitForTimeout(90); await this.plan.tapAt(at); }
  /** Closer, aside and further in the middle of an edit; `at` and `pan` are free places of the plan, cm. The edit stays and nothing is stored. */
  async around({ pan, at }) {
    const [stored, held] = [await this.plan.read(), await this.held()];
    await this.pinch(90, 150, await this.pixel(at));
    if (pan) await this.pan({ dx: 40, dy: -25 }, { at: await this.pixel(pan) });
    await this.pinch(150, 100, await this.pixel(at));
    expect(await this.held(), 'the tool, the numbers and the dialogs are as before').toEqual(held);
    expect(await this.plan.read(), 'looking stores nothing').toEqual(stored);
  }
}

export class Phone extends Plan {
  constructor(page, testInfo, size) { super(page, testInfo); this.size = size; this.fingers = new Fingers(page); }
  get camera() { return new PhoneCamera(this); }
  prepare(options) { return installFlat(options); }

  async tapAt(p) {
    if (this.page.context().browser().browserType().name() !== 'chromium') return this.page.touchscreen.tap(p.x, p.y);
    await this.fingers.down(p); await this.page.waitForTimeout(40); await this.fingers.up();
  }
  async holdAt(p) { await this.fingers.down(p); await this.page.waitForTimeout(HOLD); await this.fingers.up(); }
  async click(at) { await this.tapAt(await pixel(this.host, at)); await this.page.waitForTimeout(120); }
  async dragPixels(from, to) {
    await this.fingers.down(from);
    await this.page.waitForTimeout(60);
    await this.fingers.move([from], [to]);
    await this.fingers.up();
  }
  async rest() { throw new Error('a finger does not hover'); }
  async key() { throw new Error('a phone has no such key'); }

  /** A command of the header, from its menu when the header has folded. */
  async header(selector) {
    const press = async () => (await headerActionTarget(this.host, selector, { tap: true })).tap();
    // on the first page of a run the header can be laid out anew under an open menu, which closes it
    try { await press(); } catch (error) {
      if (await this.host.locator(`${hp('header-actions-menu')}:not([inert])`).isVisible()) throw error;
      this.testInfo.annotations.push({ type: 'the header menu closed by itself', description: selector });
      await press();
    }
  }
  async enter(editor) {
    await this.header(HP.modeTab(editor));
    await expect(this.host.locator(HP.mode(editor))).toBeVisible();
    await settle(this.host);
  }
  async leave() {
    await this.host.locator(HP.editorClose).filter({ visible: true }).first().tap();
    await expect(this.host.locator(HP.mode('view'))).toBeVisible();
    await settle(this.host);
  }
  async floor(id) {
    await this.host.locator(hp('space-select')).locator(hp('select-trigger')).first().tap();
    await this.page.locator(hp('select-option', { id })).filter({ visible: true }).first().tap();
    await expect.poll(() => currentSpace(this.host)).toBe(id);
    await settle(this.host);
  }
  /** `show`: the part of the plan to work in, cm. It is brought closer in View, where two fingers touch nothing but the camera. */
  async open(editor, { show = null } = {}) {
    this.space = FLAT;
    this.host = await openPlan(this.page);
    if (await currentSpace(this.host) !== FLAT) await this.floor(FLAT);
    if (show) await this.show(show);
    if (editor) await this.enter(editor);
    return this.host;
  }
  async tool(...names) {
    for (const name of names) await this.host.locator(HP.tool(name)).filter({ visible: true }).first().tap();
    await settle(this.host);
  }
  async spread(at, from, to) { await this.fingers.down(...pair(at, from)); await this.fingers.move(pair(at, from), pair(at, to)); await this.fingers.up(); await this.camera.still(); }
  /**
   * Two fingers bring a rectangle of the plan to the middle of the screen. One
   * finger is not asked to: in an editor it would take the object under it. The
   * plan stays under the fingers, so closing them in one place and opening them
   * in another moves it by the way between the two.
   */
  async show([x1, y1, x2, y2]) {
    const clamp = (v, limit) => Math.min(limit, Math.max(-limit, v));
    for (let i = 0; i < 10; i++) {
      const box = await stageBox(this.host);
      const [a, b] = await onPicture(this.host, [[x1, y1], [x2, y2]]);
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const off = { x: centre.x - (a.x + b.x) / 2, y: centre.y - (a.y + b.y) / 2 };
      const ratio = Math.min(box.width * 0.86 / Math.abs(b.x - a.x), box.height * 0.7 / Math.abs(b.y - a.y));
      if (Math.hypot(off.x, off.y) > 12) {
        const way = { x: clamp(off.x, box.width / 2 - 20), y: clamp(off.y, box.height - 60) };
        await this.spread({ x: centre.x + way.x / 2, y: centre.y + way.y / 2 }, 140, 70);
        await this.spread({ x: centre.x - way.x / 2, y: centre.y - way.y / 2 }, 70, 140);
      } else if (ratio < 0.93 || ratio > 1.12) {
        const step = Math.min(2, Math.max(0.5, ratio));
        await this.spread(centre, step > 1 ? 80 : 160, (step > 1 ? 80 : 160) * step);
      } else return;
    }
    throw new Error(`two fingers do not bring ${[x1, y1, x2, y2].join(', ')} cm to the middle`);
  }

  /** Quick actions stand beside a selection until Properties are asked for. */
  get quick() { return this.host.locator('.decor-selection-actions').filter({ visible: true }).first(); }
  async command(name) { await this.quick.getByRole('button', { name }).first().tap(); }
  /** Tap an object, then ask for its numbers. */
  async numbers(at) {
    await this.click(at);
    await this.command(/^properties$/i);
    const panel = this.host.locator(hp('properties-panel')).first();
    await expect(panel.locator(HP.action('properties-save'))).toBeVisible();
    return panel;
  }
  async save() { const save = this.host.locator(HP.action('properties-save')).first(); await expect(save).toBeEnabled(); await save.tap(); }
  /** Nothing of the interface lies over this point of the plan. */
  async uncovered(at) {
    const p = await pixel(this.host, at), box = await stageBox(this.host);
    if (p.x < box.x || p.y < box.y || p.x > box.x + box.width || p.y > box.y + box.height) return false;
    return this.host.evaluate((card, [x, y]) => {
      let el = document.elementFromPoint(x, y);
      while (el?.shadowRoot?.elementFromPoint(x, y) && el.shadowRoot.elementFromPoint(x, y) !== el) el = el.shadowRoot.elementFromPoint(x, y);
      return !!el?.closest('.stage') && !el.closest('.editor-secondary, .decor-selection-actions, button');
    }, [p.x, p.y]);
  }
  async confirm(kind) {
    const dialog = this.dialog(kind);
    await dialog.locator(HP.dialogConfirm).first().tap();
    await expect(dialog).toBeHidden();
  }
  /** What a phone must show is measured (fits, uncovered), so these tests keep no frames to compare. */
  async evidence() {}
  async look3d() { throw new Error('use header(view-3d)'); }
  async turnPhone(size) { await this.page.setViewportSize(SIZES[size]); await settle(this.host); await this.page.waitForTimeout(300); }
}

/**
 * A dialog can be used on this screen: its own commands are visible without
 * scrolling, every control can be scrolled to and is wholly on the screen, and
 * nothing asks to be scrolled aside.
 */
export async function fits(dialog) {
  const screen = dialog.page().viewportSize();
  const inside = (box) => !!box && box.x >= -1 && box.y >= -1 && box.x + box.width <= screen.width + 1 && box.y + box.height <= screen.height + 1;
  const commands = await dialog.locator(`${HP.dialogConfirm}, ${HP.dialogCancel}`).filter({ visible: true }).all();
  expect(commands.length, 'the dialog can be closed').toBeGreaterThan(0);
  for (const command of commands) expect(inside(await command.boundingBox()), `«${await command.innerText()}» is on the screen`).toBe(true);
  const lost = await dialog.evaluate((root) => {
    const all = (node) => [...node.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? all(el.shadowRoot) : [])]);
    const elements = [...all(root), ...(root.shadowRoot ? all(root.shadowRoot) : [])].filter((el) => el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
    const name = (el) => `${el.localName}${el.dataset?.hp ? `[${el.dataset.hp}${el.dataset.field ? ' ' + el.dataset.field : ''}]` : ''} ${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}`;
    const out = [];
    for (const el of elements) {
      const style = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && /auto|scroll/.test(style.overflowX)) out.push(`scrolls aside: ${name(el)} ${el.scrollWidth} > ${el.clientWidth}`);
    }
    for (const el of elements.filter((e) => e.matches('button, input:not([type=file]), select, textarea, a[href]'))) {
      const own = el.getBoundingClientRect();
      if (own.width < 4 || own.height < 4) continue; // a native control behind the drawn one
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > innerWidth + 1) out.push(`off the screen: ${name(el)} ${Math.round(r.left)}…${Math.round(r.right)} of ${innerWidth}`);
    }
    return [...new Set(out)];
  });
  expect(lost, 'every control of the dialog can be reached').toEqual([]);
}

/** Every dialog of the header opens, fits and closes. */
export async function dialogs(plan) {
  for (const hook of [hp('space-settings', { id: FLAT }), HP.settings, hp('summary-settings'), HP.pdf, HP.support, HP.spaceAdd]) {
    await test.step(hook, async () => {
      await plan.header(hook);
      const dialog = plan.host.locator(HP.dialog()).filter({ visible: true }).first();
      await expect(dialog).toBeVisible();
      await plan.page.waitForTimeout(300);
      await fits(dialog);
      await dialog.locator(HP.dialogCancel).filter({ visible: true }).first().tap();
      await expect(dialog).toBeHidden();
    });
  }
}

/** `size` is an option of the test: `test.use({ size: 'sideways' })`. */
export const test = base.extend({
  size: ['upright', { option: true }],
  plan: async ({ plan, page, size }, use, testInfo) => {
    await page.addInitScript(() => {
      // counted over the reloads of the page
      window.addEventListener('pointerdown', (e) => { if (e.isTrusted && e.pointerType === 'mouse') sessionStorage.e2eMousePresses = Number(sessionStorage.e2eMousePresses ?? 0) + 1; }, true);
    });
    await page.setViewportSize(SIZES[size]);
    await use(new Phone(page, testInfo, size));
    if (page.url().startsWith('http')) expect(await page.evaluate(() => Number(sessionStorage.e2eMousePresses ?? 0)), 'everything was done by touch').toBe(0);
  },
});
