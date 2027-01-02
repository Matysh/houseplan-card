import { contentUrl, chunk, MAX_SIGN_PATHS, SIGN_TTL_MS, SIGN_REFRESH_MS } from './logic';
import { PAINT_BARRIER_MAX_MS } from './visual-continuity';
import { planHostFrom } from './ha-plan-host';
import type { PlanHost } from './plan-host';

export const SIGN_INFLIGHT_MS = 15000;
export const SIGN_BACKOFF_MIN_MS = 2000;
export const SIGN_BACKOFF_MAX_MS = 60000;

const CACHE_LIMIT = 512;
const IMAGE_BYTES_LIMIT = 64 * 1024 * 1024;
const IMAGE_CONCURRENCY = 2;
const IMAGE_LOAD_MAX_MS = 30_000;
const RESUME_SIGN_WINDOW_MS = 20_000;
const IMAGE_RETRY_DELAYS_MS = [500, 1500];
const BACKDROP_RETRY_DELAY_MS = 12_000;
const RASTER_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/bmp']);
const isProtected = (path: string) => path.startsWith('/api/houseplan/content/');

type Session = object | number | null;
type SignedEntry = { url: string; at: number; loaded: boolean; loading?: boolean };
type DisplayImage = { url: string; blob?: Blob; bytes: number; aspect: number };
type ImageFailure = { url: string; terminal: boolean };
type TemporaryImageRetry = {
  attempt: number;
  timer?: ReturnType<typeof setTimeout>;
  exhausted: boolean;
  late?: boolean;
  recheck?: Map<object, () => void>;
};

export interface ImagePreview {
  path: string;
  authority: object;
  source(): string;
  retain(): () => void;
}
type SignAttempt = { at: number };
type SignRetry = { notBefore: number; delay: number; timer?: ReturnType<typeof setTimeout> };
type SignerRuntime = {
  authority: object;
  session: Session | undefined;
  transport: AbortController;
  signed: Map<string, SignedEntry>;
  images: Map<string, DisplayImage>;
  failures: Map<string, ImageFailure>;
  queued: Set<string>;
  inFlight: Map<string, SignAttempt>;
  retry: Map<string, SignRetry>;
  imageDemand: Set<string>;
  temporaryImages: Map<string, TemporaryImageRetry>;
  authProbe?: { path: string; halted: boolean };
  imageQueue: Array<{ path: string; run: () => Promise<void> }>;
  activeImages: number;
  resumeUntil: number;
  batchTimer?: ReturnType<typeof setTimeout>;
  listeners: Set<() => void>;
  settlers: Set<() => void>;
  references: Map<object, Set<string>>;
  previews: Map<string, number>;
};

const runtimes = new WeakMap<object, SignerRuntime>();
function signerRuntime(key: object): SignerRuntime {
  let state = runtimes.get(key);
  if (!state) {
    state = {
      authority: key, session: undefined, transport: new AbortController(), signed: new Map(), images: new Map(),
      failures: new Map(), queued: new Set(), inFlight: new Map(), retry: new Map(), imageDemand: new Set(),
      imageQueue: [], activeImages: 0, resumeUntil: 0, temporaryImages: new Map(),
      listeners: new Set(), settlers: new Set(), references: new Map(), previews: new Map(),
    };
    runtimes.set(key, state);
  }
  return state;
}

function signingSession(host: PlanHost): Session {
  const session = host.content.session;
  if (session !== undefined) return session;
  return host.environment.connected ? host.environment.connectionRevision ?? host.authorityKey : null;
}

const canSign = (host: PlanHost) => host.environment.connected && host.environment.permissions.read;
function notify(state: SignerRuntime): void {
  for (const listener of [...state.listeners]) listener();
  for (const settle of [...state.settlers]) settle();
}

function retireTransport(state: SignerRuntime): void {
  state.transport.abort();
  state.transport = new AbortController();
  discardSignatures(state);
  state.imageDemand.clear();
  state.resumeUntil = 0;
  state.failures.clear();
  state.authProbe = undefined;
  for (const [path, retry] of state.temporaryImages) {
    clearTimeout(retry.timer);
    state.temporaryImages.delete(path);
  }
}

function discardSignatures(state: SignerRuntime): void {
  clearTimeout(state.batchTimer);
  state.batchTimer = undefined;
  state.queued.clear();
  state.inFlight.clear();
  state.signed.clear();
  for (const [path, retry] of state.retry) {
    clearTimeout(retry.timer);
    state.retry.delete(path);
  }
  state.imageQueue.length = 0;
}

function releaseImageUrl(image: DisplayImage | undefined): void {
  if (image?.blob && image.url) {
    URL.revokeObjectURL(image.url);
    image.url = '';
  }
}

function requiredPaths(state: SignerRuntime): Set<string> {
  const paths = new Set(state.previews.keys());
  for (const refs of state.references.values()) for (const path of refs) paths.add(path);
  return paths;
}

function forgetImage(state: SignerRuntime, path: string): void {
  releaseImageUrl(state.images.get(path));
  state.images.delete(path);
}

function pumpImages(state: SignerRuntime): void {
  while (state.activeImages < IMAGE_CONCURRENCY && state.imageQueue.length) {
    const { run } = state.imageQueue.shift()!;
    state.activeImages++;
    void run().finally(() => {
      state.activeImages--;
      pumpImages(state);
    }).catch(() => {});
  }
}

async function decodeImage(url: string, signal: AbortSignal): Promise<number> {
  signal.throwIfAborted();
  return new Promise<number>((resolve, reject) => {
    const image = new Image();
    const clean = () => {
      signal.removeEventListener('abort', abort);
      image.onload = image.onerror = null;
    };
    const abort = () => { clean(); image.removeAttribute('src'); reject(signal.reason); };
    const fail = () => { clean(); reject(new Error('Invalid image')); };
    image.onload = () => {
      const decoded = typeof image.decode === 'function' ? image.decode() : Promise.resolve();
      void decoded.then(() => {
        clean();
        resolve(image.naturalWidth && image.naturalHeight ? image.naturalWidth / image.naturalHeight : 0);
      }, fail);
    };
    image.onerror = fail;
    signal.addEventListener('abort', abort, { once: true });
    image.src = url;
  });
}

function svgDataUrl(blob: Blob, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const abort = () => reader.abort();
    reader.onloadend = () => {
      signal.removeEventListener('abort', abort);
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(signal.reason ?? reader.error ?? new Error('Unreadable SVG'));
    };
    signal.addEventListener('abort', abort, { once: true });
    reader.readAsDataURL(blob);
  });
}

class ImageHttpError extends Error {
  constructor(readonly status: number) { super('Protected image request refused'); }
}
class TemporaryImageError extends Error {}

const isTemporary = (error: unknown) => error instanceof TemporaryImageError
  || error instanceof ImageHttpError && (error.status === 408 || error.status === 429 || error.status >= 500);

function canLoadImage(state: SignerRuntime, path: string): boolean {
  return (!state.authProbe || state.authProbe.path === path && !state.authProbe.halted)
    && !state.failures.get(path)?.terminal;
}

/** One cache and bounded loader for protected content across live placements. */
export class ContentSigner {
  private readonly referenceOwner = {};
  private shared?: SignerRuntime;
  private authority?: object;
  private referenced = new Set<string>();
  private resignTimer?: ReturnType<typeof setInterval>;
  private disposed = false;
  private readonly sharedUpdate = () => {
    if (!this.disposed) this.onUpdate();
  };

  constructor(private onUpdate: () => void, private now: () => number = () => Date.now()) {}

  private bind(host: PlanHost): SignerRuntime {
    const key = host.authorityKey;
    if (this.authority !== key || !this.shared) {
      this.unbind();
      this.authority = key;
      this.shared = signerRuntime(key);
    }
    const state = this.shared;
    if (!this.disposed && !state.listeners.has(this.sharedUpdate)) {
      state.listeners.add(this.sharedUpdate);
      state.references.set(this.referenceOwner, new Set(this.referenced));
    }
    const session = signingSession(host);
    if (state.session !== session) {
      const observed = state.session !== undefined;
      state.session = session;
      retireTransport(state);
      if (observed && session !== null) state.resumeUntil = this.now() + RESUME_SIGN_WINDOW_MS;
      // Re-render all placements, including the ones that did not observe a
      // transport event themselves. Decoded local pixels are safe to retain.
      if (observed) queueMicrotask(() => notify(state));
    }
    return state;
  }

  connectionChanged(input: unknown): void { this.bind(planHostFrom(input)); }

  start(input: () => unknown, referenced: () => Set<string>): void {
    this.disposed = false;
    this.referenced = new Set(referenced());
    this.bind(planHostFrom(input())).references.set(this.referenceOwner, new Set(this.referenced));
    clearInterval(this.resignTimer);
    this.resignTimer = setInterval(() => this.resign(input(), referenced()), SIGN_REFRESH_MS / 2);
  }

  private unbind(): void {
    const state = this.shared;
    if (!state) return;
    state.listeners.delete(this.sharedUpdate);
    state.references.delete(this.referenceOwner);
    for (const retry of state.temporaryImages.values()) retry.recheck?.delete(this.referenceOwner);
    this.trim(state);
    // Keep verified bytes for fast remounts without leaving window-owned blob
    // URLs alive after the last placement for this authority is detached.
    if (!state.listeners.size) for (const image of state.images.values()) releaseImageUrl(image);
  }

  dispose(): void {
    this.disposed = true;
    clearInterval(this.resignTimer);
    this.resignTimer = undefined;
    this.unbind();
  }

  /** Drop signed/runtime state after a whole-model replacement. */
  invalidate(input: unknown): void {
    const state = this.bind(planHostFrom(input));
    retireTransport(state);
    for (const path of state.images.keys()) forgetImage(state, path);
    notify(state);
  }

  private noteReference(state: SignerRuntime, path: string): void {
    if (this.referenced.has(path)) return;
    this.referenced.add(path);
    state.references.get(this.referenceOwner)?.add(path);
  }

  /** Download links still require a fresh signature for the active session. */
  display(input: unknown, url: string | null | undefined): string {
    const path = contentUrl(url);
    if (!isProtected(path)) return path;
    const host = planHostFrom(input), state = this.bind(host);
    if (!host.environment.permissions.read) return '';
    this.noteReference(state, path);
    const entry = this.signed(host, state, path);
    return entry?.url ?? '';
  }

  /** A preview remains pinned only while it is visible or explicitly selected. */
  previewImage(input: unknown, url: string | null | undefined): ImagePreview {
    const host = planHostFrom(input), path = contentUrl(url);
    return {
      path, authority: host.authorityKey,
      source: () => this.displayImage(host, path, false, false),
      retain: () => this.retainPreview(host, path),
    };
  }

  private retainPreview(host: PlanHost, path: string): () => void {
    if (!isProtected(path)) return () => {};
    const state = this.bind(host);
    state.previews.set(path, (state.previews.get(path) ?? 0) + 1);
    return () => {
      const count = state.previews.get(path) ?? 0;
      if (count > 1) state.previews.set(path, count - 1);
      else {
        state.previews.delete(path);
        if (!requiredPaths(state).has(path) && state.authProbe?.path !== path) {
          state.imageDemand.delete(path);
          const index = state.imageQueue.findIndex(job => job.path === path);
          const entry = state.signed.get(path);
          if (index >= 0 && entry) {
            entry.loading = false;
            state.imageQueue.splice(index, 1);
          }
          clearTimeout(state.temporaryImages.get(path)?.timer);
          state.temporaryImages.delete(path);
        }
      }
      this.trim(state);
    };
  }

  /** DOM, canvas and print consumers only receive locally verified image bytes. */
  displayImage(input: unknown, url: string | null | undefined, priority = false, retain = true): string {
    const path = contentUrl(url);
    if (!isProtected(path)) return path;
    const host = planHostFrom(input), state = this.bind(host);
    if (!host.environment.permissions.read) return '';
    if (retain) this.noteReference(state, path);
    const image = state.images.get(path);
    if (image) {
      if (image.blob && !image.url) image.url = URL.createObjectURL(image.blob);
      return image.url;
    }
    state.imageDemand.add(path);
    const temporary = state.temporaryImages.get(path);
    if (!canLoadImage(state, path) || temporary?.timer || temporary?.exhausted) return '';
    const entry = this.signed(host, state, path);
    if (entry) this.loadImage(host, state, path, entry, priority);
    return '';
  }

  private signed(host: PlanHost, state: SignerRuntime, path: string): SignedEntry | undefined {
    if (!canSign(host) || state.session === null || state.failures.get(path)?.terminal) return;
    const cached = state.signed.get(path);
    const age = cached ? this.now() - cached.at : Infinity;
    if (age >= SIGN_TTL_MS && !cached?.loading) state.signed.delete(path);
    if (age >= SIGN_REFRESH_MS && !cached?.loading) this.request(host, state, path);
    return age < SIGN_TTL_MS ? cached : undefined;
  }

  private request(host: PlanHost, state: SignerRuntime, path: string): void {
    if (state.session === null || state.queued.has(path)) return;
    const sent = state.inFlight.get(path);
    if (sent && this.now() - sent.at < SIGN_INFLIGHT_MS) return;
    const back = state.retry.get(path);
    if (back && this.now() < back.notBefore) return;
    state.queued.add(path);
    if (state.batchTimer !== undefined) return;
    const transport = state.transport;
    state.batchTimer = setTimeout(() => {
      state.batchTimer = undefined;
      if (state.transport !== transport) return;
      const paths = [...state.queued];
      state.queued.clear();
      this.sign(host, state, paths);
    }, 30);
  }

  private sign(host: PlanHost, state: SignerRuntime, paths: string[]): void {
    const key = state.authority, revision = host.writeAuthorityRevision;
    const session = state.session, transport = state.transport;
    const current = () => canSign(host) && session != null && state.transport === transport && signingSession(host) === session
      && host.authorityKey === key && host.writeAuthorityRevision === revision;
    if (!current()) return;
    for (const batch of chunk(paths, MAX_SIGN_PATHS)) {
      const attempt = { at: this.now() };
      const claimed = batch.filter(path => {
        const sent = state.inFlight.get(path);
        if (sent && attempt.at - sent.at < SIGN_INFLIGHT_MS || state.failures.get(path)?.terminal) return false;
        state.inFlight.set(path, attempt);
        return true;
      });
      if (!claimed.length) continue;
      const retire = (path: string) => {
        if (state.inFlight.get(path) !== attempt) return false;
        state.inFlight.delete(path);
        return current();
      };
      let updated = false;
      void host.content.resolve(claimed).then(urls => {
        for (const path of claimed) {
          if (!retire(path)) continue;
          const url = urls[path], failed = state.failures.get(path);
          if (!url || (failed && failed.url === url)) {
            this.signFailed(host, state, path);
            continue;
          }
          const previous = state.signed.get(path);
          const entry = { url, at: this.now(), loaded: previous?.url === url && previous.loaded };
          state.signed.set(path, entry);
          clearTimeout(state.retry.get(path)?.timer);
          state.retry.delete(path);
          if (state.authProbe?.path === path && !state.authProbe.halted) this.loadImage(host, state, path, entry, true);
          updated = true;
        }
        this.trim(state);
      }, () => {
        for (const path of claimed) if (retire(path)) this.signFailed(host, state, path);
      }).finally(() => {
        if (!current()) return;
        if (updated) notify(state);
        else for (const settle of [...state.settlers]) settle();
      });
    }
  }

  private signFailed(host: PlanHost, state: SignerRuntime, path: string): void {
    const failed = state.failures.get(path);
    if (failed) {
      failed.terminal = true;
      if (state.authProbe?.path === path) state.authProbe.halted = true;
      return;
    }
    const previous = state.retry.get(path);
    clearTimeout(previous?.timer);
    const previousDelay = previous?.delay ?? 0;
    const delay = Math.min(SIGN_BACKOFF_MAX_MS, previousDelay ? previousDelay * 2 : SIGN_BACKOFF_MIN_MS);
    const retry: SignRetry = { notBefore: this.now() + delay, delay };
    state.retry.set(path, retry);
    // HA can accept the socket before registering the integration's signing
    // command. Give visible image demand two bounded WebSocket retries. An
    // HTTP refusal has its own single recovery above and never reaches here.
    if (retry.notBefore < state.resumeUntil && state.imageDemand.has(path) && delay <= SIGN_BACKOFF_MIN_MS * 2) {
      retry.timer = setTimeout(() => {
        if (state.retry.get(path) === retry && canSign(host) && signingSession(host) === state.session)
          this.request(host, state, path);
      }, delay);
    }
  }

  private loadImage(host: PlanHost, state: SignerRuntime, path: string, entry: SignedEntry, priority: boolean): void {
    if (entry.loading) {
      if (priority) {
        const index = state.imageQueue.findIndex(job => job.path === path);
        if (index > 0) state.imageQueue.unshift(...state.imageQueue.splice(index, 1));
      }
      return;
    }
    entry.loading = true;
    const signed = entry.url, transport = state.transport, session = state.session;
    const key = state.authority, revision = host.writeAuthorityRevision;
    const current = () => state.signed.get(path) === entry && state.transport === transport
      && canSign(host) && signingSession(host) === session && host.authorityKey === key && host.writeAuthorityRevision === revision;
    const run = async () => {
      if (!current() || !canLoadImage(state, path)) { entry.loading = false; return; }
      let result: DisplayImage | undefined;
      const controller = new AbortController();
      const abort = () => controller.abort();
      transport.signal.addEventListener('abort', abort, { once: true });
      const deadline = setTimeout(abort, IMAGE_LOAD_MAX_MS);
      try {
        result = await this.decode(signed, controller.signal);
        if (!current()) return;
        if (!state.listeners.size) releaseImageUrl(result);
        state.images.set(path, result);
        result = undefined;
        entry.loaded = true;
        state.imageDemand.delete(path);
        state.failures.delete(path);
        state.temporaryImages.delete(path);
        if (state.authProbe?.path === path) state.authProbe = undefined;
        this.trim(state);
      } catch (error) {
        if (!current()) return;
        if (isTemporary(error)) {
          this.retryTemporaryImage(host, state, path, priority);
          return;
        }
        state.signed.delete(path);
        const status = error instanceof ImageHttpError ? error.status : undefined;
        const terminal = state.failures.has(path) || (status !== undefined && status !== 401);
        if (status === 401 && !terminal && !state.authProbe) {
          // Discard other signatures before dispatching more requests. Only
          // the re-signed probe may download until authorization is proven.
          discardSignatures(state);
          state.authProbe = { path, halted: false };
        } else if (terminal && state.authProbe?.path === path) {
          // A successful HTTP transfer with invalid image bytes, or a status
          // such as 404, still proved that the renewed signature was accepted.
          if (status === 401 || status === 403) state.authProbe.halted = true;
          else state.authProbe = undefined;
        }
        state.failures.set(path, { url: signed, terminal });
        if (!terminal) this.request(host, state, path);
      } finally {
        releaseImageUrl(result);
        clearTimeout(deadline);
        transport.signal.removeEventListener('abort', abort);
        entry.loading = false;
        if (state.transport === transport) notify(state);
      }
    };
    const job = { path, run };
    if (priority) state.imageQueue.unshift(job);
    else state.imageQueue.push(job);
    pumpImages(state);
  }

  private retryTemporaryImage(host: PlanHost, state: SignerRuntime, path: string, priority: boolean): void {
    const previous = state.temporaryImages.get(path);
    const attempt = (previous?.attempt ?? 0) + 1;
    const delay = IMAGE_RETRY_DELAYS_MS[attempt - 1];
    const retry: TemporaryImageRetry = { attempt, exhausted: delay === undefined, late: previous?.late };
    state.temporaryImages.set(path, retry);
    if (delay === undefined) {
      if (state.authProbe?.path === path) state.authProbe.halted = true;
      return;
    }
    const transport = state.transport;
    retry.timer = setTimeout(() => {
      retry.timer = undefined;
      if (state.transport !== transport || state.temporaryImages.get(path) !== retry
          || !state.listeners.size || !canSign(host) || signingSession(host) !== state.session
          || host.authorityKey !== state.authority) return;
      const current = this.signed(host, state, path);
      if (current && canLoadImage(state, path)) this.loadImage(host, state, path, current, priority);
    }, delay);
  }

  /** One final, slower probe for a structural backdrop after temporary failures. */
  retryTemporaryLater(input: unknown, url: string, run: () => void): void {
    const host = planHostFrom(input), state = this.bind(host), path = contentUrl(url);
    const retry = state.temporaryImages.get(path);
    if (!retry?.exhausted || retry.late || state.authProbe?.halted || state.failures.get(path)?.terminal) return;
    const checks = retry.recheck ??= new Map();
    checks.set(this.referenceOwner, () => {
      if (!this.disposed && this.shared === state && canSign(host) && signingSession(host) === state.session
          && host.authorityKey === state.authority) run();
    });
    if (retry.timer !== undefined) return;
    const transport = state.transport;
    retry.timer = setTimeout(() => {
      if (state.transport !== transport || state.temporaryImages.get(path) !== retry) return;
      retry.timer = undefined;
      retry.exhausted = false;
      retry.late = true;
      for (const check of checks.values()) check();
      checks.clear();
    }, BACKDROP_RETRY_DELAY_MS);
  }

  retryImages(input: unknown, refusedBackdrop?: string): void {
    const state = this.bind(planHostFrom(input));
    state.authProbe = undefined;
    const paths = new Set(this.referenced);
    if (refusedBackdrop) paths.add(contentUrl(refusedBackdrop));
    for (const path of paths) {
      state.failures.delete(path);
      clearTimeout(state.temporaryImages.get(path)?.timer);
      state.temporaryImages.delete(path);
    }
    notify(state);
  }

  imageRetryBlocked(input: unknown, url: string | null | undefined): boolean {
    const path = contentUrl(url);
    if (!isProtected(path)) return false;
    const state = this.bind(planHostFrom(input));
    return !state.images.has(path) && (state.failures.get(path)?.terminal === true
      || state.authProbe?.halted === true || state.temporaryImages.get(path)?.exhausted === true);
  }

  private async decode(signed: string, signal: AbortSignal): Promise<DisplayImage> {
    if (typeof Image === 'undefined') return { url: signed, bytes: 0, aspect: 0 };
    const source = new URL(signed, document.baseURI);
    if (source.protocol === 'blob:' || source.protocol === 'data:') {
      const aspect = await decodeImage(signed, signal);
      return { url: signed, bytes: 0, aspect };
    }
    if (source.origin !== location.origin) throw new ImageHttpError(403);
    const temporary = () => { throw new TemporaryImageError('Protected image transfer interrupted'); };
    const response = await fetch(source, { credentials: 'same-origin', mode: 'same-origin', redirect: 'error', signal })
      .catch(temporary);
    if (!response.ok) throw new ImageHttpError(response.status);
    const bytes = await response.blob().catch(temporary);
    if (bytes.type === 'image/svg+xml') {
      // Reusing an SVG as an image must not make it an openable same-origin
      // document without the server's CSP sandbox. Data documents are opaque.
      const url = await svgDataUrl(bytes, signal);
      const aspect = await decodeImage(url, signal);
      return { url, bytes: url.length * 2, aspect };
    }
    if (!RASTER_MIME.has(bytes.type)) throw new Error('Unsupported protected image type');
    const url = URL.createObjectURL(bytes);
    try {
      const aspect = await decodeImage(url, signal);
      return { url, blob: bytes, bytes: bytes.size, aspect };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }

  async imageAspect(input: unknown, url: string): Promise<number> {
    const path = contentUrl(url);
    if (!path) return 0;
    if (!isProtected(path)) {
      return decodeImage(path, AbortSignal.timeout(IMAGE_LOAD_MAX_MS)).catch(() => 0);
    }
    const host = planHostFrom(input), state = this.bind(host);
    const release = this.retainPreview(host, path);
    try {
      if (!await this.prepareImage(host, path, IMAGE_LOAD_MAX_MS, false)) return 0;
      return state.images.get(path)?.aspect ?? 0;
    } finally { release(); }
  }

  /** Wait until a protected structural image can actually paint. */
  prepareImage(input: unknown, url: string | null | undefined, timeout = PAINT_BARRIER_MAX_MS,
    retain = true): Promise<boolean> {
    const path = contentUrl(url);
    if (!isProtected(path)) return Promise.resolve(true);
    const host = planHostFrom(input), state = this.bind(host), transport = state.transport;
    return new Promise<boolean>(resolve => {
      const finish = (ready: boolean) => {
        clearTimeout(timer);
        state.settlers.delete(check);
        resolve(ready);
      };
      const check = () => {
        if (state.transport !== transport || host.authorityKey !== this.authority
            || host.authorityKey !== state.authority) { finish(false); return; }
        if (this.displayImage(host, path, true, retain)) { finish(true); return; }
        if (!canSign(host) || state.session === null || this.imageRetryBlocked(host, path)
            || (state.retry.get(path)?.notBefore ?? 0) > this.now()) finish(false);
      };
      const timer = setTimeout(() => finish(false), timeout);
      state.settlers.add(check);
      check();
    });
  }

  private trim(state: SignerRuntime): void {
    const required = requiredPaths(state);
    for (const [path, entry] of state.signed) {
      if (state.signed.size <= CACHE_LIMIT) break;
      if (!required.has(path) && !entry.loading) state.signed.delete(path);
    }
    let bytes = 0;
    for (const entry of state.images.values()) bytes += entry.bytes;
    for (const [path, entry] of state.images) {
      if (state.images.size <= CACHE_LIMIT && bytes <= IMAGE_BYTES_LIMIT) break;
      if (required.has(path)) continue;
      forgetImage(state, path);
      bytes -= entry.bytes;
    }
  }

  resign(input: unknown, referenced: Set<string>): void {
    const host = planHostFrom(input), state = this.bind(host);
    this.referenced = new Set(referenced);
    state.references.set(this.referenceOwner, new Set(this.referenced));
    const required = requiredPaths(state);
    for (const [path, entry] of state.signed)
      if (!entry.loading && (!required.has(path) || this.now() - entry.at >= SIGN_TTL_MS)) state.signed.delete(path);
    for (const [path, retry] of state.retry) {
      if (retry.timer && required.has(path)) continue;
      clearTimeout(retry.timer);
      state.retry.delete(path);
    }
    this.trim(state);
    this.sign(host, state, [...referenced].filter(path => state.signed.has(path)
      && !state.signed.get(path)?.loading && !state.images.has(path) && !state.failures.has(path)));
  }

  markLoaded(input: unknown, url: string | null | undefined, paintedUrl?: string): void {
    const path = contentUrl(url);
    if (!isProtected(path)) return;
    const state = this.bind(planHostFrom(input)), entry = state.signed.get(path);
    if (entry && (!paintedUrl || entry.url === paintedUrl) && !entry.loaded) {
      entry.loaded = true;
      notify(state);
    }
  }

  isReady(input: unknown, url: string | null | undefined): boolean {
    const path = contentUrl(url);
    if (!isProtected(path)) return true;
    const host = planHostFrom(input), state = this.bind(host), entry = state.signed.get(path);
    return host.environment.permissions.read
      && (state.images.has(path) || (!!entry?.loaded && this.now() - entry.at < SIGN_TTL_MS));
  }

  get entries(): Record<string, { url: string; at: number }> {
    return Object.fromEntries([...this.shared?.signed ?? []].map(([path, { url, at }]) => [path, { url, at }]));
  }

  get inFlightUrls(): string[] { return [...this.shared?.inFlight.keys() ?? []]; }
}
