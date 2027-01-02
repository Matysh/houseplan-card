/** Square region in atlas pixels. */
export type ShadowRegion = readonly [x: number, y: number, size: number];
export type ShadowCaster = { key: string; faces: number; power: number; sun?: boolean };
export type ShadowResident = { key: string; faces: number; power: number; sun: boolean;
  /** Edge of one cube face. An aperture uses four times as much. */
  detail: number; regions: readonly ShadowRegion[]; active: boolean; drawn: boolean };

export const SHADOW_FACE_MAX = 512;
export const SHADOW_SUN_SPAN = 4;

/** Free quadtree blocks left by the occupied regions, in no particular order. */
function freeBlocks(edge: number, occupied: readonly ShadowRegion[]): ShadowRegion[] {
  const result: ShadowRegion[] = [];
  const visit = (x: number, y: number, size: number, inside: readonly ShadowRegion[]): void => {
    const hits = inside.filter(([a, b, span]) => a < x + size && x < a + span && b < y + size && y < b + span);
    if (!hits.length) { result.push([x, y, size]); return; }
    if (hits.some(hit => hit[2] >= size)) return;
    const half = size / 2;
    for (const [dx, dy] of [[0, 0], [half, 0], [0, half], [half, half]]) visit(x + dx, y + dy, half, hits);
  };
  visit(0, 0, edge, occupied);
  return result;
}

/** Take equal regions from the smallest suitable blocks. Apertures fill the
 * atlas from the top, lamps from the bottom: scattered faces would leave no
 * whole block for a window. */
function take(free: readonly ShadowRegion[], count: number, size: number, sun = false): ShadowRegion[] | undefined {
  if (free.reduce((sum, block) => sum + (block[2] >= size ? (block[2] / size) ** 2 : 0), 0) < count) return;
  const order = sun ? 1 : -1, blocks = free.filter(block => block[2] >= size), result: ShadowRegion[] = [];
  while (result.length < count) {
    let best = 0;
    for (let i = 1; i < blocks.length; i++) {
      const a = blocks[i], b = blocks[best];
      if ((a[2] - b[2] || order * (a[1] - b[1] || a[0] - b[0])) < 0) best = i;
    }
    const [x, y, span] = blocks.splice(best, 1)[0];
    if (span === size) { result.push([x, y, size]); continue; }
    const half = span / 2;
    blocks.push([x, y, half], [x + half, y, half], [x, y + half, half], [x + half, y + half, half]);
  }
  return result;
}

/** Allocates depth regions so that one light toggle redraws one light.
 *
 * Residents keep their regions while other lights come and go. A new light
 * may be at most one step coarser than the sharpest resident. Only when that
 * doesn't fit does one resident, the dimmest of the sharpest, lose a step.
 * Lights that went out stay resident until their space is needed. */
export class ShadowAtlas {
  private residents = new Map<string, ShadowResident>();
  constructor(readonly edge: number) {}

  /** Reserve regions for the current casters, before any depth is drawn. */
  update(casters: readonly ShadowCaster[]): readonly ShadowResident[] {
    const cold = !this.residents.size;
    const wanted = new Set(casters.map(caster => caster.key));
    for (const resident of [...this.residents.values()]) if (resident.active && !wanted.has(resident.key)) {
      // Map order is the eviction order: the light that left last goes last.
      resident.active = false;
      this.residents.delete(resident.key);
      if (resident.drawn) this.residents.set(resident.key, resident);
    }
    const added: ShadowCaster[] = [];
    for (const caster of casters) {
      const resident = this.residents.get(caster.key);
      if (resident) { resident.active = true; resident.power = caster.power; } else added.push(caster);
    }
    // The order of a group switched on together must not depend on HA.
    added.sort((a, b) => Number(!!b.sun) - Number(!!a.sun) || b.power - a.power || (a.key < b.key ? -1 : 1));
    const even = added[0]?.sun ? this.evenDetail(casters) : 0;
    for (const caster of added) if (!this.insert(caster, caster.sun ? even : 0)) { this.repack(casters); break; }
    if (cold) while (this.improve());
    return casters.map(caster => this.residents.get(caster.key)!);
  }

  /** Give one light back the detail an even division of the atlas allows.
   * Returns false when nothing can be gained. */
  improve(): boolean {
    const gain = this.gain();
    if (!gain) return false;
    gain.resident.active = false;
    this.residents.delete(gain.resident.key);
    this.place(gain.resident, gain.detail);
    return true;
  }

  get improvable(): boolean { return !!this.gain(); }

  private gain(): { resident: ShadowResident; detail: number } | undefined {
    const target = this.evenDetail(this.active);
    const coarse = this.active.filter(resident => resident.detail < target).sort((a, b) => -this.rank(a, b));
    for (const resident of coarse) for (let detail = target; detail > resident.detail; detail /= 2) {
      const others = this.active.filter(other => other !== resident);
      if (!take(freeBlocks(this.edge, others.flatMap(other => other.regions)), resident.faces, this.size(resident, detail), resident.sun)) continue;
      return { resident, detail };
    }
    return undefined;
  }

  /** The casters changed: reservations survive, their depth doesn't. */
  invalidate(): void {
    for (const resident of this.residents.values()) {
      if (resident.active) resident.drawn = false;
      else this.residents.delete(resident.key);
    }
  }

  private get active(): ShadowResident[] { return [...this.residents.values()].filter(resident => resident.active); }

  private size({ sun }: { sun?: boolean }, detail: number): number {
    return sun ? Math.min(this.edge, detail * SHADOW_SUN_SPAN) : detail;
  }

  /** Sunlight outranks lamps, then brightness decides. */
  private rank(a: ShadowResident, b: ShadowResident): number {
    return Number(a.sun) - Number(b.sun) || a.power - b.power || (a.key < b.key ? -1 : 1);
  }

  private insert(caster: ShadowCaster, least: number): boolean {
    for (;;) {
      const active = this.active;
      const sharpest = Math.max(1, ...active.map(resident => resident.detail));
      const free = freeBlocks(this.edge, active.flatMap(resident => resident.regions));
      let detail = Math.min(SHADOW_FACE_MAX, this.edge);
      while (detail >= 1 && !take(free, caster.faces, this.size(caster, detail), caster.sun)) detail /= 2;
      if (detail >= 1 && detail >= sharpest / 2) {
        // Lamp faces scattered over the atlas may leave no whole block for a
        // window. All sunlight is drawn anew at this moment anyway.
        if (detail < least) return false;
        this.place(caster, detail);
        return true;
      }
      const victim = active.filter(resident => resident.detail === sharpest).sort((a, b) => this.rank(a, b))[0];
      if (!victim || sharpest <= 1) return false;
      // Half the edge always fits into the space the light already owns.
      victim.detail = sharpest / 2;
      victim.regions = take(victim.regions, victim.faces, this.size(victim, victim.detail), victim.sun)!;
      victim.drawn = false;
    }
  }

  /** Evict lights that are out, oldest first, only as far as necessary. */
  private place(caster: ShadowCaster, detail: number): void {
    for (;;) {
      const free = freeBlocks(this.edge, [...this.residents.values()].flatMap(resident => resident.regions));
      const regions = take(free, caster.faces, this.size(caster, detail), caster.sun);
      if (regions) {
        this.residents.set(caster.key, { key: caster.key, faces: caster.faces, power: caster.power, sun: !!caster.sun,
          detail, regions, active: true, drawn: false });
        return;
      }
      const idle = [...this.residents.values()].find(resident => !resident.active)!;
      this.residents.delete(idle.key);
    }
  }

  /** The detail every caster gets when all of them are equal. */
  private evenDetail(casters: readonly { faces: number; sun?: boolean }[]): number {
    for (let detail = Math.min(SHADOW_FACE_MAX, this.edge); detail >= 1; detail /= 2) {
      let free = this.edge ** 2;
      for (const caster of casters) free -= caster.faces * this.size(caster, detail) ** 2;
      if (free >= 0) return detail;
    }
    return 0;
  }

  /** Fragments cannot hold the new light: divide the atlas evenly again. */
  private repack(casters: readonly ShadowCaster[]): void {
    const detail = this.evenDetail(casters);
    if (!detail) throw new RangeError('Too many shadow casters');
    this.residents.clear();
    for (const caster of [...casters].sort((a, b) => Number(!!b.sun) - Number(!!a.sun))) this.place(caster, detail);
  }
}
