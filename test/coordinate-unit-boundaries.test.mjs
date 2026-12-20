import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCoordinateBoundaries, scanPython, scanTypeScript } from '../scripts/coordinate-unit-guard.mjs';

const file = 'src/example.ts';
const expectRules = (all, required) => {
  for (const rule of required) assert.ok(all.some(item => item.rule === rule), rule);
};

test('TypeScript sees computed cells, aliases and a variable unit passed to geometry', () => {
  const rows = scanTypeScript(`
import { centimetresPerCell as oldUnit } from './physical-coordinates';
function edit(space, cm) {
  const field = 'cell_' + 'cm';
  const previous = space[field];
  const useOld = oldUnit;
  const unit = previous || 5;
  return wallCmToUnits(cm, unit, useOld(space));
}
`, file);
  expectRules(rows, ['stored-cell', 'legacy-resolver', 'legacy-default', 'variable-geometry-unit']);
  assert.ok(rows.every(row => row.scope === 'edit' && row.line > 1 && row.help));
});

test('Python sees dict access, aliases and a variable unit passed to geometry', () => {
  const rows = scanPython([{ file: 'core.py', source: `
from .coordinate_units import coordinate_cm as old_unit
def edit(space, opening):
    field = "cell_" + "cm"
    previous = space.get(field)
    use_old = old_unit
    unit = previous or 5
    use_old(space)
    return validate_opening_section_widths(opening, unit)
` }]);
  expectRules(rows, ['stored-cell', 'legacy-resolver', 'legacy-default', 'variable-geometry-unit']);
  assert.ok(rows.every(row => row.scope === 'edit' && row.line > 1 && row.help));
});

test('TypeScript does not lose a legacy unit through a View basis or physical-span adapter', () => {
  const rows = scanTypeScript(`
import { sourceRenderUnitsPerCm as projectOlder } from './physical-coordinates';
function edit(space, cm, column) {
  wallCmToUnits(cm, viewCoordinateBasis(space).sceneUnitsPerCm);
  const { canonicalToScene: previous } = viewCoordinateBasis(space);
  columnBody(column, previous);
  wallCmToUnits(cm, projectOlder(space));
  columnBody(column, 1000 / sourcePlanSpanCm(space));
}
class Panel {
  draw(space, column) {
    columnBody(column, this.host._sceneUnitsPerCm);
    columnBody(column, space.viewBasis?.sceneUnitsPerCm);
  }
}
`, file);
  assert.equal(rows.filter(row => row.rule === 'legacy-resolver').length, 4);
  assert.equal(rows.filter(row => row.rule === 'variable-geometry-unit').length, 7);
});

test('Python counts source-span wrappers as compatibility calls and geometry inputs', () => {
  const rows = scanPython([{ file: 'core.py', source: `
from .coordinate_units import source_plan_span_cm as source_span
def edit(space, opening):
    validate_opening_section_widths(opening, source_plan_span_cm(space))
    scale = source_span(space)
    validate_opening_section_widths(opening, span_cm=scale)
` }]);
  assert.equal(rows.filter(row => row.rule === 'legacy-resolver').length, 2);
  assert.equal(rows.filter(row => row.rule === 'variable-geometry-unit').length, 2);
});

test('arbitrary authoring calls, option records and arithmetic track the old unit', () => {
  const rows = scanTypeScript(`
function edit(host, opening, value) {
  validOpeningSectionWidth(opening, host._cellCm);
  const options = { cellCm: host._cellCm };
  unknownWriter(options);
  const unit = host._cellCm;
  return value / (unit * 240);
}
`, file);
  assert.deepEqual(rows.filter(row => row.rule === 'variable-geometry-unit').map(row => row.line),
    [3, 4, 5, 7, 7, 7]);
});

test('a new wrapper cannot return the old scalar or assign it to a persisted field unnoticed', () => {
  const rows = scanTypeScript(`
const direct = host => host._cellCm;
function assign(host, draft) {
  draft.coordinate = host._cellCm;
  return host._cellCm;
}
`, file);
  assert.deepEqual(rows.filter(r => r.rule === 'variable-geometry-unit').map(r => r.line), [2, 4, 5]);
  const py = scanPython([{ file: 'core.py', source: `
def assign(space, draft):
    cm = source_plan_span_cm(space)
    draft["coordinate"] = cm
    return cm
` }]);
  assert.deepEqual(py.filter(r => r.rule === 'variable-geometry-unit').map(r => r.line), [4, 5]);
});

test('permitted port and getter implementations do not conceal their consumers', () => {
  const reason = 'Old projection stays at this named numerical output';
  const producer = { file, scope: 'Editor.constructor.sceneUnitsPerCm', rule: 'legacy-resolver', reason, unitOutput: 'member-call' };
  const getter = { file, scope: 'Panel.unitsPerCm', rule: 'legacy-resolver', reason, unitOutput: 'owned-getter' };
  const rows = scanTypeScript(`
class Editor {
  constructor(space) {
    const sceneUnitsPerCm = () => viewCoordinateBasis(space).sceneUnitsPerCm;
    this.port = { sceneUnitsPerCm };
  }
  commit(opening) { resolvePartitionOpeningCompat(opening, [], NORM_W, this.port.sceneUnitsPerCm()); }
}
class Panel {
  get unitsPerCm() { return sourceRenderUnitsPerCm(this.space); }
  commit(cm) { return writeFootprint(cm * this.unitsPerCm); }
}
class Other {
  commit(cm) { return writeFootprint(cm * this.unitsPerCm); }
}
`, file, [producer, getter]);
  const permitted = [producer, getter].flatMap(entry => [
    entry, { file, scope: entry.scope, rule: 'variable-geometry-unit', reason },
  ]);
  const errors = checkCoordinateBoundaries(rows, permitted).join('\n');
  assert.match(errors, /Editor\.commit.*variable-geometry-unit/);
  assert.match(errors, /Panel\.commit.*variable-geometry-unit/);
  assert.doesNotMatch(errors, /Other\.commit|Unused exception/);
});

test('conditional assignment taints the outer binding without leaking a shadow binding', () => {
  const rows = scanTypeScript(`
function edit(space, cm) {
  let unit;
  if (space.ready) {
    if (space.loaded) unit = viewCoordinateBasis(space).sceneUnitsPerCm;
  }
  wallCmToUnits(cm, unit);
}
function shadow(space, cm) {
  const unit = RENDER_UNITS_PER_CM;
  if (space.ready) {
    let unit;
    unit = sourceRenderUnitsPerCm(space);
    wallCmToUnits(cm, unit);
  }
  wallCmToUnits(cm, unit);
}
`, file);
  assert.deepEqual(rows.filter(row => row.rule === 'variable-geometry-unit')
    .map(row => [row.scope, row.line]), [['edit', 7], ['shadow', 14]]);
});

test('an allowed decoder does not exempt a neighbouring working function', () => {
  const rows = scanTypeScript(`
function decode(space) { return space.cell_cm; }
function draw(space) { return space.cell_cm; }
function print(scale) { return Math.max(scale || 5, 1); }
`, file);
  assert.deepEqual(rows.filter(row => row.rule === 'stored-cell').map(row => row.scope), ['decode', 'draw']);
  const rule = { file, scope: 'decode', rule: 'stored-cell', reason: 'Reads older input before migration' };
  assert.match(checkCoordinateBoundaries(rows, [rule]).join('\n'), /example\.ts:3 \(draw\).*stored-cell/);
  assert.deepEqual(checkCoordinateBoundaries(rows.filter(r => r.scope === 'decode'),
    [rule, { ...rule, rule: 'variable-geometry-unit' }]), []);
  assert.throws(() => checkCoordinateBoundaries(rows, [{ ...rule, scope: '<module>' }]), /named adapter/);
  assert.throws(() => checkCoordinateBoundaries(rows, [{ ...rule, count: 0 }]), /named adapter/);
  assert.match(checkCoordinateBoundaries([], [rule]).join('\n'), /Unused exception/);
});

test('physical constants, printer scale and zoom are not historical units', () => {
  assert.deepEqual(scanTypeScript(`
const printFallback = 5;
function view(zoom, paper) {
  const scale = paper || printFallback;
  return renderLengthFromCm(5) * zoom / scale;
}
function draw(column, projection) { return columnBody(column, projection.sceneUnitsPerCm); }
function compatibilityShape() { return send({ cellCm: 1, scale: 5 }); }
`, file), []);
  assert.deepEqual(scanPython([{ file: 'x.py', source: `
def print_length(scale, zoom):
    return plan_length_from_cm(5) * zoom / (scale or 5)
` }]), []);
});

test('destructured or typed aliases cannot restore five-centimetre working defaults', () => {
  const tsRows = scanTypeScript(`
function edit(input, cm) {
  const { cell_cm: archivedUnit } = input;
  let unit;
  unit = archivedUnit > 0 ? archivedUnit : 5;
  return wallCmToUnits(cm, unit);
}
`, file);
  expectRules(tsRows, ['stored-cell', 'legacy-default', 'variable-geometry-unit']);
  const pyRows = scanPython([{ file: 'core.py', source: `
def edit(space, cm):
    former: float = space["cell_cm"]
    unit = former if former > 0 else 5
    return cm_to_units(cm, unit)
` }]);
  expectRules(pyRows, ['stored-cell', 'legacy-default', 'variable-geometry-unit']);
});

test('a constructor exception is not inherited by a sibling view method', () => {
  const rows = scanTypeScript(`
class Decoder {
  constructor(raw) { this.oldFrame = raw.cell_cm; }
  draw = (raw) => raw.cell_cm;
}
`, file);
  assert.deepEqual(rows.filter(row => row.rule === 'stored-cell').map(row => row.scope), ['Decoder.constructor', 'Decoder.draw']);
  const rule = { file, scope: 'Decoder.constructor', rule: 'stored-cell', reason: 'Archived DTO entry' };
  assert.match(checkCoordinateBoundaries(rows, [rule]).join('\n'), /Decoder\.draw/);
});

test('converter output may only write a literal shadow in its named adapter', () => {
  const file = 'scripts/sh3d-convert/output.mjs', rule = 'converter-cell-write';
  const policy = [{ file, rule, scope: 'wire', reason: 'One fixed shadow at the old import boundary' }];
  const valid = 'function wire() { return { cell_cm: 1 }; }';
  assert.deepEqual(checkCoordinateBoundaries(scanTypeScript(valid, file), policy), []);
  const invalid = scanTypeScript(`${valid}
    function scaled(cell) { return { ['cell_cm']: cell }; }
    function preview(space) { return 240 * space.cell_cm; }
    function stray() { return { cell_cm: 1 }; }`, file);
  const errors = checkCoordinateBoundaries(invalid, policy).join('\n');
  assert.match(errors, /scaled.*stored-cell/);
  assert.match(errors, /preview.*variable-geometry-unit/);
  assert.match(errors, /stray.*converter-cell-write/);
});

test('only the source adapter can forward the strict raw factor through a projection', () => {
  const rows = scanTypeScript(
    "import { validatedSourceCoordinateFactor as decode } from './physical-coordinates';\n" +
    "function archived(space) {\n" +
    "  return decode(space);\n" +
    "}\n" +
    "function edit(space, cm) {\n" +
    "  const factor = decode;\n" +
    "  const basis = { unitsPerCm: RENDER_UNITS_PER_CM / factor(space) };\n" +
    "  return wallCmToUnits(cm, basis.unitsPerCm);\n" +
    "}\n", file,
  );
  const allowArchive = ['legacy-resolver', 'variable-geometry-unit']
    .map(rule => ({ file, scope: 'archived', rule, reason: 'Decode the archived plan at its input boundary' }));
  const errors = checkCoordinateBoundaries(rows, allowArchive);
  assert.ok(errors.some(error => error.includes('(edit) [legacy-resolver]')));
  assert.ok(errors.some(error => error.includes(':8 (edit) [variable-geometry-unit]')));
  assert.ok(errors.every(error => error.includes('(edit)')));
});
