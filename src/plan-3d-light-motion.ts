import { Color } from 'three';
import type { Plan3dLight } from './plan-3d-light-field';
import type { SkyRGB } from './plan-3d-sky';
import { RAY_FADE_MS } from './sun';

const LAMP_FADE_MS = 500;
const SKY_FADE_MS = 1350;
type Blend = { from: Plan3dLight; to: Plan3dLight; start: number; duration: number; retire: boolean; redirect?: boolean };

/** Retarget each emitter independently. Geometry/authority changes replace
 * its optical source while state-only changes fade on the same surface. */
export class Plan3dLightMotion {
  private readonly stable = new Map<string, Plan3dLight>();
  private readonly blends = new Map<string, Blend>();
  private scope = '';

  private sky: SkyRGB = [1,1,1];
  private transition?: { from: SkyRGB; start: number };
  skyAt(time: number): SkyRGB {
    if (!this.transition) return this.sky;
    const t = Math.min(1, Math.max(0, (time - this.transition.start) / SKY_FADE_MS));
    if (t >= 1) { this.transition = undefined; return this.sky; }
    const progress = t * t * (3 - 2 * t);
    return this.transition.from.map((v, i) => v + (this.sky[i] - v) * progress) as SkyRGB;
  }

  set(sources: readonly Plan3dLight[], scope: string, time: number, motion: boolean, sky: SkyRGB = [1,1,1],
    aperturesEnabled = true): void {
    if (!aperturesEnabled) {
      sources = sources.filter(source => !source.sun);
      for (const [id, source] of this.stable) if (source.sun) this.stable.delete(id);
      for (const [id, blend] of this.blends) if (blend.to.sun) this.blends.delete(id);
    }
    if (this.scope !== scope || !motion) {
      this.sky = sky;
      this.transition = undefined;
      this.reset(sources, scope);
      return;
    }
    if (sky.some((v,i) => v !== this.sky[i])) {
      // Natural sub-degree updates usually need only the already scheduled frame.
      const from = this.skyAt(time);
      this.transition = sky.some((v,i) => Math.abs(v - from[i]) > .012) ? { from, start: time } : undefined;
      this.sky = sky;
    }
    const target = keyed(sources);
    const ids = new Set([...this.stable.keys(), ...this.blends.keys(), ...target.keys()]);
    for (const id of ids) {
      const current = this.blends.get(id), stable = this.stable.get(id), next = target.get(id);
      const planned = current?.to ?? stable;
      if (!next && (!planned || current?.retire)) continue;
      // Drop obsolete openings immediately while the same sky is still lit.
      if (!next && planned?.sun && sources.some(s => s.sun &&
          s.sun.direction.every((v,i) => v === planned.sun!.direction[i]))) {
        this.blends.delete(id);
        this.stable.delete(id);
        continue;
      }
      // At the horizon the requested beam can move as well as fade. Keep the
      // last lit footprint throughout fade-out, then adopt the new footprint
      // on fade-in without resetting the intensity of an interrupted fade.
      const to = !next || next.sun && next.intensity === 0 && planned
        ? { ...planned!, intensity: 0 } : next;
      if (next && planned && sameColor(planned.color, to.color) && planned.intensity === to.intensity && planned.haze === to.haze && planned.fog === to.fog && planned.lunar === to.lunar && planned.radius === to.radius
        && geometry(planned) === geometry(to) && !current?.retire) continue;
      let from = current ? sample(current, time) : stable ?? { ...to, intensity: 0 };
      if (to.ribbon && !to.shadowOnly && from.shadowOnly) from = { ...to, intensity: 0 };
      if (to.sun && to.intensity > 0 && planned?.intensity === 0) from = { ...to, intensity: from.intensity };
      this.stable.delete(id);
      if (to.shadowOnly && !from.shadowOnly && from.intensity > 0 && sameRibbonAxis(from, to)) {
        this.blends.set(id, { from, to, start: time, duration: LAMP_FADE_MS, retire: false });
      } else if (next && from.sun && to.sun && from.sun.direction.some((v,i) => Math.abs(v - to.sun!.direction[i]) > .05)) {
        // Never slide a beam through a solid wall when the sky changes bearing.
        this.blends.set(id, { from, to, start: time, duration: RAY_FADE_MS, retire: false, redirect: true });
      } else if (geometry(from) === geometry(to)) {
        this.blends.set(id, { from, to, start: time, duration: to.sun ? RAY_FADE_MS : LAMP_FADE_MS, retire: !next });
      } else {
        this.blends.delete(id);
        if (next) this.stable.set(id, next);
      }
    }
  }

  frame(time: number): { sources: readonly Plan3dLight[]; active: boolean } {
    const mixing: [string, Plan3dLight][] = [];
    for (const [id, blend] of this.blends) {
      if (time < blend.start + blend.duration) {
        mixing.push([id, sample(blend, time)]);
      } else {
        this.blends.delete(id);
        if (!blend.retire) this.stable.set(id, blend.to);
      }
    }
    const sources = [...this.stable.entries(), ...mixing].sort(([left], [right]) => left.localeCompare(right));
    const changingSky = !!this.transition && time < this.transition.start + SKY_FADE_MS;
    return { sources: sources.map(([, source]) => source), active: this.blends.size > 0 || changingSky };
  }

  private reset(sources: readonly Plan3dLight[], scope: string): void {
    this.scope = scope;
    this.blends.clear();
    this.stable.clear();
    for (const [id, source] of keyed(sources)) this.stable.set(id, source);
  }
}

const sameRibbonAxis = (a: Plan3dLight, b: Plan3dLight) =>
  a.ribbon && b.ribbon && a.height === b.height
  && JSON.stringify([a.points,a.levels]) === JSON.stringify([b.points,b.levels]);
const keyed = (sources: readonly Plan3dLight[]) => new Map(sources.map((source, i) => [source.id ?? String(i), source]));
const geometry = ({ points, levels, surfaces, height, receivers, radius, visible, rule, floorClip, wallVisible, wallClip, ribbon, automaticRibbon, sun, lowWalls }: Plan3dLight) =>
  JSON.stringify([points, levels, surfaces, height, receivers, sun && radius, visible, rule, floorClip, wallVisible, wallClip, ribbon, automaticRibbon, sun, lowWalls]);

const sameColor = (a: Plan3dLight['color'], b: Plan3dLight['color']) => a === b ||
  (typeof a !== 'string' && typeof b !== 'string' && a.every((v, i) => v === b[i]));
const linearColor = (c: Plan3dLight['color']) => typeof c === 'string' ? new Color(c) : new Color(...c);
function sample({ from, to, start, duration, redirect }: Blend, time: number): Plan3dLight {
  const t = Math.min(1, Math.max(0, (time - start) / duration));
  if (redirect) {
    const source = t < .5 ? from : to;
    return { ...source, intensity: source.intensity * Math.abs(1 - 2 * t) };
  }
  const color = sameColor(from.color, to.color) ? to.color : to.sun
    ? linearColor(from.color).lerp(linearColor(to.color), t).toArray() as SkyRGB
    : '#' + linearColor(from.color).lerp(linearColor(to.color), t).getHexString();
  return { ...(to.shadowOnly ? from : to), color,
    ...(to.sun ? {
      haze: (from.haze ?? 0) * (1 - t) + (to.haze ?? 0) * t,
      fog: (from.fog ?? 0) * (1 - t) + (to.fog ?? 0) * t,
      lunar: (from.lunar ?? 0) * (1 - t) + (to.lunar ?? 0) * t,
    } : {}), radius: from.radius + t * (to.radius - from.radius), intensity: from.intensity + t * (to.intensity - from.intensity) };
}
