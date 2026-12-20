/** Issue #258: both persisted midpoint keys resolve one lossless T-junction. */
import { readFileSync } from 'node:fs';
import { launch, checkAll, finish } from './serve.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';

const fixture = JSON.parse(readFileSync(
  new URL('../test/fixtures/258-wall-key-roundtrip.json', import.meta.url), 'utf8',
));
const cases=[];
for(const [variant,key] of [['canonical',fixture.canonical_key],['affected',fixture.affected_key]]){
  const legacy=structuredClone(fixture.space);legacy.walls[0].key=key;
  const physical=await currentCoordinateFixture({config:{spaces:[legacy],markers:[]},layout:{}});
  cases.push({variant,legacy,space:physical.config.spaces[0],scale:physical.coordinateScales[legacy.id]});
}
const { page, browser } = await launch({ width: 1500, height: 900 }, 1);
await prepareDesktopControls(page);

const result = await page.evaluate(async ({cases,node}) => {
  const out = {};
  const card = window.__card;
  const root = () => card.shadowRoot || card.renderRoot;
  const frame = () => new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(done)));
  const settle = async () => {
    await window.__hpTest.settled();
    while (card._modeTransitionBusy) await frame();
    await frame();
  };
  const update = async (structural = false) => {
    if (structural) {
      card._cfgEpoch++;
      card._modelCache = null;
      card._frame = null;
      card._wallUnionCache = null;
      card._physicalBodiesCache = null;
      card._lightBarrierCache = null;
      card._isoGeometryCache.clear();
    }
    card.requestUpdate();
    await settle();
  };

  for (const {variant,legacy,space,scale} of cases) {
    await window.__hpTest.setMode('view');
    await window.__hpTest.setServerConfig(cfg=>({...cfg,spaces:[space],markers:[]}));
    await window.__hpTest.setLayout({});
    await window.__hpTest.switchSpace(space.id);
    await window.__hpHarnessProjection(card, 'flat');
    await window.__hpTest.setMode('plan');
    card._tool = 'select';
    await update(true);

    const prefix = `${variant}_`;
    const persisted = JSON.stringify(card._serverCfg.spaces[0]);
    const path = root().querySelector('[data-hp="wall"]');
    const planD = path?.getAttribute('d') || '';
    const canonical = card._wallUnionGeometry();
    const joint = new DOMPoint(node[0]*1000*scale,node[1]*1000*scale);
    const verticalArm = new DOMPoint(joint.x,joint.y-12*scale);
    out[`${prefix}fixture_loaded`] = card._spaceModel()?.rooms.length === 2
      && card._spaceWalls.length === 2;
    out[`${prefix}plan_uses_canonical_path`] = !!planD && canonical?.d === planD;
    out[`${prefix}node_remains_filled`] = !!path?.isPointInFill(joint);
    out[`${prefix}incident_arm_remains_filled`] = !!path?.isPointInFill(verticalArm);
    out[`${prefix}paper_remains_solid`] = !!canonical?.paperD
      && !!root().querySelector('.hp-paper');

    const model = card._spaceModel();
    const polys = model.rooms.map((room) => ({ r: room, poly: room.poly }));
    const barriers = card._lightBarriers(model, polys, card._physicalBodiesR(model));
    out[`${prefix}light_uses_same_masonry`] = barriers.masonryGeometry.flat(2).length > 0
      && barriers.occluders.length > 0 && !!barriers.fingerprint;

    await window.__hpTest.setMode('view');
    await update(false);
    out[`${prefix}view_matches_plan`] = root().querySelector('[data-hp="wall"]')
      ?.getAttribute('d') === planD;
    card._hoverRoom = { space: space.id, room: model.rooms[0] };
    const hover = card._roomHoverPaths(model);
    out[`${prefix}clean_floor_consumer_present`] = !!hover?.fillD && !!hover.outlineD;
    card._hoverRoom = null;

    const kioskBefore = card._config.kiosk;
    card._config.kiosk = true;
    await update(false);
    out[`${prefix}kiosk_matches_plan`] = root().querySelector('[data-hp="wall"]')
      ?.getAttribute('d') === planD;
    card._config.kiosk = kioskBefore;
    await update(false);

    await customElements.whenDefined('houseplan-space-card');
    const staticCard = document.createElement('houseplan-space-card');
    const baseCall = card.hass.callWS.bind(card.hass);
    staticCard.setConfig({
      type: 'custom:houseplan-space-card', space: space.id, show_button: false,
    });
    staticCard.hass = { ...card.hass, callWS: async (message) => {
      if (message.type === 'houseplan/config/get') {
        // The read-only card must still accept the original archived key.
        return { config:{...structuredClone(card._serverCfg),spaces:[legacy]},rev:1 };
      }
      if (message.type === 'houseplan/layout/get') return { layout: {}, rev: 1 };
      return baseCall(message);
    } };
    document.body.appendChild(staticCard);
    const started = Date.now();
    while (!staticCard.renderRoot?.querySelector('[data-hp="wall"]')
      && Date.now() - started < 6000) {
      await new Promise((done) => setTimeout(done, 60));
    }
    await staticCard.updateComplete;
    out[`${prefix}static_matches_plan`] = staticCard.renderRoot
      ?.querySelector('[data-hp="wall"]')?.getAttribute('d') === planD;
    staticCard.remove();
    await window.__hpHarnessProjection(card, 'iso');
    await window.__hpEnsureHarnessIsoRuntime(card);
    await update(false);
    out[`${prefix}hidden_iso_uses_masonry`] = !!root().querySelector('canvas[data-hp-plan-3d]')
      && card._isoSource().build().walls.flat(2).length > 0;
    out[`${prefix}render_never_writes_config`] = JSON.stringify(
      card._serverCfg.spaces[0],
    ) === persisted;
  }
  return out;
}, {cases,node:fixture.node});

checkAll(result);
await finish(browser, result);
