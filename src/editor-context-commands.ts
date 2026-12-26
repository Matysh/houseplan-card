import { NORM_W } from './canvas-constants';
import type { DecorTool, MarkupTool } from './card-runtime';
import type { EditorMenuItem } from './editor-context-menu';
import type { EditorTarget } from './editor-interaction';
import type { HouseplanEditorRuntime } from './houseplan-editor-runtime';
import type { FitParams } from './vacuum';

/** Context command lists for a target, the active operation, the empty field and panels. */
export class EditorContextCommands {
  constructor(private readonly runtime: HouseplanEditorRuntime) {}
  private get host() { return this.runtime.host; }

  editorTargetCommands(target: EditorTarget): EditorMenuItem[] {
    const h = this.host, i = this.runtime.interaction, t = i.text.bind(i), item = i.item.bind(i);
    const choose = (field?: string) => {
      if (!this.runtime.selectEditorTarget(target)) return;
      if (target.kind === 'roof' && !this.runtime.properties.wide) h._roofWindows.openCompact();
      else if (target.kind === 'led' && !this.runtime.properties.wide) this.runtime.properties.openCompact(target.id, field);
      else if (field) this.runtime.properties.focusContextField(field);
    };
    const property = (field?: string) => item('properties', h._t('btn.properties'), () => choose(field));
    const field = (key: string, label: string) => item(key, label, () => choose(key));
    const remove = (run: () => void) => item('delete', h._t('btn.delete'), run);
    const ready = (action: () => void) => {
      if (this.runtime.properties.beforeIntent(action)) action();
    };
    switch (target.kind) {
      case 'partition':
      case 'column': {
        const kind = target.kind;
        const open = () => this.runtime._openPhysicalDialog(kind, target.id);
        const column = kind === 'column' ? h._spaceModel()?.wall_columns.find(row => row.id === target.id) : undefined;
        return [item('properties', h._t('btn.properties'), open), ...(!this.runtime.properties.wide ? [] : [
          ...(kind === 'partition' ? [field('cm', this.runtime.properties.t('thickness')),
            ...(h._haWallSegmentHeightApi === 1 ? [field('height_cm', this.runtime.properties.t('height'))] : []),
            field('a0', this.runtime.properties.t('start_x')), field('b0', this.runtime.properties.t('end_x'))]
            : [field('shape', this.runtime.properties.t('shape')), field('cm', this.runtime.properties.t(column?.shape === 'circle' ? 'diameter' : 'side')),
              ...(column?.shape === 'square' ? [field('angle', t('Rotate', 'Поворот'))] : [])]),
        ]), remove(() => ready(() => {
          if (this.runtime.selectEditorTarget(target)) void this.runtime._deletePhysicalSelection();
        }))];
      }
      case 'contour': {
        const space = h._spaceModel(), wall = space?.wall_segments.find(row => row.id === target.id);
        if (!wall) return [];
        const open = () => {
          const readonlyWall = h._spaceModel()?.wall_segments.find(row => row.id === target.id);
          if (!readonlyWall) return;
          if (this.runtime.properties.wide) choose('cm');
          else if (h._tool === 'select' && this.runtime.selectEditorTarget(target)) this.runtime.properties.openCompact(target.id, 'cm');
          else {
            this.runtime._activateMarkupTool('wallthick');
            if (h._tool === 'wallthick') this.runtime._wallThickClick([(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2]);
          }
        };
        const rooms = (space?.rooms ?? []).filter(room => room.wall_ids?.includes(target.id));
        return [item('properties', h._t('btn.properties'), open),
          item('cm', this.runtime.properties.t('thickness'), open),
          ...(this.runtime.properties.wide && h._haWallSegmentHeightApi === 1 ? [field('height_cm', this.runtime.properties.t('height'))] : []),
          ...rooms.map(room => item('room-' + room.id, room.name || h._t('room.default_name'), () => ready(() => this.runtime._openRoomEdit(room))))];
      }
      case 'stair': {
        const stair = h._spaceModel()?.stairs.find(row => row.id === target.id);
        if (!stair) return [];
        return [item('properties', h._t('stairs.properties'), () => this.runtime.stairs.openProperties(target.id)),
          ...(this.runtime.properties.wide ? [field(stair.kind === 'straight' ? 'length' : 'radius', t('Dimensions', 'Размеры')),
            field('angle', t('Rotate', 'Поворот')), field('direction', this.runtime.properties.t(stair.kind === 'spiral' ? 'winding' : 'direction')),
            field('stair_railing', t('Railing', 'Перила')),
            ...(stair.kind === 'spiral' ? [field('stair_travel', this.runtime.properties.t('direction'))] : [])] : []),
          remove(() => ready(() => { if (this.runtime.selectEditorTarget(target)) this.runtime.stairs.deleteSelected(); }))];
      }
      case 'roof':
        return [property(), ...(['width', 'height', 'angle'] as const).map(key =>
          item(key, h._t(key === 'height' ? 'roof.length' : key === 'width' ? 'roof.width' : 'roof.angle'), () => {
            if (h._roofWindows.select(target.id)) h._roofWindows.focusEditorField(key);
          })), remove(() => ready(() => { if (h._roofWindows.select(target.id)) h._roofWindows.remove(); }))];
      case 'room-label': {
        const open = (focusSize = false) => ready(() => {
          const room = h._spaceModel()?.rooms.find(row => row.id === target.id);
          if (!room) return;
          this.runtime._openRoomEdit(room);
          if (focusSize) void h.updateComplete.then(() =>
            h.renderRoot.querySelector<HTMLElement>('#room-label-scale')?.focus());
        });
        return [item('room-settings', h._t('room.settings_short'), () => open()),
          item('label-size', t('Label and indicator size', 'Размер подписи и показателей'), () => open(true)),
          item('reset-label', h._t('btn.reset'), () => ready(() => this.resetContextRoomLabel(target.id)))];
      }
      case 'room-resize':
        return [property(), item('finish', t('Finish resizing', 'Завершить изменение размеров'), () => this.runtime._activateMarkupTool('select')),
          item('cancel', h._t('btn.cancel'), () => { if (h._resize.dragging) this.runtime._rszCancelDrag(); this.runtime._activateMarkupTool('select'); })];
      case 'wall-face':
        return [item('create-room', t('Create room', 'Создать комнату'), () => choose())];
      case 'backdrop': {
        const open = () => { this.runtime._activateDecorTool('backdrop'); if (this.runtime.properties.select('backdrop', h._space)) this.runtime.properties.openCompact(h._space); };
        const fields = this.runtime.properties.wide ? [
          ...[['x', 'Position', 'Положение'], ['w', 'Scale', 'Масштаб'], ['angle', 'Rotate', 'Поворот'], ['opacity', 'Opacity', 'Прозрачность']]
            .map(([key, en, ru]) => item(key, t(en, ru), () => { open(); this.runtime.properties.focusContextField(key); })),
        ] : [];
        return [item('properties', h._t('btn.properties'), open), ...fields,
          item('backdrop-reset', h._t('btn.reset'), () => ready(() => this.runtime.backdropGesture.resetTransform())),
          item('backdrop-source', t('Backdrop source', 'Источник подложки'), () => this.runtime._openSpaceDialog('edit', h._space))];
      }
      case 'led': {
        const commands = h._ledEditor?.contextActions(target.id) ?? [];
        const markerCommands = target.device
          ? this.runtime.deviceCopy.contextItems(target.device).filter(command => command.key !== 'settings').map(command =>
            command.key === 'delete' ? { ...command, label: t('Remove device from plan', 'Убрать устройство с плана') } : command)
          : [];
        return [property(), ...commands.map(command => item('led-' + command.key, command.label, command.invoke, command.disabled)),
          ...markerCommands];
      }
      default: return [property()];
    }
  }

  private resetContextRoomLabel(roomId: string): void {
    const h = this.host, space = h._spaceModel();
    const room = space?.rooms.find(item => item.id === roomId);
    if (!space || !room) return;
    const id = 'rl_' + roomId, token = h._beginRoomLabelGesture(id);
    if (token === null) return;
    const position = this.runtime._labelPos(room, space.id, true);
    h._stageRoomLabelPosition(id, { ...h._layout[id], s: space.id, x: position.x / NORM_W, y: position.y / NORM_W, k: 1 }, token);
    h._endRoomLabelGesture(id, token);
    h._persistLayout();
    h.requestUpdate();
  }

  editorDecorGroupCommands(id: string): EditorMenuItem[] {
    const i = this.runtime.interaction, t = i.text.bind(i), item = i.item.bind(i);
    return [
      item('group-properties', this.host._t('btn.properties'), () => this.runtime.properties.focusContextField('fill')),
      item('group-fill', t('Fill', 'Заливка'), () => this.runtime.properties.focusContextField('fill')),
      item('group-stroke', t('Outline', 'Обводка'), () => this.runtime.properties.focusContextField('stroke')),
      item('select-only', t('Select only this object', 'Выбрать только этот объект'), () => {
        if (this.runtime.properties.selectDecorIds([id])) { this.host._decorSel = id; this.host.requestUpdate(); }
      }),
      item('clear-selection', t('Clear selection', 'Снять выделение'), () => {
        if (this.runtime.properties.selectDecorIds([])) { this.host._decorSel = null; this.host.requestUpdate(); }
      }),
    ];
  }

  editorRadarCommands(): EditorMenuItem[] {
    const commands = this.runtime._radarSetup.contextSteps();
    if (!commands) return [];
    const h = this.host, i = this.runtime.interaction;
    const labels = {
      repeat: i.text('Pick the point again', 'Повторить выбор точки'),
      measure: h._t('radar.start_measure'), check: h._t('radar.check_third'),
      apply: h._t('btn.save'), cancel: h._t('btn.cancel'),
    };
    return (['repeat', 'measure', 'check', 'apply', 'cancel'] as const).flatMap(key => commands[key]
      ? [i.item('radar-' + key, labels[key], commands[key]!)] : []);
  }

  editorOperationCommands(): EditorMenuItem[] {
    const h = this.host, item = this.runtime.interaction.item.bind(this.runtime.interaction), t = this.runtime.interaction.text.bind(this.runtime.interaction);
    if (h._mode === 'devices' && h._ledEditor?.tool)
      return h._ledEditor.contextDrawing().map(command => item(command.key, command.label, command.invoke, command.disabled));
    if (h._mode === 'plan' && h._tool === 'draw' && h._path.length)
      return [item('finish', t('Finish wall chain', 'Завершить цепочку стен'), () => this.runtime._finishWallChain(), h._path.length < 2),
        item('cancel', h._t('btn.cancel'), () => { this.runtime._cancelPath(); h.requestUpdate(); })];
    if (h._mode === 'decor' && h._decorDraft)
      return [item('cancel-shape', h._t('btn.cancel'), () => {
        this.runtime.decorLine.reset(); h._decorDraft = null; h.requestUpdate();
      })];
    const fit = h._vacFit;
    if (fit) return [
      item('rotate-fit', h._t('vac.fit_rotate'), () => this.runtime._vacFitTurn({ rot: ((fit.p.rot + 90) % 360) as FitParams['rot'] }), !!fit.busy),
      item('mirror-fit', h._t('vac.fit_mirror'), () => this.runtime._vacFitTurn({ mir: !fit.p.mir }), !!fit.busy),
      item('apply-fit', t('Apply alignment', 'Применить подгонку'), () => void this.runtime._vacFitSave(), !!fit.busy),
      item('cancel-fit', h._t('btn.cancel'), () => { h._vacFit = null; h.requestUpdate(); }, !!fit.busy),
    ];
    return [];
  }

  editorFieldCommands(): EditorMenuItem[] {
    const h = this.host, item = this.runtime.interaction.item.bind(this.runtime.interaction), t = this.runtime.interaction.text.bind(this.runtime.interaction);
    const device = h._mode === 'devices', plan = h._mode === 'plan';
    const history = device ? h._devicePositionHistory : h._geometryHistory;
    const tools = (plan ? [['draw', 'Draw walls', 'Рисовать стены'], ['column', 'Place column', 'Разместить колонну'],
      ['opening', 'Place opening', 'Разместить проём'], ['stairs', 'Place stairs', 'Разместить лестницу'],
      ['skylight', 'Place roof window', 'Разместить мансардное окно']] :
      [['line', 'Line', 'Линия'], ['rect', 'Rectangle', 'Прямоугольник'], ['ellipse', 'Ellipse', 'Эллипс'], ['text', 'Text', 'Текст'],
       ['furniture', 'Furniture', 'Мебель'], ['image', 'Images and models', 'Картинки и модели']]) as Array<[string,string,string]>;
    return [
      item('fit', t('Fit all', 'Вписать всё'), () => h._fitAll()),
      item('clear', t('Clear selection', 'Снять выделение'), () => {
        this.runtime.interaction.reset();
        this.runtime.properties.clear();
        h._physicalSel = null; h._decorSel = null; h._selId = null;
        h._ledEditor?.select(null); this.runtime.stairs.clearSelection(); h._roofWindows.clear(); h.requestUpdate();
      }),
      item('undo', t('Undo', 'Отменить'), device ? () => h._undoDevicePosition() : this.runtime._undoGeometry, !history.canUndo),
      item('redo', t('Redo', 'Повторить'), device ? () => h._redoDevicePosition() : this.runtime._redoGeometry, !history.canRedo),
      ...(device ? [item('device-catalog', t('Device catalog', 'Каталог устройств'), () => this.runtime._openDeviceInbox()),
        item('led-tool', t('Draw LED strip', 'Рисовать LED-ленту'), () => h.renderRoot.querySelector<HTMLButtonElement>('[data-tool="led-strip"]')?.click())]
        : tools.map(([key, en, ru]) => item(key, t(en, ru), () => {
          const existing = h.renderRoot.querySelector<HTMLButtonElement>('[data-tool=' + CSS.escape(key) + ']');
          if (existing) existing.click();
          else if (plan) this.runtime._activateMarkupTool(key as MarkupTool);
          else this.runtime._activateDecorTool(key as DecorTool);
        }))),
    ];
  }

  editorPanelCommands(path: Element[]): EditorMenuItem[] {
    const h = this.host, item = this.runtime.interaction.item.bind(this.runtime.interaction), t = this.runtime.interaction.text.bind(this.runtime.interaction);
    const control = path.find(node => node.matches('[data-hp="field"],[data-hp="tool"]'));
    const id = path.find(node => node.matches('[data-hp="space-tab"],[data-hp="space-select"]'))?.getAttribute('data-space');
    const result: EditorMenuItem[] = [];
    if (id || path.some(node => node.matches('[data-hp="space-switcher"],[data-hp="space-select"]')))
      result.push(item('space-settings', t('Space settings', 'Настройки пространства'), () => this.runtime._openSpaceDialog('edit', id ?? h._space)));
    if (control instanceof HTMLElement) {
      const help = control.getAttribute('data-hp-tooltip') || control.title;
      if (help) result.push(item('hint', t('Show hint', 'Показать подсказку'), () => h._showToast(help)));
    }
    return result;
  }

  openEditorCatalogRowMenu(event: MouseEvent, path: Element[]): boolean {
    const rowNode = path.find(node => node.matches('[data-hp="device-catalog-row"]'));
    const trigger = rowNode?.querySelector<HTMLButtonElement>('[data-action="device-catalog-menu"]');
    const data = this.runtime._deviceInboxRows().find(row => row.key === rowNode?.getAttribute('data-key'));
    if (!data || !trigger) return false;
    const primary = rowNode?.querySelector<HTMLButtonElement>('.device-inbox-actions > button');
    this.runtime.catalogMenu.open(event, data, trigger, primary ?? undefined);
    return true;
  }
}
