// Тестовый фасад харнесса смоков: `window.__hpTest` (#629).
//
// Смок, который открывает диалог присваиванием приватного поля и меняет план
// присваиванием `_serverCfg`, зелёный и тогда, когда кнопка, поле ввода или путь
// закрытия сломаны. Фасад делает то же самое так, как это делает человек или
// другой клиент HA: нажимает настоящую кнопку, печатает по символу, закрывает
// Escape'ом или крестиком, доставляет конфиг событием сервера.
//
// Живёт в харнессе, а не в бандле: в публичной карточке нет ни кода фасада, ни
// флага, который бы его включал (#629 §15). Ставится `launch()`,
// `launchColdView()` и `launchPanelCold()` из demo/serve.mjs после загрузки
// страницы; смок, который сам перезагружает страницу, зовёт
// `installHpTestOnPage(page)` ещё раз.
//
// Правила (docs/TESTING.md, «Тестовый фасад и приватное состояние»):
// - элементы ищутся ТОЛЬКО по контрактным селекторам SELECTORS — каждый из них
//   объявлен в docs/data-hp-contract.json с аудиторией `test`; это держит
//   test/hp-test-facade.test.mjs;
// - отсутствующий элемент — именованная ошибка, молчаливого отката на
//   приватный метод карточки нет;
// - фасад не пишет ни в одно поле карточки и читает только члены, которые
//   читает и сам продукт: READS ниже.

/**
 * Контрактные селекторы фасада. `{name}` — подстановка аргумента операции.
 * Единственный источник: страничная часть получает таблицу аргументом.
 */
export const SELECTORS = Object.freeze({
  modeRoot: 'ha-card[data-hp-mode]',
  modeTab: '[data-hp="mode-tab"][data-mode="{mode}"]',
  stage: '[data-hp="stage"]',
  headerActionsTrigger: '[data-hp="header-actions-trigger"]',
  headerActionsMenu: '[data-hp="header-actions-menu"]',
  headerAction: '[data-hp="header-actions-menu"] [data-hp="action"][data-action="{action}"]',
  editorClose: '[data-hp="editor-close"]',
  // Group items live in the secondary tray, outside the primary toolbar.
  tool: '[data-hp="tool"][data-tool="{tool}"]',
  toast: '[data-hp="toast"]',
  spaceTab: '[data-hp="space-tab"][data-id="{id}"]',
  spaceName: '[data-hp="space-name"]',
  spaceSelect: '[data-hp="space-select"]',
  spaceSelectValue: '[data-hp="space-select-value"]',
  selectTrigger: '[data-hp="select-trigger"]',
  selectMenu: '[data-hp="select-menu"]',
  selectOption: '[data-hp="select-option"][data-id="{id}"]',
  roomSettings: '[data-hp="room-settings"][data-room="{room}"]',
  addDevice: '[data-hp="toolbar"] [data-hp="tool"][data-tool="add-device"]',
  device: '[data-hp="device"][data-id="{id}"]',
  propertiesPanel: '[data-hp="properties-panel"]',
  spaceAdd: '[data-hp="space-add"]',
  createSpace: '[data-hp="create-space"]',
  spaceSettings: '[data-hp="space-settings"][data-id="{id}"]',
  dialog: '[data-hp="dialog"]',
  dialogOfKind: '[data-hp="dialog"][data-kind="{kind}"]',
  confirmDialog: '[data-hp="dialog"][data-kind="confirm"]',
  dialogCancel: '[data-hp="dialog-cancel"]',
});

/** Члены карточки, которые фасад читает (F3). Записей нет ни одной. */
export const READS = Object.freeze(['_cfgRev', '_layoutRev', '_serverCfg', '_layout',
  // #1070: readonly observations of state already consumed by the product.
  // The native controls/gestures remain the only route to changing it.
  '_rotation', '_zoom', '_view', '_floorCacheBuilds', '_isoStructuralBuildCount',
  '_sunRaysCache', '_isoSunCache', '_renderProjection',
  '_saveConfigDebounced', '_persistLayout', '_writesPending', '_dirtyPos', '_sentPos', '_writeChain']);

/**
 * Страничная часть. Сериализуется Playwright'ом, поэтому самодостаточна:
 * ничего вне своего тела не видит, таблицу селекторов получает аргументом.
 */
export function installHpTest({ selectors, floorTimeoutMs: defaultFloorTimeoutMs = 5000 }) {
  const preinstalled = typeof window.__hpTest !== 'undefined';
  const WAIT_MS = 5000;
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const card = () => window.__card
    || document.querySelector('houseplan-card')
    || document.querySelector('houseplan-panel')?.shadowRoot?.querySelector('houseplan-card')
    || null;
  const need = (op) => {
    const c = card();
    if (!c) throw new Error(`__hpTest.${op}: карточка не смонтирована`);
    return c;
  };
  const rootOf = (c) => c.shadowRoot || c.renderRoot;
  const sel = (name, params = {}) => selectors[name].replace(/\{(\w+)\}/g, (_, key) => {
    const value = String(params[key]);
    return value.replace(/["\\]/g, '\\$&');
  });
  /** Поиск по селектору в дереве карточки, включая вложенные открытые shadow root. */
  const deepAll = (root, selector) => {
    const out = [];
    const walk = (node) => {
      if (!node) return;
      out.push(...node.querySelectorAll(selector));
      for (const el of node.querySelectorAll('*')) if (el.shadowRoot) walk(el.shadowRoot);
    };
    walk(root);
    return [...new Set(out)];
  };
  const find = (c, name, params) => deepAll(rootOf(c), sel(name, params))[0] || null;
  // Retained scenes remain queryable; an action must belong to a drawn,
  // non-inert route, including across open shadow boundaries.
  const findAction = (c, name, params) => deepAll(rootOf(c), sel(name, params)).find(el => {
    if (!el.getClientRects().length) return false;
    for (let node = el; node; node = node.parentElement || node.getRootNode()?.host) {
      const style = getComputedStyle(node);
      if (node.inert || style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  }) || null;
  const headerAction = async (c, action, name, params) => {
    const direct = findAction(c, name, params);
    if (direct) return direct;
    const root = rootOf(c), trigger = find(c, 'headerActionsTrigger');
    if (!trigger?.getClientRects().length) return null;
    if (!deepAll(root, sel('headerActionsMenu')).some(menu=>!menu.inert)) {
      trigger.click(); await settled();
    }
    return waitFor('headerAction', () => findAction(c, 'headerAction', {action}),
      () => `меню не отрисовало разрешённую команду ${action}`);
  };
  const mode = (c) => rootOf(c)?.querySelector(selectors.modeRoot)?.getAttribute('data-hp-mode') || '?';
  const missing = (op, c, name, params) => new Error(
    `__hpTest.${op}: ${sel(name, params)} не отрисован (режим ${mode(c)})`);
  const settled = async (floorTimeoutMs = defaultFloorTimeoutMs) => {
    const c = card();
    if (c?.updateComplete) await c.updateComplete;
    // Public readiness/input surfaces also cover asynchronous floor work.
    // A revision/header tab can already be current while the previous scene
    // is inert or the new floor still presents its passive basis.
    await waitFor('settled', () => {
      const root = rootOf(c);
      return !root?.querySelector('ha-card[data-hp-floor-cache="pending"]')
        && (!!root?.querySelector('hp-dialog') || !root?.querySelector('.stage[inert]'));
    }, () => 'выбранный этаж ещё готовится или не принимает ввод', floorTimeoutMs);
    // An accepted close intentionally retains inert presentation until its
    // bounded exit terminal. "Settled" includes that terminal, not just Lit's
    // state update; tests must not act through an old modal still animating.
    await waitFor('settled', () => !deepAll(rootOf(c), 'hp-dialog[inert]').length,
      () => 'принятое закрытие диалога не завершилось', 1500);
    await frame();
    await frame();
    if (c?.updateComplete) await c.updateComplete;
    // An async Save can retire its owner during the frames above.
    await waitFor('settled', () => !deepAll(rootOf(c), 'hp-dialog[inert]').length,
      () => 'принятое закрытие диалога не завершилось', 1500);
    await frame();
  };
  const waitFor = async (op, predicate, describe, ms = WAIT_MS) => {
    const deadline = performance.now() + ms;
    for (;;) {
      const value = predicate();
      if (value) return value;
      if (performance.now() > deadline) throw new Error(`__hpTest.${op}: ${describe()}`);
      await sleep(16);
    }
  };
  const openDialog = async (op, c, kind) => {
    const dialogs = () => deepAll(rootOf(c), sel('dialogOfKind', { kind }));
    await settled();
    return waitFor(op, () => dialogs().at(-1), () => `диалог ${sel('dialogOfKind', { kind })} не открылся (режим ${mode(c)})`);
  };
  const deepActive = (root) => {
    let active = root.shadowRoot?.activeElement || document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active && root.contains(active) ? active : null;
  };
  const valueSetter = (el) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    return Object.getOwnPropertyDescriptor(proto, 'value').set;
  };

  const harnessBorders = new Map();
  const facade = {
    /** #1070: read-only camera/cache evidence; never drives a product action. */
    viewFrameSnapshot() {
      const c = need('viewFrameSnapshot');
      return { rotation: c._rotation, camera: { zoom: c._zoom, view: structuredClone(c._view) },
        floorBuilds: { ...c._floorCacheBuilds }, isoStructuralBuilds: c._isoStructuralBuildCount,
        sunPolygons: structuredClone(c._sunRaysCache?.rays.map(ray => ray.polys) || []),
        isoSunPolygons: structuredClone(c._isoSunCache?.beams.map(beam => beam.polys) || []),
        projection: c._renderProjection, configRevision: c._cfgRev, layoutRevision: c._layoutRev };
    },
    /** Был ли `__hpTest` на странице ДО установки харнессом — бандл его определять не должен (P2). */
    preinstalled,
    settled,
    /** The one rendered notice may belong to an active modal's shadow root. */
    toast() { return find(need('toast'), 'toast'); },
    async waitForToastClear() {
      const c = need('waitForToastClear');
      await waitFor('waitForToastClear', () => !find(c, 'toast'), () => 'предыдущее сообщение не исчезло');
      await settled();
    },

    /** #880: observe completed editor writes; never flush, cancel or clear them. */
    async waitForWrites({ timeoutMs = WAIT_MS } = {}) {
      const c = need('waitForWrites');
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0)
        throw new Error('__hpTest.waitForWrites: timeoutMs должен быть положительным конечным числом');
      const deadline = performance.now() + timeoutMs;
      const state = () => ({
        configDebounce: c._saveConfigDebounced.pending(),
        layoutDebounce: c._persistLayout.pending(),
        configWrites: c._writesPending,
        dirty: c._dirtyPos.size,
        sent: c._sentPos.size,
      });
      const idle = () => Object.values(state()).every(value => !value);
      const describe = () => `записи не завершились: ${JSON.stringify(state())}`;
      const withinDeadline = async promise => {
        let timer;
        try {
          if (performance.now() >= deadline) throw new Error(`__hpTest.waitForWrites: ${describe()}`);
          await Promise.race([
            promise,
            new Promise((_, reject) => {
              timer = setTimeout(() => reject(new Error(`__hpTest.waitForWrites: ${describe()}`)),
                Math.max(0, deadline - performance.now()));
            }),
          ]);
        } finally { clearTimeout(timer); }
      };
      for (;;) {
        if (!c.isConnected) throw new Error('__hpTest.waitForWrites: карточка отсоединена');
        const chain = c._writeChain;
        await withinDeadline(chain);
        await waitFor('waitForWrites', () => {
          if (!c.isConnected) throw new Error('__hpTest.waitForWrites: карточка отсоединена');
          return idle();
        }, describe, Math.max(0, deadline - performance.now()));
        await withinDeadline(settled());
        if (!c.isConnected) throw new Error('__hpTest.waitForWrites: карточка отсоединена');
        if (chain === c._writeChain && idle()) return;
        if (performance.now() >= deadline) throw new Error(`__hpTest.waitForWrites: ${describe()}`);
      }
    },

    async setMode(next, { floorTimeoutMs = defaultFloorTimeoutMs } = {}) {
      const c = need('setMode');
      if (mode(c) === next) { await settled(floorTimeoutMs); return; }
      const button = next === 'view'
        ? await headerAction(c, 'mode-view', 'editorClose')
        : await headerAction(c, 'mode-' + next, 'modeTab', { mode: next });
      if (!button) throw missing('setMode', c, next === 'view' ? 'editorClose' : 'modeTab', { mode: next });
      button.click();
      await settled(floorTimeoutMs);
      await waitFor('setMode', () => mode(c) === next,
        () => `${sel('modeRoot')} не перешёл в ${next} (сейчас ${mode(c)})`);
      await waitFor('setMode', () => deepAll(rootOf(c), sel('stage')).every(node=>!node.closest('[inert]')),
        () => 'план ещё не принимает ввод после перехода', floorTimeoutMs);
      await settled(floorTimeoutMs);
    },

    async setTool(tool) {
      const c = need('setTool');
      let button = find(c, 'tool', { tool });
      const group = ['merge','split','resize','delete-room'].includes(tool) ? 'rooms'
        : ['line','rect','ellipse'].includes(tool) ? 'shapes' : null;
      if (!button && group) {
        const launcher = find(c, 'tool', { tool: group });
        if (launcher) { launcher.click(); await settled(); button = find(c, 'tool', { tool }); }
      }
      if (!button) throw missing('setTool', c, 'tool', { tool });
      button.click();
      await settled();
      return button;
    },

    async switchSpace(id) {
      const c = need('switchSpace');
      const soleSpace = () => {
        const spaces = c._serverCfg?.spaces, name = findAction(c, 'spaceName');
        return spaces?.length === 1 && spaces[0].id === id && name
          && name.textContent.trim() === String(spaces[0].title ?? '').trim();
      };
      // A remounted card can finish its first Lit update before the compact
      // control's shadow root is ready. Wait for the actual user entrypoint;
      // permission delivery may intentionally remain pending in the caller.
      const control = await waitFor('switchSpace', () => {
        if (soleSpace()) return { name: true };
        const tab = find(c, 'spaceTab', { id });
        if (tab) return { tab };
        const select = find(c, 'spaceSelect');
        const button = select && deepAll(select.shadowRoot || select, sel('selectTrigger'))[0];
        return button ? { button } : null;
      }, () => `навигация для пространства ${id} не отрисована (режим ${mode(c)})`);
      if (control.tab) control.tab.click();
      else if (control.button) {
        const button = control.button;
        button.click(); await settled();
        const menu = deepAll(c.ownerDocument, sel('selectMenu'))
          .find(element => element.id === button.getAttribute('aria-controls'));
        const option = menu && deepAll(menu, sel('selectOption', { id }))[0];
        if (!option) throw missing('switchSpace', c, 'selectOption', { id });
        option.click();
      }
      await settled();
      await waitFor('switchSpace', () => find(c, 'spaceTab', { id })?.getAttribute('aria-current') === 'page'
        || find(c, 'spaceSelectValue')?.value === id || soleSpace(),
        () => `пространство ${id} не стало текущим`);
      await settled();
    },

    async openRoomEdit(room) {
      const c = need('openRoomEdit');
      const gear = findAction(c, 'roomSettings', { room });
      if (!gear) throw missing('openRoomEdit', c, 'roomSettings', { room });
      gear.click();
      return openDialog('openRoomEdit', c, 'room');
    },

    async openMarkerDialog(deviceId) {
      const c = need('openMarkerDialog');
      const target = await waitFor('openMarkerDialog', () => deviceId === undefined
        ? findAction(c, 'addDevice')
        : findAction(c, 'device', { id: deviceId }),
        () => (deviceId === undefined ? missing('openMarkerDialog', c, 'addDevice')
          : missing('openMarkerDialog', c, 'device', { id: deviceId })).message);
      if (!target) {
        throw deviceId === undefined
          ? missing('openMarkerDialog', c, 'addDevice')
          : missing('openMarkerDialog', c, 'device', { id: deviceId });
      }
      target.click();
      await settled();
      if (deviceId !== undefined && !find(c, 'dialogOfKind', { kind: 'marker' })) {
        // #1924: a single click selects at any width; the double-click keeps the
        // full settings entrypoint. Never bypass that handler via private state.
        const selected = findAction(c, 'device', { id: deviceId });
        if (!selected) throw missing('openMarkerDialog', c, 'device', { id: deviceId });
        selected.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 2 }));
      }
      return openDialog('openMarkerDialog', c, 'marker');
    },

    async openSpaceDialog(kind = 'create', id) {
      const c = need('openSpaceDialog');
      let target;
      if (kind === 'edit') {
        target = find(c, 'spaceSettings', { id });
        if (!target) throw missing('openSpaceDialog', c, 'spaceSettings', { id });
      } else {
        target = find(c, 'spaceAdd') || find(c, 'createSpace');
        if (!target) throw missing('openSpaceDialog', c, 'spaceAdd');
      }
      target.click();
      return openDialog('openSpaceDialog', c, 'space');
    },

    /** «Конфиг изменили на сервере» (F2): событие houseplan_config_updated, карточка перечитывает сама. */
    async setServerConfig(next, { floorTimeoutMs = defaultFloorTimeoutMs } = {}) {
      const c = need('setServerConfig');
      if (typeof window.__pushServerConfig !== 'function') throw new Error('__hpTest.setServerConfig: фикстура без __pushServerConfig');
      const current = structuredClone(c._serverCfg);
      const cfg = typeof next === 'function' ? (next(current) ?? current) : next;
      const rev = window.__pushServerConfig(cfg);
      await waitFor('setServerConfig',
        () => window.__servedRevision.config >= rev && c._cfgRev >= rev,
        () => `карточка не приняла ревизию конфига: ожидалась ${rev}, у карточки ${c._cfgRev}, отдано ${window.__servedRevision.config}`);
      await settled(floorTimeoutMs);
      return rev;
    },

    /**
     * Open a genuinely volumetric fixture via the installation-wide Display
     * setting. A plan image with no explicit border preference defaults to
     * Flat; prepare that fixture explicitly for 3D without overriding a
     * scenario that deliberately authored hidden borders.
     */
    async setVolumetricView(on = true) {
      const c = need('setVolumetricView');
      await facade.setServerConfig((cfg) => {
        cfg.settings = { ...(cfg.settings || {}), volumetric_view: !!on };
        const selectedId = find(c, 'spaceSelectValue')?.value ?? cfg.spaces.find(({ id }) =>
          find(c, 'spaceTab', { id })?.getAttribute('aria-current') === 'page')?.id
          ?? (cfg.spaces.length === 1 ? cfg.spaces[0].id : null);
        for (const space of cfg.spaces) {
          if (on && space.id === selectedId && space.plan_url && space.settings?.show_borders == null) {
            harnessBorders.set(space.id, space.settings?.show_borders);
            space.settings = { ...space.settings, show_borders: true };
          } else if (!on && harnessBorders.has(space.id)) {
            if (space.settings?.show_borders === true) {
              const before = harnessBorders.get(space.id);
              if (before === undefined) delete space.settings.show_borders;
              else space.settings.show_borders = before;
            }
            harnessBorders.delete(space.id);
          }
        }
        return cfg;
      });
      const stage = () => rootOf(c)?.querySelector('.stage');
      await waitFor('setVolumetricView',
        () => !!stage() && stage().classList.contains('projection-iso') === !!on,
        () => `вид не стал ${on ? '3D' : 'Flat'} (.stage: ${stage()?.className || 'нет'})`,
        Math.max(10000, defaultFloorTimeoutMs));
      await settled();
    },

    /** То же для раскладки: событие houseplan_layout_updated (у карточки дебаунс 200 мс). */
    async setLayout(next) {
      const c = need('setLayout');
      if (typeof window.__pushServerLayout !== 'function') throw new Error('__hpTest.setLayout: фикстура без __pushServerLayout');
      const current = structuredClone(c._layout);
      const layout = typeof next === 'function' ? (next(current) ?? current) : next;
      const rev = window.__pushServerLayout(layout);
      await waitFor('setLayout',
        () => window.__servedRevision.layout >= rev && c._layoutRev >= rev,
        () => `карточка не приняла ревизию раскладки: ожидалась ${rev}, у карточки ${c._layoutRev}, отдано ${window.__servedRevision.layout}`);
      await settled();
      return rev;
    },

    /** Посимвольный ввод в поле: keydown → значение → input(insertText) → keyup; в конце change. */
    async input(el, text, { clear = true } = {}) {
      if (!el) throw new Error('__hpTest.input: элемент не передан');
      const target = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
        ? el
        : el.shadowRoot?.querySelector('input, textarea') || el.querySelector?.('input, textarea');
      if (!target) throw new Error(`__hpTest.input: в <${el.localName}> нет input/textarea`);
      const set = valueSetter(target);
      target.focus();
      if (clear && target.value !== '') {
        set.call(target, '');
        target.dispatchEvent(new InputEvent('input', {
          inputType: 'deleteContentBackward', bubbles: true, composed: true,
        }));
      }
      for (const ch of String(text)) {
        const key = { key: ch, bubbles: true, composed: true, cancelable: true };
        target.dispatchEvent(new KeyboardEvent('keydown', key));
        set.call(target, target.value + ch);
        target.dispatchEvent(new InputEvent('input', {
          inputType: 'insertText', data: ch, bubbles: true, composed: true,
        }));
        target.dispatchEvent(new KeyboardEvent('keyup', key));
      }
      target.dispatchEvent(new Event('change', { bubbles: true }));
      await settled();
      return target;
    },

    /** Закрыть диалог настоящим путём: Escape, крестик окна или кнопка «Отмена». */
    async close(dialog, { via = 'escape' } = {}) {
      const c = need('close');
      // Accepted exits retain inert paint briefly. It is not an actionable
      // dialog and must not mask a newly opened live editor behind that part.
      const target = dialog || deepAll(rootOf(c), sel('dialog')).filter((d) => d.isConnected && !d.inert).at(-1);
      if (!target) throw missing('close', c, 'dialog');
      if (via === 'escape') {
        const origin = deepActive(target) || target;
        origin.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Escape', code: 'Escape', bubbles: true, composed: true, cancelable: true,
        }));
      } else if (via === 'x') {
        if (target.shadowRoot?.querySelector('ha-dialog')) {
          throw new Error('__hpTest.close: крестик HA — в приватном shadow root HA; используйте via: escape или cancel');
        }
        const x = target.shadowRoot?.querySelector(sel('dialogCancel'));
        if (!x) throw new Error(`__hpTest.close: у диалога нет крестика ${sel('dialogCancel')}`);
        x.click();
      } else if (via === 'cancel') {
        const cancel = target.querySelector(sel('dialogCancel'));
        if (!cancel) throw new Error(`__hpTest.close: в содержимом диалога нет ${sel('dialogCancel')}`);
        cancel.click();
      } else {
        throw new Error(`__hpTest.close: неизвестный путь ${via}`);
      }
      await settled();
      const confirmOf = () => deepAll(rootOf(c), sel('confirmDialog')).find((d) => d !== target && !d.inert) || null;
      await waitFor('close', () => !target.isConnected || confirmOf(),
        () => `диалог ${target.getAttribute('data-kind')} не закрылся через ${via}`);
      await settled();
      return { closed: !target.isConnected, confirm: confirmOf() };
    },
  };
  window.__hpTest = Object.freeze(facade);
  return preinstalled;
}

// Heavy optical proofs can wait for an actual software-rendered frame on a
// small runner. Ordinary smokes keep their short readiness/debounce budgets.
export const SOFTWARE_3D_FLOOR_TIMEOUT_MS = 60_000;

/** Node-сторона: поставить фасад на открытую страницу. */
export async function installHpTestOnPage(page, floorTimeoutMs) {
  return page.evaluate(installHpTest, { selectors: SELECTORS, floorTimeoutMs });
}
