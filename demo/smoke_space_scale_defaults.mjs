// #1842: fixed centimetres for new/migrated spaces. #239: lossless legacy edits.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 920, height: 820 });

const out = await page.evaluate(async () => {
  const card = window.__card;
  const root = () => card.renderRoot;
  const update = async () => {
    card.requestUpdate();
    await card.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
  };
  const setLocale = async (length, language = 'en') => {
    card.hass = {
      ...card.hass,
      language,
      locale: { ...(card.hass.locale || {}), language },
      config: {
        ...(card.hass.config || {}),
        unit_system: { ...(card.hass.config?.unit_system || {}), length },
      },
    };
    await update();
    // #627: a live language switch holds the previous frame until the lazy
    // editor dictionaries settle (inert + aria-busy).
    for (let i = 0; i < 250 && card.hasAttribute('aria-busy'); i++) await new Promise((r) => setTimeout(r, 20));
    await update();
  };
  const fieldState = () => {
    // #600 §4.2: масштаб — поле с единицей внутри рамки (`hpf-unit`).
    const input = root().querySelector('hp-dialog #space-cell-cm, hp-dialog #onboarding-space-cell-cm');
    const unit = input?.parentElement?.querySelector('span');
    return {
      value: input?.value,
      min: input?.getAttribute('min'),
      max: input?.getAttribute('max'),
      unit: unit?.textContent?.trim(),
      canonical: card._spaceDialog?.cellCm,
      touched: card._spaceDialog?.cellCmTouched,
    };
  };
  const automaticScale = () => {
    const dialog = root().querySelector('hp-dialog[data-kind="space"]');
    return !!dialog?.querySelector('input[data-field$="-title"]')
      && !dialog.querySelector('[id$="-cell-cm"], [data-help-key="space.cell_cm.help"]')
      && card._spaceDialog?.cellCm === 1;
  };
  const savedCm = title => card._serverCfg.spaces.some(space =>
    space.title === title && space.coordinate_version === 1 && space.cell_cm === 1);
  const openCreate = async () => {
    card._spaceDialog = null;
    card._openSpaceDialog('create');
    await update();
  };
  const saveCreate = async (title) => {
    card._spaceDialog = { ...card._spaceDialog, title, source: 'draw' };
    await card._saveSpaceDialog();
    await update();
    return savedCm(title);
  };
  const saveImportPair = async (prefix) => {
    card._spaceDialog = null;
    card._importQueue = [`${prefix} A`, `${prefix} B`];
    card._importTotal = 2;
    card._openNextImport();
    await update();
    const firstDraft = automaticScale();
    card._spaceDialog = { ...card._spaceDialog, source: 'draw' };
    await card._saveSpaceDialog();
    await update();
    const secondDraft = automaticScale();
    card._spaceDialog = { ...card._spaceDialog, source: 'draw' };
    await card._saveSpaceDialog();
    await update();
    return firstDraft && secondDraft && [`${prefix} A`, `${prefix} B`].every(savedCm);
  };

  await setLocale('km', 'en');
  await openCreate();
  const metricEn = !card._imperial && automaticScale();
  await setLocale('km', 'ru');
  const metricRu = automaticScale();
  await setLocale('km', 'en');
  const metricManualSaved = await saveCreate('Scale metric manual');
  const metricFloors = await saveImportPair('Scale metric floor');

  await setLocale('mi', 'en');
  await openCreate();
  const imperialEn = card._imperial && automaticScale();
  const imperialManualSaved = await saveCreate('Scale imperial manual');
  const imperialFloors = await saveImportPair('Scale imperial floor');

  const migrated = card._serverCfg.spaces.find(space => space.title === 'Scale metric manual');
  card._openSpaceDialog('edit', migrated.id);
  await update();
  const migratedEdit = automaticScale();
  card._spaceDialog = { ...card._spaceDialog, title: 'Renamed in imperial' };
  await card._saveSpaceDialog();
  await update();
  const migratedSaved = savedCm('Renamed in imperial');

  const exact = 3.141592653589793;
  card._serverCfg.spaces.push(
    { id: 'scale-existing-five', title: 'Existing five', plan_url: null, view_box: [0, 0, 1, 1], rooms: [], cell_cm: 5 },
    { id: 'scale-existing-fraction', title: 'Existing fraction', plan_url: null, view_box: [0, 0, 1, 1], rooms: [], cell_cm: exact },
    { id: 'scale-existing-missing', title: 'Existing missing', plan_url: null, view_box: [0, 0, 1, 1], rooms: [] },
  );

  const editAndSave = async (id, languageRerender = false) => {
    card._openSpaceDialog('edit', id);
    await update();
    const opened = fieldState();
    const canonicalBefore = card._spaceDialog.cellCm;
    if (languageRerender) {
      await setLocale('mi', 'ru');
      await setLocale('mi', 'en');
    }
    const canonicalAfterLanguage = card._spaceDialog.cellCm;
    await card._saveSpaceDialog();
    await update();
    return {
      opened,
      canonicalStableAcrossLanguage: canonicalAfterLanguage === canonicalBefore,
      saved: card._serverCfg.spaces.find((space) => space.id === id)?.cell_cm,
    };
  };
  const existingFive = await editAndSave('scale-existing-five');
  const existingFraction = await editAndSave('scale-existing-fraction', true);
  const existingMissing = await editAndSave('scale-existing-missing');

  card._openSpaceDialog('edit', 'scale-existing-five');
  await update();
  const input = root().querySelector('hp-dialog #space-cell-cm');
  input.value = '2';
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await update();
  const imperialInput = fieldState();

  return {
    metricAutomaticAcrossLanguages: metricEn && metricRu,
    metricManualCreateStoresOneCm: metricManualSaved,
    metricFloorImportUsesOneCm: metricFloors,
    imperialAutomatic: imperialEn,
    imperialManualCreateStoresOneCm: imperialManualSaved,
    imperialFloorImportUsesOneCm: imperialFloors,
    migratedEditKeepsOneCm: migratedEdit && migratedSaved,
    legacyImperialField: existingFive.opened.min === '0.03937'
      && existingFive.opened.max === '393.700787' && existingFive.opened.unit === 'in per cell',
    imperialInputConvertsToCanonicalCm: imperialInput.value === '2'
      && imperialInput.canonical === 5.08 && imperialInput.touched === true,
    existingFiveUntouchedIsLossless: existingFive.opened.value === '1.968504'
      && existingFive.opened.touched === false && existingFive.saved === 5,
    existingFractionUntouchedIsLossless: existingFraction.opened.value === '1.236848'
      && existingFraction.opened.touched === false
      && existingFraction.canonicalStableAcrossLanguage && existingFraction.saved === exact,
    missingCellUsesLegacyFiveAndMaterializesFive: existingMissing.opened.canonical === 5
      && existingMissing.opened.value === '1.968504' && existingMissing.saved === 5,
  };
});

checkAll(out);
await finish(browser, out);
