import { pendingScans } from './library';
import { html, nothing, type TemplateResult } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import '../hp-color-opacity';
import { propertiesT, type PropertiesString } from '../editors/properties/strings';
import { isoOpeningMaterialVars } from '../iso-materials';
import type { OpeningCfg } from '../types';
import type { langOf } from '../i18n';
import { selectControl, toggleRow, unitInput } from '../editors/form-kit';
import { propertiesHeader, propertiesHint } from '../editors/properties/header';
import { emptySketch } from '../editors/properties/empty-sketch';
import { jsonValueEqual } from '../json-value-equal';
import { finishCellDimensions, type OpeningPart, type SurfaceFinish } from '../surface-finish';
import { canSetGloss, defaultFinish, FINISH_MATERIALS, materialsFor, resolveFinish, tilePattern, TILE_SIZES,
  type BuiltInMaterial, type FinishMaterial, type FinishRole } from './catalog';
import { findFinish, SurfaceFinishDraft, type FinishAddress, type FinishChange, type FinishSpace } from './draft';
import type { SurfaceSelection } from './picking';
import type { SurfaceMaps } from '../furniture-patterns';
import { paintObjectColor, type PaintObjectCollection } from './object-color';
import { drawFinishTile } from './texture';
import { straightWall } from './wall-selection';

const materials = ['paint', 'plaster', 'wallpaper', 'tile', 'wood', 'brick', 'stone', 'concrete', 'metal', 'carpet', 'image'] as const;
import { paintCopy, paintAction, variantName, replacementText, openingSideName, openingGroupText, type Copy } from './strings';

export interface PaintVisualTarget {
  addresses: readonly FinishAddress[];
  object?: { id: string; part?: string };
  opening?: { id: string; part?: OpeningPart };
}

export interface PaintVisualSelection extends PaintVisualTarget {
  pulse: boolean;
  flash?: number;
  hover?: PaintVisualTarget;
}

export interface PaintSection {
  address: FinishAddress;
  label?: OpeningPart;
  roomName?: string | null;
  colorOnly?: { label: PropertiesString; original: string };
  role: FinishRole;
  same: readonly FinishAddress[];
  group?: readonly FinishAddress[];
}
export interface PaintTarget {
  selection: SurfaceSelection;
  sections: readonly PaintSection[];
  openingType?: 'door' | 'window';
  extraLeaves?: readonly FinishAddress[];
  groupLabel?: 'facade' | 'wholeRoom' | 'matchingOpenings' | 'allDoors' | 'allWindows';
  title?: string;
  roomName?: string | null;
}
export interface PaintEditorPort {
  language(): string;
  units(): { factor: number; label: string };
  baseline(): { space: FinishSpace; revision: number; scope: string } | undefined;
  save(scope: string, revision: number, edits: readonly FinishChange[]): Promise<void>;
  reload(): Promise<void>;
  selectTarget(selection: SurfaceSelection): PaintTarget;
  images(): readonly { id: string; label: string; url: string; width: number; height: number; allowed: boolean }[];
  upload(file: File): Promise<string>;
  enabled(): boolean;
  failure(): string | undefined;
  recovering(): boolean;
  floorColor(id: string): string | undefined;
  close(): void;
  undo(): void;
  redo(): void;
  history(): { undo?: string; redo?: string };
  changed(): void;
}

type FinishEditMode = 'replace' | 'recent' | 'adjust';

const addressKey = (address: FinishAddress) => address.kind === 'wall'
  ? JSON.stringify([address.kind, address.edge.kind, address.edge.id, address.face])
  : address.kind === 'object' ? JSON.stringify([address.kind, address.id, address.collection, address.part])
  : JSON.stringify([address.kind, address.id, address.kind === 'opening' ? address.part : '']);

function recentStyle(material: BuiltInMaterial, value: unknown): SurfaceFinish | undefined {
  if (!value || typeof value !== 'object') return;
  const raw = value as Record<string, unknown>;
  if (raw.material !== material) return;
  const inRange = (x: unknown, min: number, max: number): x is number =>
    typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
  const pair = (x: unknown, min: number, max: number): x is [number, number] =>
    Array.isArray(x) && x.length === 2 && x.every(n => inRange(n, min, max));
  const joint = raw.joint as Record<string, unknown> | undefined;
  const checked = resolveFinish({
    material,
    ...(typeof raw.variant === 'string' && { variant: raw.variant }),
    ...(raw.gloss === 'matte' || raw.gloss === 'satin' || raw.gloss === 'gloss' ? { gloss: raw.gloss } : {}),
    ...(raw.layout === 'grid' || raw.layout === 'half' ? { layout: raw.layout } : {}),
    ...(pair(raw.cell_cm, 1, 600) && { cell_cm: raw.cell_cm }),
    ...(pair(raw.offset_cm, -Number.MAX_VALUE, Number.MAX_VALUE) && { offset_cm: raw.offset_cm }),
    ...(inRange(raw.angle, 0, 360) && raw.angle !== 360 && { angle: raw.angle }),
    ...(inRange(raw.scale, .25, 4) && { scale: raw.scale }),
    ...(joint && typeof joint === 'object' && { joint: {
      ...(inRange(joint.mm, 0, 50) && { mm: joint.mm }),
      ...(typeof joint.color === 'string' && /^#[0-9a-f]{6}$/i.test(joint.color) && { color: joint.color }),
    } }),
  });
  if (!checked) return;
  const { color: _base, ...style } = checked;
  return style;
}

export class PaintEditor {
  private target?: PaintTarget;
  private baseline?: ReturnType<PaintEditorPort['baseline']>;
  private draft?: SurfaceFinishDraft;
  private hovered?: PaintTarget;
  private detailed = false;
  private sectionPreview?: number;
  private pulse = false;
  private readonly imageRatios = new Map<string, number>();
  private readonly alternates = new Map<string, SurfaceFinish>();
  private readonly sharedAlternates = new Map<string, SurfaceFinish>();
  private group = false;
  private section: number | undefined = 0; // -1 is the common finish, undefined collapses all sections.
  private common?: PaintSection;
  private commonFinish?: { value?: SurfaceFinish; keepColors: boolean };
  private commonColor?: string;
  private overrides = new Set<PaintSection>();
  private groupFlash = 0;
  private keepingConflict = false;
  private pending?: { action: () => void; modal: boolean };
  private saving = false;
  private conflict = false;
  private error = '';
  private galleryPart?: PaintSection;
  private recent: string[] = [];
  private recentMaterials: BuiltInMaterial[] = [];
  private readonly recentStyles = new Map<BuiltInMaterial, SurfaceFinish>();
  private readonly peerColors = new Map<string, string>();
  private readonly samples = new Map<BuiltInMaterial, string>();
  private readonly previews = new Map<BuiltInMaterial, HTMLCanvasElement>();
  private preview = new Map<string, FinishChange>();

  constructor(private readonly host: PaintEditorPort) {
    try {
      const colors: unknown = JSON.parse(localStorage.getItem('houseplan.paint.recent-colors') || '[]');
      if (Array.isArray(colors)) this.recent = [...new Set(colors.filter(color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))
        .map(color => color.toLowerCase() as string))].slice(0, 8);
    } catch { /* Storage can be disabled or cleared by the browser. */ }
    try {
      const used = JSON.parse(localStorage.getItem('houseplan.paint.recent-materials') || '[]');
      if (Array.isArray(used)) this.recentMaterials = [...new Set(used.filter(key => typeof key === 'string'
        && Object.prototype.hasOwnProperty.call(FINISH_MATERIALS, key)))].slice(0, 6);
      const styles = JSON.parse(localStorage.getItem('houseplan.paint.recent-styles') || '{}');
      for (const key of this.recentMaterials) {
        const style = styles?.[key];
        const checked = recentStyle(key, style);
        if (checked) this.recentStyles.set(key, checked);
      }
    } catch { /* Storage can be disabled or cleared by the browser. */ }
  }

  private rememberStyle(value?: SurfaceFinish): void {
    const finish = resolveFinish(value);
    if (!finish || finish.material === 'image') return;
    const { color: _surfaceColor, ...style } = finish;
    const key = finish.material;
    if (jsonValueEqual(this.recentStyles.get(key) ?? null, style)) return;
    this.recentStyles.set(key, style);
    try {
      localStorage.setItem('houseplan.paint.recent-styles', JSON.stringify(Object.fromEntries(this.recentStyles)));
    } catch { /* The in-memory list still works when storage is disabled. */ }
  }

  private rememberColor(color: string): void {
    if (!/^#[0-9a-f]{6}$/i.test(color)) return;
    color = color.toLowerCase();
    this.recent = [color, ...this.recent.filter(saved => saved !== color)].slice(0, 8);
    try { localStorage.setItem('houseplan.paint.recent-colors', JSON.stringify(this.recent)); } catch {}
  }

  get busy() { return this.saving; }
  get dirty() { return this.preview.size > 0; }

  private related(address: FinishAddress): readonly FinishAddress[] {
    const section = this.target?.sections.find(item => addressKey(item.address) === addressKey(address));
    return section ? [...section.same, ...(this.group ? section.group ?? [] : [])] : [];
  }

  stepHistory(direction: 'undo' | 'redo'): void {
    this.beforeLeave(() => {
      this.abandon();
      this.host[direction]();
    }, false);
  }

  private colorForPeer(address: FinishAddress, finish?: SurfaceFinish): SurfaceFinish | undefined {
    const color = this.peerColors.get(addressKey(address));
    return color && finish ? { ...finish, color } : finish;
  }

  private edits(): FinishChange[] {
    const draft = this.draft;
    if (!draft) return [];
    const colorForPeer = (address: FinishAddress, finish?: SurfaceFinish) => this.colorForPeer(address, finish);
    if (this.group && this.target?.openingType && this.commonColor && !this.commonFinish) {
      // Only explicit per-part overrides copy material settings to the other openings.
      const edits = draft.edits(address => [...this.overrides].some(s => s.address === address)
        ? this.related(address) : [], colorForPeer);
      const peers = this.target.sections.flatMap(s => this.overrides.has(s) ? [] : s.group ?? []);
      for (const address of [...peers, ...this.target.extraLeaves ?? []]) {
        const before = findFinish(draft.baseline, address);
        const after = this.recolor(draft.get(address), this.commonColor);
        if (!jsonValueEqual(before ?? null, after)) edits.push({ address, before, after });
      }
      return edits;
    }
    const edits = draft.edits(address => this.related(address), colorForPeer);
    if (this.group && this.commonFinish) {
      if (!this.commonFinish.value && !this.commonColor) {
        const ids = new Set((this.target?.sections.flatMap(section => section.group ?? []) ?? [])
          .filter(address => address.kind === 'opening').map(address => address.id));
        for (const id of ids) {
          const address = { kind: 'openingTint', id } as const;
          const before = findFinish(draft.baseline, address);
          if (before) edits.push({ address, before });
        }
      }
      for (const address of this.target?.extraLeaves ?? []) {
        const before = findFinish(draft.baseline, address);
        const after = this.commonColor ? this.recolor(this.commonFinish.value, this.commonColor)
          : this.colorForPeer(address, this.commonFinish.value);
        if (!jsonValueEqual(before ?? null, after ?? null)) edits.push({ address, before, after });
      }
    }
    if (!this.group || this.target?.selection.kind !== 'wall') return edits;
    const section = this.target.sections[0];
    const finish = draft.get(section.address);
    const changed = new Set(edits.map(edit => addressKey(edit.address)));
    for (const address of section.group ?? []) {
      const before = findFinish(draft.baseline, address);
      const after = this.colorForPeer(address, finish);
      if (!changed.has(addressKey(address)) && !jsonValueEqual(before ?? null, after ?? null))
        edits.push({ address, before, after });
    }
    return edits;
  }

  private change(): void {
    this.preview = new Map(this.edits().map(row => [addressKey(row.address), row]));
    this.host.changed();
  }

  visual(address: FinishAddress, saved?: SurfaceFinish): SurfaceFinish | undefined {
    const edit = this.preview.get(addressKey(address));
    return edit ? edit.after : saved;
  }

  openingVisual(opening: OpeningCfg): OpeningCfg {
    const { id } = opening;
    const edge = this.preview.has(addressKey({ kind: 'opening', id, part: 'leaf_edge' }));
    const tint = this.preview.has(addressKey({ kind: 'openingTint', id }));
    return edge || tint ? { ...opening,
      legacy_leaf_edge_3d: edge ? undefined : opening.legacy_leaf_edge_3d,
      legacy_tint_3d: tint ? undefined : opening.legacy_tint_3d,
    } : opening;
  }

  hover(selection?: SurfaceSelection): void {
    if (jsonValueEqual(selection ?? null, this.hovered?.selection ?? null)) return;
    this.hovered = selection && this.host.selectTarget(selection);
    this.host.changed();
  }

  private visualTarget(target: PaintTarget, selected: boolean): PaintVisualTarget {
    const index = selected ? this.sectionPreview ?? this.section ?? -1 : 0;
    const current = target.sections[index];
    const detailed = selected && (this.detailed || this.sectionPreview !== undefined);
    const addresses = (index === -1 ? target.sections : current ? [current] : [])
      .flatMap(row => [row.address, ...row.same, ...(selected && this.group ? row.group ?? [] : [])]);
    if (index === -1 && this.group) addresses.push(...target.extraLeaves ?? []);
    switch (target.selection.kind) {
      case 'opening': return { addresses,
        opening: { id: target.selection.id, part: detailed ? current?.label : undefined } };
      case 'object': return { addresses, object: { id: target.selection.id,
        part: detailed && current?.address.kind === 'object' ? current.address.part : undefined } };
      default: return { addresses };
    }
  }

  outline(reduced: boolean): PaintVisualSelection | undefined {
    const target = this.target;
    const hover = this.hovered && !jsonValueEqual(this.hovered.selection, target?.selection ?? null)
      ? this.visualTarget(this.hovered, false) : undefined;
    if (!target) return hover && { ...hover, pulse: false };
    return { ...this.visualTarget(target, true), pulse: this.pulse && !reduced,
      flash: this.group && !reduced ? this.groupFlash : undefined, hover };
  }

  private toggleSection(index: number): void {
    this.section = this.section === index ? undefined : index;
    this.detailed = this.section !== undefined && this.section >= 0;
    this.pulse = false;
    this.host.changed();
  }

  private previewSection(index?: number): void {
    if (index === this.sectionPreview) return;
    this.sectionPreview = index;
    this.host.changed();
  }

  objectVisual<T extends SurfaceMaps & { id: string }>(record: T, collection: PaintObjectCollection): T {
    let candidate = record;
    for (const change of this.preview.values()) {
      const address = change.address;
      if (address.kind === 'object' && address.collection === collection && address.id === record.id)
        candidate = paintObjectColor(candidate, collection, address.part, change.after);
    }
    return candidate;
  }

  private open(selection?: SurfaceSelection, pulse = !!selection): void {
    this.hovered = undefined;
    this.target = selection && this.host.selectTarget(selection);
    this.baseline = this.host.baseline();
    this.draft = this.target && this.baseline && new SurfaceFinishDraft(this.baseline.space);
    this.group = false;
    this.detailed = false;
    this.section = this.target?.openingType ? -1 : 0;
    // A separate section keeps the shared material controls independent from the frame.
    const frame = this.target?.openingType && this.target.sections.find(s => s.label === 'frame');
    this.common = frame ? { ...frame } : undefined;
    this.peerColors.clear();
    this.commonFinish = undefined;
    this.commonColor = undefined;
    this.overrides.clear();
    this.sectionPreview = undefined;
    this.pulse = pulse;
    this.imageRatios.clear();
    this.error = '';
    this.conflict = false;
    this.keepingConflict = false;
    this.galleryPart = undefined;
    this.alternates.clear();
    this.sharedAlternates.clear();
    this.change();
  }

  pick(selection?: SurfaceSelection): void {
    const same = jsonValueEqual(selection ?? null, this.target?.selection ?? null) ||
      selection?.kind === 'wall' && this.target?.sections[0]?.same.some(peer => addressKey(peer) === addressKey(selection));
    this.beforeLeave(() => this.open(same ? undefined : selection));
  }

  beforeLeave(action: () => void, modal = true): void {
    if (this.saving || this.pending?.modal) return;
    if (this.dirty) {
      this.pending = { action, modal };
      this.host.changed();
      return;
    }
    action();
  }

  ownsEscape(): boolean { return !!(this.target || this.dirty || this.pending || this.saving); }
  private stay(): void {
    if (this.saving || !this.pending) return;
    this.pending = undefined;
    this.host.changed();
  }

  private discardAndContinue(): void {
    if (this.saving || !this.pending) return;
    const { action } = this.pending;
    this.abandon();
    action();
  }

  escape(): void {
    if (this.saving) return;
    if (this.pending?.modal) return this.stay();
    this.pending = undefined;
    this.open(this.dirty ? this.target?.selection : undefined, false);
  }

  abandon(): void {
    this.pending = undefined;
    this.open();
  }

  private recolor(previous: SurfaceFinish | undefined, color: string): SurfaceFinish {
    return previous && resolveFinish(previous) ? { ...previous, color } : defaultFinish('paint', color);
  }

  private sharedValue(): { value?: SurfaceFinish; mixed: boolean } {
    const parts = this.target?.sections ?? [];
    const first = parts.length ? this.draft?.get(parts[0].address) : undefined;
    const style = (value: SurfaceFinish | undefined) => {
      if (!value || !this.commonFinish?.keepColors) return value ?? null;
      const { color: _base, ...parameters } = value;
      return parameters;
    };
    const mixed = parts.some(part => !jsonValueEqual(style(this.draft?.get(part.address)), style(first)));
    return { value: mixed ? undefined : first, mixed };
  }

  private currentFinish(section: PaintSection): SurfaceFinish | undefined {
    return section === this.common ? this.sharedValue().value : this.draft?.get(section.address);
  }

  private surfaceColor(address: FinishAddress): string {
    const key = addressKey(address);
    // Toggling a group can show an implicit copy of the selected wall without
    // an authored color change. Keep the peers' actual finishes in that case.
    const value = this.draft?.dirty && this.preview.has(key) ? this.preview.get(key)?.after : this.draft?.get(address);
    const color = resolveFinish(value)?.color ?? value?.color;
    if (color) return color;
    if (address.kind === 'wallCut') return '#a2a8ae';
    if (address.kind === 'wall' || address.kind === 'column') return '#ffffff';
    if (address.kind === 'opening') {
      const saved = this.baseline?.space.openings?.find(opening => opening.id === address.id);
      const opening = saved && this.openingVisual(saved);
      const tint = opening?.legacy_tint_3d;
      const palette = isoOpeningMaterialVars(tint?.c, tint?.a);
      const part = address.part;
      if (part === 'leaf_edge') {
        const legacy = opening?.legacy_leaf_edge_3d;
        const old = resolveFinish(legacy?.leaf_a ?? legacy?.leaf_b);
        if (old) return old.color;
      }
      const glazed = opening?.type === 'door' && opening.light_transparent;
      const slot = part === 'frame' ? opening?.type === 'window' ? 'window-frame' : 'door-frame'
        : part === 'sill' ? 'sill-top' : part === 'reveal' ? 'reveal'
        : glazed ? 'frame' : part === 'leaf_edge' ? 'edge' : 'leaf';
      return palette['--iso-opening-' + slot];
    }
    if (address.kind === 'object') {
      const original = this.baseline && findFinish(this.baseline.space, address);
      const part = this.target?.sections.find(section => addressKey(section.address) === key);
      const saved = typeof original === 'object' ? original.color : undefined;
      if (saved) return saved;
      if (part?.colorOnly) return part.colorOnly.original;
    }
    return (address.kind === 'floor' ? this.host.floorColor(address.id) : undefined) ?? '#e8e4de';
  }

  private updatePeerColors(peers: readonly FinishAddress[], mode: FinishEditMode, replacement?: string): void {
    if (mode === 'adjust') return;
    for (const peer of peers) {
      const key = addressKey(peer);
      if (mode === 'recent') this.peerColors.set(key, this.surfaceColor(peer));
      else if (replacement) this.peerColors.set(key, replacement);
      else this.peerColors.delete(key);
    }
  }

  private paintAll(finish?: SurfaceFinish, colorOnly?: string, mode: FinishEditMode = 'replace'): void {
    if (!this.target?.openingType || !this.draft || !this.host.enabled() || this.host.failure()) return;
    if (mode !== 'adjust') this.peerColors.clear();
    const parts = this.target.sections;
    this.updatePeerColors([...parts.flatMap(({ address, group }) => [address, ...group ?? []]),
      ...this.target.extraLeaves ?? []], mode);
    this.commonColor = colorOnly;
    if (!colorOnly) {
      this.commonFinish = { value: finish, keepColors: mode === 'recent' || mode === 'adjust' && !!this.commonFinish?.keepColors };
      this.overrides.clear();
      this.alternates.clear();
      if (!finish && this.target.selection.kind === 'opening') {
        this.draft.set({ kind: 'openingTint', id: this.target.selection.id }, undefined, true);
      }
    }
    this.galleryPart = undefined;
    for (const { address } of parts) {
      const color = this.peerColors.get(addressKey(address));
      if (color && finish) this.draft.set(address, { ...finish, color }, true);
      else if (colorOnly) this.draft.set(address, this.recolor(this.draft.get(address), colorOnly), true);
      else this.draft.set(address, finish, true);
    }
    this.pulse = false;
    if (!this.conflict) this.error = '';
    this.change();
  }

  private set(section: PaintSection, finish?: SurfaceFinish, mode: FinishEditMode = 'replace'): void {
    if (!this.host.enabled() || this.host.failure()) return;
    this.rememberStyle(finish);
    if (section === this.common) return this.paintAll(finish, undefined, mode);
    // A common parameter edit must retain a newer color chosen for this part.
    const replacement = mode === 'replace' && this.commonFinish?.keepColors ? resolveFinish(finish)?.color : undefined;
    this.updatePeerColors([section.address, ...section.same, ...section.group ?? []], mode, replacement);
    const color = this.peerColors.get(addressKey(section.address));
    if (color && finish) finish = { ...finish, color };
    const mixed = this.baseline && this.related(section.address).some(peer =>
      !jsonValueEqual(findFinish(this.baseline!.space, peer) ?? null, finish ?? null));
    if (this.target?.openingType) this.overrides.add(section);
    this.draft?.set(section.address, finish, !!mixed || !!this.target?.openingType);
    this.pulse = false;
    if (!this.conflict) this.error = '';
    this.change();
  }

  private async commit(): Promise<void> {
    const edits = this.edits(), baseline = this.baseline;
    if (!edits.length || !baseline || this.saving || this.conflict || !this.host.enabled() || this.host.failure()) return;
    this.saving = true;
    this.host.changed();
    try {
      await this.host.save(baseline.scope, baseline.revision, edits);
      const next = this.pending?.action;
      this.pending = undefined;
      this.open();
      next?.();
    } catch (error) {
      this.conflict = (error as { code?: string })?.code === 'conflict';
      this.error = this.conflict ? '' : (error as { code?: string })?.code === 'finish_appearance_recovery'
        ? paintCopy(this.host.language()).recovery : error instanceof Error ? error.message : '';
    } finally {
      this.saving = false;
      this.change();
    }
  }

  private async reload(): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    try {
      await this.host.reload();
      this.pending = undefined;
      this.open();
    } catch (error) {
      this.error = error instanceof Error ? error.message : '';
    } finally {
      this.saving = false;
      this.host.changed();
    }
  }

  private setMaterial(section: PaintSection, material?: FinishMaterial, recent = false): void {
    const current = this.currentFinish(section);
    const key = section === this.common ? 'common' : addressKey(section.address);
    const cache = section === this.common ? this.sharedAlternates : this.alternates;
    if (current) cache.set(JSON.stringify([key, current.material]), current);
    if (material === 'image') {
      this.galleryPart = section;
      this.host.changed();
      return;
    }
    this.galleryPart = undefined;
    if (material) {
      this.recentMaterials = [material, ...this.recentMaterials.filter(key => key !== material)].slice(0, 6);
      try { localStorage.setItem('houseplan.paint.recent-materials', JSON.stringify(this.recentMaterials)); } catch {}
    }
    if (recent && material) {
      this.set(section, this.recentStyles.get(material) ?? defaultFinish(material), 'recent');
      return;
    }
    const former = material && cache.get(JSON.stringify([key, material]));
    this.set(section, former || (material ? defaultFinish(material, current?.color) : undefined));
  }

  private previewOf(material: BuiltInMaterial): HTMLCanvasElement {
    const found = this.previews.get(material);
    if (found) return found;
    const tile = drawFinishTile(document, resolveFinish(defaultFinish(material))!, undefined, 64);
    tile.className = 'hp-paint-swatch';
    tile.setAttribute('aria-hidden', 'true');
    this.previews.set(material, tile);
    this.samples.set(material, 'url(' + tile.toDataURL() + ')');
    void pendingScans.get(tile)?.then(()=>{
      this.samples.set(material, 'url(' + tile.toDataURL() + ')');
      this.host.changed();
    });
    return tile;
  }

  private commonSection(sections: readonly PaintSection[], text: Copy): TemplateResult {
    const { mixed, value } = this.sharedValue();
    const active = this.section === -1;
    return html`<section class="hp-prop-group" data-hp="paint-common">
      <button type="button" class="hp-prop-group-title hp-paint-section-title" aria-expanded=${active}
        @pointerenter=${() => this.previewSection(-1)} @pointerleave=${() => this.previewSection()}
        @focus=${() => this.previewSection(-1)} @blur=${() => this.previewSection()}
        @click=${() => this.toggleSection(-1)}>
        <span>${text.commonColor}</span>
        ${mixed ? html`<span class="hp-paint-section-value">${text.mixed}</span>`
          : value ? this.sectionValue(sections[0], text) : nothing}
      </button>
      ${active && this.common ? this.fields(this.common, text) : nothing}
    </section>`;
  }

  private color(label: string, value: string, update: (value: string) => void,
    palette: readonly string[] = FINISH_MATERIALS.paint.colors): TemplateResult {
    const text = paintCopy(this.host.language());
    const swatches = (colors: readonly string[]) => colors.map(color => html`<button type="button"
      class="hp-prop-choice hp-paint-color" aria-label=${color} data-hp-tooltip=${color.toUpperCase()}
      aria-pressed=${color.toLowerCase() === value.toLowerCase()} style=${styleMap({ backgroundColor: color })}
      @click=${() => { this.rememberColor(color); update(color); }}></button>`);
    return html`<hp-color-opacity .label=${label} .color=${value} .opacity=${1} .showOpacity=${false}
      @hp-color-opacity-change=${(event: CustomEvent<{ color: string }>) => update(event.detail.color)}
      @hp-color-opacity-commit=${(event: CustomEvent<{ color: string }>) => {
        this.rememberColor(event.detail.color);
        this.host.changed();
      }}></hp-color-opacity>
      <div class="hp-paint-colors" role="group" aria-label=${label}>${swatches(palette)}</div>
      <div class="hp-paint-caption">${text.recentColors}</div>
      <div class="hp-paint-colors" role="group" aria-label=${text.recentColors}>${this.recent.length ? swatches(this.recent) : '—'}</div>`;
  }

  private number(label: string, value: number, minimum: number, maximum: number, update: (value: number) => void,
    step = 1): TemplateResult {
    const match = /^(.*) \((.*)\)$/.exec(label);
    const title = match?.[1] ?? label, unit = match?.[2] ?? '';
    return html`<div class="hp-prop-field">
      <label>${title}</label>
      ${unitInput({ ariaLabel: title, unit, value: String(Number(value.toFixed(2))), min: minimum, max: maximum, step,
        onInput: () => undefined, onChange: (raw, input) => {
          if (raw && Number.isFinite(input.valueAsNumber)) update(Math.max(minimum, Math.min(maximum, input.valueAsNumber)));
        } })}
    </div>`;
  }

  private select<T extends string>(name: string, label: string, value: T, options: readonly T[], nameOf: (value: T) => string,
    onChange: (value: T) => void): TemplateResult {
    return html`<div class="hp-prop-field"><label for=${name}>${label}</label>${selectControl({
      name, value, options: options.map(item => ({ value: item, label: nameOf(item) })), onChange, ariaLabel: label,
    })}</div>`;
  }

  private fields(section: PaintSection, text: Copy): TemplateResult {
    const shared = section === this.common;
    const raw = this.currentFinish(section);
    const inherited = !raw && !(shared && this.sharedValue().mixed);
    const materialsHere = materialsFor(section.role).filter(material => !shared ||
      this.target?.sections.every(s => materialsFor(s.role).includes(material)));
    if (section.colorOnly) return html`
      ${this.color(text.color, raw?.color ?? section.colorOnly.original, color => this.set(section, { material: 'paint', color }))}
      <button type="button" class="btn ghost" @click=${() => this.set(section)}>
        ${paintAction(this.host.language(), 2)}
      </button>`;
    const finish = resolveFinish(raw);
    const image = finish?.image;
    const key = finish?.material;
    const count = this.host.units();
    const update = (patch: Partial<SurfaceFinish>, mode: FinishEditMode = 'adjust') =>
      this.set(section, { ...(finish ?? defaultFinish('paint')), ...patch }, mode);
    const dimensions = finishCellDimensions(finish) ?? [60, 60];
    const imageTile = !!image && (image.fit ?? 'tile') === 'tile';
    const axisKey = shared ? 'common' : addressKey(section.address);
    const ratio = imageTile ? this.imageRatios.get(axisKey) : undefined;
    const resizeCell = (axis: 0 | 1, value: number) => {
      const cm = value * count.factor;
      const limit = (dimension: number) => Math.max(1, Math.min(600, dimension));
      const size: [number, number] = [...dimensions];
      if (ratio === undefined) size[axis] = cm;
      else {
        const height = axis === 0 ? cm / ratio : cm;
        size[1] = Math.min(600, 600 / ratio, Math.max(1, 1 / ratio, height));
        size[0] = limit(size[1] * ratio);
      }
      update({ cell_cm: size });
    };
    const shift = finish?.offset_cm ?? [0, 0];
    const layout = finish?.layout ?? 'grid';
    const choices = key && key !== 'image' ? FINISH_MATERIALS[key] : undefined;
    const customImage = (id: string) => {
      const current = this.currentFinish(section);
      const source = current?.material === 'image' ? current : defaultFinish('image');
      this.galleryPart = undefined;
      if (current?.image?.asset_id !== id) this.imageRatios.delete(axisKey);
      const asset = this.host.images().find(item => item.id === id);
      const dimensions: [number, number] = [60, asset ? Math.max(1, Math.min(600, 60 * asset.height / asset.width)) : 60];
      this.set(section, { ...source, cell_cm: current?.image?.asset_id === id ? finishCellDimensions(current) ?? dimensions : dimensions,
        image: { asset_id: id, fit: source.image?.fit ?? 'tile' } });
    };
    return html`
      <div class="hp-paint-materials">
        <button type="button" class="hp-prop-choice hp-paint-material ${inherited ? 'active' : ''}" aria-pressed=${inherited}
          @click=${() => this.setMaterial(section)}>
          <span class="hp-paint-swatch" aria-hidden="true"><ha-icon icon="mdi:layers-outline"></ha-icon></span>
          <span>${section.address.kind === 'opening' || section.address.kind === 'wallCut' ? text.originalOpening : text.inherit}</span>
        </button>
        ${materialsHere.map(material => html`
          <button type="button" class="hp-prop-choice hp-paint-material ${key === material ? 'active' : ''}"
            aria-pressed=${key === material} data-hp-material=${material} @click=${() => this.setMaterial(section, material)}>
            ${material === 'image' ? html`<span class="hp-paint-swatch" aria-hidden="true"><ha-icon icon="mdi:image-outline"></ha-icon></span>`
              : this.previewOf(material)}
            <span>${text.materialNames[materials.indexOf(material)]}</span>
          </button>`)}
      </div>
      ${this.galleryPart === section ? html`
        <div class="hp-prop-fields">
          ${this.host.images().map(item => html`<button type="button" class="btn ghost" ?disabled=${!item.allowed}
            title=${item.allowed ? item.label : text.unsupportedImage} @click=${() => customImage(item.id)}>
            <img alt="" src=${item.url} width="50" height="34" loading="lazy"> ${item.label}</button>`)}
          ${this.error ? html`<p class="hp-prop-field wide hp-prop-error" role="alert">${this.error}</p>` : nothing}
          <label class="hp-prop-field wide">${text.upload}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"  @change=${async (event: Event) => {
            const file = (event.target as HTMLInputElement).files?.[0];
            if (!file) return;
            try {
              const id = await this.host.upload(file);
              if (this.galleryPart === section) customImage(id);
            } catch (error) {
              this.error = error instanceof Error ? error.message : text.unsupportedImage;
              this.host.changed();
            }
          }}></label>
        </div>` : nothing}
      ${raw && !finish ? html`<p role="status">${text.unknownMaterial}</p>` : nothing}
      ${!image || image.fit === 'contain' ? html`
        ${this.color(image ? text.marginColor : text.color, finish?.color ?? (shared ? this.commonColor : undefined) ?? this.surfaceColor(section.address),
          color => shared && (!this.commonFinish || !raw) ? this.paintAll(undefined, color) : update({ color }, 'replace'), choices?.colors)}
      ` : nothing}
      ${this.recentMaterials.length ? html`<div class="hp-paint-caption">${text.recentMaterials}</div>
        <div class="hp-paint-colors" role="group" aria-label=${text.recentMaterials}>
          ${this.recentMaterials.filter(material => materialsHere.includes(material)).map(material => html`<button type="button" class="hp-prop-choice hp-paint-color hp-paint-sample"
            aria-label=${text.materialNames[materials.indexOf(material)]} data-hp-tooltip=${text.materialNames[materials.indexOf(material)]}
            aria-pressed=${key === material} style=${styleMap({ backgroundImage: this.samples.get(material) })}
            @click=${() => this.setMaterial(section, material, true)}></button>`)}
        </div>` : nothing}
      ${image && !this.host.images().some(item => item.id === image.asset_id) ? html`<p>${text.missing}</p>` : nothing}
      <div class="hp-prop-fields">
        ${choices && choices.variants.length > 1 ? this.select('paint-pattern', key === 'brick' ? text.texture : text.pattern,
          (finish?.variant as (typeof choices.variants)[number]) ?? choices.variants[0], choices.variants,
          item => variantName(this.host.language(), item), variant => {
            if (key === 'tile') {
              if (variant !== finish?.variant) update({variant, ...(variant === 'hexagon' ? {} : tilePattern(variant))});
              return;
            }
            const colors:Record<string,string>={standard:'#ad5641',facing:'#be704f',handmade:'#be7953',aged:'#a16c54',smoked:'#564540'};
            const preset=key==='brick' && Object.values(colors).includes(finish?.color??'');
            update(preset ? {variant,color:colors[variant]} : {variant});
          }) : nothing}
        ${finish && canSetGloss(finish) ? this.select('paint-gloss', text.gloss, finish.gloss ?? 'matte', ['matte', 'satin', 'gloss'] as const,
          value => value === 'gloss' ? text.shiny : text[value], gloss => update({ gloss })) : nothing}
        ${image && ['wall', 'floor', 'leaf', 'top'].includes(section.role) ? this.select('paint-fit', text.fit, image.fit ?? 'tile',
          ['cover', 'contain', 'stretch', 'tile'] as const, value => text[value], fit => update({ image: { ...image, fit } })) : nothing}
        ${finish && key !== 'paint' && (!image || imageTile || section.role === 'floor')
          ? this.number(text.angle + ' (°)', finish.angle ?? 0, 0, 359, angle => update({ angle })) : nothing}
        ${finish && key !== 'paint' && (!image || imageTile) ? html`
          ${this.number(text.offsetX + ' (' + count.label + ')', shift[0] / count.factor,
            -2400 / count.factor, 2400 / count.factor, value => update({ offset_cm: [value * count.factor, shift[1]] }), .1)}
          ${this.number(text.offsetY + ' (' + count.label + ')', shift[1] / count.factor,
            -2400 / count.factor, 2400 / count.factor, value => update({ offset_cm: [shift[0], value * count.factor] }), .1)}
          ${key === 'brick' ? nothing : key === 'tile' || key === 'image' ? html`
            ${this.number(text.width + ' (' + count.label + ')', dimensions[0] / count.factor,
              1 / count.factor, 600 / count.factor, value => resizeCell(0, value), .1)}
            ${imageTile ? html`<div class="hp-prop-field">${toggleRow({
              title: text.lockRatio, icon: 'mdi:link', checked: ratio !== undefined, compact: true,
              onChange: checked => {
                if (checked) this.imageRatios.set(axisKey, dimensions[0] / dimensions[1]);
                else this.imageRatios.delete(axisKey);
                this.host.changed();
              },
            })}</div>` : nothing}
            ${finish.variant !== 'hexagon' ? this.number(text.height + ' (' + count.label + ')', dimensions[1] / count.factor,
              1 / count.factor, 600 / count.factor, value => resizeCell(1, value), .1) : nothing}
          ` : this.number(text.scale + ' (%)', (finish.scale ?? 1) * 100, 25, 400, value => update({ scale: value / 100 }))}
          ${key === 'tile' ? html`<div class="hp-prop-field wide">${TILE_SIZES.map(size =>
            html`<button type="button" class="btn ghost" @click=${() => update({ cell_cm: [...size] })}>${size
              .map(cm => Number((cm / count.factor).toFixed(2))).join(' × ')}</button>`)}</div>` : nothing}
          ${key === 'tile' || imageTile ? this.select('paint-layout', text.layout, layout, ['grid', 'half'] as const,
            value => text[value], layout => update({ layout })) : nothing}
          ${key === 'tile' || key === 'brick' || imageTile ? html`
            ${this.number(text.joint, finish.joint?.mm ?? (imageTile ? 0 : 2), 0, 50, mm => update({ joint: { ...finish.joint, mm } }), .1)}
            ${this.color(text.jointColor, finish.joint?.color ?? '#d0d0cc', color => update({ joint: { ...finish.joint, color } }))}`
            : nothing}
        ` : nothing}
      </div>`;
  }

  private groupReplacements(edits: readonly FinishChange[]): number {
    const target = this.target;
    if (!this.group || !target) return 0;
    const direct = new Set(target.sections.flatMap(section => [section.address, ...section.same]).map(addressKey));
    const groups = new Set<string>();
    const graph = this.baseline?.space.plan_graph;
    for (const { before, address } of edits) {
      if (!before || direct.has(addressKey(address))) continue;
      if (address.kind === 'opening') groups.add(address.id);
      if (address.kind === 'wall' && graph && (address.face === 'left' || address.face === 'right')) {
        const run = straightWall(graph, { edge: address.edge, side: address.face });
        groups.add(JSON.stringify(run.map(row => [row.edge.kind, row.edge.id, row.side].join(':')).sort()));
      }
    }
    return groups.size;
  }

  private sectionLabel(section: PaintSection, text: Copy): string | undefined {
    const language = this.host.language();
    if (section.colorOnly) return propertiesT(language as ReturnType<typeof langOf>, section.colorOnly.label);
    if (section.roomName !== undefined) return openingSideName(language, section.roomName);
    return section.label && text[section.label];
  }

  private sectionValue(section: PaintSection, text: Copy): TemplateResult {
    const raw = this.draft?.get(section.address);
    const finish = resolveFinish(raw);
    const color = finish?.color ?? section.colorOnly?.original;
    const label = section.colorOnly ? color
      : finish ? text.materialNames[materials.indexOf(finish.material)] : raw ? text.unknownMaterial : section.address.kind === 'opening' || section.address.kind === 'wallCut' ? text.originalOpening : text.inherit;
    return html`<span class="hp-paint-section-value">
      ${color ? html`<span class="hp-paint-section-chip" style=${styleMap({ backgroundColor: color })} aria-hidden="true"></span>` : nothing}
      ${label}
    </span>`;
  }

  private openingGroupSummary(edits: readonly FinishChange[], text: Copy): string | undefined {
    const target = this.target;
    if (!this.group || target?.selection.kind !== 'opening') return;
    const changed = new Set(edits.map(edit => addressKey(edit.address)));
    const peers = new Set<string>();
    const labels = target.sections.flatMap(section => {
      const modified = (section.group ?? []).flatMap(address =>
        address.kind === 'opening' && changed.has(addressKey(address)) ? [address.id] : []);
      for (const id of modified) peers.add(id);
      const label = this.sectionLabel(section, text);
      return modified.length && label ? [label] : [];
    });
    for (const address of target.extraLeaves ?? []) {
      if (address.kind !== 'opening' || !changed.has(addressKey(address))) continue;
      peers.add(address.id);
      if (!labels.includes(text[address.part])) labels.push(text[address.part]);
    }
    return peers.size ? openingGroupText(this.host.language(), peers.size, labels) : undefined;
  }

  surfaceDialog(hass: unknown): TemplateResult | undefined {
    const pending = this.pending;
    if (!pending?.modal) return;
    const text = paintCopy(this.host.language());
    const stay = () => { if (this.pending === pending) this.stay(); };
    return html`<hp-dialog class="ui-dialog danger-confirm-dialog discard-confirm-dialog" data-kind="confirm"
      data-paint-unsaved form-shell settings-layout compact wide .alert=${true}
      .hass=${hass} .title=${text.unsaved} .describedBy=${'paint-unsaved-description'}
      icon="mdi:alert-outline" dismiss-on-scrim @hp-close=${stay}>
      <div id="paint-unsaved-description" class="body danger-confirm-body">
        <p>${text.leave}</p>
        ${this.conflict ? html`<p role="alert">${text.conflict}</p>`
          : this.error ? html`<p role="alert">${text.error} ${this.error}</p>` : nothing}
      </div>
      <div class="row dialog-action-footer danger-confirm-footer hpf-footer" slot="footer">
        <span class="dialog-action-group dialog-action-danger">
          <button type="button" class="btn danger" data-hp="paint-discard" ?disabled=${this.saving}
            @click=${() => { if (this.pending === pending) this.discardAndContinue(); }}>${text.discard}</button>
        </span>
        <span class="dialog-action-group dialog-action-commit">
          <button type="button" class="btn ghost" autofocus data-hp="dialog-cancel" ?disabled=${this.saving}
            @click=${stay}>${text.stay}</button>
          ${this.conflict ? html`<button type="button" class="btn ghost" ?disabled=${this.saving}
            @click=${() => { if (this.pending === pending) void this.reload(); }}>${text.reload}</button>` : nothing}
          <button type="button" class="btn on" data-hp="dialog-confirm" ?disabled=${this.saving || this.conflict}
            @click=${() => { if (this.pending === pending) void this.commit(); }}>
            <ha-icon icon="mdi:check"></ha-icon>${text.save}
          </button>
        </span>
      </div>
    </hp-dialog>`;
  }

  render(compact: boolean): TemplateResult {
    const text = paintCopy(this.host.language());
    const sections = this.target?.sections ?? [];
    const inaccessible = !this.host.enabled() || this.host.failure();
    const hasDraft = this.dirty;
    const history = this.host.history();
    const edits = this.edits();
    const replacements = this.groupReplacements(edits);
    const openingSummary = this.openingGroupSummary(edits, text);
    const title = this.target?.title ?? (this.target ? text[this.target.selection.kind] : propertiesT(this.host.language(), 'empty'));
    const undo = history.undo || paintAction(this.host.language(), 0);
    const redo = history.redo || paintAction(this.host.language(), 1);
    const titleContext = this.target?.roomName === null ? text.outside : this.target?.roomName;
    const showFooter = !inaccessible && (hasDraft || !!this.target?.groupLabel);
    return html`<aside class="hp-properties" data-hp="paint-panel" ?data-compact=${compact} aria-label=${text.title}>
      ${propertiesHeader(title, titleContext, compact, html`
        <button type="button" class="hp-prop-action" aria-label=${undo} data-hp-tooltip=${undo} ?disabled=${!history.undo || this.saving}
          @click=${() => this.stepHistory('undo')}><ha-icon icon="mdi:undo-variant"></ha-icon></button>
        <button type="button" class="hp-prop-action" aria-label=${redo} data-hp-tooltip=${redo} ?disabled=${!history.redo || this.saving}
          @click=${() => this.stepHistory('redo')}><ha-icon icon="mdi:redo-variant"></ha-icon></button>
        <button type="button" class="hp-prop-action" data-action="properties-close" aria-label=${text.close} data-hp-tooltip=${text.close}
          @click=${() => this.beforeLeave(() => this.host.close())}><ha-icon icon="mdi:close"></ha-icon></button>
      `)}
      <div class="hp-prop-scroll" ?data-empty=${!this.target || !!inaccessible} ?inert=${this.saving}>
        ${inaccessible ? html`<p class="hp-prop-group" role="status">${this.host.recovering() ? text.recovery : this.host.enabled() ? text.unavailable + ' ' + this.host.failure() : text.incompatible}</p>`
          : !this.target ? html`${propertiesHint(text.help)}${emptySketch('paint')}`
          : !sections.length ? html`${propertiesHint(text.unpaintable)}`
          : html`${this.target.openingType ? this.commonSection(sections, text) : nothing}
          ${sections.map((section, index) => {
            const label = this.sectionLabel(section, text);
            const active = !label || index === this.section;
            const mixed = this.baseline && section.same.some(address =>
              !jsonValueEqual(findFinish(this.baseline!.space, address) ?? null, findFinish(this.baseline!.space, section.address) ?? null));
            return html`<section class="hp-prop-group">
              ${label ? html`<button type="button" class="hp-prop-group-title hp-paint-section-title" aria-expanded=${active}
                @pointerenter=${() => this.previewSection(index)} @pointerleave=${() => this.previewSection()}
                @focus=${() => this.previewSection(index)} @blur=${() => this.previewSection()}
                @click=${() => this.toggleSection(index)}>
                <span>${label}</span>${this.sectionValue(section, text)}</button>` : nothing}
              ${mixed && active ? html`<p>${text.mixed}</p>` : nothing}
              ${active ? this.fields(section, text) : nothing}
            </section>`;
          })}`}
      </div>
      ${showFooter ? html`<footer class="hp-prop-foot">
        ${this.target?.groupLabel ? html`<label><input type="checkbox" .checked=${this.group}
          @change=${(event: Event) => { this.group = (event.target as HTMLInputElement).checked; if (this.group) this.groupFlash++; this.pulse = false; this.change(); }}>
          ${text[this.target.groupLabel]}</label>${this.group && replacements ? html`<p>${replacementText(this.host.language(), replacements, this.target.selection.kind === 'opening' ? 'opening' : 'wall')}</p>` : nothing}` : nothing}
        ${openingSummary ? html`<p role="status">${openingSummary}</p>` : nothing}
        ${this.pending ? html`<p role="status">${text.leave}</p>` : nothing}
        ${this.conflict ? html`<p role="alert">${text.conflict}</p>
          <button type="button" class="btn ghost" @click=${() => void this.reload()}>${text.reload}</button>
          ${this.keepingConflict ? nothing : html`<button type="button" class="btn ghost"
            @click=${() => { this.keepingConflict = true; this.host.changed(); }}>${text.stay}</button>`}`
          : this.error ? html`<p role="alert">${text.error} ${this.error}</p>` : nothing}
        <button type="button" class="btn on" ?disabled=${!edits.length || this.saving || this.conflict} @click=${() => void this.commit()}>${text.save}</button>
        ${this.pending ? html`<button type="button" class="btn ghost" ?disabled=${this.saving}
          @click=${() => this.discardAndContinue()}>${text.discard}</button>
          <button type="button" class="btn ghost" ?disabled=${this.saving} @click=${() => this.stay()}>${text.stay}</button>`
          : html`<button type="button" class="btn ghost" ?disabled=${this.saving} @click=${() => this.abandon()}>${text.cancel}</button>`}
      </footer>` : nothing}
    </aside>`;
  }
}
