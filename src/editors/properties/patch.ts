import { planLengthFromCm, RENDER_UNITS_PER_CM } from '../../physical-coordinates';
import { isRailingSide } from '../../stair-railing-options';
import { resizeTv, TV_DIAGONALS } from '../../tv-size';
import {parseSurfaceEdit,editSurface} from '../../furniture-patterns';
import { CANVAS_LIMIT } from '../../canvas-constants';
import { validFinishKey, validFinishColor } from '../../model-finishes';
import { windowOpeningFeatures } from '../../opening-features';
import { effectiveSwingDoorPosition, swingDoorPosition } from '../../opening-symbol-placement';
import { normalizeHexColor } from '../../color-picker';
import { isImageBox, type DecorShape } from '../decor/types';
import { styleDecorSelection, type DecorGroupStylePatch } from '../decor/group-edit';
import type { PropertiesSpace, PropertiesTarget } from './catalog';
import { patchBackdropProperties, patchDecorProperties, patchStairProperties, type GeometryField } from './transforms';
import { openingPropertiesCore, patchOpeningProperties, patchPartitionEndpoint } from './physical';
import { openingHeightBounds, openingVerticalFields } from '../../opening-dialog-model';
import { FURNITURE_ELEVATION_BOUNDS, FURNITURE_HEIGHT_BOUNDS, WALL_CUT_BOUNDS, sceneHeightContains } from '../scene-height-input';
import type { OpeningDimension } from '../../opening-dimensions';
import type { PartitionCfg, WallColumnCfg } from '../../types';

export interface PropertiesColor { color: string; opacity: number; noFill?: boolean }
export const propertiesColor = (value: unknown): value is PropertiesColor => {
  const pair = value as PropertiesColor | null;
  return !!pair && typeof pair === 'object' && typeof pair.color === 'string'
    && !!normalizeHexColor(pair.color) && typeof pair.opacity === 'number'
    && Number.isFinite(pair.opacity) && pair.opacity >= 0 && pair.opacity <= 1
    && (pair.noFill === undefined || typeof pair.noFill === 'boolean');
};
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const geometries = new Set(['x', 'y', 'w', 'h', 'length', 'radius', 'angle']);

/**
 * A targeted candidate edit only. The caller owns production validation,
 * canonicalization, persistence/rollback and publishing one accepted history step.
 */
export function patchPropertiesTarget(
  space: PropertiesSpace, target: PropertiesTarget, field: string, value: unknown,
  context: { ratio: number | null; openingReference: OpeningDimension | null },
): boolean {
  const unitsPerCm = RENDER_UNITS_PER_CM;
  if (target.kind === 'decor-group') {
    if (field !== 'stroke' && field !== 'fill') return false;
    const result = styleDecorSelection(space.decor ?? [], target.value.map(item => item.id), value as DecorGroupStylePatch);
    if (!result.ok) return false;
    if (result.changed) space.decor = result.decor;
    return true;
  }
  if ((target.kind === 'contour' || target.kind === 'partition') && field === 'height_cm') {
    if (value !== undefined && !sceneHeightContains(value, WALL_CUT_BOUNDS)) return false;
    const setHeight = <Wall extends PartitionCfg>(wall: Wall): Wall => {
      if (wall.id !== target.value.id) return wall;
      const next = { ...wall };
      if (value === undefined) delete next.height_cm;
      else next.height_cm = value;
      return next;
    };
    if (target.kind === 'contour') space.wall_segments = space.wall_segments?.map(setHeight);
    else space.partitions = space.partitions?.map(setHeight);
    return true;
  }
  if (target.kind === 'led' && field.startsWith('led_height_')) {
    const index = Number(field.slice('led_height_'.length));
    const {points,heights_cm} = target.value;
    if (!points[index] || value !== undefined && !finite(value)) return false;
    const heights = points.map((_,i)=>i === index ? (value as number | undefined) ?? null : heights_cm?.[i] ?? null);
    if (index===0 && points.length>=4 && points[0].every((v,i)=>v===points[points.length-1][i])) heights[points.length-1]=heights[0];
    const changed = {...target.value,heights_cm:heights};
    if (heights.every(h=>h==null)) Reflect.deleteProperty(changed,'heights_cm');
    space.led_strips = space.led_strips?.map(s=>s.id===changed.id ? changed : s);
    return true;
  }
  if (target.kind === 'device' || target.kind === 'led' || target.kind === 'contour') return false;
  if (target.kind === 'backdrop') {
    if (!finite(value) || (!geometries.has(field) && field !== 'opacity')) return false;
    const patch = patchBackdropProperties(space, field as GeometryField | 'opacity', value);
    if (!patch) return false;
    Object.assign(space, patch); return true;
  }
  if (target.kind === 'partition') {
    if (!finite(value)) return false;
    if (field === 'cm') {
      if (value < 0 || value > 100 || value === 0 && space.openings?.some(o => o.host?.kind === 'partition' && o.host.id === target.value.id)) return false;
      space.partitions = space.partitions?.map(w => w.id === target.value.id ? { ...w, cm: value } : w); return true;
    }
    if (!/^[ab][01]$/.test(field)) return false;
    const patch = patchPartitionEndpoint(target.value, field[0] as 'a' | 'b', Number(field[1]) as 0 | 1,
      planLengthFromCm(value), [...(space.partitions ?? []), ...(space.wall_segments ?? [])], space.openings ?? [], unitsPerCm);
    if (!patch) return false;
    space.partitions = space.partitions?.map(w => w.id === patch.wall.id ? patch.wall : w);
    if (space.openings) space.openings = patch.openings;
    return true;
  }
  if (target.kind === 'column') {
    const column = target.value;
    let patch: WallColumnCfg;
    if (field === 'shape' && (value === 'circle' || value === 'square')) {
      patch = value === 'circle' ? { ...column, shape: 'circle' } : { ...column, shape: 'square', angle: 'angle' in column ? column.angle : 0 };
      if (patch.shape === 'circle') delete (patch as { angle?: number }).angle;
    } else if (finite(value) && field === 'cm' && value >= 1 && value <= 150) patch = { ...column, cm: value };
    else if (finite(value) && (field === 'x' || field === 'y') && Math.abs(planLengthFromCm(value)) <= CANVAS_LIMIT) {
      const center = [...column.center]; center[field === 'x' ? 0 : 1] = planLengthFromCm(value);
      patch = { ...column, center };
    } else if (finite(value) && field === 'angle' && column.shape === 'square') patch = { ...column, angle: ((value % 90) + 90) % 90 };
    else return false;
    space.wall_columns = space.wall_columns?.map(c => c.id === patch.id ? patch : c); return true;
  }
  if (target.kind === 'opening') {
    const opening = target.value;
    let patch = opening;
    if (field === 'height_cm' || field === 'sill_height_cm') {
      if (!openingVerticalFields(opening.type).includes(field)
        || (value !== undefined && !sceneHeightContains(value, openingHeightBounds(field)))) return false;
      patch = { ...opening };
      if (value === undefined) delete patch[field];
      else patch[field] = value as number;
    }
    else if (field === 'flip_v' && typeof value === 'boolean' && windowOpeningFeatures(opening)) {
      patch = structuredClone(opening);
      windowOpeningFeatures(patch)!.side = value ? 'positive' : 'negative';
    } else if ((field === 'flip_h' || field === 'flip_v') && typeof value === 'boolean' && opening.type !== 'passage'
      && !windowOpeningFeatures(opening)
      && !(opening.type === 'gate' && field === 'flip_h')) patch = { ...opening, [field]: value };
    else if (field === 'light_transparent' && opening.type === 'door' && typeof value === 'boolean') {
      patch = { ...opening };
      if (value) patch.light_transparent = true; else delete patch.light_transparent;
    }
    else if (field === 'swing_position' && effectiveSwingDoorPosition(opening) !== undefined && swingDoorPosition(value)) {
      patch = { ...opening, swing_position: value };
    }
    else if (finite(value) && (field === 'length' || field === 'gap')) {
      const core = openingPropertiesCore(opening, space.partitions ?? [], space.wall_segments ?? [], unitsPerCm);
      if (!core) return false;
      const changed = patchOpeningProperties(opening, field, value, core, context.openingReference, space.partitions ?? [], space.wall_segments ?? [], unitsPerCm);
      if (!changed) return false; patch = changed;
    } else return false;
    space.openings = space.openings?.map(o => o.id === patch.id ? patch : o); return true;
  }
  if (target.kind === 'stair') {
    const stair = target.value;
    let patch = stair;
    if(field==='stair_railing') {
      if(!isRailingSide(value)) return false;
      patch={...stair,railing:value};
    } else if (['finish_stair.tread','finish_stair.riser','finish_stair.frame','finish_stair.posts','finish_stair.handrail'].includes(field)) {
      if (!validFinishColor(value)) return false;
      patch={...stair,material_colors:{...stair.material_colors,[field.slice(7)]:value.toLowerCase()}};
    } else if (field === 'stair_travel' && stair.kind === 'spiral' && (value === 'up' || value === 'down')) {
      patch = { ...stair };
      if (value === 'down') patch.descending = true;
      else delete patch.descending;
    } else if (field === 'stair_undercut' && stair.kind === 'straight' && stair.direction === 'forward'
      && (value === 'open' || value === 'solid')) {
      patch = { ...stair };
      if (value === 'open') patch.undercut = true;
      else delete patch.undercut;
    } else if (field === 'stair_cut' && stair.kind==='straight') {
      patch = {...stair};
      if (value === undefined) delete patch.opening_cm;
      else if (finite(value)) patch.opening_cm = value;
      else return false;
    } else if (field === 'stair_height') {
      if (value !== undefined && !sceneHeightContains(value, [1, 10000])) return false;
      patch = { ...stair };
      if (value === undefined) delete patch.height_cm;
      else patch.height_cm = value as number;
    } else if (finite(value) && geometries.has(field)) {
      const changed = patchStairProperties(stair, field as GeometryField, value); if (!changed) return false; patch = changed;
    } else if ((field === 'stroke' || field === 'fill') && propertiesColor(value)) {
      patch = field === 'stroke' ? { ...stair, color: value.color, opacity: value.opacity }
        : { ...stair, fill_color: value.color, fill_opacity: value.opacity };
    } else if (field === 'direction' && typeof value === 'string') {
      if (stair.kind === 'straight' && (value === 'forward' || value === 'backward')) patch = { ...stair, direction: value };
      else if (stair.kind === 'spiral' && (value === 'clockwise' || value === 'counterclockwise')) patch = { ...stair, direction: value };
      else return false;
    } else return false;
    space.stairs = space.stairs?.map(s => s.id === patch.id ? patch : s); return true;
  }
  const shape = target.value;
  let patch: DecorShape = shape;
  if (shape.kind === 'furniture' && field === 'tv_diagonal') {
    if (typeof value !== 'string' || !TV_DIAGONALS.some(size => String(size) === value)) return false;
    const changed = resizeTv(shape, Number(value));
    if (!changed) return false;
    patch = changed;
  } else if (shape.kind === 'furniture' && (field === 'furniture_height' || field === 'furniture_elevation')) {
    const key = field === 'furniture_height' ? 'height_cm' : 'elevation_cm';
    const bounds = key === 'height_cm' ? FURNITURE_HEIGHT_BOUNDS : FURNITURE_ELEVATION_BOUNDS;
    if (value !== undefined && !sceneHeightContains(value, bounds)) return false;
    patch = { ...shape };
    if (value === undefined) delete patch[key];
    else patch[key] = value as number;
  } else if (shape.kind === 'furniture' && field === 'stair_railing') {
    if (!isRailingSide(value)) return false;
    patch = { ...shape, railing: value };
  } else if ((shape.kind==='model3d'||shape.kind==='furniture') && field.startsWith('surface_')) {
    const part=field.slice(8),change=parseSurfaceEdit(value);
    if(!validFinishKey(part)||!change)return false;
    patch={...shape,...editSurface(shape,part,change)};
  } else if ((shape.kind === 'model3d' || shape.kind === 'furniture') && field.startsWith('finish_')) {
    const part = field.slice(7);
    if (!validFinishKey(part) || !validFinishColor(value)) return false;
    patch = {...shape, material_colors:{...shape.material_colors, [part]:value.toLowerCase()}};
  } else if (shape.kind === 'model3d' && (field === 'model_height' || field === 'model_elevation')) {
    const key = field === 'model_height' ? 'height_cm' : 'elevation_cm';
    const bounds = key === 'height_cm' ? FURNITURE_HEIGHT_BOUNDS : FURNITURE_ELEVATION_BOUNDS;
    if (!sceneHeightContains(value, bounds)) return false;
    patch = { ...shape, [key]: value };
  } else if (finite(value) && geometries.has(field)) {
    const changed = patchDecorProperties(shape, field as GeometryField, value, context.ratio);
    if (!changed) return false; patch = changed;
  } else if (field === 'stroke' && !isImageBox(shape) && propertiesColor(value)) patch = { ...shape, color: value.color, opacity: value.opacity };
  else if (field === 'fill' && (shape.kind === 'rect' || shape.kind === 'ellipse') && propertiesColor(value))
    patch = { ...shape, fill: value.noFill !== true, fill_color: value.color, fill_opacity: value.opacity };
  else if (field === 'opacity' && shape.kind === 'image' && finite(value) && value >= 0 && value <= 1) patch = { ...shape, opacity: value };
  else if (field === 'width_cm' && shape.kind !== 'text' && !isImageBox(shape) && finite(value) && value >= .1 && value <= 100) {
    patch = { ...shape, width_cm: value }; delete patch.width;
  } else if (field === 'size_cm' && shape.kind === 'text' && finite(value) && value >= .1 && value <= 2000) {
    patch = { ...shape, size_cm: value }; delete patch.size; delete patch.scale;
  } else if (field === 'text' && shape.kind === 'text' && typeof value === 'string' && value.trim() && value.length <= 200)
    patch = { ...shape, text: value.replace(/\r\n?/g, '\n') };
  else if (field === 'line_style' && shape.kind === 'line' && (value === 'solid' || value === 'dashed')) patch = { ...shape, line_style: value };
  else if ((field === 'flip_h' || field === 'flip_v') && (isImageBox(shape) || shape.kind === 'furniture') && typeof value === 'boolean') patch = { ...shape, [field]: value };
  else return false;
  space.decor = space.decor?.map(s => s.id === patch.id ? patch : s); return true;
}
