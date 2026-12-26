// #369(д)(е): the armed furniture preview follows Shift without mouse motion,
// its window listeners come and go with the palette, and only the primary
// mouse button places objects — a right-click with an armed tool is a no-op.
import { launch, checkAll, finish } from './serve.mjs';
const { page, browser } = await launch();
const out = await page.evaluate(async () => {
  const out = {};
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const stageEl = () => sr().querySelector('.stage');
  const toScreen = (x, y) => {
    const r = stageEl().getBoundingClientRect();
    const v = c._viewOr(c._baseVb());
    return [r.left + ((x - v.x) / v.w) * r.width, r.top + ((y - v.y) / v.h) * r.width * (v.h / v.w) * (r.height / (r.width * (v.h / v.w)))];
  };
  // счётчики слушателей окна
  const addReal = window.addEventListener.bind(window);
  const removeReal = window.removeEventListener.bind(window);
  let shiftAdds = 0; let shiftRemoves = 0;
  const activeShiftListeners=[];
  const capture=opts=>typeof opts==='boolean'?opts:!!opts?.capture;
  window.addEventListener = (type, fn, opts) => {
    if ((type === 'keydown' || type === 'keyup') && !activeShiftListeners.some(r=>r.type===type&&r.fn===fn&&r.capture===capture(opts))) { activeShiftListeners.push({type,fn,capture:capture(opts)}); shiftAdds++; }
    return addReal(type, fn, opts);
  };
  window.removeEventListener = (type, fn, opts) => {
    if (type === 'keydown' || type === 'keyup') { const i=activeShiftListeners.findIndex(r=>r.type===type&&r.fn===fn&&r.capture===capture(opts));if(i>=0){activeShiftListeners.splice(i,1);shiftRemoves++;} }
    return removeReal(type, fn, opts);
  };

  // в декор-режим, инструмент «мебель», выбрать символ
  await window.__hpTest.setMode('decor');
  await window.__hpTest.setTool('furniture');
  const pal = () => sr().querySelector('.furnpalette');
  pal()?.querySelector('.furnitem[data-category="sofa"]')?.click();
  await c.updateComplete;
  pal()?.querySelector('.furnitem[data-symbol="sofa"]')?.click();
  await c.updateComplete;
  out.symbolArmed = !!c._furnPalette;
  out.listenersAttached = shiftAdds >= 2;

  // превью от движения мыши
  const stage = stageEl();
  const rect = stage.getBoundingClientRect();
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.55;
  stage.dispatchEvent(new PointerEvent('pointermove', {
    bubbles: true, composed: true, pointerType: 'mouse', pointerId: 7,
    clientX: cx, clientY: cy,
  }));
  await c.updateComplete;
  out.previewVisible = !!c._furnPreviewInput;
  out.previewStartsSnapped = c._furnPreviewInput?.free === false;

  // (д): Shift БЕЗ движения мыши переводит превью в free и обратно
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
  await c.updateComplete;
  out.shiftDownGoesFree = c._furnPreviewInput?.free === true;
  window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
  await c.updateComplete;
  out.shiftUpBacksToSnap = c._furnPreviewInput?.free === false;

  // (е): правый клик с armed-символом НЕ ставит мебель
  const beforeCount = c._decorList.length;
  stage.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, composed: true, pointerType: 'mouse', pointerId: 8,
    clientX: cx, clientY: cy, button: 2, buttons: 2,
  }));
  stage.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, composed: true, pointerType: 'mouse', pointerId: 8,
    clientX: cx, clientY: cy, button: 2, buttons: 0,
  }));
  await c.updateComplete; await sleep(50);
  out.rightClickPlacesNothing = c._decorList.length === beforeCount
    && !!c._furnPalette;

  // The shared editor input stops the right button first; the middle one
  // reaches the armed tool and must be refused there.
  for (const [type, buttons] of [['pointerdown', 4], ['pointerup', 0]]) stage.dispatchEvent(new PointerEvent(type, {
    bubbles: true, composed: true, pointerType: 'mouse', pointerId: 10,
    clientX: cx, clientY: cy, button: 1, buttons,
  }));
  await c.updateComplete; await sleep(50);
  out.middleClickPlacesNothing = c._decorList.length === beforeCount
    && !!c._furnPalette;

  // левый клик — ставит (регресс)
  stage.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, composed: true, pointerType: 'mouse', pointerId: 9,
    clientX: cx, clientY: cy, button: 0, buttons: 1,
  }));
  out.leftDownDoesNotPlace = c._decorList.length === beforeCount;
  stage.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, composed: true, pointerType: 'mouse', pointerId: 9,
    clientX: cx, clientY: cy, button: 0, buttons: 0,
  }));
  await c.updateComplete; await sleep(50);
  out.leftClickPlaces = c._decorList.length === beforeCount + 1;

  // (д): после установки палитра погашена — слушатели сняты симметрично
  out.paletteDisarmed = !c._furnPalette;
  out.listenersDetached = shiftRemoves >= 2 && shiftRemoves === shiftAdds;

  // Shift после снятия — не трогает ничего (превью нет)
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
  out.shiftAfterDetachIsInert = !c._furnPreviewInput;
  window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));

  // r2-H1: Escape с armed-символом тоже снимает слушатели (путь мимо place)
  // Use the same tool transition as the toolbar: it also retires the placed
  // singleton's Properties selection before arming a new placement session.
  await window.__hpTest.setTool('furniture');
  pal()?.querySelector('.furnitem[data-category="sofa"]')?.click();
  await c.updateComplete;
  pal()?.querySelector('.furnitem[data-symbol="sofa"]')?.click();
  await c.updateComplete;
  const addsBeforeEscape = shiftAdds;
  out.rearmAttachesAgain = shiftAdds === shiftRemoves + 2;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await c.updateComplete;
  out.escapeClosesPalette = !c._furnPalette && c._decorTool === 'select';
  out.escapeDetachesListeners = shiftRemoves === addsBeforeEscape;

  // #400/#1819: a corner resizes both axes, a side only one. Check the
  // actual SVG hit circles, even when paint order masks an overlap at a centre.
  const handleProbe = async (size) => {
    c._setMode('decor'); await c.updateComplete;
    c._decorTool = 'select';
    c._curSpaceCfg.decor = [{ id: 'probe', kind: 'furniture', symbol: 'fridge',
      x: 0.3, y: 0.3, w: size, h: size, angle: 0, color: '#ff00ff', opacity: 1, width_cm: 8 }];
    c._cfgEpoch++; c._decorSel = 'probe';
    c._editorRuntime?._syncDecorFrame?.();
    c.requestUpdate(); await c.updateComplete; await frame();
    const box = sr().querySelector('.dtframe.dtfurnitureframe');
    if (!box) return { frame: false };
    const handles = [...box.querySelectorAll('.dthandle:not(.dtrot)')];
    const corners = handles.filter(el => !el.classList.contains('dtedge'));
    const edges = handles.filter(el => el.classList.contains('dtedge'));
    if (corners.length !== 4 || edges.length !== 4) return { corners: corners.length, edges: edges.length };
    const centreTarget = el => {
      const r = el.getBoundingClientRect();
      return sr().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    };
    const centresReachable = handles.every(el => centreTarget(el) === el);
    const minGap = Math.min(...corners.flatMap(corner => edges.map(edge =>
      Math.hypot(corner.cx.baseVal.value - edge.cx.baseVal.value, corner.cy.baseVal.value - edge.cy.baseVal.value)
        - corner.r.baseVal.value - edge.r.baseVal.value)));
    const corner = corners[0];
    const r = corner.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    // Кто получит событие в этой точке: считаем нажатия на каждой ручке.
    let hitEdge = 0; let hitCorner = 0;
    const mark = (el) => {
      const isEdge = el.classList.contains('dtedge');
      const listener = () => { if (isEdge) hitEdge++; else hitCorner++; };
      el.addEventListener('pointerdown', listener, true);
      return () => el.removeEventListener('pointerdown', listener, true);
    };
    const off = handles.map(mark);
    const target = sr().elementFromPoint(cx, cy);
    if (handles.includes(target)) {
      target.dispatchEvent(new PointerEvent('pointerdown', {
        clientX: cx, clientY: cy, pointerId: 91, isPrimary: true, button: 0,
        bubbles: true, composed: true, cancelable: true,
      }));
    }
    off.forEach((fn) => fn());
    c._dtDrag = null;
    return { centresReachable, minGap, hitCorner, hitEdge, targetIsCorner: target === corner };
  };
  const small = await handleProbe(0.04);
  const big = await handleProbe(0.16);
  const cornerWins = probe => probe.targetIsCorner === true && probe.hitCorner === 1 && probe.hitEdge === 0;
  out.smallFurnitureCornerWinsTheHit = cornerWins(small);
  out.largeFurnitureKeepsBothHandles = cornerWins(big) && big.centresReachable && big.minGap > 0;
  out.smallFurnitureAllHandlesReachable = small.centresReachable === true;
  out.smallFurnitureSeparateHitAreas = small.minGap > 0;
  out.handleProbeDiagnostics = { small, big };
  c._curSpaceCfg.decor = [];
  c._decorSel = null;
  c._setMode('background'); await c.updateComplete;

  window.addEventListener = addReal;
  window.removeEventListener = removeReal;
  // прибрать поставленный диван
  const sp = c._curSpaceCfg;
  sp.decor = sp.decor.slice(0, beforeCount);
  c._decorSel = null;
  c.requestUpdate(); await c.updateComplete;
  return out;
});
const { handleProbeDiagnostics, ...checks } = out;
checkAll(checks);
await finish(browser, out);
