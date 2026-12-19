import {directWallGeometry} from '../test-build/direct-wall-geometry.js';
import { attachPlanHost } from './helpers/plan-host-fixture.mjs';
import * as Q from '../test-build/plan-exact.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { flushHouseplanPointerMove } from '../test-build/pointer-move-queue.js';
import { wallBodiesUnionPath, recutWallBodiesGeometry, wallKey } from '../test-build/wall-thickness.js';
import { pointInPolygon } from '../test-build/logic.js';
import { physicalBodyParts } from '../test-build/physical-geometry.js';
import { viewCoordinateBasis } from '../test-build/view-coordinate-basis.js';
import { OpeningDragWalls, openingDragClip } from '../test-build/opening-drag-preview.js';
globalThis.window ??= { customCards: [] };
globalThis.window.customCards ??= [];
globalThis.window.setTimeout ??= globalThis.setTimeout;
const { HouseplanEditorRuntime } = await import('../test-build/houseplan-editor-runtime.js');
const event = (x = 0, y = 0, type = 'pointermove', pointerId = 1, button = 0) => ({ button, clientX: x, clientY: y, pointerId, type, preventDefault() { }, stopPropagation() { } });
const fixture = (partition = false) => {
    const opening = { id: 'o', type: 'window', x: .4, y: .1, angle: 0, length: .05,
        ...(partition ? { x: .42, y: .3, length: .08, host: { kind: 'partition', id: 'p', t: .4 } } : {}) };
    const cfg = { id: 'floor', openings: [opening], wall_segments: [] };
    const space = { id: 'floor', rooms: [{ id: 'r', poly: [[100, 100], [900, 100], [900, 900], [100, 900]] }],
        partitions: [{ id: 'p', a: [100, 300], b: [900, 300], cm: 20 }], wall_columns: [] };
    const host = { _mode: 'plan', _tool: 'select', _space: 'floor', _cfgEpoch: 7, _spaceH: 1000, _gridPitch: 10, _cellCm: 5,
        _serverCfg: { model_version: 8 }, _curSpaceCfg: cfg, _spaceModel: () => space, _renderPixelsPerUnit: () => 1, requestUpdate() { } };
    attachPlanHost(host);
    const runtime = Object.assign(Object.create(HouseplanEditorRuntime.prototype), { host, properties: { select: () => true, openingReference: () => null },
        _openingDragFallbackBuilds: 0, _geometrySnapshot: () => ({ spaceId: 'floor' }), _svgPoint: e => [e.clientX, e.clientY] });
    const commits = [];
    runtime._commitPhysicalGeometry = () => { commits.push(structuredClone(opening)); return true; };
    host._t = x => x;
    return { runtime, host, opening, commits };
};
test('#1097 real queued room/partition moves own only preview and release once', () => {
    const timer = window.setTimeout;
    window.setTimeout = () => 0;
    try {
        for (const partition of [false, true]) {
            const { runtime, host, opening, commits } = fixture(partition), before = structuredClone(opening);
            runtime._opPointerDown(event(400, partition ? 300 : 100, 'pointerdown'), opening);
            for (let i = 0; i < 30; i++) {
                runtime._opPointerMove(event(450 + i * 4, partition ? 300 : 100), opening);
                flushHouseplanPointerMove(host, 'opening');
                assert.deepEqual(opening, before, 'saved record never follows held pointer');
                assert.equal(host._cfgEpoch, 7);
            }
            const preview = structuredClone(host._opDrag.preview);
            assert.notDeepEqual(preview, before);
            runtime._opPointerUp(event(566, partition ? 300 : 100, 'pointerup'), opening);
            assert.equal(commits.length, 1);
            assert.deepEqual(opening, preview);
            assert.equal(host._cfgEpoch, 8);
            runtime._opPointerUp(event(566, partition ? 300 : 100, 'pointerup'), opening);
            assert.equal(commits.length, 1);
        }
    }
    finally {
        window.setTimeout = timer;
    }
});
test('#1097 cancel retires queued moves, stale pointer and late up cannot write', () => {
    for (const terminal of ['escape', 'pointercancel', 'navigation']) {
        const { runtime, host, opening, commits } = fixture(), before = structuredClone(opening);
        runtime._opPointerDown(event(400, 100, 'pointerdown'), opening);
        runtime._opPointerMove(event(600, 100), opening);
        if (terminal === 'pointercancel')
            runtime._opPointerUp(event(600, 100, 'pointercancel'), opening);
        else
            runtime._cancelOpeningDrag();
        flushHouseplanPointerMove(host, 'opening');
        runtime._opPointerUp(event(600, 100, 'pointerup'), opening);
        // Select edits on the second click. An ordinary click would pass even
        // if the cancelled drag no longer suppressed its trailing click.
        const dialogs = [];
        runtime._editOpening = target => dialogs.push(target.id);
        const doubleClick = () => runtime._opClick({ ...event(600, 100, 'click'), detail: 2 }, opening);
        doubleClick();
        assert.deepEqual(dialogs, [], `${terminal}: suppress the click after cancellation`);
        doubleClick();
        assert.deepEqual(dialogs, [opening.id], `${terminal}: suppress only one click`);
        assert.equal(host._opDrag, null);
        assert.deepEqual(opening, before);
        assert.equal(host._cfgEpoch, 7);
        assert.equal(commits.length, 0);
    }
    const { runtime, host, opening, commits } = fixture();
    runtime._opPointerDown(event(400, 100, 'pointerdown'), opening);
    runtime._opPointerMove(event(600, 100, 'pointermove', 2), opening);
    flushHouseplanPointerMove(host, 'opening');
    runtime._opPointerUp(event(600, 100, 'pointerup', 2), opening);
    assert.equal(host._opDrag.moved, false);
    assert.equal(commits.length, 0);
    runtime._cancelOpeningDrag();
});
test('#1097 <=3px is a tap; replaced source or epoch cannot receive a held draft', () => {
    const { runtime, host, opening, commits } = fixture(), before = structuredClone(opening);
    runtime._opPointerDown(event(400, 100, 'pointerdown', 1, 2), opening);
    assert.equal(host._opDrag, undefined, 'secondary button leaves the opening available for its context menu');
    runtime._opPointerDown(event(400, 100, 'pointerdown'), opening);
    runtime._opPointerMove(event(402, 101), opening);
    flushHouseplanPointerMove(host, 'opening');
    runtime._opPointerUp(event(402, 101, 'pointerup'), opening);
    assert.deepEqual(opening, before);
    assert.equal(host._cfgEpoch, 7);
    assert.equal(commits.length, 0);
    for (const replacement of ['record', 'epoch']) {
        runtime._opPointerDown(event(400, 100, 'pointerdown'), opening);
        runtime._opPointerMove(event(600, 100), opening);
        flushHouseplanPointerMove(host, 'opening');
        if (replacement === 'record')
            host._curSpaceCfg.openings = [structuredClone(opening)];
        else
            host._cfgEpoch++;
        runtime._opPointerUp(event(600, 100, 'pointerup'), opening);
        assert.deepEqual(opening, before);
        assert.equal(commits.length, 0);
    }
});
test('#1097 an unavailable local host takes the uncached canonical fallback visibly', () => {
    const { runtime, host, opening } = fixture(true);
    opening.host = { kind: 'partition', id: 'missing', t: .5 };
    runtime._opPointerDown(event(420, 300, 'pointerdown'), opening);
    Object.assign(host, { _wallUnionGeometry: () => null, _viewOr: () => ({ x: 0, y: 0, w: 1000, h: 1000 }), _baseVb: () => [0, 0, 1000, 1000],
        _stageEl: null, _spaceWalls: [], _openCuts: () => [], _roomWallOpeningInputs: () => [], _wallKeyPitch: 1 / 240,
        _openingsR: [{ ...opening, rx: 420, ry: 300, rlen: 80, orphanReason: 'host-not-found' }] });
    const before = structuredClone(opening);
    const result = runtime._renderOpeningDragBodies({ color: '#789', wallFill: { c: '#abc', a: .5 } });
    assert.equal(runtime._openingDragFallbackBuilds, 1);
    const space=host._spaceModel();
    const units = viewCoordinateBasis(host._curSpaceCfg).sceneUnitsPerCm;
    const expected=wallBodiesUnionPath(space.rooms,[],[],[],1/240,units,1000,
      physicalBodyParts(space,units,.002,[]).all);
    assert.ok(expected?.d,'the negative fixture has real unrelated masonry');
    assert.ok(JSON.stringify(result.values).includes(expected.d), 'fallback draws exactly the canonical pass');
    assert.deepEqual(opening, before);
    assert.equal(host._cfgEpoch, 7);
    runtime._cancelOpeningDrag();
});


test('#1711 preview reuses the measured clip matrix and scale during paint', () => {
    const { runtime, host, opening } = fixture();
    let measurements = 0, offset = 12;
    const frame = {
        ownerSVGElement: { getAttribute: () => '0 0 1000 800' },
        getAttribute: () => null,
        getScreenCTM() {
            measurements++;
            return { a: .6, b: 0, c: 0, d: .6, e: offset, f: 33 };
        },
    };
    Object.assign(host, {
        _stageEl: {
            querySelector: () => frame,
            get clientWidth() { throw Error('paint read the DOM width'); },
            get clientHeight() { throw Error('paint read the DOM height'); },
        },
        _renderStageSize: [600, 400],
        _viewOr: () => ({ w: 1000, h: 800 }),
        _baseVb: () => [0, 0, 1000, 800],
        _wallUnionGeometry: () => ({}),
        _renderWallBodies: () => null,
        _openingsR: [opening],
        _renderPixelsPerUnit: () => .6,
    });
    runtime._opPointerDown(event(400, 100, 'pointerdown'), opening);
    assert.equal(measurements, 1);
    const frames = [];
    runtime._openingDragWalls = { render: (_opening, _settled, _display, scale, _owner, viewport) => {
        frames.push({ scale, viewport });
        return {};
    } };
    const paint = () => runtime._renderOpeningDragBodies({ color: '#789', wallFill: { c: '#abc', a: .5 } });
    paint();
    paint();
    assert.equal(measurements, 1);
    assert.equal(runtime._cssPxToRender(24), 48, 'the smaller viewport axis controls a CSS-pixel size');
    host._modeTransitionBusy = true;
    assert.equal(runtime._cssPxToRender(24), 40, 'transition keeps the camera-owned scale');
    host._modeTransitionBusy = false;
    assert.equal(runtime._refreshOpeningDragViewport(), false, 'unchanged camera commit is measurement-free');
    assert.equal(measurements, 1);
    offset = 18;
    host._renderStageSize = [640, 400];
    assert.equal(runtime._refreshOpeningDragViewport(), true, 'committed resize refreshes the measured clip');
    paint();
    assert.deepEqual(frames.map(({ scale, viewport }) => [scale, viewport.e]),
        [[.6, 12], [.6, 12], [.6, 18]]);
    assert.equal(measurements, 2);
    runtime._cancelOpeningDrag();
    assert.equal(runtime._openingDragScreen, null);
});

test('#1097 clip ownership follows pan, zoom, quarter turns and physical DPR without changing bounds', () => {
    const bounds = [[11.3, 20.6, 50.9, 80.4]], original = structuredClone(bounds);
    for (const dpr of [1, 2]) for (const zoom of [.3, 1.7]) for (const turn of [0, 1, 2, 3]) {
        const angle = turn*Math.PI/2, a = zoom*Math.cos(angle), b = zoom*Math.sin(angle), c = -b, d = a;
        const view = {a,b,c,d,e:25.23,f:-9.78,dpr}, clip = openingDragClip(bounds, view);
        assert.ok(clip?.length);
        for (const poly of clip) for (const ring of poly) for (const [x,y] of ring) {
            const sx=(a*x+c*y+view.e)*dpr, sy=(b*x+d*y+view.f)*dpr;
            assert.ok(Math.abs(sx-Math.round(sx))<1e-9, 'physical x edge');
            assert.ok(Math.abs(sy-Math.round(sy))<1e-9, 'physical y edge');
        }
    }
    assert.deepEqual(bounds, original, 'authored geometry is never snapped');
    assert.equal(openingDragClip(bounds, {a:1,b:.2,c:0,d:1,e:0,f:0,dpr:1}), null, 'unknown transform is explicit fallback');
    assert.equal(openingDragClip(bounds, {a:0,b:0,c:0,d:0,e:0,f:0,dpr:2}), null);
});

test('#1097 physical result retains raw joins without changing enumerable or cloned payload', () => {
    const space = {partitions:[{id:'a',a:[0,0],b:[100,0],cm:20},{id:'b',a:[100,0],b:[100,100],cm:20}],wall_columns:[]};
    const parts = physicalBodyParts(space, (10 / 5), .002);
    assert.ok(parts.rawPatches?.length, 'real join topology is retained');
    assert.deepEqual(parts.rawPatches, parts.patches, 'uncut positive has the canonical raw join shapes');
    assert.deepEqual(Object.keys(parts), ['partitions','columns','patches','all']);
    assert.equal(Object.hasOwn(structuredClone(parts), 'rawPatches'), false, 'retained inputs stay out of serialized copies');
});

test('#1097 legacy local preview retains its non-enumerable wall index and real aperture cut', () => {
    const points = [[100,100],[900,100],[900,900],[100,900]], pitch = 1/240;
    const rooms = [{id:'legacy',poly:points}];
    const walls = points.map((a,i) => ({key:wallKey(a.map(n=>n/1000),points[(i+1)%4].map(n=>n/1000),pitch),cm:20}));
    const space = {id:'floor',rooms,partitions:[],wall_columns:[]};
    const opening = {id:'o',type:'window',x:.4,y:.1,length:.08,rx:400,ry:100,rlen:80,angle:0};
    const inputs = items => items.map(o=>({x:o.rx,y:o.ry,angle:o.angle,length:o.rlen}));
    const base = wallBodiesUnionPath(rooms,walls,[],inputs([opening]),pitch,(10 / 5),1000);
    assert.ok(base?.openingIndex,'the ordinary legacy union provides retained topology');
    assert.equal(Object.keys(base).includes('openingIndex'),false,'spread alone would drop this owner');
    const preview = new OpeningDragWalls(base,space,[opening],'o',inputs,[],5,10);
    const moved = {...opening,rx:600,x:.6};
    assert.ok(preview.render(moved,null,{color:'#789',wallFill:{c:'#abc',a:.5}},1,'legacy',
        {a:1,b:0,c:0,d:1,e:0,f:0,dpr:1}));
    assert.strictEqual(preview.room.openingIndex,base.openingIndex);
    const cut = recutWallBodiesGeometry(preview.room,inputs([moved]),[]);
    assert.ok(cut);
    const solid = point => cut.geom.some(poly=>pointInPolygon(point,poly[0])
        && !poly.slice(1).some(hole=>pointInPolygon(point,hole)));
    assert.equal(solid([600,100]),false,'the moved aperture is empty');
    assert.equal(solid([642,100]),true,'the adjacent shoulder stays masonry');
    assert.equal(solid([400,100]),true,'the previous aperture is filled');
});

test('1236 current drag retains its prepared domains as exact host parameters move',()=>{
 const graph={version:1,nodes:[[0,0],[100,0]].map((p,i)=>({id:'n'+i,p:Q.encodePoint(Q.readSourcePoint(p))})),edges:[{kind:'wall',id:'w',from:'n0',to:'n1',cm:10}],rooms:[],dependencies:[]};
 const space={id:'s',plan_graph:graph,rooms:[],partitions:[],wall_columns:[]};
 const opening={id:'o',type:'window',x:.04,y:0,rx:40,ry:0,angle:0,length:.01,rlen:10,host:{kind:'wall',id:'w',t:.4}};
 const base=directWallGeometry({graph,scale:1},1,[],[]);
 const inputs=items=>items.map(o=>({x:o.rx,y:o.ry,angle:o.angle,length:o.rlen,host:o.host}));
 const preview=new OpeningDragWalls(base,space,[opening],'o',inputs,[],1,1);
 const viewport={a:1,b:0,c:0,d:1,e:0,f:0,dpr:1},display={color:'#789',wallFill:{c:'#abc',a:.5}};
 assert.ok(preview.render(opening,null,display,1,'test',viewport));const retained=preview.direct;
 assert.ok(retained);
 for(let i=1;i<=30;i++){
  const moved={...opening,rx:40+i,host:{...opening.host,t:(40+i)/100,tq:[String(40+i),'100']}};
  assert.ok(preview.render(moved,null,display,1,'test',viewport));
  assert.strictEqual(preview.direct,retained,'numeric t/tq changes do not reprepare all floor owners');
 }
 assert.equal(opening.rx,40);assert.equal(opening.host.t,.4);
 assert.equal(preview.render(opening,null,display,1,'test',{...viewport,b:.2}),null,'unsupported viewport still requests canonical fallback');
});
