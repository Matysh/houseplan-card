import { CM_PER_PLAN_UNIT } from '../../physical-coordinates';
import type { CatalogItem } from '../../furniture-catalog';
import { railingSides } from '../../stair-railing-options';
import { CANVAS_LIMIT, NORM_W } from '../../canvas-constants';
import { canEditOpeningFeatures, windowOpeningFeatures, motionOpeningFeatures } from '../../opening-features';
import { effectiveSwingDoorPosition } from '../../opening-symbol-placement';
import { planRect } from '../../space-geometry';
import type { DevItem, LedStripModel, Marker, OpeningCfg, PartitionCfg, RoomCfg, WallColumnCfg, WallSegmentEntry } from '../../types';
import type { DecorShape } from '../decor/types';
import { decorStyleOf } from '../decor/geometry';
import { decorSelectionMembers, homogeneousDecorKind } from '../decor/selection';
import { decorGroupColorState } from '../decor/group-edit';
import { markerHeightLimitCm } from '../../marker-height';
import { stairCut, STAIR_FINISHES, stairVisualStyle, type Stair, type StairVisualStyle } from '../../stairs';
import type { PropertiesIdentity } from './controller';
import type { PropertiesField, PropertiesGroup, PropertiesSurface, PropertiesAction } from './surface';
import type { PropertiesString } from './strings';
import type { ModelFinish } from '../../model-finishes';
import { decorPropertiesBox, canonicalPropertiesAngle, type PropertiesBackdrop } from './transforms';
import { freePartitionEnds, propertiesContourRooms } from './physical';
import type { OpeningDimension } from '../../opening-dimensions';
import { ceilingLampElevation, furnitureVerticalSize } from '../../furniture-height';
import { isTelevision, tvDiagonalChoices, tvHeightCm } from '../../tv-size';
import { openingHeightBounds, openingHeightDefault, openingDialogVerticalFields, openingSpanDefaultHeight } from '../../opening-dialog-model';
import { isoDisplayWallHeight, isoWallSectionHeightCm } from '../../iso-projection';
import { WALL_CUT_BOUNDS } from '../scene-height-input';

export interface PropertiesSpace extends PropertiesBackdrop {
  id: string; title: string; plan_url?: string; settings?: Record<string, unknown>;
  rooms?: RoomCfg[];
  partitions?: PartitionCfg[]; wall_segments?: WallSegmentEntry[]; wall_columns?: WallColumnCfg[];
  openings?: OpeningCfg[]; decor?: DecorShape[]; stairs?: Stair[]; led_strips?: LedStripModel[];
}
export type PropertiesTarget =
  | { kind: 'partition'; value: PartitionCfg }
  | { kind: 'contour'; value: WallSegmentEntry }
  | { kind: 'column'; value: WallColumnCfg }
  | { kind: 'opening'; value: OpeningCfg }
  | { kind: 'stair'; value: Stair }
  | { kind: 'device'; value: DevItem; marker?: Marker }
  | { kind: 'led'; value: LedStripModel; device?: DevItem }
  | { kind: 'decor'; value: DecorShape }
  | { kind: 'decor-group'; value: DecorShape[] }
  | { kind: 'backdrop'; value: PropertiesSpace };

/** Stable IDs resolve against current state, never the rendered DevItem snapshot. */
export function resolvePropertiesTarget(
  identity: PropertiesIdentity, space: PropertiesSpace, devices: readonly DevItem[], markers: readonly Marker[],
): PropertiesTarget | null {
  if (identity.spaceId !== space.id) return null;
  const id = identity.objectId;
  if (identity.kind === 'backdrop') return space.plan_url && id === space.id ? { kind: 'backdrop', value: space } : null;
  if (identity.kind === 'device') {
    const value = devices.find(d => d.id === id && d.space === space.id && !d.marker?.removed);
    const marker = markers.find(m => m.id === id && !m.removed);
    const binding = marker?.binding ?? (value?.bindingKind === 'virtual' ? 'virtual' : value ? `${value.bindingKind}:${value.bindingRef}` : '');
    return value && binding === identity.binding ? { kind: 'device', value, marker } : null;
  }
  if (identity.kind === 'led') {
    const value = space.led_strips?.find(s => s.id === id && s.active !== false);
    if (!value || (identity.binding ?? '') !== (value.marker ?? '')) return null;
    return { kind: 'led', value, device: devices.find(d => d.id === value.marker && d.space === space.id && !d.marker?.removed) };
  }
  if (identity.editor === 'plan') {
    if (identity.kind === 'partition') { const value = space.partitions?.find(x => x.id === id); return value ? { kind: 'partition', value } : null; }
    if (identity.kind === 'contour') { const value = space.wall_segments?.find(x => x.id === id); return value ? { kind: 'contour', value } : null; }
    if (identity.kind === 'column') { const value = space.wall_columns?.find(x => x.id === id); return value ? { kind: 'column', value } : null; }
    if (identity.kind === 'opening') { const value = space.openings?.find(x => x.id === id);
      return value && (identity.binding === undefined || identity.binding === JSON.stringify(value.host ? [value.host.kind,value.host.id] : null))
        ? { kind: 'opening', value } : null; }
    if (identity.kind === 'stair') { const value = space.stairs?.find(x => x.id === id); return value ? { kind: 'stair', value } : null; }
  }
  if (identity.editor === 'decor') {
    if (identity.kind === 'decor-group') {
      const value = decorSelectionMembers(space.decor ?? [], identity.objectIds ?? []);
      return value && value.length > 1 ? { kind: 'decor-group', value } : null;
    }
    const value = space.decor?.find(x => x.id === id && x.kind === identity.kind);
    return value ? { kind: 'decor', value } : null;
  }
  return null;
}

export interface PropertiesCatalogContext {
  nodeIndex?: number;
  language?: string;
  space: PropertiesSpace;
  t(key: PropertiesString, vars?: Record<string, string | number>): string;
  position(device: DevItem): { x: number; y: number };
  textBox(shape: DecorShape): { w: number; h: number };
  fontCm(shape: DecorShape): number;
  imageName(asset: string): string;
  /** #1778: the lamp a device is shown as, and what its automatic height is now. */
  lamp?(device: DevItem): { item: Extract<DecorShape, { kind: 'furniture' }>; elevation: number; text: string } | undefined;
  lampRow?(shape: DecorShape): { row?: { name?: string; settings: boolean }; elevation?: number } | undefined;
  furnitureItem?(shape: Extract<DecorShape, { kind: 'furniture' }>): CatalogItem | undefined;
  textName?(shape: DecorShape): string;
  openingReference: OpeningDimension | null;
  openingSides: [string, string];
  openingPlacementSides?: [string, string];
  openingRooms?: readonly string[];
  openingFeaturesApi?: number | null;
  sceneHeightsEditable?: boolean;
  spanHeightEditable?: boolean;
  wallSegmentHeightEditable?: boolean;
  stairFallback?: StairVisualStyle;
  ratioLocked: boolean;
}
const number = (key: string, label: PropertiesString, value: number, unit: PropertiesField['unit'] = 'cm',
  extra: Partial<PropertiesField> = {}): PropertiesField => ({ key, label, value, unit, ...extra });
const disabled = (key: string, label: PropertiesString, unit: PropertiesField['unit'] = 'cm'): PropertiesField =>
  ({ key, label, unit, value: null, mode: 'disabled' });
const action = (key: string, label: PropertiesString, icon: string, reason?: PropertiesString): PropertiesAction =>
  ({ key, label, icon, ...(reason ? { disabled: reason } : {}) });
const color = (key: string, label: PropertiesString, c: string, opacity: number): PropertiesField =>
  ({ key, label, value: { color: c, opacity }, control: 'color' });
const choice = (key: string, label: PropertiesString, value: string | boolean,
  options: { value: string; label: string }[], wide = true): PropertiesField =>
  ({ key, label, value, options, control: 'choices', wide });

/** All families keep the same three groups; only non-empty type groups exist. */
export function propertiesCatalog(target: PropertiesTarget | null, context: PropertiesCatalogContext): PropertiesSurface {
  const { t, space } = context, factor = CM_PER_PLAN_UNIT;
  const lamp = target?.kind === 'device' ? context.lamp?.(target.value) : undefined;
  if (target?.kind === 'device' && lamp) {
    // The device is the lamp: same fields, same patches as the background editor.
    const model = propertiesCatalog({ kind: 'decor', value: lamp.item }, context);
    const groups = model.groups.map(group => ({ ...group, fields: group.fields.flatMap(field =>
      field.key === 'w' || field.key === 'h'
        ? [{ ...field, label: field.key === 'w' ? 'width' as const : 'height' as const, mode: 'readonly' as const }]
        : ['stroke', 'width_cm', 'light_device', 'light_unlink', 'light_settings', 'furniture_height'].includes(field.key) ? []
          : field.key === 'furniture_elevation' ? [{ ...field, placeholder: Math.round(lamp.elevation), label: 'light_elevation' as PropertiesString }] : [field]) }))
      .map(group => group.key === 'appearance' ? { ...group, title: 'appearance' as PropertiesString, hint: undefined, initiallyCollapsed: false }
        : group.key === 'features' ? { ...group, title: 'light_lamp' as PropertiesString, fields: [...group.fields,
          { key: 'light_change', label: 'light_change' as PropertiesString, value: '', control: 'action' as const, wide: true, action: 'light-change', icon: 'swap' },
          { key: 'settings', label: 'device_settings' as PropertiesString, value: '', control: 'action' as const, wide: true, action: 'settings' }] } : group);
    return { title: target.value.name, meta: `${model.title} · ${lamp.text}`, groups,
      actions: [action('copy', 'copy', 'copy'), action('delete', 'delete', 'delete')] };
  }
  const finishRows=(slots:readonly ModelFinish[],shape:Extract<DecorShape,{kind:'model3d'|'furniture'}>)=>
    slots.map((slot):PropertiesField=>({key:'surface_'+slot.key,label:('finish_'+slot.key.split('.')[1]) as PropertiesString,
      value:'', control:'material',wide:true,material:{slot,maps:{material_colors:shape.material_colors,
        material_modes:shape.material_modes,material_patterns:shape.material_patterns}}}));
  const railSelector = (value:string, descending = false): PropertiesField => ({key:'stair_railing',
    label:descending ? 'stair_railing_down' : 'stair_railing', control:'select',wide:true,value,
    options:railingSides.map(side=>({value:side,label:t(`rail_${side}`)}))});
  const bounds = CANVAS_LIMIT * factor;
  const numericPos = (key: 'x' | 'y', value: number, readonly = false): PropertiesField =>
    number(key, key === 'x' ? 'center_x' : 'center_y', value * factor, 'cm', { min: -bounds, max: bounds, ...(readonly ? { mode: 'readonly' } : {}) });
  let title = t('empty'), kind: PropertiesString | null = null, variant = '';
  let position: PropertiesField[] = [disabled('x', 'center_x'), disabled('y', 'center_y')];
  let geometry: PropertiesField[] = [disabled('w', 'width'), disabled('h', 'height'), disabled('angle', 'angle', '°'), disabled('scale', 'scale', '%')];
  let appearance: PropertiesField[] = [
    { ...disabled('stroke', 'stroke'), control: 'color' }, { ...disabled('fill', 'fill'), control: 'color' },
    disabled('stroke_width', 'stroke_width'), disabled('line_style', 'line_style', ''),
  ];
  let positionHint: PropertiesString | undefined = target ? 'center_hint' : 'empty_hint';
  let geometryHint: PropertiesString | undefined;
  const features: PropertiesField[] = [];
  let featureTitle: PropertiesString | undefined, featureHint: PropertiesString | undefined;
  let actions: PropertiesAction[] = [action('delete', 'delete', 'delete', 'empty_hint')];
  const angle = (value: number, readonly = false, label: PropertiesString = 'angle') => number('angle', label,
    label === 'icon_angle' ? value : canonicalPropertiesAngle(value), '°', { ...(readonly ? { mode: 'readonly' as const } : {}) });
  const reflection = (value: { flip_h?: boolean; flip_v?: boolean }): void => {
    features.push({ key: 'flip_h', label: 'horizontal', value: value.flip_h === true, control: 'toggle', section: 'reflection', icon: 'flip_h' },
      { key: 'flip_v', label: 'vertical', value: value.flip_v === true, control: 'toggle', icon: 'flip_v' });
  };
  if (target) {
    actions = [action('delete', 'delete', 'delete')];
    if (target.kind === 'partition' || target.kind === 'contour') {
      const wall = target.value;
      kind = target.kind === 'partition' ? 'wall' : 'contour';
      const freedom = target.kind === 'partition' ? freePartitionEnds(target.value, [...(space.partitions ?? []), ...(space.wall_segments ?? [])]) : [false, false];
      position = (['a', 'b'] as const).flatMap((end, index) => ([0, 1] as const).map(axis =>
        number(`${end}${axis}`, target.kind === 'contour' ? end === 'a' ? axis === 0 ? 'point_a_x' : 'point_a_y' : axis === 0 ? 'point_b_x' : 'point_b_y'
          : end === 'a' ? axis === 0 ? 'start_x' : 'start_y' : axis === 0 ? 'end_x' : 'end_y', wall[end][axis] * factor, 'cm',
          { min: -bounds, max: bounds, ...(freedom[index] ? {} : { mode: 'readonly', reason: target.kind === 'contour' ? 'contour_hint' : 'connected_hint' }) })));
      geometry = [number('length', 'length', Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]) * factor, 'cm', { mode: 'readonly' }),
        number('cm', 'thickness', wall.cm, 'cm', { min: 0, max: 100 }),
        ...(context.wallSegmentHeightEditable ? [{
          key: 'height_cm', label: 'height', value: wall.height_cm ?? null, unit: 'cm',
          min: WALL_CUT_BOUNDS[0], max: WALL_CUT_BOUNDS[1], placeholder: isoWallSectionHeightCm(space),
        } as const] : []),
        angle(canonicalPropertiesAngle(Math.atan2(wall.b[1] - wall.a[1], wall.b[0] - wall.a[0]) * 180 / Math.PI), true), disabled('scale', 'scale', '%')];
      // A room is a draft scope, never a property persisted on the wall.
      if (target.kind === 'contour') {
        const owners = (space.rooms ?? []).filter(room => room.id && room.wall_ids?.includes(wall.id));
        if (owners.length) geometry.splice(2, 0, {
          key: 'wall_scope', label: 'wall_scope', control: 'select', wide: true, value: '',
          options: owners.map(room => ({ value: room.id!, label: room.name || room.id! })),
        });
      }
      positionHint = target.kind === 'contour' ? 'contour_context' : freedom.every(Boolean) ? undefined : 'connected_hint';
      geometryHint = target.kind === 'contour' ? 'contour_geometry_hint' : 'wall_hint';
      if (target.kind === 'contour') actions[0].disabled = 'contour_delete_reason';
    } else if (target.kind === 'column') {
      kind = 'column'; const column = target.value;
      position = [numericPos('x', column.center[0]), numericPos('y', column.center[1])];
      geometry = [number('cm', column.shape === 'circle' ? 'diameter' : 'side', column.cm, 'cm', { min: 1, max: 150 }), disabled('h', 'height'),
        column.shape === 'square' ? angle(column.angle ?? 0) : disabled('angle', 'angle', '°'), disabled('scale', 'scale', '%')];
      featureTitle = 'column'; features.push(choice('shape', 'shape', column.shape, ['square', 'circle'].map(key => ({ value: key, label: t(key as PropertiesString) }))));
    } else if (target.kind === 'opening') {
      const opening = target.value; kind = opening.type;
      actions = [{ ...action('opening-settings', 'opening_settings', 'settings'), wide: true },
        { ...action('delete', 'delete', 'delete'), wide: true }];
      position = [numericPos('x', opening.x, true), numericPos('y', opening.y, true)];
      const ref = context.openingReference;
      position.push({ key: 'gap', label: ref?.source === 'host-end' ? 'wall_end_gap' : 'corner_gap',
        value: ref ? ref.distance / NORM_W * factor : null, unit: 'cm', min: 0, max: bounds * 2, wide: true,
        ...(!ref ? { mode: 'readonly', reason: 'gap_unavailable' } as const : {}) });
      positionHint = ref ? 'gap_hint' : 'gap_unavailable';
      geometry = [number('length', 'opening_width', opening.length * factor, 'cm', { min: 20, max: 600, step: 5 }), disabled('h', 'height'), angle(opening.angle, true), disabled('scale', 'scale', '%')];
      geometryHint = 'opening_hint';
      if (context.sceneHeightsEditable) {
        const passage = opening.type === 'passage' && !!context.spanHeightEditable;
        for (const field of openingDialogVerticalFields(opening.type, passage)) {
          const [min, max] = openingHeightBounds(field);
          const vertical: PropertiesField = {
            allowToCeiling: passage, key:field,label:field === 'height_cm' ? 'vertical_height' : 'sill_height',
            value:opening[field] ?? null,unit:'cm',min,max,
            placeholder:passage ? openingSpanDefaultHeight(opening.host, space) : openingHeightDefault(opening.type,field,space.settings),
          };
          if (field === 'height_cm') geometry[1] = vertical;
          else geometry.push(vertical);
        }
      }
      if (opening.type !== 'passage') {
        featureTitle = opening.type === 'door' ? 'door_features' : opening.type;
        if (opening.type === 'door') features.push({ key: 'light_transparent', label: 'light_transparent', value: opening.light_transparent === true, control: 'toggle', wide: true });
        const swing = effectiveSwingDoorPosition(opening);
        const slidingDoor = opening.type === 'door' && motionOpeningFeatures(opening)?.mechanism === 'slide';
        const placement = context.openingPlacementSides ?? context.openingSides;
        if (swing !== undefined) features.push({ key: 'flip_h', label: 'hinge', value: opening.flip_h === true, control: 'toggle', icon: 'swap', wide: true });
        const window = windowOpeningFeatures(opening);
        features.push(choice('flip_v', slidingDoor ? 'placement_side' : 'opening_side',
          window ? window.side === 'positive' : opening.flip_v === true,
          (slidingDoor ? placement : context.openingSides).map((label, i) => ({ value: String(!!i), label }))));
        if (swing !== undefined) features.push({ key: 'swing_position', label: 'swing_position', value: swing,
          control: 'select', wide: true, options: [
            { value: 'auto', label: t('swing_auto') },
            { value: 'negative', label: placement[0] },
            { value: 'positive', label: placement[1] },
            { value: 'center', label: t('swing_center') },
          ] });
      }
    } else if (target.kind === 'stair') {
      const stair = target.value; kind = stair.kind;
      position = [numericPos('x', stair.x), numericPos('y', stair.y)];
      geometry = [stair.kind === 'straight' ? number('length', 'length', stair.length * factor, 'cm', { min: 30, max: 10000 }) : number('radius', 'radius', stair.radius * factor, 'cm', { min: 30, max: 10000 }),
        stair.kind === 'straight' ? number('w', 'width', stair.width * factor, 'cm', { min: 30, max: 10000 }) : disabled('h', 'height'), angle(stair.angle), disabled('scale', 'scale', '%')];
      geometry.unshift(railSelector(stair.railing ?? 'none',
        stair.kind === 'spiral' && stair.descending));
      const visual = stairVisualStyle(stair, context.stairFallback);
      appearance = [color('stroke', 'stroke', visual.color, visual.opacity), color('fill', 'fill', visual.fillColor, visual.fillOpacity), disabled('stroke_width', 'stroke_width'), disabled('line_style', 'line_style', '')];
      featureTitle = kind;
      appearance.push(...Object.entries(STAIR_FINISHES).map(([key,color]): PropertiesField => ({
        key:'finish_'+key, label:('finish_'+key.split('.')[1]) as PropertiesString,
        value:stair.material_colors?.[key] ?? color, control:'finish',
      })));
      const directions = stair.kind === 'straight' ? [['forward', 'up'], ['backward', 'down']] : [['clockwise', 'clockwise'], ['counterclockwise', 'counterclockwise']];
      if (stair.kind === 'spiral') features.push(choice('stair_travel', 'direction', stair.descending ? 'down' : 'up',
        [{ value: 'up', label: t('up') }, { value: 'down', label: t('down') }]));
      features.push(choice('direction', stair.kind === 'spiral' ? 'winding' : 'direction', stair.direction,
        directions.map(([value, key]) => ({ value, label: t(key as PropertiesString) }))));
      if (stair.kind === 'straight' && stair.direction === 'forward') {
        features.push({
          key: 'stair_undercut', label: 'stair_shape', value: stair.undercut === true ? 'open' : 'solid',
          control: 'select', wide: true,
          options: [{ value: 'solid', label: t('stair_solid') }, { value: 'open', label: t('stair_undercut') }],
        });
      }
      const down = stair.kind === 'spiral' ? stair.descending : stair.direction === 'backward';
      features.push({key:'stair_height', label:down ? 'stair_depth' : 'stair_height', value:stair.height_cm ?? null, unit:'cm',
        min:1, max:10000, reason:down ? 'stair_depth_hint' : 'stair_height_hint',
        placeholder:isoDisplayWallHeight(space as Parameters<typeof isoDisplayWallHeight>[0]) / isoDisplayWallHeight() * 140, wide:true});
      if (stair.kind === 'straight' && down) {
        const {full,min,length} = stairCut(stair);
        features.push({key:'stair_cut', label:'stair_cut', unit:'cm', min, max:full, wide:true,
          value:stair.opening_cm == null ? null : length, placeholder:full, reason:'stair_cut_hint'});
        featureHint = 'stair_cut_hint';
      }
    } else if (target.kind === 'device') {
      kind = 'device'; title = target.value.name;
      const pos = context.position(target.value);
      const ghost = target.value.bindingStatus?.kind === 'ha_disabled';
      position = [numericPos('x', pos.x), numericPos('y', pos.y)]; positionHint = 'device_hint';
      geometry[2] = angle(target.marker?.angle ?? 0, false, 'icon_angle');
      geometry[3] = number('size', 'icon_scale', (target.marker?.size ?? 1) * 100, '%', { min: 50, max: 300, step: 10 });
      geometry[2].min = 0; geometry[2].max = 355; geometry[2].step = 5;
      if (ghost) [...position, ...geometry].forEach(field => { if (!field.mode) { field.mode = 'readonly'; field.reason = 'ghost_reason'; } });
      geometryHint = 'device_size_hint'; featureHint = 'device_settings_hint';
      features.push({ key: 'settings', label: 'device_settings', value: '', control: 'action', wide: true, action: 'settings' });
      actions = [action('copy', 'copy', 'copy', ghost ? 'ghost_reason' : undefined), action('delete', 'delete', 'delete')];
    } else if (target.kind === 'led') {
      kind = 'led'; title = target.device?.name ?? t('led'); const points = target.value.points;
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      position = [numericPos('x', (Math.min(...xs) + Math.max(...xs)) / 2, true), numericPos('y', (Math.min(...ys) + Math.max(...ys)) / 2, true)];
      const length = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
      geometry[0] = number('length', 'led_length', length * factor, 'cm', { mode: 'readonly' });
      positionHint = 'led_position'; geometryHint = 'led_hint'; featureHint = 'led_device_hint'; const orphan = !target.device;
      features.push({ key: 'settings', label: 'device_settings', value: '', control: 'action', wide: true, ...(orphan ? { mode: 'disabled', reason: 'orphan_strip_reason' } : {}) });
      actions = [action('copy', 'copy', 'copy', orphan ? 'orphan_strip_reason' : undefined), action('display_device', 'display_device', 'settings', orphan ? 'orphan_strip_reason' : undefined)];
    } else if (target.kind === 'backdrop') {
      kind = 'backdrop'; const rect = planRect(target.value);
      try { title = decodeURIComponent(new URL(target.value.plan_url!, 'https://houseplan.invalid').pathname.split('/').pop() || '') || t('backdrop'); } catch { title = t('backdrop'); }
      position = [numericPos('x', (rect.x + rect.w / 2) / NORM_W), numericPos('y', (rect.y + rect.h / 2) / NORM_W)];
      geometry = [number('w', 'width', rect.w / NORM_W * factor, 'cm'), number('h', 'height', rect.h / NORM_W * factor, 'cm'), angle(rect.angle ?? 0), disabled('scale', 'scale', '%')];
      appearance[2] = number('opacity', 'opacity', (target.value.plan_opacity ?? 1) * 100, '%', { min: 0, max: 100 });
      positionHint = 'backdrop_hint'; featureHint = 'reset_hint'; features.push({ key: 'reset', label: 'reset_backdrop', value: '', control: 'action', action: 'reset', icon: 'reset', wide: true });
      actions = [action('delete', 'delete', 'delete', 'backdrop_delete_reason')];
    } else if (target.kind === 'decor-group') {
      const members = target.value, sameKind = homogeneousDecorKind(members);
      title = t('selection_count', { count: members.length });
      positionHint = geometryHint = 'group_single_only';
      const single = (field: PropertiesField): PropertiesField => ({ ...field, value: null, mode: 'disabled', reason: 'group_single_only' });
      position = position.map(single); geometry = geometry.map(single);
      if (sameKind === 'line') geometry[0] = single(disabled('length', 'length'));
      if (sameKind === 'text') geometry[3] = single(disabled('size_cm', 'font'));
      appearance = appearance.map(field => ({ ...single(field), reason: sameKind ? 'group_single_only' : 'group_incompatible' }));
      if (sameKind && sameKind !== 'image' && sameKind !== 'model3d') appearance[2] = single(disabled('width_cm', 'stroke_width'));
      for (const channel of ['stroke', 'fill'] as const) {
        const state = decorGroupColorState(members, channel);
        if (!state) continue;
        const index = channel === 'stroke' ? 0 : 1;
        appearance[index] = { key: channel, label: state.alphaOnly ? 'opacity' : sameKind === 'text' ? 'text_color' : channel,
          value: state, control: 'group-color', wide: true };
      }
      featureTitle = sameKind === 'model3d' ? 'model_3d' : sameKind ?? undefined;
      if (sameKind === 'rect' || sameKind === 'ellipse') features.push(single({ key: 'fill_enabled', label: 'fill', value: null, control: 'toggle' }));
      if (sameKind === 'text') features.push(single({ key: 'text', label: 'text', value: null, control: 'text', wide: true }));
      if (sameKind === 'furniture' || sameKind === 'image' || sameKind === 'model3d') {
        reflection({}); features.splice(0, features.length, ...features.map(single));
      }
      if (sameKind === 'image' || sameKind === 'model3d') features.push(single({key:'ratio',label:'keep_ratio',value:null,control:'toggle',icon:'link',section:'proportions',wide:true}));
      actions = [action('decor-front', 'bring_front', 'front', 'group_single_only'),
        action('decor-back', 'send_back', 'back', 'group_single_only'), action('delete', 'delete', 'delete', 'group_single_only')];
      if (sameKind === 'image') actions.unshift(action('replace', 'replace', 'image', 'group_single_only'));
    } else if (target.kind === 'decor') {
      const shape = target.value, box = decorPropertiesBox(shape, context.textBox(shape)); kind = shape.kind === 'model3d' ? 'model_3d' : shape.kind;
      position = [numericPos('x', box.x), numericPos('y', box.y)];
      geometry[2] = angle(box.angle);
      if (shape.kind === 'line') geometry[0] = number('length', 'length', box.w * factor, 'cm', { min: 1, max: bounds * 2 });
      else {
        const solid = shape.kind === 'furniture' || shape.kind === 'model3d';
        const min = shape.kind === 'rect' || shape.kind === 'ellipse' ? 1 : .1;
        geometry[0] = number('w', solid ? 'model_width' : 'width', box.w * factor, 'cm', { min, max: CANVAS_LIMIT });
        geometry[1] = number('h', solid ? 'model_depth' : 'height', box.h * factor, 'cm', { min, max: CANVAS_LIMIT });
      }
      if (shape.kind === 'text') {
        title = context.textName?.(shape) || t('text');
        geometry[0].mode = geometry[1].mode = 'readonly';
        geometry[3] = number('size_cm', 'font', context.fontCm(shape), 'cm', { min: .1, max: 2000 });
        positionHint = 'text_center_hint'; geometryHint = 'text_size_hint'; featureTitle = 'text';
        features.push({ key: 'text', label: 'text', value: shape.text, control: 'text', wide: true });
      }
      if (shape.kind === 'image') {
        appearance[2] = number('opacity', 'opacity', (shape.opacity ?? 1) * 100, '%', { min: 0, max: 100 });
        title = context.imageName(shape.asset_id) || t('image'); featureTitle = 'image_features'; positionHint = 'image_hint';
        reflection(shape); features.push({ key: 'ratio', label: 'keep_ratio', value: context.ratioLocked, control: 'toggle', icon: 'link', section: 'proportions', wide: true });
        actions = [action('replace', 'replace', 'image'), action('delete', 'delete', 'delete')];
      } else if (shape.kind === 'model3d') {
        title = shape.name; featureTitle = 'model_3d';
        appearance = [];
        reflection(shape);
        features.push(
          { key: 'ratio', label: 'keep_ratio', value: context.ratioLocked, control: 'toggle', icon: 'link', section: 'proportions', wide: true },
          number('model_height', 'model_height', shape.height_cm, 'cm', { min: .1, max: 10000, wide: true }),
          number('model_elevation', 'model_elevation', shape.elevation_cm, 'cm', { min: 0, max: 10000, wide: true }),
        );
      } else {
        const visual = decorStyleOf(shape);
        const furniture = shape.kind === 'furniture';
        appearance[0] = color('stroke', furniture ? 'furniture_plan_color' : shape.kind === 'text' ? 'text_color' : 'stroke', visual.color, visual.opacity);
        if (shape.kind !== 'text') appearance[2] = number('width_cm', furniture ? 'furniture_outline_width' : 'stroke_width', visual.widthCm, 'cm', { min: .1, max: 100 });
        if (shape.kind === 'rect' || shape.kind === 'ellipse') appearance[1] = {
          ...color('fill', 'fill', visual.fillColor, visual.fillOpacity), value: { color: visual.fillColor, opacity: visual.fillOpacity, noFill: !visual.fill },
        };
        if (shape.kind === 'line') appearance[3] = { key: 'line_style', label: 'line_style', value: shape.line_style ?? 'solid', control: 'select', options: ['solid', 'dashed'].map(value => ({ value, label: t(value as PropertiesString) })) };
        if (shape.kind === 'furniture') {
          featureTitle = 'furniture'; reflection(shape);
          const item = context.furnitureItem?.(shape);
          const name = item?.name?.[context.language === 'ru' ? 'ru' : 'en'];
          if (name) {
            const [subject, ...description] = name.split(', ');
            title = subject || name;
            const detail = description.join(', ');
            if (detail) variant = detail[0].toUpperCase() + detail.slice(1);
          }
          if (item?.stair_variants) geometry.unshift(railSelector(shape.railing ?? 'left'));
          if (item?.finishes?.length) appearance = [...appearance, ...finishRows(item.finishes, shape)];
          if (context.sceneHeightsEditable && isTelevision(shape)) {
            geometry.unshift({key:'tv_diagonal', label:'tv_diagonal', control:'select', wide:true,
              ...tvDiagonalChoices(shape.w * factor, value => t('tv_current', {value}))});
          }
          if (context.sceneHeightsEditable) {
            const vertical = furnitureVerticalSize({symbol:shape.symbol,workstation:shape.workstation}, item);
            if (isTelevision(shape)) vertical.height = tvHeightCm(shape.symbol, shape.w * factor);
            if (item?.light?.mount === 'ceiling') {
              vertical.height = item.height;
              vertical.elevation = ceilingLampElevation(isoWallSectionHeightCm(space), shape.height_cm ?? item.height);
            }
            features.push(
              {key:'furniture_height',label:'model_height',value:shape.height_cm ?? null,unit:'cm',
                min:.1,max:10000,placeholder:vertical.height,wide:true},
              {key:'furniture_elevation',label:'model_elevation',value:shape.elevation_cm ?? null,unit:'cm',
                min:0,max:10000,placeholder:context.lampRow?.(shape)?.elevation ?? vertical.elevation,wide:true},
            );
          }
          const row = context.lampRow?.(shape)?.row;
          if (row) features.push(...(row.name ? [
            { key: 'light_device', label: 'light_device', value: row.name, wide: true, control: 'text' as const, mode: 'readonly' as const },
            ...(row.settings ? [{ key: 'light_settings', label: 'device_settings', value: '', control: 'action' as const, wide: true, action: 'light-device' }] : []),
            { key: 'light_unlink', label: 'light_unlink', value: '', control: 'action' as const, wide: true, action: 'light-unlink', icon: 'unlink' },
          ] : [{ key: 'light_link', label: 'light_link', value: '', control: 'action' as const, wide: true, action: 'light-link', icon: 'link', section: 'light_device' }]) as PropertiesField[]);
        }
      }
      const atFront = space.decor?.[space.decor.length - 1]?.id === shape.id, atBack = space.decor?.[0]?.id === shape.id;
      actions = [
        ...actions.filter(item => item.key !== 'delete').map(item => ({ ...item, wide: true })),
        action('decor-front', 'bring_front', 'front', atFront ? 'already_front' : undefined),
        action('decor-back', 'send_back', 'back', atBack ? 'already_back' : undefined),
        action('decor-copy', 'duplicate', 'copy'),
        { ...action('delete', 'delete', 'delete'), wide: true },
      ];
    }
    if (title === t('empty') && kind) title = t(kind);
  }
  const furniturePlan = target?.kind === 'decor' && target.value.kind === 'furniture';
  const groups: PropertiesGroup[] = [
    { key: 'position', title: 'position', fields: position, hint: positionHint },
    { key: 'geometry', title: 'geometry', fields: geometry, hint: geometryHint },
    { key: 'appearance', title: furniturePlan ? 'furniture_plan' : 'appearance', fields: appearance,
      hint: furniturePlan ? 'furniture_outline_hint' : undefined, initiallyCollapsed: furniturePlan },
  ];
  if (features.length || featureHint) groups.push({ key: 'features', title: featureTitle,
    icon: target?.kind==='opening' ? target.value.type : target?.kind==='decor' ? (target.value.kind === 'model3d' ? 'model_3d' : target.value.kind) : undefined,
    fields: features, hint: featureHint });
  if (target?.kind === 'opening' && target.value.opening_features
      && !canEditOpeningFeatures(target.value.opening_features.version, context.openingFeaturesApi === undefined ? 1 : context.openingFeaturesApi)) {
    for (const group of groups) for (const field of group.fields) {
      field.mode = 'readonly'; field.reason = 'opening_features_unavailable';
    }
    for (const item of actions) item.disabled = 'opening_features_unavailable';
  }
  if (target?.kind === 'led') {
    const {points,heights_cm} = target.value;
    const closed = points.length >= 4 && points[0].every((v,i)=>v===points[points.length-1][i]);
    const nodes = closed ? points.slice(0,-1) : points;
    const index = Math.min(context.nodeIndex ?? 0,nodes.length-1);
    const max = markerHeightLimitCm(true,space);
    const common = target.device?.marker?.height_cm;
    groups.unshift({key:'led-node',icon:'geometry',hint:'led_node_hint',fields:[
      {key:'led_node',label:'led_node',control:nodes.length<=5?'choices':'select',wide:true,value:String(index),
        options:nodes.map((_,i)=>({value:String(i),label:nodes.length<=5 ? String(i+1) : t('led_node_number',{n:i+1})}))},
      {key:'led_height_'+index,label:'led_node_height',unit:'cm',min:-600,max,wide:true,reason:'led_node_hint',
        value:heights_cm?.[index]??null,placeholder:common!=null && common<=max ? common : +max.toFixed(2)}
    ]});
  }
  const owners = target?.kind === 'contour' ? propertiesContourRooms(target.value, space.rooms ?? []) : [];
  const meta = !target ? '' : target.kind === 'partition' ? t('wall_meta', {space:space.title})
    : target.kind === 'contour' ? owners.length ? t('contour_named_meta', {room: owners.join(' — '), space:space.title}) : t('contour_meta', {space:space.title})
    : variant ? `${variant} · ${space.title}`
    : target.kind === 'opening' && context.openingRooms?.length ? `${space.title} · ${context.openingRooms.join(' — ')}`
    : target.kind === 'decor-group' || target.kind === 'decor' && ['rect','ellipse','line'].includes(target.value.kind) ? t('decor_meta', {space:space.title})
    : `${kind ? t(kind) + ' · ' : ''}${space.title}`;
  return { title, meta, groups, actions };
}
