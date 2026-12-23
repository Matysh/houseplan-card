import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acceptedFrames, evidenceGalleries, previousEvidence, readEvidenceDiff, releaseEvidence, renderEvidence, renderGalleries } from '../lib/evidence.mjs';
import { initialReleaseState, reduceRelease } from '../lib/release.mjs';
import { runPlan } from '../lib/runner.mjs';

const H = letter => letter.repeat(64), sha = 'a'.repeat(40);
const frame = (name, status, hash = H('1'), extra = {}) => ({ frame: `admin/plan/${name}.png`, status, ...(status === 'missing' ? {} : { sha256: hash }), ...extra });
const diff = (frames, extra = {}) => ({ schema: 2, frames, ...extra });
const step = (evidence, extra = {}) => ({ id: 'e2e-beta-journeys', status: 'passed', evidence, ...extra });
const report = (steps, accepted = {}) => ({ results: steps, evidenceAccepted: accepted });
const unresolved = value => value.unresolved.map(row => [row.frame.split('/').at(-1), row.status, row.since, row.checked]);

test('diff results separate equal, open, view-only and excluded frames; damaged input is incomplete, never equal', () => {
  const value = readEvidenceDiff(diff([frame('same', 'same'), frame('moved', 'changed', H('2'), { ratio: 0.01 }), frame('gone', 'missing'),
    frame('volume', 'view-only'), frame('date', 'excluded')], { environment: { matches: false } }));
  assert.equal(value.status, 'complete'); assert.equal(value.foreignEnvironment, true);
  assert.deepEqual(value.unresolved.map(row => [row.status, row.sha256]), [['changed', H('2')], ['missing', null]]);
  assert.equal(value.settled.length, 3);
  for (const bad of [null, { schema: 1, frames: [] }, diff([{ frame: '../x.png', status: 'same', sha256: H('1') }]),
    diff([frame('a', 'unknown')]), diff([frame('a', 'changed', 'nope')]), diff([frame('a', 'same'), frame('a', 'same')])])
    assert.equal(readEvidenceDiff(bad).status, 'incomplete');
});

test('open differences keep their first version, survive releases that did not check them and close only by equality or acceptance', () => {
  const first = releaseEvidence(report([step(readEvidenceDiff(diff([frame('a', 'changed', H('2')), frame('b', 'new', H('3')), frame('c', 'missing')])))],
    { 'admin/plan/a.png': H('1'), 'admin/plan/c.png': H('9') }), { version: 'beta.1' });
  assert.deepEqual(unresolved(first), [['a.png', 'changed', 'beta.1', true], ['b.png', 'new', 'beta.1', true], ['c.png', 'missing', 'beta.1', true]]);
  // The picture changed again, but it has been open since beta.1; b and c were not in this selection.
  const second = releaseEvidence(report([step(readEvidenceDiff(diff([frame('a', 'changed', H('4'))])))],
    { 'admin/plan/a.png': H('1'), 'admin/plan/c.png': H('9') }), { previous: first, version: 'beta.2' });
  assert.deepEqual(unresolved(second), [['a.png', 'changed', 'beta.1', true], ['b.png', 'new', 'beta.1', false], ['c.png', 'missing', 'beta.1', false]]);
  // a is equal again, b was accepted byte for byte, and the disappearance of c was accepted.
  const third = releaseEvidence(report([step(readEvidenceDiff(diff([frame('a', 'same')])))],
    { 'admin/plan/a.png': H('1'), 'admin/plan/b.png': H('3') }), { previous: second, version: 'beta.3' });
  assert.deepEqual(third.unresolved, []); assert.equal(third.status, 'complete');
  // Another accepted picture does not close a different one.
  const other = releaseEvidence(report([step(readEvidenceDiff(diff([])))], { 'admin/plan/b.png': H('8') }), { previous: first, version: 'beta.2' });
  assert.ok(unresolved(other).some(row => row[0] === 'b.png'));
});

test('a difference that appears after an earlier one was accepted belongs to the release where it appeared', () => {
  const changed = hash => step(readEvidenceDiff(diff([frame('a', 'changed', hash)])));
  const first = releaseEvidence(report([changed(H('2'))], { 'admin/plan/a.png': H('1') }), { version: 'beta.1' });
  const after = accepted => unresolved(releaseEvidence(report([changed(H('4'))], accepted), { previous: first, version: 'beta.2' }));
  assert.deepEqual(after({ 'admin/plan/a.png': H('2') }), [['a.png', 'changed', 'beta.2', true]], 'the first picture was accepted');
  assert.deepEqual(after({ 'admin/plan/a.png': H('1') }), [['a.png', 'changed', 'beta.1', true]], 'nothing was accepted');
  assert.deepEqual(after(null), [['a.png', 'changed', 'beta.1', true]], 'an unavailable index proves no acceptance');
});

test('removing a frame from the accepted ones closes what an earlier release left of it, not a frame checked now', () => {
  const frames = [frame('a', 'changed', H('2')), frame('b', 'size', H('3')), frame('c', 'new', H('5'))];
  const known = { 'admin/plan/a.png': H('1'), 'admin/plan/b.png': H('1') };
  const first = releaseEvidence(report([step(readEvidenceDiff(diff(frames)))], known), { version: 'beta.1' });
  const later = (accepted, now = []) => unresolved(releaseEvidence(report([step(readEvidenceDiff(diff(now)))], accepted), { previous: first, version: 'beta.2' }));
  // A new frame was never accepted: its absence from the index says nothing.
  assert.deepEqual(later({}), [['c.png', 'new', 'beta.1', false]]);
  assert.equal(later(known).length, 3); assert.equal(later(null).length, 3);
  assert.deepEqual(later({}, [frame('a', 'changed', H('2'))])[0], ['a.png', 'changed', 'beta.2', true]);
});

test('galleries are named for the run and stay out of release data', () => {
  const gallery = '/home/me/work/artifacts/evidence-diff/index.html';
  const run = report([step({ ...readEvidenceDiff(diff([frame('a', 'changed', H('2'))])), gallery }),
    step({ schema: 1, status: 'incomplete', reason: 'сбой' }, { id: 'e2e-beta-upgrade' })]);
  assert.deepEqual(evidenceGalleries(run), [{ step: 'e2e-beta-journeys', path: gallery }]);
  assert.match(renderGalleries(evidenceGalleries(run)), /e2e-beta-journeys: \/home\/me\/work\/artifacts\/evidence-diff\/index\.html\n$/);
  assert.match(renderGalleries(evidenceGalleries(run), { exists: () => false }), /index\.html \(файл прежнего прогона удалён\)/);
  assert.equal(renderGalleries(evidenceGalleries(report([step(undefined)]))), '');
  const evidence = releaseEvidence(run, { version: 'v' });
  assert.doesNotMatch(JSON.stringify(evidence) + renderEvidence(evidence), /home\/me|evidence-diff/);
});

test('a reused result honours a later acceptance; an unavailable index is incomplete and closes nothing', () => {
  const evidence = readEvidenceDiff(diff([frame('a', 'changed', H('2'))]));
  assert.deepEqual(releaseEvidence(report([step(evidence, { status: 'reused' })], { 'admin/plan/a.png': H('2') }), { version: 'v' }).unresolved, []);
  const absent = releaseEvidence(report([step(evidence)], null), { version: 'v' });
  assert.equal(absent.status, 'incomplete'); assert.equal(absent.unresolved.length, 1);
  assert.equal(acceptedFrames({ frames: {} }), null);
  assert.equal(releaseEvidence({ results: [{ id: 'units', status: 'passed' }] }), null, 'a set without HA E2E claims nothing');
});

test('the report names incomplete comparisons, unchecked differences and versions without claiming equality', () => {
  const failed = releaseEvidence(report([step({ schema: 1, status: 'incomplete', reason: 'сравнение кадров завершилось ошибкой' }), step(undefined, { id: 'e2e-beta-upgrade' })]), { version: 'v2' });
  const text = renderEvidence(failed);
  assert.match(text, /Сравнение не завершено/); assert.match(text, /e2e-beta-upgrade/); assert.doesNotMatch(text, /^Неразобранных отличий нет/m);
  const open = releaseEvidence(report([step(readEvidenceDiff(diff([frame('a', 'changed', H('2'), { ratio: 0.0123 })])))]), { version: 'v2.2.0-beta.6' });
  assert.match(renderEvidence(open), /admin\/plan\/a\.png \| изменился, 1\.23 % \| v2\.2\.0-beta\.6/);
  assert.match(renderEvidence(releaseEvidence(report([step(readEvidenceDiff(diff([])))], { 'admin/plan/a.png': H('1') }), { previous: open, version: 'next' })), /в этом выпуске не проверялся/);
});

test('release state carries differences from beta to stable without affecting readiness; publication accepts nothing', () => {
  let state = initialReleaseState({ stable: null }), id = 0;
  const event = (candidate, value) => { state = reduceRelease(state, { id: `e${++id}`, candidate, ...value }); };
  const evidence = readEvidenceDiff(diff([frame('a', 'changed', H('2'))]));
  const run = (kind, version) => ({ schema: 1, id: `run-${kind}`, event: kind, version, materialSha: sha, materialClean: true, finishedAt: '2026-12-23T00:00:00Z',
    reportPath: 'report.json', status: 'passed', results: [step({ ...evidence, gallery: '/private-workspace/index.html' })], evidenceAccepted: { 'admin/plan/a.png': H('1') } });
  event('beta', { type: 'create', kind: 'beta', branch: 'release/beta', sourceSha: sha });
  event('beta', { type: 'runner-report', report: run('beta', 'v1-beta.1') });
  assert.doesNotMatch(JSON.stringify(state), /private-workspace/, 'local gallery paths do not reach the published state');
  assert.equal(state.candidates.beta.runner.ready, true); assert.deepEqual(state.candidates.beta.runner.failed, []);
  assert.equal(previousEvidence(state, 'stable'), null, 'an unpublished candidate is not history');
  Object.assign(state.candidates.beta, { status: 'published' }); state.active = null;
  state.published.beta = { id: 'beta', sha, tag: 'v1-beta.1' };
  event('stable', { type: 'create', kind: 'stable', branch: 'release/stable', sourceSha: sha });
  event('stable', { type: 'runner-report', report: run('stable', 'v1') });
  assert.equal(state.candidates.stable.runner.ready, true);
  assert.deepEqual(unresolved(state.candidates.stable.evidence), [['a.png', 'changed', 'v1-beta.1', true]]);
  event('stable', { type: 'fix', sha: 'b'.repeat(40) });
  assert.equal(state.candidates.stable.evidence, undefined, 'evidence belongs to the tested commit');
});

test('runner keeps comparison data through result reuse and reads the current accepted index', async t => {
  const root = mkdtempSync(join(tmpdir(), 'hp-evidence-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  const e2eRoot = join(root, 'e2e'), work = join(root, 'work');
  mkdirSync(join(e2eRoot, 'evidence/accepted'), { recursive: true }); mkdirSync(work);
  const evidence = readEvidenceDiff(diff([frame('a', 'changed', H('2'))]));
  writeFileSync(join(e2eRoot, 'step.mjs'), `console.log('PROCESS_NEXT_RESULT ' + JSON.stringify(${JSON.stringify({ status: 'passed', tests: 1, passed: 1, failed: 0, skipped: 0, evidence })}))`);
  const plan = { name: 'beta', event: 'beta', scope: { version: 'v1' }, steps: [{ id: 'e2e-beta-journeys', name: 'HA', cwd: 'e2e', command: ['node', 'step.mjs'], inputs: ['step.mjs'] }] };
  const options = { root: work, e2eRoot, stateDir: join(root, 'state') };
  const first = await runPlan(plan, options);
  assert.equal(first.status, 'passed'); assert.equal(first.evidenceAccepted, null); assert.equal(first.version, 'v1');
  writeFileSync(join(e2eRoot, 'evidence/accepted/index.json'), JSON.stringify({ schema: 1, frames: { 'admin/plan/a.png': { sha256: H('2') } } }));
  const second = await runPlan(plan, options);
  assert.equal(second.results[0].status, 'reused'); assert.deepEqual(second.results[0].evidence, evidence);
  assert.deepEqual(releaseEvidence(second, { version: 'v1' }).unresolved, []);
});
