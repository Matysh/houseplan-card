#!/usr/bin/env node
/** Executable inventory of every persisted config/layout coordinate writer (#291). */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';

const defaultRoot = fileURLToPath(new URL('..', import.meta.url));

const occurrences = (source, needle) => {
  const out = [];
  let from = 0;
  while (true) {
    const index = source.indexOf(needle, from);
    if (index < 0) return out;
    out.push(index);
    from = index + needle.length;
  }
};

// Only statements preceding this write on its enclosing block path can prepare
// it. Ignore sibling branches, other functions, comments and subsequent code.
const printer = ts.createPrinter({ removeComments: true });
const code = node => printer.printNode(ts.EmitHint.Unspecified, node, node.getSourceFile());

function preparation(write) {
  const groups = [];
  for (let node = write; node.parent && !ts.isFunctionLike(node); node = node.parent) {
    if (!ts.isBlock(node.parent)) continue;
    const siblings = node.parent.statements;
    groups.unshift(siblings.slice(0, siblings.indexOf(node)).filter(statement =>
      ts.isVariableStatement(statement) || ts.isExpressionStatement(statement) || ts.isForOfStatement(statement)));
  }
  return groups.flat().map(code);
}

function inOrder(statements, ...checks) {
  let index = 0;
  for (const statement of statements) {
    if (checks[index].test(statement) && ++index === checks.length) return true;
  }
  return false;
}

function hasFields(object, fields) {
  return Object.entries(fields).every(([key, value]) => {
    const matches = object.properties.filter(p => p.name?.text === key);
    if (matches.length !== 1) return false;
    const field = matches[0];
    return ts.isShorthandPropertyAssignment(field) ? key === value
      : ts.isPropertyAssignment(field) && code(field.initializer) === value;
  });
}

function checkFrontend(root, errors) {
  const counts = new Map();
  function record(label, valid) {
    counts.set(label, (counts.get(label) ?? 0) + 1);
    if (!valid) errors.push('frontend ' + label + ' bypasses the canonical boundary');
  }

  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      if (node.expression.name.text === '_sendConfigCandidate') {
        const args = node.arguments.map(code);
        if (args.length === 1 && args[0] === 'candidate') {
          record('ordinary config', true);
        } else {
          // #879: room discovery may attach metadata only after staging the
          // canonical candidate. The late acknowledgement fence stays intact.
          record('room discovery config',
            args.join(',') === 'discoveryWrite?.config || candidate,contactLayout,acknowledgementCurrent,roomLabels'
            && inOrder(preparation(node),
              /^this\.host\._adoption\.stageConfigCandidate\(candidate\);$/,
              /^const discoveryWrite = appendedPositions \? undefined : this\.roomDeviceDiscovery\?\.prepare\(candidate\);$/));
        }
      }
      if (node.expression.name.text === 'setItem' && code(node.expression) === 'localStorage.setItem' && node.arguments[0]?.getText() === 'LS_KEY') {
        record('localStorage layout', inOrder(preparation(node),
          /^this\._layout = canonicalizeLayoutGeometry\(this\._layout\);$/));
      }
    }

    if (ts.isPropertyAssignment(node) && node.name.text === 'type' && ts.isStringLiteralLike(node.initializer)) {
      const payload = node.parent;
      switch (node.initializer.text) {
        case 'houseplan/marker/copy':
          record('marker copy transaction', inOrder(preparation(node), /^const pos = canonicalizePosition\(/)
            && hasFields(payload, { position: 'pos', expected_config_rev: 'm.cr', expected_layout_rev: 'm.lr' }));
          break;
        case 'houseplan/config/set':
          record('config/set', inOrder(preparation(node),
            /^const canonicalCandidate = canonicalizeConfigWrite\(candidate\);$/, /^const expectedRev = this\._cfgRev;$/)
            && hasFields(payload, { config: 'canonicalCandidate', expected_rev: 'expectedRev' }));
          break;
        case 'houseplan/layout/set':
          record('contact layout/set', inOrder(preparation(node),
            /^const changes = \[state,[\s\S]*canonicalizePosition\(c\.placement\)/,
            /^for \(const c of changes\)[\s\S]*layout = applyDevicePlacement\(layout, c\.deviceId, c\.placement\);/)
            && hasFields(payload, { layout: 'layout', expected_rev: 'snapshot.rev', expected_config_rev: 'configRevision' }));
          break;
        case 'houseplan/layout/update':
          record('layout/update', inOrder(preparation(node), /^const pos = canonicalizePosition\(/)
            && hasFields(payload, { pos: 'pos' }));
          break;
        case 'houseplan/plan/optimize': {
          const call = payload.parent;
          record('Optimize transaction', ts.isCallExpression(call) && call.expression.getText() === 'sendHouseplanWrite'
            && call.arguments[0]?.getText() === 'writeHost' && call.arguments[1] === payload
            && inOrder(preparation(node),
              /^const expectedConfigRev = guard\?\.source\.configRev \?\? host\._cfgRev;$/,
              /^const expectedLayoutRev = guard\?\.source\.layoutRev \?\? host\._layoutRev;$/)
            && hasFields(payload, { config: 'config', layout: 'layout',
              expected_config_rev: 'expectedConfigRev', expected_layout_rev: 'expectedLayoutRev' }));
          break;
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  for (const name of ['houseplan-card.ts', 'houseplan-editor-runtime.ts', 'plan-optimize-write.ts',
    'device-copy-editor.ts', 'device-contact-write.ts']) {
    const source = readFileSync(resolve(root, 'src', name), 'utf8');
    visit(ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true));
  }
  for (const label of ['marker copy transaction', 'config/set', 'ordinary config', 'room discovery config',
    'contact layout/set', 'layout/update', 'localStorage layout', 'Optimize transaction']) {
    const count = counts.get(label) ?? 0;
    if (count !== (label === 'layout/update' ? 2 : 1)) errors.push('frontend ' + label + ' writer inventory: ' + count);
  }
}

export function checkCoordinateWriteBarriers(root = defaultRoot) {
  const errors = [];
  checkFrontend(root, errors);

  const componentRoot = resolve(root, 'custom_components/houseplan');
  const pythonFiles = readdirSync(componentRoot, { recursive: true })
    .filter((name) => name.endsWith('.py')).map(name => name.replaceAll('\\', '/')).sort();
  for (const name of pythonFiles) {
    const source = readFileSync(resolve(componentRoot, name), 'utf8');
    if (name === 'store.py') continue;
    if (name === 'trails.py') continue; // operational breadcrumb Store, not plan geometry
    if (/\b(?:runtime|rt)\.(?:config_store|store)\.async_save\s*\(/.test(source)) {
      errors.push(`backend direct plan Store writer: custom_components/houseplan/${name}`);
    }
  }
  const store = readFileSync(resolve(componentRoot, 'store.py'), 'utf8');
  if (!/out\["layout"\] = copy\.deepcopy\(layout\) if preserve_exact else canonicalize_layout_geometry\(layout\)/.test(store)) {
    errors.push('backend layout_store_payload bypasses lattice canonicalization');
  }
  if (!/canonical_config = canonicalize_config_geometry\(config\)/.test(store)) {
    errors.push('backend async_save_config_state bypasses lattice canonicalization');
  }
  // #1391 moved the two schema-validated writers into the common command core.
  // The HA adapter only forwards their explicit claim; it cannot invent one.
  const canonicalCallers = pythonFiles.filter((name) => name !== 'store.py'
    && /canonical=(?:True|not deleting)/.test(readFileSync(resolve(componentRoot, name), 'utf8')));
  if (canonicalCallers.join(',') !== 'core/plan_commands.py') {
    errors.push(`backend canonical=True writer inventory: ${canonicalCallers.join(',') || 'none'}`);
  }
  const commands = readFileSync(resolve(componentRoot, 'core/plan_commands.py'), 'utf8');
  const node = commands.slice(commands.indexOf('            def validate_node():'), commands.indexOf('            if not deleting:\n                transaction.cache.schema_clean_rev'));
  const ordinary = commands.slice(commands.indexOf('            def validate_config():'), commands.indexOf('            transaction.cache.junction_baseline = (new_rev, counts)', commands.indexOf('            def validate_config():')));
  if (occurrences(commands, 'canonical=True').length !== 1
      || occurrences(commands, 'canonical=not deleting').length !== 1
      || !/candidate = validate_scoped_candidate\(candidate, previous, scope\)/.test(node)
      || !/candidate, counts = await self\.cpu\.run\(validate_node\)/.test(node)
      || !/save_config\(candidate, new_rev, previous=data, canonical=not deleting/.test(node)
      || !/checked = validate_scoped_candidate\(source, previous, scope\)/.test(ordinary)
      || !/return checked, counts/.test(ordinary)
      || !/candidate, counts = await self\.cpu\.run\(validate_config\)/.test(ordinary)
      || !/save_config\(candidate, new_rev, previous=data, canonical=True/.test(ordinary)) {
    errors.push('backend canonical=True write is not the validated ordinary candidate');
  }
  const adapter = readFileSync(resolve(componentRoot, 'command_adapter.py'), 'utf8');
  if (!/previous=previous, canonical=canonical,/.test(adapter)
      || occurrences(adapter, 'canonical=canonical').length !== 1) {
    errors.push('backend canonical command adapter does not forward the validated claim');
  }
  // #1464 and #1842: only these paired transactions can preserve exact
  // coordinates. An ordinary writer must still use the lattice boundary.
  const api = readFileSync(resolve(componentRoot, 'websocket_api.py'), 'utf8');
  const houseFence = 'return pending.get("kind") in {"house_import", "house_import_rollback"} and "house_files" in pending';
  const scaleFence = 'if pending.get("kind") in {"scale_migration", "scale_migration_rollback"}:\n        return "scale_source" in pending';
  if (occurrences(store, houseFence).length !== 1 || occurrences(store, scaleFence).length !== 1
      || [store, api].some(source => occurrences(source, 'exact = exact_pair_write(pending)').length !== 1
        || occurrences(source, 'preserve_exact=exact').length !== 2)
      || occurrences(store, 'preserve_exact=preserve_exact').length !== 1
      || occurrences(store, 'canonical=exact').length !== 1) {
    errors.push('backend exact layout preservation escaped its typed house transaction');
  }
  for (const name of pythonFiles.filter(name => !['store.py', 'websocket_api.py'].includes(name))) {
    if (/\bpreserve_exact\s*=/.test(readFileSync(resolve(componentRoot, name), 'utf8'))) {
      errors.push(`backend unregistered exact layout writer: ${name}`);
    }
  }
  if (occurrences(store, 'runtime.store.async_save(').length !== 1
    || occurrences(store, 'runtime.config_store.async_save(').length !== 1) {
    errors.push('backend central Store writer inventory changed');
  }
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = checkCoordinateWriteBarriers();
  if (errors.length) {
    for (const error of errors) console.error(`coordinate write barrier: ${error}`);
    process.exitCode = 1;
  } else {
    console.log('coordinate write barrier: OK');
  }
}
