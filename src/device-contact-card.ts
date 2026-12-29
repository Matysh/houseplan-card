/** Full-card adapter, loaded with the existing fingerprinted live runtime. */
import { deviceContactWalls, type ContactMasonry } from './device-contact-walls';
import type { DeviceContactRenderer } from './device-contact-render';
import { positionableIconMarkers } from './device-icon-roster';
import { shapedMarkers } from './light-model-gate';
import { effectiveDeviceBaseSize } from './device-marker-geometry';
import { nominalDeviceCore } from './iso-overlay-fit-inputs';
import { iconUnit } from './space-geometry';
import type { DevItem, SpaceModel } from './types';
import type { ResolvedDevicePresentation } from './device-presentation';
import type { DeviceHitController } from './device-hit-owner';
import { floorGeometryKeyReader, WALL_UNION_POOL_LIMIT, type FloorKeySource } from './floor-geometry-key';
import type { HassRenderSnapshot } from './render-invalidation';
import type { PlanRotation } from './view-frame';
import { sceneWallSectionHeight, type IsoCamera } from './iso-projection';
import { CANONICAL_VIEW_BASIS } from './view-coordinate-basis';
import { markerHeightGeometry } from './marker-height';
import { lruRead, lruWrite } from './card-runtime';

interface ContactCard extends FloorKeySource {
  renderRoot: ParentNode;
  _config?: { icon_size?: number };
  _renderProjection: string; _mode: string; _markup: boolean;
  readonly _rotation: PlanRotation;
  readonly _isoFloorMarkerPlane?: readonly number[];
  readonly _isoFloorCamera?: IsoCamera;
  readonly _effectiveKioskScale: { icon: number };
  _renderDevices: readonly DevItem[];
  readonly _decorList?: readonly import('./editors/decor/types').DecorShape[];
  _deviceHits: DeviceHitController;
  _spaceModel(): SpaceModel | undefined;
  _spaceDisplayForRender(): { showBorders: boolean };
  _wallUnionGeometry(): { components: readonly { geom: ContactMasonry }[] } | null;
  _zeroWalls(): { lines: number[][] };
  _pos(d: DevItem, contacts?:boolean): { x: number; y: number };
  _devicePresentation(d: DevItem): ResolvedDevicePresentation;
  _invalidateDeviceHitGeometry(): void;
  _layout: Record<string,{x:number;y:number;s?:string;contact_basis?:unknown}>;
  _deviceDrag?: {id:string;pointerId:number;moved:boolean;lastPointer?:{clientX:number;clientY:number;altKey:boolean}} | null;
  _devicePositionBusy?: boolean;
  _droppedDeviceId?: string | null;
  _editorRuntime?: {modes:{devices:{dragDevice(ev:PointerEvent,d:DevItem):void}}} | null;
  requestUpdate(): void;
}
/** Keep ordinary HA ticks deferred during gestures. Only values consumed by
 * the held component may refresh its actual faces without losing capture. */
export function contactValueFrameChanged(value:object,renderer:DeviceContactRenderer,
  before:HassRenderSnapshot|null|undefined,after:HassRenderSnapshot|null|undefined):boolean {
  const host=value as ContactCard,id=host._deviceDrag?.id;
  if(!id||!host._renderDevices||!before||!after)return false;
  const members=new Set(renderer.scene?.component(id)??[id]);
  for(const d of host._renderDevices)if(members.has(d.id)){
    const p=host._devicePresentation(d),ids=new Set<string>();
    if(p.valueSource?.eid)ids.add(p.valueSource.eid);
    const source=p.valueBadge?.source;
    if(source?.kind==='entity_state'||source?.kind==='entity_attribute')ids.add(source.entity_id);
    if(p.tempText||p.humText||d.marker?.use_climate_temp
        ||source?.kind==='derived_lqi'||p.valueSource?.kind==='derived_lqi')for(const eid of d.entities)ids.add(eid);
    if(source?.kind==='derived_marker_state'||p.valueSource?.kind==='derived_marker_state')
      for(const s of p.visualSources)ids.add(s.eid);
    for(const eid of ids)if(before.states?.[eid]!==after.states?.[eid])return true;
  }
  return false;
}
const wallCache = new WeakMap<object, Map<string, { walls: ReturnType<typeof deviceContactWalls>; masonry: ContactMasonry }>>();
const wallKeys = new WeakMap<object, (spaceId: string) => string>();
export function syncHouseplanDeviceContacts(value: object, renderer: DeviceContactRenderer): void {
  const host = value as ContactCard, space = host._spaceModel();
  if (host._deviceHits.contactGeometry !== renderer.hit) host._deviceHits.contactGeometry = renderer.hit;
  const plane = host._isoFloorMarkerPlane;
  const camera = plane ? host._isoFloorCamera : undefined;
  if (!space || host._renderProjection === 'iso' && !plane) {
    const hadLimit = !!renderer.resizeStatus;
    renderer.clear();
    if (hadLimit) host.requestUpdate();
    return;
  }
  const visible = host._spaceDisplayForRender().showBorders || host._markup;
  let keyOf = wallKeys.get(host);
  if (!keyOf) { keyOf = floorGeometryKeyReader(host); wallKeys.set(host, keyOf); }
  const key = `${keyOf(space.id)}|${visible}`;
  let cache = wallCache.get(host);
  if (!cache) { cache = new Map(); wallCache.set(host, cache); }
  const cached = lruRead(cache, key);
  let wall = cached.hit ? cached.value : undefined;
  if (!wall) {
    const masonry = visible ? host._wallUnionGeometry()?.components.flatMap((c) => c.geom) || [] : [];
    wall = { masonry, walls: visible ? deviceContactWalls(masonry, host._zeroWalls().lines) : [] };
    lruWrite(cache, key, wall, WALL_UNION_POOL_LIMIT);
  }
  const size = host._config?.icon_size ?? 2.5;
  const unit = iconUnit(space) / 100;
  const surfaceBase = effectiveDeviceBaseSize(size > 8 ? 2.5 : size) * unit;
  const neutralBase = effectiveDeviceBaseSize(2.5) * unit;
  const iconScale = host._mode === 'view' ? host._effectiveKioskScale.icon : 1;
  const icons = positionableIconMarkers(host._renderDevices, space.id, shapedMarkers(space, host._decorList));
  const basis = CANONICAL_VIEW_BASIS;
  const wallTop = camera ? sceneWallSectionHeight(basis, (host as any)._curSpaceCfg) : 0;
  const elevations = camera ? new Map(icons.flatMap(d => {
    if (d.marker?.height_cm == null) return [];
    const height = markerHeightGeometry(d.marker.height_cm, basis.sceneUnitsPerCm, wallTop, 0);
    return height.level === 'auto' ? [] : [[d.id, height] as const];
  })) : undefined;
  // A drop keeps the orientation it was made in until its basis is saved.
  const placing = host._deviceDrag?.moved ? host._deviceDrag.id : host._devicePositionBusy ? host._droppedDeviceId : null;
  const wasReflowed=renderer.reflowed, previousStatus = renderer.resizeStatus;
  const changed = renderer.sync(host.renderRoot, { key, enabled: true, walls: wall.walls, masonry: wall.masonry,
    space:space.id,layout:host._layout,rotation:plane ? 0 : host._rotation,plane, elevations,
    glassProjection: camera ? {camera,height:wallTop} : undefined,
    invalidate:()=>host.requestUpdate(),
    markers: icons.map((d) => {
      const scale = host._devicePresentation(d).scale;
      return { id: d.id, ...host._pos(d,false), virtual: d.virtual === true || d.bindingKind === 'virtual',
        ...(placing === d.id ? { dragged: true } : {}),
        diameter: nominalDeviceCore(effectiveDeviceBaseSize(size > 8 ? 2.5 : size), iconUnit(space), scale, iconScale),
        legacyDiameters: [surfaceBase * scale, neutralBase * scale] };
    }) });
  if (changed) {
    host._invalidateDeviceHitGeometry();
    const drag=host._deviceDrag,d=drag&&host._renderDevices.find(d=>d.id===drag.id);
    if(drag?.moved&&drag.lastPointer&&d)host._editorRuntime?.modes.devices.dragDevice(new PointerEvent('pointermove',{
      ...drag.lastPointer,pointerId:drag.pointerId,
    }),d);
    // Painting a contour alone must not interrupt another editor's live layer.
    if(wasReflowed||renderer.reflowed||renderer.appearanceChanged||previousStatus!==renderer.resizeStatus)host.requestUpdate();
  }
}
