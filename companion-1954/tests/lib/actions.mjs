/**
 * The harness of the short action tests (houseplan-card#1922). One test is one
 * action by mouse and keyboard on the prepared flat (actions-flat.mjs):
 *
 *   test('door · move', async ({ plan }) => {
 *     await plan.open('plan');
 *     await plan.does(() => plan.drag([400, 200], [400, 250]), { changed: { door: { y: 250 } } });
 *   });
 *
 * `does` compares the whole document the integration stores with the one
 * before the action, object by object, in centimetres. Only what the test
 * names may differ, so an object that moved along with the edited one fails
 * the test by its name. Then the page is reloaded: the document is the same
 * and View draws the object (or no longer does).
 */
import { test as base, expect } from '@playwright/test';
import { difference, objects, same } from './actions-difference.mjs';
import { installFlat, AREA, BACKDROP, FLAT } from './actions-flat.mjs';
import { declares, installedContract } from './contract.mjs';
import { card, evidence, expectPlanDrawn, stageOf } from './ha-page.mjs';
import { planConfig, planLayout } from './ha-ws.mjs';
import { HP, hp } from './hooks.mjs';
import { pixel, showArea } from './house-journey.mjs';
import { painted } from './scene-3d.mjs';
import { action, dragClient, enterEditor, field, leaveEditor, openPlan, settle, useTool } from './plan.mjs';

export { expect };
/** Moved by the mouse, which reports whole pixels (0.7 cm here): within a centimetre of the point aimed at. */
export const near = (value) => expect.closeTo(value, -Math.log10(2.02));

/** Nodes, partitions, columns and strips carry no identity in View. */
const UNNAMED = ['at', 'a', 'center', 'points'];

const read = async () => {
  const [config, layout] = await Promise.all([planConfig(), planLayout()]);
  return { config: config.config, layout: layout.layout };
};

export class Plan {
  constructor(page, testInfo) { this.page = page; this.testInfo = testInfo; this.space = FLAT; }

  /** The flat with a different start: see installFlat. */
  prepare(options) { return installFlat(options); }

  /** Open the flat in an editor with every object on the screen. */
  async open(editor, { space = FLAT, area = AREA } = {}) {
    this.space = space;
    this.host = await openPlan(this.page, { space });
    if (editor) await enterEditor(this.host, editor);
    if (area) await showArea(this.page, this.host, area);
    return this.host;
  }

  async tool(...names) { for (const name of names) await useTool(this.host, name); await settle(this.host); }
  /**
   * A hand travels to the object and rests on it before it presses. A pointer
   * that jumps there loses the press in Chromium on some thin SVG paths (an LED
   * strip): the page gets no pointerdown at all, whatever its scripts do.
   */
  async rest(p) { await this.page.mouse.move(p.x, p.y, { steps: 12 }); await this.page.waitForTimeout(150); }
  async click(at, options) { const p = await pixel(this.host, at); await this.rest(p); await this.page.mouse.down(options); await this.page.mouse.up(options); }
  async drag(from, to) { await this.dragPixels(await pixel(this.host, from), await pixel(this.host, to)); }
  async dragPixels(from, to) { await this.rest(from); await dragClient(this.page, from, to); }
  async key(name) { await this.page.keyboard.press(name); }
  field(name, value) { return field(this.host, name, value); }
  action(name, value) { return action(this.host, name, value); }
  /** Selectors of the declared contract, for a locator of one's own. */
  get selector() { return { field: HP.field, hook: hp }; }
  dialog(kind) { return this.host.locator(HP.dialog(kind)).first(); }

  /** Leave the editor for View, which draws this flat in 3D. */
  async look3d() { await leaveEditor(this.host); await painted(this.host); }

  /** Click an object of the plan and see its Properties. */
  async select(at) {
    await this.click(at);
    await expect(this.host.locator(hp('properties-panel')).locator(HP.action('properties-delete')).or(this.host.locator(hp('properties-panel')).locator(hp('field'))).first()).toBeVisible();
  }

  /** Type numbers into the Properties of the selected object and save them together. */
  async properties(values) {
    const panel = this.host.locator(hp('properties-panel')).first();
    for (const [name, value] of Object.entries(values)) {
      const input = field(panel, `properties-${name}`);
      await input.fill(String(value));
      await input.press('Tab');
    }
    const save = this.host.locator(HP.action('properties-save')).first();
    await expect(save).toBeEnabled();
    await save.click();
  }

  async confirm(kind) {
    const dialog = this.dialog(kind);
    await dialog.locator(HP.dialogConfirm).first().click();
    await expect(dialog).toBeHidden();
  }

  /** The stored plan differs from `before` in exactly `expected`. */
  async differs(before, { changed = {}, added = [], removed = [], other = {} } = {}) {
    if (!Object.keys({ ...changed, ...other }).length && !added.length && !removed.length) throw new Error('name what the action changes');
    // nodes and walls appear in no particular order; a place may be exact or `near`
    const place = (item) => [item.at ?? [], item.a ?? [], item.b ?? []].flat().map((v) => (typeof v === 'number' ? v : v.sample));
    const compare = (a, b) => a.length - b.length || (a.map((v, i) => v - b[i]).find((d) => Math.abs(d) > 3) ?? 0);
    const order = (list) => [...list].sort((a, b) => compare(place(a), place(b)));
    const expected = { changed, added: order(added).map((item) => expect.objectContaining(item)), removed: [...removed].sort(), other };
    let after;
    await expect.poll(async () => { const d = difference(before, after = await read(), this.space); return { ...d, added: order(d.added) }; },
      { message: 'what the action changed in the plan stored by the integration', timeout: 8_000 }).toEqual(expected);
    return after;
  }

  /**
   * Do one action and compare the stored plan; then reload and look at View.
   * `shows` and `hides` are identities the plan must or must not draw.
   */
  async does(act, expected, { shows = [], hides = [], reload = true } = {}) {
    const before = await read();
    await act();
    const after = await this.differs(before, expected);
    await expect(this.host.locator(hp('toast'))).toHaveCount(0);
    await settle(this.host);
    await this.evidence();
    if (!reload) return after;
    await this.page.reload();
    this.host = card(this.page);
    // the space with the backdrop has no rooms to wait for
    if (this.space === BACKDROP) await expect(stageOf(this.host)).toBeVisible({ timeout: 60_000 });
    else await expectPlanDrawn(this.page, this.host);
    expect(await read(), 'the plan after a reload').toEqual(after);
    const created = Object.keys(objects(after, this.space).found).filter((id) => !objects(before, this.space).found[id]);
    for (const id of shows) await expect(this.drawn(id), `View draws ${id}`).not.toHaveCount(0);
    const now = objects(after, this.space).found;
    for (const id of created) if (!UNNAMED.some((key) => key in now[id])) await expect(this.drawn(id), `View draws the new ${id}`).not.toHaveCount(0);
    for (const id of hides) await expect(this.drawn(id), `View no longer draws ${id}`).toHaveCount(0);
    return after;
  }
  drawn(id) { return this.host.locator(`[data-hp][data-id="${id}"]`); }

  /** Do an action, take it back and repeat it; each time the whole document, not only its numbers. */
  async undoesAndRepeats(act, { undo = 'geometry-undo', redo = 'geometry-redo' } = {}) {
    const before = await read();
    await act();
    await expect.poll(async () => same(before, await read()), { message: 'the action is stored' }).toBe(false);
    await settle(this.host);
    const after = await read();
    await this.history(undo);
    await expect.poll(read, { message: 'the plan before the action' }).toEqual(before);
    await this.history(redo);
    await expect.poll(read, { message: 'the plan after the action' }).toEqual(after);
    // the message about it closes by its own timer: not a part of the picture
    await expect(this.host.locator(hp('toast'))).toHaveCount(0);
    await evidence(this.testInfo, this.page, this.frame());
  }
  async history(name) {
    const button = name.startsWith('device-') ? this.host.locator(hp('device-history', { action: name.slice(7) })).first() : this.action(name).first();
    await expect(button).toBeEnabled();
    await button.click();
    await settle(this.host);
  }

  /** The frame is named after the test: "door · move" → door-move. */
  frame() { return this.testInfo.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  read() { return read(); }
  evidence() { return evidence(this.testInfo, this.page, this.frame()); }
}

/** Every test gets the prepared flat and its own page. */
export const test = base.extend({
  plan: async ({ page }, use, testInfo) => {
    // one look and one way to edit an object: the editors of houseplan-card#1924
    const contract = installedContract();
    base.skip(!!contract && !declares(contract, 'view-3d'), 'the installed House Plan predates the editors these gestures are written for');
    await page.setViewportSize({ width: 1800, height: 1000 });
    page.setDefaultTimeout(12_000);
    await installFlat();
    await use(new Plan(page, testInfo));
  },
});
export { BACKDROP, FLAT };
