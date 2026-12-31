import { EditorContextMenu, menuPoint, type EditorMenuItem } from './editor-context-menu';
import { planHostOf } from './ha-plan-host';
import { changeOpeningOrientation, openingOrientationActions } from './opening-features';
import type { OpeningCfg } from './types';
import type { HouseplanEditorRuntime } from './houseplan-editor-runtime';

type Target = { id: string; space: string; authority: object; revision: number; epoch: number; navigation: number };
type Menu = Target & { x: number; y: number; extra: EditorMenuItem[] };
type Command = 'settings' | 'hinges' | 'side' | 'delete';

/** The plan menu shares the selection and configuration writer with the opening editor. */
export class OpeningContextMenu {
  private menu: Menu | null = null;
  private readonly presentation = new EditorContextMenu(() => this.host.requestUpdate());
  constructor(private readonly runtime: HouseplanEditorRuntime) {}
  private get host() { return this.runtime.host; }
  private get allowed(): boolean {
    const h = this.host;
    return h.isConnected && h._mode === 'plan' && h._canEdit && !h._kiosk && h._norm && h._loadOk
      && !!h._serverCfg && !h._modeTransitionBusy && !h._editorSecondaryDialogBlocked
      && !h._panStart && !h._opDrag && !h._path.length && !h._resize.dragging
      && !this.runtime.physicalGesture.active && !this.runtime.nodeMove?.dragging
      && h._configWriteGuard()();
  }
  private current(target: Target): boolean {
    const h = this.host;
    return this.allowed && h._space === target.space && h._adoption.adoptionEpoch === target.revision && h._cfgEpoch === target.epoch
      && this.runtime.navigationIntent === target.navigation && h._configWriteContext.current(target.authority, planHostOf(h))
      && h._openingsR.some(o => o.id === target.id);
  }
  private menuCurrent(target: Menu): boolean {
    return this.menu === target && this.current(target) && this.runtime.properties.selectedOpening?.id === target.id;
  }
  close(): void {
    if (!this.menu) return;
    this.presentation.retire(); this.menu = null; this.host.requestUpdate();
  }
  dispose(): void { this.close(); this.presentation.dispose(); }
  openAt(event: MouseEvent, id: string, extra: EditorMenuItem[] = []): boolean {
    if (!this.allowed) return false;
    const h = this.host;
    const target: Menu = { id, space: h._space, authority: h._configWriteContext.claim(),
      revision: h._adoption.adoptionEpoch, epoch: h._cfgEpoch, navigation: this.runtime.navigationIntent,
      x: event.clientX, y: event.clientY, extra };
    if (!this.current(target)) return false;
    const show = () => {
      if (!this.current(target) || !this.runtime.properties.select('opening', target.id)) return;
      this.runtime.roomMenu.close(); this.menu = target; h.requestUpdate();
    };
    if (this.runtime.properties.beforeIntent(show)) show();
    return true;
  }
  private command(target: Target, command: Command = 'settings'): void {
    const current = () => (!('x' in target) || this.menu === target) && this.current(target)
      && this.runtime.properties.selectedOpening?.id === target.id;
    if (!current()) return;
    const run = () => {
      if (!current()) return;
      this.close();
      if (command === 'hinges' || command === 'side') {
        const space = this.host._curSpaceCfg;
        const index = space?.openings?.findIndex((opening: OpeningCfg) => opening.id === target.id) ?? -1;
        const previous = space?.openings?.[index];
        const next = previous && changeOpeningOrientation(previous, command, this.host._haOpeningFeaturesApi);
        if (next && space?.openings) {
          const before = this.runtime._geometrySnapshot();
          if (!before) return;
          space.openings[index] = next;
          this.runtime._commitPhysicalGeometry(this.host._t('history.edit_opening'), before, [], true,
            { kind: 'openings', ids: [target.id] });
          this.host.requestUpdate();
        }
        return;
      }
      const opening = this.host._openingsR.find(o => o.id === target.id);
      if (!opening) return;
      this.runtime._editOpening(opening);
      if (command === 'delete' && this.host._openingDialog?.id === target.id) this.runtime._deleteOpening();
    };
    if (this.runtime.properties.beforeIntent(run, true)) run();
  }
  actions(id: string, menu?: Menu): EditorMenuItem[] {
    const h = this.host;
    const owner = menu ?? { id, space: h._space, authority: h._configWriteContext.claim(),
      revision: h._adoption.adoptionEpoch, epoch: h._cfgEpoch, navigation: this.runtime.navigationIntent };
    const actions = openingOrientationActions(h._openingsR.find(o => o.id === id), h._haOpeningFeaturesApi);
    return [
      { key: 'settings', action: 'opening-settings', label: this.runtime.properties.t('opening_settings'), invoke: () => this.command(owner) },
      ...(actions.hinges ? [{ key: 'hinges', action: 'opening-swap-hinges', label: this.runtime.properties.t('hinge'),
        disabled: actions.disabled, invoke: () => this.command(owner, 'hinges') }] : []),
      ...(actions.side ? [{ key: 'side', action: 'opening-change-side', label: this.runtime.properties.t('change_opening_side'),
        disabled: actions.disabled, invoke: () => this.command(owner, 'side') }] : []),
      { key: 'delete', action: 'opening-delete', label: this.host._t('btn.delete'), invoke: () => this.command(owner, 'delete') },
    ];
  }
  render() {
    if (this.menu && !this.menuCurrent(this.menu)) this.close();
    const owner = this.menu;

    return this.presentation.render(owner ? {
      token: owner, hp: 'opening-context-menu', targetId: owner.id, anchor: menuPoint(owner.x, owner.y),
      label: this.runtime.properties.t('opening_settings'),
      returnFocus: this.host.renderRoot.querySelector('[data-hp="editor-close"]'),
      current: () => this.menuCurrent(owner), close: () => this.close(),
      items: [...this.actions(owner.id, owner), ...owner.extra],
    } : null);
  }
}
