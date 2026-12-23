// Evidence frames, their diff and explicit acceptance (houseplan-card#1010, #1920, #1923).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { comparePng, diffEvidence, DIFF_COLOR, gallery, passedTests, readAccepted, sha256, summaryMarkdown } from '../scripts/evidence-diff.mjs';
import { acceptEvidence } from '../scripts/evidence-accept.mjs';
import { readOpen } from '../scripts/evidence-open.mjs';
import { announcedBy, matchesFrame, openPage, readDeclarations, reviewEvidence } from '../scripts/evidence-review.mjs';
import { group, strip } from '../scripts/evidence-sheet.mjs';
import { captureEnvironment, fontIdentity, sameEnvironment } from '../scripts/evidence-environment.mjs';
import { compareTags } from '../scripts/tags.mjs';

/** A solid PNG with optional single-pixel overrides `{ x, y, rgb }`. */
function png(width, height, rgb = [200, 200, 200], dots = []) {
  const image = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) image.data.set([...rgb, 255], i * 4);
  for (const { x, y, rgb: c } of dots) image.data.set([...c, 255], (y * width + x) * 4);
  return PNG.sync.write(image);
}
const write = (root, rel, buffer) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), buffer);
};
const pixel = (buffer, x, y) => {
  const image = PNG.sync.read(buffer);
  return [...image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 3)];
};

test('versions order like releases: beta < rc < stable, numerically', () => {
  const tags = ['v1.83.0', 'v1.82.0', 'v1.83.0-beta.2', 'v1.10.0', 'v1.83.0-rc.1', 'v1.83.0-beta.10'];
  assert.deepEqual([...tags].sort(compareTags),
    ['v1.10.0', 'v1.82.0', 'v1.83.0-beta.2', 'v1.83.0-beta.10', 'v1.83.0-rc.1', 'v1.83.0']);
});

test('identical frames have no differing pixels; a changed pixel is pink on grey', () => {
  const same = comparePng(png(8, 6), png(8, 6));
  assert.equal(same.diffPixels, 0);
  const changed = comparePng(png(8, 6), png(8, 6, [200, 200, 200], [{ x: 3, y: 2, rgb: [0, 0, 0] }]));
  assert.equal(changed.diffPixels, 1);
  assert.deepEqual(pixel(changed.diff, 3, 2), DIFF_COLOR);
  const [r, g, b] = pixel(changed.diff, 0, 0);
  assert.ok(r === g && g === b && r > 200, `background is light grey, got ${[r, g, b]}`);
});

test('a frame of another size is reported, not compared', () => {
  const result = comparePng(png(8, 6), png(9, 6));
  assert.equal(result.sizeMismatch, true);
  assert.equal(result.acceptedWidth, 8);
  assert.equal(result.width, 9);
});

const ENV = { chromium: '151', platform: 'linux', arch: 'x64', fonts: 'abc' };
const shot = (root, frame, body, meta = {}) => {
  write(root, frame, body);
  write(root, frame.replace(/\.png$/, '.json'), JSON.stringify({ test: 'the plan test', view: 'plan', settled: true, ...meta }));
};
function lab() {
  const root = mkdtempSync(join(tmpdir(), 'evidence-'));
  const dirs = { from: join(root, 'first'), current: join(root, 'current'), accepted: join(root, 'accepted'), out: join(root, 'out') };
  for (const dir of [dirs.from, dirs.current]) write(dir, 'environment.json', JSON.stringify(ENV));
  return dirs;
}
const accept = (dirs, frames, extra = {}) => acceptEvidence({ from: dirs.from, root: dirs.accepted, frames, version: 'v2.1.3', decision: 'review 1', execute: true, excluded: {}, ...extra });

test('a run is compared with the accepted frames; 3D and excluded frames are shown with a reason only', () => {
  const dirs = lab();
  for (const name of ['same', 'changed', 'gone', 'resized', 'dated']) shot(dirs.from, `admin/plan/${name}.png`, png(4, 4));
  shot(dirs.from, 'upgrade/upgrade/other.png', png(4, 4), { test: 'another suite' });
  accept(dirs, ['same', 'changed', 'gone', 'resized', 'dated'].map((n) => `admin/plan/${n}.png`).concat('upgrade/upgrade/other.png'));
  shot(dirs.current, 'admin/plan/same.png', png(4, 4));
  shot(dirs.current, 'admin/plan/changed.png', png(4, 4, [200, 200, 200], [{ x: 1, y: 1, rgb: [10, 10, 10] }]));
  shot(dirs.current, 'admin/plan/resized.png', png(5, 4));
  shot(dirs.current, 'admin/plan/fresh.png', png(4, 4));
  shot(dirs.current, 'admin/plan/dated.png', png(4, 4, [0, 0, 0]));
  shot(dirs.current, 'admin/plan/volume.png', png(4, 4), { viewOnly: 'gpu' });
  const report = diffEvidence({ ...dirs, excluded: { 'admin/plan/dated.png': 'prints a date' } });
  assert.deepEqual(report.frames.map((f) => `${f.status}:${f.frame}`), ['size:admin/plan/resized.png', 'changed:admin/plan/changed.png',
    'missing:admin/plan/gone.png', 'new:admin/plan/fresh.png', 'view-only:admin/plan/volume.png', 'excluded:admin/plan/dated.png', 'same:admin/plan/same.png']);
  assert.equal(report.schema, 2); assert.equal(report.environment.matches, true);
  const changed = report.frames[1];
  assert.equal(changed.ratio, 1 / 16); assert.equal(changed.sha256, sha256(readFileSync(join(dirs.current, changed.frame))));
  for (const rel of [changed.diff, changed.accepted, changed.current, 'diff.json', 'index.html']) assert.ok(existsSync(join(dirs.out, rel)), `${rel} written`);
  assert.match(gallery(report), /prints a date/);
  assert.match(summaryMarkdown(report, 'journeys'), /`admin\/plan\/changed\.png` \| changed \| 6\.25 %/);
  assert.doesNotMatch(summaryMarkdown(report, 'journeys'), /volume|dated/);
});

test('a frame is missing only when its test passed; a failed or unselected test loses nothing', () => {
  const dirs = lab();
  shot(dirs.from, 'admin/plan/gone.png', png(4, 4), { test: 'group › draws' }); accept(dirs, ['admin/plan/gone.png']);
  const results = (status) => ({ suites: [{ title: 'plan.admin.spec.mjs', suites: [{ title: 'group', specs: [{ title: 'draws', tests: [{ projectName: 'admin', results: [{ status }] }] }] }] }] });
  assert.deepEqual([...passedTests(results('passed'))], ['admin\0group › draws']);
  assert.equal(diffEvidence({ ...dirs, results: results('passed') }).counts.missing, 1);
  assert.equal(diffEvidence({ ...dirs, results: results('failed') }).counts.missing, 0);
  assert.equal(diffEvidence({ ...dirs, results: { suites: [] } }).counts.missing, 0);
});

test('another capture environment is reported; unknown fonts never count as equal', () => {
  const dirs = lab(); shot(dirs.from, 'admin/plan/a.png', png(4, 4)); accept(dirs, ['admin/plan/a.png']);
  shot(dirs.current, 'admin/plan/a.png', png(4, 4));
  write(dirs.current, 'environment.json', JSON.stringify({ ...ENV, fonts: 'other' }));
  const report = diffEvidence(dirs);
  assert.equal(report.environment.matches, false); assert.match(gallery(report), /another environment/);
  assert.equal(sameEnvironment({ ...ENV, fonts: 'unknown' }, { ...ENV, fonts: 'unknown' }), false);
  assert.equal(fontIdentity(() => { throw new Error('no fontconfig'); }), 'unknown');
  assert.notEqual(fontIdentity(([, , f]) => f), fontIdentity(() => 'Roboto'));
});

test('a damaged accepted frame or index stops the comparison instead of reporting equality', () => {
  const dirs = lab(); shot(dirs.from, 'admin/plan/a.png', png(4, 4)); accept(dirs, ['admin/plan/a.png']);
  shot(dirs.current, 'admin/plan/a.png', png(4, 4));
  write(dirs.accepted, 'admin/plan/a.png', png(4, 4, [1, 1, 1]));
  assert.throws(() => diffEvidence(dirs), /differs from its index/); assert.equal(existsSync(join(dirs.out, 'diff.json')), false);
  write(dirs.accepted, 'index.json', '{"schema":9}'); assert.throws(() => diffEvidence(dirs), /unknown schema/);
});

test('acceptance changes only the named frames, records the decision and checks everything before writing', () => {
  const dirs = lab();
  for (const name of ['a', 'b']) shot(dirs.from, `admin/plan/${name}.png`, png(4, 4));
  shot(dirs.from, 'admin/plan/moving.png', png(4, 4), { settled: false });
  shot(dirs.from, 'admin/plan/volume.png', png(4, 4), { viewOnly: 'gpu' });
  assert.equal(accept(dirs, ['admin/plan/a.png'], { execute: false }).execute, false); assert.equal(existsSync(dirs.accepted), false);
  accept(dirs, ['admin/plan/a.png']);
  assert.deepEqual(Object.keys(readAccepted(dirs.accepted).frames), ['admin/plan/a.png']);
  assert.equal(readAccepted(dirs.accepted).frames['admin/plan/a.png'].decision, 'review 1');
  assert.throws(() => accept(dirs, ['admin/plan/b.png', 'admin/plan/moving.png']), /kept changing/);
  assert.throws(() => accept(dirs, ['admin/plan/volume.png']), /not compared/);
  assert.throws(() => accept(dirs, ['admin/plan/b.png'], { excluded: { 'admin/plan/b.png': 'dated' } }), /not compared: dated/);
  for (const [frames, extra, error] of [[[], {}, /no "all"/], [['*'], {}, /not a frame name/], [['../x/y.png'], {}, /not a frame name/],
    [['admin/plan/b.png'], { decision: ' ' }, /decision/], [['admin/plan/b.png'], { version: 'latest' }, /version/], [[], { remove: ['admin/plan/z.png'] }, /nothing to remove/]])
    assert.throws(() => accept(dirs, frames, extra), error);
  assert.deepEqual(Object.keys(readAccepted(dirs.accepted).frames), ['admin/plan/a.png'], 'refusals wrote nothing');
  accept(dirs, ['admin/plan/b.png'], { remove: ['admin/plan/a.png'] });
  assert.deepEqual(Object.keys(readAccepted(dirs.accepted).frames), ['admin/plan/b.png']); assert.equal(existsSync(join(dirs.accepted, 'admin/plan/a.png')), false);
});

const dot = (x, y = 1, rgb = [10, 10, 10]) => png(20, 20, [200, 200, 200], [{ x, y, rgb }]);
/** A run of two suites against accepted frames, with one announced change. */
function reviewed() {
  const root = mkdtempSync(join(tmpdir(), 'evidence-review-'));
  const run = join(root, 'run'), evidence = join(root, 'evidence'), first = join(root, 'first');
  const raw = { journeys: join(run, 'journeys/raw'), upgrade: join(run, 'upgrade/raw') };
  for (const dir of [first, ...Object.values(raw)]) write(dir, 'environment.json', JSON.stringify(ENV));
  const known = ['announced', 'defect', 'doubt', 'wavers', 'quiet', 'gone'].map((n) => `admin/plan/${n}.png`);
  for (const frame of known) shot(first, frame, png(20, 20));
  acceptEvidence({ from: first, root: join(evidence, 'accepted'), frames: known, version: 'v2.1.3', decision: 'start', execute: true, excluded: {} });
  known.slice(0, 4).forEach((frame, i) => shot(raw.journeys, frame, dot(i)));
  shot(raw.journeys, 'admin/plan/quiet.png', png(20, 20)); shot(raw.journeys, 'admin/plan/fresh.png', png(20, 20));
  shot(raw.upgrade, 'upgrade/start/fresh.png', png(20, 20));
  write(join(root, 'ledger'), 'v2.1.3/50.json', JSON.stringify({ issue: 50, evidence: [{ frames: ['admin/plan/ann*'], change: 'a dot appears' }] }));
  write(join(root, 'ledger'), 'v2.1.3/51.json', JSON.stringify({ issue: 51 }));
  write(join(root, 'ledger'), 'cycle.json', JSON.stringify({ baseStable: 'v2.1.3' }));
  write(join(root, 'ledger'), 'v2.1.2/40.json', JSON.stringify({ issue: 40, evidence: [{ frames: ['admin/plan/*'], change: 'an older change' }] }));
  const compare = () => Object.fromEntries(Object.entries(raw).map(([suite, current]) => [suite, diffEvidence({ current, accepted: join(evidence, 'accepted'), out: join(run, suite, 'diff'), excluded: {} })]));
  compare();
  const declared = readDeclarations(join(root, 'ledger'));
  const review = (items, extra = {}) => reviewEvidence({ run, root: evidence, declared, execute: true, review: { version: 'v2.2.0-beta.1', run: 'https://example.test/1', by: 'agent', items }, ...extra });
  return { run, evidence, raw, compare, declared, review };
}
const item = (kind, name, extra = {}) => ({ kind, what: 'a dot in the corner', frames: [`admin/plan/${name}.png`], ...extra });

test('an announced change is accepted only as announced and looked at; everything else needs the owner', () => {
  const lab = reviewed();
  assert.ok(matchesFrame('admin/plan/*', 'admin/plan/a.png') && !matchesFrame('admin/plan', 'admin/plan/a.png') && !matchesFrame('admin.plan/*', 'admin/plan/a.png'));
  assert.deepEqual(announcedBy(lab.declared, 'admin/plan/announced.png'), [{ issue: 50, change: 'a dot appears' }]);
  for (const [bad, error] of [
    [item('expected', 'doubt', { declared: 50 }), /did not announce a change of admin\/plan\/doubt\.png: the owner decides/],
    [item('expected', 'announced', { declared: 51 }), /did not announce/], [item('expected', 'announced', { declared: 40 }), /did not announce/],
    [item('expected', 'announced'), /exactly one of declared, owner, scenario/],
    [item('expected', 'announced', { declared: 50, owner: 'houseplan-card#1' }), /exactly one/],
    [item('expected', 'announced', { declared: 50, what: '' }), /say what is different/],
    [item('expected', 'doubt', { scenario: 'houseplan-e2e#7' }), /only a new or a removed frame/],
    [item('expected', 'doubt', { owner: 'he said yes' }), /exactly one/],
    [item('disputed', 'doubt', { declared: 50 }), /only an accepted change has grounds/],
    [item('bug', 'defect'), /a bug, and only a bug, has an issue/], [item('noise', 'wavers', { issue: 3 }), /only a bug/],
    [item('disputed', 'quiet'), /no open difference/], [item('disputed', 'never'), /no open difference/],
    [item('noise', 'fresh'), /is not noise/], [item('same', 'doubt'), /unknown kind/]]) assert.throws(() => lab.review([bad]), error);
  assert.throws(() => lab.review([item('disputed', 'doubt'), item('noise', 'doubt')]), /listed twice/);
  assert.equal(existsSync(join(lab.evidence, 'open')), false, 'refusals wrote nothing');
  assert.deepEqual(Object.values(readAccepted(join(lab.evidence, 'accepted')).frames).map((row) => row.decision), Array(6).fill('start'));
  const plan = lab.review([item('expected', 'announced', { declared: 50 }), { kind: 'expected', scenario: 'houseplan-e2e#7', what: 'two new scenarios', frames: ['admin/plan/fresh.png', 'upgrade/start/fresh.png'] }]);
  assert.deepEqual(plan.accepted, ['admin/plan/announced.png', 'admin/plan/fresh.png', 'upgrade/start/fresh.png']);
  assert.deepEqual(plan.unreviewed, ['admin/plan/defect.png', 'admin/plan/doubt.png', 'admin/plan/gone.png', 'admin/plan/wavers.png']);
  assert.deepEqual(lab.review([item('noise', 'wavers')], { execute: false }).unreviewed, ['admin/plan/defect.png', 'admin/plan/doubt.png', 'admin/plan/gone.png'], 'accepted since this comparison');
  const row = readAccepted(join(lab.evidence, 'accepted')).frames['admin/plan/announced.png'];
  assert.equal(row.decision, 'houseplan-card#50 (agent): a dot in the corner'); assert.equal(row.version, 'v2.2.0-beta.1');
});

test('a review holds while the picture stays; the owner sees only what waits for him', () => {
  const lab = reviewed();
  assert.equal(lab.review([item('disputed', 'doubt')], { execute: false }).execute, false); assert.equal(existsSync(join(lab.evidence, 'open')), false);
  lab.review([item('bug', 'defect', { issue: 60 }), item('disputed', 'doubt'), item('disputed', 'gone', { what: 'the frame is not taken' }), item('noise', 'wavers')]);
  const reviews = () => Object.fromEntries(lab.compare().journeys.frames.filter((f) => f.review).map((f) => [f.frame.split('/').at(-1), f.review.kind]));
  assert.deepEqual(reviews(), { 'defect.png': 'bug', 'doubt.png': 'disputed', 'gone.png': 'disputed', 'wavers.png': 'noise' });
  const page = readFileSync(join(lab.evidence, 'open/README.md'), 'utf8');
  assert.equal(page.match(/\.\.\/accepted\//g).length, 2, 'pictures of the disputed frames only');
  assert.match(page, /!\[\]\(\.\.\/accepted\/admin\/plan\/doubt\.png\) \| !\[\]\(frames\/admin\/plan\/doubt\.png\) \| !\[\]\(diff\/admin\/plan\/doubt\.png\)/);
  assert.match(page, /\[#60\].*defect\.png/);
  for (const link of page.matchAll(/!\[\]\(([^)]+)\)/g)) assert.ok(existsSync(join(lab.evidence, 'open', link[1])), link[1]);
  // Noise differs every time; another picture of a reviewed frame is unreviewed.
  shot(lab.raw.journeys, 'admin/plan/wavers.png', dot(9)); shot(lab.raw.journeys, 'admin/plan/defect.png', dot(12, 12)); shot(lab.raw.journeys, 'admin/plan/doubt.png', png(20, 20));
  assert.deepEqual(reviews(), { 'gone.png': 'disputed', 'wavers.png': 'noise' });
  assert.match(gallery(lab.compare().journeys), /waits for the owner/); assert.match(summaryMarkdown(lab.compare().journeys), /defect\.png` \| changed .* not reviewed/);
  // The next review: the owner agreed, a fixed frame closes itself.
  const plan = lab.review([item('expected', 'gone', { owner: 'https://github.com/x/y/issues/1#c' })]);
  assert.deepEqual([plan.removed, plan.closed, plan.unreviewed], [['admin/plan/gone.png'], ['admin/plan/doubt.png'], ['admin/plan/announced.png', 'admin/plan/defect.png', 'admin/plan/fresh.png', 'upgrade/start/fresh.png']]);
  assert.deepEqual(readOpen(join(lab.evidence, 'open')).items.map((entry) => entry.kind), ['bug', 'noise']);
  assert.equal(existsSync(join(lab.evidence, 'open/frames/admin/plan/doubt.png')), false);
  assert.match(openPage(readOpen(join(lab.evidence, 'open'))), /Ждут решения владельца\n\nНичего\./);
});

test('the worksheet groups one cause and shows only the place that differs', () => {
  const box = { status: 'changed', box: [1, 1, 5, 5] };
  const rows = new Map([['a/b/1.png', box], ['a/b/2.png', box], ['a/b/3.png', { ...box, review: {} }], ['a/c/4.png', { status: 'size' }], ['a/c/5.png', { status: 'same' }]].map(([frame, row]) => [frame, { frame, ...row }]));
  assert.deepEqual(group(rows, new Map([[9, [{ frames: ['a/c/*'], change: 'wider' }]]])).map((g) => [g.declared, g.rows.length]), [[undefined, 2], [9, 1]]);
  const cut = PNG.sync.read(strip(png(300, 200), png(300, 200), [100, 100, 109, 104]));
  assert.deepEqual([cut.width, cut.height], [2 * 90 + 8, 85]);
  assert.equal(PNG.sync.read(strip(null, png(30, 20), null)).height, 20, 'a new frame has no accepted side');
});

test('the committed open differences keep the reviewed pictures and their page', () => {
  const root = new URL('../evidence/open/', import.meta.url).pathname, state = readOpen(root);
  if (!state.items.length) return;
  for (const entry of state.items) for (const [frame, row] of Object.entries(entry.frames))
    assert.equal(existsSync(join(root, 'frames', frame)), entry.kind !== 'noise' && row.status !== 'missing', frame);
  assert.equal(readFileSync(join(root, 'README.md'), 'utf8'), openPage(state));
});

test('the committed accepted index matches its files', () => {
  const root = new URL('../evidence/accepted/', import.meta.url).pathname;
  for (const [frame, row] of Object.entries(readAccepted(root).frames)) assert.equal(sha256(readFileSync(join(root, frame))), row.sha256, frame);
});

test('capture waits for a script-driven camera, takes the plan surface and keeps the screen for dialogs', async (t) => {
  const out = mkdtempSync(join(tmpdir(), 'capture-')); process.env.E2E_EVIDENCE_DIR = out;
  const { evidence } = await import('../tests/lib/ha-page.mjs');
  const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text'] }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  await page.setContent(`<body style="margin:0"><houseplan-card style="display:block"><header style="height:40px">bar</header>
    <svg data-hp="stage" width="300" height="200" style="display:block"><rect id="r" width="50" height="50"/></svg>
    <canvas data-hp-plan-3d hidden></canvas></houseplan-card><div data-hp="dialog" hidden>dialog</div>
    <script>let x=0;const go=()=>{if(x<120){x++;document.getElementById('r').setAttribute('x',x);requestAnimationFrame(go)}};window.move=()=>{x=0;go()}</script>`);
  const info = (spec) => ({ file: `/t/${spec}.admin.spec.mjs`, project: { name: 'admin', use: {} }, titlePath: [`${spec}.admin.spec.mjs`, 'group', 'case'], attach: async () => {} });
  const read = (spec, name) => ({ image: PNG.sync.read(readFileSync(join(out, `admin/${spec}/${name}.png`))), meta: JSON.parse(readFileSync(join(out, `admin/${spec}/${name}.json`), 'utf8')) });
  await page.evaluate(() => window.move());
  await evidence(info('editor-plan'), page, 'moved');
  const moved = read('editor-plan', 'moved');
  assert.deepEqual([moved.image.width, moved.image.height], [300, 200]);
  assert.deepEqual(moved.meta, { test: 'group › case', view: 'plan', settled: true });
  const at = (x) => moved.image.data[(10 * 300 + x) * 4 + 3] && moved.image.data[(10 * 300 + x) * 4];
  assert.equal(at(165), 0, 'the final camera position is captured'); assert.equal(at(100), 255);
  await evidence(info('panel-header'), page, 'whole'); assert.deepEqual([read('panel-header', 'whole').image.width, read('panel-header', 'whole').meta.view], [400, 'page']);
  await page.evaluate(() => { document.querySelector('[data-hp=dialog]').hidden = false; });
  await evidence(info('editor-plan'), page, 'dialog'); assert.equal(read('editor-plan', 'dialog').image.width, 400);
  await page.evaluate(() => { document.querySelector('[data-hp=dialog]').hidden = true; document.querySelector('canvas').hidden = false; });
  await evidence(info('editor-plan'), page, 'volume'); assert.match(read('editor-plan', 'volume').meta.viewOnly, /3D/);
  assert.equal(JSON.parse(readFileSync(join(out, 'environment.json'), 'utf8')).chromium, captureEnvironment(browser.version()).chromium);
});
