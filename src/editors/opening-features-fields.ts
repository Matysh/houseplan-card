/** UI-059 using the shared form controls, with no persistence or global lab state. */
import { html, svg, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { isSectionWidth, windowLeafLayout, WINDOW_SECTION_EPSILON_CM } from '../window-leaf-layout';
import { selectControl } from '../settings-select-control';
import type { HpDialog } from '../hp-dialog';
import { helpLabel, unitInput } from './form-kit';
import { draftWindowFeatures, openingWidthFieldValue, type OpeningDialogDraft } from '../opening-dialog-model';
import { openingSlideDirection, resolveOpeningPosition, WINDOW_SECTIONS_API, type OpeningStateReader } from '../opening-features';
import type { MotionOpeningFeatures, OpeningLeaf, OpeningManualPosition } from '../types';

// Transient drag paint belongs to the mounted dialog, never to the saved draft.
type LeafDrag = {
  id: string; slot: number | null; dispose?: () => void;
  pointer?: { id: number; x: number; y: number; owner: HTMLElement };
};
const leafDrags = new WeakMap<HTMLElement, LeafDrag>();
const leafDragHost = (event: Event) => (event.currentTarget as Element).closest<HTMLElement>('.opening-leaf-list-section')!;
function beginLeafDrag(host: HTMLElement, drag: LeafDrag): void {
  endLeafDrag(host);
  // The dialog captures Escape before slotted controls see it. Use its normal
  // overlay stack so the gesture (not the unsaved opening) owns that key.
  drag.dispose = host.closest<HpDialog>('hp-dialog')?.registerOverlay({ owner: host,
    close: () => endLeafDrag(host) });
  leafDrags.set(host, drag);
}
function paintLeafDrop(host: HTMLElement, slot: number | null): void {
  const drag = leafDrags.get(host);
  const rows = [...host.querySelectorAll<HTMLElement>('.opening-leaf-row')];
  const source = rows.findIndex(row => row.dataset.sectionId === drag?.id);
  if (slot === source || slot === source + 1) slot = null;
  if (drag) drag.slot = slot;
  rows.forEach((row, i) => {
    row.classList.toggle('leaf-drag-source', !!drag && i === source);
    row.classList.toggle('leaf-drop-before', slot === i);
    row.classList.toggle('leaf-drop-after', slot === rows.length && i === rows.length - 1);
  });
  const drawing = host.querySelector<HTMLElement>('.opening-section-drawing')!;
  const targets = [...drawing.querySelectorAll<HTMLElement>('.opening-preview-drag')];
  drawing.querySelectorAll('[data-preview-leaf]').forEach((group, i) => group.classList.toggle('leaf-drag-source', !!drag && i === source));
  const marker = drawing.querySelector<HTMLElement>('.opening-preview-insertion')!;
  marker.hidden = slot === null;
  if (slot !== null) {
    const target = targets[Math.min(slot, targets.length - 1)];
    marker.style.left = `${target.offsetLeft + (slot === targets.length ? target.offsetWidth : 0)}px`;
  }
}
function startLeafDrag(event: DragEvent, id: string, disabled: boolean): void {
  const host = leafDragHost(event);
  if (disabled || host.querySelectorAll('.opening-leaf-row').length < 2) { event.preventDefault(); return; }
  beginLeafDrag(host, { id, slot: null });
  event.dataTransfer?.setData('text/plain', id);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  paintLeafDrop(host, null);
}
function leafDropSlot(host: HTMLElement, x: number, y: number): number | null {
  const drawing = host.querySelector<HTMLElement>('.opening-section-drawing')!;
  const list = host.querySelector<HTMLElement>('.opening-leaf-list')!;
  const contains = (element: HTMLElement) => {
    const r = element.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  const horizontal = contains(drawing), vertical = contains(list);
  if (!horizontal && !vertical) return null;
  const targets = [...(horizontal ? drawing.querySelectorAll<HTMLElement>('.opening-preview-drag') : list.querySelectorAll<HTMLElement>('.opening-leaf-row'))];
  const slot = targets.findIndex(element => {
    const r = element.getBoundingClientRect();
    return horizontal ? x < (r.left + r.right) / 2 : y < (r.top + r.bottom) / 2;
  });
  return slot < 0 ? targets.length : slot;
}
function overLeafDrag(event: DragEvent): void {
  const host = leafDragHost(event);
  if (!leafDrags.has(host)) return;
  const slot = leafDropSlot(host, event.clientX, event.clientY);
  paintLeafDrop(host, slot);
  if (slot === null) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
}
function endLeafDrag(host: HTMLElement): LeafDrag | undefined {
  const drag = leafDrags.get(host);
  if (!drag) return;
  leafDrags.delete(host);
  drag.dispose?.();
  paintLeafDrop(host, null);
  const pointer = drag.pointer;
  if (pointer?.owner.hasPointerCapture(pointer.id)) pointer.owner.releasePointerCapture(pointer.id);
  return drag;
}
function startLeafPointer(event: PointerEvent, id: string): void {
  if (event.pointerType === 'mouse') return; // Keep native mouse drag feedback.
  const host = leafDragHost(event);
  if (!event.isPrimary) { endLeafDrag(host); return; }
  if (event.button !== 0 || host.querySelectorAll('.opening-leaf-row').length < 2) return;
  const owner = event.currentTarget as HTMLElement;
  try { owner.setPointerCapture(event.pointerId); } catch { return; }
  event.preventDefault();
  beginLeafDrag(host, { id, slot: null, pointer: { id: event.pointerId, x: event.clientX, y: event.clientY, owner } });
}
function updateLeafPointer(event: PointerEvent): void {
  const host = leafDragHost(event);
  const pointer = leafDrags.get(host)?.pointer;
  if (pointer?.id !== event.pointerId) return;
  const moved = Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) >= 4;
  paintLeafDrop(host, moved ? leafDropSlot(host, event.clientX, event.clientY) : null);
}

export interface OpeningFeatureFieldOptions {
  sensors?: boolean;
  part?: 'all' | 'mechanism' | 'position';
  draft: OpeningDialogDraft;
  setDraft(value: OpeningDialogDraft): void;
  t(key: string, params?: Record<string, string | number>): string;
  read: OpeningStateReader;
  contacts: readonly { value: string; label: string }[];
  shadeContacts: readonly { value: string; label: string }[];
  directionOptions: readonly { value: 'negative' | 'positive'; label: string }[];
  sourceName(entity: string): string;
  bool(value: boolean, change: (value: boolean) => void, disabled: boolean, field: string): TemplateResult;
  preview?: TemplateResult;
  sillCm?: number;
  heightCm?: number;
  disabled: boolean;
  writer: number | null;
  locale: string;
  confirmRemove(leaf: OpeningLeaf, index: number): Promise<boolean>;
}

export function openingFeatureFields(o: OpeningFeatureFieldOptions): TemplateResult {
  const { draft: d, t } = o;
  const sectionsEnabled = o.writer === WINDOW_SECTIONS_API;
  const version = d.openingFeatures?.version;
  if (version !== undefined && version !== 1 && (version !== 2 || !sectionsEnabled)) {
    return html`<div class="rhint" role="status">${t('opening.features.unavailable')}</div>`;
  }
  const help = (key: string) => html`<hp-help .ariaLabel=${t(`opening.features.${key}`)} .text=${t(`opening.features.help_${key}`)}></hp-help>`;
  const caption = (key: string) => helpLabel(t(`opening.features.${key}`), help(key));
  const label = (key: string) => html`<label>${caption(key)}</label>`;
  const positionLabel = (amount: number | null) => t(`opening.features.${amount === null ? 'unknown'
    : amount === 0 ? 'closed' : amount === 1 ? 'open' : 'partial'}`);
  const shadeStatus = (leaf: OpeningLeaf) => {
    const amount = resolveOpeningPosition(leaf.shade || {}, 'open', o.read).amount;
    return { icon: amount === null ? 'mdi:help-circle-outline' : amount === 0 ? 'mdi:weather-sunny-off' : 'mdi:weather-sunny',
      text: t(`opening.features.${amount === null ? 'shade_unknown' : amount === 0 ? 'light_blocked' : 'light_passes'}`) };
  };
  const manualField = (config: { manual?: OpeningManualPosition; contact?: string | null; invert?: boolean },
    fallback: OpeningManualPosition, field: string, change: (value: OpeningManualPosition) => void) => {
    const state = resolveOpeningPosition(config, fallback, o.read);
    const value = state.amount === null ? 'unknown' : state.amount === 0 ? 'closed' : state.amount === 1 ? 'open' : 'partial';
    const options = ['open', 'closed', ...(value === 'unknown' || value === 'partial' ? [value] : [])]
      .map(item => ({ value: item, label: t(`opening.features.${item}`) }));
    const key = field === 'opening-leaf-position' ? 'leaf_position' : field === 'opening-shade-position' ? 'shade_position' : 'position';
    return html`<div class="opening-leaf-field">${label(key)}${selectControl({ name: field, value, options,
      disabled: o.disabled || !!config.contact, onChange: next => change(next as OpeningManualPosition) })}
      </div>
      ${config.contact ? html`<div class="rhint">${t('opening.features.source_reason', {
        source: o.sourceName(config.contact), state: positionLabel(state.amount),
      })}</div>` : nothing}`;
  };
  if (d.type === 'door' || d.type === 'gate') {
    const stored = d.openingFeatures;
    const features: MotionOpeningFeatures = { version: 1, ...(stored && !('leaves' in stored) ? stored : {}) };
    const change = (patch: Partial<MotionOpeningFeatures>) => {
      const next = { ...features, ...patch };
      if (next.mechanism !== 'slide' && next.slide_direction === 'up') delete next.slide_direction;
      o.setDraft({ ...d, openingFeatures: next, featuresTouched: true });
    };
    if (o.part === 'position') return html`${manualField({ contact:d.contact, invert:d.invert, manual:features.manual },
      'open', 'opening-position', manual=>change({manual}))}`;
    return html`${label('mechanism')}${selectControl({ name: 'opening-mechanism', value: features.mechanism || 'swing',
      options: ['swing', 'slide'].map(value => ({ value, label: t(`opening.features.${value}`) })),
      disabled: o.disabled, onChange: mechanism => change({ mechanism: mechanism as 'swing' | 'slide' }) })}
      ${features.mechanism === 'slide' ? html`${label('slide_direction')}${selectControl({
        name: 'opening-slide-direction', value: openingSlideDirection(features),
        options: (d.type === 'gate' ? ['start', 'end', 'up'] : ['start', 'end'])
          .map(value => ({ value, label: t(`opening.features.${value}`) })),
        disabled: o.disabled, onChange: direction => change({ slide_direction: direction as MotionOpeningFeatures['slide_direction'] }),
      })}` : nothing}
      ${o.part === 'mechanism' ? nothing : manualField({ contact: d.contact, invert: d.invert, manual: features.manual }, 'open', 'opening-position', manual => change({ manual }))}`;
  }
  if (d.type !== 'window') return html``;
  const features = draftWindowFeatures(d), edit = d.editingLeaf;
  const publish = () => o.setDraft({ ...d, openingFeatures: features, featuresTouched: true });
  const layout = windowLeafLayout(features.leaves,d.lengthCm);
  const number = (n: number) => n.toLocaleString(o.locale, { maximumFractionDigits: 1 });
  const nonzero = (n: number) => n < .05 ? `< ${number(.1)}` : number(n);
  const error = layout.deficit > WINDOW_SECTION_EPSILON_CM ? t('opening.features.width_deficit',{value:nonzero(layout.deficit)})
    : layout.remainder > WINDOW_SECTION_EPSILON_CM ? t('opening.features.width_remainder',{value:nonzero(layout.remainder)})
    : layout.fixedInvalid ? t('opening.features.width_minimum') : '';
  const move = (id:string, before:number) => {
    const from = features.leaves.findIndex(leaf=>leaf.id===id);
    if(o.disabled || from<0 || before<0 || before>=features.leaves.length || from===before) return;
    const [leaf]=features.leaves.splice(from,1); features.leaves.splice(before,0,leaf); publish();
  };
  const completeDrag = (drag: LeafDrag | undefined) => {
    if (drag?.slot == null) return;
    const from = features.leaves.findIndex(leaf => leaf.id === drag.id);
    move(drag.id, drag.slot - (from < drag.slot ? 1 : 0));
  };
  const sectionName=(leaf:OpeningLeaf)=>t(leaf.door?'opening.features.section_door':'opening.features.section_window');
  const fullHeight=(o.sillCm ?? 53.2)+(o.heightCm ?? 86.8);
  const topDiagram=html`<figure class="opening-section-preview"><div class="opening-section-drawing">
    <svg viewBox="0 0 400 124" role="img" aria-label=${t('opening.features.section_preview')}>
      ${features.leaves.map((leaf,i)=>{
        const box=layout.sections[i], x=4+box.start*392, w=(box.end-box.start)*392;
        const h=leaf.door?92:92*(o.heightCm ?? 86.8)/fullHeight;
        return svg`<g data-preview-leaf=${leaf.id}><rect x=${x+1} y="4" width=${Math.max(1,w-2)} height=${h} rx="1"
          fill=${leaf.door&&leaf.opaque?'var(--secondary-text-color)':'#7fc5e1'} fill-opacity=".24" stroke="var(--secondary-text-color)" stroke-width="1.5"></rect>
          ${leaf.hinge==='fixed'?nothing:svg`<path d=${leaf.hinge==='top'?`M ${x+4} 7 L ${x+w/2} ${h} L ${x+w-4} 7`:
            leaf.hinge==='end'?`M ${x+w-4} 7 L ${x+4} ${h/2+4} L ${x+w-4} ${h}`:`M ${x+4} 7 L ${x+w-4} ${h/2+4} L ${x+4} ${h}`}
            fill="none" stroke="var(--secondary-text-color)" stroke-width="1" opacity=".55"></path>`}
          <text x=${x+w/2} y="114" text-anchor="middle" fill="var(--primary-text-color)" font-size="12">${number(box.widthCm)} ${t('wallthick.unit_cm')}</text>
        </g>`;
      })}
      <line x1="2" y1="98" x2="398" y2="98" stroke="var(--divider-color)"></line>
    </svg>${repeat(features.leaves, leaf => leaf.id, (leaf,index)=>html`<button type="button" class="opening-preview-drag"
      style=${`left:${1+layout.sections[index].start*98}%;width:${(layout.sections[index].end-layout.sections[index].start)*98}%`}
      draggable=${!o.disabled && features.leaves.length>1} ?disabled=${o.disabled || features.leaves.length<2}
      aria-label=${t('opening.features.reorder',{number:index+1})} data-hp-tooltip=${t('opening.features.reorder_preview_hint')}
      @dragstart=${(event:DragEvent)=>startLeafDrag(event,leaf.id,o.disabled)}
      @pointerdown=${(event:PointerEvent)=>startLeafPointer(event,leaf.id)}
      @keydown=${(event:KeyboardEvent)=>{if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();move(leaf.id,index+(event.key==='ArrowLeft'?-1:1));}}}></button>`)}
      <span class="opening-preview-insertion" hidden aria-hidden="true"></span>
    </div><figcaption>${t('opening.features.total_width',{value:number(d.lengthCm)})}</figcaption></figure>`;
  if (!edit) return html`
    ${label('direction')}${selectControl({ name: 'opening-window-side', value: features.side,
      options: [...o.directionOptions], disabled: o.disabled,
      onChange: side => { features.side = side; publish(); } })}
    <section class="opening-leaf-list-section" @dragenter=${overLeafDrag} @dragover=${overLeafDrag}
      @dragend=${(event: DragEvent) => endLeafDrag(leafDragHost(event))} @dragleave=${overLeafDrag}
      @pointermove=${updateLeafPointer}
      @pointerup=${(event:PointerEvent) => {
        const host = leafDragHost(event);
        if (leafDrags.get(host)?.pointer?.id !== event.pointerId) return;
        updateLeafPointer(event);
        completeDrag(endLeafDrag(host));
      }}
      @pointercancel=${(event:PointerEvent) => {
        const host = leafDragHost(event);
        if (leafDrags.get(host)?.pointer?.id === event.pointerId) endLeafDrag(host);
      }}
      @lostpointercapture=${(event:PointerEvent) => {
        const host = leafDragHost(event);
        if (leafDrags.get(host)?.pointer?.id === event.pointerId) endLeafDrag(host);
      }}
      @drop=${(event:DragEvent)=>{
        // Resolve the release point too: crossing nested controls may emit a
        // dragleave after their last dragover, without leaving this section.
        overLeafDrag(event);
        event.preventDefault();
        completeDrag(endLeafDrag(leafDragHost(event)));
      }}>${topDiagram}
      <div class="opening-leaf-heading"><strong>${t('opening.features.leaves')}</strong>
        <span class="hpf-action-help"><button type="button" class="btn ghost hpf-action-icon"
          data-hp="action" data-action="opening-leaf-add" aria-label=${t('opening.features.add')}
          ?disabled=${o.disabled || features.leaves.length >= 4} @click=${() => {
            // HA is also served on LAN HTTP, where randomUUID is unavailable.
            const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
            features.leaves.push({ id: `leaf-${id}`, hinge: 'start', manual: 'closed' }); publish();
          }}><ha-icon icon="mdi:plus"></ha-icon></button>
          <hp-help .ariaLabel=${t('opening.features.add')} .text=${t('opening.features.help_leaves')}></hp-help></span>
      </div>
      ${error?html`<div class="rhint opening-width-error" role="alert">${error}</div>`:nothing}
      ${features.leaves.some(leaf=>leaf.width_cm!==undefined)?html`<button type="button" class="btn ghost opening-auto-reset"
        ?disabled=${o.disabled} @click=${()=>{features.leaves.forEach(leaf=>delete leaf.width_cm);publish();}}>${t('opening.features.all_auto')}</button>`:nothing}
      <div class="opening-leaf-list">${repeat(features.leaves, leaf => leaf.id, (leaf, index) => {
        const state = leaf.hinge === 'fixed' ? null : resolveOpeningPosition(leaf, 'closed', o.read);
        return html`<div class="opening-leaf-row" data-section-id=${leaf.id}>
          <button type="button" class="btn ghost hpf-action-icon opening-leaf-drag" draggable=${!o.disabled}
            aria-label=${t('opening.features.reorder',{number:index+1})} data-hp-tooltip=${t('opening.features.reorder_hint')}
            ?disabled=${o.disabled || features.leaves.length<2} @dragstart=${(event:DragEvent)=>startLeafDrag(event,leaf.id,o.disabled)}
            @pointerdown=${(event:PointerEvent)=>startLeafPointer(event,leaf.id)}
            @keydown=${(event:KeyboardEvent)=>{if(['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();move(leaf.id,index+(event.key==='ArrowUp'?-1:1));}}}>
            <ha-icon icon="mdi:drag-vertical"></ha-icon></button>
          <button type="button" class="btn ghost hpf-action-option opening-leaf-open" data-hp="action"
            data-action="opening-leaf-edit" data-leaf-id=${leaf.id} ?disabled=${o.disabled}
            @click=${() => o.setDraft({ ...d, editingLeaf: { id: leaf.id, value: structuredClone(leaf), dirty: false } })}>
            <ha-icon icon=${leaf.door ? 'mdi:door' : 'mdi:window-closed-variant'}></ha-icon>
            <span class="opening-leaf-copy"><strong>${t('opening.features.leaf', { number: index + 1 })}</strong>
              <small>${sectionName(leaf)} · ${t(`opening.features.hinge_${leaf.hinge}`)}</small>
              <small>${number(layout.sections[index].widthCm)} ${t('wallthick.unit_cm')} · ${t(leaf.width_cm===undefined?'opening.features.width_auto':'opening.features.width_fixed')}
                ${state ? html` · ${positionLabel(state.amount)}` : nothing}</small></span>
            ${leaf.shade?.enabled ? html`<ha-icon icon=${shadeStatus(leaf).icon}
              data-hp-tooltip=${shadeStatus(leaf).text} aria-label=${shadeStatus(leaf).text}></ha-icon>` : nothing}
            <ha-icon icon="mdi:chevron-right"></ha-icon>
          </button>
          <span class="hpf-action-help"><button type="button" class="btn ghost hpf-action-icon" data-hp="action"
            data-action="opening-leaf-remove" data-leaf-id=${leaf.id} aria-label=${t('opening.features.remove')}
            ?disabled=${o.disabled || features.leaves.length <= 1} @click=${async () => {
              if (await o.confirmRemove(leaf, index)) { features.leaves.splice(index, 1); publish(); }
            }}><ha-icon icon="mdi:minus"></ha-icon></button>
            <hp-help .ariaLabel=${t('opening.features.remove')} .text=${t('opening.features.help_leaves')}></hp-help></span>
        </div>`;
      })}</div>
      ${features.leaves.length === 4 ? html`<p class="rhint opening-leaf-limit">${t('opening.features.limit')}</p>` : nothing}
    </section>`;
  const leaf = edit.value;
  const fixed = leaf.hinge === 'fixed';
  const change = (patch: Partial<OpeningLeaf>, widthBadInput = edit.widthBadInput) => {
    const value={...leaf,...patch};
    if(value.door && value.hinge!=='start' && value.hinge!=='end') value.hinge='start';
    if (!value.door) { delete value.door; delete value.opaque; }
    if (!value.opaque) delete value.opaque;
    if(value.width_cm===undefined) delete value.width_cm;
    o.setDraft({...d,editingLeaf:{...edit,value,dirty:true,widthBadInput}});
  };
  const sectionIndex = features.leaves.findIndex(item => item.id === leaf.id);
  // Measure the manual mode even for a currently Auto-only legacy window.
  const manualLimits = windowLeafLayout(features.leaves.map(item => item.id === leaf.id
    ? { ...leaf, width_cm: leaf.width_cm ?? (leaf.door ? 60 : 20) } : item), d.lengthCm).sections[sectionIndex];
  const minimum = manualLimits?.minimumCm ?? (leaf.door ? 60 : 20);
  const maximum = Math.floor(((manualLimits?.maximumCm ?? d.lengthCm) + WINDOW_SECTION_EPSILON_CM) * 10) / 10;
  const invalidWidth = edit.widthBadInput || leaf.width_cm !== undefined &&
    (!isSectionWidth(leaf.width_cm) || leaf.width_cm < minimum || leaf.width_cm > maximum);
  const shade = leaf.shade || { enabled: false, manual: 'open' as const };
  const choose = (key: string, value: string, options: readonly { value: string; label: string }[], onChange: (value: string) => void) =>
    html`<div class="opening-leaf-field">${label(key)}${selectControl({ name: `opening-leaf-${key}`, value,
      options: [{ value: '', label: t('opening.none') }, ...options,
        ...(value && !options.some(item => item.value === value) ? [{ value, label: o.sourceName(value) }] : [])],
      disabled: o.disabled, onChange })}</div>`;
  return html`<div class="opening-leaf-form" data-kind="window-leaf">${o.preview || nothing}
    <div class="opening-leaf-group">
      <div class="opening-leaf-field">${label('hinge')}${selectControl({ name:'opening-leaf-hinge',value:leaf.hinge,
        options:(leaf.door ? ['start','end'] : sectionsEnabled ? ['start','end','top','fixed'] : ['start','end','top'])
          .map(value=>({value,label:t(`opening.features.hinge_${value}`)})),
        disabled:o.disabled,onChange:hinge=>change({hinge:hinge as OpeningLeaf['hinge']}) })}</div>
      ${sectionsEnabled ? html`<label class="hpf-check hpf-check-wrap srcrow">${o.bool(!!leaf.door,door=>change({door}),o.disabled,'opening-leaf-door')}
        <span>${caption('is_door')}</span></label>` : nothing}
      ${leaf.door?html`<div class="opening-leaf-field">${label('door_material')}${selectControl({name:'opening-leaf-material',value:leaf.opaque?'opaque':'glass',
        options:['glass','opaque'].map(value=>({value,label:t(`opening.features.material_${value}`)})),disabled:o.disabled,onChange:value=>change({opaque:value==='opaque'})})}</div>
        <div class="rhint">${t('opening.features.door_height',{value:number(fullHeight)})}</div>
        ${leaf.hinge!=='start' && leaf.hinge!=='end'?html`<div class="rhint opening-width-error" role="alert">${t('opening.features.door_hinge_required')}</div>`:nothing}`:nothing}
      ${sectionsEnabled ? html`<div class="opening-leaf-field"><label for="opening-leaf-width">${caption('width')}</label>
        ${unitInput({id:'opening-leaf-width',unit:t('wallthick.unit_cm'),min:minimum,max:maximum,step:.1,wide:true,
          placeholder:t('opening.features.width_auto'),value:leaf.width_cm !== undefined ? String(leaf.width_cm)
            : features.leaves.length === 1 && !edit.widthBadInput ? openingWidthFieldValue(d.lengthCm) : '',
          disabled: o.disabled || features.leaves.length === 1 && leaf.width_cm === undefined && !edit.widthBadInput,
          invalid: invalidWidth, preserveBadInput: edit.widthBadInput,
          onInput:(text, input)=>change({width_cm:text===''?undefined:Number(text)}, input.validity.badInput)})}
        ${leaf.width_cm !== undefined ? html`<button class="btn ghost" type="button" ?disabled=${o.disabled}
          data-action="opening-leaf-auto" @click=${() => change({width_cm:undefined}, false)}>${t('opening.features.width_auto')}</button>` : nothing}
        ${features.leaves.length === 1 ? html`<div class="rhint">${t('opening.features.single_width')}</div>` : nothing}
        <div class="rhint" role=${invalidWidth ? 'alert' : 'note'}>${maximum < minimum
          ? t('opening.features.width_no_room')
          : t('opening.features.width_hint', {min:number(minimum), max:number(maximum)})}</div>
      </div>` : nothing}
      ${fixed?html`<div class="rhint">${t('opening.features.fixed_hint')}</div>`:nothing}
      ${fixed || o.sensors === false ? nothing : choose('contact', leaf.contact || '', o.contacts, contact => change({ contact: contact || null }))}
      ${!fixed && o.sensors !== false && leaf.contact ? html`<label class="hpf-check hpf-check-wrap srcrow">${o.bool(!!leaf.invert,
        invert => change({ invert }), o.disabled, 'opening-leaf-invert')}<span>${caption('invert')}</span></label>` : nothing}
      ${fixed ? nothing : manualField(leaf, 'closed', 'opening-leaf-position', manual => change({ manual }))}
    </div>
    <div class="opening-leaf-group">
      <label class="hpf-check hpf-check-wrap srcrow">${o.bool(shade.enabled, enabled => change({ shade: { ...shade, enabled } }),
        o.disabled, 'opening-leaf-shade')}<span>${caption('shade')}</span></label>
      ${shade.enabled ? html`
        ${o.sensors === false ? nothing : choose('shade_contact', shade.contact || '', o.shadeContacts, contact => change({ shade: { ...shade, contact: contact || null } }))}
        ${o.sensors !== false && shade.contact ? html`<label class="hpf-check hpf-check-wrap srcrow">${o.bool(!!shade.invert,
          invert => change({ shade: { ...shade, invert } }), o.disabled, 'opening-shade-invert')}<span>${caption('invert')}</span></label>` : nothing}
        ${manualField(shade, 'open', 'opening-shade-position', manual => change({ shade: { ...shade, manual } }))}
        <div class="opening-leaf-status"><ha-icon icon=${shadeStatus(leaf).icon}></ha-icon><span>${shadeStatus(leaf).text}</span></div>
        <div class="rhint">${t('opening.features.shade_hint')}</div>` : nothing}
    </div>
  </div>`;
}
