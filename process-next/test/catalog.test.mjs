import { planRequirements } from '../lib/task-selection.mjs';
import test from 'node:test';
import { inputIdentity } from '../lib/storage.mjs';
import { GOLDEN_CAPTURE_INPUTS } from '../../scripts/source-fingerprint.mjs';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { runBackendQuality } from '../catalog/backend-quality.mjs';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planProfile, discoverReleaseTests, inventory, CRITICAL_NODE, BETA_SMOKES, BETA_GOLDEN, BETA_E2E } from '../lib/catalog.mjs';
import { classifyRun } from '../lib/runner.mjs';
import { selectExact, BETA_PANEL_GOLDEN, BETA_LOVELACE_GOLDEN, BETA_STATIC_GOLDEN, GOLDEN_ADDITIONS } from '../catalog/selections.mjs';
import { prepareGoldenSelection, goldenHarnessScenario, goldenRunSelection } from '../catalog/golden-selection.mjs';
import { GOLDEN_SCENARIOS } from '../../demo/golden/matrix.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
test('Python-backed browser witnesses bind backend changes without adding HA or pytest gates', async () => {
  for (const file of ['demo/smoke_wall_node_python_roundtrip.mjs', 'demo/smoke_wall_face_lineage.mjs', 'demo/smoke_wall_face_room_split.mjs']) {
    const plan = await planProfile({ root, event: 'task', layer: 'product', areaTests: [file] });
    const smoke = plan.steps.find(step => step.id.startsWith('smoke:'));
    assert.ok(smoke.inputs.includes('custom_components/houseplan/**/*.py'));
    assert.ok(smoke.inputs.includes('.python-version'));
    assert.deepEqual(smoke.command, ['node', file]);
    assert.deepEqual(smoke.requires, ['demo-assets', 'test-build']);
    assert.equal(plan.steps.some(step => /backend|e2e/.test(step.id)), false);
  }
  const ordinary = await planProfile({ root, event: 'task', layer: 'product', areaTests: ['demo/smoke_summary_weather.mjs'] });
  assert.equal(ordinary.steps.find(step => step.id.startsWith('smoke:')).inputs.includes('custom_components/houseplan/**/*.py'), false);
  const unit = await planProfile({ root, event: 'task', layer: 'product', areaTests: ['test/room-write-python.test.mjs'] });
  assert.ok(unit.steps.find(step => step.id.startsWith('affected-node:')).inputs.includes('custom_components/houseplan/**/*.py'));
});
test('#1739 task preparation writes only ignored, untracked outputs', async () => {
  // A tracked output turns every S6 run into a dirty checkout and blocks a repeated finish.
  const plan = await planProfile({ root, issue: 1105 });
  const outputs = plan.steps.filter(item => ['product-build', 'test-build', 'demo-assets'].includes(item.id)).flatMap(item => item.outputs);
  assert.ok(outputs.includes('demo/srv/assets/icons.js'));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  assert.equal(git('ls-files', '--', ...outputs), '', 'preparation outputs must not be tracked');
  // Patterns such as `dir/` match only directories, so directory outputs are probed through a child path.
  const probes = outputs.map(path => /\.\w+$/.test(path) ? path : `${path}/probe.js`);
  const ignored = git('check-ignore', '--no-index', '--', ...probes).split('\n').filter(Boolean);
  assert.deepEqual(ignored.sort(), probes.sort(), 'every preparation output must be ignored');
});
test('pure docs creates no preparation, test or unavailable gate, including after-review', async () => {
  const plan = await planProfile({ root, event: 'fix', layer: 'docs', issue: 1105, areaTests: ['not-a-file'] });
  assert.deepEqual(plan.steps, []);
  assert.match(plan.name, /правки после ревью/);
});

test('product minimum builds once, protects data/rights and opens one saved View', async () => {
  const plan = await planProfile({ root, issue: 1105 });
  assert.equal(plan.steps.filter(item => item.id === 'product-build').length, 1);
  const critical = plan.steps.find(item => item.id === 'critical-data-rights');
  assert.deepEqual(critical.command.slice(3), CRITICAL_NODE);
  assert.equal(CRITICAL_NODE.length, 8);
  assert.deepEqual(plan.steps.find(item => item.id === 'startup-view').requires, ['demo-assets']);
  assert.equal(plan.steps.filter(item => item.id.startsWith('smoke:')).length, 0);
  assert.ok(plan.steps.find(item => item.id === 'test-build').outputs.includes('test-build'));
  assert.ok(plan.steps.find(item => item.id === 'product-build').outputs.length);
  const demo = plan.steps.find(item => item.id === 'demo-assets');
  assert.ok(demo.outputs.includes('demo/srv/assets/icons.js'));
  for (const input of ['demo/gen_icons.mjs', ['src', 'houseplan-card.ts'].join('/'), 'demo/fixtures/sun-transparent.json', 'demo/srv/demo.html'])
    assert.ok(demo.inputs.includes(input), `icon fixture preparation must notice ${input}`);
  assert.ok(!demo.inputs.includes(['demo', 'srv', 'assets', 'houseplan-assets.json'].join('/')));
  assert.ok(!demo.inputs.includes(['demo', '**', '*.json'].join('/')));
});

test('infrastructure checks only changed syntax and selected mechanism, with no product preparation', async () => {
  const temp = await mkdtemp(resolve(tmpdir(), 'hp-catalog-'));
  try {
    await mkdir(resolve(temp, 'scripts')); await mkdir(resolve(temp, 'test'));
    await writeFile(resolve(temp, 'scripts/queue.mjs'), 'export const queue = 1;');
    await writeFile(resolve(temp, 'test/queue.test.mjs'), '');
    const plan = await planProfile({ root: temp, layer: 'infra', changedFiles: ['scripts/queue.mjs'], areaTests: ['test/queue.test.mjs'] });
    assert.deepEqual(plan.steps.map(item => item.id.split(':')[0]), ['infra-syntax', 'infra-behavior']);
    assert.deepEqual(plan.steps[1].command, ['node', '--test', '--test-reporter=tap', 'test/queue.test.mjs']);
    assert.ok(plan.steps.every(item => !item.inputs.some(path => path.startsWith('src/'))));
    await assert.rejects(planProfile({ root: temp, layer: 'infra', areaTests: ['../outside.test.mjs'] }), /relative path/);
  } finally { await rm(temp, { recursive: true, force: true }); }
});

test('infrastructure can check finish and its planner without consuming declared product outputs', async () => {
  const plan = await planProfile({ root, layer: 'infra',
    changedFiles: ['process-next/cli.mjs', 'process-next/remote.mjs', 'process-next/lib/catalog.mjs'],
    areaTests: ['process-next/test/remote.test.mjs', 'process-next/test/catalog.test.mjs', 'process-next/test/runner.test.mjs'] });
  assert.equal(plan.steps[0].id,'infra-syntax');
  assert.ok(plan.steps.slice(1).every(s=>s.id.startsWith('infra-behavior:')));
  for(const file of ['process-next/test/remote.test.mjs','process-next/test/catalog.test.mjs','process-next/test/runner.test.mjs'])assert.ok(plan.steps.some(s=>s.command.includes(file)),'explicit mechanism test remains selected');
  assert.ok(plan.steps.every(item => item.requires.length === 0));
  assert.ok(plan.steps[1].inputs.includes('process-next/lib/catalog.mjs'));
  assert.ok(plan.steps.every(item => !item.inputs.includes(['demo', '**', '*.json'].join('/'))),
    'negative metadata assertions must not include generated manifests in source identities');
  // Actual artifact consumers must still declare preparation; only catalog declarations are metadata.
  await assert.rejects(planProfile({ root, layer: 'infra', areaTests: ['test/bundle-assets.test.mjs'] }), /prepared product artifacts/);
});

test('#1196 a transitive built-manifest reader declares its producer even before dist exists', async () => {
  const temp = await mkdtemp(resolve(tmpdir(), 'hp-built-reader-'));
  try {
    await mkdir(resolve(temp, 'scripts')); await mkdir(resolve(temp, 'test'));
    const manifest = ['dist', 'houseplan-assets.json'].join('/');
    const helper = 'scripts/read-built.mjs', consumer = 'test/built-asset.test.mjs';
    await writeFile(resolve(temp, helper), `import { readFileSync } from 'node:fs';\nexport const read = () => readFileSync(${JSON.stringify(manifest)}, 'utf8');\n`);
    await writeFile(resolve(temp, consumer), "import { read } from '../scripts/read-built.mjs';\n");
    const plan = await planProfile({ root: temp, areaTests: [consumer] });
    const check = plan.steps.find(item => item.id.startsWith('affected-node:'));
    assert.ok(check.inputs.includes(helper), 'the imported reader stays in the source identity');
    assert.ok(check.requires.includes('product-build'), 'built-manifest consumer waits for product-build');
    assert.ok(!check.inputs.includes(manifest), 'generated manifest is not a source/cache input');
    const metadataTest = 'test/metadata.test.mjs';
    await writeFile(resolve(temp, metadataTest), 'export {};\n');
    const infra = await planProfile({ root: temp, layer: 'infra', changedFiles: [helper], areaTests: [metadataTest] });
    assert.deepEqual(infra.steps.map(item => item.id.split(':')[0]), ['infra-syntax', 'infra-behavior']);
    assert.ok(infra.steps[0].inputs.includes(helper),'changed tooling is hashed by syntax');
    assert.ok(!infra.steps[1].inputs.includes(helper),'unread tooling does not invalidate an independent behavior unit');
    assert.ok(infra.steps.every(item => item.requires.length === 0), 'hashing/syntax does not execute changed code');
    await assert.rejects(planProfile({ root: temp, layer: 'infra', areaTests: [consumer] }), /prepared product artifacts/);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
test('beta uses approved files, one narrowed permission run and panel-first visual selection', async () => {
  const plan = await planProfile({ root, event: 'beta', version: '1.85.0-beta.1' });
  assert.equal(BETA_SMOKES.length, 13); assert.equal(BETA_GOLDEN.length, 78); assert.equal(BETA_E2E.length, 14);
  assert.equal(Object.values(GOLDEN_ADDITIONS).flat().length, 53);
  assert.equal(plan.steps.filter(item => item.id.startsWith('smoke:')).length, 13);
  assert.deepEqual(BETA_SMOKES.find(item => item.file.includes('view_edit_permissions')).args, ['--only=late']);
  const { beta } = prepareGoldenSelection(GOLDEN_SCENARIOS);
  assert.equal(beta.filter(scene => scene.panelHost).length, 64);
  assert.equal(beta.filter(scene => !scene.panelHost && !scene.staticWallOpenings).length, 13);
  assert.equal(beta.filter(scene => scene.staticWallOpenings).length, 1);
  const golden = plan.steps.find(item => item.id === 'golden-beta');
  assert.ok(golden.inputs.includes('process-next/catalog/golden-selection.mjs'));
  assert.ok(golden.inputs.includes('process-next/catalog/selections.mjs'));
  for (const check of plan.steps.filter(item => item.id.startsWith('smoke:') || item.id === 'golden-beta')) {
    assert.ok(check.inputs.includes('process-next/catalog/prepare.mjs'), `${check.id} must notice preparation implementation changes`);
    assert.ok(check.preparationCommands.some(item => item.id === 'product-build'));
  }
  assert.ok(!plan.steps.some(item => item.id === 'backend-coverage-threshold' || item.id === 'converters-stable'));
  assert.ok(plan.steps.filter(item => item.id.startsWith('e2e-')).every(item => item.command === null && item.unavailable && !item.diagnostic));
  assert.ok(plan.steps.every(item => item.inputs.every(path => !/^dist(?:\/|$)|^artifacts(?:\/|$)|__pycache__/.test(path))), 'generated artifacts must not invalidate source identities');
  const assetConsumer = plan.steps.find(item => item.command?.includes('test/bundle-assets.test.mjs'));
  assert.ok(assetConsumer.requires.includes('product-build'), 'tests reading built assets wait for the actual producer');
});

test('panel variants keep fixture contracts, own baseline IDs, and replace the old host in stable', () => {
  const { beta, rest, all } = prepareGoldenSelection(GOLDEN_SCENARIOS);
  assert.equal(all.length, GOLDEN_SCENARIOS.length);
  assert.equal(new Set([...beta, ...rest].map(scene => scene.id)).size, all.length);
  assert.deepEqual(beta.filter(scene => scene.panelHost).map(scene => scene.id), BETA_PANEL_GOLDEN);
  assert.deepEqual(beta.filter(scene => !scene.panelHost && !scene.staticWallOpenings).map(scene => scene.id), BETA_LOVELACE_GOLDEN);
  assert.deepEqual(beta.filter(scene => scene.staticWallOpenings).map(scene => scene.id), BETA_STATIC_GOLDEN);
  assert.ok(beta.some(scene => scene.panelHost && scene.viewport.width === 390 && !scene.panelKioskUrl));
  for (const mode of ['plan', 'devices', 'decor']) assert.ok(beta.some(scene => scene.panelHost && scene.mode === mode));
  for (const variant of beta.filter(scene => scene.sourceSceneId)) {
    const source = GOLDEN_SCENARIOS.find(scene => scene.id === variant.sourceSceneId);
    assert.deepEqual(variant, { ...source, id: `panel-${source.id}`, panelHost: true, sourceSceneId: source.id });
    assert.ok(!all.some(scene => scene.id === source.id), 'no duplicate full Lovelace matrix');
    assert.ok(!GOLDEN_SCENARIOS.some(scene => scene.id === variant.id), 'never silently reuse a card PNG');
    assert.ok(!source.panelHost, 'active matrix not mutated');
    assert.equal(variant.iconSize, undefined, 'panel must not silently drop public card configuration');
    assert.equal(variant.rotation, undefined);
    assert.ok(!variant.kiosk && !variant.firstSpace && !variant.batteryBoard);
    const runtime = goldenHarnessScenario(variant);
    assert.deepEqual(runtime, { ...variant, id: source.id });
    assert.equal(variant.id, `panel-${source.id}`, 'runtime alias must not change baseline identity');
  }
  const opening = beta.find(scene => scene.sourceSceneId === 'opening-placement-door-thick-wall-dark');
  assert.equal(goldenHarnessScenario(opening).id, 'opening-placement-door-thick-wall-dark', 'retain ID-keyed settle/repaint');
});

test('exact selectors reject renamed, duplicated and file/title cross-product journeys', () => {
  const chosen = [{ file: 'a', title: 'Save' }, { file: 'b', title: 'Copy' }];
  assert.deepEqual(selectExact([...chosen, { file: 'a', title: 'Save later' }], chosen), chosen);
  assert.throws(() => selectExact([{ file: 'a', title: 'Copy' }, { file: 'b', title: 'Save' }], chosen), /exactly one/);
  assert.throws(() => selectExact([chosen[0], chosen[0]], [chosen[0]]), /found 2/);
  assert.throws(() => selectExact(chosen, []), /nonempty/);
});

test('addressed golden verification uses the canonical panel identity without widening the run', () => {
  const { beta, rest } = prepareGoldenSelection(GOLDEN_SCENARIOS);
  const panel = beta.find(scene => scene.sourceSceneId);
  const selected = goldenRunSelection(GOLDEN_SCENARIOS, [`--scenario=${panel.id}`, '--mode=verify']);
  assert.deepEqual(selected.scenarios, [panel]);
  assert.throws(() => goldenRunSelection(GOLDEN_SCENARIOS, [`--scenario=${panel.sourceSceneId}`]), /Unknown or empty/);
  assert.throws(() => goldenRunSelection(GOLDEN_SCENARIOS, ['--selection=beta', `--scenario=${rest[0].id}`]), /Unknown or empty/);
  assert.deepEqual(goldenRunSelection(GOLDEN_SCENARIOS, ['--selection=beta', '--mode=capture']).scenarios, beta);
});

test('stable retains beta identities for reuse and separates converter failure from the core', async () => {
  const beta = await planProfile({ root, event: 'beta' });
  const stable = await planProfile({ root, event: 'stable' });
  for (const id of ['product-build', 'product-node:devices', 'product-backend', 'golden-beta']) {
    assert.deepEqual(stable.steps.find(item => item.id === id), beta.steps.find(item => item.id === id));
  }
  const diagnostic = stable.steps.find(item => item.id === 'converters-stable');
  assert.equal(diagnostic.command, null); assert.equal(diagnostic.diagnostic, true); assert.match(diagnostic.unavailable, /prerequisites/);
  assert.ok(stable.steps.some(item => item.id === 'backend-coverage-threshold'));
  const site = stable.steps.find(item => item.id === 'site-release');
  const demo = stable.steps.find(item => item.id === 'demo-assets');
  const version = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8')).version;
  if (/^\d+\.\d+\.\d+$/.test(version)) {
    assert.ok(site && site.exclusive && !site.diagnostic);
    assert.deepEqual(site.requires, ['release-package', 'test-build']);
    assert.ok(demo.after.includes(site.id), 'site packaging precedes regeneration of tracked demo icons');
    assert.ok(!demo.requires.includes(site.id), 'site failure does not prevent independent browser checks');
    assert.equal(site.outputs.length, 3);
  } else {
    assert.ok(!site);
    assert.ok(!demo.after?.includes('site-release'));
  }
  assert.ok(!beta.steps.some(item => item.id === 'site-release'));
  assert.ok(!stable.steps.some(item => item.id.startsWith('mutation') || item.id === 'infra-behavior'));
});

test('#2002 a failed mutation part makes its own run failed, not passed', async () => {
  const profile = await planProfile({ root, event: 'mutation', mutationShard: '1/7' });
  const outcome = status => classifyRun(profile.steps.map(item => ({ ...item, status: item.id === 'mutation-shard' ? status : 'passed' })));
  assert.equal(outcome('failed'), 'failed'); assert.equal(outcome('passed'), 'passed');
});

test('#2002 syntax and backend quality record a red item and still check the rest', async t => {
  const dir = await mkdtemp(resolve(tmpdir(), 'red-continues-')); t.after(() => rm(dir, { recursive: true, force: true }));
  const files = ['a.json', 'b.json', 'c.json'].map(name => resolve(dir, name));
  for (const [index, text] of ['{', '{}', ']'].entries()) await writeFile(files[index], text);
  const run = spawnSync(process.execPath, [resolve(root, 'process-next/catalog/syntax.mjs'), ...files], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.ok(run.stdout.includes(`failed: ${files[0]}, ${files[2]}`), run.stdout);
  const tools = [];
  assert.throws(() => runBackendQuality(['custom_components/houseplan/const.py'], { root,
    execute: (_command, args) => { tools.push(args[1]); return { status: 1 }; } }), /ruff failed .*mypy failed/);
  assert.deepEqual(tools, ['ruff', 'mypy']);
});

test('release discovery excludes the retired process and addressed infrastructure tests', () => {
  const rows = inventory.entries.filter(row => row.kind === 'infrastructure');
  assert.ok(rows.some(row => row.decision === 'retire'));
  assert.ok(rows.every(row => row.automaticReleaseRun === false));
  const discovered = new Set(discoverReleaseTests(root).map(row => row.path));
  assert.ok(rows.every(row => !discovered.has(row.path)));
  assert.equal(inventory.entries.find(row => row.path === 'test/plan-converter.test.mjs').kind, 'product');
  assert.equal(inventory.entries.find(row => row.path === 'test/converter-consumers.test.mjs').kind, 'converter');
});

test('#1979 beta and stable report the real homes as one row of their own', async () => {
  const homes = JSON.parse(await readFile(resolve(root, 'test/fixtures/plan-corpus/passports.json'), 'utf8'));
  const refused = homes.filter(home => home.outcome === 'obsolete_plan_format').length;
  for (const event of ['beta', 'stable']) {
    const { steps } = await planProfile({ root, event, version: '9.9.9' });
    const row = steps.find(item => item.id === 'plan-corpus'), file = 'tests_backend/test_ha_plan_corpus.py';
    assert.equal(row.name, `Настоящие планы прошлых версий: принято ${homes.length - refused}, отклонено ${refused}, сверка с паспортами`);
    assert.ok(row.command.includes(file) && !row.diagnostic);
    assert.ok(!steps.find(item => item.id === 'product-backend').command.includes(file));
  }
});

test('new product/backend/browser tests are discovered without regenerating the migration snapshot', async t => {
  const temp = await mkdtemp(resolve(tmpdir(), 'hp-discovery-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  for (const dir of ['test', 'tests_backend', 'demo']) await mkdir(resolve(temp, dir));
  for (const file of ['test/future.test.mjs', 'tests_backend/test_future.py', 'demo/smoke_future.mjs', 'test/action-pins.test.mjs']) await writeFile(resolve(temp, file), '');
  const rows = discoverReleaseTests(temp);
  assert.deepEqual(rows.map(row => row.kind), ['product', 'backend', 'browser']);
  assert.ok(!rows.some(row => row.path.includes('action-pins')));
  const stable = await planProfile({ root, event: 'stable' });
  const metric = stable.steps.find(step => step.id === 'release-measurements');
  assert.ok(metric.command && metric.diagnostic && metric.alwaysRun && metric.exclusive);
  assert.ok(metric.requires.includes('release-package') && metric.requires.includes('demo-assets'));
  const ship = await planProfile({ root, track: 'ship', issue: 1105 });
  assert.match(ship.name, /перед слиянием/);
});

test('timing smoke checks run without competing steps in task and stable plans', async () => {
  // These are planner metadata, not imports/reads of the browser programs.
  const files=['selective_invalidation_history0','selective_invalidation_history320','selective_invalidation_inactive',
    'selective_invalidation_visible','wall_node_connected'].map(name=>'demo/smoke_'+name+'.mjs');
  const summaryFile = ['demo', 'smoke_summary_panel.mjs'].join('/');
  const batteryFile = 'demo/smoke_device_battery_performance.mjs';
  const summaryMotionFile = 'demo/smoke_summary_camera_motion.mjs';
  const daycycleFile = 'demo/smoke_daycycle_raster.mjs';
  const coldProjectionFile = 'demo/smoke_projection_cold_view_camera.mjs';
  const freeCameraFile = 'demo/smoke_plan_3d_free_camera.mjs';
  const modelResumeFile = 'demo/smoke_plan_3d_model_resume.mjs';
  const software3dFiles = ['camera_handoff', 'led_strip_3d', 'live_pan_coverage', 'mode_transition', 'plan_3d_marker_height'].map(name => `demo/smoke_${name}.mjs`);
  const expected = [...files, ...software3dFiles, summaryFile, summaryMotionFile, batteryFile, daycycleFile, coldProjectionFile, freeCameraFile, modelResumeFile].map(f=>`smoke:${f.replace('demo/','').replace('.mjs','')}`).sort();
  for(const event of ['task','stable']) {
    const p=await planProfile({root,event,areaTests:[...files,...software3dFiles,summaryFile,summaryMotionFile,batteryFile,daycycleFile,coldProjectionFile,freeCameraFile,modelResumeFile,['demo','smoke_summary_weather.mjs'].join('/')],version:'1.84.0'});
    assert.deepEqual(p.steps.filter(s=>s.exclusive && s.id.startsWith('smoke:')).map(s=>s.id).sort(),expected);
    for(const file of files)assert.deepEqual(p.steps.find(s=>s.command?.[1]===file).command,['node',file,'--diagnostic-timing']);
    assert.deepEqual(p.steps.find(s => s.command?.[1] === summaryFile).command, ['node', summaryFile]);
    const battery = p.steps.find(s => s.command?.[1] === batteryFile);
    assert.deepEqual(battery.command, ['node', batteryFile]);
    assert.equal(!!battery.diagnostic, false);
    const daycycle = p.steps.find(s => s.command?.[1] === daycycleFile);
    assert.deepEqual(daycycle.command, ['node', daycycleFile]);
    assert.equal(!!daycycle.diagnostic, false);
    const coldProjection = p.steps.find(s => s.command?.[1] === coldProjectionFile);
    assert.deepEqual(coldProjection.command, ['node', coldProjectionFile]);
    assert.equal(!!coldProjection.diagnostic, false);
    const freeCamera = p.steps.find(s => s.command?.[1] === freeCameraFile);
    assert.deepEqual(freeCamera.command, ['node', freeCameraFile]);
    assert.equal(!!freeCamera.diagnostic, false);
    if(event==='task') assert.ok(p.steps.some(s=>s.id==='startup-view'&&!s.exclusive));
    assert.ok(p.steps.some(s=>s.id.startsWith('smoke:')&&!s.exclusive));
  }
});


test('capture source changes invalidate build/demo preparation, including local capture imports', async () => {
  const temp = await mkdtemp(resolve(tmpdir(), 'hp-capture-build-'));
  try {
    const runner = 'process-next/catalog/golden-runner.mjs';
    const child = 'process-next/catalog/floor-probe.mjs';
    await mkdir(resolve(temp, 'process-next/catalog'), { recursive: true });
    for (const file of GOLDEN_CAPTURE_INPUTS) await writeFile(resolve(temp, file), 'export const capture = 1;');
    await writeFile(resolve(temp, runner), "import './floor-probe.mjs';");
    await writeFile(resolve(temp, child), 'export const probe = 1;');
    const plan = await planProfile({ root: temp, event: 'task' });
    for (const id of ['product-build', 'demo-assets']) {
      const step = plan.steps.find(item => item.id === id);
      for (const file of [...GOLDEN_CAPTURE_INPUTS, child]) {
        const before = inputIdentity(temp, step.inputs).hash;
        await writeFile(resolve(temp, file), `export const changed = '${id}';`);
        assert.notEqual(inputIdentity(temp, step.inputs).hash, before, `${id} must notice ${file}`);
      }
      const before = inputIdentity(temp, step.inputs).hash;
      await writeFile(resolve(temp, 'process-next/catalog/unrelated-note.mjs'), 'export const note = 3;');
      assert.equal(inputIdentity(temp, step.inputs).hash, before, 'unrelated process sources do not invalidate preparation');
    }
  } finally { await rm(temp, { recursive: true, force: true }); }
});


test('#1603 task S6 adds backend quality for exactly changed existing backend sources', async () => {
  const temp = await mkdtemp(resolve(tmpdir(), 'hp-quality-1603-'));
  try {
    const directory = resolve(temp, 'custom_components/houseplan');
    await mkdir(directory, { recursive: true });
    for (const name of ['changed.py', 'untouched.py']) await writeFile(resolve(directory, name), 'value = 1;\n');
    const changed = 'custom_components/houseplan/changed.py';
    const plan = await planProfile({ root: temp, event: 'task', layer: 'infra', changedFiles: [changed, changed, 'custom_components/houseplan/removed.py'] });
    const quality = plan.steps.filter(item => item.id === 'backend-quality');
    assert.equal(quality.length, 1);
    assert.equal(planRequirements(plan).needsBackend, true);
    assert.equal(planRequirements(plan).needsPython, true);
    assert.deepEqual(quality[0].command, ['node', 'process-next/catalog/backend-quality.mjs', changed]);
    assert.ok(quality[0].inputs.includes('pyproject.toml'));
    assert.ok(!quality[0].inputs.some(file => file.endsWith('untouched.py')));
    assert.ok(!quality[0].inputs.some(file => file.endsWith('removed.py')));
    const docs = await planProfile({ root: temp, layer: 'docs', changedFiles: [changed] });
    assert.deepEqual(docs.steps, []);
    const noBackend = await planProfile({ root: temp, layer: 'infra' });
    assert.equal(noBackend.steps.some(item => item.id === 'backend-quality'), false);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
