// #301: contacts and locks in the real opening dialog are searchable by both
// friendly name and entity_id without losing the resolver's priority order.
import { launch, checkAll, finish } from './serve.mjs';
import { currentGraphFixture } from '../test/helpers/graph-fixture.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';

const {config:fixture} = await currentCoordinateFixture({config:currentGraphFixture({
  model_version: 10, settings: {}, markers: [], spaces: [{
    id: 'f1', title: 'Opening actions', cell_cm: 5, view_box: [0, 0, 1, .8],
    // This witness is about hinge history, not decimal projection: .125 and
    // .125 * 5 are exact on both sides of the physical-coordinate boundary.
    rooms: [{ id: 'room', name: 'Room', poly: [[.1,.125],[.65,.125],[.65,.6],[.1,.6]] }],
    openings: [{ id: 'hp301-door', type: 'door', x: .22, y: .125, angle: 0, length: .09 }],
    wall_segments: [
      { id: 'top', a: [.1,.125], b: [.65,.125], cm: 15 },
      { id: 'right', a: [.65,.125], b: [.65,.6], cm: 15 },
      { id: 'bottom', a: [.65,.6], b: [.1,.6], cm: 15 },
      { id: 'left', a: [.1,.6], b: [.1,.125], cm: 15 },
    ],
  }],
})});

const { page, browser } = await launch();
const out = await page.evaluate(async (fixture) => {
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  const settle = async () => {
    c.requestUpdate();
    await c.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
  };
  const search = async (kind, query) => {
    const input = sr().querySelector(`[data-hp="field"][data-field="opening-${kind}-entity-filter"]`);
    input.value = query;
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await settle();
  };
  const picker = kind => sr().querySelector('[data-hp="field"][data-field="opening-' + kind + '-entity"]');
  const panel = kind => picker(kind)?.closest('.hpf-picker').querySelector('.hpf-panel');
  const rows = kind => [...panel(kind).querySelectorAll('[role="option"]:not([data-value=""])')];
  const shownPickers = () => ['contact', 'lock'].filter(kind => !!picker(kind)).length;
  const typeSelect = () => sr().querySelector('select[data-field="optype"]');
  const chooseType = async value => {
    const control = typeSelect().closest('hp-settings-select');
    await control.updateComplete;
    control.shadowRoot.querySelector('[data-hp="select-trigger"]').click();
    await control.updateComplete;
    control.shadowRoot.querySelector(`[data-hp="select-option"][data-id="${value}"]`).click();
    await settle();
    await control.updateComplete;
  };

  c.hass = {
    ...c.hass,
    states: {
      ...c.hass.states,
      'binary_sensor.hp301_z_door': {
        entity_id: 'binary_sensor.hp301_z_door', state: 'off',
        attributes: { friendly_name: 'Prioritycheck Z door', device_class: 'door' },
      },
      'binary_sensor.hp301_a_motion': {
        entity_id: 'binary_sensor.hp301_a_motion', state: 'off',
        attributes: { friendly_name: 'Prioritycheck A motion', device_class: 'motion' },
      },
      'binary_sensor.hp301_window': {
        entity_id: 'binary_sensor.hp301_window', state: 'off',
        attributes: { friendly_name: 'Salon Contact', device_class: 'window' },
      },
      'lock.hp301_front': {
        entity_id: 'lock.hp301_front', state: 'locked',
        attributes: { friendly_name: 'HP301 Front Lock' },
      },
    },
  };
  await window.__hpTest.setServerConfig(fixture);
  await window.__hpTest.switchSpace('f1');
  await window.__hpTest.setMode('plan');
  await settle();
  const opening = c._openingsR.find((item) => item.type === 'door');
  if (!opening) return { realDoorFixtureExists: false };
  const menu = () => sr().querySelector('[data-hp="opening-context-menu"]');
  const openMenu = async () => {
    const matrix = sr().querySelector('svg.plan-svg > g').getScreenCTM();
    const point = new DOMPoint(opening.rx, opening.ry).matrixTransform(matrix);
    c._stageEl.dispatchEvent(new MouseEvent('contextmenu', {
      clientX: point.x, clientY: point.y, button: 2, bubbles: true, composed: true, cancelable: true,
    }));
    await settle();
  };
  const storedOpening = () => c._curSpaceCfg.openings.find(row => row.id === opening.id);
  const normalize = value => value !== null && typeof value === 'object'
    ? Array.isArray(value) ? value.map(normalize) : Object.fromEntries(
      Object.keys(value).sort().map(key => [key, normalize(value[key])]))
    : value;
  const sameOpening = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
  await openMenu();
  const doorMenuOrder = [...(menu()?.querySelectorAll('[role="menuitem"]') ?? [])]
    .map(item => item.dataset.action).join(',');
  const initial = structuredClone(storedOpening());
  menu()?.querySelector('[data-action="opening-swap-hinges"]')?.click();
  await settle();
  const withHinges = { ...storedOpening() };
  const hingeWasReversed = withHinges.flip_h === true && !c._openingDialog;
  delete withHinges.flip_h;
  const hingeKeepsOtherFields = sameOpening(withHinges, initial);
  await c._editorRuntime._whenLiveEditorSettled();
  await settle();
  const canonicalWithHinges = { ...storedOpening() };
  const undo = sr().querySelector('[data-action="geometry-undo"]:not([disabled])');
  undo?.click();
  await c._editorRuntime._whenLiveEditorSettled();
  await window.__hpTest.waitForWrites();
  await settle();
  const undone = structuredClone(storedOpening());
  const hingeUndoWorks = !!undo && sameOpening(undone, initial);
  const redo = sr().querySelector('[data-action="geometry-redo"]:not([disabled])');
  redo?.click();
  await c._editorRuntime._whenLiveEditorSettled();
  await window.__hpTest.waitForWrites();
  await settle();
  const hingeRedoWorks = !!redo && sameOpening(storedOpening(), canonicalWithHinges);
  const hingeEvidence = { initial, withHinges, canonicalWithHinges, undoAllowed: !!undo, undone,
    redoAllowed: !!redo, redo: structuredClone(storedOpening()) };
  await openMenu();
  menu()?.querySelector('[data-action="opening-settings"]')?.click();
  await settle();

  const result = {
    // A door and its carrier are not two independent hit targets (#1924).
    menuOpeningOrder: doorMenuOrder === 'opening-settings,opening-swap-hinges,opening-change-side,opening-delete',
    hingeWasReversed, hingeKeepsOtherFields, hingeUndoWorks, hingeRedoWorks,
    menuOpensExistingDialog: c._openingDialog?.id === opening.id,
    realDoorFixtureExists: true,
    bothPickersShown: shownPickers() === 2,
    panelsInitiallyClosed: !panel('contact') && !panel('lock'),
    noUnrelatedLedFields: !sr().querySelector('hp-dialog[data-kind="opening"] [data-field^="led-"]'),
    openingLengthShowsCentimeters: sr().querySelector('[data-hp="field"][data-field="opening-length"]')?.value === '108',
    typeOptionsHaveIdentity: [...typeSelect().options].map(option => option.value).join(',') === 'window,door,passage,gate',
    typeUsesSharedSelect: !!typeSelect().closest('hp-settings-select') && !sr().querySelector('input[type="radio"][name="optype"]'),
    typeInitiallyReflectsOpening: typeSelect().value === 'door',
  };
  if (!hingeKeepsOtherFields || !hingeUndoWorks || !hingeRedoWorks)
    window.__openingHingeEvidence = hingeEvidence;

  const originalLength = c._openingDialog.lengthCm;
  for (const type of ['window', 'passage', 'gate', 'door']) {
    c._openingDialog = { ...c._openingDialog, contactOpen: true, lockOpen: true, flipH: true };
    await settle();
    await chooseType(type);
    const picker = typeSelect().closest('hp-settings-select');
    result[`${type}SelectedThroughSharedMenu`] = c._openingDialog.type === type && typeSelect().value === type
      && picker.shadowRoot.querySelector('[data-hp="select-trigger"]').textContent.includes(c._t(`opening.${type}`));
    result[`${type}PreservesExistingLength`] = c._openingDialog.lengthCm === originalLength;
    result[`${type}ClosesBindingPickers`] = !c._openingDialog.contactOpen && !c._openingDialog.lockOpen;
    result[`${type}ShowsExpectedFields`] = shownPickers()
      === (type === 'passage' || type === 'window' ? 0 : 2)
      && (type !== 'window' || sr().querySelectorAll('[data-action="opening-leaf-edit"]').length === 2);
    if (type === 'gate') result.gateResetsHinge = c._openingDialog.flipH === false;
  }

  picker('contact').click();
  await settle();
  result.openDoesNotForceFocus = !panel('contact').querySelector('input').matches(':focus');
  await search('contact', 'prioritycheck');
  const ordered = rows('contact');
  result.contactOrderPreserved = ordered.length === 2
    && ordered[0].dataset.value === 'binary_sensor.hp301_z_door'
    && ordered[1].dataset.value === 'binary_sensor.hp301_a_motion';
  result.rowsExplainEntityId = ordered.every((row) =>
    row.querySelector('small')?.textContent === row.dataset.value);

  await search('contact', 'binary_sensor.hp301_window');
  const byId = rows('contact');
  result.searchByEntityId = byId.length === 1
    && byId[0].querySelector('span')?.textContent === 'Salon Contact';
  byId[0].click();
  await settle();
  result.contactSelectedAndClosed = c._openingDialog.contact === 'binary_sensor.hp301_window'
    && !panel('contact');
  result.closedButtonExplainsEntityId = picker('contact').querySelector('.hpf-pick-ref')
    ?.textContent === 'binary_sensor.hp301_window';
  for (const [field, key] of [['opening-contact-invert', 'invert'], ['opening-flip-horizontal', 'flipH'], ['opening-flip-vertical', 'flipV']]) {
    const selector = `[data-hp="field"][data-field="${field}"]`;
    const before = c._openingDialog[key];
    sr().querySelector(selector).click(); await settle();
    result[`${field}Binding`] = c._openingDialog[key] !== before;
    sr().querySelector(selector).click(); await settle();
    result[`${field}Restored`] = c._openingDialog[key] === before;
  }

  picker('contact').click();
  await settle();
  await search('contact', 'no such hp301 entity');
  result.noMatchesExplained = rows('contact').length === 0 && !!panel('contact').querySelector('.hpf-hint');
  await search('contact', '');
  const firstChoice = panel('contact').querySelector('[role="option"]');
  result.emptyBindingFirst = firstChoice?.dataset.value === '';
  firstChoice?.click();
  await settle();
  result.noneClearsContact = c._openingDialog.contact === ''
    && !panel('contact');

  picker('contact').click();
  await settle();
  await search('contact', 'hp301_window');
  rows('contact')[0].click();
  await settle();
  picker('lock').click();
  await settle();
  await search('lock', 'front lock');
  const lockRows = rows('lock');
  result.lockSearchWorks = lockRows.length === 1
    && lockRows[0].dataset.value === 'lock.hp301_front';
  lockRows[0].click();
  await settle();
  result.lockSelectedAndClosed = c._openingDialog.lock === 'lock.hp301_front'
    && !panel('lock');

  sr().querySelector('.dialog-action-commit .btn.on').click();
  await settle();
  const saved = c._curSpaceCfg.openings.find((item) => item.id === opening.id);
  result.savedSameFields = saved?.contact === 'binary_sensor.hp301_window'
    && saved?.lock === 'lock.hp301_front';
  result.bindingSavePreservesStoredLength = saved?.length === initial.length;
  result.dialogClosedAfterSave = !c._openingDialog;

  c._editOpening(c._openingsR.find((item) => item.id === opening.id));
  c._openingDialog = { ...c._openingDialog, type: 'passage' };
  await settle();
  result.passageStillHasNoBindingPickers = shownPickers() === 0;

  // New openings keep the established defaults; existing ones above retain their width.
  c._openingDialog = { ...c._openingDialog, id: undefined, lengthCm: 135 };
  await settle();
  for (const [type, length] of [['window', 120], ['door', 90], ['passage', 90], ['gate', 300]]) {
    await chooseType(type);
    result[`${type}NewOpeningDefault`] = c._openingDialog.lengthCm === length
      && sr().querySelector('[data-field="opening-length"]').value === String(length);
  }
  c._openingDialog = null;
  return result;
}, fixture);

if (!out.hingeKeepsOtherFields || !out.hingeUndoWorks || !out.hingeRedoWorks)
  console.log('Hinge evidence', JSON.stringify(await page.evaluate(() => window.__openingHingeEvidence)));
await finish(browser, checkAll(out));
