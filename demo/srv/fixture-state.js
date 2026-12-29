// A small wire fixture, not a second backend validator. Payloads are cloned at
// the boundary so an optimistic client cannot mutate the saved server document.
function copyStripAtPosition(strip, markerId, position) {
  const lengths = strip.points.slice(1).map(([x, y], index) => {
    const [previousX, previousY] = strip.points[index];
    return Math.hypot(x - previousX, y - previousY);
  });
  let remaining = lengths.reduce((sum, length) => sum + length, 0) / 2;
  for (const [index, length] of lengths.entries()) {
    if (length && remaining <= length) {
      const [startX, startY] = strip.points[index];
      const [endX, endY] = strip.points[index + 1];
      const t = remaining / length;
      const dx = position.x - (startX + (endX - startX) * t);
      const dy = position.y - (startY + (endY - startY) * t);
      return { ...strip, id: `led-copy-${markerId}`, marker: markerId,
        points: strip.points.map(([x, y]) => [x + dx, y + dy]) };
    }
    remaining -= length;
  }
  throw new Error('LED strip needs distinct points');
}

export function createFixtureStore(config, layout, emit = () => {}, {
  markerHistory = false, externalScreens = false, coordinateApi = null, tvMount = false, configRevision = 1, layoutRevision = 1,
} = {}) {
  let cfg = structuredClone(config), positions = structuredClone(layout);
  let configRev = configRevision, layoutRev = layoutRevision;
  let optimizeBackup = null;
  // #1073 is a wire/lifecycle fixture, not the production delta validator.
  // Real conflict/ACL/file/paired-write behavior is covered by HA tests.
  const commands = new Map(), receipts = new Map();
  const pair = () => ({ config: structuredClone(cfg), layout: structuredClone(positions) });
  const reply = token => ({ ...pair(), config_rev: configRev, layout_rev: layoutRev, ...(token ? { history_token: token } : {}) });
  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const screenEvent = (before, value, baseRev) => {
    if (!externalScreens || !value.settings?.external_screens || equal(before.settings?.external_screens,value.settings.external_screens)) return undefined;
    const omit = cfg => ({...cfg,settings:Object.fromEntries(Object.entries(cfg.settings||{}).filter(([key])=>key!=='external_screens'))});
    return equal(omit(before),omit(value)) ? {external_screens_update:{version:1,base_rev:baseRev,value:structuredClone(value.settings.external_screens)}} : undefined;
  };
  const changed = (kind, data, keepOptimize = false) => {
    if (!keepOptimize) optimizeBackup = null;
    const event = `houseplan_${kind}_updated`, rev = kind === 'config' ? configRev : layoutRev;
    if (data) emit(event, rev, data); else emit(event, rev);
  };
  const cas = (message, rev) => {
    if ((rev && !Object.hasOwn(message, 'expected_rev'))
      || (Object.hasOwn(message, 'expected_rev') && message.expected_rev !== rev)) {
      const error = new Error('changed on the server; reload the saved revision');
      error.code = 'conflict'; throw error;
    }
  };
  return {
    get configRev() { return configRev; },
    get layoutRev() { return layoutRev; },
    pushConfig(value) { const event=screenEvent(cfg,value,configRev); cfg = structuredClone(value); configRev++; changed('config',event); return configRev; },
    pushLayout(value) { positions = structuredClone(value); layoutRev++; changed('layout'); return layoutRev; },
    handle(m, registryEntities = []) {
      switch (m.type) {
        case 'houseplan/config/get': return { config: structuredClone(cfg), rev: configRev, can_write: true, device_contact_api: 1, plan_graph_api: 1,
          ...(coordinateApi === 1 ? { coordinate_api: coordinateApi } : {}),
          ...(externalScreens ? { external_screens_api: 3, external_screens_events_api: 1 } : {}),
          ...(markerHistory ? { device_history_api: 1 } : {}),
          ...(tvMount ? { furniture_workstation_api: 1, furniture_tv_mount_api: 1 } : {}) };
        case 'houseplan/layout/get': return { layout: structuredClone(positions), rev: layoutRev,
          can_optimize_undo: !!optimizeBackup, undo_kind: optimizeBackup ? 'optimize' : null };
        // Wire storage only: the real optimizer/guards still run in the product.
        case 'houseplan/plan/optimize':
        case 'houseplan/plan/optimize_undo': {
          cas({ expected_rev: m.expected_config_rev }, configRev);
          cas({ expected_rev: m.expected_layout_rev }, layoutRev);
          const undo = m.type.endsWith('_undo');
          if (undo && !optimizeBackup) throw Object.assign(new Error('no Optimize backup'), { code: 'undo_unavailable' });
          const target = undo ? optimizeBackup : { config: m.config, layout: m.layout };
          const next = structuredClone(target);
          optimizeBackup = undo ? null : pair();
          cfg = next.config; positions = next.layout;
          configRev++; layoutRev++;
          changed('config', undefined, true); changed('layout', undefined, true);
          return { ok: true, ...reply(), can_undo: !!optimizeBackup };
        }
        case 'houseplan/marker/copy': {
          if(markerHistory && receipts.has(m.operation_id))return structuredClone(receipts.get(m.operation_id));
          const before=pair();
          cas({ expected_rev: m.expected_config_rev }, configRev);
          cas({ expected_rev: m.expected_layout_rev }, layoutRev);
          const target = structuredClone(cfg), marker = structuredClone(m.marker);
          const own = m.source_binding.startsWith('entity:') ? [m.source_binding.slice(7)]
            : registryEntities.filter(row => row.device_id === m.source_binding.slice(7) && !row.disabled_by).map(row => row.entity_id);
          target.markers ||= [];
          if (target.markers.some(row => row.id === marker.id) || positions[marker.id]) throw new Error('duplicate copy id');
          for (const controller of target.markers) if (controller.id !== m.source_id && !controller.removed
            && controller.controls?.some(id => id === `marker:${m.source_id}` || own.includes(id))) {
            controller.controls = [...controller.controls, `marker:${marker.id}`];
          }
          const source = target.markers.find(row => row.id === m.source_id);
          if (source && Object.hasOwn(source, 'height_cm')) marker.height_cm = source.height_cm;
          const strips = target.spaces?.find(space => space.id === marker.space)?.led_strips;
          const sourceStrip = strips?.find(strip => strip.marker === m.source_id && strip.active !== false);
          if (sourceStrip) strips.push(copyStripAtPosition(sourceStrip, marker.id, m.position));
          // #1778: a copy looks the way its source looks now.
          const decor = target.spaces?.find(space => space.id === marker.space)?.decor;
          const lamp = decor?.find(item => item.light?.marker === m.source_id && item.light.active);
          if (lamp) decor.push({ ...structuredClone(lamp), id: `lamp-copy-${marker.id}`, x: m.position.x - lamp.w / 2, y: m.position.y - lamp.h / 2,
            light: { marker: marker.id, active: true } });
          target.markers.push(marker);
          cfg = target; positions = { ...positions, [marker.id]: structuredClone(m.position) };
          configRev++; layoutRev++; changed('config'); changed('layout');
          if(markerHistory && m.operation_id) {
            commands.set(m.operation_id,{before,after:pair()});
            receipts.set(m.operation_id,reply(m.operation_id));
          }
          return reply(markerHistory ? m.operation_id : null);
        }
        case 'houseplan/marker/history/retain': {
          if(!markerHistory)return undefined;
          for(const token of commands.keys())if(!m.tokens.includes(token))commands.delete(token);
          return {ok:true};
        }
        case 'houseplan/marker/history': {
          if(!markerHistory)return undefined;
          if(receipts.has(m.operation_id))return structuredClone(receipts.get(m.operation_id));
          cas({ expected_rev:m.expected_config_rev },configRev);cas({ expected_rev:m.expected_layout_rev },layoutRev);
          let token=m.token;
          if(m.action==='delete') {
            const before=pair(),ids=new Set(m.targets.map(t=>t.id));
            cfg=structuredClone(cfg);positions=structuredClone(positions);
            cfg.markers=cfg.markers.flatMap(marker=>!ids.has(marker.id)?[marker]:marker.binding==='virtual'?[]
              :[{id:marker.id,binding:marker.binding,removed:true,hidden:true}]);
            for(const marker of cfg.markers)if(marker.controls)marker.controls=marker.controls.filter(edge=>!ids.has(edge.slice(7)));
            for(const id of ids) {delete positions[id];if(cfg.settings?.marker_area_snapshot)delete cfg.settings.marker_area_snapshot[id];}
            for(const space of cfg.spaces)for(const strip of space.led_strips||[])if(ids.has(strip.marker))Object.assign(strip,{marker:null,active:true});
            token=m.operation_id;commands.set(token,{before,after:pair()});
          } else {
            const command=commands.get(token);
            if(!command)throw Object.assign(new Error('history expired'),{code:'device_history_unavailable'});
            const target=command[m.action==='undo'?'before':'after'];cfg=structuredClone(target.config);positions=structuredClone(target.layout);
          }
          configRev++;layoutRev++;changed('config');changed('layout');
          const result=reply(token);receipts.set(m.operation_id,result);return structuredClone(result);
        }
        case 'houseplan/config/set': {
          cas(m, configRev);
          if (m.contact_layout) cas({expected_rev:m.expected_layout_rev},layoutRev);
          const next = structuredClone(m.config);
          const nextPositions=m.contact_layout ? {...positions,...structuredClone(m.contact_layout)} : positions;
          const configChanged=!equal(next,cfg),layoutChanged=!equal(nextPositions,positions);
          const event = screenEvent(cfg,next,configRev);
          // Publish neither half before both CAS checks and both candidates exist.
          cfg=next;positions=nextPositions;
          if(configChanged)configRev++;
          if(layoutChanged)layoutRev++;
          if(configChanged)changed('config',event);
          if(layoutChanged)changed('layout');
          return { ok: true, rev: configRev,...(m.contact_layout?{layout_rev:layoutRev,contact_layout:structuredClone(m.contact_layout)}:{}) };
        }
        case 'houseplan/layout/set': {
          cas(m, layoutRev);
          if(Object.hasOwn(m,'expected_config_rev'))cas({expected_rev:m.expected_config_rev},configRev);
          const next = structuredClone(m.layout);
          if (!equal(next, positions)) { positions = next; layoutRev++; changed('layout'); }
          return { ok: true, rev: layoutRev };
        }
        case 'houseplan/layout/update': {
          const next = structuredClone(m.pos);
          if (!equal(next, positions[m.device_id])) {
            positions = { ...positions, [m.device_id]: next }; layoutRev++; changed('layout');
          }
          return { ok: true, rev: layoutRev };
        }
        case 'houseplan/layout/delete': {
          let rev = null;
          if (Object.hasOwn(positions, m.device_id)) {
            const next = { ...positions }; delete next[m.device_id]; positions = next;
            rev = ++layoutRev; changed('layout');
          }
          return { ok: true, rev };
        }
        default: return undefined;
      }
    },
  };
}

export function createServiceRecorder(perform) {
  const calls = [];
  const callService = async (...args) => {
    calls.push(structuredClone(args));
    return perform(...args);
  };
  return { calls, callService };
}
