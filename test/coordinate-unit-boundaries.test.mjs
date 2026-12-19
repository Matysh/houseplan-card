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

test('an allowed decoder does not exempt a neighbouring working function', () => {
  const rows = scanTypeScript(`
function decode(space) { return space.cell_cm; }
function draw(space) { return space.cell_cm; }
function print(scale) { return Math.max(scale || 5, 1); }
`, file);
  assert.deepEqual(rows.map(row => row.scope), ['decode', 'draw']);
  const rule = { file, scope: 'decode', rule: 'stored-cell', reason: 'Reads older input before migration' };
  assert.match(checkCoordinateBoundaries(rows, [rule]).join('\n'), /example\.ts:3 \(draw\).*stored-cell/);
  assert.deepEqual(checkCoordinateBoundaries(rows.slice(0, 1), [rule]), []);
  assert.throws(() => checkCoordinateBoundaries(rows, [{ ...rule, scope: '<module>' }]), /named adapter/);
  assert.throws(() => checkCoordinateBoundaries(rows, [{ ...rule, count: 0 }]), /named adapter/);
  assert.match(checkCoordinateBoundaries([], [rule]).join('\n'), /Unused exception/);
});

test('physical constants, printer scale and zoom are not historical units', () => {
  assert.deepEqual(scanTypeScript(`
function view(zoom, paper) {
  const scale = paper || 5;
  return renderLengthFromCm(5) * zoom / scale;
}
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
  assert.deepEqual(rows.map(row => row.scope), ['Decoder.constructor', 'Decoder.draw']);
  const rule = { file, scope: 'Decoder.constructor', rule: 'stored-cell', reason: 'Archived DTO entry' };
  assert.match(checkCoordinateBoundaries(rows, [rule]).join('\n'), /Decoder\.draw/);
});
