/** #2165, #2170: switch the feel and the raster of a moving 3D plan, `/?motion`.
 * Writes public fields of the running view; the product has no such options. */
const KEY = 'houseplan-ui-lab:motion:v1';
const GLIDES = {
  none: ['Без сглаживания, как раньше', { orbit: 0, pan: 0, pinch: 0, dolly: 0, coast: .5 }],
  light: ['Лёгкая', { orbit: .05, pan: .05, pinch: .035, dolly: .09, coast: .25 }],
  medium: ['Средняя', { orbit: .09, pan: .08, pinch: .035, dolly: .14, coast: .35 }],
  soft: ['Мягкая', { orbit: .14, pan: .12, pinch: .04, dolly: .2, coast: .45 }],
  house3d: ['Близко к ha-house3d', { orbit: .18, pan: .18, pinch: .036, dolly: .12, coast: 0 }],
};
const fields = [
  ['glide', 'Плавность камеры', Object.entries(GLIDES).map(([key, [name]]) => [key, name])],
  ['minimum', 'Нижняя граница разрешения', [['0.5', '50 %'], ['0.6', '60 %'], ['0.7', '70 %'], ['0.8', '80 %'], ['1', '100 %, не снижать']]],
  ['target', 'Цель при движении', [['45', '45 кадров/с'], ['48', '48 кадров/с'], ['50', '50 кадров/с'], ['60', '60 кадров/с']]],
  ['ink', 'Значки и подписи', [['sharp', 'Всегда чёткие'], ['scene', 'Вместе со сценой, как раньше']]],
  ['force', 'Когда снижать', [['auto', 'Если кадры медленные'], ['always', 'Всегда до границы (для быстрой видеокарты)']]],
];

export function mountMotionPanel(card) {
  let state = { glide: 'medium', minimum: '0.7', target: '48', ink: 'sharp', force: 'auto' };
  try { state = { ...state, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* start fresh */ }
  const root = document.createElement('div');
  root.id = 'motion-panel';
  root.innerHTML = fields.map(([key, name, options]) => `<label>${name}<select data-f="${key}">${options
    .map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select></label>`).join('') + '<output></output>';
  document.body.append(root);
  for (const select of root.querySelectorAll('select')) select.value = state[select.dataset.f];
  const output = root.querySelector('output');
  let watched, times = [];
  const apply = () => {
    const host = card._plan3dHost, view = host?.viewport;
    if (!view) return;
    Object.assign(host.glide, GLIDES[state.glide][1]);
    const resolution = view.motionResolution, { layers } = view.output;
    resolution.minimum = Number(state.minimum); resolution.target = Number(state.target);
    if (state.force === 'always') { resolution.next = resolution.minimum; resolution.raiseAt = Infinity; }
    if (layers) layers.failed = state.ink === 'scene';
    if (watched === view) return;
    watched = view;
    const painted = resolution.painted.bind(resolution), rest = resolution.rest.bind(resolution);
    resolution.painted = now => { painted(now); times.push(performance.now()); };
    resolution.rest = now => {
      rest(now); if (times.length < 8) { times = []; return; }
      const steps = times.slice(1).map((time, i) => time - times[i]).filter(step => step < 1000).sort((a, b) => a - b);
      if (!steps.length) { times = []; return; }
      const mean = steps.reduce((sum, step) => sum + step, 0) / steps.length;
      output.textContent = `Последнее движение: ${Math.round(1000 / mean)} кадров/с, 95 % кадров до ${Math.round(steps[Math.floor(steps.length * .95)])} мс, сцена ${Math.round(resolution.scale * 100)} %`;
      times = [];
    };
  };
  root.addEventListener('change', event => {
    state[event.target.dataset.f] = event.target.value;
    const resolution = card._plan3dHost?.viewport.motionResolution;
    resolution?.forget();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* the panel works without storage */ }
    apply();
  });
  // A floor change or a recovery can bring another view: refresh before input.
  for (const type of ['pointerdown', 'wheel']) addEventListener(type, apply, { capture: true, passive: true });
  setInterval(apply, 500);
}
