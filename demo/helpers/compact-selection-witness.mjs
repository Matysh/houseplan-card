import { currentGraphFixture } from './graph-fixture.mjs';

/** Check every compact selection in the shared bottom panel on a phone. */
export async function compactSelectionPanels(page) {
  const { spaceId, backdrop } = await page.evaluate(() => {
    const c = window.__card, space = c._curSpaceCfg;
    return { spaceId: c._space, backdrop: { plan_url: space.plan_url, plan_aspect: space.plan_aspect } };
  });
  const room = 'quick-room', walls = [[.5,.5],[3.5,.5],[3.5,2.7],[.5,2.7]];
  const shape = (id, x) => ({ id, kind: 'rect', x, y: 1.8, w: .34, h: .28, fill: true });
  const config = currentGraphFixture({ model_version: 10, markers: [{
    id: 'quick-device', space: spaceId, binding: 'virtual', name: 'Quick device', icon: 'mdi:lamp',
  }, {
    id: 'quick-led-marker', space: spaceId, binding: 'virtual', is_light: true, name: 'Quick strip', icon: 'mdi:led-strip-variant',
  }], spaces: [{
    ...backdrop, id: spaceId, title: 'Quick actions', coordinate_version: 1, cell_cm: 1, view_box: [0,0,4,3.2],
    rooms: [{ id: room, name: 'Quick room', poly: walls }],
    wall_segments: walls.map((a, i) => ({ id: 'quick-wall-' + i, a, b: walls[(i + 1) % walls.length], cm: 15 })),
    partitions: [{ id: 'quick-partition', a: [1,1.3], b: [1.9,1.3], cm: 12 }],
    openings: [{ id: 'quick-opening', type: 'door', host: { kind: 'wall', id: 'quick-wall-0', t: .5 },
      length: .35, x: 2, y: .5, angle: 0 }],
    wall_columns: [{ id: 'quick-column', center: [2.4,1.3], shape: 'square', cm: 35, angle: 16 }],
    stairs: [{ id: 'quick-stair', kind: 'straight', x: 2.7, y: 1.9, length: .72, width: .32, angle: 0, direction: 'forward' }],
    roof_windows: [{ id: 'quick-roof', room_id: room, x: 2.8, y: 1.3, width: .36, height: .42, angle: 12, appearance: 'outline' }],
    led_strips: [{ id: 'quick-led', points: [[1.1,.95],[1.65,.95]], marker: 'quick-led-marker' }],
    decor: [shape('quick-decor-a', 1.1), shape('quick-decor-b', 1.8)],
  }] });
  await page.evaluate(async ({ config, spaceId }) => {
    const hp = window.__hpTest;
    await hp.setMode('view');
    await hp.setServerConfig(config);
    await hp.switchSpace(spaceId);
    await hp.setLayout({
      'quick-device': { s: spaceId, x: 2.32, y: 1.85 },
      'quick-led-marker': { s: spaceId, x: 1.1, y: .95 },
    });
  }, { config, spaceId });
  const facts = {};
  const cases = [
    ['devices', null, 'device', 'quick-device'], ['devices', null, 'led', 'quick-led'],
    ['plan', 'select', 'led', 'quick-led'], ['plan', 'select', 'opening', 'quick-opening'],
    ['plan', 'select', 'contour', 'quick-wall-0'], ['plan', 'select', 'partition', 'quick-partition'],
    ['plan', 'select', 'column', 'quick-column'], ['plan', 'select', 'stair', 'quick-stair'],
    ['plan', 'select', 'roof', 'quick-roof'], ['plan', 'select', 'room', room],
    ['plan', 'select', 'room-label', room], ['plan', 'resize', 'room-resize', room],
    ['decor', 'select', 'decor', 'quick-decor-a'], ['decor', 'select', 'group', 'quick-decor-a'],
    ['decor', 'backdrop', 'backdrop', spaceId],
  ];
  for (const [mode, tool, kind, id] of cases) {
    facts[`compactPanel:${mode}:${kind}`] = await page.evaluate(async ({ mode, tool, kind, id }) => {
      const hp = window.__hpTest, c = window.__card;
      if (c._mode !== mode) await hp.setMode(mode);
      if (tool) await hp.setTool(tool);
      const rt = c._editorRuntime;
      rt.stairs.select(null);
      if (kind === 'group') rt.properties.selectDecorIds([id, 'quick-decor-b']);
      else if (kind === 'device') {
        const device = c._devices.find(device => device.id === id);
        if (!device || !rt.properties.selectDevice(device)) return false;
      } else if (kind !== 'backdrop' && !rt.selectEditorTarget({ kind, id, label: id,
        device: kind === 'led' ? c._devices.find(device => device.id === 'quick-led-marker') : undefined,
      })) return false;
      c.requestUpdate();
      await hp.settled();
      const stage = c._stageEl, model = c._editorSecondary?._currentModel;
      const bar = [...stage.querySelectorAll('.editor-quick')].find(row => row.dataset.selection === kind)
        ?.closest('.editor-secondary');
      if (rt.properties.wide || model?.layout !== 'actions' || !bar || bar.inert) return false;
      const bounds = stage.getBoundingClientRect(), box = bar.getBoundingClientRect();
      const actions = [...bar.querySelectorAll('button[data-action]')];
      const removable = ['device', 'opening', 'partition', 'column', 'stair', 'roof', 'room', 'room-resize', 'decor'].includes(kind)
        || (kind === 'led' && mode === 'devices');
      return Math.abs(bounds.left + bounds.right - box.left - box.right) <= 2
        && Math.abs(bounds.bottom - box.bottom - 10) <= 1
        && actions.every(action => action.getAttribute('aria-label')?.trim())
        && actions.some(action => action.classList.contains('danger')) === removable;
    }, { mode, tool, kind, id });
  }
  return facts;
}
