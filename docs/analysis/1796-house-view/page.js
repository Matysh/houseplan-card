// Код страницы стенда. Продукт не изменён: карточка собирает каждый этаж штатным
// путём, стенд перехватывает готовые данные и строит по ним отдельный Plan3dWorld
// на этаж. Все классы Three.js и сцены взяты из экземпляров собранного бандла.
(() => {
  const UNITS = 1000 / 240;
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const until = async (ok, label, timeout = 60000) => {
    const started = performance.now();
    while (!ok()) { if (performance.now() - started > timeout) throw Error('timeout: ' + label); await frame(); }
  };

  /** Счётчик ресурсов GPU: байты считаются по аргументам вызовов WebGL. */
  const gpu = window.__gpu = { bytes: { buffer: 0, texture: 0, target: 0 }, peak: 0, draws: 0, links: 0, reset() { this.draws = this.links = 0; } };
  {
    const GL = WebGL2RenderingContext.prototype, sizes = new WeakMap(), bound = new WeakMap(), FORMAT = { 6408: 4, 6407: 3, 33319: 2, 6403: 1, 35056: 4, 32856: 4, 33321: 1, 33323: 2, 34842: 8, 34836: 16, 33326: 4, 33325: 2, 33327: 4, 33328: 8, 35898: 4, 33190: 4, 36012: 4, 33189: 2, 35907: 4, 35905: 3 };
    const put = (object, kind, bytes, key = 0) => {
      if (!object) return;
      let row = sizes.get(object); if (!row) sizes.set(object, row = { kind, parts: new Map() });
      gpu.bytes[kind] += bytes - (row.parts.get(key) ?? 0); row.parts.set(key, bytes);
      gpu.peak = Math.max(gpu.peak, gpu.bytes.buffer + gpu.bytes.texture + gpu.bytes.target);
    };
    const drop = object => { const row = object && sizes.get(object); if (!row) return;
      for (const bytes of row.parts.values()) gpu.bytes[row.kind] -= bytes; sizes.delete(object); };
    const wrap = (name, after) => { const own = GL[name]; GL[name] = function (...args) { const result = own.apply(this, args); after.call(this, args); return result; }; };
    const slot = gl => bound.get(gl) ?? (bound.set(gl, { unit: 0, map: {} }), bound.get(gl));
    wrap('activeTexture', function ([unit]) { slot(this).unit = unit; });
    wrap('bindTexture', function ([target, texture]) { slot(this).map[slot(this).unit + ':' + target] = texture; });
    const texture = (gl, target) => slot(gl).map[slot(gl).unit + ':' + (target >= 34069 && target <= 34074 ? 34067 : target)];
    wrap('bindBuffer', function ([target, buffer]) { slot(this).map['b' + target] = buffer; });
    wrap('bufferData', function ([target, data]) { put(slot(this).map['b' + target], 'buffer', typeof data === 'number' ? data : data?.byteLength ?? 0); });
    wrap('texImage2D', function (args) {
      const [target, level, internal] = args, source = args.length === 6 ? args[5] : null;
      const width = source ? source.naturalWidth ?? source.width : args[3], height = source ? source.naturalHeight ?? source.height : args[4];
      put(texture(this, target), 'texture', width * height * (FORMAT[internal] ?? 4), target + '/' + level);
    });
    wrap('texStorage2D', function ([target, levels, internal, width, height]) {
      let bytes = 0; for (let i = 0; i < levels; i++) bytes += Math.max(1, width >> i) * Math.max(1, height >> i) * (FORMAT[internal] ?? 4);
      put(texture(this, target), 'texture', bytes * (target === 34067 ? 6 : 1), 'storage');
    });
    wrap('texStorage3D', function ([target, levels, internal, width, height, depth]) { put(texture(this, target), 'texture', width * height * depth * (FORMAT[internal] ?? 4) * (levels > 1 ? 4 / 3 : 1), 'storage'); });
    wrap('bindRenderbuffer', function ([, buffer]) { slot(this).map.r = buffer; });
    wrap('renderbufferStorage', function ([, internal, width, height]) { put(slot(this).map.r, 'target', width * height * (FORMAT[internal] ?? 4)); });
    wrap('renderbufferStorageMultisample', function ([, samples, internal, width, height]) { put(slot(this).map.r, 'target', width * height * (FORMAT[internal] ?? 4) * Math.max(1, samples)); });
    for (const name of ['deleteTexture', 'deleteBuffer', 'deleteRenderbuffer']) { const own = GL[name]; GL[name] = function (object) { drop(object); return own.call(this, object); }; }
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) wrap(name, () => { gpu.draws++; });
    wrap('linkProgram', () => { gpu.links++; });
  }

  /** Запустить настоящую карточку и забрать готовые данные каждого этажа. */
  async function capture(house, ids, options = {}) {
    document.querySelector('#stand-source')?.remove();
    window.__card?.remove(); localStorage.clear();
    localStorage.setItem('houseplan_card_view_v1', JSON.stringify(Object.fromEntries(house.config.spaces.map(s => [s.id, 'iso']))));
    const box = document.createElement('div'); box.id = 'stand-source';
    Object.assign(box.style, { position: 'fixed', inset: '0', zIndex: 1, background: '#fff' });
    const host = document.getElementById('host');
    Object.assign(host.style, { width: '100%', height: '100vh', maxWidth: 'none' });
    document.body.append(box); box.append(host);
    const card = document.createElement('houseplan-card');
    card.setConfig({ type: 'custom:houseplan-card', default_floor: ids[0], icon_size: 2.5 });
    const base = { language: 'ru', locale: { language: 'ru' }, user: { id: 'stand', name: 'Stand', is_admin: true },
      devices: house.devices, entities: house.entities, areas: house.areas, floors: {}, config: { unit_system: { length: 'km' } },
      connection: { subscribeEvents: async () => () => {}, subscribeMessage: async () => () => {} },
      localize: () => null, formatEntityState: state => state.state, callService: async () => { throw Error('Стенд не управляет устройствами'); },
      callWS: async message => message.type === 'houseplan/config/get' ? { config: structuredClone(house.config), rev: 1, can_write: true, model_assets_api: 1, plan_graph_api: 1, device_contact_api: 1 }
        : message.type === 'houseplan/layout/get' ? { layout: structuredClone(house.layout), rev: 1 }
        : message.type === 'houseplan/assets/resolve' ? { assets: house.model ? [house.model] : [] }
        : message.type === 'houseplan/content/sign' ? { urls: Object.fromEntries(message.paths.map(path => [path, path])) }
        : message.type === 'config/device_registry/list' ? Object.values(house.devices)
        : message.type === 'config/entity_registry/list' ? Object.values(house.entities) : { ok: true } };
    let states = { ...house.states };
    host.replaceChildren(card); card.hass = { ...base, states };
    const live = () => card._plan3dHost;
    const ready = async id => {
      await until(() => card._space === id && !card._floorSwitch && !card._cameraTransition?.active && !card._floorPreparation?.pending
        && live()?.canvas?.hasAttribute('data-hp-plan-3d-ready') && live().viewport.painted === live().viewport.frame
        && !live().world.loading, 'этаж ' + id);
      await card.updateComplete; await new Promise(resolve => setTimeout(resolve, options.pause ?? 900));
      await until(() => !live().light.blends.size && !live().world.loading, 'свет ' + id);
    };
    const levels = new Map(); let sink;
    const watch = () => {
      const target = live(); if (target.__stand) return; target.__stand = true;
      const own = target.presentNow;
      target.presentNow = function (...args) { const result = own.apply(this, args); sink?.(args, card._space); return result; };
    };
    for (const id of ids) {
      let last; sink = (args, space) => { if (space === id) last = args; };
      if (card._space !== id) { card._pickSpace(id); await card.updateComplete; }
      await until(live, 'хост 3D'); watch(); await ready(id);
      if (!last) { live().presentation = undefined; card.requestUpdate(); }
      const source = live(), stage = source.canvas.closest('.stage'), layout = source.viewport.layoutSize();
      const captions = new source.captions.constructor(document);
      captions.present(stage, layout.width / source.crop.w, performance.now(), true, source.markers);
      levels.set(id, { id, presentation: source.presentation, markers: [...source.markers],
        outlines: last?.[3] ?? [], captions, density: layout.width / source.crop.w });
    }
    sink = undefined;
    source = live();
    window.__classes = { World: source.world.constructor, Free: null, Captions: source.captions.constructor,
      Renderer: source.viewport.output.renderer.constructor, output: source.viewport.output, Group: source.world.ground.constructor,
      Matrix4: source.world.scene.matrixWorld.constructor, Scene: source.world.scene.constructor, Target: source.viewport.output.pickTarget.constructor };
    window.__classes.Free = source.startFree().constructor;
    const setState = async (id, state) => { states = { ...states, [id]: { ...states[id], state } }; card.hass = { ...base, states }; await card.updateComplete; };
    return { card, levels, ready, setState, on: fn => { sink = fn; }, live,
      pick: async id => { if (card._space !== id) { card._pickSpace(id); await card.updateComplete; } watch(); await ready(id); },
      dispose() { sink = undefined; card.remove(); box.remove(); } };
  }
  let source;

  /** Несколько этажей, одна камера, общий буфер глубины. */
  class HouseView {
    constructor(sources, poses, { width, height, dpr = 1, slab = 30, commonShade = true, backdrop = true, lean = [], ownWells = false } = {}) {
      this.base = { ...gpu.bytes }; const C = window.__classes; this.commonShade = commonShade; this.backdrop = backdrop; this.lean = new Set(lean); this.ownWells = ownWells;
      this.size = { width: Math.round(width * dpr), height: Math.round(height * dpr) }; this.css = { width, height };
      this.canvas = document.createElement('canvas'); this.canvas.id = 'stand-view';
      Object.assign(this.canvas.style, { position: 'fixed', left: 0, top: 0, width: width + 'px', height: height + 'px', zIndex: 5, background: '#eef1f3' });
      document.body.append(this.canvas);
      this.canvas.width = this.size.width; this.canvas.height = this.size.height;
      this.renderer = new C.Renderer({ canvas: this.canvas, context: this.canvas.getContext('webgl2', { alpha: true, antialias: true }), alpha: true, antialias: true });
      this.renderer.outputColorSpace = C.output.renderer?.outputColorSpace ?? 'srgb';
      this.renderer.setClearColor(0xeef1f3, 1); this.renderer.autoClear = false;
      this.renderer.info.autoReset = false;
      this.levels = poses.map((pose, index) => this.build(sources.get(pose.id), pose, index, slab));
      this.gap = 0; this.only = null;
    }

    build(source, pose, index, slab) {
      const world = new window.__classes.World(document, 0, () => { this.dirty = true; });
      if (this.commonShade) this.shade(world, pose.theta);
      const level = { id: pose.id, pose, world, source, index, visible: true };
      this.present(level, source);
      // Подписи захвачены вместе с этажом и живут в его сцене.
      world.scene.add(source.captions.group); source.captions.group.visible = !this.lean.has(level.id);
      // Собственный спуск верхнего этажа скрыт: в проём виден марш этажа ниже. Иначе один марш рисуется дважды.
      if (pose.H > 0 && !this.ownWells) world.stairs.visible = false;
      // Тень под домом нужна только самому нижнему уровню.
      world.ground.visible = pose.H <= 0; world.backdrop.visible = this.backdrop;
      if (slab && pose.H > 0) this.slab(level, slab);
      return level;
    }

    /** Светлая и тёмная стороны стен в продукте закреплены за осями плана. Повернуть это направление в оси дома. */
    shade(world, theta) {
      const own = world.light.bindLight, a = theta * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), v = [-.9, .24, .55];
      const direction = [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]];
      world.light.bindLight = function (material, ...rest) {
        const result = own.call(this, material, ...rest), compile = result.onBeforeCompile, key = result.customProgramCacheKey;
        result.onBeforeCompile = function (shader, renderer) {
          compile.call(this, shader, renderer);
          shader.uniforms.standShade = { value: direction };
          shader.fragmentShader = shader.fragmentShader.replace('uniform float uHpSideShade;', 'uniform float uHpSideShade; uniform vec3 standShade;').replace('vec3(-.9, .24, .55)', 'standShade');
        };
        result.customProgramCacheKey = function () { return key.call(this) + '|stand-shade'; };
        return result;
      };
    }

    present(level, source) {
      level.source = source;
      const { presentation: p } = source;
      // Облегчённый этаж: стены, проёмы, полы, свет и устройства. Мебель, модели и подложка не создаются вовсе.
      const light = this.lean.has(level.id) ? { furniture: [], modelShapes: [], backdrop: undefined, floorInk: undefined } : {};
      level.world.present({ ...p.world, ...light, cameraCut: p.world.display.lowerWalls3d }, performance.now(), false);
      level.world.presentOutlines(source.outlines, p.sectionHeight);
      level.world.presentContacts(p.world.physical.floor, p.bounds, source.markers, p.labelShadows ?? []);
      level.section = p.sectionHeight; level.markersDirty = true;
    }

    /** Перекрытие из треугольников пола: верх уже нарисован полом, добавляются низ и торцы. */
    slab(level, cm) {
      const floor = this.floorMesh(level), Geometry = floor.geometry.constructor, Attribute = floor.geometry.getAttribute('position').constructor;
      const at = floor.geometry.getAttribute('position'), index = floor.geometry.index, points = [], edges = new Map();
      const corner = i => [at.getX(i), at.getZ(i)], key = p => p.map(v => v.toFixed(2)).join(',');
      const count = index?.count ?? at.count, low = -cm * UNITS;
      for (let i = 0; i < count; i += 3) {
        const [a, b, c] = [0, 1, 2].map(k => corner(index ? index.getX(i + k) : i + k));
        points.push(a[0], low, a[1], c[0], low, c[1], b[0], low, b[1]);
        for (const [p, q] of [[a, b], [b, c], [c, a]]) { const back = key(q) + '|' + key(p);
          if (edges.has(back)) edges.delete(back); else edges.set(key(p) + '|' + key(q), [p, q]); }
      }
      for (const [p, q] of edges.values()) points.push(p[0], 0, p[1], p[0], low, p[1], q[0], low, q[1], p[0], 0, p[1], q[0], low, q[1], q[0], 0, q[1]);
      const geometry = new Geometry().setAttribute('position', new Attribute(new Float32Array(points), 3));
      geometry.computeVertexNormals();
      const paint = level.world.material({ color: '#c9ced1', opacity: 1 });
      const mesh = new floor.constructor(geometry, paint); mesh.name = 'stand-slab';
      level.world.scene.add(mesh); level.slab = mesh;
    }

    floorMesh(level) {
      let best;
      level.world.structure.children.forEach(mesh => { if (!mesh.isMesh) return;
        mesh.geometry.computeBoundingBox(); const box = mesh.geometry.boundingBox;
        if (box.max.y === 0 && box.min.y === 0 && !best) best = mesh; });
      if (!best) throw Error('пол этажа не найден'); return best;
    }

    matrix(level) {
      const M = window.__classes.Matrix4;
      return new M().fromArray(window.__levels.levelMatrix(level.pose, UNITS, this.lift(level)));
    }
    /** Временное разнесение. Пристройка остаётся на месте вместе с первым этажом. */
    lift(level) { return level.pose.id === 'garage' ? 0 : this.gap * level.index; }
    shown() { return this.levels.filter(level => level.visible && (!this.only || this.only === level.id)); }

    /** Рамка всего показанного дома в сцене. */
    bounds() {
      let box; const V = this.vector();
      for (const level of this.shown()) {
        const matrix = this.matrix(level), floor = this.floorMesh(level).geometry;
        // Габарит по вершинам: рамка повёрнутого этажа была бы больше самого этажа.
        const at = floor.getAttribute('position');
        for (let i = 0; i < at.count; i++)
          for (const y of [level.slab ? -30 * UNITS : 0, level.section]) {
            const p = new V(at.getX(i), y, at.getZ(i)).applyMatrix4(matrix);
            box ??= { min: p.clone(), max: p.clone() }; box.min.min(p); box.max.max(p);
          }
      }
      return box;
    }
    vector() { return this.levels[0].world.scene.position.constructor; }

    /** Поставить камеру так, чтобы дом целиком поместился в кадр. */
    fit(yaw = 35, elevation = 35) {
      const C = window.__classes, box = this.bounds(), V = this.vector(), P = source.free.camera.constructor;
      const bounds = { x: box.min.x, y: box.min.z, w: box.max.x - box.min.x, h: box.max.z - box.min.z };
      const seed = new P(28, this.css.width / this.css.height, 1, 1e6);
      const a = yaw * Math.PI / 180, e = elevation * Math.PI / 180, far = Math.hypot(bounds.w, bounds.h, box.max.y) * 3;
      const centre = new V((box.min.x + box.max.x) / 2, 0, (box.min.z + box.max.z) / 2);
      seed.position.set(centre.x + Math.sin(a) * Math.cos(e) * far, Math.sin(e) * far, centre.z + Math.cos(a) * Math.cos(e) * far);
      seed.lookAt(centre); seed.updateMatrixWorld(true); seed.updateProjectionMatrix();
      const free = new C.Free(seed, UNITS, bounds, this.css.width / this.css.height);
      free.elevation = e; free.yaw = a;
      free.fit(bounds, box.max.y, true, this.css.width / this.css.height);
      this.free = free; this.clip = new (free.camera.matrix.constructor)();
      return this.update();
    }
    update() {
      const box = this.bounds(), Box = this.floorMesh(this.levels[0]).geometry.boundingBox.constructor;
      this.camera = this.free.update(this.css.width / this.css.height, new Box(box.min, box.max));
      return this.camera;
    }

    /** Камера в координатах этажа: та же проекция, тот же буфер глубины. */
    local(level) {
      const camera = level.camera ??= new this.camera.constructor();
      camera.matrixAutoUpdate = false; camera.matrixWorldAutoUpdate = false;
      camera.matrixWorld.copy(this.matrix(level)).invert().multiply(this.camera.matrixWorld);
      camera.matrix.copy(camera.matrixWorld); camera.matrix.decompose(camera.position, camera.quaternion, camera.scale);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      camera.near = this.camera.near; camera.far = this.camera.far;
      camera.projectionMatrix.copy(this.camera.projectionMatrix); camera.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse);
      return camera;
    }

    /** Слои не пересекаются по высоте, поэтому порядок от дальнего к ближнему задаёт только высота камеры. */
    ordered() {
      const y = this.camera.position.y / UNITS, floor = level => level.pose.H + this.lift(level);
      return this.shown().map(level => { const low = floor(level), high = low + level.section / UNITS;
        return { level, away: y > high ? y - high : y < low ? low - y : 0 }; }).sort((a, b) => b.away - a.away).map(row => row.level);
    }

    draw({ moving = false } = {}) {
      const { renderer } = this; renderer.info.reset();
      renderer.setRenderTarget(null); renderer.setClearColor(0xeef1f3, 1); renderer.clear(true, true, true);
      const now = performance.now();
      for (const level of this.ordered()) {
        const camera = this.local(level), { world, source } = level;
        if (world.cut) { world.cut.pose(camera, moving, true, now); world.tickCut(now); }
        if (level.markersDirty && !moving) { level.markersDirty = false;
          world.presentMarkers(source.markers, source.density, { camera, width: this.size.width, height: this.size.height }); }
        source.captions.update(this.css.height, source.density, now);
        renderer.render(world.scene, camera);
      }
    }
    /** Дождаться конца работы GPU, иначе время кадра видит только отправку команд. */
    finish() { const gl = this.renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.probe ??= new Uint8Array(4)); }
    pixels() {
      const gl = this.renderer.getContext(), { width, height } = this.size, data = new Uint8Array(width * height * 4);
      this.draw(); gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data); return data;
    }

    /** Экранная точка этажа, доли кадра. */
    project(level, x, y, height = 0) {
      const p = new (this.vector())(x * UNITS, height * UNITS, y * UNITS).applyMatrix4(this.matrix(level)).project(this.camera);
      return [(p.x + 1) / 2, (1 - p.y) / 2, p.z];
    }

    /** Точка на полу этажа под пикселем, в сантиметрах этажа. */
    floorPoint(level, u, v) {
      const V = this.vector(), camera = this.local(level);
      const near = new V(2 * u - 1, 1 - 2 * v, -1).unproject(camera), far = new V(2 * u - 1, 1 - 2 * v, 1).unproject(camera);
      const t = near.y / (near.y - far.y); if (!(t >= 0 && t <= 1)) return;
      near.lerp(far, t); return [near.x / UNITS, near.z / UNITS];
    }

    /** Ближний этаж решает первым. Его непрозрачные стены, пол и перекрытие тоже останавливают поиск. */
    pick(u, v, guard = true) {
      const output = this.picker ??= this.makePicker();
      for (const level of this.ordered().reverse()) {
        const tagged = [];
        if (guard) level.world.scene.traverseVisible(mesh => {
          if (!mesh.isMesh || mesh.userData.plan3dPick || mesh.userData.plan3dModel) return;
          const paints = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          if (paints.every(paint => !paint.transparent || paint.opacity >= 1)) { mesh.userData.plan3dPick = { id: '#solid' }; tagged.push(mesh); }
        });
        const id = output.pick({ scene: level.world.scene, camera: this.local(level) }, u, v, this.size, 1);
        for (const mesh of tagged) delete mesh.userData.plan3dPick;
        if (id === '#solid' || id === null) return { level: level.id, id: null };
        if (id !== undefined) return { level: level.id, id };
      }
    }
    makePicker() {
      const Output = window.__classes.output.constructor, output = Object.create(Output.prototype);
      const fresh = new Output(document); for (const name of Object.getOwnPropertyNames(fresh)) output[name] = fresh[name];
      output.renderer = this.renderer; output.rendererFor = () => this.renderer;
      this.renderer.autoClear = false; const own = Output.prototype.pick;
      output.pick = (...args) => { this.renderer.autoClear = true; try { return own.apply(output, args); } finally { this.renderer.autoClear = false; } };
      return output;
    }

    /** Кадр идентификаторов: видимые пиксели каждого устройства, тем же правилом, что и штатный выбор. */
    census({ alone = false, pixel } = {}) {
      const { renderer } = this, gl = renderer.getContext(), ids = [], made = [];
      const target = pixel ? this.pickTarget ??= new window.__classes.Target(1, 1) : null;
      const Basic = this.levels[0].slab?.material.constructor ?? this.floorMesh(this.levels[0]).material.constructor;
      renderer.setRenderTarget(target); renderer.setClearColor(0, 1); renderer.clear(true, true, true);
      for (const level of this.ordered()) {
        const camera = pixel ? this.crop(this.local(level), pixel) : this.local(level), scene = new window.__classes.Scene();
        level.world.scene.updateMatrixWorld(true);
        level.world.scene.traverseVisible(mesh => {
          if (!mesh.isMesh || !mesh.geometry.getAttribute('position')) return;
          const policy = mesh.userData.plan3dPick, id = policy?.id?.startsWith('stair:') ? undefined : policy?.id;
          if (!id && (alone || policy?.occludes === false && !mesh.userData.plan3dModel || mesh.userData.plan3dDerivedPaint)) return;
          const paints = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          if (!id && paints.some(paint => paint.transparent || !paint.visible || !paint.depthWrite)) return;
          const number = id ? ids.push(level.id + ':' + id) : 0;
          const paint = new Basic({ toneMapped: false, side: 2 });
          // Точное число в пикселе: сглаженные края не дают чужого номера, их отбрасывает проверка синего канала.
          paint.onBeforeCompile = shader => { shader.uniforms.standId = { value: [((number & 255)) / 255, (number >> 8) / 255, number ? 1 : 0] };
            shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 standId;\nvoid main() {').replace(/}\s*$/, 'gl_FragColor = vec4(standId, 1.); }'); };
          paint.customProgramCacheKey = () => 'stand-id';
          const copy = new mesh.constructor(mesh.geometry, paint); copy.matrixAutoUpdate = false; copy.matrix.copy(mesh.matrixWorld);
          scene.add(copy); made.push(paint);
        });
        renderer.render(scene, camera);
      }
      const { width, height } = pixel ? { width: 1, height: 1 } : this.size, data = new Uint8Array(width * height * 4), found = {};
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      for (let i = 0; i < data.length; i += 4) if (data[i + 2] === 255) { const id = ids[(data[i] | data[i + 1] << 8) - 1]; if (id) found[id] = (found[id] ?? 0) + 1; }
      for (const paint of made) paint.dispose(); renderer.setRenderTarget(null); renderer.setClearColor(0xeef1f3, 1);
      if (pixel) return Object.keys(found)[0] ?? null;
      this.idImage = { data, ids }; return found;
    }
    /** Предлагаемый выбор: один пиксель, все этажи, общая глубина. Работает и для перекрывающихся по высоте уровней. */
    pickHouse(u, v) { return this.census({ pixel: [u, v] }); }
    crop(source, [u, v]) {
      const { width, height } = this.size, x = Math.floor(u * width), y = Math.floor(v * height), camera = new source.constructor(), M = source.matrix.constructor;
      camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false; camera.matrix.copy(source.matrixWorld); camera.matrixWorld.copy(source.matrixWorld); camera.matrixWorldInverse.copy(source.matrixWorldInverse);
      camera.projectionMatrix.copy(new M().set(width, 0, 0, width - 2 * x - 1, 0, height, 0, 2 * y + 1 - height, 0, 0, 1, 0, 0, 0, 0, 1)).multiply(source.projectionMatrix);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); return camera;
    }
    idAt(u, v) { const { data, ids } = this.idImage, { width, height } = this.size, x = Math.floor(u * width), y = height - 1 - Math.floor(v * height), i = (y * width + x) * 4;
      return data[i + 2] === 255 ? ids[(data[i] | data[i + 1] << 8) - 1] : null; }

    /** Контрольный вариант: все этажи в одной сцене, поворот и высота заданы группой. */
    drawShared() {
      const { renderer } = this; this.root ??= new window.__classes.Scene(); this.root.matrixWorldAutoUpdate = true;
      for (const level of this.shown()) {
        const group = level.group ??= new window.__classes.Group(); group.matrixAutoUpdate = false; group.matrix.copy(this.matrix(level)); group.matrixWorldNeedsUpdate = true;
        const own = level.world.scene; group.add(own); this.root.add(group);
      }
      this.root.updateMatrixWorld(true); renderer.info.reset(); renderer.setRenderTarget(null); renderer.clear(true, true, true);
      for (const level of this.shown()) level.world.scene.onBeforeRender(renderer, level.world.scene, this.camera);
      renderer.setRenderTarget(null); renderer.clear(true, true, true); renderer.render(this.root, this.camera);
      const { width, height } = this.size, data = new Uint8Array(width * height * 4), gl = renderer.getContext(); gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    }
    unshare() { for (const level of this.levels) if (level.group) { level.group.remove(level.world.scene); level.world.scene.updateMatrixWorld(true); } this.root = undefined; }

    dispose() {
      for (const { world, source, slab } of this.levels) {
        world.scene.remove(source.captions.group); if (slab) { slab.geometry.dispose(); slab.material.dispose(); }
        world.dispose();
      }
      const memory = { ...this.renderer.info.memory };
      this.picker?.pickTarget.dispose(); this.pickTarget?.dispose(); this.renderer.dispose();
      this.renderer.forceContextLoss(); this.canvas.remove(); return memory;
    }
  }
  window.__stand = { capture, HouseView, UNITS, frame, until };
})();
