import { html, nothing, type TemplateResult } from 'lit';
import { foldSearch } from './logic';

interface LibraryOption<T> {
  value: T | null;
  label: string;
  count: number;
  icon?: TemplateResult;
  lang?: string;
}

/** Keep transient dropdown focus in the editor tray, including in its shadow root. */
export function librarySelect<T extends string>(
  kind: 'room' | 'category', options: LibraryOption<T>[], value: T | null,
  change: (event: Event, next: T | null) => void, total?: number,
): TemplateResult {
  const selected = options.find(o => o.value === value) ?? options[0];
  const trigger = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('.furnfield')!;
  const close = (root: HTMLElement, focus = false) => {
    const button = trigger(root);
    button.setAttribute('aria-expanded', 'false');
    if (focus) button.focus({preventScroll: true});
  };
  const open = (root: HTMLElement) => {
    trigger(root).setAttribute('aria-expanded', 'true');
    const active = root.querySelector<HTMLButtonElement>('[aria-selected=true]')!;
    active.focus({preventScroll: true});
    active.scrollIntoView({block: 'nearest'});
  };
  const keydown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    const root = event.currentTarget as HTMLElement;
    const expanded = trigger(root).getAttribute('aria-expanded') === 'true';
    const key = event.key;
    if (key === 'Escape' && !expanded) return;
    event.stopPropagation();
    if (key === 'Tab') return;
    if (key === 'Escape') { event.preventDefault(); close(root, true); return; }
    if (!expanded) {
      if (key === 'ArrowDown' || key === 'ArrowUp') { event.preventDefault(); open(root); }
      return;
    }
    const rows = [...root.querySelectorAll<HTMLButtonElement>('[role=option]')];
    const current = rows.indexOf(event.target as HTMLButtonElement);
    let next: number;
    if (key === 'Home') next = 0;
    else if (key === 'End') next = rows.length - 1;
    else if (key === 'ArrowDown') next = (current + 1) % rows.length;
    else if (key === 'ArrowUp') next = (current + rows.length - 1) % rows.length;
    else if (key.length === 1 && key !== ' ' && !event.ctrlKey && !event.metaKey) {
      const after = options.slice(current + 1).concat(options.slice(0, current + 1));
      const prefix = foldSearch(key);
      const match = after.find(o => foldSearch(o.label).startsWith(prefix));
      if (!match) return;
      next = options.indexOf(match);
    } else return;
    event.preventDefault();
    rows[next].focus({preventScroll: true});
    rows[next].scrollIntoView({block: 'nearest'});
  };
  return html`<div class="furnfilter" @keydown=${keydown}
    @focusout=${(e: FocusEvent) => {
      const root = e.currentTarget as HTMLElement;
      if (!root.contains(e.relatedTarget as Node | null)) close(root);
    }}>
    <button class="furnfield" type="button" data-hp="action" data-action=${kind === 'room' ? 'furniture-room-filter' : 'furniture-category-filter'}
      aria-haspopup="listbox" aria-controls=${'furniture-' + kind + '-options'} aria-expanded="false" title=${selected.label}
      @click=${(e: Event) => {
        const button = e.currentTarget as HTMLButtonElement;
        if (button.getAttribute('aria-expanded') === 'true') close(button.parentElement!);
        else open(button.parentElement!);
      }}>
      <span lang=${selected.lang ?? nothing}>${selected.label}</span>
      ${total == null ? nothing : html`<small>${total}</small>`}
      <ha-icon icon="mdi:chevron-down" aria-hidden="true"></ha-icon>
    </button>
    <div class="furnoptions" role="listbox" id=${'furniture-' + kind + '-options'} aria-label=${options[0].label}>
      ${options.map(o => html`<button type="button" role="option" tabindex="-1"
        aria-selected=${String(o === selected)} data-hp=${kind === 'room' ? 'furniture-room' : 'furniture-category'}
        data-id=${o.value ?? 'all'} @click=${(e: Event) => {
          close((e.currentTarget as HTMLElement).closest<HTMLElement>('.furnfilter')!, true);
          change(e, o.value);
        }}>
        ${o.icon ?? nothing}<span lang=${o.lang ?? nothing}>${o.label}</span><small>${o.count}</small>
        <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
      </button>`)}
    </div>
  </div>`;
}
