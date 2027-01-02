import { nothing } from 'lit';
import { AsyncDirective, directive } from 'lit/async-directive.js';
import type { AttributePart } from 'lit/directive.js';

/** Network preparation starts when the thumbnail is close to its viewport. */
class LazyPreview extends AsyncDirective {
  private element?: Element;
  private observer?: IntersectionObserver;
  private key?: string;
  private visible = false;
  private source?: () => string;

  render(_key: string, _source: () => string) { return nothing; }

  update(part: AttributePart, [key, source]: [string, () => string]) {
    this.source = source;
    if (this.key !== key || this.element !== part.element) {
      this.disconnected();
      this.element = part.element;
      this.key = key;
      this.observe();
    }
    return this.visible ? source() || nothing : nothing;
  }

  private observe(): void {
    const element = this.element, view = element?.ownerDocument.defaultView;
    if (!element || !this.isConnected) return;
    if (!view?.IntersectionObserver) {
      this.visible = true;
      return;
    }
    const observer = new view.IntersectionObserver(entries => {
      if (this.observer !== observer || !entries.some(entry => entry.isIntersecting)) return;
      this.visible = true;
      observer.disconnect();
      this.observer = undefined;
      this.setValue(this.source?.() || nothing);
    }, { rootMargin: '64px' });
    this.observer = observer;
    observer.observe(element);
  }

  protected disconnected(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.visible = false;
  }

  protected reconnected(): void {
    this.observe();
    this.setValue(this.visible ? this.source?.() || nothing : nothing);
  }
}

export const lazyPreview = directive(LazyPreview);
