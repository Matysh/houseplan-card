const projectionCss = /(?:^|;)\s*--hp-(?:free-(?:x|y|scale)|room-world-(?:hit-)?plane)\s*:[^;]*/g;
// DeviceContactRender mounts an inert clone without data-id to measure a
// changed face. It is not a new on-screen marker or a new caption.
const overlay = '.dev[data-id][data-hp-world],.roomlabel[data-hp-world],.oplock[data-hp-world],.vacpuck[data-hp-3d-vacuum]';
const glyphSelector = 'ha-icon,ha-svg-icon';
const relevantAttrs = ['class', 'style', 'data-hp-world', 'data-hp-3d-device', 'icon', 'path'];

const authoredStyle = (style: string | null) => (style ?? '').replace(projectionCss, '').replace(/;+\s*$/, '').trim();

export function samePlan3dValues(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((value, i) => samePlan3dValues(value, b[i]));
  }
  // Scene payloads contain plain DTOs, but never walk textures, functions or
  // browser objects. Those must be compared by their owner/revision.
  if (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype) return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.prototype.hasOwnProperty.call(right, key)
    && samePlan3dValues(left[key], right[key]));
}

/** Watches only authored ink. Camera output writes its own CSS variables;
 * those neither invalidate the already measured glyph nor trigger a render. */
export class Plan3dDomChanges {
  private readonly content: MutationObserver;
  private readonly glyphs = new Map<HTMLElement, MutationObserver>();
  private readonly dirty = new Set<HTMLElement>();
  private whole = true;
  private glyphQueued = false;
  private disposed = false;

  constructor(readonly stage: Element, private readonly wake: () => void) {
    this.content = new MutationObserver(records => this.consume(records));
    this.content.observe(stage, {
      childList: true, subtree: true, attributes: true, characterData: true,
      attributeFilter: relevantAttrs, attributeOldValue: true,
    });
  }

  private consume(records: readonly MutationRecord[]): void {
    const styles = new Set<Element>();
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (!target) continue;
      const owner = target.closest<HTMLElement>(overlay);
      if (record.attributeName === 'style') {
        // Measurements may temporarily alter transforms and restore them
        // before delivery. Only the first old value describes the change.
        if (styles.has(target)) continue;
        styles.add(target);
        if (authoredStyle(record.oldValue) === authoredStyle(target.getAttribute('style'))) continue;
      } else if (record.attributeName && record.oldValue === target.getAttribute(record.attributeName)) {
        continue;
      }
      if (owner) {
        this.dirty.add(owner);
      } else if (target === this.stage && record.type === 'attributes'
        || target.classList.contains('devlayer') && record.type === 'attributes') {
        this.whole = true;
      } else if (record.type === 'childList' && [...record.addedNodes, ...record.removedNodes]
        .some(node => node instanceof Element && (node.matches(overlay) || node.querySelector(overlay)))) {
        this.whole = true;
      }
    }
  }

  take(): true | ReadonlySet<HTMLElement> {
    this.consume(this.content.takeRecords());
    const changed = this.whole ? true : new Set(this.dirty);
    this.dirty.clear();
    this.whole = false;
    return changed;
  }

  observeGlyphs(owner: HTMLElement): void {
    this.glyphs.get(owner)?.disconnect();
    const icons = Array.from(owner.querySelectorAll<HTMLElement>(glyphSelector));
    if (!icons.length) {
      this.glyphs.delete(owner);
      return;
    }
    const observer = new MutationObserver(() => {
      observeShadows();
      mark();
    });
    const live = () => !this.disposed && this.glyphs.get(owner) === observer && this.stage.contains(owner);
    const mark = () => {
      if (!live()) return;
      this.dirty.add(owner);
      if (this.glyphQueued) return;
      this.glyphQueued = true;
      queueMicrotask(() => {
        this.glyphQueued = false;
        if (!this.disposed && this.dirty.size) this.wake();
      });
    };
    const options: MutationObserverInit = {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ['d', 'viewBox', 'fill-rule', 'path', 'icon'],
    };
    const observeShadows = () => {
      // HA paints svg paths from its own asynchronous iconset. The nested
      // ha-svg-icon can be replaced without ever touching the light DOM.
      for (const icon of icons) {
        const outer = icon.shadowRoot;
        if (outer) {
          observer.observe(outer, options);
          const nested = outer.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>('ha-svg-icon');
          if (nested?.shadowRoot) observer.observe(nested.shadowRoot, options);
          else if (nested?.updateComplete) {
            void nested.updateComplete.then(() => {
              if (!live() || !nested.shadowRoot) return;
              observer.observe(nested.shadowRoot, options);
              mark();
            }, () => {});
          }
        }
      }
    };
    this.glyphs.set(owner, observer);
    observeShadows();
    for (const icon of icons) if (!icon.shadowRoot) {
      // Observing a light-DOM node cannot detect attachShadow itself.
      const ready = (icon as typeof icon & { updateComplete?: Promise<unknown> }).updateComplete;
      if (ready) void ready.then(() => { if (live()) { observeShadows(); mark(); } }, () => {});
      else if (!customElements.get(icon.localName)) void customElements.whenDefined(icon.localName)
        .then(() => { if (live()) { observeShadows(); mark(); } });
    }
  }

  reconcileGlyphs(owners: ReadonlySet<HTMLElement>): void {
    for (const [owner, observer] of this.glyphs) if (!owners.has(owner)) {
      observer.disconnect();
      this.glyphs.delete(owner);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.content.disconnect();
    for (const observer of this.glyphs.values()) observer.disconnect();
    this.glyphs.clear();
    this.dirty.clear();
  }
}
