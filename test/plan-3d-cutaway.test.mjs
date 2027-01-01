import { projectViewPlanPair } from '../test-build/view-source-coordinates.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ForegroundCut } from '../test-build/plan-3d-cutaway.js';
import { PerspectiveCamera, OrthographicCamera, Mesh, BufferGeometry, Float32BufferAttribute } from 'three';
const room=[[-300,-300],[300,-300],[300,300],[-300,300]];
const source = {cm:1,full:140,parts:[],rooms:[room],hosts:{},
  segments:room.map((a,i)=>({a,b:room[(i+1)%4],id:['N','E','S','W'][i],half:8,full:i===2?170:140}))};
function view(x,y,z,ortho=false){
  const c=ortho?new OrthographicCamera(-600,600,600,-600,1,10000):new PerspectiveCamera(65,1,1,10000);
  c.position.set(x,y,z); c.lookAt(0,0,0); c.updateMatrixWorld();return c;
}
const south=view(0,950,1250),east=view(1250,950,0);
const lows=cut=>[...cut.walls.values()].filter(w=>w.low).map(w=>w.id);
test('#1833 double window: only the reveal occupies each jamb through small camera turns and zooms', async () => {
  const { Plan3dWorld } = await import('../test-build/plan-3d-world.js');
  const { buildIsoOpeningBasis, projectIsoOpeningStructure } = await import('../test-build/iso-openings.js');
  const { Group, Raycaster, Vector3 } = await import('three');
  // The cut mesh rounds to 1e-5, while the actual opening has fractional endpoints.
  const x = 12.345674, y = -300, half = 60;
  const basis = buildIsoOpeningBasis({id:'win',sourceIndex:0,type:'window',x,y,angle:0,length:2*half,
    flipH:false,flipV:false,topShift:20,face:{ox:0,oy:12,cm:24,side:1},sill_height_cm:40,height_cm:80,
    opening_features:{version:2,side:'negative',leaves:[{id:'a',hinge:'start'},{id:'b',hinge:'end'}]}},140);
  const surfaces = projectIsoOpeningStructure(basis,{rotDeg:30,tiltDeg:50,xyScale:1,zScale:1,origin:[0,0],floorScaleY:.64},true);
  const jambs = surfaces.filter(s => s.kind === 'jamb-reveal');
  assert.equal(jambs.length, 2);
  const pier = (a,b) => ({owners:['N'],ring:[[a,y-12],[b,y-12],[b,y+12],[a,y+12]]});
  const cut = new ForegroundCut({...source,hosts:{win:'N'},parts:[pier(-300,x-half),pier(x+half,300)]},[basis],'facade');
  const joinedCut = new Group();
  const world = Object.assign(Object.create(Plan3dWorld.prototype),{joinedCut,wells:{outlines:[]}});
  world.joinCut(cut,surfaces,{color:'#555555',opacity:1},{color:'#202020',opacity:1},new Set());
  const ray = new Raycaster();
  for (const sign of [-1,1]) for (const zoom of [1,3]) for (const delta of [-.01,0,.01]) {
    const camera = view(x-sign*(160+delta*100),130,y+225);
    camera.zoom = zoom;
    camera.lookAt(x,75,y);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    cut.pose(camera,false,true,0);
    const meshes = joinedCut.children.filter(m => m.isMesh);
    const hits = (h, distance=half, depth=6) => {
      const target = new Vector3(x+sign*distance,h,y+depth);
      ray.setFromCamera(target.clone().project(camera),camera);
      return ray.intersectObjects(meshes).filter(hit => hit.point.distanceTo(target) < .0001);
    };
    assert.ok(hits(20,half-5,12).length, 'solid masonry below the sill remains');
    assert.ok(hits(75,half+5,12).length, 'both piers remain');
    for (const h of [42,78,115]) assert.equal(hits(h).length,0,'no duplicate wall beneath the jamb');
  }
});

test('#2132 the cut follows jambs without opening a hole in the standing wall', async () => {
  const { Plan3dWorld } = await import('../test-build/plan-3d-world.js');
  const { buildIsoOpeningBasis, projectIsoOpeningStructure } = await import('../test-build/iso-openings.js');
  const { Group, MeshBasicMaterial, Raycaster, Vector3 } = await import('three');
  const rect = (left, top, right, bottom) => [[left,top],[right,top],[right,bottom],[left,bottom]];
  const standing = { id: 'standing', a: [0,0], b: [120,0], half: 8, full: 140 };
  const host = { id: 'host', a: [0,0], b: [0,120], half: 8, full: 140 };
  const next = { cm: 1, full: 140, rooms: [rect(0,0,120,120)], segments: [standing,host],
    hosts: { opening: host.id }, parts: [
      { owners: [standing.id], ring: rect(-8,-8,120,8) },
      { owners: [host.id], ring: rect(-8,72,8,120) },
    ] };
  const detailProjection = { rotDeg: 30, tiltDeg: 50, xyScale: 1, zScale: 1, origin: [0,0], floorScaleY: .64 };
  const overhead = view(0,600,0,true), facade = view(-370,285,240,true);
  for (const type of ['door', 'window']) for (const opacity of [1, .55]) {
    const basis = buildIsoOpeningBasis({
      id: 'opening', sourceIndex: 0, type, x: 0, y: 40, angle: 90, length: 64, flipH: false, flipV: false,
      topShift: 20, face: { ox: -8, oy: 0, cm: 16, side: 1 },
      ...(type === 'window' ? { sill_height_cm: 40, height_cm: 64 } : { height_cm: 104 }),
    }, next.full);
    const jambs = projectIsoOpeningStructure(basis, detailProjection, true)
      .filter(s => s.kind === 'jamb-reveal').map(surface => ({ ...surface, id: basis.id, type }));
    assert.equal(jambs.length, 2);
    const cut = new ForegroundCut(next, [basis], 'facade');
    const joinedCut = new Group();
    // Geometry and clipping are production paths. Lighting cannot affect ray intersection.
    const world = Object.assign(Object.create(Plan3dWorld.prototype), {
      joinedCut, wells: { outlines: [] }, light: { material: options => new MeshBasicMaterial(options) },
    });
    const top = { color: '#dddddd', opacity };
    const side = { color: '#555555', opacity };
    world.joinCut(cut,jambs,top,side,new Set());
    const detail = cut.bindOpening(basis.id, world.openingMeshes(jambs,new Map(),top,side));
    const ray = new Raycaster();
    const hits = (height, z, meshes) => {
      ray.set(new Vector3(1.73,height,z+12),new Vector3(0,0,-1));
      return ray.intersectObjects(meshes.filter(mesh => mesh.isMesh && mesh.visible))
        .filter(({ point }) => Math.abs(point.z-z)<.001).length;
    };
    const check = () => {
      const current = cut.walls.get(host.id).current;
      for (const height of type === 'door' ? [10,34,58,87] : [46,58,87]) {
        if (Math.abs(height-current)<.001) continue;
        const hasReveal = height < current;
        assert.equal(hits(height,8,detail), Number(hasReveal), type + ' reveal follows its host');
        assert.equal(hits(height,8,joinedCut.children), Number(!hasReveal),
          type + ' standing masonry fills exactly the part above the visible jamb, host height ' + current);
        if (!hasReveal) assert.equal(hits(height,72,joinedCut.children),0, type + ' free jamb must not acquire a wall');
      }
    };
    cut.pose(overhead,false,true,0);
    check();
    cut.pose(facade,false,false,300);
    assert.deepEqual(lows(cut),[host.id]);
    for (const time of [340,410,438]) { cut.tick(time); check(); }
    const movingWall = joinedCut.children.find(mesh => mesh.isMesh);
    cut.tick(476);
    check();
    assert.equal(joinedCut.children.find(mesh => mesh.isMesh),movingWall, 'stable height order reuses the mesh');
    for (const time of [520,570]) { cut.tick(time); check(); }
    assert.equal(cut.walls.get(host.id).current,15);
    cut.pose(overhead,false,false,600);
    for (const time of [650,720,785,870]) { cut.tick(time); check(); }
  }
});

test('#2130 only newly exposed portions of a vertical face use the section finish', async () => {
  const { plan3dSplitCutWallSides } = await import('../test-build/plan-3d-wall-shell.js');
  const face = (a, b, low, high) => [[a,0,low],[b,0,low],[b,0,high],[a,0,high]];
  // A pre-existing end offsets half a wall width. Above its authored height
  // the existing side continues across the entire run.
  const current = [face(0,20,15,140)];
  const intact = [face(8,20,0,90), face(0,20,90,140)];
  const { sides, sections } = plan3dSplitCutWallSides(current, intact);
  const hits = (faces, x, height) => faces.filter(([a, , c]) =>
    a[0] < x && x < c[0] && a[2] < height && height < c[2]).length;
  for (const x of [4,14]) for (const height of [40,110]) {
    const isCut = x < 8 && height < 90;
    assert.equal(hits(sections,x,height), Number(isCut));
    assert.equal(hits(sides,x,height), Number(!isCut));
  }
  assert.deepEqual(plan3dSplitCutWallSides(current, [face(20,0,15,140)]), {
    sides: [], sections: current,
  }, 'a coplanar surface facing the other way does not own the cut');
});

test('#2130 each stretch inherits the nearest cap, including beyond a hole', async () => {
  const { plan3dMatchCutWallCaps } = await import('../test-build/plan-3d-wall-shell.js');
  const section = [[0,0,15],[20,0,15],[20,0,90],[0,0,90]];
  const ring = (a,b,near,far,height) => [[a,near,height],[b,near,height],[b,far,height],[a,far,height]];
  const caps = new Map([
    ['higher paint', [[ring(0,20,0,4,140)]]],
    ['plain ledge', [[ring(0,14,0,4,100), ring(6,9,.0005,2,100)]]],
  ]);
  const { matched, plain } = plan3dMatchCutWallCaps([section], caps);
  const widths = faces => faces.map(([a,b]) => [a[0],b[0]]);
  assert.deepEqual(widths(matched.get('plain ledge')), [[0,6],[9,14]]);
  assert.deepEqual(widths(matched.get('higher paint')), [[6,9],[14,20]]);
  assert.deepEqual(plain,[]);
});

test('#1777 first pose, two facades and overhead',()=>{
  const cut=new ForegroundCut(source,[],'nearest');
  cut.pose(south,false,false,0);
  assert.deepEqual(lows(cut),['S']);assert.equal(cut.walls.get('S').current,15);
  cut.pose(view(1000,1000,1000,true),false,true,50);
  assert.deepEqual(lows(cut),['E','S']);
  cut.pose(view(0,1400,0),false,true,60);
  assert.deepEqual(lows(cut),[]);assert.equal(cut.walls.get('S').current,170);
});
test('#1777 freeze until rest, simultaneous changes, interrupt, reduced motion',()=>{
  const cut=new ForegroundCut(source,[],'nearest');
  cut.pose(south,false,false,0);
  cut.pose(east,true,false,120);cut.tick(500);
  assert.deepEqual(lows(cut),['S']);
  cut.pose(east,false,false,501);cut.tick(636);
  assert.equal(cut.walls.get('S').current,92.5);assert.equal(cut.walls.get('E').current,77.5);
  cut.pose(south,true,false,637); cut.tick(1250);
  assert.equal(cut.walls.get('S').current,92.5);assert.equal(cut.walls.get('E').current,77.5);
  cut.pose(south,false,true,1300);
  assert.equal(cut.walls.get('S').current,15);assert.equal(cut.walls.get('E').current,140);
});
test('#1777 internal obstruction in front only, facade comparison and existing low walls',()=>{
  const source2={...source,segments:[...source.segments,{id:'part',a:[-300,0],b:[300,0],half:7,full:155},
    {id:'short',a:[-300,-120],b:[300,-120],half:7,full:9}]};
  const cut=new ForegroundCut(source2,[],'nearest');
  cut.pose(south,false,false,0);assert.deepEqual(lows(cut),['S','part']);assert.equal(cut.walls.get('short').current,9);
  cut.pose(view(0,240,1350),false,true,2);assert.deepEqual(lows(cut),['S']);
  const ref=new ForegroundCut(source2,[],'facade');
  ref.pose(south,false,false,0);assert.deepEqual(lows(ref),['S']);
});
test('#2141 first paint and subsequent zoom and pan use the same wall heights at each angle', () => {
  for (const ortho of [false, true]) for (const mode of ['facade', 'nearest']) {
    const overview = view(1000, 1000, 1000, ortho);
    const zoomed = overview.clone();
    zoomed.zoom = 12;
    zoomed.updateProjectionMatrix();
    const panned = zoomed.clone();
    panned.position.x -= 2000;
    panned.updateMatrixWorld();

    const cut = new ForegroundCut(source, [], mode);
    cut.pose(overview, false, false, 0);
    assert.deepEqual(lows(cut), ['E', 'S']);
    for (const [index, camera] of [zoomed, panned, overview].entries()) {
      const fresh = new ForegroundCut(source, [], mode);
      fresh.pose(camera, false, false, 0);
      assert.deepEqual(lows(fresh), ['E', 'S'], mode + ' must work when opened at this scale');

      const stamp = 100 * (index + 1);
      cut.pose(camera, true, false, stamp);
      cut.pose(camera, false, false, stamp + 1);
      assert.deepEqual(lows(cut), ['E', 'S'], mode + ' must retain the cut during navigation');
      assert.equal(cut.active, false);
    }

    cut.pose(east, false, true, 500);
    assert.deepEqual(lows(cut), ['E'], mode + ' must still react to a turn');
    cut.pose(view(0, 1400, 0, ortho), false, true, 600);
    assert.deepEqual(lows(cut), [], mode + ' must still restore walls from above');
  }
});

test('#2141 the interior mode keeps a blocking partition at the same height through zoom and pan', () => {
  const part = { id: 'part', a: [-300, 0], b: [300, 0], half: 7, full: 155 };
  const scene = { ...source, segments: [...source.segments, part] };
  const framed = south.clone();
  framed.zoom = 12;
  framed.position.x += 1200;
  framed.updateProjectionMatrix();
  for (const [mode, expected] of [['facade', ['S']], ['nearest', ['S', 'part']]]) {
    const cut = new ForegroundCut(scene, [], mode);
    cut.pose(south, false, false, 0);
    assert.deepEqual(lows(cut), expected);
    cut.pose(framed, false, false, 100);
    assert.deepEqual(lows(cut), expected);
    assert.equal(cut.active, false);
    const fresh = new ForegroundCut(scene, [], mode);
    fresh.pose(framed, false, false, 0);
    assert.deepEqual(lows(fresh), expected);
  }
});

test('#2141 zoom does not interrupt an in-progress wall transition from a turn', () => {
  const cut = new ForegroundCut(source, [], 'nearest');
  cut.pose(south, false, false, 0);
  cut.pose(east, false, false, 300);
  cut.tick(435);
  const zoomed = east.clone();
  zoomed.zoom = 4;
  zoomed.updateProjectionMatrix();
  cut.pose(zoomed, true, false, 436);
  assert.equal(cut.active, true);
  cut.tick(570);
  assert.deepEqual(lows(cut), ['E']);
  assert.equal(cut.walls.get('E').current, 15);
  assert.equal(cut.walls.get('S').current, 170);
});

test('#1777 openings clipped without scaling their contents, restore original vertices',()=>{
  const cut=new ForegroundCut(source,[],'nearest');
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute([0,0,0, 0,135,0, 16,0,0],3));
  geo.computeVertexNormals();
  const mesh=new Mesh(geo),base=geo.getAttribute('position');
  cut.openings.set('door',cut.walls.get('S'));cut.bindOpening('door',[mesh]);
  cut.pose(south,false,false,0);assert.equal(geo.drawRange.count,6);
  assert.equal(Math.max(...Array.from({length:6},(_,i)=>geo.getAttribute('position').getY(i))),15);
  cut.pose(east,false,true,10);assert.equal(geo.getAttribute('position'),base);
});

test('#1777 only hidden doors lose their shadows, including the first pose and panel refresh',()=>{
  const cut=new ForegroundCut(source,[],'nearest');
  cut.openings.set('front',cut.walls.get('S'));
  cut.openings.set('side',cut.walls.get('E'));
  let invalidated=0;
  cut.onDoorShadowChange=()=>invalidated++;
  const door=new Mesh(), handle=new Mesh(),frame=new Mesh(),side=new Mesh();
  cut.bindDoorShadow('front',[door,handle],cut.panels);
  cut.bindDoorShadow('front',[frame]);
  cut.bindDoorShadow('side',[side],cut.panels);
  cut.pose(south,false,false,0);
  assert.deepEqual([door,handle,frame,side].map(m=>m.visible),[false,false,false,true]);
  const replacement=new Mesh();
  cut.bindDoorShadow('front',[replacement],cut.panels);
  assert.equal(replacement.visible,false);
  const old=invalidated;
  cut.pose(east,true,false,120);cut.tick(500);
  assert.equal(invalidated,old);
  cut.pose(east,false,false,520);cut.tick(550);
  const firstFrame=invalidated;
  for(let i=565;i<=760;i+=15)cut.tick(i);
  assert.equal(invalidated,firstFrame);
  cut.tick(790);
  assert.deepEqual([door,handle,frame,side,replacement].map(m=>m.visible),[true,true,true,false,true]);
  cut.pose(view(0,1600,0),false,true,800);
  assert.equal(side.visible,true);
});

test('#1777 wall outlines switch on actual body overlap, while the other leg of a corner remains attached',async()=>{
  const {plan3dCutContact}=await import('../test-build/plan-3d-wall-contact.js');
  const {Plan3dWorld}=await import('../test-build/plan-3d-world.js');
  const src={...source,parts:[
    {owners:['S'],ring:[[-300,292],[300,292],[300,308],[-300,308]]},
    {owners:['E'],ring:[[292,-300],[308,-300],[308,300],[292,300]]}
  ]};
  const cut=new ForegroundCut(src,[],'nearest');
  const shape={marker:{id:'a',x:282,y:282,diameter:16},box:{left:-10,top:-10,right:10,bottom:10},
    angle:0,walls:{right:'right-face',bottom:'front-face'}};
  const right={id:'right-face',a:[292,0],b:[292,292],normal:[-1,0]};
  const front={id:'front-face',a:[0,292],b:[292,292],normal:[0,-1]};
  const onRight=plan3dCutContact(shape,right,110,src), onFront=plan3dCutContact(shape,front,110,src);
  const low=plan3dCutContact(shape,front,8,src);
  const exact=plan3dCutContact(shape,front,15,src);
  const frames=[];
  const world=Object.assign(Object.create(Plan3dWorld.prototype),{cut,paintOutlines(items){frames.push(items[0].outline)}});
  world.presentOutlines([{id:'a',outline:'both',outlineAtCut:c=>onRight(c)?(onFront(c)?'both':'right'):(onFront(c)?'front':'free')}],140);
  cut.pose(south,false,false,0);
  assert.deepEqual(frames,['both','right']);
  assert.equal(low(cut),true); assert.equal(exact(cut),false);
  cut.pose(east,true,false,120);cut.tick(800);
  assert.equal(frames.at(-1),'right');
  cut.pose(east,false,false,810);cut.tick(940);
  assert.equal(frames.at(-1),'free');
  cut.tick(1080);
  assert.equal(frames.at(-1),'front');
  cut.pose(view(1000,1000,1000),false,true,1200);
  assert.equal(frames.at(-1),'free');
  cut.pose(view(0,1600,0),false,true,1300);
  assert.equal(frames.at(-1),'both');
});

test('#1777 a moving T junction keeps a single exposed cap and no interior strokes, even when the two walls cross in height',async()=>{
  const {Plan3dWorld}=await import('../test-build/plan-3d-world.js');
  const {Group}=await import('three');
  const src={...source,segments:source.segments.map(s=>({...s,full:140})),parts:[
    {owners:['S'],ring:[[-100,-10],[100,-10],[100,10],[-100,10]]},
    {owners:['E'],ring:[[-10,0],[10,0],[10,100],[-10,100]]},
    {owners:['S','E'],ring:[[-10,-10],[10,-10],[10,10],[-10,10]]}
  ]};
  const cut=new ForegroundCut(src,[],'nearest');
  const joinedCut=new Group();
  const world=Object.assign(Object.create(Plan3dWorld.prototype),{joinedCut,wells:{outlines:[]}});
  world.joinCut(cut,[],{color:'#eeeeee',opacity:.8},{color:'#999999',opacity:.55},new Set());
  const caps=()=>joinedCut.children.filter(m=>m.isMesh&&m.material.color.getHex()===0xeeeeee);
  function check(h){
    let area=0;
    for(const mesh of caps()){
      const p=mesh.geometry.getAttribute('position');
      for(let i=0;i<p.count;i+=3){
        if(h!==undefined)assert.equal(p.getY(i),Math.fround(h));
        const dx=j=>p.getX(i+j)-p.getX(i),dz=j=>p.getZ(i+j)-p.getZ(i);
        area+=Math.abs(dx(1)*dz(2)-dx(2)*dz(1))/2;
      }
    }
    assert.equal(area,5800);
    if(h===undefined)return;
    const edge=joinedCut.children.find(m=>m.isLineSegments).geometry.getAttribute('position');
    assert.equal(edge.count,16);
    for(let i=0;i<edge.count;i++)assert.equal(edge.getY(i),Math.fround(h));
  }
  cut.pose(view(1000,1000,1000),false,false,0);
  check(15);
  cut.pose(view(0,1600,0),false,false,30);
  cut.tick(85);check(cut.walls.get('E').current);
  const buffer=caps()[0].geometry;
  cut.tick(160);check(cut.walls.get('E').current);
  assert.equal(caps()[0].geometry,buffer);
  cut.tick(300);check(140);
  cut.pose(south,false,true,400);
  cut.pose(east,false,false,500);
  cut.tick(550);check();
  cut.tick(635);check(77.5);
  cut.tick(715);check();
  cut.tick(770);check();
});

test('#1777 the transparency compositor stays on: ordinary sorting during the transition, rebuilt from the resting cut walls',async()=>{
  const {Plan3dWorld}=await import('../test-build/plan-3d-world.js');
  const {Group,MeshBasicMaterial}=await import('three');
  const src={...source,segments:source.segments.map(s=>({...s,full:140})),parts:[
    {owners:['S'],ring:[[-100,290],[100,290],[100,310],[-100,310]]},
    {owners:['E'],ring:[[290,-100],[310,-100],[310,100],[290,100]]}
  ]};
  const glass=new Mesh(new BufferGeometry().setAttribute('position',new Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3)),
    new MeshBasicMaterial({transparent:true,opacity:.5}));
  const furniture=new Group();furniture.add(glass);
  const cut=new ForegroundCut(src,[],'nearest');
  const log=[];
  const world=Object.assign(Object.create(Plan3dWorld.prototype),{
    joinedCut:new Group(),wells:{outlines:[]},structure:new Group(),openings:new Group(),furniture,
    stairs:new Group(),markerGlass:new Group(),ribbons:new Group(),modelGlass:[],
    cut,cutMoving:false,transparencyEnabled:true,transparencyDirty:false,scene:{add(){}},
    transparency:{clear(){log.push('clear');},setSources(surfaces,shell){
      log.push({surfaces:surfaces.length,shell,walls:surfaces.slice(0,shell).every(m=>world.joinedCut.children.includes(m)&&m.visible)});}},
    furnitureBatches:{clear(){},setSources(){log.push('sort');}}
  });
  world.joinCut(cut,[],{color:'#eeeeee',opacity:.8},{color:'#999999',opacity:.55},new Set());
  const frame=()=>{log.length=0;world.syncTransparency();return [...log];};
  const composed=entries=>{
    assert.equal(entries[0],'clear','a cut edits its meshes in place, so the compositor is rebuilt');
    const set=entries.find(e=>typeof e==='object');
    assert.ok(set.shell>0);assert.equal(set.surfaces,set.shell+1);assert.ok(set.walls);
    assert.ok(!entries.includes('sort'));
  };
  cut.pose(south,false,false,0);
  composed(frame());
  cut.pose(east,false,false,100);cut.tick(150);
  assert.deepEqual(frame(),['clear','sort'],'the moving walls use ordinary sorting');
  cut.tick(250);
  assert.deepEqual(frame(),[],'no rebuild on intermediate frames');
  cut.tick(400);
  composed(frame());
  assert.deepEqual(frame(),[]);
});

test('#1777 the card and the 3D world share one cut decision from the space data',async()=>{
  const {foregroundCutMode}=await import('../test-build/logic.js');
  const graph={cutaway:{parts:[{}],segments:[{}]}};
  assert.equal(foregroundCutMode(graph,'nearest'),'nearest');
  assert.equal(foregroundCutMode(graph,'facade'),'facade');
  assert.equal(foregroundCutMode(graph,undefined),undefined);
  for(const physical of [null,{},{cutaway:{parts:[],segments:[{}]}},{cutaway:{parts:[{}],segments:[]}}])
    assert.equal(foregroundCutMode(physical,'nearest'),undefined,'no wall graph, no floor-level contour');
});

test('#1777 wall mode is per space, off by default, and survives saving and reopening',async()=>{
  const {newSpaceDialogDraft,savedSpaceDialogDraft,spaceDialogSettings}=await import('../test-build/editors/space-dialog-draft.js');
  const {spaceDisplayOf}=await import('../test-build/logic.js');
  const space={id:'a',title:'A',settings:{wall_transparency_3d:45}};
  assert.equal(newSpaceDialogDraft('New').lowerWalls3d,undefined);
  assert.equal(spaceDisplayOf(space).lowerWalls3d,undefined);
  assert.equal(savedSpaceDialogDraft({...space,settings:{lower_walls_3d:true}}).lowerWalls3d,undefined);
  let draft=savedSpaceDialogDraft(space), settings=space.settings;
  for(const mode of ['facade','nearest',undefined]){
    settings=spaceDialogSettings({...draft,lowerWalls3d:mode},settings);
    assert.equal(settings.lower_walls_3d,mode);
    assert.equal(settings.wall_transparency_3d,45);
    const saved={...space,settings};
    draft=savedSpaceDialogDraft(saved);
    assert.equal(draft.lowerWalls3d,mode);
    assert.equal(spaceDisplayOf(saved).lowerWalls3d,mode);
    assert.equal(spaceDisplayOf(space).lowerWalls3d,undefined);
  }
  assert.equal('lower_walls_3d' in settings,false);
});

test('#1777 short returns follow the longer runs up and down, without crossing gaps or switching off interior walls in facade mode',()=>{
  const walls=[
    {id:'left',a:[0,-300],b:[0,0],full:140,half:15},
    {id:'return',a:[0,0],b:[120,0],full:140,half:15},
    {id:'right',a:[120,0],b:[120,260],full:140,half:15},
    {id:'loose',a:[120.2,0],b:[146,0],full:140,half:15},
  ];
  for(const order of [walls,walls.slice().reverse()]){
    const cut=new ForegroundCut({...source,segments:order},[],'nearest');
    const [a,r,b,loose]=walls.map(w=>cut.walls.get(w.id));
    const sync=initial=>{
      const selected=new Set(initial);
      cut.joinShortRuns([...cut.walls.values()],selected);
      return selected;
    };
    assert.deepEqual(sync([a,b]),new Set([a,b,r]));
    assert.deepEqual(sync([r,loose]),new Set([loose]));
    assert.deepEqual(sync([a]),new Set([a]));
    r.apertures.push({low:5,high:100,sill:0,head:100});
    assert.equal(sync([a,b]).has(r),false);
  }
  const facade=new ForegroundCut({...source,segments:walls},[],'facade');
  const [a,r,b]=[...facade.walls.values()];
  a.outside=b.outside=1;
  const selected=new Set([a,b]);
  facade.joinShortRuns([...facade.walls.values()],selected);
  assert.equal(selected.has(r),false);
});

test('#1777 2nd floor stairs: the taller wall spans the offset T and the adjacent L at its own width',async()=>{
  const {readFileSync}=await import('node:fs');
  const {config}=JSON.parse(readFileSync(new URL('../demo/ui-lab/default-plan/fixture.json',import.meta.url)));
  const {spaceModels}=await import('../test-build/space-geometry.js');
  const {createIsoStructuralSource}=await import('../test-build/iso-scene-geometry.js');
  const {GRID_PITCH}=await import('../test-build/canvas-constants.js');
  const {union}=await import('polyclip-ts');
  const canonical=projectViewPlanPair(config, {}).config;
  const rawSpace=canonical.spaces.find(s=>s.title==='2nd floor');
  // #1777 needs the original 140 cm section below the 200 cm return.
  // The furnished #2159 scene now uses full-height 270 cm walls.
  rawSpace.settings.wall_section_height_cm=140;
  const returnId='lab_object_2092';
  rawSpace.plan_graph.edges.find(w=>w.id===returnId).props={height_cm:200};
  const space=spaceModels(canonical).find(s=>s.id===rawSpace.id);
  const scene=createIsoStructuralSource({space,rawSpace,walls:rawSpace.walls, openCuts:[],openings:[],
    partitionCuts:()=>[],roomOpenings:()=>[],onBuild:()=>{},gridPitch:GRID_PITCH,
    wallKeyPitch:1,coordinateScale:1000}).build();
  const cut=new ForegroundCut(scene.cutaway,[],'nearest');
  const wall=id=>cut.walls.get('wall:lab_object_'+id);
  const back=wall(2092), point=back.a, cm=scene.cutaway.cm;
  const outline=shape=>shape.flatMap(p=>p.flatMap(r=>r.map(([x,y])=>[
    Math.round((x-point[0])/cm*1000)/1000,Math.round((y-point[1])/cm*1000)/1000
  ]))).filter(([x,y])=>Math.abs(x)<160&&Math.abs(y)<70);
  const corners=shape=>[...new Set(outline(shape).map(p=>p.join(',')))].sort();
  const expected=['-15,15','-15,-15','135,-15','135,15'].sort();
  assert.deepEqual(corners(scene.wallHeightFootprints.at(-1).geometry),expected);
  assert.equal(scene.cutaway.parts.some(p=>p.owners.includes(wall(2096).id)),false);
  const snapped=p=>p.ring.map(row=>row.map(v=>Math.round(v*1e5)/1e5));
  const high=()=>union(scene.cutaway.parts.filter(p=>cut.partHeight(p)>100*cm).map(p=>[snapped(p)]));
  for(const w of cut.walls.values())w.current=w===back?w.full:15*cm;
  assert.deepEqual(corners(high()),expected);
  // Reverse the high and low sides, including the unequal-width leg.
  for(const w of cut.walls.values())w.current=w===wall(2071)?w.full:15*cm;
  assert.deepEqual(corners(high()),['15,-5','15,15']);
  for(const w of cut.walls.values())w.current=w===wall(2097)?w.full:15*cm;
  assert.deepEqual(corners(high()),['-15,15','15,15']);
  const diagonal=view(6000,7000,6000,true);
  diagonal.zoom=.1;diagonal.updateProjectionMatrix();
  cut.pose(diagonal,false,true,0);
  assert.ok([2092,2097,2083].every(id=>wall(id).low));
});

test('#1777 a T gives the entire overlap to the highest arm during the transition, for split and unsplit through walls',async()=>{
  const {sharedHeightPieces}=await import('../test-build/wall-height-joints.js');
  const {polygon,pointNumbers}=await import('../test-build/wall-arrangement.js');
  const {union}=await import('polyclip-ts');
  for(const direction of [1,-1])for(const stemHalf of [6,15,20])for(const unsplit of [true,false]){
    const p=[0,0], a='left', b=unsplit?a:'right', c='stem';
    const arm=(id,u,h)=>({owners:[id],u,h,length:120});
    const arms=[arm(a,[-1,0],15),arm(b,[1,0],15),arm(c,[0,direction],stemHalf)];
    const raw=arms.map(({owners,u:[x,y],h})=>({owners,poly:polygon([
      [-y*h,x*h],[120*x-y*h,120*y+x*h],[120*x+y*h,120*y-x*h],[y*h,-x*h]
    ])}));
    const parts=sharedHeightPieces(raw,[{p,arms}],new Set()).map(({poly,...piece})=>({...piece,ring:poly.map(pointNumbers)}));
    const segments=arms.map(({owners,u,h})=>({id:owners[0],a:p,b:u.map(v=>v*120),half:h,full:140}));
    const cut=new ForegroundCut({...source,segments,parts},[],'nearest');
    const cornersAbove=z=>{
      const shape=union(cut.bands.filter(part=>Math.min(part.top,cut.partHeight(part))>z).map(part=>[part.ring]));
      assert.equal(shape.length,1);
      assert.equal(shape[0].length,1);
      return [...new Set(shape[0][0].map(pt=>pt.join(',')))].sort();
    };
    const stemCorners=[-stemHalf,stemHalf].flatMap(x=>[-15,120].map(y=>[x,direction*y].join(','))).sort();
    for(const z of [139,83,15,50,128]){
      cut.walls.get(a).current=cut.walls.get(b).current=140;
      cut.walls.get(c).current=z;
      assert.deepEqual(cornersAbove(z),['-120,-15','-120,15','120,-15','120,15']);
      cut.walls.get(a).current=cut.walls.get(b).current=z;
      cut.walls.get(c).current=140;
      assert.deepEqual(cornersAbove(z),stemCorners);
      if(unsplit)continue;
      // A height change on the main run must never turn this into an L mitre.
      for(const sign of [-1,1]){
        cut.walls.get(a).current=sign<0?140:z;
        cut.walls.get(b).current=sign>0?140:z;
        cut.walls.get(c).current=z;
        const rect=[-sign*stemHalf,sign*120].flatMap(x=>[-15,15].map(y=>[x,y].join(',')));
        assert.deepEqual(cornersAbove(z),rect.sort());
        cut.walls.get(c).current=140;
        const outline=[[sign*120,-15],[sign*120,15],[-sign*stemHalf,-15*direction],
          [sign*stemHalf,15*direction],[-stemHalf,120*direction],[stemHalf,120*direction]];
        assert.deepEqual(cornersAbove(z),outline.map(p=>p.join(',')).sort());
      }
    }
  }
});

test('#1777 in-line cuts stay square, an L and a crossing include the entire shared area in the higher wall',async()=>{
  const {sharedHeightPieces}=await import('../test-build/wall-height-joints.js');
  const {polygon,pointNumbers}=await import('../test-build/wall-arrangement.js');
  const {union}=await import('polyclip-ts');
  for(const [dirs,end] of [
    [[[1,0],[-1,0]],[[0,-10],[0,10]]],
    [[[1,0],[0,1]],[[-10,-10],[-10,10]]],
    [[[1,0],[-1,0],[0,1],[0,-1]],[[-10,-10],[-10,10]]],
  ]){
    const p=[0,0], arms=dirs.map((u,i)=>({u,h:10,length:120,owners:[String(i)]}));
    const raw=arms.map(({owners,u:[x,y]})=>({owners,poly:polygon([
      [-10*y,10*x],[120*x-10*y,120*y+10*x],[120*x+10*y,120*y-10*x],[10*y,-10*x]
    ])}));
    if(dirs.length===2 && dirs[1][1])raw.push({poly:polygon([p,[-10,0],[-10,-10],[0,-10]]),owners:['0','1']});
    const segments=arms.map(({u,owners})=>({id:owners[0],a:p,b:u.map(v=>v*120),half:10,full:140}));
    for(const order of [arms,arms.slice().reverse()]){
      const parts=sharedHeightPieces(raw,[{p,arms:order}],new Set()).map(({poly,...piece})=>({...piece,ring:poly.map(pointNumbers)}));
      const cut=new ForegroundCut({...source,segments,parts},[],'nearest');
      for(const w of cut.walls.values())w.current=w.id==='0'?140:15;
      const shape=union(parts.filter(part=>cut.partHeight(part)>15).map(part=>[part.ring]));
      assert.equal(shape.length,1);
      const points=shape[0][0].slice(0,-1).map(p=>p.join(',')).sort();
      assert.deepEqual(points,[...end,[120,-10],[120,10]].map(p=>p.join(',')).sort());
    }
  }
});

test('#1777 unequal L arms exchange the whole overlap when their heights cross, without a notch or a diagonal',async()=>{
  const {sharedHeightPieces}=await import('../test-build/wall-height-joints.js');
  const {polygon,pointNumbers}=await import('../test-build/wall-arrangement.js');
  const {union}=await import('polyclip-ts');
  const p=[0,0], arms=[
    {owners:['horizontal'],u:[1,0],h:15,length:120},
    {owners:['vertical'],u:[0,1],h:6,length:120}
  ];
  const rect=(x,y,X,Y)=>[[x,y],[X,y],[X,Y],[x,Y]];
  const raw=[
    {owners:arms[0].owners,poly:polygon(rect(0,-15,120,15))},
    {owners:arms[1].owners,poly:polygon(rect(-6,0,6,120))},
    {owners:arms.flatMap(arm=>arm.owners),poly:polygon(rect(-6,-15,0,0))}
  ];
  const segments=arms.map(({owners,u,h})=>({id:owners[0],a:p,b:u.map(v=>v*120),half:h,full:140}));
  const parts=sharedHeightPieces(raw,[{p,arms}],new Set()).map(({poly,owners})=>({ring:poly.map(pointNumbers),owners}));
  const cut=new ForegroundCut({...source,segments,parts},[],'nearest');
  const sorted=pts=>pts.map(pt=>pt.join(',')).sort();
  for(const x of [140,100,77.51,77.5,77.49,60,15]){
    const y=155-x;
    cut.walls.get('horizontal').current=x;
    cut.walls.get('vertical').current=y;
    const high=union(parts.filter(part=>cut.partHeight(part)===Math.max(x,y)).map(part=>[part.ring]));
    assert.equal(high.length,1);
    assert.equal(high[0].length,1);
    const expected=x===y ? [[-6,-15],[120,-15],[120,15],[6,15],[6,120],[-6,120]]
      : x>y ? rect(-6,-15,120,15) : rect(-6,-15,6,120);
    assert.deepEqual(sorted(high[0][0].slice(0,-1)),sorted(expected));
  }
});
