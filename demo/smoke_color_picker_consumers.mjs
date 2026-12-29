import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 390, height: 1000 });

const result = await page.evaluate(async () => {
  const out = {};
  const card = window.__card;
  const root = () => card.shadowRoot || card.renderRoot;
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const change = (picker, detail) => picker.dispatchEvent(new CustomEvent(
    'hp-color-opacity-change', { detail, bubbles: true, composed: true },
  ));
  const pickerByLabel = (dialog, label) => [...dialog.querySelectorAll('hp-color-opacity')]
    .find((picker) => picker.label === label);
  const nativeColors = () => root().querySelectorAll('input[type="color"]').length;

  card._openSettingsDialog();
  await card.updateComplete;
  let dialog = root().querySelector('hp-dialog[data-kind="settings"]');
  const generalPickers = [...dialog.querySelectorAll('hp-color-opacity')];
  const tempCold = pickerByLabel(dialog, card._t('gs.temp_cold'));
  const tempOk = pickerByLabel(dialog, card._t('gs.temp_ok'));
  // #2036 moved light and background colours to the space; five fills stay here.
  out.generalSettingsUsesFiveUnifiedPickers = generalPickers.length === 5
    && generalPickers.every((picker) => picker.showOpacity)
    && nativeColors() === 0;
  const previousTemp = { ...card._settingsDialog.colors.temp_ok };
  change(tempCold, { color: '#123456', opacity: 0.37 });
  await card.updateComplete;
  out.generalColorAndOpacityStayAtomic = card._settingsDialog.colors.temp_cold.c === '#123456'
    && card._settingsDialog.colors.temp_cold.a === 0.37
    && JSON.stringify(card._settingsDialog.colors.temp_ok) === JSON.stringify(previousTemp);

  dialog.querySelector('[data-section-target="fills"]').click(); await card.updateComplete;
  tempCold.renderRoot.querySelector('.trigger').click();
  await tempCold.updateComplete;
  await frame();
  tempOk.renderRoot.querySelector('.trigger').click();
  await tempOk.updateComplete;
  await frame();
  out.generalPickersAreExclusive = tempCold.renderRoot.querySelector('.trigger')
    ?.getAttribute('aria-expanded') === 'false'
    && tempOk.renderRoot.querySelector('.trigger')?.getAttribute('aria-expanded') === 'true';
  tempOk.renderRoot.querySelector('.trigger').click();
  await tempOk.updateComplete;

  tempCold.renderRoot.querySelector('.trigger').click();
  await tempCold.updateComplete;
  await frame();
  const pickerSurface = tempCold._surface();
  const confirmButton = pickerSurface?.querySelector('.confirm');
  let pickerSurfaceClicks = 0;
  pickerSurface?.addEventListener('click', () => { pickerSurfaceClicks += 1; });
  confirmButton?.dispatchEvent(new MouseEvent('click', {
    bubbles: true, composed: true, cancelable: true,
  }));
  await tempCold.updateComplete;
  await frame();
  out.generalConfirmDoesNotClickThrough = !!pickerSurface && !!confirmButton
    && tempCold.renderRoot.querySelector('.trigger')
    ?.getAttribute('aria-expanded') === 'false'
    && pickerSurfaceClicks === 0;

  card._settingsDialog = null;
  card._setMode('devices');
  card._openMarkerDialog();
  card._markerDialog = { ...card._markerDialog, display: 'icon_ripple', rippleColor: '', rippleSize: 4.5 };
  card.requestUpdate();
  await card.updateComplete;
  dialog = root().querySelector('hp-dialog');
  const ripple = pickerByLabel(dialog, card._t('marker.activity_color'));
  out.rippleUsesColorOnlyPicker = !!ripple && ripple.showOpacity === false
    // Unbound preview: honest ordinary transition-blue, not the old fake swatch.
    && ripple.color === '#0C82F0' && nativeColors() === 0;
  // #600: подпись цвета — подпись поля набора над плашкой (label пикера скрыт,
  // hide-label), подпись размера — подпись своей строки range-line.
  const rippleLabelBox = dialog.querySelector('.ripple-colorrow')?.closest('.hpf-field')
    ?.querySelector('.hpf-label')?.getBoundingClientRect();
  const rippleSizeBox = dialog.querySelector('.ripple-sizerow .hpf-label')?.getBoundingClientRect();
  out.rippleLabelsDoNotOverlapOnMobile = !!rippleLabelBox && !!rippleSizeBox
    && (rippleLabelBox.bottom <= rippleSizeBox.top || rippleLabelBox.right <= rippleSizeBox.left);
  const rippleSize = card._markerDialog.rippleSize;
  change(ripple, { color: '#abcdef', opacity: 0.05 });
  await card.updateComplete;
  out.rippleChangeLeavesSizeAndAlphaModelAlone = card._markerDialog.rippleColor === '#abcdef'
    && card._markerDialog.rippleSize === rippleSize
    && !Object.hasOwn(card._markerDialog, 'rippleOpacity');

  card._markerDialog = null;
  card._setMode('view');
  card._openSpaceDialog('edit', card._space);
  card._spaceDialog = { ...card._spaceDialog, bgMode: 'static', bgColor: null };
  card.requestUpdate();
  await card.updateComplete;
  dialog = root().querySelector('hp-dialog[data-kind="space"]');
  const roomColor = dialog.querySelector('hp-color-opacity[data-field="space-border-color"]');
  let spaceBg = pickerByLabel(dialog, card._t('space.bg_color'));
  out.spaceUsesOpacityAndColorOnlyModes = roomColor?.showOpacity === true
    && spaceBg?.showOpacity === false && nativeColors() === 0;
  change(roomColor, { color: '#fedcba', opacity: 0.63 });
  await card.updateComplete;
  out.roomColorAndOpacityStayAtomic = card._spaceDialog.roomColor === '#fedcba'
    && card._spaceDialog.roomOpacity === 0.63;
  const lightOn = pickerByLabel(dialog, card._t('gs.light_on'));
  const previousLight = { ...card._spaceDialog.lightColors.light_off };
  change(lightOn, { color: '#123456', opacity: 0.37 });
  await card.updateComplete;
  out.spaceLightColorAndOpacityStayAtomic = lightOn.showOpacity === true
    && card._spaceDialog.lightColors.light_on.c === '#123456'
    && card._spaceDialog.lightColors.light_on.a === 0.37
    && JSON.stringify(card._spaceDialog.lightColors.light_off) === JSON.stringify(previousLight);
  const serverSpaceBefore = JSON.stringify(card._serverCfg.spaces.find((space) => space.id === card._space));
  dialog.querySelector('[data-section-target="background"]').click(); await card.updateComplete;
  spaceBg = pickerByLabel(dialog, card._t('space.bg_color'));
  for (let step = 0; step < 2; step += 1) {
    spaceBg.renderRoot.querySelector('.trigger').click();
    await spaceBg.updateComplete;
  }
  out.spaceBackgroundOpenCloseDoesNotMaterialize = card._spaceDialog.bgColor === null;
  change(spaceBg, { color: '#102030', opacity: 0.2 });
  await card.updateComplete;
  const themeButton = [...dialog.querySelectorAll('button')]
    .find((button) => button.textContent.trim() === card._t('gs.bg_default'));
  const explicitSpaceBg = card._spaceDialog.bgColor;
  themeButton?.click();
  await card.updateComplete;
  out.spaceBackgroundResetsToTheme = !!themeButton && card._spaceDialog.bgColor === null;
  card._spaceDialog = null;
  await card.updateComplete;
  out.spaceBackgroundIgnoresAlphaAndCancelPersistsNothing = explicitSpaceBg === '#102030'
    && JSON.stringify(card._serverCfg.spaces.find((space) => space.id === card._space)) === serverSpaceBefore;

  out.noNativeColorInputInAnyMigratedDialog = nativeColors() === 0;
  return out;
});

checkAll(result);
await finish(browser, result);
