import { nothing, type TemplateResult } from 'lit';
import { AsyncDirective, directive } from 'lit/async-directive.js';

export const modePlanControlSlices = ['markup', 'hidden-walls', 'nodes'] as const;
export type ModePlanControlSlice = typeof modePlanControlSlices[number];
export interface ModePlanControlInk {
  mount: Map<ModePlanControlSlice, () => boolean>;
  mounted: Set<ModePlanControlSlice>;
}

/** Fill the current SVG child part, never re-render the complete card just to
 * insert a planned batch. The caller owns clock, authority and visibility. */
class ModePlanControlPart extends AsyncDirective {
  private release?: () => void;
  render(
    ink: ModePlanControlInk, key: ModePlanControlSlice, current: boolean,
    build: () => TemplateResult | typeof nothing,
  ): TemplateResult | typeof nothing {
    this.release?.();
    if (!current) return nothing;
    const publish = () => {
      if (!this.isConnected || ink.mount.get(key) !== publish) return false;
      this.setValue(build());
      return true;
    };
    ink.mount.set(key, publish);
    this.release = () => { if (ink.mount.get(key) === publish) ink.mount.delete(key); };
    return ink.mounted.has(key) ? build() : nothing;
  }
  protected disconnected(): void { this.release?.(); }
}

export const deferModePlanControlInk = directive(ModePlanControlPart);
