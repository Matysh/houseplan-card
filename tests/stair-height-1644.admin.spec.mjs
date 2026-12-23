import { test, expect } from '@playwright/test';
import { installedRecord, requireHooks } from './lib/contract.mjs';
import { compareTags } from '../scripts/tags.mjs';
import { history } from './lib/beta4-regressions.mjs';
import { coordinateWriteFields, planConfig, spaceOf, waitForConfig, wsCall } from './lib/ha-ws.mjs';
import { hp } from './lib/hooks.mjs';
import { enterEditor, field, openPlan, useTool, commitTyped } from './lib/plan.mjs';
import { restoreSeedAfterEach } from './lib/seed-guard.mjs';

requireHooks(test, 'stair', 'field', 'action');
restoreSeedAfterEach(test);

test('#1644 stair height saves through HA, survives Undo Redo and reload, and can be reset', async ({ page }) => {
  const version = installedRecord()?.version;
  test.skip(version && compareTags('v' + version, 'v2.0.1-beta.3') < 0, 'stair height is added in v2.0.1-beta.3');
  await page.setViewportSize({ width: 1440, height: 900 });
  const seed = await planConfig();
  const space = 'f1';
  const original = {
    id: 'e2e-stair-1644', kind: 'straight', x: .5, y: .5, angle: 12.5,
    direction: 'forward', length: .15, width: .075, target_space_id: null,
  };
  const existing = spaceOf(seed.config, space);
  existing.stairs = [...(existing.stairs ?? []), original];
  await wsCall({ type: 'houseplan/config/set', config: seed.config, expected_rev: seed.rev,
    ...coordinateWriteFields(seed),
    opening_features_api: 1, scene_heights_api: 1 });
  const stairOf = config => spaceOf(config, space)?.stairs?.find(item => item.id === original.id);
  const serverStair = get => waitForConfig(config => stairOf(config) && get(stairOf(config)));

  const prepare = async () => {
    const host = await openPlan(page, { space });
    await enterEditor(host, 'plan');
    await useTool(host, 'stairs');
    await useTool(host, 'straight');
    const stair = host.locator(hp('stair')).filter({ visible: true }).last();
    await stair.click();
    return { host, height: field(host, 'properties-stair_height') };
  };
  let { host, height } = await prepare();
  await expect(height).toHaveValue('');
  await height.fill('280');
  await commitTyped(host, height);
  expect(stairOf(await serverStair(stair => stair.height_cm === 280))).toEqual({ ...original, height_cm: 280 });

  await history(host, 'undo');
  expect(stairOf(await serverStair(stair => !Object.hasOwn(stair, 'height_cm')))).toEqual(original);
  await history(host, 'redo');
  expect(stairOf(await serverStair(stair => stair.height_cm === 280))).toEqual({ ...original, height_cm: 280 });

  await page.reload();
  ({ host, height } = await prepare());
  await expect(height).toHaveValue('280');
  await height.fill('');
  await commitTyped(host, height);
  expect(stairOf(await serverStair(stair => !Object.hasOwn(stair, 'height_cm')))).toEqual(original);
});
