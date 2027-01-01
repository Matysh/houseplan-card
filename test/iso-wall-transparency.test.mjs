import test from 'node:test';
import assert from 'node:assert/strict';
import { savedSpaceDialogDraft, spaceDialogSettings } from '../test-build/editors/space-dialog-draft.js';
import { spaceDisplayOf } from '../test-build/logic.js';
import { physicalSpaceRecord } from '../test-build/structural-space-record.js';

test('#1518 space draft saves 3D transparency in percent without changing colours or geometry identity', () => {
  const space={id:'s',title:'Default',settings:{wall_fill:{c:'#748eff',a:.35},room_color:'#743721',room_opacity:0}};
  assert.equal(spaceDisplayOf(space).wallTransparency3d,0);
  const draft=savedSpaceDialogDraft(space);
  const settings=spaceDialogSettings({...draft,wallTransparency3d:45},space.settings);
  const confirmed={...space,settings};
  assert.equal(spaceDisplayOf(confirmed).wallTransparency3d,45);
  assert.equal(savedSpaceDialogDraft(confirmed).wallTransparency3d,45);
  assert.deepEqual(settings.wall_fill,space.settings.wall_fill);
  assert.equal(settings.room_color,space.settings.room_color);
  assert.equal(settings.room_opacity,space.settings.room_opacity);
  assert.equal(spaceDisplayOf({settings:{...settings,wall_fill:{c:'#000000',a:1}}}).wallTransparency3d,45);
  for (const [input,percent] of [[-1,0],[0,0],[100,100],[120,100]]) {
    assert.equal(spaceDisplayOf({settings:{wall_transparency_3d:input}}).wallTransparency3d,percent);
  }
  const disabled=spaceDialogSettings({...savedSpaceDialogDraft(confirmed),wallTransparency3d:0},settings);
  assert.equal(Object.hasOwn(disabled,'transparent_walls_3d'),false);
  assert.equal(spaceDisplayOf({...space,settings:disabled}).wallTransparency3d,0);
  assert.deepEqual(physicalSpaceRecord({...confirmed,settings:disabled}),physicalSpaceRecord(confirmed));
});
