import { visitSvgPath } from './svg-path-bounds.mjs';

const WELD = .015;
// In native artwork units (cm), keep chord error below the weld tolerance
// with room for rounded SVG coordinates: a stroke ending on a curve must
// still meet the flattened curve instead of opening the bounded region.
const FLATNESS = .01;
const sub = ([x, y], [a, b]) => [x - a, y - b];
const cross = ([x, y], [a, b]) => x * b - y * a;
const dot = ([x, y], [a, b]) => x * a + y * b;
const along = ([x, y], [dx, dy], t) => [x + t * dx, y + t * dy];
const midpoint = (a, b) => along(a, sub(b, a), .5);

function flatten(d) {
  const segments = [];
  const add = (a, b) => {
    const v = sub(b, a), length2 = dot(v, v);
    if (length2 > 0) segments.push({ a, b, v, length2, cuts: [0, 1] });
  };
  const curve = (a, b, c, e) => {
    const span = sub(e, a), length2 = dot(span, span);
    const flat = p => {
      const t = length2 ? Math.max(0, Math.min(1, dot(sub(p, a), span) / length2)) : 0;
      const off = sub(p, along(a, span, t));
      return dot(off, off) <= FLATNESS ** 2;
    };
    if (flat(b) && flat(c)) return add(a, e);
    const ab = midpoint(a, b), bc = midpoint(b, c), ce = midpoint(c, e);
    const left = midpoint(ab, bc), right = midpoint(bc, ce), center = midpoint(left, right);
    curve(a, ab, left, center);
    curve(center, right, ce, e);
  };
  visitSvgPath(d, {
    move: () => {},
    line: (x, y, a, b) => add([x, y], [a, b]),
    curve: (x, y, a, b, c, e, f, g) => curve([x, y], [a, b], [c, e], [f, g]),
  });
  return segments;
}

function addJunctions(s, t) {
  for (const axis of [0, 1]) {
    if (Math.max(s.a[axis], s.b[axis]) + WELD < Math.min(t.a[axis], t.b[axis]) ||
        Math.max(t.a[axis], t.b[axis]) + WELD < Math.min(s.a[axis], s.b[axis])) return;
  }
  // Split T-junctions and coincident details at their endpoints. Some
  // designer paths have the same T-junction rounded to different decimals.
  const meet = (segment, point) => {
    const offset = sub(point, segment.a);
    const at = dot(offset, segment.v) / segment.length2;
    if (at > 0 && at < 1 && cross(offset, segment.v) ** 2 <= WELD ** 2 * segment.length2) {
      segment.cuts.push(at);
    }
  };
  meet(s, t.a); meet(s, t.b); meet(t, s.a); meet(t, s.b);
  const det = cross(s.v, t.v);
  if (Math.abs(det) < 1e-10) return;
  const delta = sub(t.a, s.a);
  const u = cross(delta, t.v) / det, v = cross(delta, s.v) / det;
  if (u > 0 && u < 1 && v > 0 && v < 1) { s.cuts.push(u); t.cuts.push(v); }
}

/** Boundary walks of the bounded regions in the designer's line drawing.
 * The outer walk of each connected component covers all its bounded faces;
 * open strokes contribute no area and disconnected regions are not bridged.
 * Simply enabling pointer-events:all on the original d closes each open
 * subpath separately; a sofa seat, for example, is outlined by several of them.
 */
export function furnitureHitSilhouette(d) {
  const segments = flatten(d);
  for (let i = 0; i < segments.length; i++) {
    for (let j = 0; j < i; j++) addJunctions(segments[i], segments[j]);
  }
  const vertices = [];
  const weld = p => {
    const same = vertices.find(v => Math.hypot(...sub(p, v.p)) <= WELD);
    if (same) return same;
    const v = { p, edges: [] };
    vertices.push(v);
    return v;
  };
  const connect = (a, b) => {
    if (a === b || a.edges.some(edge => edge.to === b)) return;
    const forward = { from: a, to: b };
    const reverse = { from: b, to: a, reverse: forward };
    forward.reverse = reverse;
    a.edges.push(forward); b.edges.push(reverse);
  };
  for (const { a, v, cuts } of segments) {
    const chain = cuts.sort((x, y) => x - y).map(t => weld(along(a, v, t)));
    for (let i = 1; i < chain.length; i++) connect(chain[i - 1], chain[i]);
  }
  const angle = ({ from, to }) => Math.atan2(to.p[1] - from.p[1], to.p[0] - from.p[0]);
  for (const v of vertices) v.edges.sort((a, b) => angle(a) - angle(b));
  const paths = [], visited = new Set();
  for (const v of vertices) for (const start of v.edges) {
    if (visited.has(start)) continue;
    const loop = [];
    let edge = start, area = 0;
    do {
      visited.add(edge);
      loop.push(edge.from.p);
      area += cross(edge.from.p, edge.to.p);
      const outgoing = edge.to.edges;
      edge = outgoing[(outgoing.indexOf(edge.reverse) + outgoing.length - 1) % outgoing.length];
    } while (edge !== start);
    // Only the exterior walk has negative signed area. Straight segments
    // visited in both directions cancel; a standalone open detail has area 0.
    if (area < -(WELD ** 2)) {
      const points = loop.map(p => p.map(n => Math.round(n * 1000) / 1000).join(' '));
      paths.push(`M${points.join('L')}Z`);
    }
  }
  return paths.join('');
}
