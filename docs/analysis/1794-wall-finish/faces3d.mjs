// #1794: which wall face was hit? Real masonry -> real shell -> three.js ray.
// Also: groups for "paint similar" and the price on a dense plan.
// node faces3d.mjs <checkout with test-build> [--bench]
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector2 } from 'three';
const root = resolve(process.argv[2] || '.');
const load = name => import(pathToFileURL(resolve(root, 'test-build', name + '.js')).href);
const [{ commitGraphEdit }, G, Q, direct, shellMod, { NORM_W }] = await Promise.all(
  ['graph-edit-intent', 'plan-graph', 'plan-exact', 'direct-wall-geometry', 'plan-3d-wall-shell', 'space-geometry'].map(load));
const { edgeKey, graphIndex, projectGraphSpace } = G;
const S = 240, CM = NORM_W / (S * 5), clone = structuredClone, pt = p => p.map(v => v / S); // 1 step = 5 cm
const empty = () => projectGraphSpace({ id: 'f', cell_cm: 5, rooms: [], openings: [] }, { version: 1, nodes: [], edges: [], rooms: [], dependencies: [] }).space;
const edit = (space, change, intent) => { const d = clone(space); change(d); return commitGraphEdit(space, d, intent); };

// ---------- resolver: numbers come from the saved wall, never from a triangle ----------
function wallIndex(space) {
  const ix = graphIndex(space.plan_graph), free = new Map();
  for (const e of space.plan_graph.edges) for (const n of [e.from, e.to]) free.set(n, (free.get(n) || 0) + 1);
  return space.plan_graph.edges.filter(e => e.cm > 0).map(e => {
    const [a, b] = [e.from, e.to].map(n => Q.pointToNumbers(ix.points.get(n)).map(v => v * NORM_W)), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { key: edgeKey(e), a, b, L, u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], half: e.cm * CM / 2, open: { start: free.get(e.from) === 1, end: free.get(e.to) === 1 } }; });
}
const TOL = .05 * CM;
function resolveFace(walls, holes, [x, z], [nx, ny, nz], owners) {
  let best;
  for (const w of walls) {
    if (owners && !owners.includes(w.key)) continue;
    const s = (x - w.a[0]) * w.u[0] + (z - w.a[1]) * w.u[1], d = -(x - w.a[0]) * w.u[1] + (z - w.a[1]) * w.u[0];
    if (Math.abs(d) > w.half + TOL) continue;
    const over = Math.max(-s, s - w.L, 0); // mitres run past the axis at a corner
    if (over > 4 * w.half + TOL) continue;
    let face;
    if (ny > .9) face = 'top';
    else {
      const across = -nx * w.u[1] + nz * w.u[0], along = nx * w.u[0] + nz * w.u[1];
      if (Math.abs(across) > .999 && Math.abs(Math.abs(d) - w.half) <= TOL) face = across > 0 ? 'right' : 'left';
      else if (Math.abs(along) > .999) {
        const hole = holes.find(h => h.key === w.key && (Math.abs(s - h.lo) <= TOL || Math.abs(s - h.hi) <= TOL));
        if (hole) face = 'reveal:' + hole.id;
        else if (w.open.start && Math.abs(s) <= TOL) face = 'start';
        else if (w.open.end && Math.abs(s - w.L) <= TOL) face = 'end';
      }
    }
    if (face && (!best || over < best.over - TOL || Math.abs(over - best.over) <= TOL && w.key < best.key)) best = { key: w.key, face, over };
  }
  return best && best.key + '/' + best.face;
}
const inside = (ring, [x, y]) => { let yes = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j];
  if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) yes = !yes; } return yes; };

function build(space, height = 270 * CM) {
  const openings = (space.openings || []).map(o => ({ ...o, x: o.x * NORM_W, y: o.y * NORM_W, length: o.length * NORM_W }));
  const geom = direct.directWallGeometry({ graph: space.plan_graph, scale: NORM_W }, CM, openings, []);
  const shell = shellMod.plan3dWallShell(geom.geom, [], height), walls = wallIndex(space);
  const holes = openings.flatMap(o => { const w = walls.find(w => w.key === edgeKey(o.host)), s = (o.x - w.a[0]) * w.u[0] + (o.y - w.a[1]) * w.u[1];
    return [{ id: o.id, key: w.key, lo: s - o.length / 2, hi: s + o.length / 2 }]; });
  return { geom, shell, walls, holes, height };
}
/** Merged side quads may cover several saved walls. Cut them where the owner of the face changes. */
function splitSides(model) {
  const lines = new Map(), id = (nx, nz, off) => [nx, nz].map(v => Math.round(v * 1e4)).join() + '|' + Math.round(off / TOL / 2);
  for (const w of model.walls) for (const side of ['right', 'left']) {
    const s = side === 'right' ? 1 : -1, n = [-w.u[1] * s, w.u[0] * s], off = w.a[0] * n[0] + w.a[1] * n[1] + w.half, k = id(...n, off);
    const at = [w.a, w.b].map(p => p[0] * n[1] - p[1] * n[0]).sort((a, b) => a - b);
    (lines.get(k) || lines.set(k, []).get(k)).push({ face: w.key + '/' + side, lo: at[0], hi: at[1] }); }
  const out = [];
  for (const quad of shellMod.plan3dWallSideFaces(model.shell.bands)) {
    const [[ax, az, low], [bx, bz], [, , high]] = quad, L = Math.hypot(bx - ax, bz - az), n = [(bz - az) / L, -(bx - ax) / L], off = ax * n[0] + az * n[1];
    const key = Math.round(off / TOL / 2), pre = [n[0], n[1]].map(v => Math.round(v * 1e4)).join() + '|';
    const list = [-1, 0, 1].flatMap(i => lines.get(pre + (key + i)) || []);
    const t = p => p[0] * n[1] - p[1] * n[0], t0 = t([ax, az]), t1 = t([bx, bz]), lo = Math.min(t0, t1), hi = Math.max(t0, t1);
    const cuts = [lo, hi, ...list.flatMap(l => [l.lo, l.hi]).filter(v => v > lo + TOL && v < hi - TOL)].sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > TOL);
    const pieces = [];
    for (let i = 1; i < cuts.length; i++) { const mid = (cuts[i - 1] + cuts[i]) / 2;
      const own = list.map(l => ({ l, over: Math.max(l.lo - mid, mid - l.hi, 0) })).sort((a, b) => a.over - b.over || (a.l.face < b.l.face ? -1 : 1))[0];
      const face = own && own.over < 60 * CM ? own.l.face : undefined, last = pieces[pieces.length - 1];
      if (last && last.face === face) last.hi = cuts[i]; else pieces.push({ face, lo: cuts[i - 1], hi: cuts[i] }); }
    for (const p of pieces) { const at = v => { const k = (v - t0) / (t1 - t0); return [ax + (bx - ax) * k, az + (bz - az) * k]; };
      const [p0, p1] = t0 < t1 ? [at(p.lo), at(p.hi)] : [at(p.hi), at(p.lo)]; out.push({ face: p.face, quad: [[...p0, low], [...p1, low], [...p1, high], [...p0, high]] }); }
  }
  return out;
}
/** Faces that "paint similar" would list. A face is judged at its own surface. */
function groups(space) {
  const walls = wallIndex(space), rooms = space.rooms.map(r => ({ id: r.id, ring: r.poly.map(p => p.map(v => v * NORM_W)) }));
  const roomAt = p => rooms.find(r => inside(r.ring, p))?.id, out = { facade: [] };
  for (const w of walls) { const side = s => roomAt([(w.a[0] + w.b[0]) / 2 - w.u[1] * s * (w.half + CM), (w.a[1] + w.b[1]) / 2 + w.u[0] * s * (w.half + CM)]);
    const right = side(1), left = side(-1);
    for (const [face, own, other] of [['right', right, left], ['left', left, right]]) {
      if (own) (out[own] ||= []).push(w.key + '/' + face); else if (other && w.key.startsWith('wall:')) out.facade.push(w.key + '/' + face); } }
  return out;
}

// ---------- check ----------
let demo = empty();
const face = (id, poly) => { demo = edit(demo, d => d.rooms.push({ id, name: id, poly: poly.map(pt) }), { kind: 'faces', rooms: [id] }); };
face('living', [[0, 0], [80, 0], [80, 80], [0, 80]]); face('kitchen', [[80, 0], [160, 0], [160, 60], [80, 60]]);
face('hall', [[160, 0], [200, 0], [240, 40], [240, 100], [160, 100], [160, 60]]);
demo = edit(demo, () => {}, { kind: 'thickness', rooms: ['living', 'kitchen', 'hall'], cm: 15 });
demo = edit(demo, d => (d.partitions ||= []).push({ id: 'screen', a: pt([20, 40]), b: pt([50, 40]), cm: 10 }), { kind: 'partitions', ids: ['screen'] });
demo = edit(demo, d => d.partitions.push({ id: 'slant', a: pt([180, 60]), b: pt([210, 80]), cm: 10 }), { kind: 'partitions', ids: ['slant'] });
const host = demo.wall_segments.find(w => w.a[0] === pt([80])[0] && w.b[0] === w.a[0] && Math.min(w.a[1], w.b[1]) === 0);
demo = edit(demo, d => d.openings.push({ id: 'door', type: 'door', length: 18 / S, x: host.a[0], y: 30 / S, angle: 90, host: { kind: 'wall', id: host.id, t: Math.abs(30 / S - host.a[1]) / Math.abs(host.b[1] - host.a[1]) } }), { kind: 'openings', ids: ['door'] });

const mesh = (quads, caps) => { const pos = []; const tri = (a, b, c) => pos.push(a[0], a[2], a[1], b[0], b[2], b[1], c[0], c[2], c[1]);
  for (const q of quads) { tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]); } for (const t of caps) tri(...t);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); return new Mesh(g, new MeshBasicMaterial({ side: DoubleSide })); };
const { ShapeUtils } = await import('three');
const capTriangles = model => model.geom.geom.flatMap(poly => { const open = poly.map(r => r.slice(0, -1).map(p => new Vector2(...p))), all = open.flat();
  return ShapeUtils.triangulateShape(open[0], open.slice(1)).map(t => t.map(i => [all[i].x, all[i].y, model.height])); });
const seen = new Map(), stats = { rays: 0, hits: 0, resolved: 0, unresolved: 0, wrongOwner: 0 }, misses = [];
for (const height of [270 * CM, 15 * CM]) { // full wall and the 15 cm remainder of #1777
  const model = build(demo, height), quads = splitSides(model), parts = direct.directCutawayParts(model.geom.roomGeom);
  const m = mesh(quads.map(q => q.quad), capTriangles(model)); m.updateMatrixWorld(true);
  const ray = new Raycaster(), c = [120 / S * NORM_W, 50 / S * NORM_W], R = 1400 * CM;
  for (let yaw = 0; yaw < 360; yaw += 15) for (const pitch of [20, 50, 80]) {
    const cam = new PerspectiveCamera(45, 4 / 3, .01 * R, 10 * R), y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
    cam.position.set(c[0] + R * Math.cos(p) * Math.cos(y), R * Math.sin(p), c[1] + R * Math.cos(p) * Math.sin(y)); cam.lookAt(c[0], 0, c[1]); cam.updateMatrixWorld(true);
    for (let i = -1; i <= 1; i += .0625) for (let j = -1; j <= 1; j += .0625) {
      stats.rays++; ray.setFromCamera(new Vector2(i, j), cam); const hit = ray.intersectObject(m)[0]; if (!hit) continue; stats.hits++;
      const n = hit.face.normal.clone(); if (n.dot(ray.ray.direction) > 0) n.negate(); const { x, y: h, z } = hit.point;
      const at = [x, z], id = resolveFace(model.walls, model.holes, at, [n.x, n.y, n.z]);
      if (!id) { stats.unresolved++; misses.push([x / NORM_W * S, z / NORM_W * S, n.x, n.y, n.z].map(v => +v.toFixed(2))); continue; }
      stats.resolved++;
      const probe = [x - n.x * .3 * CM, z - n.z * .3 * CM], owners = parts.filter(q => inside(q.ring, probe)).flatMap(q => q.owners);
      if (owners.length && !owners.includes(id.split('/')[0])) stats.wrongOwner++;
      const f = seen.get(id) || seen.set(id, new Set()).get(id); f.add(yaw); void h;
    }
  }
}
console.log(JSON.stringify(stats)); if (misses.length) console.log('без ответа, примеры:', JSON.stringify(misses.slice(0, 6)));
const expected = wallIndex(demo).flatMap(w => ['left', 'right', 'top', ...(w.open.start ? ['start'] : []), ...(w.open.end ? ['end'] : [])].map(f => w.key + '/' + f));
console.log('граней ожидалось', expected.length, 'найдено', expected.filter(f => seen.has(f)).length, 'откосы', [...seen.keys()].filter(k => k.includes('reveal')).length ? 'отдельно от торцов' : 'не найдены');
console.log('не найдены:', expected.filter(f => !seen.has(f)));
const side = splitSides(build(demo)), named = side.filter(q => q.face);
console.log('боковых поверхностей в слитой геометрии', shellMod.plan3dWallSideFaces(build(demo).shell.bands).length, 'после разрезки', side.length, 'с адресом', named.length);
const g = groups(demo), name = f => f.split('/')[0].slice(0, 14) + '/' + f.split('/')[1];
console.log('группы', Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v.length])), 'ширма в гостиной:', g.living.filter(f => f.startsWith('partition')).map(name));
const all = Object.values(g).flat(); console.log('грань попала в две группы:', all.length - new Set(all).size);

// one group action = one saved edit; individual finish inside and outside the group
const read = (s, f) => { const [k, sd] = f.split('/'); return s.plan_graph.edges.find(e => edgeKey(e) === k).props?.finish?.[sd]; };
const paint = (s, list, value) => edit(s, d => { for (const f of list) { const [k, sd] = f.split('/'), i = k.indexOf(':');
  const e = d[k.startsWith('wall') ? 'wall_segments' : 'partitions'].find(x => x.id === k.slice(i + 1)); e.finish = { ...e.finish, [sd]: value }; } }, { kind: 'metadata' });
const accent = g.kitchen[0], other = g.living.find(f => f.split('/')[0] === g.kitchen.find(k => g.living.some(l => l.split('/')[0] === k.split('/')[0])).split('/')[0]);
const s1 = paint(paint(demo, [accent], 'accent'), [other], 'white'), s2 = paint(s1, g.kitchen, 'green');
console.log('группа кухни:', g.kitchen.every(f => read(s2, f) === 'green'), '| сторона гостиной цела:', read(s2, other) === 'white', '| фасад не тронут:', g.facade.every(f => read(s2, f) === undefined), '| акцент до и после отмены:', read(s1, accent), '(замещён в группе:', read(s2, accent) + ')');

if (process.argv.includes('--bench')) {
  const median = (fn, runs = 9, warm = 2) => { for (let i = 0; i < warm; i++) fn(); const t = []; for (let i = 0; i < runs; i++) { const s = performance.now(); fn(); t.push(performance.now() - s); } return +t.sort((a, b) => a - b)[runs >> 1].toFixed(2); };
  for (const n of [10, 20]) { // rooms 4 x 4 m in a grid
    const id = (x, y) => `n${x}_${y}`, graph = { version: 1, nodes: [], edges: [], rooms: [], dependencies: [] };
    for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) graph.nodes.push({ id: id(x, y), p: ['l', String(x * 80), String(y * 80)] });
    const add = (e, a, b) => graph.edges.push({ kind: 'wall', id: e, from: a, to: b, cm: 15 });
    for (let y = 0; y <= n; y++) for (let x = 0; x < n; x++) add(`h${x}_${y}`, id(x, y), id(x + 1, y));
    for (let y = 0; y < n; y++) for (let x = 0; x <= n; x++) add(`v${x}_${y}`, id(x, y), id(x, y + 1));
    const r = (i, reverse) => ({ kind: 'wall', id: i, reverse });
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) graph.rooms.push({ room: `r${x}_${y}`, edges: [r(`h${x}_${y}`, false), r(`v${x + 1}_${y}`, false), r(`h${x}_${y + 1}`, true), r(`v${x}_${y}`, true)] });
    const plain = projectGraphSpace({ ...empty(), rooms: graph.rooms.map(r => ({ id: r.room })) }, graph).space;
    const painted = clone(plain); for (const list of [painted.plan_graph.edges]) list.forEach((e, i) => { e.props = { finish: { left: { m: 'hp:plaster-' + i % 7, c: '#a0b0c0' }, right: { m: 'hp:brick-' + i % 5, s: [60, 60], r: 90 } } }; });
    const full = projectGraphSpace(painted, painted.plan_graph).space;
    const commit = s => () => commitGraphEdit(s, clone(s), { kind: 'thickness', edges: [{ kind: 'wall', id: 'v5_5' }], cm: 20 });
    // geometry caches are keyed by graph identity: clone the graph for a cold run
    const cold = s => () => build({ ...s, plan_graph: clone(s.plan_graph) });
    const model = build(full), hit = [model.walls[50].a[0] + 100 * CM * model.walls[50].u[0] - model.walls[50].u[1] * model.walls[50].half, model.walls[50].a[1] + 100 * CM * model.walls[50].u[1] + model.walls[50].u[0] * model.walls[50].half], nrm = [-model.walls[50].u[1], 0, model.walls[50].u[0]];
    const size = s => Math.round(JSON.stringify(s).length / 1024);
    const runs = n === 20 ? [3, 1] : [9, 2];
    console.log(JSON.stringify({ rooms: n * n, walls: graph.edges.length, faces: graph.edges.length * 2,
      'правка без отделки, мс': median(commit(plain), ...runs), 'правка с отделкой, мс': median(commit(full), ...runs),
      'кладка и оболочка с нуля, мс': median(cold(full), ...runs), 'разрезка граней, мс': median(() => splitSides(model)),
      'попадание, мс': median(() => { for (let i = 0; i < 100; i++) resolveFace(model.walls, model.holes, hit, nrm); }) / 100, 'группы, мс': median(() => groups(full)),
      'поверхностей до': shellMod.plan3dWallSideFaces(model.shell.bands).length, 'после': splitSides(model).length,
      'JSON без, КиБ': size(plain), 'JSON с отделкой, КиБ': size(full) }));
  }
}
