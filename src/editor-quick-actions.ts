import { html, nothing } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { unitInput } from './editors/form-kit';
import { cmToField } from './wall-thickness';
import type { HouseplanEditorRuntime } from './houseplan-editor-runtime';
import type { EditorMenuItem } from './editor-context-menu';
import type { EditorSecondaryModel } from './editor-secondary';

/** Draft values belong to this selection only. Submit the number and scope together
 * so toggling the checkbox after typing never commits the wall separately. */
function wallThickness(rt: HouseplanEditorRuntime, kind: 'contour' | 'partition', id: string, contextId: string) {
  const h = rt.host, space = h._spaceModel();
  const wall = (kind === 'contour' ? space?.wall_segments : space?.partitions)?.find(w => w.id === id);
  if (!space || !wall) return nothing;
  const rooms = kind === 'contour' ? space.rooms.filter(room => room.wall_ids?.includes(id)) : [];
  const initial = cmToField(wall.cm, h._imperial);
  const scopeLabel = h._t('editor.quick_wall_entire_room');
  const save = h._t('btn.save');
  const apply = (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    rt._runEditorContext(contextId, () => {
      const owner = rt.properties.identity;
      if (owner?.kind !== kind || owner.objectId !== id || rt.properties.panelOpen || h._editorSecondaryDialogBlocked) return;
      const input = form.querySelector<HTMLInputElement>('input[type=number]')!;
      if (!input.value || !input.validity.valid) {
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        rt._showPhysicalRange(100);
        return;
      }
      const allRoom = !!form.querySelector('input[type=checkbox]:checked');
      const roomId = form.querySelector('select')?.value ?? rooms[0]?.id ?? null;
      if (allRoom && !rooms.some(r => r.id === roomId)) return;
      const cm = input.value === initial ? wall.cm : input.valueAsNumber * (h._imperial ? 2.54 : 1);
      if (!allRoom && cm === wall.cm) return;
      rt.applyWallThickness({
        source: kind === 'contour' ? { kind: 'room' } : { kind: 'partition', id },
        a: wall.a, b: wall.b, roomId,
      }, cm, allRoom);
    });
  };
  return keyed(contextId + ':' + h._imperial, html`<form class="wall-inline" novalidate @submit=${apply}>
    <label class="wall-value"><span>${h._t('wallthick.field')}</span>
      ${unitInput({ fieldId: 'selection-wall-thickness', value: initial,
        min: 0, max: 100 / (h._imperial ? 2.54 : 1), step: 'any',
        unit: h._t(h._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'),
        ariaLabel: rt.properties.t('thickness'),
        onInput: (_, input) => input.removeAttribute('aria-invalid') })}
    </label>
    ${rooms.length ? html`<div class="wall-scope">
      <label><input data-hp="field" data-field="wall-entire-room" type="checkbox" />${scopeLabel}</label>
      ${rooms.length > 1 ? html`<hp-settings-select>
        <select data-hp="field" data-field="wall-target-room" aria-label=${h._t('room.default_name')}>
          ${rooms.map(r => html`<option value=${r.id}>${r.name || h._t('room.default_name')}</option>`)}
        </select>
      </hp-settings-select>` : nothing}
    </div>` : nothing}
    <button type="submit" class="btn on" data-hp="action" data-action="selection-wall-apply"
      aria-label=${save} data-hp-tooltip=${save}><ha-icon icon="mdi:check"></ha-icon></button>
  </form>`);
}

const icons: Record<string, string> = {
  properties: 'mdi:tune', settings: 'mdi:tune', 'room-settings': 'mdi:tune',
  hinges: 'mdi:swap-horizontal', side: 'mdi:swap-vertical', delete: 'mdi:delete-outline', resize: 'mdi:resize',
  split: 'mdi:call-split', merge: 'mdi:vector-combine', 'label-size': 'mdi:format-size', 'reset-label': 'mdi:restore',
  copy: 'mdi:content-copy', visibility: 'mdi:eye-off-outline', bind: 'mdi:link-variant', unbind: 'mdi:link-variant-off',
  icon: 'mdi:lightbulb-outline', clear: 'mdi:selection-off', distance: 'mdi:ruler', reset: 'mdi:image-refresh-outline',
  finish: 'mdi:check', cancel: 'mdi:close',
};

/** Same commands and policy as the menus, presented within the existing editor tray. */
export function compactSelection(rt: HouseplanEditorRuntime): EditorSecondaryModel | null {
  const h = rt.host, p = rt.properties;
  if (p.wide || p.panelOpen || !h._canEdit || h._kiosk || h._ledEditor?.tool) return null;
  const contextId = h._editorSecondaryContextId;
  const identity = p.identity, led = h._ledEditor;
  const short: Record<string, string> = {
    settings: h._t('editor.quick_settings'), 'room-settings': h._t('editor.quick_settings'),
    hinges: p.t('hinge'), side: h._t('editor.quick_opening_side'),
    resize: h._t('editor.quick_resize'), split: h._t('markup.split'), merge: h._t('markup.merge'),
    'label-size': h._t('editor.quick_label_size'), 'reset-label': h._t('btn.reset'),
    bind: h._t('editor.quick_link'), unbind: h._t('editor.quick_unlink'), icon: h._t('editor.quick_show_icon'),
    distance: h._t('decor.set_distance'), reset: h._t('btn.reset'),
    visibility: h._t('marker.hide'), copy: p.t('duplicate'), delete: h._t('btn.delete'),
  };
  function bar(kind: string, label: string, items: EditorMenuItem[]): EditorSecondaryModel | null {
    if (!items.length) return null;
    const roomId = p.roomSelection?.id ?? h._resize.selectedRoomId;
    const anchor =
      kind === 'device' ? '[data-hp="device"][data-selected="true"]' :
      kind === 'opening' ? '[data-opening-selected] .op-outline' :
      kind === 'stair' ? '[data-hp="stair-frame"]' :
      kind === 'column' || kind === 'partition' ? '.physical-hit.selected' :
      kind === 'contour' ? '.hp-prop-wall-band' :
      kind === 'group' ? '.hp-prop-group-selection' :
      kind === 'backdrop' ? '.bdframe' :
      kind === 'led' ? (h._mode === 'plan' && led?.sel
        ? `.led-passive [data-led-strip="${CSS.escape(led.sel)}"] .led-core`
        : '.led-selected') :
      kind === 'roof' && h._roofWindows.selected ? `[data-hp="roof-window"][data-id="${CSS.escape(h._roofWindows.selected.id)}"] [data-hp="roof-aperture"]` :
      roomId && kind === 'room-resize' ? `[data-hp="room-resize"][data-room="${CSS.escape(roomId)}"]:not(.disabled)` :
      roomId && (kind === 'room' || kind === 'room-label')
        ? `[data-hp="room-label"][data-id="${CSS.escape(roomId)}"]` : undefined;
    return {
      contextId, kind: 'selection', layout: 'actions', selectionAnchor: anchor,
      ariaLabel: h._t('editor.context_actions', { object: label }),
      content: html`<div class="decor-selection-actions">
        ${kind === 'led' && led ? keyed(contextId + ':' + led.nodeIndex + ':' + h._imperial,
          led.compactNodeHeight(h._t(h._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'))) : nothing}
        <div class="editor-quick count-${items.length}" data-selection=${kind}>
          ${items.map(item => {
            const title = typeof item.label === 'string' ? item.label : short[item.key];
            const icon = item.key === 'visibility' && device?.hidden ? 'mdi:eye-outline' : icons[item.key];
            return html`<button class="btn ${item.key === 'delete' ? 'danger' : 'ghost'}" data-hp="action"
              data-action=${item.action ?? kind + '-' + item.key} aria-label=${title}
              data-led-action=${kind === 'led' ? item.key : nothing}
              data-hp-tooltip=${item.title || title} ?disabled=${item.disabled}
              @click=${() => rt._runEditorContext(contextId, () => {
                if (!item.disabled && !p.panelOpen && !h._editorSecondaryDialogBlocked) item.invoke();
              })}>
              <ha-icon icon=${icon}></ha-icon><span>${short[item.key] ?? item.label}</span>
            </button>
            ${item.key === 'properties' && (kind === 'contour' || kind === 'partition') && identity
              ? wallThickness(rt, kind, identity.objectId, contextId) : nothing}`;
          })}
        </div>
      </div>`,
    };
  }
  const action = (key: string, label: string, invoke: () => void, name?: string): EditorMenuItem =>
    ({ key, label, invoke, action: name });
  const properties = (id: string, name?: string) =>
    action('properties', h._t('btn.properties'), () => p.openCompact(id), name);
  const remove = (invoke: () => void, name?: string) => action('delete', h._t('btn.delete'), invoke, name);
  const device = h._mode === 'devices' && identity?.kind === 'device' && h._selId
    ? h._devices.find(d => d.id === h._selId && d.space === h._space && !d.marker?.removed) : undefined;
  if (h._mode === 'decor') {
    if (identity?.kind === 'decor-group') return bar('group', h._t('editor.quick_selection'), [
      properties(identity.objectId), action('clear', h._t('device_inbox.clear_selection'), () => p.selectDecorIds([])),
    ]);
    const g = rt.backdropGesture;
    if (identity?.kind === 'backdrop' && h._decorTool === 'backdrop' && g.rect && !g.calibration) {
      return bar('backdrop', h._t('decor.backdrop'), [
        properties(identity.objectId), action('distance', h._t('decor.set_distance'), () => p.invoke(() => g.startDistance(h._imperial))),
        ...(g.transformed && !g.active ? [action('reset', h._t('decor.backdrop_reset'), () => g.resetTransform())] : []),
      ]);
    }
    return null; // A single decor object also has layer and mounting controls.
  }
  if (led?.sel && (h._mode === 'devices' || h._tool === 'select')) {
    const id = led.sel, strip = led.contextTarget(id);
    if (!strip) return null;
    // In Plan, a strip can be selected over the stairs. Route and binding changes belong to Devices.
    if (h._mode === 'plan') return bar('led', strip.name, [properties(id)]);
    return bar('led', strip.name, led.contextActions(id));
  }
  if (device) {
    if (device.hidden) short.visibility = h._t('marker.show');
    short.delete = h._t('editor.quick_remove');
    const items = rt.deviceCopy.contextItems(device, undefined, true);
    return bar('device', device.name, items.map(item => item.key === 'delete'
      ? { ...item, label: h._t('editor.quick_remove_device') } : item));
  }
  if (h._mode !== 'plan') return null;
  const id = identity?.objectId;
  if (h._tool === 'resize' && h._resize.selectedRoomId) {
    const roomId = h._resize.selectedRoomId;
    return bar('room-resize', h._t('markup.resize'), [
      rt.roomMenu.actions(roomId)[0],
      action('finish', h._t('editor.quick_finish'), () => rt._activateMarkupTool('select')),
    ]);
  }
  if (h._tool !== 'select') return null;
  const roof = h._roofWindows;
  if (roof.selected) return roof.compactOpen ? null : bar('roof', h._t('roof.title'), [
    action('properties', h._t('btn.properties'), () => roof.openCompact()), remove(() => roof.remove()),
  ]);
  if (id && identity?.kind === 'opening') return bar('opening', p.t('opening_settings'), rt.openingMenu.actions(id));
  if (id && identity?.kind === 'contour') return bar('contour', h._t('editor.quick_contour_wall'), [
    properties(id),
  ]);
  const sel = h._physicalSel;
  if (sel) {
    const partition = sel.kind === 'partition';
    return bar(sel.kind, h._t(partition ? 'markup.partition' : 'markup.column'), [
      properties(sel.id, 'physical-properties'),
      remove(() => void rt._deletePhysicalSelection(), 'physical-delete'),
    ]);
  }
  const stair = rt.stairs.selected;
  if (stair) return bar('stair', h._t('markup.stairs'), [
    action('settings', h._t('stairs.properties'), () => rt.stairs.openProperties(stair)),
    remove(() => rt.stairs.deleteSelected()),
  ]);
  const pick = p.roomSelection;
  if (pick) {
    const label = h._spaceModel()?.rooms.find(r => r.id === pick.id)?.name || h._t('room.default_name');
    if (pick.label) return bar('room-label', label, rt.editorTargetCommands({ kind: 'room-label', id: pick.id, label }));
    return bar('room', label, rt.roomMenu.actions(pick.id));
  }
  return null;
}
