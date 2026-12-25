#!/usr/bin/env node
// #654/#725: guard render entry points against synchronous browser layout.
// #1709: check local calls and getters as well as the entry point itself.
// Named measurement sites retain their existing layout ownership; a new
// synchronous call to one from render must not inherit that permission.
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { isMainModule } from './spawn-portable.mjs';

const forbiddenCallNames = new Set(['getComputedStyle', 'getBoundingClientRect', 'getScreenCTM']);
const forbiddenReads = new Set([
  'clientWidth', 'clientHeight', 'offsetWidth', 'offsetHeight', 'offsetTop', 'offsetLeft',
  'scrollWidth', 'scrollHeight',
]);
const CARD_ENTRIES = ['render', '_renderBody', 'willUpdate', '_isoScene'];
// Existing camera/continuity measurements with a specific render-side caller.
// Ordinary paint calculations, including wall/decor scale, do not own layout.
const CARD_MEASUREMENT_CALLERS = new Map([
  ['_captureStartupSvg', ['_renderBody']], // Detached capture passed to the 3D runtime.
  ['_startupSelection', ['_observeStartupFloor', '_readStartupGeometry', '_primeStartupFloorRead']],
  ['_restoreZoom', ['_convertProjectionView', '_loadFromServer']],
  ['_restoreKioskViewport', ['_convertProjectionView', '_loadFromServer']],
  ['_commitViewModeAtomic', ['_cancelModeTransition']],
  ['_releaseWarmRefit', ['_cancelPendingWarmMode', '_requestMode']],
]);
const DEFERRED_GLOBALS = new Set(['requestAnimationFrame', 'setTimeout', 'setInterval', 'queueMicrotask']);
const DEFERRED_MEMBERS = new Set(['then', 'catch', 'finally', 'addEventListener']);
const CARD_DEFERRED_OPTIONS = new Map([
  ['renderKioskSpaceNavigation', new Set(['select'])],
  ['FloorCacheRuntime', new Set(['changed'])], // Notified by the asynchronous preparation/refresh.
  ['renderHeaderSpaceNavigation', new Set([
    'pick', 'tabClick', 'pointerMove', 'pointerDown', 'pointerUp', 'cancelDrag', 'configure', 'create',
  ])],
]);
const SUMMARY_MEASURE_METHODS = new Set(['measureLayout', 'measurePanelBox']);
const ISO_LABEL_MEASURE_FILE = 'iso-room-furniture-overlap.ts';

const source = (path, text) => ts.createSourceFile(
  path, text,
  ts.ScriptTarget.Latest, true,
);
const callName = (node) => !ts.isCallExpression(node) ? null
  : ts.isIdentifier(node.expression) ? node.expression.text
    : readName(node.expression);
const readName = (node) => ts.isPropertyAccessExpression(node) ? node.name.text
  : ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)
    ? node.argumentExpression.text
    : ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)
      ? (node.propertyName ?? node.name).getText() : null;
const methodName = (node) => (ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node))
  && node.name && ts.isIdentifier(node.name) ? node.name.text : null;
/** Forced-layout calls and reads under `node`, skipping subtrees `skip` accepts. */
const layoutReads = (node, skip = () => false) => {
  const found = [];
  const visit = (child) => {
    if (skip(child)) return;
    const call = callName(child);
    if (call && forbiddenCallNames.has(call)) found.push(call);
    const read = readName(child);
    if (read && forbiddenReads.has(read)) found.push(read);
    ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
};

// The label directive is a DOM measurement owner, not a pure ISO helper.
// Only inline native rAF callbacks and their explicit measurement method may
// read layout. A synchronous reference to that method must still fail, even
// through a helper/getter or an immediate map callback during update/render.
const deferredFrame = node => (ts.isArrowFunction(node) || ts.isFunctionExpression(node))
  && ts.isCallExpression(node.parent) && ts.isIdentifier(node.parent.expression)
  && node.parent.expression.text === 'requestAnimationFrame' && node.parent.arguments[0] === node;
const labelMeasurement = node => ts.isMethodDeclaration(node) && methodName(node) === 'boundPaint'
  && ts.isClassDeclaration(node.parent) && node.parent.name?.text === 'RoomFurnitureOverlap';
const inspectIsoLabelReads = (file, text) => {
  const tree = source(`src/${file}`, text), problems = [];
  let owners = 0;
  const reads = layoutReads(tree, node => {
    if (labelMeasurement(node)) { owners++; return true; }
    return deferredFrame(node);
  });
  if (owners !== 1) problems.push(`${file}: expected one post-render measurement method boundPaint, found ${owners}`);
  if (reads.length) problems.push(`${file} forces layout outside post-render measurement: ${reads.join(', ')}`);
  const visit = node => {
    if (labelMeasurement(node) || deferredFrame(node)) return;
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
      && node.expression.kind === ts.SyntaxKind.ThisKeyword && readName(node) === 'boundPaint')
      problems.push(`${file} synchronously references post-render measurement: boundPaint`);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return problems;
};

const functionValue = node => ts.isArrowFunction(node) || ts.isFunctionExpression(node);
const targetName = node => ts.isIdentifier(node) ? node.text
  : ts.isPropertyAccessExpression(node) ? node.name.text : null;
const thisMember = node => (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
  && node.expression.kind === ts.SyntaxKind.ThisKeyword ? readName(node) : null;

function collectMethods(tree, className) {
  const declaration = tree.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === className);
  const methods = new Map();
  for (const member of declaration?.members ?? []) {
    const name = methodName(member);
    if (name && member.body) methods.set(name, { node: member, body: member.body });
    if (ts.isPropertyDeclaration(member) && ts.isIdentifier(member.name)
        && member.initializer && functionValue(member.initializer))
      methods.set(member.name.text, { node: member, body: member.initializer.body });
  }
  return methods;
}

function deferredCallback(node) {
  if (!functionValue(node)) return false;
  const parent = node.parent;
  if (ts.isCallExpression(parent) && parent.arguments.includes(node)) {
    const expression = parent.expression;
    if (ts.isIdentifier(expression) && DEFERRED_GLOBALS.has(expression.text)) return true;
    if (ts.isPropertyAccessExpression(expression) && !thisMember(expression)
        && DEFERRED_MEMBERS.has(expression.name.text)) return true;
  }
  // renderHomeArrow receives its click listener as the fifth argument.
  if (ts.isCallExpression(parent) && targetName(parent.expression) === 'renderHomeArrow'
      && parent.arguments[4] === node) return true;
  let value = node;
  while (ts.isConditionalExpression(value.parent)
    && (value === value.parent.whenTrue || value === value.parent.whenFalse))
    value = value.parent;
  // Lit also takes a listener object: @click=${{ capture: true, handleEvent }}.
  if (ts.isPropertyAssignment(value.parent) && value.parent.initializer === value
      && targetName(value.parent.name) === 'handleEvent' && ts.isTemplateSpan(value.parent.parent.parent))
    value = value.parent.parent;
  if (ts.isTemplateSpan(value.parent)) {
    const span = value.parent;
    const template = span.parent;
    if (!ts.isTaggedTemplateExpression(template.parent)
        || !['html', 'svg'].includes(targetName(template.parent.tag))) return false;
    const index = template.templateSpans.indexOf(span);
    const preceding = index ? template.templateSpans[index - 1].literal : template.head;
    return /(?:^|\s)@[\w:-]+\s*=\s*['"]?$/.test(preceding.text);
  }
  // These renderer options are consumed as event listeners, and the cache
  // option is a completion callback. Other object/array callbacks are walked.
  const property = value.parent;
  if (!ts.isPropertyAssignment(property) || property.initializer !== value
      || !ts.isIdentifier(property.name) || !ts.isObjectLiteralExpression(property.parent)) return false;
  const consumer = property.parent.parent;
  return (ts.isCallExpression(consumer) || ts.isNewExpression(consumer))
    && consumer.arguments?.includes(property.parent)
    && CARD_DEFERRED_OPTIONS.get(targetName(consumer.expression))?.has(property.name.text);
}

/** Walk each static local body once, including cycles. Report the first path
 * to a read and inspect every reference to an explicit measurement boundary. */
function inspectRenderPaths(methods, entries, { checkBody, permitCall }) {
  const paths = new Map(entries.filter(name => methods.has(name)).map(name => [name, [name]]));
  for (const [name, path] of paths) {
    const body = methods.get(name).body;
    checkBody(body, path);
    const visit = node => {
      if (deferredCallback(node)) return;
      const call = ts.isCallExpression(node) ? thisMember(node.expression) : null;
      const access = thisMember(node);
      const getter = access && methods.get(access)?.node;
      const next = call || (getter && ts.isGetAccessorDeclaration(getter) ? access : null);
      if (next && methods.has(next) && permitCall(next, path) && !paths.has(next))
        paths.set(next, [...path, next]);
      ts.forEachChild(node, visit);
    };
    visit(body);
  }
}

export function inspectLayoutReads({ cardText, summaryText, editorText, propertiesText, isoTexts = [] }) {
  const problems = [];
  const card = collectMethods(source('src/houseplan-card.ts', cardText), 'HouseplanCard');
  for (const name of CARD_ENTRIES)
    if (!card.has(name)) problems.push(`guarded method is missing: ${name}`);
  inspectRenderPaths(card, CARD_ENTRIES, {
    checkBody(body, path) {
      // Preserve the entry-point check even inside inline callbacks. Only
      // recognised deferred callbacks end a transitive path.
      const reads = layoutReads(body, path.length === 1 ? undefined : deferredCallback);
      if (reads.length) problems.push(`${path.join(' -> ')} forces layout: ${reads.join(', ')}`);
    },
    permitCall(name, path) {
      const owner = CARD_MEASUREMENT_CALLERS.get(name);
      if (!owner) return true;
      if (!owner.includes(path.at(-1)))
        problems.push(`${path.join(' -> ')} reaches measurement: ${name}`);
      return false;
    },
  });

  // The card and live editor both dispatch these paths through lazy runtime
  // objects. Check their concrete entry points without treating pointer
  // handlers or post-render measurement as paint.
  for (const [file, className, text, entries] of [
    ['src/houseplan-editor-runtime.ts', 'HouseplanEditorRuntime', editorText, ['_renderOpeningDragBodies', '_cssPxToRender']],
    ['src/editors/properties/editor.ts', 'PropertiesEditor', propertiesText, ['selection']],
  ]) {
    if (text === undefined) continue;
    const methods = collectMethods(source(file, text), className);
    for (const name of entries)
      if (!methods.has(name)) problems.push(`guarded method is missing: ${file} ${name}`);
    inspectRenderPaths(methods, entries, {
      checkBody(body, path) {
        const reads = layoutReads(body, deferredCallback);
        if (reads.length) problems.push(`${file} ${path.join(' -> ')} forces layout: ${reads.join(', ')}`);
      },
      permitCall: () => true,
    });
  }

  const summaryFile = 'src/summary-panel-runtime-loaded.ts';
  const summary = source(summaryFile, summaryText), measures = new Map();
  const summaryReads = layoutReads(summary, (node) => {
    const name = methodName(node);
    if (!SUMMARY_MEASURE_METHODS.has(name)) return false;
    measures.set(name, (measures.get(name) ?? 0) + 1);
    return true;
  });
  for (const name of SUMMARY_MEASURE_METHODS) if (measures.get(name) !== 1)
    problems.push(`${summaryFile}: expected one measurement method ${name}, found ${measures.get(name) ?? 0}`);
  if (summaryReads.length) {
    problems.push(`${summaryFile} forces layout outside measurement owners: ${summaryReads.join(', ')}`);
  }

  // Exempting a measurement body alone would let layout() call it on every
  // render. Follow the same local call/getter graph from the summary entries.
  inspectRenderPaths(collectMethods(summary, 'LoadedSummaryPanelRuntime'), ['render', 'layout', 'willUpdate'], {
    checkBody() {}, // The complete summary runtime has already been scanned.
    permitCall(name, path) {
      if (!SUMMARY_MEASURE_METHODS.has(name)) return true;
      problems.push(`${summaryFile} render path reaches measurement: ${[...path, name].join(' -> ')}`);
      return false;
    },
  });

  for (const [file, text] of isoTexts) {
    if (file === ISO_LABEL_MEASURE_FILE) {
      problems.push(...inspectIsoLabelReads(file, text));
      continue;
    }
    const reads = layoutReads(source(`src/${file}`, text));
    if (reads.length) problems.push(`${file} forces layout: ${reads.join(', ')}`);
  }
  return problems;
}

if (isMainModule(import.meta.url)) {
  const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const problems = inspectLayoutReads({
    cardText: read('src/houseplan-card.ts'), summaryText: read('src/summary-panel-runtime-loaded.ts'),
    editorText: read('src/houseplan-editor-runtime.ts'), propertiesText: read('src/editors/properties/editor.ts'),
    isoTexts: readdirSync(new URL('../src', import.meta.url)).filter(name => /^iso-.*\.ts$/.test(name))
      .map(name => [name, read(`src/${name}`)]),
  });
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    process.exit(1);
}
console.log('render/layout-read AST contract: OK');
}
