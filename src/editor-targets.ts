import type { EditorTarget } from './editor-interaction';
import type { HouseplanEditorRuntime } from './houseplan-editor-runtime';

/** Finds the editor object under the pointer and selects or opens it. */
export class EditorTargets {
  constructor(private readonly runtime: HouseplanEditorRuntime) {}
  private get host() { return this.runtime.host; }

  editorHandleTarget(path: Element[]): EditorTarget | undefined {
    const h = this.host, t = this.runtime.interaction.text.bind(this.runtime.interaction);
    const match = (selector: string) => path.find(node => node.matches(selector));
    if (h._mode === 'decor') {
      const node = match('.bdhandle,.bdframe');
      if (node) return { kind: 'backdrop', id: h._space, label: t('Backdrop image', 'Картинка-подложка'), node };
      const handle = match('.dthandle,.dtframe');
      if (handle && h._decorSel) return { kind: 'decor', id: h._decorSel, label: t('Selected object', 'Выбранный объект'), node: handle };
    }
    if (h._mode === 'devices') return this.editorStripTarget(path);
    if (h._mode !== 'plan') return;
    const corner = match('[data-hp="room-resize"]');
    if (corner) {
      const id = corner.getAttribute('data-room');
      if (id) return { kind: 'room-resize', id, label: t('Room boundary', 'Граница комнаты'), node: corner };
    }
    const label = match('[data-hp="room-label"]');
    if (label && label.getAttribute('data-id')) return {
      kind: 'room-label', id: label.getAttribute('data-id')!, label: label.getAttribute('aria-label') || t('Room label', 'Подпись комнаты'), node: label,
    };
    const stair = match('[data-hp="stair-frame"]');
    const stairId = stair?.getAttribute('data-id');
    if (stairId) return { kind: 'stair', id: stairId, label: h._t('markup.stairs'), node: stair };
    const roof = match('[data-hp="roof-window"]');
    const roofId = roof?.getAttribute('data-id');
    if (roofId && match('[data-hp="roof-resize"],[data-hp="roof-rotate"]'))
      return { kind: 'roof', id: roofId, label: h._t('roof.title'), node: roof };
    const physical = match('.physical-chrome,.hp-column-frame,.rotate-handle');
    if (physical && h._physicalSel) return { ...h._physicalSel,
      label: h._t(h._physicalSel.kind === 'partition' ? 'markup.partition' : 'markup.column'), node: physical };
  }

  editorPlanTargets(event: MouseEvent, path: Element[]): EditorTarget[] {
    const h = this.host, t = this.runtime.interaction.text.bind(this.runtime.interaction);
    const space = h._spaceModel();
    if (!space) return [];
    const raw = this.runtime._svgPoint(event), roots = h.renderRoot as ShadowRoot;
    const layers = roots.elementsFromPoint?.(event.clientX, event.clientY) ?? [];
    const openings = h._openingsR;
    const targets = new Map<string, EditorTarget>();
    const offer = (target: EditorTarget) => {
      const key = target.kind + ':' + target.id;
      if (!targets.has(key)) targets.set(key, target);
    };
    const selector = '[data-hp="opening"],[data-hp="partition"],[data-hp="wall-column"],[data-hp="stair"],[data-hp="roof-window"]';
    for (const element of [...path, ...layers]) {
      const node = element.closest(selector);
      const id = node?.getAttribute('data-id');
      if (!node || !id) continue;
      const hook = node.getAttribute('data-hp');
      if (hook === 'partition' && space.partitions.some(item => item.id === id))
        offer({ kind: 'partition', id, label: h._t('markup.partition'), node });
      else if (hook === 'wall-column' && space.wall_columns.some(item => item.id === id))
        offer({ kind: 'column', id, label: h._t('markup.column'), node });
      else if (hook === 'opening' && openings.some(item => item.id === id))
        offer({ kind: 'opening', id, label: this.runtime.properties.t('opening_settings'), node });
      else if (hook === 'stair')
        offer({ kind: 'stair', id, label: h._t('markup.stairs'), node });
      else if (hook === 'roof-window')
        offer({ kind: 'roof', id, label: h._t('roof.title'), node });
    }
    const opening = this.runtime._openingAt(raw, openings);
    if (opening) offer({ kind: 'opening', id: opening.id, label: this.runtime.properties.t('opening_settings') });
    const contour = this.runtime.properties.planHit(raw);
    if (contour) offer({ kind: 'contour', id: contour, label: t('Contour wall', 'Стена контура') });
    // An opening owns its cutout. Keep unrelated hits, even at a junction.
    for (const { id, host, orphanReason } of openings) {
      if (host && !orphanReason && targets.has('opening:' + id))
        targets.delete((host.kind === 'wall' ? 'contour:' : 'partition:') + host.id);
    }
    const face = this.runtime._existingWallFaceAt(raw);
    if (face) offer({ kind: 'wall-face', id: face.key, label: t('Closed contour', 'Замкнутый контур'), point: raw });
    for (const room of [...space.rooms].reverse())
      if (room.id && this.runtime._pointInRoom(raw, room)) offer({ kind: 'room', id: room.id, label: room.name || h._t('room.default_name') });
    return [...targets.values()];
  }

  editorBackdropTarget(event: MouseEvent): EditorTarget | undefined {
    if (!this.host._spaceModel()?.bg || !this.runtime._backdropHit(event)) return;
    const node = this.host.renderRoot.querySelector('[data-hp="backdrop"]') ?? undefined;
    return { kind: 'backdrop', id: this.host._space,
      label: this.runtime.interaction.text('Backdrop image', 'Картинка-подложка'), node };
  }

  editorStripTarget(path: Element[]): EditorTarget | undefined {
    const led = this.host._ledEditor;
    const node = path.find(element => element.matches('[data-led-select],[data-led-handle]'));
    const id = node?.getAttribute('data-led-select') ?? node?.getAttribute('data-editor-strip');
    const target = id && led?.contextTarget(id);
    return target ? { kind: 'led', id: target.id, label: target.name, node, device: target.device } : undefined;
  }

  editorAlternatePlanPress(event: PointerEvent, target: EditorTarget): void {
    const source = target.node;
    if (source && (target.kind === 'partition' || target.kind === 'column')) {
      this.runtime.physicalGesture.begin(event, target.kind, target.id, { active: null, contour: null, source });
    } else if (target.kind === 'opening') {
      const current = this.host._openingsR.find(item => item.id === target.id);
      const handle = source?.querySelector('.op-hit') ?? this.host.renderRoot.querySelector(
        '[data-hp="opening"][data-id=' + CSS.escape(target.id) + '] .op-hit');
      if (current && handle) this.runtime._opPointerDown(event, current, handle);
      else this.selectEditorTarget(target);
    } else if (source && target.kind === 'stair') {
      this.runtime.stairs.beginSelectedMove(event, target.id, source);
    } else if (source && target.kind === 'roof') {
      this.host._roofWindows.beginSelectedMove(event, target.id, source);
    } else this.selectEditorTarget(target);
  }

  selectEditorTarget(target: EditorTarget): boolean {
    const h = this.host;
    if (target.kind === 'roof') return h._roofWindows.select(target.id);
    if (target.kind === 'led') {
      if (!this.runtime.properties.select('led', target.id, target.device?.id ?? '')) return false;
      h._ledEditor?.select(target.id); return true;
    }
    if (target.kind === 'wall-face') return !!target.point && this.runtime._offerExistingWallFace(target.point);
    if (target.kind === 'room' || target.kind === 'room-label' || target.kind === 'room-resize') {
      if (!h._spaceModel()?.rooms.some(item => item.id === target.id)) return false;
      if (h._tool === 'resize') h._resize.selectRoom(target.id);
      else this.runtime.properties.selectRoom(target.id, target.kind === 'room-label');
      return true;
    }
    if (!this.runtime.properties.select(target.kind, target.id)) return false;
    if (target.kind === 'partition' || target.kind === 'column') {
      h._physicalSel = { kind: target.kind, id: target.id }; h.requestUpdate();
    } else if (target.kind === 'stair') this.runtime.stairs.select(target.id);
    return true;
  }

  openEditorTargetIn(mode: 'plan' | 'devices' | 'decor', id: string): void {
    const h = this.host, space = h._space;
    const open = () => {
      h._setMode(mode, false);
      void h.updateComplete.then(() => {
        if (h._mode !== mode || h._space !== space || !h._configWriteGuard()()) return;
        if (mode === 'devices') {
          const device = h._devices.find(row => row.id === id && row.space === space);
          if (device && this.runtime.properties.selectDevice(device)) { h._selId = id; h.requestUpdate(); }
        } else if (mode === 'decor') {
          const shape = h._decorList.find(row => row.id === id);
          if (shape && this.runtime.properties.select(shape.kind, id)) { h._decorSel = id; h.requestUpdate(); }
        } else {
          const plan = h._spaceModel();
          const kind = h._openingsR.some(row => row.id === id) ? 'opening' : plan?.wall_segments.some(row => row.id === id) ? 'contour'
            : plan?.partitions.some(row => row.id === id) ? 'partition' : plan?.wall_columns.some(row => row.id === id) ? 'column'
            : plan?.stairs.some(row => row.id === id) ? 'stair' : 'roof';
          this.selectEditorTarget({ kind, id, label: id });
        }
      });
    };
    if (this.runtime.properties.beforeIntent(open)) open();
  }
}
