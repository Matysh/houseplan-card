import { cacheSha256 } from './floor-cache-key';
import type { PlanProjection } from './view-frame';
import type { FreeCameraState } from './plan-3d-free-camera';

type ViewportStorage = Pick<Storage, 'getItem' | 'setItem'>;
export interface SavedCardViewport {
  zoom: number;
  center: readonly [number, number];
  showFar: boolean;
  pose?: FreeCameraState;
}

const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e9;
const tuple = (values: unknown, length: number) =>
  Array.isArray(values) && values.length === length && values.every(finite);
function validPose(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const { position, focus, lens, aspect, yaw, elevation, minimum, wallCutElevation } = value as FreeCameraState;
  return tuple(position, 3) && tuple(focus, 3) && tuple(lens, 16) && lens[0] > 0 && lens[5] > 0
    && finite(aspect) && aspect > 0 && finite(yaw) && finite(elevation)
    && elevation >= 0 && elevation <= Math.PI / 2 && finite(minimum) && minimum > 0
    && (wallCutElevation === undefined || finite(wallCutElevation) && wallCutElevation >= 0 && wallCutElevation <= Math.PI / 2);
}

function valid(value: unknown): value is SavedCardViewport {
  if (!value || typeof value !== 'object') return false;
  const { zoom, center, showFar, pose } = value as SavedCardViewport;
  return Number.isFinite(zoom) && zoom > 0 && zoom <= 1000
    && tuple(center, 2) && typeof showFar === 'boolean' && (pose === undefined || validPose(pose));
}

/** Persistent preference, not a document-reload handoff or a plan setting. */
export class CardViewportPreference {
  private address: string | null = null;
  private memo?: { name: string; value: SavedCardViewport | null };

  constructor(private readonly storage: () => ViewportStorage | undefined) {}

  configure(parts: readonly string[] | null): void {
    const address = parts && JSON.stringify(parts);
    if (address === this.address) return;
    this.address = address;
    this.memo = undefined;
  }

  get addressed(): boolean { return this.address !== null; }

  private name(space: string, projection: PlanProjection): string {
    return space && this.address ? JSON.stringify([this.address, space, projection]) : '';
  }

  private key(name: string): string { return 'houseplan_card_viewport_v1:' + cacheSha256(name); }

  get(space: string, projection: PlanProjection): SavedCardViewport | null {
    const name = this.name(space, projection);
    if (!name) return null;
    if (this.memo?.name === name) return this.memo.value;
    let value: SavedCardViewport | null = null;
    try {
      const raw: unknown = JSON.parse(this.storage()?.getItem(this.key(name)) ?? 'null');
      if (valid(raw)) value = raw;
    } catch { /* Leave the ordinary fit usable without storage. */ }
    this.memo = { name, value };
    return value;
  }

  set(space: string, projection: PlanProjection, value: SavedCardViewport): void {
    const name = this.name(space, projection);
    if (!name || !valid(value)) return;
    this.memo = { name, value };
    try { this.storage()?.setItem(this.key(name), JSON.stringify(value)); }
    catch { /* The current viewport still works. */ }
  }
}
