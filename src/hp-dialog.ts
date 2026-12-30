import { LitElement, css, html, nothing, unsafeCSS, type PropertyValues } from 'lit';
import { live } from 'lit/directives/live.js';
import {setToastOwner, toastRootOf, type ToastOwner} from './toast-presentation';
import {toastStyles} from './styles/toast.styles';
import { prepareDialogReturnFocus } from './dialog-return-focus';
import { acquireButtonTabFocus } from './ui-button-tab-focus';
import { DialogExitController } from './dialog-exit';
import { controlMotion, controlSurfaceFrames } from './ui-motion';
import { controlMotionStyles } from './styles/ui-motion.styles';
import { noticeStyles } from './styles/notice.styles';
import { haDialogMotion } from './ha-dialog-motion';
import { staticReadingCss } from './styles/reading-kit.styles';

type FocusSession = {
  dialogs: Set<HpDialog>;
  opener: HTMLElement | null;
};

export type HpOverlayCloseReason = 'escape' | 'exclusive' | 'outside' | 'scroll' | 'toast' | 'disconnect';

export type HpOverlayRegistration = {
  owner: HTMLElement;
  close: (reason: HpOverlayCloseReason) => void;
  group?: 'transient' | string;
};

type OverlayEntry = HpOverlayRegistration & { token: symbol };

// A card can replace one dialog with another in the same Lit update (for
// example, device info -> device editor) or open a child dialog above a parent.
// Keep the original opener per render root so those transitions do not lose it.
const focusSessions = new WeakMap<Node, FocusSession>();
let dialogSequence = 0;

/**
 * Shared modal shell for Houseplan.
 *
 * Home Assistant provides the visual surface and focus trap through ha-dialog
 * for ordinary dialogs. Alert confirmations deliberately use the native branch:
 * the pinned HA component exposes an alert type but does not forward its role
 * to the actual dialog. Both branches expose the same `hp-close` contract and
 * restore focus to the control that opened the dialog.
 */
export class HpDialog extends LitElement {
  static properties = {
    title: { type: String },
    subtitle: { type: String },
    iconBadge: { type: String, attribute: 'icon-badge' },
    icon: { type: String },
    wide: { type: Boolean, reflect: true },
    alert: { type: Boolean, reflect: true },
    describedBy: { type: String, attribute: 'described-by' },
    dismissOnScrim: { type: Boolean, attribute: 'dismiss-on-scrim' },
    // #508: ha-dialog scrolls its own `.body`; a consumer whose content is
    // itself a scroll container (overflow:auto + overscroll-behavior:contain)
    // must be height-bound by a flex column, or Chromium stops scroll chaining
    // at the never-scrolling child and neither wheel nor touch reaches HA's
    // scroller. `flex-content` forwards ha-dialog's public `flexcontent`.
    flexContent: { type: Boolean, reflect: true, attribute: 'flex-content' },
    // #600 §3.1 «Шапка»: бейдж с именем пространства справа от заголовка и
    // признак «диалог настроек» — оболочка референса (560, один скроллер).
    badge: { type: String },
    formShell: { type: Boolean, reflect: true, attribute: 'form-shell' },
    hass: { attribute: false },
  };

  iconBadge = '';

  static styles = [noticeStyles, toastStyles, controlMotionStyles,
    unsafeCSS(staticReadingCss('.title-text, .subtitle, .badge')), css`
    .context-icon { position:relative; display:inline-flex; flex:none; }
    .context-icon ha-icon:last-child { position:absolute; inset:auto -4px -4px auto; --mdc-icon-size:20px; border-radius:4px; background:var(--card-background-color,var(--hp-bg,#202126)); }
    :host {
      display: contents;
      --hp-dialog-separator: 1px solid var(--hp-line, var(--divider-color, rgb(255 255 255 / .12)));
      color: var(--primary-text-color, #e6e7eb);
      font: inherit;
    }

    ha-dialog {
      --ha-dialog-show-duration: var(--hpf-appear-duration);
      --ha-dialog-hide-duration: var(--hpf-leave-duration);
      --dialog-content-padding: 0;
      --dialog-surface-background: var(--card-background-color, var(--hp-bg, #202126));
      --ha-dialog-border-radius: var(--rad-l, 18px);
      /* HA's ha-dialog-header defaults this custom property to a one-line
         fixed height.  Our localized slot is intentionally allowed to wrap,
         so leaving that default in place clips every line after the first at
         the bottom of the header.  auto is HA's public sizing hook and also
         stays harmless on older ha-dialog implementations that do not consume
         it. */
      --ha-dialog-header-title-height: auto;
      color: inherit;
    }

    ha-dialog::part(dialog) {
      border: 1px solid var(--hp-accent, #d89300);
      box-shadow: var(--shadow-3, 0 18px 48px rgb(0 0 0 / 0.34));
      overflow: hidden;
    }

    /* The HA header slot is a flex item with a constrained inline size.  The
       old inline-flex title kept its min-content width, so HA clipped the last
       word instead of giving it a second line.  Keep every wrapper shrinkable
       and let the text wrap; this applies to every hp-dialog, including long
       device names and translated titles. */
    .header-title-slot {
      display: block;
      flex: 1 1 auto;
      width: 100%;
      max-width: 100%;
      min-width: 0;
      box-sizing: border-box;
      white-space: normal;
    }

    .title {
      display: flex;
      flex: 1 1 auto;
      align-items: center;
      gap: var(--sp-4, 12px);
      width: 100%;
      max-width: 100%;
      min-width: 0;
      font-weight: 600;
      line-height: 1.25;
      white-space: normal;
    }

    .title ha-icon {
      flex: none;
      color: var(--hp-accent, #d89300);
      --mdc-icon-size: var(--hp-dialog-icon-size, 24px);
    }

    .title-text {
      flex: 1 1 auto;
      min-width: 0;
      max-width: 100%;
      white-space: normal;
      overflow-wrap: anywhere;
      word-break: normal;
    }

    /* #600 §3.1: бейдж имени пространства — 14 px, радиус 7, обрезка 180 px. */
    .badge {
      flex: none;
      max-width: 180px;
      padding: 5px 8px;
      border-radius: 7px;
      background: rgb(127 127 127 / 0.16);
      color: var(--secondary-text-color, inherit);
      font-size: .875rem;
      font-weight: 400;
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }


    .footer {
      /* ha-dialog lays out its footer slot as a flex row. display: contents
         exposed the consumer's action row as a shrink-to-fit flex item, so a
         wide device dialog got a half-width divider and its Hide action slid
         toward the centre. Keep one full-width slot item in both HA and the
         native fallback. */
      display: block;
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
    }
    .footer.has-footer { border-block-start:var(--hp-dialog-separator); }

    ::slotted([slot='footer']) {
      width: 100%;
      box-sizing: border-box;
    }

    dialog {
      width: fit-content;
      height: fit-content;
      max-width: none;
      max-height: none;
      inset: 0;
      margin: auto;
      padding: 0;
      border: 0;
      overflow: visible;
      color: inherit;
      background: transparent;
    }

    dialog::backdrop {
      background: var(--mdc-dialog-scrim-color, rgb(0 0 0 / 0.45));
    }

    .surface {
      width: min(360px, 92vw);
      max-height: 92vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-sizing: border-box;
      color: inherit;
      background: var(--card-background-color, var(--hp-bg, #202126));
      border: 1px solid var(--hp-accent, #d89300);
      border-radius: var(--rad-l, 18px);
      box-shadow: var(--shadow-3, 0 18px 48px rgb(0 0 0 / 0.34));
    }

    :host([wide]) .surface {
      width: min(var(--hp-dialog-wide-width, 500px), 94vw);
    }

    /* #990: the existing native exit reversed, only for unsaved-draft prompts. */
    :host(.discard-confirm-dialog) {
      --hp-dialog-close-transition: var(--hpf-paint-duration) var(--hpf-paint-easing);
      --hp-dialog-close-hover-transform: rotate(90deg) scale(1.12);
    }
    .surface { animation: hp-ui-appear var(--hpf-appear-duration) var(--hpf-appear-easing) both; }
    dialog.exiting .surface { animation: none; }
    @media (prefers-reduced-motion: reduce) {
      :host(.discard-confirm-dialog) {
        --hp-dialog-close-transition: none;
        --hp-dialog-close-hover-transform: none;
      }
    }

    /* #600: диалоги настроек (атрибут form-shell) — оболочка референса. Ширина 560
       через переменную, которую уже читает :host([wide]); высота min(940,
       окно − 48); единственный скроллер — .content, тело формы высотой не
       владеет (К6). Generic wide и остальные диалоги не трогаются (Q7). */
    :host([form-shell]) {
      --hp-dialog-wide-width: 560px;
    }
    :host([form-shell]) ha-dialog {
      /* Public HA dialog hooks. Keep the authentic branch on the same outer
         geometry as the native form shell without reaching into HA's shadow
         tree. The light-DOM form owns its 16 px canvas padding, so HA must not
         add a second inset around it. */
      --ha-dialog-width-md: var(--hp-dialog-wide-width);
      --ha-dialog-max-height: min(940px, calc(100dvh - 48px));
      --dialog-content-padding: 0;
    }
    .subtitle { display:block; margin-top:5px; font-size:12px; font-weight:400; color:var(--secondary-text-color); }
    :host([form-shell]) .surface { max-height: min(940px, calc(100vh - 48px)); }
    :host([form-shell]) .content {
      flex: 1 1 auto;
      overflow-y: auto;
      overflow-x: hidden;
      overscroll-behavior: contain;
      background: var(--secondary-background-color, color-mix(in srgb, var(--card-background-color, var(--hp-bg, #202126)) 90%, var(--primary-text-color, #000)));
    }
    :host([form-shell]) .close { width: 44px; height: 44px; }
    :host([form-shell]) .header { min-height: 70px; }
    :host([settings-layout]) ha-dialog { --ha-dialog-min-height:min(var(--hp-dialog-settings-height,756px), calc(100dvh - 48px)); --ha-dialog-max-height:min(var(--hp-dialog-settings-height,756px), calc(100dvh - 48px)); --ha-dialog-border-radius:13px; }
    :host([settings-layout]) .surface { height:min(var(--hp-dialog-settings-height,756px), calc(100dvh - 48px)); max-height:min(var(--hp-dialog-settings-height,756px), calc(100dvh - 48px)); border-color:var(--divider-color,#dce2e6); border-radius:13px; }
    :host([settings-layout]) .header { min-height:78px; }
    /* In the native flex shell a long title sets the header height; only the
       scrollable body should yield space to it. HA owns its own slot layout. */
    :host([settings-layout]) .surface > .header { flex-shrink:0; }
    :host([settings-layout]) .footer { padding:0; }
    :host([settings-layout]) .header .close { order:-1; }
    :host([settings-layout]) .title-text { font-size:18px; }
    :host([settings-layout]) .content { display:flex; flex-direction:column; background:var(--card-background-color,var(--hp-bg,#202126)); }
    :host([settings-layout]) ::slotted(.hpf-settings-form) { flex:1 0 auto; }
    :host([settings-layout]:is([data-kind=marker],[data-kind=space],[data-kind=settings])) ::slotted(.hpf-settings-form) { flex:1 1 0; min-height:0; overflow:hidden; }
    :host(.ui-dialog[settings-layout]) .header,
    :host([data-kind=pdf][settings-layout]) .header { padding:12px 16px; }
    :host([compact]) { --hp-dialog-wide-width:560px; }
    :host([settings-layout][compact]) ha-dialog { --ha-dialog-min-height:0px; --ha-dialog-max-height:calc(100dvh - 48px); }
    :host([settings-layout][compact]) .surface { height:auto; max-height:calc(100dvh - 48px); }
    :host(.decor-properties-dialog) .header { gap:12px; }
    :host(.decor-properties-dialog) .title-text { line-height:24px; }
    @media (max-width: 550px) {
      /* The native flex shell must not stretch the form's mobile two-row
         navigation grid: auto rows otherwise share hundreds of spare pixels.
         HA owns its own content sizing; leave that branch untouched. */
      :host([settings-layout]:not([ha-dialog-shell])) ::slotted(.hpf-settings-form) { flex:0 0 auto; }
      :host([settings-layout]:is([data-kind=marker],[data-kind=space],[data-kind=settings])) ::slotted(.hpf-settings-form) { flex:1 1 0; }
    }
    @media (max-width: 480px) {
      :host([settings-layout]) .surface { height:100dvh; max-height:100dvh; }
      :host([settings-layout]) ha-dialog { --ha-dialog-max-height:100dvh; }
      :host([form-shell]) ha-dialog {
        --ha-dialog-width-md: var(--safe-width, 100vw);
        --ha-dialog-width-full: var(--safe-width, 100vw);
        --ha-dialog-min-height: var(--safe-height, 100dvh);
        --ha-dialog-max-height: var(--safe-height, 100dvh);
        --ha-dialog-border-radius: 0;
        --dialog-surface-margin-top: 0;
      }
      :host([form-shell]) .surface { width: 100vw; max-height: 100vh; border: 0; border-radius: 0; }
      :host([form-shell]) .badge { max-width: 105px; }
    }
    /* HA itself switches every dialog to fullscreen when viewport height is
       500 px or less. Its radius token is inherited from hp-dialog, so mirror
       the public responsive token here instead of leaving rounded corners on
       an otherwise edge-to-edge authentic HA surface. */
    @media (max-height: 500px) {
      :host([form-shell]) ha-dialog {
        --ha-dialog-border-radius: 0;
        --dialog-surface-margin-top: 0;
      }
    }

    .header {
      min-height: 56px;
      display: flex;
      align-items: center;
      gap: var(--sp-4, 12px);
      padding: var(--sp-4, 12px) var(--sp-5, 16px);
      box-sizing: border-box;
      border-bottom: var(--hp-dialog-separator);
    }

    .header .title {
      flex: 1;
    }

    .close {
      width: 40px;
      height: 40px;
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      color: inherit;
      background: transparent;
      border: 0;
      border-radius: 50%;
      cursor: pointer;
      transition:var(--hp-dialog-close-transition,none);
    }
    .close ha-icon { transition:var(--hp-dialog-close-transition,none); }
    .hp-dialog-return-focus:focus-visible { outline:none!important; }
    dialog.exiting { pointer-events:none; }
    dialog.exiting:popover-open { display:block; }
    dialog.exiting::backdrop { pointer-events:none; animation:hp-ui-leave var(--hpf-leave-duration) var(--hpf-leave-easing) both; }

    :host([data-pointer-hover]) .close:hover,
    .close.hpf-tab-focus:focus {
      background: rgb(127 127 127 / 0.16);
    }
    .close { outline:none; border:1px solid transparent; box-sizing:border-box; }
    :host([data-pointer-hover]) .close:hover,
    .close.hpf-tab-focus:focus { border-color:var(--primary-color); }
    :host([data-pointer-hover]) .close:hover ha-icon { transform:var(--hp-dialog-close-hover-transform,none); }

    .content {
      min-height: 0;
      display: flex;
      flex-direction: column;
    }

    .overlay-portal {
      position: fixed;
      z-index: 2147483647;
      inset: 0;
      overflow: visible;
      pointer-events: none;
    }

    .overlay-portal:empty {
      display: none;
    }

    .overlay-portal > * {
      pointer-events: auto;
    }
  `];

  title = '';
  icon = '';
  badge = '';
  formShell = false;
  subtitle = '';
  wide = false;
  alert = false;
  describedBy = '';
  dismissOnScrim = false;
  flexContent = false;
  hass: any = null;
  private _hasFooter = false;
  private readonly _footerChanged = (): void => {
    const slot = this.renderRoot.querySelector<HTMLSlotElement>('slot[name="footer"]');
    const present = !!slot?.assignedNodes({flatten:true}).some(node => node.nodeType === Node.ELEMENT_NODE
      || node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim());
    if (present !== this._hasFooter) { this._hasFooter = present; this.requestUpdate(); }
  };

  private _opener: HTMLElement | null = null;
  private _focusRoot: Node | null = null;
  private _useHaDialog: boolean | null = null;
  private _closing = false;
  private _closeRequested = false;
  private readonly _exit = new DialogExitController();
  private _inertContents = new Map<HTMLElement, boolean>();
  private _exitAnimation?: Animation;
  private _releasedModal = false;
  private _toastRoot: Node | null = null;
  private _toastOwner: ToastOwner | null = null;
  private _syncToastOwner(active = !this._closing): void {
    if (!this._toastRoot) return;
    if (!active) {
      if (this._toastOwner) setToastOwner(this._toastRoot, this._toastOwner, false);
      // Accepted retirement ends this lifetime even if DialogPresence reuses
      // the same HTMLElement during its exit. A veto never reaches this path.
      this._toastOwner = null;
      return;
    }
    this._toastOwner ||= { host: this, portal: () => this.renderRoot.querySelector('.toast-portal') };
    setToastOwner(this._toastRoot, this._toastOwner, true);
  }
  private _lastInputFocus: HTMLElement | null = null;
  private _restoreInputFocus = false;
  private readonly _rememberInputFocus = (event: FocusEvent): void => {
    const input = event.composedPath().find((node): node is HTMLElement =>
      node instanceof HTMLElement && node.matches('input, textarea, select, [contenteditable="true"]'));
    if (input) this._lastInputFocus = input;
  };
  private _overlays: OverlayEntry[] = [];
  private readonly _titleId = `hp-dialog-title-${++dialogSequence}`;

  private _usesHaDialog(): boolean {
    return this._useHaDialog === true && !this.alert;
  }

  private _buttonTabFocusRelease: (() => void) | null = null;

  connectedCallback(): void {
    // #489: the host itself is the stable cross-dialog selector.  Keep this
    // outside the rendered HA/native branch so consumers never have to pierce
    // a second shadow root or care which dialog implementation is active.
    this.setAttribute('data-hp', 'dialog');
    super.connectedCallback();
    this._buttonTabFocusRelease?.();
    this._buttonTabFocusRelease = acquireButtonTabFocus(this);
    this._opener = this._deepActiveElement();
    const root = this.getRootNode();
    this._focusRoot = root;
    this._toastRoot = toastRootOf(this);
    this._syncToastOwner();
    const current = focusSessions.get(root);
    const session = current || { dialogs: new Set<HpDialog>(), opener: this._opener };
    session.dialogs.add(this);
    focusSessions.set(root, session);
    // A native fallback is a complete modal implementation, not a loading
    // placeholder. Keep the branch stable for this instance so a lazily
    // registered HA component cannot replace an open dialog mid-session.
    if (this._useHaDialog === null) {
      this._useHaDialog = !!customElements.get('ha-dialog');
    }
    // The branch is immutable for this connected instance. Reflect it only so
    // the card's light-DOM form canvas can fill HA's body without changing the
    // already-reviewed native fallback geometry.
    this.toggleAttribute('ha-dialog-shell', this._usesHaDialog());
    this.addEventListener('keydown', this._onKeyDown, true);
    this.addEventListener('focusin', this._rememberInputFocus, true);
    queueMicrotask(() => {
      // Re-entering the top layer lets the UA choose a default focus target.
      // Restore our deterministic initial target only on a real reconnect
      // recovery; ordinary updates must never steal focus from a live field.
      if (this._ensureNativeModal()) this._focusInitial();
    });
  }

  disconnectedCallback(): void {
    this._buttonTabFocusRelease?.();
    this._buttonTabFocusRelease = null;
    const released = this._releasedModal;
    this.cancelExit();
    this._syncToastOwner(false);
    this._toastRoot = null;
    this._restoreInputFocus = false;
    this.removeEventListener('keydown', this._onKeyDown, true);
    this.removeEventListener('focusin', this._rememberInputFocus, true);
    const overlays = [...this._overlays];
    this._overlays = [];
    for (const entry of overlays.reverse()) entry.close('disconnect');
    const root = this._focusRoot;
    const opener = this._opener;
    this._opener = null;
    this._focusRoot = null;
    const session = root ? focusSessions.get(root) : undefined;
    session?.dialogs.delete(this);
    super.disconnectedCallback();
    if (!root || !session) return;
    requestAnimationFrame(() => {
      const latest = focusSessions.get(root);
      if (!latest) return;
      if (!latest.dialogs.size) {
        if (!released && latest.opener?.isConnected) latest.opener.focus({ preventScroll: true });
        focusSessions.delete(root);
        return;
      }
      // Closing a child dialog returns to its trigger inside the parent. A
      // dialog-to-dialog replacement intentionally waits for the last dialog,
      // then restores the original trigger outside the whole modal session.
      const owner = opener?.closest('hp-dialog') as HpDialog | null;
      if (!released && opener?.isConnected && owner && latest.dialogs.has(owner)) {
        if (owner._restoreInputFocus) owner._focusInitial();
        else opener.focus({ preventScroll: true });
      }
    });
  }

  protected firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this._footerChanged();
    this._ensureNativeModal();
    this._syncToastOwner();
    queueMicrotask(() => this._focusInitial());
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this._ensureNativeModal();
  }

  /**
   * A modal dialog leaves the browser top layer when its host is detached, but
   * the native `open` flag can survive. Reconcile against `:modal`, not `open`,
   * after every lifecycle boundary. Closing an open non-modal dialog before
   * `showModal()` avoids InvalidStateError; a concurrent disconnect is benign
   * and a later reconnect/update gets another bounded reconciliation attempt.
   */
  private _ensureNativeModal(): boolean {
    if (this._usesHaDialog() || !this.isConnected || this._closing) return false;
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog');
    if (!dialog?.isConnected) return false;
    try {
      if (dialog.matches(':modal')) return false;
      if (dialog.open) dialog.close();
      dialog.showModal();
      return true;
    } catch {
      // No retry loop: a future update/reconnect is the next safe boundary.
      return false;
    }
  }

  private _deepActiveElement(): HTMLElement | null {
    let active = document.activeElement as HTMLElement | null;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement as HTMLElement;
    return active && active !== document.body ? active : null;
  }

  private _focusableElements(): HTMLElement[] {
    const selector = [
      '[autofocus]',
      'a[href]',
      'button:not([disabled])',
      'input:not([disabled]):not([type="hidden"])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      '[contenteditable="true"]',
      '[tabindex]:not([tabindex="-1"])',
    ].join(',');
    const out: HTMLElement[] = [];
    const seen = new Set<Node>();
    const visit = (node: Node): void => {
      if (seen.has(node)) return;
      seen.add(node);
      if (node instanceof HTMLElement) {
        if (node.matches(selector)) out.push(node);
        if (node instanceof HTMLSlotElement) {
          for (const assigned of node.assignedNodes({ flatten: true })) visit(assigned);
          return;
        }
        if (node.shadowRoot) {
          for (const child of node.shadowRoot.childNodes) visit(child);
          return;
        }
      }
      for (const child of node.childNodes) visit(child);
    };
    for (const child of this.childNodes) visit(child);
    const portal = this.overlayPortal();
    if (portal) visit(portal);
    return out.filter((el) => {
      let current: HTMLElement | null = el;
      while (current) {
        const style = getComputedStyle(current);
        if (current.hidden || current.inert || current.getAttribute('aria-hidden') === 'true'
            || style.display === 'none' || style.visibility === 'hidden') return false;
        current = current.assignedSlot
          || current.parentElement
          || (current.getRootNode() instanceof ShadowRoot
            ? (current.getRootNode() as ShadowRoot).host as HTMLElement
            : null);
        if (current === this) break;
      }
      return true;
    });
  }

  private _focusInitial = (): void => {
    if (this._closing) return;
    if (this._restoreInputFocus && this._lastInputFocus?.isConnected) {
      // A rejected parent's close resolves before the child confirmation's
      // accepted exit finishes. Its native modal still owns focus until the
      // terminal; keep the restoration pending for disconnectedCallback.
      const session = this._focusRoot && focusSessions.get(this._focusRoot);
      if (session && [...session.dialogs].some(dialog => dialog !== this
          && dialog._closing && !dialog._releasedModal && dialog._opener?.closest('hp-dialog') === this)) return;
      const input = this._lastInputFocus;
      const restore = () => {
        if (!this.isConnected || this._closing || !this._restoreInputFocus || this._lastInputFocus !== input) return;
        this._restoreInputFocus = false;
        input.focus({ preventScroll: true });
      };
      // WebAwesome and the departing confirmation restore their modal focus
      // after HA's opened event. Follow both bounded lifecycle-frame tails.
      if (this._usesHaDialog()) requestAnimationFrame(() => requestAnimationFrame(restore));
      else restore();
      return;
    }
    const focusable = this._focusableElements();
    const autofocus = focusable.find((el) => el.hasAttribute('autofocus'));
    const target = autofocus || focusable[0]
      || (!this._usesHaDialog() ? this.renderRoot.querySelector<HTMLElement>('.close') : null)
      || this.renderRoot.querySelector<HTMLElement>('.surface')
      || this.renderRoot.querySelector<HTMLElement>('ha-dialog');
    target?.focus({ preventScroll: true });
  };

  private _requestClose = (): void => {
    // HA may finish hiding a retired shell after its replacement has opened.
    // That completion no longer owns the consumer's current dialog state.
    if (!this.isConnected || this._closing || this._closeRequested) return;
    this._closeRequested = true;
    // Owners run their existing dirty/busy guards first. Their accepted state
    // retirement reaches dialogPresence; a refused close never animates away.
    prepareDialogReturnFocus(this._opener);
    this.dispatchEvent(new CustomEvent('hp-close', { bubbles: true, composed: true }));
    queueMicrotask(() => { this._closeRequested = false; });
  };

  private _onHaHide = (event: Event): void => {
    // HA's internal modal retargets to this ha-dialog. A slotted picker's
    // popover has a different target and must never close the owning form.
    if (!this.isConnected || event.target !== event.currentTarget) return;
    const owner = event.composedPath().find(node => node instanceof Element && node.localName === 'ha-dialog');
    if (owner !== event.currentTarget || this._closing) return;
    event.preventDefault();
    this._requestClose();
  };

  private _onHaClosed = (event: Event): void => {
    // A picker/popover may emit its own bubbling `closed`; it is not the
    // terminal of this shell's accepted exit or a request to close its owner.
    if (!this.isConnected || event.composedPath()[0] !== event.currentTarget) return;
    if (this._closing) this._exit.current?.complete();
    else this._requestClose();
  };

  /** Called only after the owner accepts closing, including footer Save. */
  public beginExit(): Promise<void> {
    if (this._exit.current) return this._exit.current.finished;
    prepareDialogReturnFocus(this._opener);
    this._closing = true;
    this.inert = true;
    for (const node of [...this.children, ...this.renderRoot.querySelectorAll('.surface, .header')]) {
      if (!(node instanceof HTMLElement)) continue;
      this._inertContents.set(node, node.inert);
      node.inert = true;
    }
    this._syncToastOwner(false);
    this.closeTransientOverlays();
    const reduced = this.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const run = this._exit.begin(reduced || !this.isConnected ? 0 : 400);
    if (reduced || !this.isConnected) return run.finished;
    if (this._usesHaDialog()) {
      this.requestUpdate();
    } else {
      const surface = this.renderRoot.querySelector<HTMLElement>('.surface');
      const style = surface ? getComputedStyle(surface) : null;
      const current = style ? { opacity: style.opacity, translate: style.translate } : undefined;
      const dialog = this.renderRoot.querySelector('dialog');
      dialog?.classList.add('exiting');
      // Retain only paint, not native modal authority. A modeless top-layer
      // popover can animate above its parent without trapping that parent's
      // focus or swallowing the next action. Unsupported browsers retain the
      // bounded modal exit; no cloning, document hooks or delayed commands.
      if (dialog && typeof dialog.showPopover === 'function') {
        dialog.close();
        dialog.popover = 'manual';
        this._releasedModal = true;
        try { dialog.showPopover(); }
        catch { run.complete(); return run.finished; }
      }
      this._exitAnimation = surface?.animate(controlSurfaceFrames(false, current), { ...controlMotion.leave, fill: 'forwards' });
      if (this._exitAnimation) void this._exitAnimation.finished.then(
        run.complete, run.complete,
      );
      else run.complete();
    }
    return run.finished;
  }

  public cancelExit(): void {
    this._exit.cancel();
    this._exitAnimation?.cancel();
    this._exitAnimation = undefined;
    const dialog = this.renderRoot.querySelector('dialog');
    if (this._releasedModal && dialog?.matches(':popover-open')) dialog.hidePopover();
    dialog?.removeAttribute('popover');
    dialog?.classList.remove('exiting');
    this._releasedModal = false;
    this._closing = false;
    this.inert = false;
    for (const [node, prior] of this._inertContents) node.inert = prior;
    this._inertContents.clear();
    this._syncToastOwner();
    if (this.isConnected) this.requestUpdate();
  }

  /**
   * Let an owner reject an asynchronous close request (for example while a
   * save/send is in flight) and keep the same modal usable afterwards. The
   * request itself keeps the surface alive; `live()` also reconciles a public
   * property changed externally by an older HA implementation.
   */
  public rejectClose(): void {
    this.cancelExit();
    this._syncToastOwner();
    this._restoreInputFocus = true;
    if (this.isConnected) {
      this.requestUpdate();
      void this.updateComplete.then(() => {
        // A refused close may never have hidden the physical modal. Restore
        // the remembered field here as well as at HA's opened boundary.
        if (this.isConnected && !this._closing && this._restoreInputFocus) this._focusInitial();
      });
    }
  }

  private _pruneOverlays(): void {
    this._overlays = this._overlays.filter((entry) => entry.owner.isConnected);
  }

  private _closeOverlay(entry: OverlayEntry, reason: HpOverlayCloseReason): void {
    const index = this._overlays.findIndex((item) => item.token === entry.token);
    if (index >= 0) this._overlays.splice(index, 1);
    entry.close(reason);
  }

  public registerOverlay(registration: HpOverlayRegistration): () => void {
    this._pruneOverlays();
    const priorOwner = this._overlays.find((entry) => entry.owner === registration.owner);
    if (priorOwner) this._overlays.splice(this._overlays.indexOf(priorOwner), 1);
    const group = registration.group || 'transient';
    for (const entry of [...this._overlays].reverse()) {
      if (entry.group === group) this._closeOverlay(entry, 'exclusive');
    }
    const entry: OverlayEntry = { ...registration, group, token: Symbol('hp-overlay') };
    this._overlays.push(entry);
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      const index = this._overlays.findIndex((item) => item.token === entry.token);
      if (index >= 0) this._overlays.splice(index, 1);
    };
  }

  public closeTransientOverlays(reason: HpOverlayCloseReason = 'outside'): boolean {
    this._pruneOverlays();
    const entries = [...this._overlays].filter((entry) => (entry.group || 'transient') === 'transient');
    for (const entry of entries.reverse()) this._closeOverlay(entry, reason);
    return entries.length > 0;
  }

  public overlayPortal(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('.overlay-portal');
  }

  private _onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      this._pruneOverlays();
      const overlay = this._overlays[this._overlays.length - 1];
      // Registered Houseplan overlays retain priority. HA's adaptive picker
      // owns Escape in both its desktop popover and narrow/low bottom sheet.
      // The sheet's public open property is not reflected to an attribute.
      if (!overlay && event.composedPath().some(node => node instanceof Element
          && (node.matches('wa-popover[open], [popover]:popover-open')
            || node.localName === 'ha-bottom-sheet' && (node as HTMLElement & { open?: boolean }).open))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (overlay) {
        this._closeOverlay(overlay, 'escape');
        return;
      }
      this._requestClose();
      return;
    }
    if (event.key !== 'Tab' || this._usesHaDialog()) return;
    const close = this.renderRoot.querySelector<HTMLElement>('.close');
    const focusable = close ? [close, ...this._focusableElements()] : this._focusableElements();
    if (!focusable.length) {
      event.preventDefault();
      this.renderRoot.querySelector<HTMLElement>('.surface')?.focus({ preventScroll: true });
      return;
    }
    const active = this._deepActiveElement();
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (active === first || !focusable.includes(active!))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  private _onFallbackCancel = (event: Event): void => {
    event.preventDefault();
    this._requestClose();
  };

  private _onFallbackClick = (event: MouseEvent): void => {
    if (this.dismissOnScrim && event.target === event.currentTarget) this._requestClose();
  };

  protected render() {
    const closeButton = () => html`<button class="close" type="button"
      data-hp="dialog-cancel" aria-label=${this.hass?.localize?.('ui.common.close') || 'Close'}
      @click=${this._requestClose}><ha-icon icon="mdi:close"></ha-icon></button>`;
    const title = html`<span class="title" id=${this._titleId}>
      ${this.icon ? this.iconBadge ? html`<span class="context-icon" aria-hidden="true"><ha-icon icon=${this.icon}></ha-icon><ha-icon icon=${this.iconBadge}></ha-icon></span>` : html`<ha-icon icon=${this.icon}></ha-icon>` : nothing}
      <span class="title-text">${this.title}${this.subtitle ? html`<span class="subtitle">${this.subtitle}</span>` : nothing}</span>
      ${this.badge ? html`<span class="badge" title=${this.badge}>${this.badge}</span>` : nothing}
    </span>`;
    const heading = (slot?: string) => html`<header class="header" slot=${slot || nothing}>${title}${closeButton()}</header>`;
    // HA's public header slot lets both shells share the approved geometry and
    // close affordance. Modal lifecycle and the body scroller remain HA-owned.
    const haHeading = heading('header');

    if (this._usesHaDialog()) {
      // The real HA app normally supplies this token. Offline/card hosts may
      // omit it; supply only the fallback on HA's own dialog, not a new scrim.
      // Leave an explicit inherited theme token untouched.
      const scrimStyle = getComputedStyle(this).getPropertyValue('--mdc-dialog-scrim-color').trim()
        ? nothing : '--mdc-dialog-scrim-color:rgb(0 0 0 / .45)';
      if (this.describedBy) {
        return html`<ha-dialog ${haDialogMotion()}
          style=${scrimStyle}
          .hass=${this.hass}
          .open=${live(!this._closing)}
          width=${this.wide ? 'medium' : 'small'}
          ?flexcontent=${this.flexContent || this.hasAttribute('settings-layout')}
          .preventScrimClose=${!this.dismissOnScrim}
          .ariaLabelledBy=${this._titleId}
          .ariaDescribedBy=${this.describedBy}
          @opened=${this._focusInitial}
          @wa-hide=${this._onHaHide}
          @closed=${this._onHaClosed}
        >
          ${haHeading}
          <slot></slot>
          <span class="footer toast-portal ${this._hasFooter?'has-footer':''}" slot="footer"><slot name="footer" @slotchange=${this._footerChanged}></slot></span>
        </ha-dialog><div class="overlay-portal"></div>`;
      }
      return html`<ha-dialog ${haDialogMotion()}
        style=${scrimStyle}
        .hass=${this.hass}
        .open=${live(!this._closing)}
        width=${this.wide ? 'medium' : 'small'}
        ?flexcontent=${this.flexContent || this.hasAttribute('settings-layout')}
        .preventScrimClose=${!this.dismissOnScrim}
        .ariaLabelledBy=${this._titleId}
        @opened=${this._focusInitial}
        @wa-hide=${this._onHaHide}
        @closed=${this._onHaClosed}
      >
        ${haHeading}
        <slot></slot>
        <span class="footer toast-portal ${this._hasFooter?'has-footer':''}" slot="footer"><slot name="footer" @slotchange=${this._footerChanged}></slot></span>
      </ha-dialog><div class="overlay-portal"></div>`;
    }

    return html`<dialog
      role=${this.alert ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-labelledby=${this._titleId}
      aria-describedby=${this.describedBy || nothing}
      @cancel=${this._onFallbackCancel}
      @click=${this._onFallbackClick}
    >
      <section class="surface hpf-motion" tabindex="-1">
        ${heading()}
        <div class="content"><slot></slot></div>
        <div class="footer toast-portal ${this._hasFooter?'has-footer':''}"><slot name="footer" @slotchange=${this._footerChanged}></slot></div>
      </section>
      <div class="overlay-portal"></div>
    </dialog>`;
  }
}

if (!customElements.get('hp-dialog')) customElements.define('hp-dialog', HpDialog);

declare global {
  interface HTMLElementTagNameMap {
    'hp-dialog': HpDialog;
  }
}
