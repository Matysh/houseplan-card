#!/usr/bin/env node
/** Guard the working coordinate frame; exemptions belong to named adapters. */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { isMainModule } from './spawn-portable.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const resolvers = new Set([
  'centimetresPerCell', 'legacyCellCentimetres', 'gridVisualScale',
  'gridVisualUnits', 'legacyViewCoordinateBasis', 'migrationMicroRadius',
  'viewCoordinateBasis', 'sourcePlanSpanCm', 'sourceRenderUnitsPerCm',
]);
const unitName = /^(?:_?cellCm|cell_cm|oldCellCm|legacyCellCm|cmPerCell|sourceCellCm)$/i;
// These fields carry the declared output basis of SpaceModel or the live card.
// A generic projection object's `sceneUnitsPerCm` is not a source by name.
const legacyBasisMembers = new Set(['viewBasis', '_sceneUnitsPerCm']);
const scaledArgument = new Map([
  ['centimetresToRender', 1], ['renderToCentimetres', 1],
  ['centimetresToNormalized', 1], ['normalizedToCentimetres', 1],
  ['wallCmToUnits', 1], ['columnBody', 1], ['partitionBody', 3],
  ['physicalBodyParts', 1], ['physicalBodies', 1],
  ['geometryOpenings', 2], ['geometryRoomOpeningInputs', 5],
  ['partitionPlacementIntervals', 1], ['partitionOpeningJambMargin', 1],
  ['resolvePartitionOpening', 3], ['resolvePartitionOpeningStrict', 3],
  ['resolvePartitionOpeningCompat', 3], ['wallIntervals', 4],
  ['wallBodiesGeometry', 5], ['floorFootprintGeometry', 4],
  ['openingWallIndex', 4], ['checkSegmentLengths', 1],
  ['checkNodeDistances', 1], ['checkRoomClearance', 2],
]);
const help = {
  'stored-cell': 'Resolve the historical unit at a named compatibility boundary.',
  'legacy-resolver': 'Use the fixed centimetre conversion in working geometry.',
  'legacy-default': 'Do not default working geometry to a historical five-centimetre cell.',
  'variable-geometry-unit': 'Use fixed plan/render conversions or an explicit output projection.',
};
const nameOf = node => ts.isIdentifier(node) ? node.text
  : ts.isPropertyAccessExpression(node) ? node.name.text : '';

export function scanTypeScript(text, file) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const out = [];
  const fork = (parent, outer = null) => ({
    keys: new Map(parent.keys), taint: new Set(parent.taint), calls: new Set(parent.calls),
    declared: new Set(), outer,
  });
  function visit(node, path, inherited) {
    const own = ts.isConstructorDeclaration(node) ? 'constructor'
      : ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isMethodDeclaration(node)
      || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node) ? node.name?.getText(tree)
      : (ts.isArrowFunction(node) || ts.isFunctionExpression(node))
        && (ts.isVariableDeclaration(node.parent) || ts.isPropertyAssignment(node.parent)
          || ts.isPropertyDeclaration(node.parent))
        ? node.parent.name.getText(tree) : undefined;
    const scope = own ? [...path, own] : path;
    const closure = ts.isFunctionLike(node) || ts.isClassDeclaration(node) || ts.isClassExpression(node);
    const local = closure ? fork(inherited) : ts.isBlock(node) ? fork(inherited, inherited) : inherited;
    const { keys, taint, calls } = local;
    const value = n => !n ? undefined
      : ts.isStringLiteralLike(n) || ts.isNumericLiteral(n) ? n.text
      : ts.isIdentifier(n) ? keys.get(n.text)
      : ts.isAsExpression(n) || ts.isParenthesizedExpression(n) || ts.isComputedPropertyName(n) ? value(n.expression)
      : ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken
        && value(n.left) !== undefined && value(n.right) !== undefined ? value(n.left) + value(n.right)
        : undefined;
    const callee = n => ts.isElementAccessExpression(n) ? value(n.argumentExpression) : nameOf(n);
    const old = n => n && (unitName.test(nameOf(n)) || taint.has(nameOf(n))
      || (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n))
        && legacyBasisMembers.has(callee(n))
      || ts.isCallExpression(n) && (calls.has(callee(n.expression))
        || nameOf(n.expression) === 'get' && n.arguments.some(arg => value(arg) === 'cell_cm'))
      || ts.isElementAccessExpression(n) && value(n.argumentExpression) === 'cell_cm'
      || !!ts.forEachChild(n, child => old(child) || undefined));
    const report = rule => out.push({ file, scope: scope.join('.') || '<module>',
      line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1, rule, help: help[rule] });
    if (ts.isImportSpecifier(node) && resolvers.has((node.propertyName ?? node.name).text)) calls.add(node.name.text);
    const declaration = (ts.isVariableDeclaration(node) || ts.isParameter(node)) && ts.isIdentifier(node.name);
    const binding = declaration
      ? [node.name.text, node.initializer]
      : ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
        && ts.isIdentifier(node.left) ? [node.left.text, node.right] : undefined;
    if (binding) {
      const [id, input] = binding, constant = value(input);
      const legacy = !!old(input), alias = !!input && calls.has(callee(input));
      if (constant !== undefined) keys.set(id, constant);
      else keys.delete(id);
      if (declaration) {
        local.declared.add(id);
        taint.delete(id); calls.delete(id);
      }
      // A conditional assignment may reach any later use in the declaring
      // block. Keep that taint at each intervening scope, never past a local
      // shadow declaration or out of a separate function.
      for (let frame = local; frame; frame = frame.outer) {
        if (legacy) frame.taint.add(id);
        if (alias) frame.calls.add(id);
        if (declaration || frame.declared.has(id)) break;
      }
    }
    if (ts.isBindingElement(node) && ts.isIdentifier(node.name)
        && ((node.propertyName ?? node.name).getText(tree) === 'cell_cm' || value(node.propertyName) === 'cell_cm')) {
      taint.add(node.name.text);
    }
    if (ts.isBindingElement(node) && ts.isIdentifier(node.name)
      && (ts.isVariableDeclaration(node.parent.parent) || ts.isParameter(node.parent.parent))
      && old(node.parent.parent.initializer)) taint.add(node.name.text);
    if (ts.isPropertyAccessExpression(node) && node.name.text === 'cell_cm'
      || ts.isElementAccessExpression(node) && value(node.argumentExpression) === 'cell_cm'
      || ts.isBindingElement(node) && ((node.propertyName ?? node.name).getText(tree) === 'cell_cm'
       || value(node.propertyName) === 'cell_cm')) report('stored-cell');
    if (ts.isCallExpression(node)) {
      const name = callee(node.expression);
      if (calls.has(name)) report('legacy-resolver');
      if (name === 'get' && node.arguments.some(arg => value(arg) === 'cell_cm')) report('stored-cell');
      const i = scaledArgument.get(name);
      if (i !== undefined && old(node.arguments[i])) report('variable-geometry-unit');
    }
    if (ts.isBinaryExpression(node) && old(node.left) && value(node.right) === '5'
        && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken,
          ts.SyntaxKind.BarBarEqualsToken, ts.SyntaxKind.QuestionQuestionEqualsToken].includes(node.operatorToken.kind))
      report('legacy-default');
    if (ts.isConditionalExpression(node)
        && ((value(node.whenFalse) === '5' && old(node.whenTrue))
          || (value(node.whenTrue) === '5' && old(node.whenFalse)))) report('legacy-default');
    ts.forEachChild(node, child => visit(child, scope, local));
  }
  visit(tree, [], { keys: new Map(), taint: new Set(), calls: new Set(resolvers),
    declared: new Set(), outer: null });
  return out;
}

export function scanPython(sources, python = process.env.PYTHON
  || (process.platform === 'win32' ? 'python' : 'python3')) {
  const result = spawnSync(python, [join(here, 'coordinate-unit-guard.py')], {
    input: JSON.stringify(sources), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) throw new Error(result.error?.message || result.stderr.trim());
  return JSON.parse(result.stdout).map(row => ({ ...row, help: help[row.rule] }));
}

export function checkCoordinateBoundaries(findings, policy) {
  const id = row => [row.file, row.scope, row.rule].join('\0');
  const allowed = new Map(), matched = new Map(), errors = [];
  for (const entry of policy) {
    if (!entry.file || !entry.scope || entry.scope === '<module>' || !Object.hasOwn(help, entry.rule)
        || typeof entry.reason !== 'string' || !entry.reason.trim()
        || !Number.isSafeInteger(entry.count ?? 1) || (entry.count ?? 1) < 1)
      throw new Error('Coordinate exceptions require a named adapter, a rule and a reason');
    if (allowed.has(id(entry))) throw new Error('Duplicate coordinate exception: ' + id(entry));
    allowed.set(id(entry), entry);
  }
  for (const row of findings) {
    const key = id(row), entry = allowed.get(key), count = (matched.get(key) || 0) + 1;
    if (entry && count <= (entry.count ?? 1)) matched.set(key, count);
    else errors.push(`${row.file}:${row.line} (${row.scope}) [${row.rule}]: ${row.help}`);
  }
  for (const [key, entry] of allowed)
    if ((matched.get(key) || 0) !== (entry.count ?? 1))
      errors.push(`Unused exception: ${entry.file} (${entry.scope}) [${entry.rule}]`);
  return errors;
}

function files(directory, suffix) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(item =>
    item.isDirectory() && item.name !== '__pycache__' ? files(join(directory, item.name), suffix)
      : item.isFile() && item.name.endsWith(suffix) && !item.name.includes('.generated.')
        ? [join(directory, item.name)] : []);
}

export function scanCoordinateWorkspace(root = resolve(here, '..')) {
  const name = path => relative(root, path).replaceAll('\\', '/');
  const read = path => readFileSync(path, 'utf8');
  return [...files(join(root, 'src'), '.ts').flatMap(path => scanTypeScript(read(path), name(path))),
    ...scanPython(files(join(root, 'custom_components/houseplan'), '.py').map(path => ({
      file: name(path), source: read(path),
    })))];
}

export function guardCoordinateWorkspace(root = resolve(here, '..')) {
  const policy = JSON.parse(readFileSync(join(here, 'coordinate-unit-exceptions.json'), 'utf8'));
  if (policy.schema !== 1 || !Array.isArray(policy.exceptions)) throw new Error('Invalid coordinate exception schema');
  return checkCoordinateBoundaries(scanCoordinateWorkspace(root), policy.exceptions);
}

if (isMainModule(import.meta.url)) {
  if (process.argv.includes('--scan')) console.log(JSON.stringify(scanCoordinateWorkspace(), null, 2));
  else {
    const errors = guardCoordinateWorkspace();
    if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
    else console.log('Coordinate boundary: TypeScript and Python checked; all exceptions matched');
  }
}
