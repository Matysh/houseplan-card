import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const card = readFileSync(new URL('../src/houseplan-card.ts', import.meta.url), 'utf8');
const runtime = readFileSync(new URL('../src/houseplan-editor-runtime.ts', import.meta.url), 'utf8');
const decorImageEditor = readFileSync(new URL('../src/decor-image-editor.ts', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../src/styles/plan.styles.ts', import.meta.url), 'utf8');

test('#383 furniture uses its continuous signed path without changing shared decor resize transforms', () => {
  const move = runtime.slice(runtime.indexOf('public _dtMove('), runtime.indexOf('public _dtUp('));
  assert.match(move, /d\.origShape\.kind === 'furniture'[\s\S]*resizeFurnitureTransform\(/);
  assert.match(move, /!ev\.shiftKey, decorCmToUnits\(0\.1/);
  assert.match(move, /resizeDecorBox\([\s\S]*this\.host\._snapPitch, this\.host\._gridPitch, d\.pointerStart/);
});

test('decor boxes share four middle handles and a local rotation cursor', () => {
  const frame = card.slice(card.indexOf('private _renderTextFrame('), card.indexOf('private get _furniturePreviewPlacement'));
  assert.match(frame, /const sides:[\s\S]*\[0, -1, 'ns'\][\s\S]*\[-1, 0, 'ew'\]/);
  assert.match(frame, /sh\.kind === 'furniture'/);
  assert.match(frame, /dtfurnitureframe/);
  assert.match(styles, /\.dtframe \.dtrot[\s\S]*data:image\/svg\+xml/);
  assert.match(styles, /\.dtframe \.dt-ew \{ cursor: ew-resize; \}/);
});

test('#383 furniture selection halo follows the symbol path and adds 20 physical cm', () => {
  const layer = card.slice(card.indexOf('private _renderDecorLayer('), card.indexOf('// ================= shared editor secondary surface'));
  assert.match(layer, /class="dshape dfurniturehit"/);
  assert.match(layer, /strokeWidth \+ decorCmToUnits\(20, this\._cellCm, this\._gridPitch\)/);
  for (const className of ['dfurn','dfurniturehit']) {
    const path = layer.match(new RegExp('<path\\s+class="[^"]*\\b' + className + '"[^>]*>'))?.[0] ?? '';
    assert.match(path, /data-symbol="\$\{sh\.symbol\}" d="\$\{d\}" transform=\$\{transform\}/);
  }
  assert.match(layer, /return draw\(art\.d,\s*tr,\s*selectSilhouette\)/);
  assert.match(styles, /dtool-select \.decorlayer \.dshape\.dfurniturehit[\s\S]*pointer-events: stroke/);
  assert.doesNotMatch(layer, /dfurniturehit[\s\S]{0,200}bounding-box/);
});

test('#383 properties keep signed fields and checkboxes as one state', () => {
  const dialog = decorImageEditor.slice(
    decorImageEditor.indexOf('private furnitureSizeInput('),
    decorImageEditor.indexOf('public renderShapeDialog('),
  ) + decorImageEditor.slice(decorImageEditor.indexOf('public renderShapeDialog('));
  assert.match(dialog, /furnitureSignedFieldCm\(/);
  assert.match(dialog, /furnitureSignedFieldValue\(/);
  assert.match(dialog, /decor\.flip_h/);
  assert.match(dialog, /decor\.flip_v/);
  assert.match(dialog, /const invalidVertical = !!vertical && furnitureHeightDraftInvalid\(dialog\.furnitureHeightInput, this\.host\._imperial\);/);
  assert.match(dialog, /data-hp="dialog-confirm" \?disabled=\$\{invalidFurnitureSize \|\| invalidVertical\}/);
});
