#!/usr/bin/env node
/** Retired config spellings stay at named boundaries (#1865).
 *
 * An old form is read by the server decoder, by the read-only View projection
 * and by the explicit Optimize command. Everything else works with the current
 * field. A new occurrence fails until it is removed or deliberately named in
 * retired-form-boundaries.json; an unused permission fails as well. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { isMainModule } from './spawn-portable.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHAPES = /^(?:shape|sh|source|moved|patch|visual|label)$/;
/** Only a file that handles drawn objects can read one; elsewhere `source.size` is a Map. */
const DECOR_FILE = /\bDecorShape\b|\.decor\b/;
const VACUUMS = /^(?:vacuum|input|v)$/;
const text = node => ts.isStringLiteralLike(node) || ts.isIdentifier(node) ? node.text : '';
const receiver = node => ts.isPropertyAccessExpression(node) ? node.name.text : text(node);
const compared = node => ts.isBinaryExpression(node.parent)
  && /^[!=]==?$/.test(node.parent.operatorToken.getText());
/** `owner.key`, `owner?.key`, `owner['key']`, `own(owner,'key')` and a pulled-out binding. */
const reads = (node, key, owners) => {
  if (text(node) !== key) return false;
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent)) return parent.name === node && owners.test(receiver(parent.expression));
  if (ts.isElementAccessExpression(parent)) return owners.test(receiver(parent.expression));
  if (ts.isCallExpression(parent)) return ts.isStringLiteralLike(node) && parent.arguments.some(argument => argument !== node && owners.test(receiver(argument)));
  return ts.isBindingElement(parent) && parent.propertyName === node && /^_/.test(text(parent.name));
};
const token = name => node => text(node) === name && !ts.isImportSpecifier(node.parent);
const declared = (node, keys, owner) => ts.isPropertySignature(node.parent) && node.parent.name === node && keys.has(text(node))
  && ts.isInterfaceDeclaration(node.parent.parent) && owner.test(node.parent.parent.name.text);

/** One detector per mechanism of the compatibility registry. */
export const RETIRED_FORMS = Object.freeze({
  'display-ripple': { ts: token('ripple'), py: /"ripple"/g },
  'vacuum-trail': { ts: node => reads(node, 'trail', VACUUMS), py: /"trail"/g },
  'plan-scale': { ts: token('plan_scale'), py: /"plan_scale"/g },
  'glow-fill': { ts: node => text(node) === 'glow' && ts.isStringLiteralLike(node)
    && (compared(node) || ts.isLiteralTypeNode(node.parent) && /\bRoomFillMode\b|'lqi'/.test(node.parent.parent.getText())), py: /(?:==|!=)\s*"glow"|"custom",\s*"glow"/g },
  'decor-width': { ts: node => reads(node, 'width', SHAPES) || declared(node, new Set(['width']), /^Decor(?!Asset)/), py: /"width" in shape|shape(?:\.pop\(|\.get\(|\[)"width"/g },
  'decor-text-size': { ts: node => reads(node, 'size', SHAPES) || reads(node, 'scale', SHAPES)
    || declared(node, new Set(['size', 'scale']), /^DecorText$/), py: /"(?:size|scale)" (?:not )?in shape|shape(?:\.pop\(|\.get\(|\[)"(?:size|scale)"/g },
  'derived-segments': { ts: node => text(node) === 'segments' && ts.isPropertyAccessExpression(node.parent)
    && ts.isDeleteExpression(node.parent.parent) || reads(node, 'segments', /^(?:space|sp)$/), py: /"segments" in space|space\.pop\("segments"/g },
  'discovery-materialization': { ts: token('show_all'), py: /"show_all"/g },
  'weather-option': { ts: token('weather_entity'), py: /"weather_entity"/g },
});

function* files(base) {
  for (const [directory, extension] of [['src', '.ts'], ['custom_components/houseplan', '.py']]) {
    const walk = function* (path) {
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        const child = join(path, entry.name);
        if (entry.isDirectory()) { if (!['node_modules', '__pycache__', 'i18n', 'frontend'].includes(entry.name)) yield* walk(child); }
        else if (entry.name.endsWith(extension)) yield child;
      }
    };
    yield* walk(join(base, directory));
  }
}

/** Occurrences of one source text, by mechanism. Comments never count. */
export function scanSource(path, source) {
  const found = [];
  if (path.endsWith('.py')) {
    source.split('\n').forEach((line, index) => {
      const code = line.replace(/#.*$/, '');
      for (const [form, { py }] of Object.entries(RETIRED_FORMS))
        for (const _ of code.matchAll(py)) found.push({ form, path, line: index + 1 });
    });
    return found;
  }
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const detectors = Object.entries(RETIRED_FORMS).filter(([form]) => !form.startsWith('decor-') || DECOR_FILE.test(source));
  const visit = node => {
    if (ts.isIdentifier(node) || ts.isStringLiteralLike(node))
      for (const [form, detector] of detectors) if (detector.ts(node))
        found.push({ form, path, line: tree.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

export function scanRetiredForms(base = root) {
  return [...files(base)].flatMap(file =>
    scanSource(relative(base, file).replaceAll('\\', '/'), readFileSync(file, 'utf8')));
}

export const readBoundaries = (base = root) =>
  JSON.parse(readFileSync(join(base, 'scripts/retired-form-boundaries.json'), 'utf8'));

export function boundaryErrors(hits, boundaries, importers) {
  const errors = [], counts = new Map();
  for (const { form, path, line } of hits) {
    const key = form + ' ' + path;
    counts.set(key, [...counts.get(key) || [], line]);
  }
  const roles = new Set(Object.keys(boundaries.roles));
  const named = new Set();
  for (const [form, places] of Object.entries(boundaries.forms)) for (const [path, [role, count]] of Object.entries(places)) {
    const key = form + ' ' + path, lines = counts.get(key) || [];
    named.add(key);
    if (!Object.hasOwn(RETIRED_FORMS, form) || !roles.has(role)) errors.push(`Unknown form or role: ${key} (${role})`);
    if (lines.length !== count) errors.push(`${lines.length > count ? 'New use of a retired form' : 'Stale permission'}: `
      + `${key}: ${lines.length} instead of ${count}${lines.length ? ', lines ' + lines.join(', ') : ''}`);
  }
  for (const [key, lines] of counts) if (!named.has(key))
    errors.push(`Retired form outside its boundary: ${key}, lines ${lines.join(', ')}. Read the current field; see docs/CONFIG-COMPATIBILITY.md`);
  for (const path of importers) if (!boundaries.readers.includes(path))
    errors.push(`Working code imports the retired-form readers: ${path}`);
  for (const path of boundaries.readers) if (!importers.includes(path)) errors.push(`Stale reader permission: ${path}`);
  return errors;
}

/** Occurrences by role for any checkout; #1860's file names keep their role, anything unnamed is working code. */
export function measureRetiredForms(base = root) {
  const { forms, before } = readBoundaries(), result = {};
  for (const { form, path } of scanRetiredForms(base)) {
    const role = before[path] ?? forms[form]?.[path]?.[0] ?? 'working';
    const row = (result[form] ??= {})[role] ??= { places: 0, files: [] };
    row.places++;
    if (!row.files.includes(path)) row.files.push(path);
  }
  return result;
}

export function readerImporters(base = root) {
  return [...files(base)].filter(file => file.endsWith('.ts') && /from '(?:\.{1,2}\/)+retired-forms'/.test(readFileSync(file, 'utf8')))
    .map(file => relative(base, file).replaceAll('\\', '/')).sort();
}

export const checkRetiredForms = (base = root) =>
  boundaryErrors(scanRetiredForms(base), readBoundaries(base), readerImporters(base));

if (isMainModule(import.meta.url)) {
  const base = process.argv.includes('--root') ? resolve(process.argv[process.argv.indexOf('--root') + 1]) : root;
  if (!existsSync(join(base, 'src'))) throw new Error('No src in ' + base);
  if (process.argv.includes('--measure')) console.log(JSON.stringify(measureRetiredForms(base), null, 2));
  else if (process.argv.includes('--scan')) for (const hit of scanRetiredForms(base)) console.log(hit.form + '\t' + hit.path + ':' + hit.line);
  else {
    const errors = checkRetiredForms(base);
    if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
    else console.log('Retired forms stay at their named boundaries.');
  }
}
