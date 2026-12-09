import assert from 'node:assert/strict';
import test from 'node:test';
import { choosePanelHeader, PanelHeaderMemo, panelHeaderWidth, panelHeaderRows } from '../test-build/panel-header-flow.js';
import { HeaderMotion, visibleHeaderPositions } from '../test-build/header-motion.js';

test('#1750 header motion is only applied to controls visible at both endpoints', () => {
  let visible = ['shared', 'removed', 'at-origin'];
  const animated = [];
  const head = {
    getBoundingClientRect: () => ({ x: 20, y: 30, width: 400, height: 65 }),
    querySelector: () => null,
    querySelectorAll: () => ['shared', 'removed', 'new', 'at-origin'].map((key, index) => ({
      dataset: { hp: key },
      getBoundingClientRect: () => visible.includes(key)
        ? { x: index === 3 ? 0 : 20 + index * 36, y: index === 3 ? 0 : 30, width: 36, height: 32 }
        : { x: 0, y: 0, width: 0, height: 0 },
      animate: (frames) => { animated.push([key, frames]); return { finished: Promise.resolve(), cancel() {} }; },
    })),
  };
  const motion = new HeaderMotion();
  const before = motion.capture(head);
  assert.deepEqual([...before.keys()], ['shared:0', 'removed:0', 'at-origin:0']);
  visible = ['shared', 'new', 'at-origin'];
  const positions = visibleHeaderPositions(head, { x: 20, y: 30 });
  assert.deepEqual([...positions.keys()], ['shared:0', 'new:0', 'at-origin:0']);
  positions.set('shared:0', { x: 36, y: 0 });
  motion.start(head, before, false, positions);
  assert.deepEqual(animated, [['shared', [{ translate: '-36px 0px' }, { translate: '0 0' }]]]);
});

test('#1750 camera controls move together only when their shifts coincide', () => {
  const animated = [];
  const animation = key => frames => { animated.push([key, frames[0].translate]); return { finished: Promise.resolve(), cancel() {} }; };
  const buttons = ['1', '2'].map(key => ({ dataset: { hp: key }, animate: animation(key),
    getBoundingClientRect: () => ({ x: Number(key) * 20, y: 5, width: 20, height: 20 }) }));
  const camera = { animate: animation('group'), contains: element => buttons.includes(element) };
  const head = { querySelectorAll: () => buttons, querySelector: () => camera };
  const motion = new HeaderMotion(), before = motion.capture(head);
  const positions = new Map([['1:0', { x: 50, y: 5 }], ['2:0', { x: 70, y: 5 }]]);
  motion.start(head, before, false, positions);
  assert.deepEqual(animated, [['group', '-30px 0px']]);
  animated.length = 0;
  positions.set('2:0', { x: 85, y: 5 });
  motion.start(head, before, false, positions);
  assert.deepEqual(animated, [['1', '-30px 0px'], ['2', '-45px 0px']]);
});

test('#1120 intrinsic candidates keep strict order and reverse from the full candidate', () => {
  const widths = [970.5, 811.25, 679.75, 625.75, 599.5];
  const cases = [[1000,0,false], [970.5,0,false], [970.49,1,false],
    [811.25,1,false], [811.24,2,false], [679.75,2,false],
    [679.74,3,false], [625.75,3,false], [625.74,4,false], [599.5,4,false], [599.49,5,false],
    [410.25,5,false], [410.24,5,true]];
  for (const [available,phase,phone] of [...cases,...cases.toReversed()])
    assert.deepEqual(choosePanelHeader(available,widths,410.25),{phase,phone});
});

test('#1120 widths depend on real content, including nonmonotone candidates and exact fractions', () => {
  assert.deepEqual(choosePanelHeader(800,[900,780,790,600],500),{phase:1,phone:false});
  assert.deepEqual(choosePanelHeader(800,[790,780,700,600],500),{phase:0,phone:false});
  assert.deepEqual(choosePanelHeader(800,[NaN,Infinity,800.0001,800],500),{phase:3,phone:false});
  assert.deepEqual(choosePanelHeader(320,[1000,900,800,750,700],321),{phase:5,phone:true});
  assert.deepEqual(choosePanelHeader(359,[1000,900,800,750,700],359),{phase:5,phone:false});
});

test('#1120 memo measures only changed owner, semantic content, fractional width or font invalidation', () => {
  const memo = new PanelHeaderMemo(), a = {}, b = {};
  let calls = 0;
  const measure = () => ({phase: ++calls % 4,phone:false,height:64 + calls});
  const first = memo.resolve(a,'ru/floor A/editor',1024.25,measure);
  assert.equal(memo.resolve(a,'ru/floor A/editor',1024.25,measure),first);
  assert.equal(calls,1,'unchanged visual ticks borrow the same measurement');
  memo.resolve(a,'ru/floor A/editor',1024.26,measure); assert.equal(calls,2);
  memo.resolve(a,'en/floor A/editor',1024.26,measure); assert.equal(calls,3);
  memo.resolve(a,'en/floor B/view',1024.26,measure); assert.equal(calls,4);
  memo.resolve(b,'en/floor B/view',1024.26,measure); assert.equal(calls,5);
  memo.invalidate();
  memo.resolve(b,'en/floor B/view',1024.26,measure); assert.equal(calls,6);
  memo.clear();
  memo.resolve(b,'en/floor B/view',1024.26,measure); assert.equal(calls,7);
});

test('#1120 allocated head uses fractional untransformed border-box space, not its wider owner', () => {
  const old = globalThis.getComputedStyle;
  const head = { getBoundingClientRect() { throw Error('transformed rect is not a fit budget'); } };
  try {
    globalThis.getComputedStyle = () => ({width:'920.25px',boxSizing:'border-box',
      paddingLeft:'12px',paddingRight:'12px',borderLeftWidth:'0px',borderRightWidth:'0px'});
    assert.equal(panelHeaderWidth(head),920.25);
    globalThis.getComputedStyle = () => ({width:'896.25px',boxSizing:'content-box',
      paddingLeft:'12px',paddingRight:'12px',borderLeftWidth:'0px',borderRightWidth:'0px'});
    assert.equal(panelHeaderWidth(head),920.25);
  } finally {
    if (old === undefined) delete globalThis.getComputedStyle; else globalThis.getComputedStyle = old;
  }
});

test('header memo lends recent modes but bounds and invalidates all measurements', () => {
 const memo=new PanelHeaderMemo(),owner={};let count=0;const measure=()=>({phase:0,phone:false,height:++count});
 const a=memo.resolve(owner,'view',780,measure);memo.resolve(owner,'plan',780,measure);
 assert.equal(memo.resolve(owner,'view',780,measure),a);assert.equal(count,2);
 for(let i=0;i<10;i++)memo.resolve(owner,'mode-'+i,780,measure);
 memo.resolve(owner,'view',780,measure);assert.equal(count,13,'oldest measurements are evicted');
 memo.invalidate();memo.resolve(owner,'mode-9',780,measure);assert.equal(count,14,'font invalidation clears all modes');
});

test('#1347 counts actual rows, ignoring hidden controls and mixed same-row heights', () => {
  const rect = (top,height=44,width=44) => ({top,bottom:top+height,height,width});
  assert.equal(panelHeaderRows([rect(10),rect(11,42),rect(64)]),2);
  assert.equal(panelHeaderRows([rect(10),rect(64),rect(118),rect(0,0,0)]),3);
  assert.equal(panelHeaderRows([rect(10),rect(10),rect(0,0,0)]),1);
});
