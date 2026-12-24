import { LitElement, css, unsafeCSS, html, nothing, type TemplateResult } from 'lit';
import { foldSearch } from './logic';
import { controlMotion, controlMotionReduced, controlSurfaceFrames } from './ui-motion';
import { floatingSurfaceCss } from './styles/floating-surface.styles';
import { settingsActionTransition, settingsChoiceHover } from './styles/settings-action.styles';
import { selectionListCss } from './styles/selection-list.styles';
import { controlReducedMotionCss } from './styles/ui-motion.styles';
import { FloatingSurfaceController } from './floating-surface-controller';
import { floatingViewport, placeFloatingSurface } from './floating-surface';

let sequence = 0;

/** Enhances an existing select without changing its value/change contract.
 * The native control remains the single source of options and saved values.
 * Loaded only by settings; first-run onboarding keeps its native control. */
export class HpSettingsSelect extends LitElement {
  static properties = {
    _version: { state: true }, _open: { state: true }, _active: { state: true },
    pointerHover: { type: Boolean, attribute: 'data-pointer-hover', reflect: true },
  };
  static styles = unsafeCSS(floatingSurfaceCss('.menu', '5px') + selectionListCss('[role=option]', '[aria-selected=true]', '.active') + css`
    :host { display:block; position:relative; min-width:0; font:inherit; }
    ::slotted(select) { position:absolute!important; width:1px!important; height:1px!important;
      min-width:0!important; min-height:0!important; padding:0!important; margin:0!important;
      border:0!important; overflow:hidden!important; contain:strict;
      clip-path:inset(50%); opacity:0; pointer-events:none; }
    button { box-sizing:border-box; width:100%; min-height:44px; padding:10px 14px;
      display:flex; align-items:center; gap:14px; text-align:start; border:1px solid var(--hpf-line,var(--divider-color,#7776));
      border-radius:8px; background:var(--hpf-control-surface,var(--hpf-canvas,var(--secondary-background-color,color-mix(in srgb,var(--card-background-color,#202126) 90%,var(--primary-text-color,#e6e7eb)))));
      color:var(--primary-text-color,#e6e7eb); font:inherit; line-height:20px; cursor:pointer;
    }
    button span { flex:1; min-width:0; overflow-wrap:anywhere; }
    button svg { width:18px; height:18px; flex:none; fill:currentColor; }
    button[aria-expanded=true] svg { transform:rotate(180deg); }
    button { outline:none; box-shadow:none; }
    button.hpf-tab-focus:focus { border-color:var(--hpf-accent,var(--primary-color,#03a9f4)); }
    .menu:focus-visible { outline:2px solid var(--hpf-accent,var(--primary-color,#03a9f4)); outline-offset:2px; }
    button:disabled { opacity:.45; cursor:not-allowed; }
    .menu { position:fixed; inset:auto; margin:0; box-sizing:border-box; z-index:10000;
      max-height:320px; overflow:auto; overscroll-behavior:contain; font:inherit; opacity:0; }
    :host([fit-options]) .menu { scrollbar-width:thin; }
    .menu.visible { opacity:1; }
    .menu:not(.visible) { pointer-events:none; }
    [role=option] { display:flex; gap:12px; align-items:center; min-height:44px; box-sizing:border-box;
      padding:10px 12px; border-radius:6px; cursor:pointer; overflow-wrap:anywhere; }
    [role=option] span { flex:1; min-width:0; }
    [role=option][aria-selected=true] { color:var(--hpf-accent,var(--primary-color,#03a9f4)); }
    [role=option][aria-disabled=true] { opacity:.45; cursor:not-allowed; background:transparent; }
    @media(max-width:550px) { button { font-size:16px; } }
    :host([variant^='header']) button { height:44px; min-height:44px; padding:10px 14px; border-radius:7px; font-size:13px; }
    :host([variant^='header']) button span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    :host([variant='header']) button { padding-inline:12px; gap:8px; background:transparent; border-radius:7px 0 0 7px; }
  `.cssText + `
    :host([data-pointer-hover]) button:hover { ${settingsChoiceHover} }
    button, [role=option] { ${settingsActionTransition} }
    button svg { transition:transform ${controlMotion.paint.duration}ms ${controlMotion.paint.easing}; }
    ${controlReducedMotionCss('button,button svg,.menu,[role=option]')}
  `);
  declare private _version: number;
  private _open = false;
  private _active = -1;
  pointerHover = false;
  private readonly uid = `hp-select-${++sequence}`;
  private readonly floating = new FloatingSurfaceController(this, 'select', (e) => this.keydown(e));
  private observer?: MutationObserver;
  private headerResize?: ResizeObserver;
  private dispose?: () => void;
  private closeTimer?: number;
  private motion?: Animation;
  private fallback = false;
  private typeahead = '';
  private lastType = 0;
  private get native(): HTMLSelectElement | null { return this.querySelector('select'); }
  private get label(): string {
    return this.native?.getAttribute('aria-label') || this.native?.labels?.[0]?.textContent?.trim()
      || this.closest('.hpf-field')?.querySelector('.hpf-label')?.textContent?.trim()
      || (this.previousElementSibling?.tagName === 'LABEL' ? this.previousElementSibling.textContent?.trim() : '')
      || this.native?.name || '';
  }
  private get options(): HTMLOptionElement[] { return Array.from(this.native?.options || []).filter(o => !o.hidden); }
  private disabled(option: HTMLOptionElement): boolean { return option.disabled || (option.parentElement instanceof HTMLOptGroupElement && option.parentElement.disabled); }
  private sync = (): void => {
    const select = this.native;
    if (select) { select.tabIndex = -1; select.setAttribute('aria-hidden', 'true'); }
    if (select?.disabled) this.close();
    this._version = (this._version || 0) + 1;
  };
  connectedCallback(): void {
    super.connectedCallback();
    this.observer = new MutationObserver(this.sync);
    this.observer.observe(this, { subtree:true, childList:true, characterData:true, attributes:true,
      attributeFilter:['selected','disabled','label','value','aria-label'] });
    this.addEventListener('change', this.sync);
    this.sync();
  }
  disconnectedCallback(): void {
    this.close(false, true); this.observer?.disconnect(); this.removeEventListener('change', this.sync);
    super.disconnectedCallback();
  }
  private surface(): HTMLElement | null { return this.floating.surface('.menu', !this.fallback); }
  private menu(popover: boolean): TemplateResult {
    const options = this.options;
    return html`<div class="menu" role="listbox" id=${this.uid} data-hp="select-menu" tabindex="-1" popover=${popover ? 'manual' : nothing}
      aria-label=${this.label}
      aria-activedescendant=${this._active >= 0 ? `${this.uid}-${this._active}` : nothing}
      @keydown=${(e: KeyboardEvent) => this.keydown(e)}>
      ${options.map((option, i) => html`<div role="option" id=${`${this.uid}-${i}`} data-hp="select-option" data-id=${option.value}
        class=${i === this._active ? 'active' : ''} aria-selected=${String(option.selected)}
        aria-disabled=${String(this.disabled(option))} @click=${() => this.choose(i)}>
        <span>${option.label}</span><b aria-hidden="true">${option.selected ? '✓' : ''}</b>
      </div>`)}
    </div>`;
  }
  private renderFallback(): void { this.floating.renderFallback(this.menu(false), HpSettingsSelect.styles.cssText); }
  private position = (): void => {
    if (!this._open) return;
    const win = this.floating.window(), button = this.renderRoot.querySelector('button'), surface = this.surface();
    if (!win || !button || !surface) return;
    const anchor = button.getBoundingClientRect(), viewport = floatingViewport(win);
    this.floating.recordAnchor(anchor);
    surface.style.width = `${Math.min(Math.max(anchor.width, 180), viewport.width - 16)}px`;
    // Short toolbar lists can use the space below the trigger (7px gap, 8px viewport inset).
    const maxHeight = this.hasAttribute('fit-options')
      ? Math.max(0, viewport.top + viewport.height - anchor.bottom - 15)
      : 320;
    surface.style.maxHeight = `${Math.min(maxHeight, viewport.height - 16)}px`;
    const place = placeFloatingSurface(anchor, surface.getBoundingClientRect(), viewport);
    surface.style.left = `${place.left}px`; surface.style.top = `${place.top}px`;
  };
  private outside = (e: PointerEvent): void => { if (!this.floating.containsPath(e.composedPath())) this.close(); };
  private focusout = (): void => { queueMicrotask(() => { if (this._open && !this.floating.ownsActiveElement()) this.close(); }); };
  private async open(): Promise<void> {
    if (this._open || !this.native || this.native.disabled) return;
    const win = this.floating.window(); if (!win) return;
    if (this.closeTimer) win.clearTimeout(this.closeTimer);
    this.motion?.cancel(); this.motion = undefined;
    this.closeTimer = undefined; this.floating.destroy();
    this._open = true; this._active = this.options.findIndex(o => o.selected && !this.disabled(o));
    if (this._active < 0) this._active = this.options.findIndex(o => !this.disabled(o));
    this.fallback = !this.floating.usesPopover();
    await this.updateComplete;
    if (!this._open) return;
    if (!this.fallback) {
      try { this.surface()?.showPopover(); } catch { this.fallback = true; }
    }
    if (this.fallback) this.renderFallback();
    const surface = this.surface();
    if (surface) surface.inert = false;
    this.position();
    if (surface && this.hasAttribute('fit-options') && surface.scrollHeight > surface.clientHeight) {
      const current = surface.querySelector<HTMLElement>('[aria-selected=true]');
      if (current) surface.scrollTop = current.offsetTop - (surface.clientHeight - current.offsetHeight) / 2;
    }
    this.dispose = this.floating.dialog()?.registerOverlay({ owner:this, group:'transient',
      close: reason => this.close(reason === 'escape') });
    this.ownerDocument.addEventListener('pointerdown', this.outside, true);
    this.ownerDocument.addEventListener('focusout', this.focusout);
    // Header wrapping settles after window.resize. Follow both the row and
    // the action group while the popup is open, including display:contents.
    const head = this.hasAttribute('fit-options') && this.closest('.head');
    if (head && this.parentElement) {
      this.headerResize = new ResizeObserver(this.position);
      this.headerResize.observe(head);
      this.headerResize.observe(this.parentElement);
    }
    this.floating.followAnchor(this.position, () => this.close(),
      () => this.renderRoot.querySelector('button')?.getBoundingClientRect());
    win.addEventListener('resize', this.position); win.visualViewport?.addEventListener('resize', this.position);
    win.visualViewport?.addEventListener('scroll', this.position);
    this.surface()?.focus({preventScroll:true});
    win.requestAnimationFrame(() => {
      if (!this._open) return;
      const surface = this.surface();
      surface?.classList.add('visible');
      if (surface && !controlMotionReduced(win)) {
        this.motion = surface.animate(controlSurfaceFrames(true), { ...controlMotion.appear, fill:'both' });
      }
    });
  }
  private close(refocus = false, immediate = false): void {
    this._open = false; this.dispose?.(); this.dispose = undefined;
    this.ownerDocument.removeEventListener('pointerdown', this.outside, true);
    this.ownerDocument.removeEventListener('focusout', this.focusout);
    this.headerResize?.disconnect(); this.headerResize = undefined;
    this.floating.stopFollowing();
    const win = this.floating.window();
    win?.removeEventListener('resize', this.position); win?.visualViewport?.removeEventListener('resize', this.position);
    win?.visualViewport?.removeEventListener('scroll', this.position);
    const surface = this.surface();
    const style = surface && win ? win.getComputedStyle(surface) : null;
    const from = style ? { opacity:style.opacity, translate:style.translate } : undefined;
    this.motion?.cancel(); this.motion = undefined;
    surface?.classList.remove('visible');
    if (surface) surface.inert = true;
    const finish = () => {
      if (!this.fallback) { try { surface?.hidePopover(); } catch { /* detached native surface */ } }
      this.floating.destroy(); this.closeTimer = undefined;
      this.motion?.cancel(); this.motion = undefined;
      if (surface) surface.inert = false;
    };
    if (this.closeTimer) win?.clearTimeout(this.closeTimer);
    if (immediate || !win || controlMotionReduced(win)) finish();
    else {
      this.motion = surface?.animate(controlSurfaceFrames(false, from), { ...controlMotion.leave, fill:'both' });
      this.closeTimer = win.setTimeout(finish, controlMotion.leave.duration);
    }
    if (refocus) this.renderRoot.querySelector<HTMLButtonElement>('button')?.focus();
  }
  private choose(index: number): void {
    const option = this.options[index], select = this.native;
    if (!option || !select || this.disabled(option)) return;
    select.value = option.value;
    select.dispatchEvent(new Event('change', {bubbles:true, composed:true}));
    this.sync(); this.close(true);
  }
  private keydown(e: KeyboardEvent): void {
    if (e.defaultPrevented) return;
    if (!this._open) {
      if (['ArrowDown','ArrowUp','Enter',' '].includes(e.key)) { e.preventDefault(); void this.open(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.close(true); return; }
    if (e.key === 'Tab') { this.close(true); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.choose(this._active); return; }
    const available = this.options.map((o,i) => this.disabled(o) ? -1 : i).filter(i => i >= 0);
    let next = this._active;
    if (e.key === 'Home') next = available[0];
    else if (e.key === 'End') next = available[available.length - 1];
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const step = e.key === 'ArrowDown' ? 1 : -1;
      next = available[(available.indexOf(this._active) + step + available.length) % available.length];
    } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const now = Date.now(); this.typeahead = now - this.lastType > 700 ? e.key : this.typeahead + e.key; this.lastType = now;
      next = available.find(i => foldSearch(this.options[i].label).startsWith(foldSearch(this.typeahead))) ?? this._active;
    } else return;
    e.preventDefault(); e.stopPropagation(); this._active = next ?? -1;
    void this.updateComplete.then(() => {
      const surface = this.surface(), visible = surface?.classList.contains('visible');
      if (this.fallback) { this.renderFallback(); if (visible) this.surface()?.classList.add('visible'); }
      this.surface()?.querySelector(`#${this.uid}-${this._active}`)?.scrollIntoView({block:'nearest'});
    });
  }
  render(): TemplateResult {
    return html`<slot @slotchange=${this.sync}></slot><button part="control" type="button" data-hp="select-trigger" aria-controls=${this.uid} ?disabled=${this.native?.disabled}
      data-hp-tooltip=${this.hasAttribute('label-tooltip') && !this._open ? this.label : nothing}
      aria-label=${this.label ? `${this.label}: ${this.native?.selectedOptions[0]?.label || ''}` : nothing} aria-haspopup="listbox" aria-expanded=${String(this._open)}
      @keydown=${(e: KeyboardEvent) => this.keydown(e)} @click=${() => this._open ? this.close(true) : void this.open()}>
      <span part="label">${this.native?.selectedOptions[0]?.label || ''}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5z"/></svg>
    </button>${!this.fallback ? this.menu(true) : nothing}`;
  }
}
if (typeof customElements !== 'undefined' && !customElements.get('hp-settings-select')) customElements.define('hp-settings-select', HpSettingsSelect);
