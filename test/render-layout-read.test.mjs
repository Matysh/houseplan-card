import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspectLayoutReads } from '../scripts/render-layout-read.mjs';

const cardText = 'class HouseplanCard { render(){} _renderBody(){} willUpdate(){} _isoScene(){} }';
const summaryText = `class LoadedSummaryPanelRuntime {
  measureLayout(){ return this.stage.clientWidth; }
  measurePanelBox(){ return this.panel.offsetWidth; }
  updated(){ this.measurePanelBox(); }
  screenGeometry(){ this.measurePanelBox(); }
  render(){ return this.layout(); }
  layout(){ return {}; }
  willUpdate(){ this.afterFonts(); }
  afterFonts(){ Promise.resolve().then(() => this.measureLayout()); }
}`;
const inspect = (text = summaryText, extra = {}) => inspectLayoutReads({ cardText, summaryText: text, ...extra });

test('#1380 named post-render owners and deferred font measurement remain permitted', () => {
  assert.deepEqual(inspect(), []);
});
for (const read of ['this.panel.offsetLeft', 'this.panel["offsetHeight"]', 'getComputedStyle(this.panel)']) {
  test(`#1380 direct render layout read remains forbidden: ${read}`, () => {
    assert.ok(inspect(summaryText.replace('return {};', `return ${read};`)).some(p => p.includes('forces layout')));
  });
}
for (const body of ['this.measurePanelBox();', 'this.bridge();', '[1].map(() => this.measurePanelBox());', 'return this.box;']) {
  test(`#1380 a measurement helper cannot launder a render read: ${body}`, () => {
    const text = summaryText.replace('return {};', body).replace('updated(){',
      'bridge(){ this["measurePanelBox"](); } get box(){ return this.bridge(); } updated(){');
    assert.ok(inspect(text).some(p => p.includes('render path reaches measurement')));
  });
}
test('#1380 local call cycles terminate and missing measurement owners remain errors', () => {
  assert.deepEqual(inspect(summaryText.replace('return {};', 'return this.loop();')
    .replace('updated(){', 'loop(){ return this.layout(); } updated(){')), []);
  assert.ok(inspect(summaryText.replace('measurePanelBox(){ return this.panel.offsetWidth; }', ''))
    .some(p => p.includes('expected one measurement method measurePanelBox')));
});
test('#1380 card and iso guards are retained', () => {
  assert.ok(inspect(summaryText, { cardText: cardText.replace('render(){}', 'render(){ this.getBoundingClientRect(); }') })
    .some(p => p.startsWith('render forces layout')));
  assert.ok(inspect(summaryText, { isoTexts: [['iso-test.ts', 'const x = node.scrollHeight;']] })
    .some(p => p.startsWith('iso-test.ts forces layout')));
});

test('#1709 card checks layout reads through methods, getters and inline callbacks', () => {
  const source = cardText.replace('_renderBody(){}', [
    '_renderBody(){ return this.paint(); }',
    'paint = () => [0].map(() => this["scale"]);',
    'get scale(){ return this["pixels"](); }',
    'pixels(){ return this.stage?.["clientWidth"]; }',
  ].join(' '));
  assert.deepEqual(inspect(summaryText, { cardText: source }), [
    '_renderBody -> paint -> scale -> pixels forces layout: clientWidth',
  ]);
});

test('#1709 card traversal terminates on cycles and ignores methods outside render', () => {
  const source = cardText.replace('render(){}', [
    'render(){ return this.paint(); }',
    'paint(){ return this.render(); }',
    'updated(){ return this.stage.clientHeight; }',
  ].join(' '));
  assert.deepEqual(inspect(summaryText, { cardText: source }), []);
});

test('#1709 card does not confuse frame callbacks or Lit event handlers with render', () => {
  const source = cardText.replace('render(){}', [
    'render(){ requestAnimationFrame(() => this.resize());',
    '  return html`<button @click=${true ? () => this.resize() : null}></button>`; }',
    'resize(){ return this.stage.clientHeight; }',
  ].join(' '));
  assert.deepEqual(inspect(summaryText, { cardText: source }), []);
  assert.deepEqual(inspect(summaryText, { cardText: source.replace('requestAnimationFrame', 'this.requestAnimationFrame') }), [
    'render -> resize forces layout: clientHeight',
  ]);
});

test('#1709 only the established caller may reach the card measurement owner', () => {
  const source = cardText.replace('willUpdate(){}', [
    'willUpdate(){ this._cancelPendingWarmMode(); }',
    '_cancelPendingWarmMode(){ this._releaseWarmRefit(); }',
    '_releaseWarmRefit(){ return this.stage.clientWidth; }',
  ].join(' '));
  assert.deepEqual(inspect(summaryText, { cardText: source }), []);
  assert.deepEqual(inspect(summaryText, { cardText: source.replace('render(){}', 'render(){ this._releaseWarmRefit(); }') }), [
    'render reaches measurement: _releaseWarmRefit',
  ]);
});

test('#1712 frame fingerprint, stage aspect and 3D hover must use snapshots', () => {
  const source = cardText.replace('willUpdate(){}', [
    'willUpdate(){ this._visualFrameFingerprint(); }',
    '_visualFrameFingerprint(){ return this.stage.clientWidth; }',
    '_stageAspect(){ return this.stage.clientHeight; }',
    '_spatialRoomHoverPaint(){ return this._cssColor(); }',
    '_cssColor(){ return getComputedStyle(this.probe).color; }',
  ].join(' ')).replace('_renderBody(){}', '_renderBody(){ this._stageAspect(); this._spatialRoomHoverPaint(); }');
  assert.deepEqual(inspect(summaryText, { cardText: source }), [
    '_renderBody -> _stageAspect forces layout: clientHeight',
    'willUpdate -> _visualFrameFingerprint forces layout: clientWidth',
    '_renderBody -> _spatialRoomHoverPaint -> _cssColor forces layout: getComputedStyle',
  ]);
});

test('#1711 opening render follows editor-local calls but leaves input measurement outside paint', () => {
  const clean = [
    'class HouseplanEditorRuntime {',
    '  _renderOpeningDragBodies(){ return this.paint(); }',
    '  paint(){ return this.viewport; }',
    '  _cssPxToRender(){ return 1; }',
    '  _opPointerDown(){ this.measure(); }',
    '  measure(){ return this.svg?.["getScreenCTM"](); }',
    '}',
  ].join('\n');
  assert.deepEqual(inspect(summaryText, { editorText: clean }), []);
  assert.deepEqual(inspect(summaryText, { editorText: clean.replace('return this.viewport;', 'return this.measure();') }), [
    'src/houseplan-editor-runtime.ts _renderOpeningDragBodies -> paint -> measure forces layout: getScreenCTM',
  ]);
  assert.deepEqual(inspect(summaryText, { editorText: clean.replace('return 1;', 'return this.stage.clientHeight;') }), [
    'src/houseplan-editor-runtime.ts _cssPxToRender forces layout: clientHeight',
  ]);
});

test('#1711 Properties selection cannot synchronously read layout through its own getter', () => {
  const propertiesText = 'class PropertiesEditor { selection(){ return this.scale; } get scale(){ return this.stage.clientWidth; } }';
  assert.deepEqual(inspect(summaryText, { propertiesText }), [
    'src/editors/properties/editor.ts selection -> scale forces layout: clientWidth',
  ]);
});

test('#2002 a listener object in a template event is deferred, any other handleEvent is not', () => {
  const card = body => ({ cardText: cardText.replace('_renderBody(){}',
    `_renderBody(){ ${body} } click(){ return getComputedStyle(this); }`) });
  const listener = '{ capture: true, handleEvent: event => this.click(event) }';
  assert.deepEqual(inspect(summaryText, card(`return html\`<g @click=\${${listener}}></g>\`;`)), []);
  for (const body of [`return html\`<g .listener=\${${listener}}></g>\`;`, `this.run(${listener});`,
    'return html\`<g @click=\${{ capture: true, other: event => this.click(event) }}></g>\`;'])
    assert.deepEqual(inspect(summaryText, card(body)),
      ['_renderBody -> click forces layout: getComputedStyle'], body);
});

const labelText = `class RoomFurnitureOverlap {
  render(){} update(){ this.schedule(); }
  schedule = () => { requestAnimationFrame(() => {
    const width = this.plane.clientWidth;
    this.boundPaint();
  }); };
  boundPaint(){ return getComputedStyle(this.plane).width + this.plane.offsetHeight; }
}`;
const inspectLabel = text => inspect(summaryText, { isoTexts: [['iso-room-furniture-overlap.ts', text]] });

test('#1473 the clean CLI guards the real current sources, not only synthetic snippets', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/render-layout-read.mjs', import.meta.url))],
    {encoding:'utf8'});
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /render\/layout-read AST contract: OK/);
});

test('#1473 the label directive measures only after the render commit', () => {
  assert.deepEqual(inspectLabel(labelText), []);
});
for (const body of ['this.plane.clientWidth;', 'getComputedStyle(this.plane);',
  'this.boundPaint();', 'this["boundPaint"]();', '[1].map(() => this.boundPaint());',
  'const measure = this.boundPaint; measure();']) {
  test(`#1473 render/update cannot perform or borrow post-render measurement: ${body}`, () => {
    for (const entry of ['render', 'update']) {
      const text = labelText.replace(`${entry}(){`, `${entry}(){ ${body}`);
      assert.ok(inspectLabel(text).length, entry);
    }
  });
}
test('#1473 a synchronous helper or getter cannot launder label measurement', () => {
  for (const bridge of ['bridge(){ this.boundPaint(); }', 'get bridge(){ return this["boundPaint"](); }']) {
    assert.ok(inspectLabel(labelText.replace('render(){}', `render(){ this.bridge; } ${bridge}`))
      .some(p => p.includes('synchronously references')));
  }
});
test('#1473 only native deferred callbacks are allowed, not arbitrary callbacks', () => {
  for (const call of ['[1].map', 'this.requestAnimationFrame']) {
    assert.ok(inspectLabel(labelText.replace('requestAnimationFrame(', `${call}(`)).length);
  }
  assert.ok(inspectLabel(labelText.replace('const width =', 'const immediate = this.plane.offsetLeft; const width =')
    .replace('schedule = () => {', 'schedule = () => { this.plane.offsetTop;'))
    .some(p => p.includes('outside post-render measurement')));
});
test('#1473 measurement ownership stays explicit and pure ISO files stay strict', () => {
  assert.ok(inspectLabel(labelText.replace('boundPaint(){', 'renamed(){'))
    .some(p => p.includes('expected one post-render measurement')));
  assert.ok(inspectLabel(labelText.replace('render(){}', 'boundPaint(){} render(){}'))
    .some(p => p.includes('found 2')));
  assert.ok(inspect(summaryText, {isoTexts:[['iso-pure.ts', 'requestAnimationFrame(() => node.clientWidth);']]})
    .some(p => p.startsWith('iso-pure.ts forces layout')));
});
