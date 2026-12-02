// The installation-wide 3D preference is shared by the toolbar and General
// settings. Explicit View overrides and kiosk cannot write that preference.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1660, height: 900 });
const res = await page.evaluate(async () => {
  document.getElementById("host").style.width = "100%";
  const out = {};
  const c = window.__card;
  const t = window.__hpTest;
  const sr = () => c.renderRoot;
  const iso = (root = sr()) => !!root.querySelector('.stage')?.classList.contains('projection-iso');
  const dlg = () => sr().querySelector('hp-dialog[data-kind="settings"]');
  const q = (sel) => dlg()?.querySelector(sel);
  const waitFor = async (predicate, ms = 8000) => {
    const end = performance.now() + ms;
    while (!predicate()) {
      if (performance.now() > end) return false;
      await new Promise((done) => setTimeout(done, 25));
    }
    return true;
  };
  const openSettings = async () => {
    sr().querySelector('[data-hp="settings"]').click();
    await t.settled();
    return waitFor(() => !!q('#gs-volumetric-view'));
  };
  const save = async () => {
    q('[data-hp="dialog-confirm"]').click();
    await t.settled();
    await waitFor(() => !dlg());
  };

  await t.setServerConfig(cfg=>{
    for(const space of cfg.spaces)space.settings={...space.settings,show_borders:true};
  });
  const toolbar = () => sr().querySelector('[data-hp="view-3d"]');
  out.toolbarOffByDefault = await waitFor(() => toolbar()?.getAttribute('aria-pressed') === 'false'
    && toolbar().getBoundingClientRect().width > 0);
  out.startsFlat = !iso();
  out.dialogOpens = await openSettings();
  const display = q('.hpf-card[data-card="display"]');
  const controls = [...display.querySelectorAll('input,select')];
  const ids = controls.filter((i) => i.type === 'checkbox').map((i) => i.id);
  out.firstInAppearance = q('[data-card=plan] .hpf-body').firstElementChild.querySelector('#gs-volumetric-view') !== null;
  // #792/#807 appends battery without moving the established settings;
  // #876 then adds the shared signal checkbox immediately after battery.
  out.batteryFollowsExisting = JSON.stringify(controls.map((i) => i.type === 'checkbox' ? i.id : `${i.name}:${i.value}`)) === JSON.stringify([
    'gs-room-tooltip', 'gs-radar-live',
    'gs-device-battery:all',
    'gs-show-lqi:on',
  ]);
  const row = q('#gs-volumetric-view').closest('.hpf-toggle')?.parentElement ?? null;
  out.rowTitleAndIcon = !!row && row.textContent.includes(c._t('gs.volumetric_view'))
    && !!row.querySelector('ha-icon[icon="mdi:cube-outline"]');
  out.offByDefault = q('#gs-volumetric-view').checked === false;

  q('[data-section-target=plan]').click(); await t.settled();
  q('#gs-volumetric-view').click();
  await t.settled();
  out.previewDoesNotSwitch = !iso();
  await save();
  out.saveSwitchesAtOnce = await waitFor(() => iso());
  out.storedAsTrue = c._serverCfg.settings.volumetric_view === true;
  out.generalUpdateReachesToolbar = await waitFor(() => toolbar()?.getAttribute('aria-pressed') === 'true'
    && !toolbar().disabled);

  // Every space follows the one setting.
  await t.switchSpace('garden');
  out.otherSpaceIso = await waitFor(() => iso());
  await t.switchSpace('f1');
  out.backSpaceIso = await waitFor(() => iso());

  // Editors are Flat, View returns to 2.5D.
  await t.setMode('plan');
  out.editorFlat = await waitFor(() => !iso());
  await t.setMode('view');
  out.viewIsoAgain = await waitFor(() => iso());

  // The kiosk reads the same installation setting. The fixture does not keep
  // writes, so the saved config is published as the server's state first.
  await t.setServerConfig((cfg) => cfg);
  const kiosk = document.createElement('houseplan-card');
  kiosk.setConfig({ type: 'custom:houseplan-card', kiosk: true, cycle: 0 });
  kiosk.hass = c.hass;
  kiosk.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:700px;z-index:99';
  document.body.appendChild(kiosk);
  out.kioskIso = await waitFor(() => !!kiosk.renderRoot?.querySelector('.stage')
    && iso(kiosk.renderRoot), 10000);
  out.kioskDoesNotOfferToolbarToggle = !kiosk.renderRoot.querySelector('[data-hp="view-3d"]');
  kiosk.remove();

  // Reset turns it off; saving returns Flat without a reload.
  await openSettings();
  out.dialogShowsOn = q('#gs-volumetric-view').checked === true;
  [...dlg().querySelectorAll('.dialog-action-footer .btn')]
    .find((b) => b.textContent.trim() === c._t('gs.reset')).click();
  await t.settled();
  out.resetUnchecks = q('#gs-volumetric-view').checked === false;
  await save();
  out.resetSavesFlat = await waitFor(() => !iso());
  out.falseNotStored = !('volumetric_view' in (c._serverCfg.settings || {}));

  // Fixed card View retains its own projection even with a different default.
  const inherited = {...c._config};
  c.setConfig({...inherited, view: 'iso'});
  out.fixedCardViewKeepsItsProjection = await waitFor(() => iso() && !toolbar());
  c.setConfig(inherited);
  await waitFor(() => !iso() && toolbar() && !toolbar().disabled);

  // The actual write path must roll the toolbar back after a failed save.
  const hass = c.hass;
  let refused = false;
  c.hass = {...hass, callWS: request => {
    if (request.type === 'houseplan/config/set') {
      refused = true;
      return Promise.reject(Error('Fixture refused 3D preference'));
    }
    return hass.callWS(request);
  }};
  toolbar().click();
  out.refusedToolbarWriteRestoresFlat = await waitFor(() => refused && !toolbar().disabled
    && toolbar().getAttribute('aria-pressed') === 'false' && !iso());
  c.hass = hass;

  toolbar().click();
  out.toolbarWritesGlobalOn = await waitFor(() => iso() && !toolbar().disabled);
  await openSettings();
  out.toolbarUpdateReachesGeneral = q('#gs-volumetric-view').checked;

  return out;
});
checkAll(res);
await finish(browser, res);
