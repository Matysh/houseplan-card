import { html, nothing } from 'lit';
import { AsyncDirective, directive } from 'lit/async-directive.js';

export interface BackgroundMedia {
  authority: object;
  id: string;
  displayUrl: () => string;
}

interface Entry {
  owner: Map<string, Entry>;
  id: string;
  source: string;
  ready: Promise<void>;
  url?: string;
  bytes: number;
  users: number;
}

const owners = new WeakMap<object, Map<string, Entry>>();
const retained = new Set<Entry>();
const MAX_FILE_BYTES = 10 * 1024 ** 2;
const CACHE_BYTES = 64 * 1024 ** 2;
const CACHE_ITEMS = 48;
const SUPPORTED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
let retainedBytes = 0;

function trimCache(): void {
  for (const entry of retained) {
    if (retainedBytes <= CACHE_BYTES && retained.size <= CACHE_ITEMS) return;
    if (entry.users) continue;
    retained.delete(entry);
    entry.owner.delete(entry.id);
    retainedBytes -= entry.bytes;
    URL.revokeObjectURL(entry.url!);
  }
}

async function download(source: string): Promise<Blob> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(source, { mode: 'same-origin', redirect: 'error', signal: controller.signal });
    if (!response.ok || Number(response.headers.get('content-length')) > MAX_FILE_BYTES) {
      throw new Error('Background image unavailable');
    }
    const blob = await response.blob();
    if (!blob.size || blob.size > MAX_FILE_BYTES || !SUPPORTED_IMAGE_TYPES.has(blob.type)) {
      throw new Error('Invalid background image response');
    }
    return blob;
  } finally {
    clearTimeout(timeout);
  }
}

async function load(entry: Entry): Promise<void> {
  const blob = await download(entry.source);
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  entry.url = url;
  entry.bytes = blob.size;
  retained.add(entry);
  retainedBytes += entry.bytes;
  trimCache();
}

function acquire(media: BackgroundMedia, previousFailure: string): Entry | undefined {
  let owner = owners.get(media.authority);
  if (!owner) {
    owner = new Map();
    owners.set(media.authority, owner);
  }
  const hit = owner.get(media.id);
  if (hit) {
    hit.users++;
    if (retained.delete(hit)) retained.add(hit);
    return hit;
  }
  const source = media.displayUrl();
  if (!source || source === previousFailure) return undefined;
  const entry: Entry = { owner, id: media.id, source, ready: Promise.resolve(), bytes: 0, users: 1 };
  entry.ready = load(entry).catch(error => {
    owner.delete(media.id);
    throw error;
  });
  owner.set(media.id, entry);
  return entry;
}

class BackgroundImage extends AsyncDirective {
  private media?: BackgroundMedia;
  private entry?: Entry;
  private failedUrl = '';
  private weight = 1;
  private arriving = false;

  render(media: BackgroundMedia, weight: number) {
    if (media.authority !== this.media?.authority || media.id !== this.media.id) {
      this.release();
      this.failedUrl = '';
    }
    this.media = media;
    this.weight = weight;
    if (this.isConnected && !this.entry) this.acquire(media);
    return this.template();
  }

  private template() {
    if (!this.entry?.url) return nothing;
    return html`<img class="hp-space-background-image" data-background-asset=${this.entry.id}
      ?data-background-arriving=${this.arriving} src=${this.entry.url} style=${"opacity:" + this.weight}
      alt="" aria-hidden="true" draggable="false" />`;
  }

  private acquire(media: BackgroundMedia): void {
    const entry = this.entry = acquire(media, this.failedUrl);
    if (!entry || entry.url) return;
    entry.ready.then(() => {
      if (this.entry !== entry) return;
      this.arriving = true;
      this.setValue(this.template());
    }, () => {
      if (this.entry !== entry) return;
      this.failedUrl = entry.source;
      this.release();
    });
  }

  private release(): void {
    if (this.entry) this.entry.users--;
    this.entry = undefined;
    this.arriving = false;
    trimCache();
  }

  protected disconnected(): void { this.release(); }
  protected reconnected(): void {
    this.failedUrl = '';
    if (this.media) this.setValue(this.render(this.media, this.weight));
  }
}

export const backgroundImage = directive(BackgroundImage);
