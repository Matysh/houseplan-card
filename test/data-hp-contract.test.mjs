import test from 'node:test';
import assert from 'node:assert/strict';

test('wall fill retirement names the data-field namespace, not a fictitious data-hp hook (#1037)', () => {
  const c = JSON.parse(readFileSync(new URL('../docs/data-hp-contract.json', import.meta.url), 'utf8'));
  assert.equal(c.schemaVersion, 1);
  const retired = c.hooks.field.attributeMetadata['data-field'].retiredValues['gs-wall-fill'];
  assert.equal(retired.ownerDialogKind, 'settings');
  assert.equal(retired.replacementDialogKind, 'space');
  assert.equal(retired.replacementField, 'space-wall-fill');
  assert.equal(retired.issue, 1037);
  assert.ok(retired.retainThrough.includes('following stable'));
  assert.equal(c.hooks['gs-wall-fill'], undefined);
  assert.equal(c.retiredHooks['gs-wall-fill'], undefined);
});
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { templateTags, templateAttributeValues, stringResults, toolVocabularyFromSources, resolveToolExpression, missingControlHooks, missingPrimitiveIdentities } from '../scripts/data-hp-source.mjs';

const root = new URL('../', import.meta.url);
const contract = JSON.parse(readFileSync(new URL('docs/data-hp-contract.json', root), 'utf8'));

test('#1406 external opening dimensions use versioned read-only hooks, not internal probes',()=>{
  for(const id of ['wall-side-dimension','dimension-rail']){
    const hook=contract.hooks[id];assert.ok(hook,`${id} must be public for external E2E`);
    assert.deepEqual(hook.elements,['g']);assert.deepEqual(hook.audience,['test']);
    assert.equal(hook.since,'1.85.2-beta.1');assert.ok(!contract.internalExactValues.includes(id));
  }
  const dimension=contract.hooks['wall-side-dimension'];
  for(const attr of ['data-length-cm','data-reference-source','data-room']){
    assert.equal(dimension.attributeMetadata[attr].since,'1.85.2-beta.1');
    assert.equal(dimension.attributeMetadata[attr].value,'string');
  }
  assert.ok(dimension.attributes['data-role'].includes('opening-gap'));
  assert.ok(dimension.attributes['data-source'].includes('unavailable'));
  for(const id of ['wall-side-dimensions','dimension-witnesses','dimension-list'])
    assert.ok(contract.internalExactValues.includes(id),'do not promote the whole renderer');
});

const sourceFiles = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory()
    ? sourceFiles(join(dir, entry.name))
    : extname(entry.name) === '.ts' ? [join(dir, entry.name)] : []);

const srcDir = fileURLToPath(new URL('src/', root));
const sources = sourceFiles(srcDir).map((path) => ({
  path,
  relative: relative(srcDir, path).replaceAll('\\', '/'),
  text: readFileSync(path, 'utf8'),
}));

const sourceValues = new Set(sources.flatMap(({ text, relative: file }) =>
  [...templateAttributeValues(text, 'data-hp', file)]));
const toolVocabulary = toolVocabularyFromSources(new Map(sources.map(s => [s.relative, s.text])));
const sourceTools = new Set(sources.flatMap(({ text, relative: file }) =>
  [...templateAttributeValues(text, 'data-tool', file, (expression, name) => resolveToolExpression(expression, name, toolVocabulary))]));

const publicValues = new Set(Object.keys(contract.hooks));
const internalValue = (value) => contract.internalExactValues.includes(value)
  || contract.internalPrefixes.some((prefix) => value.startsWith(prefix));

function validateValues(values) {
  const undeclared = [...values].filter((value) => !publicValues.has(value) && !internalValue(value));
  assert.deepEqual(undeclared, [], `undeclared data-hp values: ${undeclared.join(', ')}`);
  const missing = [...publicValues].filter((value) => !values.has(value));
  assert.deepEqual(missing, [], `declared data-hp values missing from src: ${missing.join(', ')}`);
}

test('#489 inventory has a versioned, machine-readable shape', () => {
  assert.equal(contract.schemaVersion, 1);
  assert.equal(contract.attribute, 'data-hp');
  assert.equal(contract.stability.removalPolicy, 'changelog-and-one-stable-version-transition');
  assert.equal(contract.stability.additionsAreCompatible, true);
  assert.ok(Object.keys(contract.hooks).length > 20);
  for (const [value, entry] of Object.entries(contract.hooks)) {
    assert.match(value, /^[a-z][a-z0-9-]*$/);
    assert.ok(Array.isArray(entry.elements) && entry.elements.length > 0, `${value}: elements`);
    assert.ok(typeof entry.since === 'string' && entry.since.length > 0, `${value}: since`);
    assert.ok(Array.isArray(entry.audience) && entry.audience.length > 0, `${value}: audience`);
    assert.ok(entry.audience.every((audience) => ['styling', 'test'].includes(audience)),
      `${value}: unknown audience`);
  }
  for (const [attribute, entry] of Object.entries(contract.rootAttributes)) {
    assert.match(attribute, /^data-hp-/);
    assert.equal(entry.element, 'ha-card');
    assert.ok(Array.isArray(entry.values) && entry.values.length > 0, `${attribute}: values`);
    assert.ok(typeof entry.since === 'string' && entry.since.length > 0, `${attribute}: since`);
  }
});

test('#489 every source data-hp value is public or explicitly internal, and every public hook exists', () => {
  validateValues(sourceValues);
});

test('#1751 agent edit keeps its closed added, changed and removed hooks', () => {
  const expected = ['agent-edit-added', 'agent-edit-changed', 'agent-edit-removed'];
  const dialog = sources.find(entry => entry.relative === 'agent-floor-dialog.ts');
  const listValues = templateTags(dialog.text, dialog.relative).flatMap(tag => {
    const hook = tag.name === 'li' && tag.attributes.get('data-hp');
    return !hook ? [] : hook.expression ? stringResults(hook.expression, dialog.relative) : [hook.text];
  });
  assert.deepEqual(listValues.sort(), expected);
  assert.ok(expected.every(value => contract.internalExactValues.includes(value)));
});

test('#489 a renamed public hook is rejected by the same validator', () => {
  const mutant = new Set([...sourceValues].map((value) => value === 'settings' ? 'settings-renamed' : value));
  assert.throws(() => validateValues(mutant), /undeclared data-hp values: settings-renamed/);
});

test('#489 every hp-dialog call site declares a documented broad kind', () => {
  const allowed = new Set(contract.hooks.dialog.attributes['data-kind']);
  let count = 0;
  for (const { text, relative: file } of sources) {
    for (const match of text.matchAll(/<hp-dialog\b[\s\S]*?>/g)) {
      count += 1;
      const kind = match[0].match(/\bdata-kind=["']([^"']+)["']/)?.[1];
      assert.ok(kind, `${file}: hp-dialog without data-kind`);
      assert.ok(allowed.has(kind), `${file}: undocumented dialog kind ${kind}`);
    }
  }
  assert.ok(count >= 30, `expected the complete dialog surface, found ${count}`);
});

test('#489 root readiness and mode attributes cover every full-card ha-card branch', () => {
  const card = sources.find((entry) => entry.relative === 'houseplan-card.ts')?.text || '';
  const cards = [...card.matchAll(/<ha-card\b/g)].length;
  assert.equal(cards, 4, 'new root render branches must extend this contract test');
  assert.equal([...card.matchAll(/\bdata-hp-state=/g)].length, cards);
  assert.equal([...card.matchAll(/\bdata-hp-mode=/g)].length, cards);
  assert.deepEqual(contract.rootAttributes['data-hp-state'].values, ['booting', 'ready', 'error']);
  assert.deepEqual(contract.rootAttributes['data-hp-mode'].values, ['view', 'plan', 'devices', 'decor']);
  const passive = card.slice(card.indexOf('private _renderPendingFloor()'), card.indexOf('private _renderBody()'));
  assert.match(passive, /_renderPreparedFloorFrame\(html/);
  const frame = card.slice(card.indexOf('private _renderPreparedFloorFrame('), card.indexOf('// ---------------- live robot vacuums'));
  assert.match(frame, /data-hp-state=\$\{failed \? 'error' : this\._booting \|\| pending \? 'booting' : 'ready'\}/);
  assert.match(frame, /data-hp-floor-cache=\$\{failed \? 'error' : pending \? 'pending' : nothing\}/);
  assert.doesNotMatch(passive, /data-hp-state="ready"/, 'a passive cached basis is never a ready interactive scene');
  assert.match(card, /_mode:\s*'view'\s*\|\s*'plan'\s*\|\s*'devices'\s*\|\s*'decor'\s*=\s*'view'/);
});

test('#489 dialog actions, editor tool vocabulary and panel hooks remain represented', () => {
  const all = sources.map((entry) => entry.text).join('\n');
  assert.ok([...all.matchAll(/data-hp="dialog-confirm"/g)].length >= 30);
  assert.ok([...all.matchAll(/data-hp="dialog-cancel"/g)].length >= 30);
  const dialog = sources.find((entry) => entry.relative === 'hp-dialog.ts')?.text || '';
  assert.match(dialog, /connectedCallback\(\): void \{[\s\S]*this\.setAttribute\('data-hp', 'dialog'\);[\s\S]*super\.connectedCallback\(\);/);
  assert.match(dialog, /<button class="close" type="button"[\s\S]*data-hp="dialog-cancel"/);

  const toolValues = new Set(contract.hooks.tool.attributes['data-tool']);
  for (const required of [
    'select', 'draw', 'column', 'merge', 'split', 'resize',
    'delete-room', 'opening', 'add-device', 'device-inbox', 'icon-rules',
    'backdrop', 'line', 'rect', 'ellipse', 'text', 'furniture', 'image', 'erase',
  ]) assert.ok(toolValues.has(required), `missing data-tool ${required}`);
  assert.equal(toolValues.has('wall-thickness'), false, '#1924 moves wall thickness out of the tool strip');
  assert.match(all, /fieldId: 'selection-wall-thickness'/);
  assert.match(all, /data-action="selection-wall-apply"/);

  const menu = sources.find((entry) => entry.relative === 'panel-header-menu.ts')?.text || '';
  assert.deepEqual([...templateAttributeValues(menu, 'data-hp', 'panel-header-menu.ts')], ['panel-menu']);
  assert.ok(contract.hooks['panel-menu'], 'the drawer action retains its public hook');
  assert.equal(sourceValues.has('panel-title'), false, '#1120 removes the title, without hidden compatibility DOM');
  assert.equal(contract.hooks['panel-title'], undefined);
  const retired = contract.retiredHooks['panel-title'];
  assert.equal(retired.since, '1.73.0-beta.7');
  assert.equal(retired.retired, '1.83.0-beta.4');
  assert.equal(retired.issue, 1120);
  assert.match(retired.reason, /outer main-panel title\/header/);
});

// Ordinary negative input strings exercise the parser; no source, build or guard
// is replaced for a run. Mutant execution remains the scheduled suite's job.
test('#1011 data-tool inventory is symmetric and rejects unknown dynamic writers', () => {
  const declared = new Set(contract.hooks.tool.attributes['data-tool']);
  assert.deepEqual([...sourceTools].filter(v => !declared.has(v)), [], 'undeclared data-tool values');
  assert.deepEqual([...declared].filter(v => !sourceTools.has(v)), [], 'missing data-tool values');
  assert.throws(() => templateAttributeValues('html`<button data-tool=${arbitrary()}>x</button>`', 'data-tool'), /Unsupported dynamic/);
});

test('#1922 literal actions and decor kinds of the source are declared, so companion tests can name them', () => {
  const source = sources.map((entry) => entry.text).join('\n');
  const literal = (hook, attribute) => new Set([...source.matchAll(new RegExp(`data-hp="${hook}"[^>]*?\\s${attribute}="([a-z0-9_-]+)"`, 'g'))].map((m) => m[1]));
  for (const [hook, attribute] of [['action', 'data-action'], ['decor', 'data-kind']]) {
    const declared = contract.hooks[hook].attributes[attribute];
    assert.equal(new Set(declared).size, declared.length, `${attribute} values are unique`);
    assert.deepEqual([...literal(hook, attribute)].filter((value) => !declared.includes(value)), [], `undeclared ${attribute} values`);
  }
});

test('#1011 Lit reader keeps JS comparisons and nested templates out of tag parsing', () => {
  const source = 'html`<input data-hp="field" data-field=${id} @input=${e => e.value > 0}><div>${html`<button data-tool="draw"></button>`}</div>`';
  assert.deepEqual([...templateAttributeValues(source, 'data-hp')], ['field']);
  assert.deepEqual([...templateAttributeValues(source, 'data-tool')], ['draw']);
  const tags = templateTags(source);
  assert.deepEqual(tags.map(t => t.name), ['input', 'div', 'button']);
  assert.ok(tags.every(t => source.slice(t.start).startsWith('<' + t.name)));
});

const formSources = new Set([
  'decor-image-editor.ts', 'editors/form-kit.ts', 'editors/general-settings-dialog.ts',
  'editors/marker-dialog.ts', 'editors/marker-state-source.ts', 'editors/properties/editor.ts',
  'editors/properties/surface.ts', 'editors/radar-section.ts', 'editors/room-settings-dialog.ts',
  'editors/settings-north.ts', 'editors/settings-sections.ts', 'editors/space-form.ts',
  'editors/vacuum-maps-section.ts', 'editors/vacuum-settings-section.ts', 'editors/vacuum-history-section.ts',
  'vacuum-history-banner.ts',
  'houseplan-editor-runtime.ts', 'houseplan-onboarding-runtime.ts', 'hp-color-opacity.ts',
  'led-strip-card.ts', 'led-strip-editor.ts',
  'hp-zigbee-topology-settings.ts', 'pdf/hp-pdf-dialog.ts', 'sun-settings-view.ts',
]);
test('#1011 critical form sources expose a stable hook on every real control', () => {
  const errors = sources.filter(s => formSources.has(s.relative)).flatMap(s => [
    ...missingControlHooks(s.text, s.relative), ...missingPrimitiveIdentities(s.text, s.relative),
  ]);
  assert.deepEqual(errors, []);
  assert.equal(sources.filter(s => formSources.has(s.relative)).length, formSources.size);
});

test('#1011 shared primitive callers supply identities, not only their templates', () => {
  for (const source of [
    'toggleRow({title:"Swap",checked:true,onChange:fn});',
    'sourcePicker({open:true});', 'unitInput(options);', 'rangeLine({id:""});',
    'selectControl({name:undefined});', 'segmented({name:nothing});', 'radioRow({name:null});',
    'toggleRow({id:"valid",fieldId:nothing});', 'sourcePicker({id:"valid",...options});',
    'import {toggleRow as toggle} from "./form-kit"; toggle({});',
    'import * as kit from "./form-kit"; kit.sourcePicker({});',
  ]) assert.equal(missingPrimitiveIdentities(source, 'form.ts').length, 1, source);
  assert.deepEqual(missingPrimitiveIdentities(
    'toggleRow({fieldId:"radar-swap-axes",fieldSlot:index}); sourcePicker({fieldId:"properties-variable-entity"}); unitInput({id}); rangeLine({id:"range"});',
  ), []);
});
test('#1011 control coverage rejects ordinary malformed markup inputs', () => {
  assert.equal(missingControlHooks('html`<input .value=${draft.name}>`', 'form.ts').length, 1);
  assert.equal(missingControlHooks('html`<input data-hp="field" data-field="">`', 'form.ts').length, 1);
  assert.equal(missingControlHooks('html`<input data-hp="field" data-field="marker-name">`', 'form.ts').length, 0);
  assert.equal(missingControlHooks('html`<button @click=${submit}>Insert</button>`', 'form.ts').length, 1);
  assert.equal(missingControlHooks('html`<button data-hp="dialog-confirm">Insert</button>`', 'form.ts').length, 0);
  assert.equal(missingControlHooks('html`<input data-hp="field" data-field="choice" type="radio">`', 'form.ts').length, 1);
  assert.equal(missingControlHooks('html`<input data-hp="field" data-field="choice" type="radio" data-value="">`', 'form.ts').length, 1);
  assert.equal(missingControlHooks('html`<input data-hp="field" data-field="choice" type="radio" data-value=${option.key}>`', 'form.ts').length, 0);
  for (const source of ["node.setAttribute('data-tool', choose());", 'node.dataset.tool = choose();', "node.dataset['tool'] = choose();"])
    assert.throws(() => templateAttributeValues(source, 'data-tool'), /Unsupported dynamic/);
  assert.deepEqual([...templateAttributeValues('node.innerHTML = \'<button data-tool="draw"></button>\';', 'data-tool')], ['draw']);
});
