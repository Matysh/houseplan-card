import test from 'node:test';
import assert from 'node:assert/strict';
import { newSpaceDialogDraft, savedSpaceDialogDraft, spaceDialogSettings } from '../test-build/editors/space-dialog-draft.js';
import { spaceDisplayOf } from '../test-build/logic.js';
import { physicalSpaceRecord } from '../test-build/structural-space-record.js';

test('device shadows default on, are local to a space, and round-trip through the dialog', () => {
  const space={id:'a',title:'A',settings:{fill_mode:'custom',wall_fill:{c:'#717171',a:.63},custom_fill:{c:'#445e73',a:1},future_setting:42}};
  assert.equal(newSpaceDialogDraft(false).deviceShadows3d,true);
  assert.equal(spaceDisplayOf(space).deviceShadows3d,true);
  const settings=spaceDialogSettings({...savedSpaceDialogDraft(space,false),deviceShadows3d:false},space.settings);
  const saved={...space,settings};
  assert.equal(spaceDisplayOf(saved).deviceShadows3d,false);
  assert.equal(savedSpaceDialogDraft(saved,false).deviceShadows3d,false);
  assert.equal(spaceDisplayOf({id:'b',settings:{}}).deviceShadows3d,true);
  assert.equal(spaceDisplayOf(space).deviceShadows3d,true);
  assert.deepEqual(settings.wall_fill,space.settings.wall_fill);
  assert.deepEqual(settings.custom_fill,space.settings.custom_fill);
  assert.equal(settings.future_setting,42);
  const enabled=spaceDialogSettings({...savedSpaceDialogDraft(saved,false),deviceShadows3d:true},settings);
  assert.equal(Object.hasOwn(enabled,'device_shadows_3d'),false);
  assert.equal(spaceDisplayOf({...space,settings:enabled}).deviceShadows3d,true);
  assert.deepEqual(physicalSpaceRecord(saved),physicalSpaceRecord({...saved,settings:enabled}));
});

test('only the boolean false disables shadows in old or malformed configs', () => {
  for(const value of [undefined,null,0,'false',true]) assert.equal(spaceDisplayOf({settings:{device_shadows_3d:value}}).deviceShadows3d,true);
});
