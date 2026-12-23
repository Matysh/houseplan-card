/**
 * Looking at the plan (houseplan-card#1953): the gestures of the camera and
 * what must hold after each of them. Everything is measured on the painted
 * picture: a point of the plan in centimetres is found through the drawn room,
 * whose transform also carries the turn of the plan.
 */
import { expect, test } from '@playwright/test';
import { UNITS_PER_CM } from './house-journey.mjs';
import { compareTags } from '../../scripts/tags.mjs';
import { installedRecord } from './contract.mjs';
import { HP, hp } from './hooks.mjs';
import { headerActionTarget } from './header-actions.mjs';

/** The outline of the flat and all it holds, cm. */
export const CONTENT = [0, 0, 700, 560];
/** Points spread over the plan: a camera that is right for all four is right everywhere. */
const MARKS = [[0, 0], [700, 0], [700, 300], [0, 300]];
/** The icon that stands free of walls, where the layout says. */
const LAMP = { id: 'lamp', at: [280, 120] };

/** Points in cm → client pixels, with the turn of the plan. */
export async function onPicture(host, points) {
  return host.evaluate((card, [list, scale, room]) => {
    const root = card.shadowRoot ?? card;
    const m = root.querySelector(room)?.getScreenCTM();
    if (!m) throw new Error('the room is not drawn');
    return list.map(([x, y]) => { const p = new DOMPoint(x * scale, y * scale).matrixTransform(m); return { x: p.x, y: p.y }; });
  }, [points, UNITS_PER_CM, hp('room', { id: 'living' })]);
}
/** A client pixel → the point of the plan under it, cm. */
export async function underPixel(host, { x, y }) {
  return host.evaluate((card, [px, py, scale, room]) => {
    const p = new DOMPoint(px, py).matrixTransform((card.shadowRoot ?? card).querySelector(room).getScreenCTM().inverse());
    return [p.x / scale, p.y / scale];
  }, [x, y, UNITS_PER_CM, hp('room', { id: 'living' })]);
}
/** The part of the screen the plan has for itself. */
export const stageBox = (host) => host.locator('.stage').first().boundingBox();

/** A place with nothing under it: a press there belongs to the camera. */
export const FREE = [450, 500];

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** The painted camera: where the marks are, how many pixels a centimetre takes, the quarter turn. */
export async function look(host) {
  const marks = await onPicture(host, MARKS);
  const turn = Math.round(Math.atan2(marks[1].y - marks[0].y, marks[1].x - marks[0].x) * 180 / Math.PI);
  return { marks, scale: distance(marks[0], marks[1]) / 700, turn: (turn + 360) % 360 };
}

/** The camera has stopped: the same picture three times in a row. */
export async function still(host) {
  let last, calm = 0;
  await expect.poll(async () => {
    const now = JSON.stringify((await look(host)).marks.map(({ x, y }) => [Math.round(x * 10), Math.round(y * 10)]));
    calm = now === last ? calm + 1 : 0;
    last = now;
    return calm >= 2;
  }, { message: 'the camera comes to rest', intervals: [80, 80, 80, 80, 100], timeout: 8_000 }).toBe(true);
  return look(host);
}

/** Icons are HTML over the SVG plan: they must not lag behind it. */
export async function aligned(host) {
  const icon = host.locator(hp('device', { id: LAMP.id })).first();
  await expect.poll(async () => {
    const [box, [at]] = [await icon.boundingBox(), await onPicture(host, [LAMP.at])];
    return box ? distance({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, at) : Infinity;
  }, { message: 'the lamp stands at its place of the plan', timeout: 3_000 }).toBeLessThan(2);
}

/** All marks moved by the same vector. */
function expectShift(before, after, { dx, dy }, name) {
  after.marks.forEach((p, i) => {
    expect(Math.abs(p.x - before.marks[i].x - dx), `${name}: the plan followed the hand across`).toBeLessThan(2);
    expect(Math.abs(p.y - before.marks[i].y - dy), `${name}: the plan followed the hand down`).toBeLessThan(2);
  });
  expect(after.scale, `${name}: the scale is the same`).toBeCloseTo(before.scale, 4);
}

export class Camera {
  constructor(plan) { this.plan = plan; }
  get host() { return this.plan.host; }
  get page() { return this.plan.page; }
  still() { return still(this.host); }

  /** A free spot of the picture, as a share of the stage. */
  async spot([fx, fy] = [0.5, 0.5]) {
    const box = await stageBox(this.host);
    return { x: Math.round(box.x + box.width * fx), y: Math.round(box.y + box.height * fy) };
  }

  /** A point of the plan in cm → the client pixel nearest to it. */
  async pixel(at) { const [p] = await onPicture(this.host, [at]); return { x: Math.round(p.x), y: Math.round(p.y) }; }
  /** Mouse gestures at points of the plan, whatever way it is turned. */
  async click(at, options) { const p = await this.pixel(at); await this.plan.rest(p); await this.page.mouse.down(options); await this.page.mouse.up(options); }
  async drag(from, to) { await this.plan.dragPixels(await this.pixel(from), await this.pixel(to)); }
  /** Step back until the whole flat is on the screen with room to spare. */
  async showAll() {
    for (let i = 0; i < 8; i++) {
      const box = await stageBox(this.host), now = await this.still();
      const corners = await onPicture(this.host, [[-20, -20], [720, -20], [720, 570], [-20, 570]]);
      if (corners.every((p) => p.x > box.x + 60 && p.x < box.x + box.width - 60 && p.y > box.y + 60 && p.y < box.y + box.height - 60)) return now;
      const middle = await this.pixel([350, 275]);
      await this.page.mouse.move(Math.min(box.x + box.width - 80, Math.max(box.x + 80, middle.x)), Math.min(box.y + box.height - 80, Math.max(box.y + 80, middle.y)));
      await this.page.mouse.wheel(0, 100);
      await this.changed(now);
    }
    throw new Error('the flat does not fit on the screen');
  }

  /** The wheel: closer or further, and the point under the pointer stays there. */
  async wheel(notches, at) {
    const p = at ?? await this.spot([0.4, 0.45]);
    await this.page.mouse.move(p.x, p.y, { steps: 3 });
    const before = await this.still(), held = await underPixel(this.host, p);
    for (let i = 0; i < Math.abs(notches); i++) await this.page.mouse.wheel(0, notches > 0 ? -100 : 100);
    const after = await this.changed(before);
    expect(after.scale > before.scale, notches > 0 ? 'the wheel brought the plan closer' : 'the wheel took the plan further away').toBe(notches > 0);
    const [now] = await onPicture(this.host, [held]);
    expect(distance(now, p), 'the point under the pointer stayed under it').toBeLessThan(3);
    await aligned(this.host);
    return after;
  }

  /** Press at a spot, pull and let go: the plan goes exactly as far as the hand. */
  async pan(vector = { dx: 130, dy: -70 }, { at, button = 'left' } = {}) {
    const p = at ?? await this.spot([0.4, 0.45]);
    await this.page.mouse.move(p.x, p.y, { steps: 3 });
    const before = await this.still();
    await this.page.mouse.down({ button });
    for (let i = 1; i <= 8; i++) await this.page.mouse.move(p.x + vector.dx * i / 8, p.y + vector.dy * i / 8);
    expectShift(before, await this.still(), vector, 'while the button is down');
    await aligned(this.host);
    await this.page.mouse.up({ button });
    const after = await this.still();
    expectShift(before, after, vector, 'after the release');
    return after;
  }

  /** Wait until the picture differs from `before` and rests. */
  async changed(before) {
    await expect.poll(async () => JSON.stringify((await look(this.host)).marks) !== JSON.stringify(before.marks), { message: 'the camera answers the gesture', timeout: 5_000 }).toBe(true);
    return this.still();
  }

  async press(name) {
    const before = await this.still();
    await (await headerActionTarget(this.host, hp(name))).click();
    return this.changed(before);
  }
  /** Quarter turns by the buttons: +1 is to the right. */
  async turn(quarters) {
    let now = await this.still();
    for (let i = 0; i < Math.abs(quarters); i++) {
      const wanted = (now.turn + (quarters > 0 ? 90 : 270)) % 360;
      await (await headerActionTarget(this.host, hp(quarters > 0 ? 'rotate-right' : 'rotate-left'))).click();
      await expect.poll(async () => (await look(this.host)).turn, { message: `the plan is turned to ${wanted}` }).toBe(wanted);
      now = await this.still();
    }
    await aligned(this.host);
    return now;
  }

  async doubleClick(at) {
    await this.page.mouse.move(at.x, at.y, { steps: 3 });
    await this.page.mouse.dblclick(at.x, at.y);
  }

  /** Two fingers: `from` and `to` are distances between them, px. */
  async pinch(from, to, at) {
    const p = at ?? await this.spot([0.4, 0.45]);
    const session = await this.page.context().newCDPSession(this.page);
    const fingers = (d) => [{ x: p.x - d / 2, y: p.y, id: 1 }, { x: p.x + d / 2, y: p.y, id: 2 }];
    const before = await this.still(), held = await underPixel(this.host, p);
    try {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(from) });
      for (let i = 1; i <= 8; i++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(from + (to - from) * i / 8) });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally { await session.detach(); }
    const after = await this.changed(before);
    expect(after.scale / before.scale, 'the plan stretches with the fingers').toBeCloseTo(to / from, 1);
    const [now] = await onPicture(this.host, [held]);
    expect(distance(now, p), 'the point between the fingers stayed there').toBeLessThan(4);
    await aligned(this.host);
    return after;
  }

  /** The whole flat is on the screen and takes the room it has. */
  async fitted(area = CONTENT, name = 'the plan') {
    const now = await this.still();
    const box = await stageBox(this.host);
    const [x1, y1, x2, y2] = area;
    const corners = await onPicture(this.host, [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]);
    const [left, right] = [Math.min(...corners.map((p) => p.x)), Math.max(...corners.map((p) => p.x))];
    const [top, bottom] = [Math.min(...corners.map((p) => p.y)), Math.max(...corners.map((p) => p.y))];
    expect({ left: left >= box.x - 1, top: top >= box.y - 1, right: right <= box.x + box.width + 1, bottom: bottom <= box.y + box.height + 1 },
      `${name} is on the screen as a whole`).toEqual({ left: true, top: true, right: true, bottom: true });
    expect(Math.max((right - left) / box.width, (bottom - top) / box.height), `${name} takes the room it has`).toBeGreaterThan(0.75);
    await aligned(this.host);
    return now;
  }

  /** The same camera as before, to a pixel. */
  async same(before, name) {
    const now = await this.still();
    now.marks.forEach((p, i) => expect(distance(p, before.marks[i]), name).toBeLessThan(1.5));
    return now;
  }

  /** What a gesture of the camera must leave alone: the active tools and the typed numbers. */
  async held() {
    return this.host.evaluate((card, s) => {
      const root = card.shadowRoot ?? card;
      const shown = (list) => [...root.querySelectorAll(list)].filter((el) => el.getClientRects().length);
      return { tools: shown(`${s.tool}[aria-pressed="true"]`).map((el) => el.dataset.tool),
        typed: Object.fromEntries(shown(`${s.panel} input`).map((el, i) => [el.closest('[data-field]')?.dataset.field ?? el.dataset.field ?? i, el.value])),
        dialogs: shown(s.dialog).length };
    }, { tool: hp('tool'), panel: hp('properties-panel'), dialog: HP.dialog() });
  }

  /**
   * Look around in the middle of an edit: closer, aside, further away. Nothing
   * of the edit may change and nothing may be stored; what the test does next
   * shows that the edit goes on where the picture now says.
   */
  async around({ pan = true, button = 'left', at = FREE } = {}) {
    const [stored, held] = [await this.plan.read(), await this.held()];
    await this.wheel(2, await this.pixel(at));
    if (pan) await this.pan({ dx: 90, dy: -60 }, { button, at: await this.pixel(at) });
    await this.wheel(-3, await this.pixel(at));
    expect(await this.held(), 'the tool, the numbers and the dialogs are as before').toEqual(held);
    expect(await this.plan.read(), 'looking stores nothing').toEqual(stored);
  }
}

/**
 * A check that fails because of a filed defect. The failure is written into the
 * report and does not make the run red. The task that fixes the defect names in
 * `until` the last release that has it: newer releases and builds from source
 * are checked in earnest. `sometimes` is a defect that does not show every time.
 */
export async function known({ issue, until, sometimes = false }, check) {
  const record = installedRecord();
  if (until && (!record || !/^release /.test(record.installed) || compareTags(`v${record.version}`, until) > 0)) return check();
  let failure;
  try { await check(); } catch (error) { failure = String(error.message).split('\n')[0]; }
  const text = `${issue}: ${failure ?? (sometimes ? 'did not show this time' : 'the check passes: name the last release with the defect in `until`')}`;
  test.info().annotations.push({ type: 'known defect', description: text });
  console.log(`known defect · ${test.info().title} · ${text}`);
}
