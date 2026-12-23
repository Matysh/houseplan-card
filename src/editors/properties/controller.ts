/** Field drafts are session state, never a second plan/configuration model. */
export interface PropertiesIdentity {
  spaceId: string;
  editor: 'plan' | 'devices' | 'decor';
  kind: string;
  objectId: string;
  /** Binding/lifecycle identity, not the changing object's whole snapshot. */
  binding?: string;
  /** Volatile multi-selection, in native paint order; never part of configuration. */
  objectIds?: readonly string[];
}

export interface PropertiesError {
  key: string;
  values?: Record<string, string | number>;
}
export type PropertiesParse = { ok: true; value: unknown }
  | { ok: false; error: PropertiesError };
export type PropertiesCommit = { ok: true }
  | { ok: false; error: PropertiesError; applied?: readonly string[] };

export const propertiesIdentityKey = (value: PropertiesIdentity | null): string =>
  value ? JSON.stringify([value.spaceId, value.editor, value.kind, value.objectId, value.binding ?? null,
    ...(value.objectIds ? [value.objectIds] : [])]) : '';

/** Preserve presence/null and compare only the field's declared value. */
export function samePropertiesValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const a = Object.keys(left), b = Object.keys(right);
  return a.length === b.length && a.every(key => Object.prototype.hasOwnProperty.call(right, key)
    && samePropertiesValue((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]));
}

// Native numeric inputs require a dot. The browser handles the locale while typing.
const hundredths = new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 2 });
export function displayNumber(value: number): string {
  const token = hundredths.format(value);
  return token === '-0' ? '0' : token;
}
export function roundedInput(raw: string): string {
  const number = parsePropertiesNumber(raw);
  return number.ok ? displayNumber(number.value as number) : raw;
}

/** Validate the complete token before invoking an existing physical-unit adapter. */
export function parsePropertiesNumber(raw: string, options: {
  min?: number; max?: number; unit?: string; convert?: (value: number) => number;
} = {}): PropertiesParse {
  const token = raw.trim();
  if (!/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i.test(token)) {
    return { ok: false, error: { key: 'invalid_number' } };
  }
  const input = Number(token.replace(',', '.'));
  if (!Number.isFinite(input)) return { ok: false, error: { key: 'invalid_number' } };
  if ((options.min !== undefined && input < options.min) || (options.max !== undefined && input > options.max)) {
    return { ok: false, error: { key: 'range', values: {
      min: options.min ?? '—', max: options.max ?? '—', unit: options.unit ?? '',
    } } };
  }
  const value = options.convert ? options.convert(input) : input;
  return Number.isFinite(value) ? { ok: true, value }
    : { ok: false, error: { key: 'invalid_number' } };
}

/** Shared commit order, including commands whose transports differ. */
export class PropertiesCommandLane {
  private state = { pending: 0, tail: Promise.resolve() as Promise<unknown> };
  run<T>(command: () => Promise<T> | T): Promise<T> {
    const state = this.state;
    const start = (): Promise<T> => { try { return Promise.resolve(command()); } catch (error) { return Promise.reject(error); } };
    // Keep the existing immediate first-write receipt; only followers wait.
    const result = state.pending++ ? state.tail.then(start) : start();
    state.tail = result.catch(() => undefined).then(() => { state.pending--; });
    return result;
  }
  settled(): Promise<unknown> { return this.state.tail; }
  /** Old callbacks still run their authority guards, but cannot hold a new HA/user hostage. */
  retire(): void { this.state = { pending: 0, tail: Promise.resolve() }; }
}

export interface PropertiesChange {
  field: string;
  value: unknown;
  before: unknown;
}

export interface PropertiesFieldPort {
  identity(): PropertiesIdentity | null;
  /** Stable context owner: changes on HA/user/permission retirement. */
  authority(): unknown;
  read(identity: PropertiesIdentity, field: string): unknown;
  parse(field: string, raw: string): PropertiesParse;
  commit(identity: PropertiesIdentity, changes: readonly PropertiesChange[],
    current: () => boolean): Promise<PropertiesCommit>;
  changed(): void;
  focus(field: string): void;
  beforeFinish?(field: string): PropertiesError | null;
}

export interface PropertiesDraft {
  readonly field: string;
  raw: string;
  readonly identity: PropertiesIdentity;
  readonly authority: unknown;
  readonly before: unknown;
  /** A partial or invalid number keeps the last valid projection. Save always parses raw. */
  lastValidNumber?: number;
  error: PropertiesError | null;
  pending: boolean;
}

/** One object owns the whole form. Only Save puts a batch in the command lane. */
export class PropertiesFieldController {
  private readonly drafts = new Map<string, PropertiesDraft>();
  private attempt: Promise<boolean> | null = null;
  blocked = false;
  constructor(private readonly port: PropertiesFieldPort, readonly lane = new PropertiesCommandLane()) {}

  get draft(): PropertiesDraft | null { return this.drafts.values().next().value ?? null; }
  get(field: string): PropertiesDraft | undefined { return this.drafts.get(field); }

  /** Recheck authority and each original value at paint time, even before sync(). */
  previewDrafts(accept: (field: string) => boolean): readonly Readonly<PropertiesDraft>[] {
    const owner = this.draft;
    if (!owner || !this.owns(owner)) return [];
    return [...this.drafts.values()].filter(draft => accept(draft.field) && this.unchanged(draft));
  }

  get previewDraft(): Readonly<PropertiesDraft> | null {
    return this.previewDrafts(field => field === this.draft?.field)[0] ?? null;
  }

  private owns(draft: PropertiesDraft): boolean {
    return this.get(draft.field) === draft && draft.authority === this.port.authority()
      && propertiesIdentityKey(draft.identity) === propertiesIdentityKey(this.port.identity());
  }

  private unchanged(draft: PropertiesDraft): boolean {
    return draft.error?.key !== 'external_change'
      && samePropertiesValue(draft.before, this.port.read(draft.identity, draft.field));
  }

  edit(field: string, raw: string): boolean {
    const identity = this.port.identity();
    if (!identity || this.draft?.pending) return false;
    if (this.draft && !this.owns(this.draft)) this.drafts.clear();
    let draft = this.get(field);
    if (draft) {
      draft.raw = raw;
      if (draft.error?.key !== 'external_change') draft.error = null;
    } else {
      draft = { field, raw, identity: { ...identity }, authority: this.port.authority(),
        before: structuredClone(this.port.read(identity, field)), error: null, pending: false };
      this.drafts.set(field, draft);
    }
    if (typeof draft.before === 'number') {
      const parsed = this.port.parse(field, raw);
      if (parsed.ok && typeof parsed.value === 'number') draft.lastValidNumber = parsed.value;
    }
    this.blocked = false;
    this.port.changed();
    return true;
  }

  sync(): void {
    if (this.draft && !this.owns(this.draft)) { this.drafts.clear(); this.blocked = false; return; }
    for (const draft of this.drafts.values()) {
      if (!draft.pending && !this.unchanged(draft)) draft.error = { key: 'external_change' };
    }
  }

  discard(field: string): void {
    if (!this.draft?.pending && this.drafts.delete(field)) this.port.changed();
  }

  validate(field: string, prune = false): void {
    const draft = this.get(field);
    if (!draft || draft.pending || !this.owns(draft) || draft.error?.key === 'external_change') return;
    const parsed = this.port.parse(field, draft.raw);
    draft.error = parsed.ok ? null : parsed.error;
    if (prune && parsed.ok && this.unchanged(draft) && samePropertiesValue(parsed.value, draft.before)) {
      this.drafts.delete(field);
    }
    this.port.changed();
  }

  /** Refuse navigation for unsaved edits. A save already requested can finish. */
  guard(): boolean {
    if (!this.draft || this.draft.pending) return false;
    for (const key of this.drafts.keys()) this.validate(key, true);
    this.blocked = !!this.draft;
    return this.blocked;
  }

  cancel(): boolean {
    if (!this.draft || this.draft.pending) return false;
    this.invalidate();
    return true;
  }

  invalidate(): void { this.drafts.clear(); this.blocked = false; this.port.changed(); }

  finish(): Promise<boolean> {
    const first = this.draft;
    if (!first) return Promise.resolve(true);
    if (first.pending && this.attempt) return this.attempt;
    if (!this.owns(first)) { this.invalidate(); return Promise.resolve(false); }
    this.blocked = false;
    const drafts = [...this.drafts.values()];
    const reject = (error: PropertiesError, field = first): false => {
      if (this.owns(field)) {
        for (const draft of drafts) draft.pending = false;
        field.error = error;
        this.port.changed(); this.port.focus(field.field);
      }
      return false;
    };
    const changes: PropertiesChange[] = [];
    for (const draft of drafts) {
      if (!this.unchanged(draft)) return Promise.resolve(reject({ key: 'external_change' }, draft));
      const error = this.port.beforeFinish?.(draft.field);
      if (error) return Promise.resolve(reject(error, draft));
      const parsed = this.port.parse(draft.field, draft.raw);
      if (!parsed.ok) return Promise.resolve(reject(parsed.error, draft));
      if (!samePropertiesValue(parsed.value, draft.before)) {
        changes.push({ field: draft.field, value: parsed.value, before: draft.before });
      }
    }
    if (!changes.length) { this.invalidate(); return Promise.resolve(true); }
    for (const draft of drafts) { draft.pending = true; draft.error = null; }
    this.port.changed();
    const current = (): boolean => this.owns(first) && drafts.every(draft => this.unchanged(draft));
    this.attempt = this.lane.run(async () => {
      if (!current()) return reject({ key: 'external_change' });
      try {
        const result = await this.port.commit(first.identity, changes, current);
        if (!this.owns(first)) return false;
        if (!result.ok) {
          // A separate writer may already have accepted part of this draft.
          for (const draft of drafts) {
            if (result.applied?.includes(draft.field) && this.owns(draft)) this.drafts.delete(draft.field);
          }
          const remaining = this.draft;
          if (remaining) return reject(result.error, remaining);
          this.port.changed(); return false;
        }
        this.invalidate(); return true;
      } catch {
        return reject({ key: 'save_error' });
      }
    });
    return this.attempt;
  }

  async finishThen(action: () => void | Promise<void>): Promise<boolean> {
    if (this.guard()) return false;
    const authority = this.port.authority(), identity = propertiesIdentityKey(this.port.identity());
    if (this.draft && !await this.attempt) return false;
    if (this.draft || authority !== this.port.authority()
      || identity !== propertiesIdentityKey(this.port.identity())) return false;
    await action();
    return true;
  }
}
