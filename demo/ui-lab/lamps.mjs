/** #1778: a switchboard for judging lamps. Local states only. */
const KEY = 'houseplan-ui-lab:lamps:v2';
const lamps = [['all', 'Все светильники'], ['table', 'Люстра над столом'], ['wall', 'Бра у стола'], ['floor', 'Торшер'], ['desk', 'Рабочая лампа'],
  ['spot_1', 'Спот 1'], ['spot_2', 'Спот 2'], ['spot_3', 'Спот 3'], ['sofa', 'Свет у дивана'], ['bedside', 'Ночник'], ['strip', 'Подсветка стены'],
  ['track_h', 'Настенный трек'], ['track_v', 'Вертикальный трек']];
const keys = lamps.slice(1).map(([key]) => key).concat('wall_2');
const colors = { warm: { color_temp_kelvin: 2700, color_mode: 'color_temp', rgb_color: null }, cold: { color_temp_kelvin: 6000, color_mode: 'color_temp', rgb_color: null },
  color: { rgb_color: [150, 90, 255], color_mode: 'rgb', color_temp_kelvin: null } };

export function mountLampPanel(card, mock) {
  let state = { lamp: 'all', signal: {}, time: 'night', open: matchMedia('(min-width: 871px)').matches, openEdit: false };
  try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* start fresh */ }
  const root = document.createElement('div');
  root.id = 'lamp-panel';
  root.innerHTML = `<button id="lamp-toggle" type="button">Светильники</button><div id="lamp-body">
    <label>Светильник<select data-f="lamp">${lamps.map(([key, name]) => `<option value="${key}">${name}</option>`).join('')}</select></label>
    ${group('signal', 'Что случилось', [['none', 'Всё в порядке'], ['alarm', 'Тревога'], ['unavailable', 'Недоступен']])}
    ${group('power', 'Свет', [['on', 'Включён'], ['off', 'Выключен']])}
    <label>Яркость<input type="range" data-f="brightness" min="5" max="255" value="220"></label>
    ${group('color', 'Цвет', [['warm', 'Тёплый'], ['cold', 'Холодный'], ['color', 'Цветной']])}
    ${group('time', 'Время суток', [['day', 'День'], ['night', 'Ночь']])}</div>`;
  document.body.append(root);
  const editing = () => card._mode !== 'view' || !!card._editorSessions?.session;
  const selected = () => state.lamp === 'all' ? keys : [state.lamp];
  const entity = key => `light.lab_lamp_${key}`;
  const patch = change => mock.patchStates(Object.fromEntries(selected().map(key => [entity(key), change(mock.hass.states[entity(key)], key)])));
  function show() {
    root.dataset.open = String(editing() ? state.openEdit : state.open);
    const first = selected()[0], live = mock.hass.states[entity(first)];
    const value = { signal: state.signal[first] ?? 'none', power: live?.state === 'off' ? 'off' : 'on', time: state.time };
    for (const [name, chosen] of Object.entries(value))
      for (const button of root.querySelectorAll(`[data-g="${name}"] button`)) button.setAttribute('aria-pressed', String(button.value === chosen));
    root.querySelector('[data-f=lamp]').value = state.lamp;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* the panel works without storage */ }
    card.requestUpdate();
  }
  const daylight = () => mock.patchStates({ 'sun.sun': state.time === 'day' ? { state: 'above_horizon', attributes: { elevation: 42, azimuth: 215, rising: false } }
    : { state: 'below_horizon', attributes: { elevation: -25, azimuth: 340, rising: false } } });
  const act = {
    signal: async kind => {
      for (const key of selected()) state.signal[key] = kind;
      await patch(old => ({ state: kind === 'unavailable' ? 'unavailable' : old.state === 'unavailable' ? 'on' : old.state }));
      return mock.patchStates(Object.fromEntries(selected().map(key => [`binary_sensor.lab_lamp_${key}_smoke`, { state: kind === 'alarm' ? 'on' : kind === 'unavailable' ? 'unavailable' : 'off' }])));
    },
    power: next => { for (const key of selected()) if (state.signal[key] === 'unavailable') state.signal[key] = 'none'; return patch(() => ({ state: next })); },
    color: next => patch(() => ({ attributes: colors[next] })),
    time: next => { state.time = next; return daylight(); },
  };
  root.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'lamp-toggle') { const key = editing() ? 'openEdit' : 'open'; state[key] = !state[key]; }
    else await act[button.closest('[data-g]').dataset.g](button.value);
    show();
  });
  root.addEventListener('change', async event => {
    const name = event.target.dataset.f;
    if (name === 'lamp') state.lamp = event.target.value;
    if (name === 'brightness') await patch(() => ({ attributes: { brightness: Number(event.target.value) } }));
    show();
  });
  // Free side of the screen: the inspector is on the right in the editors.
  setInterval(() => { root.dataset.side = editing() ? 'left' : 'right'; root.dataset.open = String(editing() ? state.openEdit : state.open); }, 300);
  // Entering 2D keeps a stale close-up viewport in the product; the comparison needs the whole floor.
  let flat = null;
  setInterval(() => {
    const now = !card._settings?.volumetric_view && !card._view3dWriting;
    if (flat === false && now && card._mode === 'view') setTimeout(() => card._fitAll(), 250);
    flat = now;
  }, 200);
  void daylight().then(show);
  window.__lamps = { state, act: async (name, value, lamp) => { if (lamp) state.lamp = lamp; await act[name]?.(value); show(); } };
}
function group(name, title, options) {
  return `<div data-g="${name}"><span>${title}</span><div class="seg">${options.map(([value, text]) => `<button type="button" value="${value}">${text}</button>`).join('')}</div></div>`;
}
