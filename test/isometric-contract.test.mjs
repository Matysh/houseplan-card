import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { readAllStylesSource } from './styles-source.mjs';
import { createIsoStructuralSource, resolveIsoOpeningPanels,
  resolveIsoScene } from '../test-build/iso-scene-geometry.js';
import { ISO_OPENING_GEOMETRY_POLICY, buildIsoOpeningBasis } from '../test-build/iso-openings.js';
import { wallKey } from '../test-build/wall-thickness.js';

const card = readFileSync(new URL('../src/houseplan-card.ts', import.meta.url), 'utf8');
const labs = readFileSync(new URL('../src/labs.ts', import.meta.url), 'utf8');
const styles = readAllStylesSource();
const openings = readFileSync(new URL('../src/iso-openings.ts', import.meta.url), 'utf8');
const overlays = readFileSync(new URL('../src/iso-overlays.ts', import.meta.url), 'utf8');
const projection = readFileSync(new URL('../src/iso-projection.ts', import.meta.url), 'utf8');
const sceneGeometry = readFileSync(new URL('../src/iso-scene-geometry.ts', import.meta.url), 'utf8');
const cardPlan3d = readFileSync(new URL('../src/card-plan-3d.ts', import.meta.url), 'utf8');
const spatialRuntime = readFileSync(new URL('../src/plan-3d-runtime.ts', import.meta.url), 'utf8');
const editorRuntime = readFileSync(new URL('../src/houseplan-editor-runtime.ts', import.meta.url), 'utf8');
const packageJson = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
const spaceCard = readFileSync(new URL('../src/space-card.ts', import.meta.url), 'utf8');
const spaceRender = readFileSync(new URL('../src/space-render.ts', import.meta.url), 'utf8');
const goldenHarness = readFileSync(new URL('../demo/golden/harness.mjs', import.meta.url), 'utf8');
const contractSmoke = readFileSync(new URL('../demo/smoke_isometric_contract.mjs', import.meta.url), 'utf8');
const touchSmoke = readFileSync(new URL('../demo/smoke_isometric_live_touch.mjs', import.meta.url), 'utf8');
const serveHarness = readFileSync(new URL('../demo/serve.mjs', import.meta.url), 'utf8');
const isoRuntimeCompat = readFileSync(new URL('../demo/iso-runtime-compat.mjs', import.meta.url), 'utf8');

const section = (source, start, end) =>
  source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));

const styleBodiesFor = (...selectorParts) => [...styles.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter((match) => selectorParts.every((part) => match[1].includes(part)))
  .map((match) => match[2])
  .join('\n');

test('#649/#1516 the full plan surfaces share the saved 3D preference and static space cards stay flat', () => {
  const preference = section(card, 'private get _viewOverride()', 'private readonly _furnitureVolumeObserver');
  assert.match(preference, /const own = this\.panelHost \? undefined : this\._config\?\.view;\s*const view = validPlanView\(own\) \? own : this\._externalScreen\.view;/);
  assert.match(preference, /return validPlanView\(view\) \? view : undefined;/);
  assert.match(preference, /return view === undefined \? volumetricViewOf\(this\._settings\) : view === 'iso';/);
  assert.match(card, /return this\._mode === 'view' && this\._isoEnabled && this\._spaceDisplayForRender\(\)\.showBorders \? 'iso' : 'flat';/);
  assert.doesNotMatch(card, /data-hp="projection-toggle"|_viewPreference|houseplan_card_view_v1|_labsIso/,
    'no retired browser-local projection preference or alpha gate');
  assert.doesNotMatch(labs, /id: 'iso'/, 'the alpha registry no longer ships 2.5D');
  assert.match(card, /iso \? `projection-iso \$\{deviceThemeClass\(this\._renderPlanHass\)\}` : ''/);
  assert.doesNotMatch(card, /projection-\$\{projection\}/,
    'Flat/editor DOM must not gain a projection marker');
  assert.doesNotMatch(spaceCard, /hp-labs|iso-walls|projection-toggle|view\.volumetric/);
  assert.doesNotMatch(spaceRender, /hp-labs|iso-walls|projection-toggle|view\.volumetric/);
  assert.match(labs, /houseplan_card_alpha_v1/);
  assert.match(labs, /params\.getAll\('hp_alpha'\)/);
  assert.doesNotMatch(labs, /CARD_VERSION|houseplan_card_labs_v1|params\.getAll\('hp-labs'\)/);
});

test('3D uses the lazy runtime and the same geometry authority as the worker', () => {
  assert.match(spatialRuntime, /export \* from '\.\/iso-scene-geometry'/,
    'the lazy renderer must expose the same pure geometry implementation used by the worker');
  assert.equal([...cardPlan3d.matchAll(/await import\('\.\/plan-3d-runtime'\)/g)].length, 1);
  for (const module of ['plan-3d-runtime', 'iso-scene-geometry', 'iso-walls', 'iso-openings', 'iso-overlays']) {
    const valueImport = new RegExp(`import\\s+(?!type\\b)[^;]+from './${module}';`, 's');
    assert.doesNotMatch(card + cardPlan3d, valueImport, `${module} leaked into the eager card graph`);
    assert.doesNotMatch(editorRuntime, valueImport, `${module} leaked into the lazy editor graph`);
  }
  for (const module of ['iso-walls', 'iso-openings', 'iso-overlays'])
    assert.match(sceneGeometry, new RegExp(`from './${module}'`),
      `${module} must remain owned by the shared pure structural implementation`);
  assert.match(spatialRuntime, /import \{ resolveIsoDecorationLayers, resolveIsoOpeningPanels,[^\n]+from '\.\/iso-scene-geometry'/,
    'the lazy renderer consumes the shared geometry implementation, not duplicate producers');
  assert.doesNotMatch(sceneGeometry, /from ['"](?:lit|@mdi\/js)['"]/,
    'the worker-owned structural module must not import presentation assets');
  assert.match(cardPlan3d, /const ISO_RETRY_ASSET = '__HOUSEPLAN_ISO_RETRY_ASSET__'/);
  assert.match(spatialRuntime, /ISO_SCENE_RUNTIME_FINGERPRINT = '__HOUSEPLAN_SOURCE_FINGERPRINT__'/);
  assert.doesNotMatch(spatialRuntime, /iso-scene-render|renderIsoSunWash|IsoLightTransition/);
  assert.match(card, /if \(this\._isoEnabled\) void this\._ensureIsoSceneRuntime\(\)/);
});

test('Stage 4 browser harnesses await the lazy runtime and cold alpha-off skips its chunk', () => {
  for (const [label, source] of [
    ['contract smoke', contractSmoke],
    ['touch smoke', touchSmoke],
    ['golden harness', goldenHarness],
  ]) {
    assert.match(source, /await card\._ensureIsoSceneRuntime\(\)/,
      `${label} does not await the Stage 4 runtime`);
  }
  assert.match(contractSmoke,
    /cleanAlphaOffSkipsIsoRuntimeRequest = isoRuntimeRequests\(\) === 0/);
  assert.ok((contractSmoke.match(/startsWith\('projection-'\)/g) || []).length >= 3,
    'alpha-off, editor and removal witnesses must preserve the legacy Flat stage classes');
  assert.match(contractSmoke,
    /\/plan-3d-runtime-\[\^\/\]\+\\\.js/,
    'the cold-alpha guard must identify the generated lazy chunk, not generic requests');
});

test('every browser smoke that explicitly selects Iso waits for its lazy runtime', () => {
  const demo = new URL('../demo/', import.meta.url);
  const consumers = [];
  for (const name of readdirSync(demo).filter((item) => /^smoke_.*\.mjs$/.test(item))) {
    const source = readFileSync(new URL(name, demo), 'utf8');
    // #649: 2.5D is selected through the shared harness helper or the facade.
    if (!/__hpHarnessProjection\(\w+, 'iso'\)|setVolumetricView\(true\)/.test(source)) continue;
    consumers.push(name);
    assert.doesNotMatch(source, /_setProjection\(/, `${name} still selects 2.5D the pre-#649 way`);
    // The facade waits for `.stage.projection-iso`, which the card sets only
    // once the lazy runtime is installed (_effectiveProjection).
    assert.match(source, /await\s+(?:page\.evaluate\(\s*\(\s*\)\s*=>\s*)?(?:window\.)?(?:__hpHarnessProjection|__hpEnsureHarnessIsoRuntime|ensureIsoRuntime|(?:__hpTest|\w+)\.setVolumetricView)\(/,
      `${name} selects Iso without waiting for the lazy runtime`);
  }
  assert.ok(consumers.length >= 14, 'the guard unexpectedly lost known Iso smoke consumers');
  assert.match(isoRuntimeCompat, /window\.__hpHarnessProjection = async[\s\S]*?await window\.__hpEnsureHarnessIsoRuntime\(card\)/,
    'the shared projection helper must await the lazy runtime');
  assert.match(serveHarness,
    /installHarnessIsoRuntimeHelper\(page\)/,
    'the shared browser helper is not installed by the smoke launcher');
  assert.match(isoRuntimeCompat,
    /await ensure\.call\(card\)[\s\S]*?await card\.updateComplete[\s\S]*?requestAnimationFrame/,
    'the shared helper must await load and a painted settled frame');
});

test('3D paints one canvas under the interactive and accessible controls', () => {
  const projection = section(card, '<div class="iso-scene-surface"', '${\'\'/* docs/CANVAS.md §6');
  let previous = -1;
  for (const selector of ['floorTargets()', 'ledTargets()', 'canvas data-hp-plan-3d']) {
    const position = projection.indexOf(selector);
    assert.ok(position > previous, selector);
    previous = position;
  }
  assert.match(projection, /floorCamera\?\.perspective \? nothing : floorTargets\(\)/,
    'the affine camera preserves the transparent floor hit targets');
  assert.doesNotMatch(projection, /iso-underlay-svg|iso-shadows-svg|iso-walls-svg|iso-furniture-foreground/);
  assert.match(styles, /\.iso-scene-surface\s*\{[^}]*z-index:\s*1[;\s}]/);
  assert.match(styles, /\.devlayer\s*\{[\s\S]*?z-index:\s*6/);
  assert.doesNotMatch(card, /<foreignObject|data-hp-live-mask|iso-overlays-svg/);
});

test('2.5D treats wall-cut overlays and their floor shadows as separate visual planes', () => {
  for (const renderer of [
    "_renderDecorLayer(undefined, view, 'all', false, propertiesPreview?.decor)", '_renderRoomHoverFill(roomHover)', '_renderGlowLayer(space, disp, view)',
    '_renderSunRays(space)', '_renderOpenings(disp)',
    '_renderVacuums(this._renderVacuumDevices, view, space.id, perspectiveSize)',
  ]) assert.ok(card.includes(renderer), `missing ${renderer}`);
  const floorShadows = readFileSync(new URL('../src/iso-floor-shadows.ts', import.meta.url), 'utf8');
  assert.match(floorShadows, /const \[x, y\] = placement.floorScene/);
  assert.match(card, /isoPlacement\.visualScene\s*:\s*\[pos\.x, pos\.y\]/);
  assert.match(card, /isoPlacement \? isoPlacement\.visualScene : \[p\.x, p\.y\]/);
  assert.match(card, /isoPlacement\.visualScene\s*:\s*floorAnchor/);
  assert.doesNotMatch(card, /_scenePoint/);
  assert.doesNotMatch(readFileSync(new URL('../src/live-editor.ts', import.meta.url), 'utf8'), /_scenePoint/,
    'the live editor paints a dragged marker at its Flat point too');
  const vacuum = section(card, 'private _renderVacuums(', 'private _renderDevice(');
  assert.match(vacuum, /const point = \[cx, cy\]/);
  assert.doesNotMatch(vacuum, /visualScene|raisedScene|resolveIsoOverlayPlacement/);
  for (const kind of ['device', 'room-label', 'opening-lock'])
    assert.match(card, new RegExp(`data-hp-iso-overlay-kind=\\$\\{isoPlacement\\?\\.plane === 'raised' \\? '${kind}'`));
});

test('Stage 4 structural cache fingerprints geometry/camera/heights and excludes live paint', () => {
  assert.match(sceneGeometry, /flipH: !!opening\.flip_h/);
  assert.match(sceneGeometry, /flipV: !!opening\.flip_v/);
  assert.match(sceneGeometry, /const floorEdgeHeight = PLAN_FLOOR_EDGE_RENDER \* basis\.canonicalToScene/);
  assert.match(sceneGeometry, /const raisedHeight = PLAN_RAISED_OVERLAY_RENDER \* basis\.canonicalToScene/);
  assert.match(sceneGeometry, /camera: ISO_CAMERA,[\s\S]*?wallHeight,[\s\S]*?raisedHeight,[\s\S]*?floorEdgeHeight,[\s\S]*?algorithm: [1-9]\d*/);
  const source = section(sceneGeometry, 'export function createIsoStructuralSource', 'export interface ResolveIsoSceneInput');
  const roomProjection = section(sceneGeometry,
    'export function isoStructuralRoomGeometry', 'export type IsoStructuralOpeningHost');
  for (const field of ['id', 'x', 'y', 'w', 'h', 'poly', 'wall_ids'])
    assert.match(roomProjection, new RegExp(`${field}: room\\.${field}`));
  assert.doesNotMatch(roomProjection, /room\.(?:name|area|settings|open_to)/,
    'presentation and compatibility-only room fields must not invalidate structure');
  assert.match(source, /rooms: input\.space\.rooms\.map\(isoStructuralRoomGeometry\)/);
  assert.doesNotMatch(source, /rooms: input\.space\.rooms,/);
  assert.match(source, /openingHosts,[\s\S]*?openingGeometryPolicy,/);
  const hostProjection = section(sceneGeometry,
    'export function isoStructuralOpeningHost', 'export interface IsoStructuralSourceInput');
  for (const field of ['hostId: resolved.host.id', 't: resolved.t', 'depth: resolved.depth',
    'face: partitionOpeningFace']) assert.ok(hostProjection.includes(field), `missing ${field}`);
  const room = {id:'test',poly:[[0,0],[100,0],[100,100],[0,100]]};
  const input = {space:{id:'floor',rooms:[room],partitions:[],wall_columns:[],wall_segments:[],room_drafts:[]},
    openings:[{id:'window',type:'window',rx:50,ry:0,rlen:20,angle:0}],
    walls:[{key:wallKey([0,0],[100,0],1),cm:20}],openCuts:[],
    roomOpenings:()=>[{x:50,y:0,length:20,angle:0}],partitionCuts:()=>[],onBuild:()=>{},gridPitch:5,cellCm:5,coordinateScale:1,wallKeyPitch:1};
  const policy = ISO_OPENING_GEOMETRY_POLICY;
  const normal = createIsoStructuralSource(input);
  assert.notEqual(createIsoStructuralSource(input, {...policy,revision:policy.revision+1}).key, normal.key);
  const thicker = createIsoStructuralSource(input, {...policy,leafThicknessRatio:2*policy.leafThicknessRatio});
  assert.notEqual(thicker.key, normal.key);
  assert.equal(thicker.build().openings[0].leafThickness, 2*normal.build().openings[0].leafThickness);
  assert.ok(normal.build().openingSurfaces.length > 0);
  const cache = new Map();
  const renderScene = () => resolveIsoScene({source:normal, cache, cellCm:5, liveFrame:{x:0,y:0,w:100,h:100}});
  const closed = renderScene(), opened = renderScene();
  assert.equal(opened.geometry, closed.geometry);
  const panels = (scene, amount) => resolveIsoOpeningPanels({panels:true}, scene, input.openings, () => amount);
  assert.notDeepEqual(panels(closed, 0), panels(opened, 1));
  assert.match(openings, /openingLeafOriginOffset\(input\.type, input\.face, 'iso-volume'\)/,
    'Iso consumes the shared ground-plane placement authority');
  for (const face of [{ ox:20, oy:0, cm:20, side:1 }, { ox:0, oy:20, cm:20, side:1 }]) {
    for (const type of ['door','gate','window']) {
      const basis=buildIsoOpeningBasis({id:'placement-contract',sourceIndex:0,type,
        x:50,y:50,angle:0,length:100,flipH:false,flipV:false,face});
      assert.deepEqual(basis.axis.center,[50,50]);
      const hinge = type === 'window' ? [0,50] : type === 'door' ? [0,30] : [face.ox,50+face.oy];
      assert.deepEqual(basis.leaves[0].hinge, hinge,
        'the door swings toward negative Y, the gate uses its existing face and the window stays centred');
    }
  }
  assert.match(openings, /policy\.gateTurnDeg[\s\S]*?policy\.gateTopRatio/);
  assert.match(openings, /policy\.windowSashBottomRatio[\s\S]*?policy\.windowSashTopRatio/);
  const fixedWindow = { id: 'physical-glass', sourceIndex: 0, type: 'window',
    x: 50, y: 50, length: 100, angle: 0, flipH: false, flipV: false,
    sill_height_cm: 40, height_cm: 100, face: { ox: 0, oy: 10, cm: 20, side: 1 } };
  const clipped = buildIsoOpeningBasis(fixedWindow, 110);
  const raised = buildIsoOpeningBasis(fixedWindow, 180);
  assert.deepEqual([clipped.windowProfile.glassBottom, clipped.windowProfile.glassTop, clipped.actualTop], [40, 110, 140]);
  assert.deepEqual([raised.windowProfile.glassBottom, raised.windowProfile.glassTop, raised.actualTop], [40, 140, 140]);
  assert.ok(buildIsoOpeningBasis(fixedWindow, 30).hiddenByCut);
  const changedCut = createIsoStructuralSource({ ...input, rawSpace: { settings: { wall_section_height_cm: 110 } } });
  const resizedWindow = createIsoStructuralSource({ ...input, openings: [{ ...input.openings[0], height_cm: 65 }] });
  assert.notEqual(changedCut.key, normal.key, 'the structural cache observes edits to the wall cut');
  assert.notEqual(resizedWindow.key, normal.key, 'the structural cache observes physical opening height edits');
  assert.match(openings, /policy\.doorTurnDeg/);
  assert.match(openings, /policy\.windowTurnDeg/);
  assert.match(openings, /policy\.doorTopRatio/);
  assert.match(openings, /policy\.leafThicknessRatio[\s\S]*?policy\.frameThicknessRatio/);
  assert.match(contractSmoke,
    /presentationRoomUpdateKeepsStructuralCache[\s\S]*?roomSourceAfterPresentation\.key === roomSourceBeforePresentation\.key[\s\S]*?buildsAfterRoomPresentation === buildsBeforeRoomPresentation/);
  const geometryWitness = section(contractSmoke,
    'result.roomGeometryUpdateInvalidatesStructuralCache =', 'configSpace.rooms[0] = originalRoomConfig;');
  for (const positive of [
    'roomSourceAfterGeometry.key !== roomSourceAfterPresentation.key',
    'buildsAfterRoomGeometry === buildsAfterRoomPresentation',
    'card.houseplanFloorCacheDiagnostics().cache.scheduler.workerJobs === workerJobsBeforeRoomGeometry + 1',
    "card.houseplanFloorCacheDiagnostics().cache.producers.at(-1)?.owner === 'worker'",
    'card.houseplanFloorCacheDiagnostics().cache.producers.at(-1)?.counts.wallBodiesGeometry > 0',
  ]) assert.ok(geometryWitness.includes(positive), `missing worker-owned structural rebuild witness: ${positive}`);
  assert.match(geometryWitness,
    /card\._isoGeometryCache\.get\(roomSourceAfterGeometry\.key\)\?\.geometry\s*!== roomGeometryBeforePresentation/,
    'a changed structural key must install different canonical geometry, not only report a worker job');
  assert.doesNotMatch(source, /_openingAmt|openingAmount|\.hass|matchMedia|CSS\.supports|theme|hover|focus|selected|sunlight/);
  assert.match(card, /onBuild: \(\) => \{ this\._isoStructuralBuildCount \+= 1; \}/);
  assert.match(sceneGeometry, /lruWrite\(input\.cache, input\.source\.key, value, 8\)/);
  assert.match(card, /data-hp-iso-structural-builds=\$\{iso \? this\._isoStructuralBuildCount : nothing\}/);
  // #724: the overlay caches are keyed by the structural wall geometry itself —
  // no silhouette array is built only to be that key.
  assert.match(sceneGeometry, /structure: IsoWallGeometry;/);
  assert.match(sceneGeometry, /let placements = isoOverlayPlacementCache\.get\(input\.structure\)/);
  assert.match(sceneGeometry, /const previous = isoOverlayRenderSceneCache\.get\(input\.structure\)/);
  assert.doesNotMatch(sceneGeometry, /wallSilhouettes|isoWallSilhouettesOf|resolveCollisions/);
});

test('show_borders:false keeps the Flat floor plane and removes every volume cue', () => {
  assert.match(card, /isoLayers && !isoLayers\.floorSymbols/);
  assert.match(card, /<svg class="plan-svg"[\s\S]*?data-hp-live-viewbox="camera"/);
  // The browser parity test compares the painted plane, fit and input at all four turns.
  assert.match(card, /class="iso-floor-scene" transform=\$\{this\._floorTransform\} opacity="0"/);
  assert.match(card, /if \(!runtime \|\| !layers\?\.structural \|\| !structural\) return null/);
  const baseView = section(card, 'private _baseVb(', '/** How many objects');
  const effective = section(card, 'private _effectiveProjection()', 'private _floorView');
  const hidden = effective.indexOf('if (!this._spaceDisplayForRender().showBorders)');
  assert.ok(hidden >= 0 && hidden < effective.indexOf('const source = this._isoSource()'));
  assert.doesNotMatch(baseView, /ISO_WALL_HEIGHT|raisedHeight|floorDepth/);
  assert.doesNotMatch(baseView, /accepted Stage 1|Stage 2 structure is absent/);
});

test('one frame resolves one structural source and latches late topology/projection failures', () => {
  const effective = section(card, 'private _effectiveProjection()', 'private _floorView');
  assert.equal([...effective.matchAll(/this\._isoSource\(\)/g)].length, 1);
  assert.match(effective, /this\._isoScene\(source\)/);
  assert.match(effective, /this\._isoFallback\.has\(key\)[\s\S]*?try \{/,
    'the invalid source/key sentinel must stop a second failing attempt');
  assert.match(card, /return `\$\{this\._space\}\|invalid\|\$\{this\._cfgEpoch\}`/,
    'an invalid source latch must be scoped to the current structural config revision');
  assert.match(card, /this\._clearIsoInvalidFallback\(\)/,
    'an explicit Iso retry must release invalid source sentinels');
  assert.doesNotMatch(card, /`\$\{this\._space\}\|invalid`/,
    'a space-wide invalid latch would block recovery after a new geometry fingerprint');
  const diagnostic = section(card, 'private _latchIsoFallback(', 'private _effectiveProjection');
  assert.match(diagnostic, /key\.includes\('\|invalid\|'\) \? 'invalid'/);
  assert.match(diagnostic, /safeRuntimeDiagnostic\('structural', fingerprint, true\)/);
  assert.doesNotMatch(diagnostic.slice(diagnostic.indexOf('console.warn')), /this\._space|\$\{key\}|_error/,
    'structural diagnostics must never serialize identifiers or thrown errors');
  assert.match(cardPlan3d, /failed: \(_ignored, info\) => \{[\s\S]*?safeRuntimeDiagnostic\('runtime-load', 'unverified', info\.terminal\)/);
  assert.doesNotMatch(card + cardPlan3d, /unable to load hidden isometric runtime[\s\S]{0,160}\b(?:error|message|stack|url)\b/i);
  assert.match(effective, /const fallback = \(\) => \{[\s\S]*?_cancelCameraTransition\(false\); this\._view = null;[\s\S]*?catch \(error\)[\s\S]*?return fallback\(\)/,
    'a structural failure may not reuse an Iso camera as a Flat viewBox');
  assert.match(effective, /fallback = \(\) => \{ if \(this\._renderProjection === 'iso'\)/,
    'the persistent latch must not erase later Flat pan/zoom frames');
  const renderBody = section(card, 'private _renderBody()', 'private _renderSpaceDialog');
  assert.equal([...renderBody.matchAll(/preparePlan3dFrame\(/g)].length, 1);
  assert.match(renderBody, /this\._spatial\.prepareStartupPreview\([\s\S]*?opening => resolvedOpeningAmount\(opening, \(\) => null\)/,
    'the card supplies neutral opening state for the deferred snapshot');
  assert.match(cardPlan3d, /this\.startupSource = \(\) => \(\{ \.\.\.live, world: \{[\s\S]*?\.\.\.live\.world, contrastColors: undefined, lights: \[\], ribbons: \[\]/,
    'a deferred 3D snapshot reuses the live geometry and clears light inputs');
  assert.doesNotMatch(renderBody, /this\._isoScene\(/);
  assert.match(renderBody, /catch \(error\)[\s\S]*?_latchIsoFallback[\s\S]*?_cancelCameraTransition\(false\)[\s\S]*?projection = 'flat'; iso = false/);
  assert.match(renderBody, /this\._view = null;[\s\S]*?_baseVb\('flat', null\)/);
});

test('raised footprints participate in global and room fit without entering the structural LRU', () => {
  assert.match(sceneGeometry, /screenHalfSize: PlanPoint/);
  assert.match(sceneGeometry, /export function isoOverlaySceneBounds/);
  assert.match(sceneGeometry, /export function resolveIsoOverlayFitEnvelope/);
  // #714: without a runtime nudge the fit and the final bounds read one point set.
  assert.match(sceneGeometry, /const center = placement\.visualScene;/);
  assert.match(sceneGeometry, /placement\.floorScene,\s*\.\.\.placement\.footprint,/);
  assert.match(sceneGeometry, /const \[halfX, halfY\] = entry\.screenHalfSize/);
  const scene = section(card, 'private _isoScene(', 'private _latchIsoFallback');
  assert.match(scene, /resolveIsoFitScene\([\s\S]*?overlays:[\s\S]*?_isoOverlayScene/);
  const fitScene = section(sceneGeometry, 'export function resolveIsoFitScene', 'const unionRect');
  assert.match(fitScene, /resolveIsoScene\([\s\S]*?input\.overlays\?\.\(scene\)/);
  assert.match(fitScene, /resolveIsoOverlayFitEnvelope\([\s\S]*?overlayFitEntries/);
  assert.ok(fitScene.indexOf('resolveIsoScene') < fitScene.indexOf('resolveIsoOverlayFitEnvelope'));
  const roomFit = section(card, 'private _fitRoom(', '/** «Вписать всё»');
  assert.match(roomFit, /overlayFitEntries/);
  assert.match(roomFit, /ownerId: room\.id/);
  assert.match(roomFit, /resolveIsoOverlayFitEnvelope/);
  const structural = section(sceneGeometry, 'export function resolveIsoScene', '/** Lazy orchestration');
  assert.doesNotMatch(structural, /overlayFitEntries|resolveIsoOverlayFitEnvelope|buildIsoOverlayRenderScene/);
});

test('low-plane DOM roots expose one floor/visual identity and preserve existing actions', () => {
  assert.match(card, /data-hp-iso-stage=\$\{iso \? '4' : nothing\}/);
  for (const token of [
    'data-hp-iso-overlay-kind', 'data-hp-iso-raised', 'data-hp-iso-nudged',
    'data-hp-iso-floor', 'data-hp-iso-visual',
  ]) assert.ok(card.includes(token), `missing ${token}`);
  assert.match(card, /data-hp="device"[\s\S]*?@click=\$\{\(e: MouseEvent\) => this\._clickDevice\(e, d\)\}/);
  assert.match(card, /data-hp="room-label"[\s\S]*?@keydown=\$\{this\._mode === 'view'/);
  assert.match(card, /class="oplock[\s\S]*?@click=\$\{\(e: MouseEvent\) =>/);
  const deviceHit = styleBodiesFor('.dev::before');
  assert.match(deviceHit, /width:\s*max\(44px,/);
  assert.match(deviceHit, /height:\s*max\(44px,/);
  for (const selector of ['.roomlabel', '.oplock']) {
    const raisedHit = styleBodiesFor('projection-iso', selector);
    assert.match(raisedHit, /(?:min-)?width:\s*(?:44px|max\(44px,)/, selector);
    assert.match(raisedHit, /(?:min-)?height:\s*(?:44px|max\(44px,)/, selector);
  }
  assert.match(styles, /canvas\[data-hp-plan-3d\]\s*\{[^}]*pointer-events:\s*none/);
});

test('#649 room labels keep the configured colour in both themes; 2.5D only drops stroke and shadow', () => {
  const label = styleBodiesFor('projection-iso', 'mode-view', '.roomlabel');
  assert.match(label, /text-shadow:\s*none/);
  assert.match(label, /filter:\s*none/);
  assert.match(label, /-webkit-text-stroke:\s*0 transparent/);
  assert.doesNotMatch(label, /(?:^|[;\s])color:/, 'the inline Flat colour must win in 2.5D');
  assert.equal(styleBodiesFor('projection-iso', 'theme-dark', '.roomlabel'), '');
});

test('the projected model and the 3D render graph add no storage or HA action surface', () => {
  for (const source of [openings, overlays, projection, spatialRuntime]) {
    assert.doesNotMatch(source, /localStorage\s*\.|fetch\(|XMLHttpRequest|WebSocket|callService\(|Math\.random/);
  }
  const dependencies = JSON.parse(packageJson).dependencies;
  assert.ok(/^\d+\.\d+\.\d+$/.test(dependencies.three), 'the approved GPU engine has an exact dependency pin');
  assert.doesNotMatch(card, /from ['"]three['"]/, 'the eagerly loaded card does not import the GPU engine');
  assert.doesNotMatch(card, /iso2|isometric_stage|stage2_enabled|stage3_enabled|hp_alpha_stage/);
});
