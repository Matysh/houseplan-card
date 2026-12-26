// #1794: replay real editor commands and check what happens to wall finish.
// node scenarios.mjs <checkout with test-build> [--json out.json]
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
const root = resolve(process.argv[2] || '.');
const load = name => import(pathToFileURL(resolve(root, 'test-build', name + '.js')).href);
const [{ commitGraphEditResult }, G, Q, move, attach, merge, del, copyMod, opt, resizeMod, geo, run] = await Promise.all([
  'graph-edit-intent', 'plan-graph', 'plan-exact', 'wall-node-move', 'wall-node-attach', 'wall-node-merge',
  'wall-node-delete', 'space-copy', 'plan-optimizer', 'resize', 'space-geometry', 'graph-opening-run'].map(load));
const { graphIndex, edgeKey, projectGraphSpace, applyGraphOperation } = G;
const { NORM_W, GRID_PITCH } = geo;
const clone = structuredClone, S = 240, pt = p => p.map(v => v / S);

// ---------- physical faces ----------
const sideOf = (e, ix, normal) => { // 'right' = (-uy, ux): plan has Y down
  const a = Q.pointToNumbers(ix.points.get(e.from)), b = Q.pointToNumbers(ix.points.get(e.to));
  return (-(b[1] - a[1]) * normal[0] + (b[0] - a[0]) * normal[1]) > 0 ? 'right' : 'left';
};
function faces(space) {
  const ix = graphIndex(space.plan_graph), out = [];
  const pos = id => Q.pointToNumbers(ix.points.get(id)).map(v => v * S);
  const area = new Map(space.plan_graph.rooms.map(r => [r.room, r.edges.reduce((s, x) => {
    const e = ix.edges.get(edgeKey(x)), a = pos(x.reverse ? e.to : e.from), b = pos(x.reverse ? e.from : e.to);
    return s + a[0] * b[1] - a[1] * b[0]; }, 0)]));
  for (const e of space.plan_graph.edges) {
    const a = pos(e.from), b = pos(e.to), L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    for (const side of ['left', 'right']) {
      const n = side === 'right' ? [-u[1], u[0]] : [u[1], -u[0]];
      const owner = space.plan_graph.rooms.find(r => r.edges.some(x => edgeKey(x) === edgeKey(e)
        && ((area.get(r.room) > 0) !== x.reverse ? 'right' : 'left') === side));
      out.push({ key: edgeKey(e), side, a, b, n, L, room: owner?.room, free: !space.plan_graph.rooms.some(r => r.edges.some(x => edgeKey(x) === edgeKey(e))) });
    }
  }
  return out;
}
// Room walls first: a free wall may lie on top of one.
const faceAt = (space, [x, y], n) => faces(space).sort((a, b) => Number(a.free) - Number(b.free)).find(f => {
  const t = ((x - f.a[0]) * (f.b[0] - f.a[0]) + (y - f.a[1]) * (f.b[1] - f.a[1])) / f.L ** 2;
  const d = Math.abs((x - f.a[0]) * (f.b[1] - f.a[1]) - (y - f.a[1]) * (f.b[0] - f.a[0])) / f.L;
  return t > 0 && t < 1 && d < 1e-6 && f.n[0] * n[0] + f.n[1] * n[1] > .99;
});

// ---------- three bindings ----------
const edgeProps = (space, key) => space.plan_graph.edges.find(e => edgeKey(e) === key)?.props;
const bindings = {
  // A: finish travels in the graph edge, side relative to from -> to.
  edge: { read: (space, f) => edgeProps(space, f.key)?.finish?.[f.side], next: () => null },
  // B: table keyed by room + boundary edge; no room -> "outside". IDs follow known lineage.
  room: {
    // A free wall has no room at all, so even this binding needs a stored side there.
    key: f => f.room ? `${f.room}|${f.key}` : f.free ? `free-${f.side}|${f.key}` : `outside|${f.key}`,
    read: (_s, f, t) => t[bindings.room.key(f)],
    next: (_before, _after, t, lineage) => { const out = { ...t };
      for (const [old, now] of Object.entries(lineage || {})) for (const [k, v] of Object.entries(t)) {
        const [owner, key] = k.split('|'); if (key === old) for (const n of now) out[`${owner}|${n}`] ??= v; }
      return out; } },
  // C: no identity, take the longest collinear overlap with the previous picture.
  geometry: {
    key: f => [f.key, f.side].join('|'),
    read: (_s, f, t) => t[bindings.geometry.key(f)],
    next: (before, after, t) => { const old = faces(before), out = {};
      for (const f of faces(after)) { let best = 0;
        for (const g of old) {
          if (f.n[0] * g.n[0] + f.n[1] * g.n[1] < .9999) continue;
          if (Math.abs((g.a[0] - f.a[0]) * f.n[0] + (g.a[1] - f.a[1]) * f.n[1]) > .1) continue; // 0.5 cm
          const u = [(f.b[0] - f.a[0]) / f.L, (f.b[1] - f.a[1]) / f.L], at = p => (p[0] - f.a[0]) * u[0] + (p[1] - f.a[1]) * u[1];
          const lo = Math.max(0, Math.min(at(g.a), at(g.b))), hi = Math.min(f.L, Math.max(at(g.a), at(g.b)));
          if (hi - lo > best + 1e-6) { best = hi - lo; out[bindings.geometry.key(f)] = t[bindings.geometry.key(g)]; }
        } }
      return out; } },
};

// ---------- world: one plan, three tables, one history ----------
class World {
  constructor() { this.space = projectGraphSpace({ id: 'f', title: 'Synthetic', cell_cm: 5, view_box: [0, 0, 1, 1], rooms: [], openings: [] },
    { version: 1, nodes: [], edges: [], rooms: [], dependencies: [] }).space; this.t = { room: {}, geometry: {} }; this.past = []; }
  accept(space, lineage) {
    this.past.push([this.space, this.t]);
    this.t = { room: bindings.room.next(this.space, space, this.t.room, lineage), geometry: bindings.geometry.next(this.space, space, this.t.geometry) };
    this.space = space; return this; }
  undo() { [this.space, this.t] = this.past.pop(); return this; }
  edit(change, intent) {
    const draft = clone(this.space); change(draft);
    const r = commitGraphEditResult(this.space, draft, intent), lineage = {};
    for (const e of this.space.plan_graph.edges) { const k = edgeKey(e);
      const d = [...(r.mapping.edges[k] || []).map(x => edgeKey(x.ref)), ...(r.resizeWallRecords?.descendants[k] || [])];
      if (d.length) lineage[k] = [...new Set(d)]; }
    this.lineage = lineage; return this.accept(r.space, lineage); }
  room(id, poly) { return this.edit(d => d.rooms.push({ id, name: id, poly: poly.map(pt) }), { kind: 'faces', rooms: [id] }); }
  thick(rooms, cm) { return this.edit(() => {}, { kind: 'thickness', rooms, cm }); }
  free(id, a, b, cm = 10) { return this.edit(d => (d.partitions ||= []).push({ id, a: pt(a), b: pt(b), cm }), { kind: 'partitions', ids: [id] }); }
  chain(id, at, from, cm = 10) { // continue a free wall through its own node, drawn towards it
    const ix = graphIndex(this.space.plan_graph), node = [...ix.points].find(([, p]) => Q.pointToNumbers(p).every((v, i) => Math.abs(v * S - at[i]) < 1e-6))[0];
    return this.edit(d => d.partitions.push({ id, a: pt(from), b: pt(at), cm }), { kind: 'partitions', ids: [id], endpointRefs: { [id]: [undefined, { kind: 'existing-node', node }] } }); }
  height(at, n, cm) { const f = faceAt(this.space, at, n), i = f.key.indexOf(':'), edge = { kind: f.key.slice(0, i), id: f.key.slice(i + 1) };
    return this.edit(() => {}, { kind: 'thickness', edges: [edge], cm: this.space.plan_graph.edges.find(e => edgeKey(e) === f.key).cm, height: { edge, cm } }); }
  caps() { return Object.fromEntries(this.space.plan_graph.edges.flatMap(e => ['start', 'end'].filter(c => e.props?.finish?.[c]).map(c => {
    const node = c === 'start' ? e.from : e.to, free = this.space.plan_graph.edges.filter(x => [x.from, x.to].includes(node)).length === 1;
    return [Q.pointToNumbers(graphIndex(this.space.plan_graph).points.get(node)).map(v => Math.round(v * S)).join(','), free ? 'открытый торец' : 'внутри стены']; }))); }
  tee(id, hostAt, normal, end, cm = 10) { // new wall whose start splits an existing one
    const f = faceAt(this.space, hostAt, normal), [kind, hid] = [f.key.slice(0, f.key.indexOf(':')), f.key.slice(f.key.indexOf(':') + 1)];
    const ix = graphIndex(this.space.plan_graph), e = ix.edges.get(f.key);
    const t = Q.encodeRational(Q.projectParameter(Q.readAuthoredPoint(pt(hostAt)), ix.points.get(e.from), ix.points.get(e.to)));
    return this.edit(d => (d.partitions ||= []).push({ id, a: pt(hostAt), b: pt(end), cm }), { kind: 'partitions', ids: [id],
      endpointRefs: { [id]: [{ kind: 'on-edge', edge: { kind, id: hid }, t, node: id + '-n', splitIds: [id + '-s'] }, undefined] } }); }
  drop(id) { return this.edit(d => { d.partitions = d.partitions.filter(p => p.id !== id); }, { kind: 'partitions', ids: [id] }); }
  paint(at, n, value) {
    const f = faceAt(this.space, at, n); if (!f) throw Error('no face at ' + at);
    const [kind, id] = [f.key.slice(0, f.key.indexOf(':')), f.key.slice(f.key.indexOf(':') + 1)];
    this.edit(d => { const e = d[kind === 'wall' ? 'wall_segments' : 'partitions'].find(x => x.id === id);
      e.finish = { ...e.finish, [f.side]: value }; if (value === undefined) delete e.finish[f.side]; }, { kind: 'metadata' });
    const [, before] = this.past[this.past.length - 1]; this.t = clone(before);
    this.t.room[bindings.room.key(f)] = value; this.t.geometry[bindings.geometry.key(f)] = value; return this; }
  resize(room, at, steps) { // drag the side whose middle is `at`
    const r = this.space.rooms.find(r => r.id === room), P = r.poly.map(p => p.map(v => v * S));
    const inputs = this.space.rooms.map(r => ({ ...r, poly: r.poly.map(p => p.map(v => v * NORM_W)) }));
    const openings = (this.space.openings || []).map(o => ({ ...o, x: o.x * NORM_W, y: o.y * NORM_W, length: o.length * NORM_W, hosted: !!o.host }));
    const edge = P.findIndex((p, i) => { const q = P[(i + 1) % P.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const t = ((at[0] - p[0]) * (q[0] - p[0]) + (at[1] - p[1]) * (q[1] - p[1])) / L ** 2;
      return t > 0 && t < 1 && Math.abs((at[0] - p[0]) * (q[1] - p[1]) - (at[1] - p[1]) * (q[0] - p[0])) / L < 1e-6; });
    const plan = resizeMod.resolveSafeResize(inputs, openings, room, edge, { eps: GRID_PITCH * .05, step: GRID_PITCH, minDim: GRID_PITCH * 6 });
    if (!plan.enabled) throw Error('resize refused: ' + JSON.stringify(plan.reason ?? plan));
    const moved = resizeMod.applySafeResize(inputs, openings, plan.plan, steps * GRID_PITCH);
    return this.edit(d => { for (const r of d.rooms) if (moved.polys[r.id]) r.poly = moved.polys[r.id].map(p => p.map(v => v / NORM_W));
      for (const o of d.openings || []) if (moved.openings[o.id]) [o.x, o.y] = moved.openings[o.id].map(v => v / NORM_W); },
    { kind: 'resize', rooms: plan.plan.roomIds, shared: plan.plan.shared }); }
  node(at) { const nodes = move.structuralWallNodes(this.space), n = nodes.find(n => Math.hypot(n.point[0] * S - at[0], n.point[1] * S - at[1]) < 1e-6);
    return move.prepareNodeMove(this.space, n, nodes, {}); }
  moveNode(at, to) { const r = move.applyNodeMove(this.node(at), pt(to), null); if (!r.ok) throw Error('node: ' + r.reason); return this.accept(r.space); }
  deleteNode(at) { const n = this.node(at).node, r = del.applyNodeDelete(this.space, { point: n.point, node_id: n.nodeId });
    if (!r.ok) throw Error('node delete: ' + r.reason);
    const kind = r.space.wall_segments.some(w => w.id === r.retained) ? 'wall:' : 'partition:'; return this.accept(r.space, { [kind + r.removed]: [kind + r.retained] }); }
  mergeNode(at, onto) { const plan = this.node(at), t = plan.nodes.find(n => Math.hypot(n.point[0] * S - onto[0], n.point[1] * S - onto[1]) < 1e-6);
    const r = merge.applyNodeMerge(plan, t.nodeId, null); if (!r.ok) throw Error('node merge: ' + r.reason); return this.accept(r.space); }
  // Another writer (import, a rebuilt catalogue) may store the same wall the other way round.
  reverse(at, n, transform) { const f = faceAt(this.space, at, n), g = clone(this.space.plan_graph), e = g.edges.find(e => edgeKey(e) === f.key);
    [e.from, e.to] = [e.to, e.from]; if (transform && e.props?.finish) { const { left, right, start, end, ...rest } = e.props.finish;
      e.props.finish = JSON.parse(JSON.stringify({ ...rest, left: right, right: left, start: end, end: start })); }
    for (const r of g.rooms) for (const x of r.edges) if (edgeKey(x) === f.key) x.reverse = !x.reverse;
    return this.accept(projectGraphSpace(this.space, g).space); }
  door(id, at, n, length = 16) { const f = faceAt(this.space, at, n), i = f.key.indexOf(':');
    const t = ((at[0] - f.a[0]) * (f.b[0] - f.a[0]) + (at[1] - f.a[1]) * (f.b[1] - f.a[1])) / f.L ** 2;
    return this.edit(d => { d.openings = [...(d.openings || []).filter(o => o.id !== id), { id, type: 'door', length: length / S, x: at[0] / S, y: at[1] / S,
      angle: Math.atan2(f.b[1] - f.a[1], f.b[0] - f.a[0]) * 180 / Math.PI, host: { kind: f.key.slice(0, i), id: f.key.slice(i + 1), t } }]; }, { kind: 'openings', ids: [id] }); }
  optimize() { const r = opt.optimizePlans({ model_version: 11, spaces: [this.space], markers: [], settings: {} }, {}, {}); return this.accept(r.config.spaces[0]); }
  get(at, n) { const f = faceAt(this.space, at, n); return f ? Object.fromEntries(Object.entries(bindings).map(([k, b]) => [k, b.read(this.space, f, this.t[k])])) : undefined; }
  count() { return this.space.plan_graph.edges.length; }
}
const E_ = [1, 0], W_ = [-1, 0], N_ = [0, -1], S_ = [0, 1];
// Living room 4x4 m | kitchen 4x4 m, shared wall x=80 (1 step = 5 cm)
const house = () => new World().room('living', [[0, 0], [80, 0], [80, 80], [0, 80]]).room('kitchen', [[80, 0], [160, 0], [160, 80], [80, 80]])
  .thick(['living', 'kitchen'], 15).paint([80, 40], W_, 'white').paint([80, 40], E_, 'green').paint([0, 40], W_, 'brick');
const both = (w, y) => [[[80, y], W_, 'white'], [[80, y], E_, 'green']];

const cases = [
  ['Исходный план', () => house(), w => both(w, 40)],
  ['Отрезок записан в обратную сторону, запись пересчитывает стороны', () => house().reverse([80, 40], E_, true), w => both(w, 40)],
  ['Отрезок записан в обратную сторону, запись не знает про стороны', () => house().reverse([80, 40], E_, false), w => both(w, 40)],
  ['Т-стык из гостиной делит общую стену', () => house().tee('t', [80, 32], W_, [50, 32]), w => [...both(w, 16), ...both(w, 60)]],
  ['Два Т-стыка, средняя часть кухни в плитке', () => house().tee('t', [80, 28], W_, [50, 28]).tee('u', [80, 52], W_, [50, 52]).paint([80, 40], E_, 'tile'),
    () => [[[80, 14], E_, 'green'], [[80, 40], E_, 'tile'], [[80, 66], E_, 'green'], [[80, 40], W_, 'white'], [[80, 14], W_, 'white'], [[80, 66], W_, 'white']]],
  ['То же, Т-стыки убраны: разная отделка не склеивается', () => house().tee('t', [80, 28], W_, [50, 28]).tee('u', [80, 52], W_, [50, 52]).paint([80, 40], E_, 'tile').drop('u').drop('t'),
    () => [[[80, 14], E_, 'green'], [[80, 40], E_, 'tile'], [[80, 66], E_, 'green'], [[80, 40], W_, 'white']], w => ({ shared: faces(w.space).filter(f => f.a[0] === 80 && f.b[0] === 80).length / 2 })],
  ['То же, часть возвращена к зелёной: склеивается в одну', () => house().tee('t', [80, 28], W_, [50, 28]).tee('u', [80, 52], W_, [50, 52]).paint([80, 40], E_, 'tile').paint([80, 40], E_, 'green').drop('u').drop('t'),
    w => [...both(w, 14), ...both(w, 40), ...both(w, 66)], w => ({ shared: faces(w.space).filter(f => f.a[0] === 80 && f.b[0] === 80).length / 2 })],
  ['Встречные перегородки, одинаковые на вид, склеены', () => new World().free('a', [0, 0], [40, 0]).chain('b', [40, 0], [80, 0]).paint([20, 0], N_, 'green').paint([20, 0], S_, 'white')
    .paint([60, 0], N_, 'green').paint([60, 0], S_, 'white').optimize(), () => [[[20, 0], N_, 'green'], [[60, 0], N_, 'green'], [[60, 0], S_, 'white']], w => ({ edges: w.count() })],
  ['Встречные перегородки, разные на вид, но с одинаковой записью', () => new World().free('a', [0, 0], [40, 0]).chain('b', [40, 0], [80, 0]).paint([20, 0], N_, 'green').paint([20, 0], S_, 'white')
    .paint([60, 0], S_, 'green').paint([60, 0], N_, 'white').optimize(), () => [[[20, 0], N_, 'green'], [[20, 0], S_, 'white'], [[60, 0], N_, 'white'], [[60, 0], S_, 'green']], w => ({ edges: w.count() })],
  ['Перемещён угол кухни', () => house().paint([160, 40], W_, 'green').moveNode([160, 80], [170, 90]), w => [...both(w, 40), [[165, 45], [-90 / Math.hypot(90, 10), 10 / Math.hypot(90, 10)], 'green']]],
  ['Перетащена общая стена целиком', () => house().resize('living', [80, 40], 6), () => [[[86, 40], W_, 'white'], [[86, 40], E_, 'green']]],
  ['Кухня отодвинута, бывшая общая стена разошлась', () => house().edit(d => { d.rooms.find(r => r.id === 'kitchen').poly = [[90, 0], [160, 0], [160, 80], [90, 80]].map(pt); }, { kind: 'resize', rooms: ['kitchen'] }),
    () => [[[80, 40], W_, 'white'], [[90, 40], E_, 'green'], [[80, 40], E_, undefined], [[90, 40], W_, undefined]]],
  ['Кухня удалена вместе со стенами', () => house().edit(d => { d.rooms = d.rooms.filter(r => r.id !== 'kitchen'); }, { kind: 'delete-room', room: 'kitchen', keepWalls: false }), w => both(w, 40)],
  ['Кухня удалена, возвращена через «Отменить»', () => house().edit(d => { d.rooms = d.rooms.filter(r => r.id !== 'kitchen'); }, { kind: 'delete-room', room: 'kitchen', keepWalls: false }).undo(), w => both(w, 40)],
  ['Кухня удалена с сохранением стен, затем обведена заново', () => house().paint([160, 40], W_, 'green').edit(d => { d.rooms = d.rooms.filter(r => r.id !== 'kitchen'); }, { kind: 'delete-room', room: 'kitchen', keepWalls: true })
    .room('kitchen-2', [[80, 0], [160, 0], [160, 80], [80, 80]]), w => [...both(w, 40), [[160, 40], W_, 'green']]],
  ['К кирпичному фасаду пристроена комната во всю длину', () => house().room('porch', [[-60, 0], [0, 0], [0, 80], [-60, 80]]), () => [[[0, 40], W_, 'brick']]],
  ['Пристройка закрыла половину фасада', () => house().room('porch', [[-60, 0], [0, 0], [0, 40], [-60, 40]]), () => [[[0, 20], W_, 'brick'], [[0, 60], W_, 'brick']]],
  ['Половина фасада закрыта, пристройка снова удалена', () => house().room('porch', [[-60, 0], [0, 0], [0, 40], [-60, 40]]).edit(d => { d.rooms = d.rooms.filter(r => r.id !== 'porch'); }, { kind: 'delete-room', room: 'porch', keepWalls: false }),
    () => [[[0, 20], W_, 'brick'], [[0, 60], W_, 'brick']], w => ({ facade: faces(w.space).filter(f => f.a[0] === 0 && f.b[0] === 0).length / 2 })],
  ['Независимая перегородка перенесена', () => new World().free('p', [10, 10], [50, 10]).paint([30, 10], N_, 'green').paint([30, 10], S_, 'white')
    .edit(d => { d.partitions[0].a = pt([20, 30]); d.partitions[0].b = pt([60, 30]); }, { kind: 'partitions', ids: ['p'] }), () => [[[40, 30], N_, 'green'], [[40, 30], S_, 'white']]],
  ['Независимая перегородка развёрнута на 90°', () => new World().free('p', [10, 10], [50, 10]).paint([30, 10], N_, 'green').paint([30, 10], S_, 'white').moveNode([50, 10], [10, 50]), () => [[[10, 30], E_, 'green'], [[10, 30], W_, 'white']]],
  ['Перегородка стала стеной новой комнаты', () => new World().free('p', [0, 0], [80, 0], 15).paint([40, 0], N_, 'brick').paint([40, 0], S_, 'white').room('r', [[0, 0], [80, 0], [80, 60], [0, 60]]), () => [[[40, 0], N_, 'brick'], [[40, 0], S_, 'white']]],
  ['Удалён узел между одинаковыми частями', () => house().tee('t', [80, 32], W_, [50, 32]).drop('t'), w => [...both(w, 16), ...both(w, 60)]],
  ['Толщина стены изменена', () => house().thick(['kitchen'], 25), w => both(w, 40)],
  ['Высота стены изменена и возвращена', () => house().height([80, 40], E_, 200).height([80, 40], E_, undefined), w => both(w, 40)],
  ['Дверь добавлена и сдвинута', () => house().door('d', [80, 30], E_).door('d', [80, 50], E_), w => [...both(w, 10), ...both(w, 70)]],
  ['Дверь стоит на стыке, одну часть перекрасили', () => house().tee('t', [80, 40], W_, [50, 40]).door('d', [80, 36], E_).drop('t').paint([80, 60], E_, 'tile'),
    () => [[[80, 60], E_, 'tile'], [[80, 60], W_, 'white'], [[80, 10], E_, 'green']], w => { const s = clone(w.space); run.annotateSpaceGraphOpeningRuns(s);
      return { wallPartsCutByDoor: run.graphOpeningRun(s.wall_segments.find(x => x.id === s.openings[0].host.id)).members.length }; }],
  ['Перегородка с крашеными торцами разделена и склеена', () => new World().free('p', [0, 0], [80, 0]).edit(d => { d.partitions[0].finish = { start: 'red', end: 'blue', right: 'white' }; }, { kind: 'metadata' }).tee('t', [40, 0], S_, [40, 30]),
    () => [], w => ({ split: w.caps(), joined: w.drop('t').caps(), edges: w.count() })],
  ['Поверх крашеной стены лежит такая же перегородка без отделки, «Навести порядок»', () => house().paint([160, 40], E_, 'brick').free('p', [160, 0], [160, 80], 15).optimize(),
    () => [[[160, 40], E_, 'brick']], w => ({ partitionsLeft: w.space.partitions?.length || 0 })],
  ['Поверх крашеной стены лежит перегородка с другой отделкой, «Навести порядок»', () => house().paint([160, 40], E_, 'brick').free('p', [160, 0], [160, 80], 15).edit(d => { d.partitions[0].finish = { left: 'tile', right: 'tile' }; }, { kind: 'metadata' }).optimize(),
    () => [[[160, 40], E_, 'brick']], w => ({ partitionsLeft: w.space.partitions?.length || 0 })],
  ['Удаление узла между разной отделкой', () => new World().free('a', [0, 0], [40, 0]).chain('b', [40, 0], [80, 0]).paint([20, 0], N_, 'green').paint([60, 0], N_, 'white').deleteNode([40, 0]), () => [[[20, 0], N_, 'green'], [[60, 0], N_, 'white']]],
  ['Объединены гостиная и кухня', () => house().paint([160, 40], W_, 'green').paint([0, 40], E_, 'white').edit(d => { d.rooms = d.rooms.filter(r => r.id !== 'kitchen');
    d.rooms[0].poly = [[0, 0], [160, 0], [160, 80], [0, 80]].map(pt); }, { kind: 'merge-rooms', keep: 'living', drop: 'kitchen', sourceEdges: house().space.plan_graph.edges }), () => [[[160, 40], W_, 'green'], [[0, 40], E_, 'white'], [[0, 40], W_, 'brick']]],
  ['Пространство продублировано', () => { const w = house(); const r = copyMod.createSpaceCopyCandidate({ model_version: 11, spaces: [w.space], markers: [], settings: {} }, 'f', 'Copy', 'seed1', {});
    return w.accept(r.space); }, w => both(w, 40), null, 'copy'],
  ['Сохранение и повторное открытие', () => { const w = house(); return w.accept(JSON.parse(JSON.stringify(w.space))); }, w => both(w, 40)],
  ['«Навести порядок» на готовом плане', () => house().tee('t', [80, 28], W_, [50, 28]).optimize(), w => [...both(w, 14), ...both(w, 60)]],
];

const rows = [];
for (const [name, make, expected, facts, kind] of cases) {
  let w, error; try { w = make(); } catch (e) { error = e.message; }
  if (error) { rows.push({ name, error }); continue; }
  const checks = expected(w).map(([at, n, want]) => ({ at, n, want, got: w.get(at, n) }));
  const verdict = {};
  for (const b of Object.keys(bindings)) {
    // The copy has a new space and new IDs: geometric transfer never runs there, room keys cannot match.
    const bad = checks.filter(c => (kind === 'copy' && b === 'geometry' ? undefined : c.got?.[b]) !== c.want);
    verdict[b] = bad.length ? bad.map(c => `${c.at}→${c.n.map(v => +v.toFixed(2))}: ${kind === 'copy' && b === 'geometry' ? undefined : c.got ? c.got[b] : 'нет грани'} вместо ${c.want}`) : 'ok';
  }
  rows.push({ name, ...verdict, ...(facts ? { facts: facts(w) } : {}) });
}
const text = v => v === 'ok' ? '✓' : '✗ ' + v.join('; ');
for (const r of rows) console.log(r.error ? `!! ${r.name}: ${r.error}` : `${r.name}\n   отрезок: ${text(r.edge)}\n   комната: ${text(r.room)}\n   геометрия: ${text(r.geometry)}${r.facts ? '\n   ' + JSON.stringify(r.facts) : ''}`);
for (const b of Object.keys(bindings)) console.log(b, rows.filter(r => r[b] === 'ok').length + '/' + rows.length);
const at = process.argv.indexOf('--json'); if (at > 0) writeFileSync(process.argv[at + 1], JSON.stringify(rows, null, 1) + '\n');
