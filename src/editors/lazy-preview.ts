import { nothing } from 'lit';
import { AsyncDirective, directive } from 'lit/async-directive.js';
import type { AttributePart } from 'lit/directive.js';
import type { ImagePreview } from '../signing';

type Visibility = (visible: boolean) => void;
const observers = new WeakMap<Window, { callbacks: Map<Element, Visibility>; observer: IntersectionObserver }>();

function observe(view: Window & typeof globalThis, element: Element, receive: Visibility): () => void {
  let state = observers.get(view);
  if (!state) {
    const callbacks = new Map<Element, Visibility>();
    const observer = new view.IntersectionObserver(entries => {
      for (const entry of entries) callbacks.get(entry.target)?.(entry.isIntersecting);
    }, { rootMargin: '64px' });
    state = { callbacks, observer };
    observers.set(view, state);
  }
  const { callbacks, observer } = state;
  callbacks.set(element, receive);
  observer.observe(element);
  return () => { observer.unobserve(element); callbacks.delete(element); };
}

/** An image preview owns its bytes only while visible, or while selected. */
class Preview extends AsyncDirective {
  private element?: Element;
  private image?: ImagePreview;
  private lazy = true;
  private release?: () => void;
  private unobserve?: () => void;

  render(_image: ImagePreview, _lazy = true) { return nothing; }

  update(part: AttributePart, [image, lazy = true]: [ImagePreview, boolean?]) {
    const changed = this.image?.path !== image.path || this.image.authority !== image.authority
      || this.element !== part.element || this.lazy !== lazy;
    this.image = image;
    if (changed) {
      this.disconnected();
      this.element = part.element;
      this.lazy = lazy;
      this.connectPreview();
    }
    return this.release ? image.source() || nothing : nothing;
  }

  private connectPreview(): void {
    const element = this.element, view = element?.ownerDocument.defaultView;
    if (!element || !this.image || !this.isConnected) return;
    if (!this.lazy || !view?.IntersectionObserver) {
      this.release = this.image.retain();
      return;
    }
    this.unobserve = observe(view, element, visible => {
      if (visible && !this.release) this.release = this.image?.retain();
      else if (!visible && this.release) {
        this.release();
        this.release = undefined;
      }
      this.setValue(this.release ? this.image?.source() || nothing : nothing);
    });
  }

  protected disconnected(): void {
    this.unobserve?.();
    this.unobserve = undefined;
    this.release?.();
    this.release = undefined;
  }

  protected reconnected(): void {
    this.connectPreview();
    this.setValue(this.release ? this.image?.source() || nothing : nothing);
  }
}

export const lazyPreview = directive(Preview);
