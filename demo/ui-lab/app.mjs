import { installNetworkGuard, MAX_SESSION_BYTES, parseSession, saveBrowserSession, resetBrowserSession, serializeSession } from './session.mjs';

installNetworkGuard(window);
if (new URLSearchParams(location.search).get('ledShadows') === 'off') {
  document.documentElement.dataset.labLedShadows = 'off';
  document.title += ' · Без теней LED';
}
const notice = document.querySelector('#lab-notice');
let noticeTimer;
function notify(text) {
  notice.textContent = text; notice.hidden = false; clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 6000);
}
const preferencesKey = 'houseplan-ui-lab:preferences:v2';
let preferences = {};
try { preferences = JSON.parse(localStorage.getItem(preferencesKey)) || {}; } catch { /* Keep malformed storage intact until an explicit preference change. */ }
window.__labLanguage = ['ru', 'en', 'de', 'fr'].includes(preferences.language) ? preferences.language : 'ru';
document.documentElement.lang = window.__labLanguage;
document.documentElement.dataset.theme = preferences.theme === 'light' ? 'light' : 'dark';
const savePreferences = () => {
  try { localStorage.setItem(preferencesKey, JSON.stringify(preferences)); }
  catch (error) { notify(`Настройки стенда не сохранены: ${error.message}`); }
};

try {
  await import('/assets/icons.js');
  await import('/ha-bootstrap.mjs');
  const { createMockHa } = await import('/mock-ha.mjs');
  const mock = await createMockHa(notify);
  mock.setDarkMode(document.documentElement.dataset.theme !== 'light');
  await import('/assets/houseplan-panel.js');
  const panel = document.createElement('houseplan-panel');
  panel.route = {prefix:'/HousePlan',path:''};
  panel.hass = mock.hass; panel.narrow = matchMedia('(max-width: 870px)').matches;
  document.querySelector('#product').replaceChildren(panel); mock.attach(panel);
  await panel.updateComplete;
  const card = panel.shadowRoot.querySelector('houseplan-card');
  window.__lab = { panel, card, mock, notify, safety: window.__labSafety };
  const preview = new URLSearchParams(location.search).get('preview');
  if (preview === '1838' || preview === '1839') {
    const led = preview === '1838', mode = led ? 'devices' : 'plan';
    let requested = false;
    const start = performance.now();
    const open = () => {
      if (performance.now()-start>30000 || !card.isConnected) return;
      if (card._loadOk && card._canEdit && !requested) {
        requested = true;
        if (card._space !== 'lab_steps') card._commitSpace('lab_steps');
        card._setMode(mode,false);
      }
      if (card._mode === mode && card._editorRuntime?.properties && !card._modeTransitionBusy &&
          card.renderRoot.querySelector(led ? '[data-led-select="step_strip"]' : '[data-hp="stair"][data-id="step_flight"]')) {
        const props = card._editorRuntime.properties;
        if (led) {
          props.select('led','step_strip','lab_step_light');
          card._ledEditor?.select('step_strip');
          if (card._ledEditor) card._ledEditor.nodeIndex = 2;
        } else if (props.wide) props.select('stair','step_flight');
        else card.renderRoot.querySelector('[data-hp="stair"][data-id="step_flight"]')?.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
        card.requestUpdate();
        card.updateComplete.then(()=>requestAnimationFrame(()=>{
          card.renderRoot.querySelector('[data-property="'+(led?'led_node':'stair_cut')+'"]')?.scrollIntoView({block:led?'nearest':'center'});
        }));
        return;
      }
      requestAnimationFrame(open);
    };
    requestAnimationFrame(open);
  }
  const provenance = await (await fetch('/provenance.json')).json();
  document.querySelector('#lab-provenance').textContent = `House Plan ${provenance.productVersion}\nCommit ${provenance.productCommit}\nFingerprint ${provenance.productFingerprint}\nHA Frontend ${provenance.frontendVersion}\nFurniture catalog ${provenance.furnitureCatalog?.version ?? 'unavailable'}\nDataset ${provenance.datasetId}\n${provenance.privateDataset ? 'Частный локальный снимок' : 'Синтетический демонстрационный план'}\nПодключение к HA отсутствует`;
  // #1826: simplified furniture is not a loaded catalog; say why and how to recover.
  if (provenance.furnitureCatalog?.state !== 'ready') notify(`Каталог мебели не подключён: ${provenance.furnitureCatalog?.message ?? 'нет сведений'}`);
  const tools = document.querySelector('#lab-tools');
  document.querySelector('#lab-launcher').onclick = () => { tools.hidden = !tools.hidden; };
  document.querySelector('#lab-close').onclick = () => { tools.hidden = true; };
  document.addEventListener('keydown', event => {
    if (event.ctrlKey && event.shiftKey && event.code === 'KeyL') { event.preventDefault(); tools.hidden = !tools.hidden; }
  });
  const theme = document.querySelector('#lab-theme');
  theme.value = document.documentElement.dataset.theme;
  theme.onchange = () => {
    document.documentElement.dataset.theme = theme.value; preferences.theme = theme.value;
    mock.setDarkMode(theme.value === 'dark'); savePreferences();
  };
  const language = document.querySelector('#lab-language'); language.value = mock.hass.language;
  language.onchange = async () => {
    if (!await mock.persist()) return;
    preferences.language = language.value; savePreferences(); location.reload();
  };

  const confirmDialog = document.querySelector('#lab-confirm');
  let pendingConfirmation;
  const confirm = (title, message, action) => {
    if (confirmDialog.open) return;
    pendingConfirmation = action;
    document.querySelector('#lab-confirm-title').textContent = title;
    document.querySelector('#lab-confirm-message').textContent = message;
    confirmDialog.showModal();
  };
  document.querySelector('#lab-confirm-cancel').onclick = () => confirmDialog.close();
  confirmDialog.addEventListener('close', () => { pendingConfirmation = undefined; });
  document.querySelector('#lab-confirm-accept').onclick = async () => {
    const action = pendingConfirmation; pendingConfirmation = undefined; confirmDialog.close();
    try { await action?.(); } catch (error) { notify(error.message); }
  };
  document.querySelector('#lab-reset').onclick = () => confirm('Вернуть исходный снимок?',
    'Текущие локальные правки этого набора данных будут заменены исходными. Другие сессии и настоящий HA не изменятся. При необходимости сначала экспортируйте сессию.',
    async () => { await resetBrowserSession(mock.identity); location.reload(); });
  document.querySelector('#lab-export').onclick = () => {
    try {
      const url = URL.createObjectURL(new Blob([serializeSession(mock.identity, mock.snapshot())], { type: 'application/json' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'houseplan-ui-lab-session.json'; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { notify(error.message); }
  };
  const importInput = document.querySelector('#lab-import-file');
  document.querySelector('#lab-import').onclick = () => { importInput.value = ''; importInput.click(); };
  importInput.onchange = async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_SESSION_BYTES) throw Error('Файл сессии превышает 8 MiB');
      const snapshot = parseSession(await file.text(), mock.identity);
      confirm('Заменить текущую локальную сессию?',
        'Правки и состояния этого стенда будут заменены импортированной сессией. Набор данных и сборка проверены. Это не импорт в настоящий House Plan.',
        async () => { await saveBrowserSession(mock.identity, snapshot); location.reload(); });
    } catch (error) { notify(`Импорт отклонён: ${error.message}`); }
  };

  const deep = (selector, root = card.shadowRoot) => {
    const direct = root?.querySelector(selector); if (direct) return direct;
    for (const element of root?.querySelectorAll('*') || []) if (element.shadowRoot) {
      const found = deep(selector, element.shadowRoot); if (found) return found;
    }
    return null;
  };
  async function click(selector) {
    const element = deep(selector);
    if (!element) { notify('Закройте текущий диалог или выберите подходящее пространство'); return false; }
    element.click(); await card.updateComplete; return true;
  }
  async function shortcut(kind) {
    tools.hidden = true;
    const simple = { settings: '[data-hp="settings"]', space: '[data-hp="space-settings"]', summary: '.summary-control button:first-child', pdf: '[data-hp="pdf"]' };
    if (simple[kind]) return click(simple[kind]);
    if (kind === 'device') {
      if (!await click('[data-hp="mode-tab"][data-mode="devices"]')) return;
      await new Promise(resolve => setTimeout(resolve, 450));
      const marker = deep('[data-hp="device"][data-id="lab_ceiling"]') || deep('[data-hp="device"][data-id]');
      if (marker) marker.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 2 }));
      else notify('В этом пространстве нет устройства для предпросмотра');
    } else if (kind === 'room') {
      if (!await click('[data-hp="mode-tab"][data-mode="plan"]')) return;
      await new Promise(resolve => setTimeout(resolve, 450));
      await click('[data-hp="room-settings"]');
    }
  }
  for (const button of document.querySelectorAll('[data-open]')) button.onclick = () => shortcut(button.dataset.open).catch(error => notify(error.message));

  // Only explicit, opt-in CSS experiments. No prototype DOM surgery or private
  // product method replacement; the real bundle remains the sole renderer.
  const tags = ['houseplan-card', 'houseplan-panel', 'hp-dialog', 'ha-dialog'];
  const overrides = new Map(), roots = new Map();
  const enabled = document.querySelector('#lab-styles');
  const apply = () => {
    for (const [root, entry] of roots) {
      if (!tags.includes(entry.name)) continue;
      if (!entry.style || !root.contains(entry.style)) {
        entry.style = document.createElement('style'); entry.style.dataset.labOverride = entry.name; root.append(entry.style);
      }
      const text = enabled.checked ? overrides.get(entry.name) || '' : '';
      if (entry.style.textContent !== text) entry.style.textContent = text;
    }
  };
  const scan = root => {
    if (!roots.has(root)) {
      const observer = new MutationObserver(() => { scan(root); apply(); });
      roots.set(root, { name: root.host?.localName || '', style: null, observer });
      observer.observe(root, { childList: true, subtree: true });
    }
    for (const element of root.querySelectorAll('*')) if (element.shadowRoot) scan(element.shadowRoot);
  };
  enabled.onchange = apply;
  async function refreshStyles() {
    await Promise.all(tags.map(async name => {
      const response = await fetch(`/overrides/${name}.css`, { cache: 'no-store' });
      if (response.ok) overrides.set(name, await response.text());
    }));
    scan(document);
    for (const [root, entry] of roots) if (root.host && !root.host.isConnected) { entry.observer.disconnect(); roots.delete(root); }
    apply();
    document.querySelector('#lab-status').textContent = `Локально · ${mock.snapshot().config.spaces.length} пространства · CSS ${new Date().toLocaleTimeString()}`;
  }
  await refreshStyles();
  const poll = async () => { try { await refreshStyles(); } catch (error) { notify(`CSS не обновлён: ${error.message}`); } finally { setTimeout(poll, 1200); } };
  setTimeout(poll, 1200);
  document.addEventListener('hass-more-info', event => {
    event.stopPropagation(); notify(`Только предпросмотр: карточка HA (${event.detail?.entityId || 'устройство'}) не эмулируется`);
  });
  document.addEventListener('hass-toggle-menu', () => { tools.hidden = !tools.hidden; });
  addEventListener('resize', () => { panel.narrow = matchMedia('(max-width: 870px)').matches; });
} catch (error) {
  const loading = document.querySelector('#loading');
  if (loading) loading.textContent = `Не удалось запустить стенд: ${error.message}`;
  notify(`Стенд не запущен: ${error.message}`); console.error(error);
}
