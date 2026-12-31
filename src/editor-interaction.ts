import { html, nothing, render } from 'lit';
import { floatingViewport } from './floating-surface';
import { DecorHitIndex, type EditorPoint } from './decor-hit-index';
import { EditorContextMenu, menuPoint, type EditorMenuItem, type EditorMenuModel } from './editor-context-menu';
import { deviceHitPainted, type DeviceHitCandidate } from './device-hit-owner';
import type { HouseplanEditorRuntime } from './houseplan-editor-runtime';
import { langOf } from './i18n';
import type { DevItem } from './types';

export type EditorTargetKind = 'device' | 'decor' | 'opening' | 'room' | 'room-label' | 'room-resize'
  | 'contour' | 'partition' | 'column' | 'stair' | 'roof' | 'backdrop' | 'led' | 'wall-face';
export type EditorTarget = {
  kind: EditorTargetKind; id: string; label: string; detail?: string;
  node?: Element; point?: number[]; nodes?: SVGGraphicsElement[]; device?: DevItem; shell?: DeviceHitCandidate;
};
type Scope = { mode: string; space: string; revision: number; layout: number; navigation: number;
  current: () => boolean; surface?: Element };
type Choice = { event: MouseEvent; scope: Scope; hits: EditorTarget[]; selected: EditorTarget };
type Mode = 'plan' | 'devices' | 'decor';
const identity = (target: EditorTarget) => target.kind + ':' + target.id;
const point = (event: MouseEvent): EditorPoint => ({ x: event.clientX, y: event.clientY });
const hasPlanDrag = (target: EditorTarget) =>
  ['partition', 'column', 'opening', 'stair', 'roof'].includes(target.kind);
const mouse = (event: MouseEvent) => !('pointerType' in event) || !event.pointerType || event.pointerType === 'mouse';
const menuSelector = '.hpf-context-menu,[data-hp="editor-hit-choices"]';
const handles = '.dthandle,.dtrotate,.dtrot,.dtframe:not(.hp-stair-frame),.rlhandle,.rlgearbtn,.rszhandle,'
  + '[data-hp="wall-node"],[data-hp="roof-resize"],[data-hp="roof-rotate"],[data-led-handle],.column-rotate,.bdhandle';
const inputSelector = 'input:not([type]),input[type=text],input[type=search],input[type=url],input[type=tel],'
  + 'input[type=email],input[type=number],input[type=password],textarea,[contenteditable=true]';

export class EditorInteraction {
  private readonly decor = new DecorHitIndex();
  private readonly presentation = new EditorContextMenu(() => this.host.requestUpdate());
  private menu: EditorMenuModel | null = null;
  private choice: Choice | null = null;
  private preference: { target: EditorTarget; scope: Scope; point: EditorPoint } | null = null;
  private outline: HTMLElement | null = null;
  private portal: HTMLElement | null = null;
  private outlineFrame = '';
  private highlighted: EditorTarget | null = null;
  private dismissTail: EventTarget | null = null;

  constructor(private readonly runtime: HouseplanEditorRuntime) {}
  private get host() { return this.runtime.host; }
  private get enabled(): boolean {
    const h = this.host;
    return h.isConnected && h._mode !== 'view' && h._canEdit && !h._kiosk && h._loadOk
      && !h._modeTransitionBusy && h._configWriteGuard()();
  }
  private get ru(): boolean { return langOf(this.host._presentation, this.host._config?.language) === 'ru'; }
  text(en: string, ru: string): string { return this.ru ? ru : en; }
  item(key: string, label: string, invoke: () => void, disabled = false, title?: string): EditorMenuItem {
    return { key, action: 'editor-context-' + key, label, invoke, disabled, title };
  }
  private label(hits: readonly EditorTarget[]): string {
    return this.text('Objects under the pointer', 'Объекты под курсором') + ' (' + hits.length + ')';
  }
  private snapshot(surface?: Element): Scope {
    const h = this.host;
    return { mode: h._mode, space: h._space, revision: h._adoption.adoptionEpoch, layout: h._layoutRev,
      navigation: this.runtime.navigationIntent, current: h._configWriteGuard(), surface };
  }
  private valid(scope: Scope, revision = true): boolean {
    const h = this.host;
    return this.enabled && h._mode === scope.mode && h._space === scope.space
      && (!revision || h._adoption.adoptionEpoch === scope.revision && h._layoutRev === scope.layout)
      && this.runtime.navigationIntent === scope.navigation && scope.current()
      && (scope.surface ? scope.surface.isConnected : !h._editorSecondaryDialogBlocked);
  }
  private overlapChoice(event: MouseEvent, hits: EditorTarget[], selected: EditorTarget, scope?: Scope): Choice | null {
    if (hits.length < 2) return null;
    // The room floor remains a normal hit for commands on free space.
    const objects = hits.filter(target => target.kind !== 'room');
    return objects.length > 1 ? { event, scope: scope ?? this.snapshot(), hits: objects, selected } : null;
  }
  private choiceAvailable(choice: Choice): boolean {
    const h = this.host;
    return this.valid(choice.scope, false) && choice.hits.every(hit => {
      if (hit.kind === 'decor') return h._decorList.some(shape => shape.id === hit.id);
      if (hit.kind === 'device') return !!this.visibleDevice(hit.id);
      return hit.node?.isConnected ?? true;
    });
  }
  private currentChoice(): Choice | null {
    if (this.choice && !this.choiceAvailable(this.choice)) this.choice = null;
    return this.choice;
  }
  private preferenceAt(event: MouseEvent) {
    const preference = this.preference;
    return preference && this.valid(preference.scope, false)
      && Math.hypot(event.clientX - preference.point.x, event.clientY - preference.point.y) <= 6
      ? preference.target : null;
  }
  private preferred(hits: EditorTarget[], event: MouseEvent): EditorTarget | undefined {
    const target = this.preferenceAt(event);
    return (target ? hits.find(hit => identity(hit) === identity(target)) : undefined) ?? hits[0];
  }
  hasDeviceChoice(id: string): boolean {
    const current = this.currentChoice();
    return current?.selected.kind === 'device' && current.selected.id === id;
  }
  preferredDeviceId(event?: MouseEvent): string | null {
    const target = event && this.preferenceAt(event);
    return target?.kind === 'device' ? target.id : null;
  }

  private decorHits(p: EditorPoint): EditorTarget[] {
    return this.decor.at(this.host.renderRoot, p).flatMap(hit => {
      const shape = this.host._decorList.find(item => item.id === hit.id);
      if (!shape) return [];
      const name = shape.kind === 'text' ? shape.text.slice(0, 60) : shape.kind === 'furniture'
        ? hit.nodes.find(node => node.dataset.symbol)?.dataset.symbol : undefined;
      const kinds: Record<string, [string, string]> = { line: ['Line', 'Линия'], rect: ['Rectangle', 'Прямоугольник'],
        ellipse: ['Ellipse', 'Эллипс'], text: ['Text', 'Текст'], furniture: ['Furniture', 'Мебель'],
        image: ['Image', 'Картинка'], model3d: ['3D model', '3D-модель'] };
      const kind = kinds[shape.kind] ?? [shape.kind, shape.kind];
      return [{ kind: 'decor', id: hit.id, label: name || this.text(...kind), detail: this.text(...kind),
        node: hit.nodes[0], nodes: hit.nodes }];
    });
  }
  private visibleDevice(id: string): DevItem | undefined {
    const h = this.host;
    return h._devices.find(item => item.id === id && item.space === h._space && (!item.hidden || h._showAll));
  }
  private deviceTarget(id: string, node?: Element, shell?: DeviceHitCandidate): EditorTarget | undefined {
    const device = this.visibleDevice(id);
    if (!device) return;
    return { kind: 'device', id, label: device.name,
      detail: device.bindingRef || this.text('Virtual device', 'Виртуальное устройство'),
      node: node ?? this.host.renderRoot.querySelector('[data-hp="device"][data-id=' + CSS.escape(id) + ']') ?? undefined,
      device, shell };
  }
  private devices(p: EditorPoint, paintedOnly = false): EditorTarget[] {
    return this.host._editorDeviceHits(p.x, p.y).flatMap(shell => {
      if (paintedOnly && !deviceHitPainted(shell, p)) return [];
      const target = this.deviceTarget(shell.id, undefined, shell);
      return target ? [target] : [];
    });
  }
  private focusedDevice(event: MouseEvent, path: Element[]): EditorTarget | undefined {
    if (this.host._mode !== 'devices' || event.buttons) return;
    // Chromium reports keyboard contextmenu with pointerType "mouse",
    // button -1 and no buttons pressed. Other browsers can report button 0.
    if (event.button !== -1 && (event.button !== 0 || event instanceof PointerEvent && event.pointerType)) return;
    const node = path.find(element => element.matches('[data-hp="device"][data-id]:focus-within'));
    return node ? this.deviceTarget(node.getAttribute('data-id')!, node) : undefined;
  }

  private hits(event: MouseEvent, path: Element[]): EditorTarget[] {
    const h = this.host;
    if (h._mode === 'decor') {
      const hits = this.decorHits(point(event));
      if (hits.length) return hits;
      const backdrop = this.runtime.editorBackdropTarget(event);
      return backdrop ? [backdrop] : [];
    }
    if (h._mode === 'devices') {
      const strip = this.runtime.editorStripTarget(path);
      return strip ? [strip] : this.devices(point(event));
    }
    return this.runtime.editorPlanTargets(event, path);
  }

  decorOwner(event: MouseEvent, fallback: string): string {
    if (!mouse(event) || this.host._decorTool !== 'select') return fallback;
    return this.preferred(this.decorHits(point(event)), event)?.id ?? '';
  }

  primary(event: PointerEvent): void {
    if (!this.enabled || event.pointerType !== 'mouse') return;
    if (event.button === 2) { event.stopPropagation(); return; }
    if (event.button !== 0) return;
    const path = event.composedPath().filter((node): node is Element => node instanceof Element);
    if (path.some(node => node.matches(menuSelector))) return;
    const stage = path.some(node => node === this.host._stageEl);
    const selecting = this.host._mode === 'devices' && !this.host._ledEditor?.tool
      || this.host._mode === 'decor' && this.host._decorTool === 'select'
      || this.host._mode === 'plan' && this.host._tool === 'select';
    const previousChoice = this.choice;
    this.choice = null;
    if (!stage || !selecting || path.some(node => node.matches(handles))) {
      if (!stage) this.preference = null;
      // Capture runs before the gesture owner. When nothing was visible, an
      // update here can paint the whole scene before the gesture even begins.
      if (previousChoice) this.host.requestUpdate();
      return;
    }
    const hits = this.hits(event, path);
    const selected = this.preferred(hits, event);
    if (selected) this.choice = this.overlapChoice(event, hits, selected);
    if (this.preference && (!selected || identity(this.preference.target) !== identity(selected)
      || !this.preferenceAt(event))) {
      this.preference = null;
    }
    if (this.host._mode === 'plan' && selected && selected !== hits[0] && this.preference) {
      this.runtime.editorAlternatePlanPress(event, selected);
    }
    if (previousChoice || this.choice) this.host.requestUpdate();
  }

  hover(event: PointerEvent): void {
    if (!this.enabled || event.pointerType !== 'mouse' || this.menu || this.host._editorSecondaryDialogBlocked) return;
    if (event.buttons) {
      if (this.choice && Math.hypot(event.clientX - this.choice.event.clientX, event.clientY - this.choice.event.clientY) > 3) {
        this.choice = null; this.host.requestUpdate();
      }
      this.highlight(null);
      return;
    }
    const h = this.host;
    const path = event.composedPath().filter((node): node is Element => node instanceof Element);
    if (!path.includes(h._stageEl!) || path.some(node => node.matches(handles + ',' + menuSelector))
      || h._mode === 'decor' && h._decorTool !== 'select' || h._mode === 'devices' && h._ledEditor?.tool
      || h._mode === 'plan' && h._tool !== 'select') { this.highlight(null); return; }
    this.highlight(this.preferred(this.hits(event, path), event) ?? null);
  }

  leave(): void { if (!this.menu) this.highlight(null); }
  dismissChoices(): void {
    if (!this.choice) return;
    this.choice = null;
    this.host.requestUpdate();
  }
  cameraChanged(): void {
    this.dismissChoices();
    this.preference = null;
    if (this.menu) this.close();
    else this.leave();
  }
  private highlight(target: EditorTarget | null): void {
    // Hover and selection already paint the opening's rounded outline. For a menu
    // preview, trace that same shape instead of boxing the entire door swing.
    if (target?.kind === 'opening' && target.node) {
      const outline = target.node.querySelector('.op-outline');
      if (outline) target = target.node.matches(':hover, [data-opening-selected]') ? null : { ...target, node: outline };
    }
    const bounds = target?.shell?.painted ?? target?.node?.getBoundingClientRect();
    const frame = bounds ? [bounds.left, bounds.top, bounds.right, bounds.bottom].join(',') : '';
    if (target && this.highlighted && identity(this.highlighted) === identity(target)
        && this.outlineFrame === frame && this.outline?.isConnected) return;
    this.outlineFrame = frame;
    this.outline?.remove(); this.outline = null; this.highlighted = target;
    if (!target) return;
    const host = this.host.renderRoot.querySelector('ha-card[data-hp-mode]');
    if (!host) return;
    const outline = document.createElement('div');
    outline.className = 'editor-hit-outline';
    outline.setAttribute('aria-hidden', 'true');
    outline.dataset.id = target.id;
    if (target.nodes?.length || target.node instanceof SVGGeometryElement) {
      const ns = 'http://www.w3.org/2000/svg', layer = document.createElementNS(ns, 'svg');
      for (const original of target.nodes ?? [target.node as SVGGraphicsElement]) {
        const matrix = original.getScreenCTM();
        if (!matrix) continue;
        const drawing = original instanceof SVGGeometryElement ? original.cloneNode(false) as SVGGraphicsElement
          : document.createElementNS(ns, 'rect');
        if (!(original instanceof SVGGeometryElement)) {
          const box = original.getBBox();
          for (const name of ['x', 'y', 'width', 'height'] as const) drawing.setAttribute(name, String(box[name]));
        }
        for (const name of drawing.getAttributeNames()) if (name.startsWith('data-') || ['id', 'class', 'style', 'opacity', 'fill-opacity', 'stroke-opacity'].includes(name)) drawing.removeAttribute(name);
        const { a, b, c, d, e, f } = matrix;
        drawing.setAttribute('transform', `matrix(${a} ${b} ${c} ${d} ${e} ${f})`);
        drawing.setAttribute('stroke', 'var(--primary-color, #03a9f4)');
        drawing.setAttribute('stroke-width', '2');
        drawing.setAttribute('fill', 'none');
        drawing.setAttribute('vector-effect', 'non-scaling-stroke');
        layer.append(drawing);
      }
      outline.append(layer);
    } else {
      const box = target.shell?.painted ?? target.node?.getBoundingClientRect();
      if (!box) return;
      const ring = document.createElement('div');
      ring.className = target.shell ? 'editor-hit-capsule' : 'editor-hit-box';
      Object.assign(ring.style, { left: box.left + 'px', top: box.top + 'px',
        width: box.right - box.left + 'px', height: box.bottom - box.top + 'px' });
      outline.append(ring);
    }
    host.append(outline);
    this.outline = outline;
  }

  private variants(choice: Choice, context: boolean): EditorMenuItem[] {
    const { selected, hits, scope, event } = choice;
    return hits.map(target => ({
      ...this.item('candidate', [target.label, target.detail, target.id].filter(Boolean).join(' · '), () => {
        if (!this.valid(scope, context)) return;
        // A server acknowledgement can advance revisions while the read-only
        // chooser is open. Re-resolve at the same point before adopting an ID.
        const position = point(event), root = this.host.renderRoot as ShadowRoot;
        const path = root.elementsFromPoint?.(position.x, position.y) ?? [];
        const currentHits = this.hits(event, path);
        const live = currentHits.find(candidate => identity(candidate) === identity(target));
        if (!live) { this.choice = null; this.host.requestUpdate(); return; }
        const currentScope = this.snapshot();
        // A wall face can open its commands, but it does not own
        // a subsequent primary drag through the objects it contains.
        this.preference = currentScope.mode !== 'plan' || hasPlanDrag(live)
          ? { scope: currentScope, target: live, point: position } : null;
        this.choice = this.overlapChoice(event, currentHits, live, currentScope);
        if (context) this.openTarget(event, live, this.choice);
        else this.select(live);
      }),
      key: identity(target), value: target.id, current: identity(selected) === identity(target),
      preview: active => this.highlight(active ? target : null),
    }));
  }
  private menuEntry(choice: Choice | null): EditorMenuItem[] {
    return choice ? [this.item('other-targets', this.label(choice.hits),
      () => this.show(choice.event, this.variants(choice, true), choice.selected.id, undefined,
        this.label(choice.hits), undefined, true, choice))] : [];
  }

  private select(target: EditorTarget): void {
    const h = this.host;
    if (target.kind === 'device' && target.device) {
      if (this.runtime.properties.selectDevice(target.device)) {
        h._selId = target.id;
        if (target.node instanceof HTMLElement) target.node.focus({ preventScroll: true });
        h.requestUpdate();
      }
    } else if (target.kind === 'decor') {
      const shape = h._decorList.find(item => item.id === target.id);
      if (shape && this.runtime.properties.select(shape.kind, shape.id)) { h._decorSel = shape.id; h.requestUpdate(); }
    } else this.runtime.selectEditorTarget(target);
  }

  context(event: MouseEvent): void {
    if (!this.enabled || event.defaultPrevented || !mouse(event)) return;
    const path = event.composedPath().filter((node): node is Element => node instanceof Element);
    event.preventDefault(); event.stopPropagation();
    if (path.some(node => node.matches('.hpf-context-menu'))) return;
    this.dismissChoices();
    this.closeActive();
    const modal = path.find(node => node.matches('hp-dialog')) ?? path.find(node => node.matches('[role=dialog]'));
    const control = path.find(node => node.matches(inputSelector));
    if (control instanceof HTMLElement) {
      // Text operations belong to the connected field, even when an
      // unrelated server acknowledgement increments a config revision.
      this.show(event, this.textCommands(control), undefined, modal, undefined, control, false);
      return;
    }
    if (path.some(node => node.matches('.radarsetup'))) {
      this.show(event, this.runtime.editorRadarCommands(), 'radar', modal);
      return;
    }
    if (!path.includes(this.host._stageEl!) || modal) {
      if (path.some(node => node.matches('[data-hp="device-catalog-row"]')) && this.runtime.openEditorCatalogRowMenu(event, path)) return;
      this.show(event, this.controls(path, modal), path.find(node => node.hasAttribute('data-id'))?.getAttribute('data-id') ?? undefined, modal);
      return;
    }
    if (this.host._editorSecondaryDialogBlocked) return;
    const operation = this.runtime.editorOperationCommands();
    if (operation.length) { this.show(event, operation, 'operation'); return; }
    const priority = this.focusedDevice(event, path) ?? this.runtime.editorHandleTarget(path);
    if (!priority && path.some(node => node.matches('.editor-secondary,.editor-tray,.furnpane,.imagepalette,button,select'))) {
      const controls = this.controls(path);
      if (controls.length) { this.show(event, controls); return; }
    }
    const hits = priority ? [priority] : this.hits(event, path);
    const selected = this.preferred(hits, event);
    const other = !priority && (!selected || selected.kind === 'room' || selected.kind === 'backdrop')
      ? this.foreign(event, path) : undefined;
    const extra = other ? [this.item('switch-editor', other.label, other.open)] : [];
    if (selected) {
      this.openTarget(event, selected, this.overlapChoice(event, hits, selected), extra);
      return;
    }
    this.show(event, other ? extra : this.runtime.editorFieldCommands(), other?.id);
  }

  private foreign(event: MouseEvent, path: Element[]): { label: string; id: string; open: () => void } | undefined {
    const mode = this.host._mode;
    const structural = path.find(node => node.matches('[data-hp="opening"],[data-hp="wall-column"],[data-hp="stair"],[data-hp="partition"],[data-hp="roof-window"]'));
    const target = mode !== 'devices' ? this.devices(point(event), true)[0] : undefined;
    const decor = mode !== 'decor' ? this.decorHits(point(event))[0] : undefined;
    let next: Mode, id: string;
    if (target) { next = 'devices'; id = target.id; }
    else if (decor) { next = 'decor'; id = decor.id; }
    else if (mode !== 'plan' && structural?.getAttribute('data-id')) { next = 'plan'; id = structural.getAttribute('data-id')!; }
    else return;
    return { id, label: this.text('Show in editor', 'Показать в редакторе') + ' · '
      + (target?.label ?? decor?.label ?? id), open: () => this.runtime.openEditorTargetIn(next, id) };
  }

  private closeActive(): void {
    this.close();
    this.runtime.deviceCopy.close(); this.runtime.decorOrder.close();
    this.runtime.openingMenu.close(); this.runtime.roomMenu.close();
  }
  private openTarget(event: MouseEvent, target: EditorTarget, choice: Choice | null, additional: EditorMenuItem[] = []): void {
    this.closeActive();
    const extra = [...additional, ...this.menuEntry(choice)];
    const group = target.kind === 'decor' && this.runtime.properties.decorSelectionIds.length > 1
      && this.runtime.properties.decorSelectionIds.includes(target.id);
    if (group) {
      this.show(event, [...this.runtime.editorDecorGroupCommands(target.id), ...extra], target.id, undefined,
        this.text('Selected objects', 'Выбранные объекты'), target.node);
      return;
    }
    const r = this.runtime;
    if (target.kind === 'device' && target.device && r.deviceCopy.open(event, target.device, extra, target.node)) return;
    if (target.kind === 'decor' && r.decorOrder.open(event, target.id, extra)) return;
    if (target.kind === 'opening' && r.openingMenu.openAt(event, target.id, extra)) return;
    if (target.kind === 'room' && r.roomMenu.openAt(event, target.id, extra)) return;
    this.show(event, [...r.editorTargetCommands(target), ...extra], target.id, undefined, target.label, target.node);
  }

  private controls(path: Element[], modal?: Element): EditorMenuItem[] {
    const first = path.find(node => node.matches('button,summary,[role=button],a[href],select,input[type=checkbox]'));
    const tile = path.find(node => node.matches('.imageasset,[data-hp="furniture-item"],[data-hp="device-catalog-row"],.model-tile'));
    const buttons = tile && !tile.matches('button') ? [...tile.querySelectorAll('button')] : first ? [first] : [];
    const result = buttons.filter((node): node is HTMLElement => node instanceof HTMLElement).map((button, index) =>
      this.item('control-' + index, button.getAttribute('aria-label') || button.textContent?.trim() || button.title
        || this.text('Activate', 'Выполнить'), () => {
        if (button.matches('select')) { button.focus(); try { (button as HTMLSelectElement).showPicker(); } catch { /* native keyboard remains available */ } }
        else button.click();
      }, button.matches(':disabled,[aria-disabled=true]'), button.title));
    if (!modal) return [...result, ...this.runtime.editorPanelCommands(path)];
    const close = modal.shadowRoot?.querySelector<HTMLButtonElement>('button.close') ?? modal.querySelector<HTMLButtonElement>('[data-hp="dialog-cancel"]');
    if (close && !buttons.includes(close)) result.push(this.item('close-dialog', this.text('Close', 'Закрыть'), () => close.click(), close.disabled));
    return result;
  }

  private textCommands(control: HTMLElement): EditorMenuItem[] {
    const readOnly = control.matches('[readonly],:disabled,[aria-readonly=true]');
    const perform = (name: string) => {
      if (control.isConnected) { control.focus({ preventScroll: true }); document.execCommand(name); }
    };
    const selectAll = () => {
      if (!control.isConnected) return;
      if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
        control.focus({ preventScroll: true });
        control.select();
      } else perform('selectAll');
    };
    return [
      this.item('select-all', this.text('Select all', 'Выделить всё'), selectAll),
      this.item('copy', this.text('Copy', 'Копировать'), () => perform('copy'), control.matches('[type=password]')),
      this.item('cut', this.text('Cut', 'Вырезать'), () => perform('cut'), readOnly || control.matches('[type=password]')),
      this.item('paste', this.text('Paste', 'Вставить'), () => {
        const scope = this.snapshot(control.closest('hp-dialog,[role=dialog]') ?? undefined);
        void navigator.clipboard?.readText().then(value => {
          if (!this.valid(scope) || !control.isConnected) return;
          control.focus({ preventScroll: true }); document.execCommand('insertText', false, value);
        }).catch(() => this.host._showToast(this.host._t('toast.paste_keyboard'), 'toast.paste_keyboard'));
      }, readOnly || !navigator.clipboard?.readText),
      this.item('undo-input', this.text('Undo input', 'Отменить ввод'), () => perform('undo'), readOnly),
    ];
  }

  private show(event: MouseEvent, items: EditorMenuItem[], id?: string, surface?: Element, label?: string,
    preferred?: Element, revision = true, chooser?: Choice): void {
    const scope = this.snapshot(surface);
    if (!this.valid(scope)) return;
    if (surface && this.portal?.parentElement !== surface) {
      this.removePortal();
      this.portal = document.createElement('div');
      this.portal.className = 'editor-menu-portal';
      surface.append(this.portal);
    } else if (!surface) this.removePortal();
    const source = preferred ?? event.composedPath().find(node => node instanceof Element &&
      node.matches('button,input,textarea,select,[tabindex]')) as Element | undefined;
    const rect = source?.getBoundingClientRect();
    const anchor = event.clientX || event.clientY || !rect ? menuPoint(event.clientX, event.clientY) : rect;
    const editingText = source?.matches(inputSelector) ?? false;
    const owner: EditorMenuModel = {
      autofocus: !editingText, trigger: editingText ? source : undefined,
      token: {}, hp: 'editor-target-menu', targetId: id, anchor, label,
      items: items.length ? items : [this.item('none', this.text('No available actions', 'Нет доступных действий'), () => {}, true)],
      returnFocus: source ?? this.host.renderRoot.querySelector('[data-hp="editor-close"]'),
      current: () => this.menu === owner && this.valid(scope, revision)
        && (!(id || editingText) || !source || source.isConnected) && (!chooser || this.choiceAvailable(chooser)),
      close: focus => {
        if (focus && chooser) this.dismissChoices();
        if (this.menu === owner) this.close();
      }, outside: this.outside,
    };
    this.menu = owner;
    if (this.portal) render(this.presentation.render(owner), this.portal);
    this.host.requestUpdate();
  }

  private outside = (event: PointerEvent): void => {
    if (event.button !== 0 || !event.composedPath().includes(this.host._stageEl!)) return;
    this.clearTail();
    this.dismissTail = event.target;
    event.preventDefault(); event.stopImmediatePropagation();
    window.addEventListener('click', this.tail, true);
    window.addEventListener('pointerdown', this.tail, true);
  };
  private tail = (event: Event): void => {
    if (event.type === 'click' && !event.composedPath().includes(this.dismissTail!)) return;
    this.clearTail();
    if (event.type === 'click') { event.preventDefault(); event.stopImmediatePropagation(); }
  };
  private clearTail(): void {
    this.dismissTail = null;
    window.removeEventListener('click', this.tail, true);
    window.removeEventListener('pointerdown', this.tail, true);
  }
  private removePortal(): void {
    if (!this.portal) return;
    render(nothing, this.portal);
    this.portal.remove(); this.portal = null;
    this.presentation.dispose();
  }
  private close(): void {
    this.menu = null; this.presentation.retire(); this.highlight(null);
    this.removePortal();
    this.host.requestUpdate();
  }
  reset(): void {
    this.choice = null; this.preference = null;
    this.clearTail(); this.close(); this.presentation.dispose(); this.decor.clear();
  }

  render() {
    if (this.menu && !this.menu.current()) this.close();
    const choice = this.currentChoice();
    const viewport = choice ? floatingViewport(window) : undefined;
    const x = choice && viewport ? Math.max(viewport.left + 8, Math.min(choice.event.clientX + 12, viewport.left + viewport.width - 210)) : 0;
    const y = choice && viewport ? Math.max(viewport.top + 8, Math.min(choice.event.clientY + 12, viewport.top + viewport.height - 42)) : 0;
    return html`
      ${choice && !this.host._deviceDrag && !this.host._decorMove ? html`<button class="btn editor-hit-choices"
        data-hp="editor-hit-choices" style=${'left:' + x + 'px;top:' + y + 'px'} type="button" aria-haspopup="menu"
        @click=${(event: MouseEvent) => { event.stopPropagation(); this.show(event, this.variants(choice, false), choice.selected.id,
          undefined, this.label(choice.hits), undefined, false, choice); }}>${this.label(choice.hits)}</button>` : nothing}
      ${this.portal ? nothing : this.presentation.render(this.menu)}
    `;
  }
}
