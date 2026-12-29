import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';
import { fixtureWallKey } from './fixtures/wall-key.mjs';
import { makeLargeHouseFixture } from './fixtures/large-house.mjs';
import { reportPageErrors } from './serve.mjs';

const { page, browser } = await startIsoPaintScene({
  width: 1280, height: 900,
  configureFixture: base => {
    Object.assign(base, makeLargeHouseFixture({ floors: 1, roomsPerFloor: 1, devices: 0, openings: 0,
      partitions: 0, columns: 0, decor: 0, stairs: 0 }));
    base.config.settings = { ...base.config.settings, volumetric_view: true };
    const space = base.config.spaces[0];
    const point = (column, row) => [(.05 + column * .09).toFixed(2), (.05 + row * .09).toFixed(2)].map(Number);
    space.rooms = Array.from({ length: 100 }, (_, index) => {
      const row = Math.floor(index / 10), column = index % 10;
      return { id: 'performance-room-' + index, name: 'Room ' + (index + 1),
        poly: [point(column, row), point(column + 1, row), point(column + 1, row + 1), point(column, row + 1)] };
    });
    const edges = new Map();
    for (const room of space.rooms) for (let i = 0; i < room.poly.length; i++) {
      const a = room.poly[i], b = room.poly[(i + 1) % room.poly.length], key = fixtureWallKey(a, b);
      edges.set(key, { a, b, key, cm: 12 });
    }
    space.walls = [...edges.values()];
    space.settings.time_lighting_3d = false;
    space.settings.show_names = false;
  },
});
try {
  await settleIsoPaint(page);
  const report = await page.evaluate(async () => {
    const card = window.__isoPaint, host = card._plan3dHost, world = host.world;
    const renderer = host.viewport.output.renderer, gl = renderer.getContext();
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const base = card._plan3dPresentation.world, space = card._spaceModel();
    const tiles = { material: 'tile', variant: 'square', cell_cm: [60, 60], color: '#b9977f', gloss: 'matte' };
    const rooms = space.rooms.map(room => ({ id: room.id, color: '#aaa6a0', opacity: 0,
      geometry: [[room.poly]], finish: tiles }));
    const walls = (space.wall_segments ?? []).filter(wall => wall.cm > 0).map(wall => ({
      ...wall, finish: { left: tiles, right: tiles, top: { ...tiles, material: 'paint' } },
    }));
    const architectureFinish = { scope: 'perf', walls, columns: [], openings: [], images: [] };
    const input = { ...base, rooms, architectureFinish };
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const camera = host.frame.camera.clone();
    const start = camera.position.clone();
    const sample = async (scene) => {
      world.present(scene);
      await world.ready();
      for (let i = 0; i < 3; i++) await frame();
      const elapsed = [], commands = [], textures = [], frameTimes = [];
      let stamp;
      for (let i = 0; i < 16; i++) {
        const timestamp = await frame();
        if (stamp !== undefined) frameTimes.push(timestamp - stamp);
        stamp = timestamp;
        const angle = .015 * (i - 8), cosine = Math.cos(angle), sine = Math.sin(angle);
        camera.position.set(start.x * cosine - start.z * sine, start.y, start.x * sine + start.z * cosine);
        camera.quaternion.copy(host.frame.camera.quaternion);
        camera.rotateY(-angle);
        camera.updateMatrixWorld(true);
        const t = performance.now();
        renderer.render(world.scene, camera);
        gl.finish();
        elapsed.push(performance.now() - t);
        commands.push(renderer.info.render.calls);
        textures.push(renderer.info.memory.textures);
      }
      const median = values => +[...values].sort((a, b) => a - b)[Math.floor(values.length / 2)].toFixed(2);
      return { renderMs: median(elapsed), frameIntervalMs: median(frameTimes), commands: median(commands), textures: Math.max(...textures) };
    };
    const bare = await sample(base);
    const painted = await sample(input);
    let elapsed = performance.now();
    world.present({ ...input, architectureFinish: { ...architectureFinish, walls: walls.map((wall, index) => !index
      ? { ...wall, finish: { ...wall.finish, left: { ...tiles, color: '#23644b' } } } : wall) } });
    elapsed = +(performance.now() - elapsed).toFixed(2);
    return { rooms: rooms.length, walls: walls.length, renderer: gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
      viewport: [innerWidth, innerHeight], bare, painted, coatedWallColorChangeMs: elapsed };
  });
  if (await reportPageErrors()) throw new Error('Uncaught browser exception during benchmark');
  console.log(JSON.stringify(report, null, 2));
} finally { await browser.close(); }
