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
  'validatedSourcePlanSpanCm', 'validatedSourceCoordinateFactor',
]);
const unitName = /^(?:_?cellCm|cell_cm|oldCellCm|legacyCellCm|cmPerCell|sourceCellCm)$/i;
// These fields carry the declared output basis of SpaceModel or the live card.
// A generic projection object's `sceneUnitsPerCm` is not a source by name.
const legacyBasisMembers = new Set(['viewBasis', '_sceneUnitsPerCm']);
const projectionFields = new Set(['sceneUnitsPerCm', 'canonicalToScene', 'backdropRasterToScene', 'unitsPerCm']);
const numericForwarders = new Set(['abs', 'ceil', 'floor', 'round', 'trunc', 'min', 'max']);
const arithmetic = new Set([
  ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken, ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.AsteriskAsteriskToken, ts.SyntaxKind.SlashToken, ts.SyntaxKind.PercentToken,
  ts.SyntaxKind.PlusEqualsToken, ts.SyntaxKind.MinusEqualsToken, ts.SyntaxKind.AsteriskEqualsToken,
  ts.SyntaxKind.AsteriskAsteriskEqualsToken, ts.SyntaxKind.SlashEqualsToken, ts.SyntaxKind.PercentEqualsToken,
]);
const help = {
  'converter-cell-write': 'Only the named wire adapter may emit the fixed historical cell shadow.',
  'stored-cell': 'Resolve the historical unit at a named compatibility boundary.',
  'legacy-resolver': 'Use the fixed centimetre conversion in working geometry.',
  'legacy-default': 'Do not default working geometry to a historical five-centimetre cell.',
  'variable-geometry-unit': 'Use fixed plan/render conversions or an explicit output projection.',
};
const nameOf = node => ts.isIdentifier(node) ? node.text
  : ts.isPropertyAccessExpression(node) ? node.name.text : '';

/** Only explicitly audited numerical outputs escape an adapter's scope.
 * The ordinary field "sceneUnitsPerCm" on an explicit projection remains safe. */
function unitOutputContracts(exceptions) {
  const memberCalls = new Set(), getters = new Set();
  for (const entry of exceptions) {
    if (!entry.unitOutput) continue;
    const names = entry.scope?.split('.') ?? [];
    if (!entry.file?.endsWith('.ts') || names.length < 2
        || !['legacy-resolver', 'stored-cell'].includes(entry.rule)
        || !['member-call', 'owned-getter'].includes(entry.unitOutput))
      throw new Error('Legacy unit output needs an exact TypeScript adapter exception');
    if (entry.unitOutput === 'member-call') memberCalls.add(names.at(-1));
    else getters.add([entry.file, names[0], names.at(-1)].join('\0'));
  }
  return { memberCalls, getters };
}

export function scanTypeScript(text, file, exceptions = []) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const out = [];
  const converter = file.startsWith('scripts/sh3d-convert/');
  const {memberCalls, getters} = unitOutputContracts(exceptions);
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
    const memberAccess = n => ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n);
    const exportedGetter = n => memberAccess(n) && n.expression.kind === ts.SyntaxKind.ThisKeyword
      && getters.has([file, scope[0], callee(n)].join('\0'));
    const exportedCall = n => memberAccess(n) && memberCalls.has(callee(n));
    const old = n => {
      if (!n || ts.isFunctionLike(n) || ts.isTypeNode(n)) return false;
      if (unitName.test(nameOf(n)) || taint.has(nameOf(n))) return true;
      if (memberAccess(n)) {
        const key = callee(n);
        return unitName.test(key ?? '') || legacyBasisMembers.has(key) || exportedGetter(n)
          || projectionFields.has(key) && old(n.expression);
      }
      if (ts.isCallExpression(n)) {
        const name = callee(n.expression);
        return calls.has(name) || exportedCall(n.expression)
          || name === 'get' && n.arguments.some(arg => value(arg) === 'cell_cm')
          || (name === 'Number' && ts.isIdentifier(n.expression)
            || memberAccess(n.expression) && nameOf(n.expression.expression) === 'Math' && numericForwarders.has(name))
            && n.arguments.some(old);
      }
      if (ts.isBinaryExpression(n)) {
        const op = n.operatorToken.kind;
        return (arithmetic.has(op) || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.AmpersandAmpersandToken
          || op === ts.SyntaxKind.QuestionQuestionToken) && (old(n.left) || old(n.right));
      }
      if (ts.isConditionalExpression(n)) return old(n.whenTrue) || old(n.whenFalse);
      if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n)
          || ts.isSatisfiesExpression(n) || ts.isTypeAssertionExpression(n)) return old(n.expression);
      if (ts.isPrefixUnaryExpression(n)) return n.operator !== ts.SyntaxKind.ExclamationToken && old(n.operand);
      if (ts.isArrayLiteralExpression(n)) return n.elements.some(old);
      if (ts.isSpreadElement(n)) return old(n.expression);
      if (ts.isObjectLiteralExpression(n)) return n.properties.some(p => {
        if (ts.isSpreadAssignment(p)) return old(p.expression);
        if (ts.isShorthandPropertyAssignment(p))
          return (unitName.test(p.name.text) || projectionFields.has(p.name.text)) && old(p.name);
        if (!ts.isPropertyAssignment(p)) return false;
        const key = ts.isIdentifier(p.name) ? p.name.text : value(p.name);
        return (unitName.test(key ?? '') || projectionFields.has(key)) && old(p.initializer);
      });
      return false;
    };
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
    if (converter && (ts.isPropertyAssignment(node) && (nameOf(node.name) || value(node.name)) === 'cell_cm'
        || ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
          && memberAccess(node.left) && callee(node.left) === 'cell_cm')) {
      // Only a literal shadow is eligible for the named wire exception.
      const input = ts.isPropertyAssignment(node) ? node.initializer : node.right;
      report(ts.isNumericLiteral(input) && input.text === '1' ? 'converter-cell-write' : 'stored-cell');
    }
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const name = callee(node.expression), args = node.arguments ?? [];
      if (calls.has(name) || exportedCall(node.expression)) report('legacy-resolver');
      if (name === 'get' && args.some(arg => value(arg) === 'cell_cm')) report('stored-cell');
      if (args.some(arg => old(arg))) report('variable-geometry-unit');
    }
    if (ts.isPropertyAssignment(node) && old(node.initializer)
        || ts.isShorthandPropertyAssignment(node) && old(node.name)
        || ts.isReturnStatement(node) && old(node.expression)
        || ts.isArrowFunction(node) && !ts.isBlock(node.body) && old(node.body)
        || ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
          && memberAccess(node.left) && old(node.right)
        || ts.isBinaryExpression(node) && arithmetic.has(node.operatorToken.kind)
          && (old(node.left) || old(node.right)))
      report('variable-geometry-unit');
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

function files(directory, suffixes, excluded = new Set(['__pycache__'])) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(item =>
    item.isDirectory() && !excluded.has(item.name) ? files(join(directory, item.name), suffixes, excluded)
      : item.isFile() && suffixes.some(suffix => item.name.endsWith(suffix)) && !item.name.includes('.generated.')
        ? [join(directory, item.name)] : []);
}

function readPolicy() {
  const policy = JSON.parse(readFileSync(join(here, 'coordinate-unit-exceptions.json'), 'utf8'));
  if (policy.schema !== 1 || !Array.isArray(policy.exceptions)) throw new Error('Invalid coordinate exception schema');
  return policy.exceptions;
}

export function scanCoordinateWorkspace(root = resolve(here, '..'), exceptions = readPolicy()) {
  const name = path => relative(root, path).replaceAll('\\', '/');
  const read = path => readFileSync(path, 'utf8');
  const frontend = [...files(join(root, 'src'), ['.ts']),
    ...files(join(root, 'scripts/sh3d-convert'), ['.ts', '.mjs', '.js'],
      new Set(['.build', 'dist', 'vendor', 'node_modules', 'fixtures', 'golden']))];
  return [...frontend.flatMap(path => scanTypeScript(read(path), name(path), exceptions)),
    ...scanPython(files(join(root, 'custom_components/houseplan'), ['.py']).map(path => ({
      file: name(path), source: read(path),
    })))];
}

export function guardCoordinateWorkspace(root = resolve(here, '..')) {
  const exceptions = readPolicy();
  return checkCoordinateBoundaries(scanCoordinateWorkspace(root, exceptions), exceptions);
}

if (isMainModule(import.meta.url)) {
  if (process.argv.includes('--scan')) console.log(JSON.stringify(scanCoordinateWorkspace(), null, 2));
  else {
    const errors = guardCoordinateWorkspace();
    if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
    else console.log('Coordinate boundary: product and converter sources checked; all exceptions matched');
  }
}
