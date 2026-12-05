import test from 'node:test';
import assert from 'node:assert/strict';
import { areaLqi, buildDevices } from '../test-build/devices.js';
import { deviceLqi } from '../test-build/device-signal.js';
import {
  projectedTapAction, resolveToggleIntent, toggleCommandEntityIds, toggleDefaultDomain, toggleEntityCandidates,
} from '../test-build/device-toggle.js';
import { mapTopologies, normalizeZhaTopology, resolveMappedTopologyHover } from '../test-build/zigbee-topology.js';

const ieee = '00:12:4b:00:00:00:00:01';
const coordinatorIeee = '00:12:4b:00:00:00:00:02';
const [left, right, diagnostic] = ['light.hall_left', 'light.hall_right', 'sensor.relay_lqi'];
const radioKey = 'zha:zha:00124b0000000001';
const topology = normalizeZhaTopology([
  { ieee: coordinatorIeee, device_reg_id: 'coordinator', nwk: 0, device_type: 'Coordinator' },
  { ieee, device_reg_id: 'relay', nwk: 1, device_type: 'EndDevice',
    neighbors: [{ ieee: coordinatorIeee, relationship: 'Parent', lqi: 180 }] },
], 1);
const marker = (id, binding, options = {}) => ({
  id, binding, space: 'floor', area: 'hall', room_id: 'hall-room', x: .23, y: .61, ...options,
});
const saved = marker('wall-switch', 'device:relay', { toggle_entity: right, icon: 'mdi:light-switch' });

function frame(split, markers, overrides = {}) {
  const devices = {
    relay: { id: 'relay', name: 'Two-channel switch', identifiers: [['zha', ieee]] },
    coordinator: { id: 'coordinator', name: 'Coordinator', identifiers: [['zha', coordinatorIeee]] },
    repeater: { id: 'repeater', name: 'Repeater', via_device_id: 'relay' },
  };
  if (split) for (const number of [1, 2]) {
    const id = 'channel-' + number;
    devices[id] = { id, name: 'Channel ' + number, parent_device_id: 'relay', identifiers: [['zha', ieee + '-' + number]] };
  }
  const entities = Object.fromEntries([
    [left, split ? 'channel-1' : 'relay', {}],
    [right, split ? 'channel-2' : 'relay', overrides.channel],
    [diagnostic, 'relay', { disabled_by: 'integration', entity_category: 'diagnostic' }],
  ].map(([entity_id, device_id, settings]) => [entity_id, { entity_id, device_id, platform: 'zha', ...settings }]));
  const reading = lqi => ({ lqi, provider: 'zha', available: true, observed_at: 1, measurement_at: null });
  const hass = {
    devices, entities, states: Object.fromEntries([left, right].map(id => [id, { state: 'off', attributes: {} }])),
    services: { light: { turn_on: {}, turn_off: {} }, cover: { open_cover: {} }, switch: { turn_on: {} } },
    zigbeeLqi: { relay: reading(180), coordinator: reading(60) },
  };
  if (overrides.parentEntity) {
    const { id, state, attributes = {}, category } = overrides.parentEntity;
    entities[id] = { entity_id: id, device_id: 'relay', platform: 'zha', entity_category: category };
    hass.states[id] = { state, attributes };
  }
  const registry = { devices, entities, authoritative: true };
  const plan = buildDevices({
    hass, registry, markers, areaToSpace: { hall: 'floor' }, settings: { filter_seeded: true },
    excluded: new Set(), showAll: false, firstSpaceId: 'floor', loc: key => key,
  });
  const byId = id => plan.find(item => item.id === id);
  const intent = id => resolveToggleIntent({ hass, devices: plan, device: byId(id) });
  const targets = id => toggleCommandEntityIds(intent(id)?.command ?? null);
  return { hass, registry, plan, byId, intent, targets };
}

test('#1678 a saved marker still toggles its exact channel after HA moves it to a child', () => {
  const persisted = structuredClone(saved);
  const before = frame(false, [saved]);
  const after = frame(true, [saved]);
  for (const view of [before, after]) {
    assert.deepEqual(view.byId(saved.id).marker, persisted);
    assert.equal(view.byId(saved.id).icon, saved.icon);
    assert.equal(view.byId(saved.id).hidden, false);
    assert.deepEqual(view.targets(saved.id), [right]);
  }
  assert.deepEqual(after.byId(saved.id).entities, [], 'children do not become own states');
  assert.deepEqual(toggleEntityCandidates(after.byId(saved.id)).sort(), [left, right]);
  const disabled = frame(true, [saved], { channel: { disabled_by: 'user' } });
  assert.deepEqual(disabled.targets(saved.id), [], 'a disabled saved channel must not switch the other channel');
  assert.deepEqual(saved, persisted);
});

test('#1678 a parent with multiple channels needs a choice before any service call', () => {
  const automatic = marker('auto', 'device:relay', { tap_action: 'toggle' });
  const view = frame(true, [automatic]);
  assert.deepEqual(toggleEntityCandidates(view.byId('auto')).sort(), [left, right]);
  assert.equal(view.intent('auto').noneReason, 'choose-channel');
  assert.deepEqual(view.targets('auto'), []);
  assert.deepEqual(frame(true, [{ ...automatic, toggle_entity: left }]).targets('auto'), [left]);
});

test('#1678 child channels preserve the parent action and default unless explicitly selected', () => {
  const automatic = marker('auto', 'device:relay');
  const explicit = { ...automatic, tap_action: 'toggle' };
  const cover = { id: 'cover.blind', state: 'closed', attributes: { supported_features: 1 } };
  const fixture = parentEntity => ({ parentEntity, channel: { disabled_by: 'user' } });

  const closed = frame(true, [explicit], fixture(cover));
  assert.equal(closed.intent('auto').command?.service, 'open_cover');
  assert.deepEqual(closed.targets('auto'), [cover.id]);

  const unavailable = frame(true, [explicit], fixture({ ...cover, state: 'unavailable' }));
  assert.equal(unavailable.intent('auto').noneReason, 'unavailable');
  assert.deepEqual(unavailable.targets('auto'), []);

  const light = { id: 'light.own', state: 'off' };
  assert.deepEqual(frame(true, [automatic], fixture(light)).targets('auto'), [light.id]);
  assert.deepEqual(frame(true, [{ ...explicit, toggle_entity: left }], fixture(cover)).targets('auto'), [left]);
  const stale = frame(true, [{ ...explicit, toggle_entity: right }], fixture(cover));
  assert.equal(stale.intent('auto').noneReason, 'choose-channel');
  assert.deepEqual(stale.targets('auto'), []);

  const ownSwitch = frame(true, [automatic], fixture({ id: 'switch.own', state: 'off' })).byId('auto');
  assert.equal(projectedTapAction(ownSwitch.tapAction, toggleDefaultDomain(ownSwitch)), 'info');

  const measurement = { id: diagnostic, state: '180' };
  const savedWithMeasurement = frame(true, [saved], { parentEntity: measurement });
  assert.equal(savedWithMeasurement.byId(saved.id).primary, diagnostic);
  assert.deepEqual(savedWithMeasurement.targets(saved.id), [right]);
  assert.equal(frame(true, [explicit], { parentEntity: measurement }).intent('auto').noneReason, 'choose-channel');
});

test('#1678 a remaining configuration switch cannot replace a channel automatically', () => {
  const auxiliary = { id: 'switch.relay_child_lock', state: 'off', category: 'config' };
  const fixture = { parentEntity: auxiliary };
  const automatic = marker('auto', 'device:relay', { tap_action: 'toggle' });
  const view = frame(true, [automatic], fixture);
  assert.equal(view.byId('auto').primary, auxiliary.id);
  assert.equal(view.intent('auto').noneReason, 'choose-channel');
  assert.deepEqual(view.targets('auto'), []);
  assert.deepEqual(frame(true, [saved], fixture).targets(saved.id), [right]);

  const explicit = { ...automatic, toggle_entity: auxiliary.id };
  assert.deepEqual(frame(true, [explicit], fixture).targets('auto'), [auxiliary.id]);
});

test('#1678 all placed channels have one radio reading and route, with or without the parent marker', () => {
  const aliases = [
    marker('left-channel', 'device:channel-1'),
    marker('right-entity', 'entity:' + right),
  ];
  const coordinator = marker('coordinator-marker', 'device:coordinator');
  const repeater = marker('unrelated-repeater', 'device:repeater');
  for (const parent of [[], [saved]]) {
    const view = frame(true, [...parent, ...aliases, coordinator, repeater]);
    const [mapped] = mapTopologies([topology], view.plan, view.registry);
    const representative = parent.length ? saved.id : aliases[0].id;
    assert.equal(mapped.placements.get(radioKey)?.markerId, representative);
    assert.equal(mapped.placements.size, 2, 'one relay and one coordinator');
    assert.equal(areaLqi(view.hass, view.plan, 'hall'), 120, 'both radios get one vote in the average');
    for (const alias of [...parent, ...aliases]) {
      assert.equal(deviceLqi(view.hass, view.byId(alias.id)), 180);
      assert.deepEqual(mapped.hoverNodes.get(alias.id)?.map(node => node.nodeKey), [radioKey]);
      const hover = resolveMappedTopologyHover([mapped], 'floor', alias.id);
      assert.equal(hover.originMarkerId, representative);
      assert.deepEqual(hover.lines.map(line => line.neighborMarkerId), [coordinator.id]);
    }
    assert.equal(deviceLqi(view.hass, view.byId(repeater.id)), null);
    assert.equal(mapped.hoverNodes.has(repeater.id), false);
  }
});
