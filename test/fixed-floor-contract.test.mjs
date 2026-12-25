import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readHouseplanProductionSource } from './houseplan-source.mjs';

const card = readHouseplanProductionSource();
const editor = readFileSync(new URL('../src/editor.ts', import.meta.url), 'utf8');

test('active-space writes go through the fixed-floor mutation boundary', () => {
  const writes = card.match(/this\._space\s*=(?!=)/g) || [];
  assert.equal(writes.length, 1, 'only _commitSpace may assign the active space');
  assert.match(card, /private _commitSpace\(id: string, authority = false\): boolean/);
  assert.match(card, /if \(this\._hasFixedFloor\) return null;[\s\S]*private _saveNav/);
  assert.match(card, /private _saveNav\(\): void \{\s*if \(this\._hasFixedFloor\) return;/);
});

test('GUI clear deletes floor while an existing YAML index survives unrelated edits', () => {
  assert.match(editor, /if \(config\.floor === ''\) delete config\.floor;/);
  assert.match(editor, /else if \(config\.floor === this\._floorToken\) config\.floor = this\._config\?\.floor;/);
  assert.match(editor, /editor\.floor_none/);
  assert.match(editor, /editor\.floor_index/);
});

test('fixed View and kiosk remove every floor-changing affordance', () => {
  assert.match(card, /private get _headerNavigationSpaces\(\): readonly SpaceModel\[\] \{\s*const model = this\._model, fixed = this\._fixedFloorState\(model\), space = this\._spaceModel\(\);\s*return fixed\.kind === 'valid' && space \? \[space\] : model;/);
  assert.match(card, /private get _panelHeaderSpaces\(\): PanelHeaderSpaces \{\s*return \{ spaces: this\._headerNavigationSpaces, current: this\._space,/);
  assert.match(card, /const navigationSpaces = this\._headerNavigationSpaces;/);
  assert.match(card, /renderHeaderSpaceNavigation\(\{\s*spaces: navigationSpaces,/);
  assert.match(card, /configure: this\._norm && this\._canEdit/);
  assert.match(card, /this\._canEdit && !this\._kiosk && !this\._hasFixedFloor/);
  assert.ok(/return !this\._hasFixedFloor && this\._kiosk\s*&& \(this\._navigation3d\?\.freeCamera \|\| \(this\._screenAtReference \?\? this\._zoom <= 1\.001\)\)/.test(card), 'fixed floors cannot swipe, including screen-profile cameras');
  assert.ok(/private get _kioskNavigationEnabled\(\): boolean \{\s*return this\._kiosk && this\._mode === 'view' && !this\._hasFixedFloor/.test(card), 'fixed floors have no kiosk space navigation');
});
