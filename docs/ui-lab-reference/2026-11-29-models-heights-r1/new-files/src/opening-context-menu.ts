import { EditorContextMenu, menuPoint } from './editor-context-menu';
import { planHostOf } from './ha-plan-host';
import { motionOpeningFeatures, windowOpeningFeatures } from './opening-features';
import type { OpeningCfg } from './types';
import type { HouseplanEditorRuntime } from './houseplan-editor-runtime';

type Target = { id: string; space: string; authority: object; revision: number; epoch: number; navigation: number };
type Menu = Target & { x: number; y: number };
type Command = 'settings' | 'hinges' | 'side' | 'delete';

/** UI Lab: all entry points reuse the existing opening edit/delete commands. */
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
    return this.allowed && h._space === target.space && h._cfgRev === target.revision && h._cfgEpoch === target.epoch
      && this.runtime.navigationIntent === target.navigation && h._configWriteContext.current(target.authority, planHostOf(h))
      && h._openingsR.some(o => o.id === target.id);
  }
  close(): void {
    if (!this.menu) return;
    this.presentation.retire(); this.menu = null; this.host.requestUpdate();
  }
  dispose(): void { this.close(); this.presentation.dispose(); }
  open(event: MouseEvent): void {
    if (event.defaultPrevented || !this.allowed) return;
    const opening = this.runtime._openingAt(this.runtime._svgPoint(event));
    if (!opening) return;
    event.preventDefault(); event.stopPropagation();
    const h = this.host;
    const target: Menu = { id: opening.id, space: h._space, authority: h._configWriteContext.claim(),
      revision: h._cfgRev, epoch: h._cfgEpoch, navigation: this.runtime.navigationIntent,
      x: event.clientX, y: event.clientY };
    const show = () => {
      if (!this.current(target) || !this.runtime.properties.select('opening', target.id)) return;
      this.runtime.roomMenu.close(); this.menu = target; h.requestUpdate();
    };
    if (this.runtime.properties.beforeIntent(show)) show();
  }
  private actions(opening?: OpeningCfg) {
    const motion = opening && motionOpeningFeatures(opening);
    const window = opening && windowOpeningFeatures(opening);
    const known = !!opening && (!opening.opening_features || !!motion || !!window);
    return {
      hinges: known && opening?.type === 'door' && motion?.mechanism !== 'slide',
      side: known && (opening?.type === 'window'
        || (opening?.type === 'door' || opening?.type === 'gate') && motion?.mechanism !== 'slide'),
      disabled: !!opening?.opening_features && this.host._haOpeningFeaturesApi !== 1,
    };
  }
  private command(target: Target, command: Command = 'settings'): void {
    if (!this.current(target)) return;
    const run = () => {
      if (!this.current(target)) return;
      this.close();
      const opening = this.host._openingsR.find(o => o.id === target.id);
      if (!opening) return;
      const actions = this.actions(opening);
      if ((command === 'hinges' || command === 'side') && (!actions[command] || actions.disabled)) return;
      this.runtime._editOpening(opening);
      const draft = this.host._openingDialog;
      if (draft?.id !== target.id) return;
      if (command === 'delete') this.runtime._deleteOpening();
      else if (command === 'hinges' || command === 'side') {
        if (command === 'hinges') draft.flipH = !draft.flipH;
        else if (draft.type === 'window' && draft.openingFeatures && 'leaves' in draft.openingFeatures) {
          draft.openingFeatures.side = draft.openingFeatures.side === 'positive' ? 'negative' : 'positive';
          draft.featuresTouched = true;
        } else draft.flipV = !draft.flipV;
        this.runtime._saveOpening();
      }
    };
    if (this.runtime.properties.beforeIntent(run, true)) run();
  }
  render() {
    if (this.menu && !this.current(this.menu)) this.close();
    const owner = this.menu;
    const actions = this.actions(owner ? this.host._openingsR.find(o => o.id === owner.id) : undefined);
    return this.presentation.render(owner ? {
      token: owner, hp: 'opening-context-menu', anchor: menuPoint(owner.x, owner.y),
      label: this.runtime.properties.t('opening_settings'),
      returnFocus: this.host.renderRoot.querySelector('[data-hp="editor-close"]'),
      current: () => this.menu === owner && this.current(owner), close: () => this.close(),
      items: [
        { key: 'settings', action: 'opening-settings', label: this.runtime.properties.t('opening_settings'), invoke: () => this.command(owner) },
        ...(actions.hinges ? [{ key: 'hinges', action: 'opening-swap-hinges', label: this.runtime.properties.t('hinge'),
          disabled: actions.disabled, invoke: () => this.command(owner, 'hinges') }] : []),
        ...(actions.side ? [{ key: 'side', action: 'opening-change-side', label: this.runtime.properties.t('change_opening_side'),
          disabled: actions.disabled, invoke: () => this.command(owner, 'side') }] : []),
        { key: 'delete', action: 'opening-delete', label: this.host._t('btn.delete'), invoke: () => this.command(owner, 'delete') },
      ],
    } : null);
  }
}
