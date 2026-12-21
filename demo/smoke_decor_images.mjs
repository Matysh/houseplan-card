/**
 * #51 targeted browser proof for the custom-image projection and editor flow.
 * Backend upload/parser/storage security is covered by tests_backend; this
 * smoke uses deterministic in-memory raster data so it never depends on a
 * writable demo server or leaves user files behind.
 *
 * С #433 сюда входит и путь загрузки: последний блок проходит настоящие
 * `uploadFromInput` → `upload` → `delete`, подменяя только транспорт
 * (`fetchWithAuth` и одну ветку `callWS`). До этого смок подменял `callWS`
 * целиком и до этих методов не доходил — именно поэтому #427 (гасли обе
 * кнопки диалога для файла тяжелее 2 МиБ) прожил четыре круга ревью.
 * Детерминированная часть того же контракта — `test/decor-image-upload.test.mjs`.
 */
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 900, height: 760 });
const result = await page.evaluate(async () => {
  const c = window.__card;
  const root = () => c.shadowRoot || c.renderRoot;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const settle = async () => {
    c.requestUpdate();
    await c.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  };
  const stage = () => root().querySelector('.stage');
  const point = (x, y) => {
    const rect = stage().getBoundingClientRect();
    const view = c._viewOr(c._baseVb());
    return {
      clientX: rect.left + ((x - view.x) / view.w) * rect.width,
      clientY: rect.top + ((y - view.y) / view.h) * rect.height,
    };
  };
  const pointer = (type, x, y, extra = {}) => {
    const screen = point(x, y);
    stage().dispatchEvent(new PointerEvent(type, {
      bubbles: true, composed: true, cancelable: true, isPrimary: true,
      pointerId: 510, pointerType: 'mouse', button: 0, ...screen, ...extra,
    }));
  };

  const sp = c._serverCfg.spaces.find(space => space.id === c._space);
  sp.coordinate_version = 1;
  sp.cell_cm = 1;
  c._cfgEpoch++;
  const saved = {
    decor: JSON.parse(JSON.stringify(sp.decor || [])),
    settings: JSON.parse(JSON.stringify(sp.settings || {})),
    assets: c._decorAssets,
    catalog: c._decorAssetCatalog,
    capability: c._haDecorAssetsApi,
    hass: c.hass,
  };
  const id = '5'.repeat(64);
  const url = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 1"%3E%3Cpath fill="%23f80" d="M0 0h2v1H0z"/%3E%3C/svg%3E';
  const rawUrl = `/api/houseplan/content/assets/_/${id}.svg`;
  const asset = {
    asset_id: id, name: 'orange.svg', mime: 'image/svg+xml',
    width: 200, height: 100, bytes: 100, url: rawUrl, used_by: [],
  };
  const id2 = '6'.repeat(64);
  const url2 = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 2"%3E%3Cpath fill="%2308f" d="M0 0h1v2H0z"/%3E%3C/svg%3E';
  const rawUrl2 = `/api/houseplan/content/assets/_/${id2}.svg`;
  const asset2 = {
    asset_id: id2, name: 'blue.svg', mime: 'image/svg+xml',
    width: 100, height: 200, bytes: 100, url: rawUrl2, used_by: [],
  };

  let availableAssets = [asset, asset2];
  const originalCallWS = c.hass.callWS.bind(c.hass);
  c.hass = { ...c.hass, callWS: async (message) => {
    if (message.type === 'houseplan/config/get') {
      return { ...(await originalCallWS(message)), decor_assets_api: 1 };
    }
    if (message.type === 'houseplan/assets/list') return { assets: [asset, asset2] };
    if (message.type === 'houseplan/assets/resolve') {
      const assets = availableAssets.filter(row => message.asset_ids.includes(row.asset_id));
      return { assets, missing: message.asset_ids.filter(id => !assets.some(row => row.asset_id === id)) };
    }
    if (message.type === 'houseplan/content/sign') return { urls: Object.fromEntries(
      message.paths.map((path) => [path, path === rawUrl ? url : path === rawUrl2 ? url2 : path]),
    ) };
    return originalCallWS(message);
  } };

  c._haDecorAssetsApi = null;
  c._decorAssets = new Map();
  c._decorAssetCatalog = [asset];
  sp.decor = [];
  sp.settings = { ...(sp.settings || {}), hide_decor: false };
  await window.__hpTest.setMode('decor');
  await settle();
  const capabilityFailsClosed = !root().querySelector('[data-editor-palette="image"]');
  c._haDecorAssetsApi = 1;
  await settle();

  const imageTool = root().querySelector('[data-editor-palette="image"]');
  imageTool?.click();
  await settle();
  await sleep(60);
  await settle();
  const palette = root().querySelector('.imagepalette');
  const item = palette?.querySelector('.imageasset .furnitem');
  item?.click();
  await settle();
  pointer('pointermove', 300, 300);
  await settle();
  const preview = root().querySelector('.decor-image-placement-preview');
  const previewExists = !!preview;
  const previewUsesAsset = preview?.getAttribute('href') === url;
  const previewIsInert = !!preview && getComputedStyle(preview).pointerEvents === 'none';
  const beforePlace = sp.decor.length;
  pointer('pointerdown', 300, 300);
  pointer('pointerup', 300, 300);
  await settle();
  const image = sp.decor.find((shape) => shape.kind === 'image');
  const rendered = image
    ? root().querySelector(`.decorlayer [data-id="${image.id}"][data-kind="image"]`) : null;
  const near = (left, right, tolerance = 1e-6) => Math.abs(left - right) <= tolerance;
  const unitsPerCm = 1000 / 240;

  const out = {
    capabilityFailsClosed,
    oneImageTool: root().querySelectorAll('[data-editor-palette="image"]').length === 1,
    paletteIsNamedDialog: palette?.getAttribute('role') === 'dialog'
      && !!palette?.getAttribute('aria-label'),
    reusableFileIsListed: item?.textContent?.includes('orange.svg') === true,
    reusableFileWasResolvedForPainting: c._decorAssets.get(id)?.url === rawUrl,
    hoverPreviewExists: previewExists,
    hoverPreviewUsesAsset: previewUsesAsset,
    hoverPreviewIsInert: previewIsInert,
    hoverPreviewIsExactAndInert: previewExists && previewUsesAsset && previewIsInert,
    oneShotPlacement: sp.decor.length === beforePlace + 1
      && c._decorTool === 'select' && c._decorImagePalette === null,
    initialPhysicalSize: !!image
      && near(image.w * 1000, 100 * unitsPerCm)
      && near(image.h * 1000, 50 * unitsPerCm),
    fullViewProjection: rendered?.tagName?.toLowerCase() === 'image'
      && rendered.getAttribute('href') === url,
  };

  // A point near a wall may use ordinary decor/room snap, but the object stays
  // centred on that point and is never offset/rotated parallel like furniture.
  c._decorTool = 'image';
  c._decorImagePalette = asset;
  const expectedImagePoint = c._editorRuntime._decorSnap([300, 150]);
  c._editorRuntime._decorImagePlace([300, 150]);
  await settle();
  const nearWall = sp.decor.filter((shape) => shape.kind === 'image').at(-1);
  const nearWallCenterY = nearWall ? (nearWall.y + nearWall.h / 2) * 1000 : NaN;
  out.nearWallImageWasPlaced = !!nearWall;
  out.nearWallKeepsAngle = nearWall?.angle === undefined;
  out.nearWallKeepsClickedCentre = near(nearWallCenterY, expectedImagePoint[1], 1e-3);
  out.noFurnitureWallMagnet = out.nearWallImageWasPlaced && out.nearWallKeepsAngle
    && out.nearWallKeepsClickedCentre;

  const countBeforeTouch = sp.decor.length;
  c._decorTool = 'image';
  c._decorImagePalette = asset;
  pointer('pointerdown', 360, 360, { pointerType: 'touch', pointerId: 511 });
  pointer('pointercancel', 360, 360, { pointerType: 'touch', pointerId: 511 });
  await settle();
  out.cancelledTouchDoesNotPlace = sp.decor.length === countBeforeTouch
    && c._furnTouchPending === null;

  let committedPointerType = '';
  const originalImagePlace = c._editorRuntime._decorImagePlace;
  c._editorRuntime._decorImagePlace = (_raw, pointerType) => { committedPointerType = pointerType; };
  c._decorTool = 'image';
  c._decorImagePalette = asset;
  pointer('pointerdown', 360, 360, { pointerType: 'touch', pointerId: 512 });
  pointer('pointerup', 360, 360, { pointerType: 'touch', pointerId: 512 });
  await settle();
  c._editorRuntime._decorImagePlace = originalImagePlace;
  out.touchCommitUsesTouchSnapTolerance = committedPointerType === 'touch';

  c._decorTool = 'select';
  const imageBeforeReplace = { ...sp.decor.find((shape) => shape.id === image.id) };
  c._editorRuntime._openDecorProperties(imageBeforeReplace);
  await settle();
  const replaceInputExists = !!root().querySelector('.imagepropertypreview + .imageupload input[type="file"]');
  const d = c._decorShapeDialog;
  c._decorShapeDialog = {
    ...d, assetId: id2, opacity: 0.4, angle: '45', sizeWField: `-${d.sizeWField}`,
  };
  c._editorRuntime._decorSaveShape();
  await settle();
  const replaced = sp.decor.find((shape) => shape.id === image.id);
  const replacedNode = root().querySelector(`.decorlayer image[data-id="${image.id}"]`);
  out.propertiesOfferNewUpload = replaceInputExists;
  out.replacePreservesGeometryAndChangesOnlySelectedRef = !!replaced
    && replaced.asset_id === id2
    && near(replaced.x + replaced.w / 2, imageBeforeReplace.x + imageBeforeReplace.w / 2)
    && near(replaced.y + replaced.h / 2, imageBeforeReplace.y + imageBeforeReplace.h / 2)
    && near(replaced.w, imageBeforeReplace.w) && near(replaced.h, imageBeforeReplace.h)
    && nearWall?.asset_id === id;
  out.propertiesProjectOpacityRotationAndFlip = replacedNode?.getAttribute('href') === url2
    && Number(replacedNode.getAttribute('opacity')) === 0.4
    && replacedNode.getAttribute('transform')?.includes('rotate(45)')
    && replacedNode.getAttribute('transform')?.includes('scale(-1 1)');

  await window.__hpTest.waitForWrites();
  c._decorTool = 'select';
  availableAssets = [];
  c._decorAssets = new Map();
  await settle();
  const missing = root().querySelector(`.decorlayer .dimage-missing[data-id="${image.id}"]`);
  out.missingIsRepairableOnlyInEditor = !!missing
    && /image unavailable|изображение недоступно/i.test(missing.textContent || '');
  await window.__hpTest.setMode('view');
  await settle();
  out.missingFailsDarkInView = !root().querySelector(
    `.decorlayer [data-id="${image.id}"]`,
  );

  availableAssets = [asset, asset2];
  c._decorAssets = new Map([[id, asset], [id2, asset2]]);
  c._cfgEpoch++;
  await settle();
  out.visibleImagesReturnAfterRestoringAssets = !!root().querySelector('.decorlayer image[data-kind="image"]');
  const setHideDecor = hide_decor => window.__hpTest.setServerConfig(cfg => {
    const currentSpace = cfg.spaces.find(space => space.id === c._space);
    currentSpace.settings = { ...currentSpace.settings, hide_decor };
  });
  await setHideDecor(true);
  out.hideDecorHidesImages = !root().querySelector('.decorlayer image[data-kind="image"]');
  await setHideDecor(false);
  // Config delivery and signed image URLs settle separately.
  const projectedImage = () => root().querySelector(`.decorlayer image[data-id="${image.id}"]`);
  const restoreDeadline = Date.now() + 5000;
  while (projectedImage()?.getAttribute('href') !== url2 && Date.now() < restoreDeadline) await sleep(50);
  out.showDecorRestoresImages = projectedImage()?.getAttribute('href') === url2;

  // ── #433: настоящий uploadFromInput, а не подмена callWS ──────────────────
  // Шапка этого файла честно признавалась, что путь загрузки не проверяется
  // ничем: смок подменял `callWS` и до `uploadFromInput`/`upload`/`delete` не
  // доходил. Цена — #427, четыре круга ревью. Здесь подменяется только
  // транспорт (`fetchWithAuth`), а весь путь от change-события до каталога
  // проходит продуктовый код собранного бандла.
  const id3 = '7'.repeat(64);
  const rawUrl3 = `/api/houseplan/content/assets/_/${id3}.png`;
  const asset3 = {
    asset_id: id3, name: 'small.png', mime: 'image/png',
    width: 100, height: 100, bytes: 33, url: rawUrl3, used_by: [],
  };
  // PNG до конца IHDR: на проходном пути ничего не декодирует ни карточка, ни
  // браузер — заголовок читает probeBackdrop, байты уходят как есть.
  const pngHead = new Uint8Array(33);
  pngHead.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  pngHead.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  new DataView(pngHead.buffer).setUint32(16, 100);
  new DataView(pngHead.buffer).setUint32(20, 100);
  pngHead[24] = 8; pngHead[25] = 2;
  const uploads = [];
  const toasts = [];
  const realToast = c._showToast.bind(c);
  const realConfirm = c._confirmDanger.bind(c);
  c._showToast = (text) => { toasts.push(text); };
  c.hass = { ...c.hass, fetchWithAuth: async (url, init) => {
    uploads.push({ url, method: init?.method, name: init?.body?.get('file')?.name });
    return { ok: true, json: async () => ({ asset: asset3 }) };
  } };
  c._decorAssetCatalog = [asset];
  c._decorImagePalette = null;
  await c._editorRuntime._decorImageUpload({
    target: { files: [new File([pngHead], 'small.png', { type: 'image/png' })], value: 'x' },
  });
  await settle();
  out.uploadPassesThroughRealInputHandler = uploads.length === 1
    && uploads[0].url === '/api/houseplan/assets/upload'
    && uploads[0].method === 'POST'
    && uploads[0].name === 'small.png'
    && !c._backdropGuard;
  out.uploadedAssetArmsPaletteAndCatalog = c._decorAssetCatalog[0]?.asset_id === id3
    && c._decorAssets.get(id3)?.url === rawUrl3
    && c._decorImagePalette?.asset_id === id3
    && c._decorAssetBusy === false;

  // Неподдерживаемый формат: тост и ни одного запроса.
  toasts.length = 0;
  await c._editorRuntime._decorImageUpload({
    target: { files: [new File([pngHead], 'plan.gif', { type: 'image/gif' })], value: 'x' },
  });
  out.rejectedFormatNeverReachesTransport = uploads.length === 1
    && toasts.length === 1 && toasts[0] === c._t('toast.plan_formats');

  // Удаление: подтверждение спрашивается, WS уходит, каталог редеет.
  const deletes = [];
  const beforeDelete = c.hass.callWS;
  c.hass = { ...c.hass, callWS: async (message) => {
    if (message.type === 'houseplan/assets/delete') { deletes.push(message.asset_id); return {}; }
    return beforeDelete(message);
  } };
  let confirmAsked = 0;
  c._confirmDanger = async () => { confirmAsked++; return true; };
  await c._editorRuntime._decorImageDelete(asset3);
  await settle();
  out.deleteAsksConfirmationAndPrunesCatalog = confirmAsked === 1
    && deletes.length === 1 && deletes[0] === id3
    && !c._decorAssetCatalog.some((row) => row.asset_id === id3)
    && !c._decorAssets.has(id3)
    && c._decorImagePalette === null;
  c._showToast = realToast;
  c._confirmDanger = realConfirm;
  c._decorAssets = new Map([[id, asset], [id2, asset2]]);
  c._decorAssetCatalog = [asset, asset2];
  await settle();

  await customElements.whenDefined('houseplan-space-card');
  const config = JSON.parse(JSON.stringify(c._serverCfg));
  let staticResolveCalls = 0;
  const staticHass = { ...c.hass, callWS: async (message) => {
    if (message.type === 'houseplan/config/get') return {
      config, rev: 1, decor_assets_api: 1, virtual_lights: { rev: 0, config_rev: 1, off: [] },
    };
    if (message.type === 'houseplan/layout/get') return { layout: {}, rev: 1 };
    if (message.type === 'houseplan/assets/resolve') {
      staticResolveCalls++;
      return { assets: [asset, asset2], missing: [] };
    }
    if (message.type === 'houseplan/content/sign') return { urls: Object.fromEntries(
      message.paths.map((path) => [path, path === rawUrl ? url : path === rawUrl2 ? url2 : path]),
    ) };
    return { ok: true };
  } };
  const host = document.createElement('div');
  document.body.append(host);
  const staticCard = document.createElement('houseplan-space-card');
  staticCard.setConfig({ type: 'custom:houseplan-space-card', space: c._space, show_button: false });
  staticCard.hass = staticHass;
  host.append(staticCard);
  const deadline = Date.now() + 5000;
  while (!staticCard.renderRoot?.querySelector('.decorlayer image.dimage')
      && Date.now() < deadline) await sleep(50);
  const staticImage = staticCard.renderRoot?.querySelector('.decorlayer image.dimage');
  const staticSvg = staticCard.renderRoot?.querySelector('.hp-static-stage svg');
  const viewBox = staticSvg?.viewBox?.baseVal;
  const x = Number(staticImage?.getAttribute('x'));
  const y = Number(staticImage?.getAttribute('y'));
  const w = Number(staticImage?.getAttribute('width'));
  const h = Number(staticImage?.getAttribute('height'));
  out.staticCardParity = staticImage?.getAttribute('href') === url2
    && Number(staticImage?.getAttribute('opacity')) === 0.4
    && staticImage?.getAttribute('transform')?.includes('rotate(45)')
    && staticImage?.getAttribute('transform')?.includes('scale(-1 1)');
  out.staticFrameContainsImage = !!viewBox
    && viewBox.x <= x && viewBox.y <= y
    && viewBox.x + viewBox.width >= x + w
    && viewBox.y + viewBox.height >= y + h;
  out.staticImageIsInert = !!staticImage
    && getComputedStyle(staticImage).pointerEvents === 'none';
  const resolveCallsAfterFirstLoad = staticResolveCalls;
  await staticCard._load(true);
  out.staticResolveCachesCompleteAssetSet = resolveCallsAfterFirstLoad === 1
    && staticResolveCalls === resolveCallsAfterFirstLoad;
  host.remove();

  sp.decor = saved.decor;
  sp.settings = saved.settings;
  c._decorAssets = saved.assets;
  c._decorAssetCatalog = saved.catalog;
  c._haDecorAssetsApi = saved.capability;
  c.hass = saved.hass;
  c._decorImagePalette = null;
  c._decorTool = 'select';
  c._setMode('view');
  await settle();
  return out;
});

checkAll(result);
await finish(browser, result);
