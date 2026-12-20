import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  centimetresPerCell, centimetresToNormalized, normalizedToCentimetres,
  centimetresToRender, renderToCentimetres,
  CM_PER_PLAN_UNIT, planLengthFromCm, planLengthToCm, renderLengthFromCm, renderLengthToCm,
  sourcePlanSpanCm, sourceRenderUnitsPerCm,
} from '../test-build/physical-coordinates.js';
import { iconUnit, spaceModels } from '../test-build/space-geometry.js';
import { decodePoint, decodeRational, encodePoint, mul, parseDecimal, toNumber } from '../test-build/plan-exact.js';
import { projectGraphSpace, verifyGraphProjection } from '../test-build/plan-graph.js';

test('#1843: a versioned floor uses centimetres independently of UI units, step and shadow field', () => {
  assert.equal(centimetresPerCell({}), 5);
  assert.equal(centimetresPerCell({ cell_cm: 2.54 }), 2.54);
  for (const settings of [{ imperial: true, snap: 2.54 }, { imperial: false, snap: 10 }]) {
    for (const shadow of [{}, { cell_cm: 5 }, { cell_cm: 1 }]) {
      const floor = { id: 's', coordinate_version: 1, rooms: [], ...shadow };
      assert.equal(centimetresPerCell(floor), 1);
      assert.equal(iconUnit(spaceModels({ spaces: [floor], settings })[0]), renderLengthFromCm(1200));
    }
  }
});

test('#1843: physical and render distances round-trip without quantizing', () => {
  for (const cm of [0, -0.1, 123.04, -3289.102]) {
    for (const scale of [0.1, 1, 1.37, 2.54, 5]) {
      const position = centimetresToNormalized(cm, scale);
      assert.ok(Math.abs(position * 240 * scale - cm) < 1e-9);
      assert.ok(Math.abs(normalizedToCentimetres(position, scale) - cm) < 1e-9);
      assert.ok(Math.abs(renderToCentimetres(centimetresToRender(cm, scale), scale) - cm) < 1e-9);
    }
  }
});

test('#1849 writer geometry decodes the source physical span independently of View', () => {
  for (const [source, expected] of [
    [{}, 1200],
    [{ cell_cm: 2.54 }, 609.6],
    [{ coordinate_version: 1 }, 240],
    [{ coordinate_version: 1, cell_cm: 5, snap: 10, zoom: 3 }, 240],
  ]) {
    assert.equal(sourcePlanSpanCm(source), expected);
    assert.equal(sourceRenderUnitsPerCm(source), 1000 / expected);
  }
});

test('#1849: a single working frame matches the migrated physical coordinates without rounding', () => {
  const { span_cm, vectors } = JSON.parse(readFileSync(new URL('./fixtures/1849-coordinate-frame.json', import.meta.url)));
  assert.equal(CM_PER_PLAN_UNIT, span_cm);
  const equal = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} ≠ ${expected}`);
  for (const { cell_cm, old, working, cm } of vectors) {
    for (const [i, coordinate] of working.entries()) {
      equal(planLengthToCm(coordinate), cm[i]);
      equal(normalizedToCentimetres(old[i], cell_cm), cm[i]);
      equal(planLengthFromCm(cm[i]), coordinate);
      equal(renderLengthToCm(renderLengthFromCm(cm[i])), cm[i]);
    }
  }
});

test('#1849: exact portable anchors agree with the backend migration fixture', () => {
  const { structure: s } = JSON.parse(readFileSync(new URL('./fixtures/1849-coordinate-frame.json', import.meta.url)));
  const ratio = parseDecimal(s.cell_cm);
  const nodes = s.graph.nodes.map(({ id, p }) => ({ id, p: encodePoint(decodePoint(p).map(q => mul(q, ratio))) }));
  assert.deepEqual(nodes.map(n => n.p), s.working_points);
  const graph = { ...s.graph, nodes };
  const base = { id: 'f', coordinate_version: 1, rooms: [],
    openings: [{ ...s.window, length: s.working_window.length }] };
  const { space } = projectGraphSpace(base, graph);
  assert.deepEqual(space.plan_graph.nodes.map(n => n.id), s.graph.nodes.map(n => n.id));
  assert.deepEqual(space.plan_graph.edges, s.graph.edges);
  assert.deepEqual(space.openings[0].host, { ...s.window.host, t: 1 / 3 });
  for (const axis of ['x', 'y']) {
    assert.equal(space.openings[0][axis], toNumber(decodeRational(s.working_window[axis])));
  }
  const decoded = JSON.parse(JSON.stringify(space));
  verifyGraphProjection(decoded, decoded.plan_graph);
  assert.deepEqual(projectGraphSpace(decoded, decoded.plan_graph).space, space);
});
