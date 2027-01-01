import test from 'node:test';
import assert from 'node:assert/strict';
import { newSpaceDialogDraft, savedSpaceDialogDraft, spaceDialogSettings } from '../test-build/editors/space-dialog-draft.js';
import { spaceDisplayOf } from '../test-build/logic.js';
import { physicalSpaceRecord } from '../test-build/structural-space-record.js';

test('3D device shadows are absent from new spaces and ignored in legacy plans', () => {
  assert.ok(!('deviceShadows3d' in newSpaceDialogDraft(false)));
  for (const value of [undefined, null, 0, 'false', true, false]) {
    const space = {id:'a', title:'A', settings:{device_shadows_3d:value, future_setting:42,
      wall_fill:{c:'#717171',a:.63},custom_fill:{c:'#445e73',a:1},fill_mode:'custom'}};
    assert.ok(!('deviceShadows3d' in spaceDisplayOf(space)));
    const draft = savedSpaceDialogDraft(space,false);
    assert.ok(!('deviceShadows3d' in draft));
    const settings = spaceDialogSettings(draft,space.settings);
    assert.ok(!('device_shadows_3d' in settings));
    assert.deepEqual(settings.wall_fill,space.settings.wall_fill);
    assert.deepEqual(settings.custom_fill,space.settings.custom_fill);
    assert.equal(settings.future_setting,42);
    assert.deepEqual(physicalSpaceRecord({...space,settings}),
      physicalSpaceRecord({...space,settings:{...settings,device_shadows_3d:value}}));
  }
});
