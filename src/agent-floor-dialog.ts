import { html, nothing, type TemplateResult } from 'lit';
import type { AgentFloorController, AgentFloorTranslate } from './agent-floor-controller';
import type { EditKind, EditObject } from './agent-floor-preview';
import type { I18nKey } from './i18n';
import type { HostPresentationContext } from './plan-host';

const stopPropagation = (event: Event): void => event.stopPropagation();

export function renderAgentFloorEntry(agent: AgentFloorController, t: AgentFloorTranslate): TemplateResult | typeof nothing {
  if (!agent.canDraw) return nothing;
  return html`<button class="btn" type="button" data-hp="agent-floor-open"
    @pointerdown=${stopPropagation} @pointerup=${stopPropagation}
    @click=${(event: Event) => { event.stopPropagation(); agent.openDraw(); }}>${t('agent_floor.draw')}</button>`;
}

export function renderAgentEditEntry(
  agent: AgentFloorController, spaceId: string, t: AgentFloorTranslate,
): TemplateResult | typeof nothing {
  if (!agent.showEditEntry) return nothing;
  return html`<button type="button" class="btn" data-hp="agent-edit-open" @click=${() => agent.openEdit(spaceId)}>
    ${t('agent_edit.open')}</button>`;
}

export function renderAgentFloorDialog(
  agent: AgentFloorController, hass: HostPresentationContext, t: AgentFloorTranslate,
): TemplateResult | typeof nothing {
  if (!agent.dialog || !agent.canDraw) return nothing;
  const help = agent.dialog === 'help';
  return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" data-kind="agent-floor"
    .hass=${hass} .title=${t(help ? 'agent_floor.help' : agent.isEdit ? 'agent_edit.open' : 'agent_floor.draw')}
    icon="mdi:floor-plan" dismiss-on-scrim @hp-close=${() => agent.closeDialog()}>
    <div class="body">
      ${help ? html`
        ${agent.enabled ? nothing : html`<p>${t('agent_floor.disabled')}</p>`}
        <p>${t('agent_floor.ha_mcp')}</p>
        <p>${t('agent_floor.native_mcp')}</p>
        ${agent.isEdit ? nothing : html`
        <p>${t('agent_floor.file')}</p>
        <button type="button" class="btn" data-hp="agent-floor-download"
          @click=${() => agent.downloadSkill(t)}>${t('agent_floor.download_skill')}</button>
        <button type="button" class="btn" @click=${(event: Event) =>
          ((event.currentTarget as HTMLElement).nextElementSibling as HTMLInputElement).click()}>${t('empty.import_backup')}</button>
        <input type="file" accept=".json,application/json" hidden @change=${(event: Event) => {
          const input = event.target as HTMLInputElement, file = input.files?.[0];
          input.value = '';
          if (file) void agent.importFloor(file);
        }}>`}
      ` : html`
        <ol>
          <li>${t('agent_floor.step_connect')}</li>
          <li>${t('agent_floor.step_input')}</li>
          <li>${t(agent.isEdit ? 'agent_edit.step_review' : 'agent_floor.step_review')}</li>
        </ol>
        <blockquote data-hp="agent-floor-prompt" style="user-select:text;white-space:normal">${agent.prompt(t)}</blockquote>
        <button class="btn on" type="button" data-hp="agent-floor-copy" @click=${() => agent.copyPrompt(t)}>
          ${t('agent_floor.copy')}
        </button>
        <div><button class="btn ghost" type="button" data-hp="agent-floor-help"
          @click=${() => agent.openHelp()}>${t('agent_floor.help')}</button></div>
      `}
      ${agent.notice ? html`<p role="status">${agent.notice}</p>` : nothing}
    </div>
  </hp-dialog>`;
}

export function renderAgentEditReview(
  agent: AgentFloorController, hass: HostPresentationContext, t: AgentFloorTranslate,
): TemplateResult | typeof nothing {
  const state = agent.review;
  if (!state) return nothing;
  const { preview, render } = state;
  const objects: EditObject[] = ['walls', 'rooms', 'openings'];
  const actions: EditKind[] = ['added', 'changed', 'removed'];
  return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" data-kind="agent-edit"
      .hass=${hass} .title=${t('agent_edit.review')} icon="mdi:floor-plan"
      @hp-close=${() => agent.closeReview()}>
    <div class="body" aria-busy=${String(!!state.applying || !preview && !state.error)}>
      ${!preview && !state.error ? html`<p role="status">${t('agent_edit.loading')}</p>` : nothing}
      ${state.error ? html`<p role="alert">${t(state.error)}</p>` : nothing}
      ${preview && render ? html`
        <p>${preview.after.title}</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px">
          <section><strong>${t('agent_edit.before')}</strong>${render(preview.before)}</section>
          <section><strong>${t('agent_edit.after')}</strong>${render(preview.after)}</section>
        </div>
        ${objects.map(object => {
          const entries = actions.filter(action => preview.changes[object][action].length);
          return entries.length ? html`<section>
            <strong>${t('agent_edit.' + object as I18nKey)}</strong>
            <ul>${entries.map(action => html`<li data-hp=${action === 'added' ? 'agent-edit-added'
              : action === 'changed' ? 'agent-edit-changed' : 'agent-edit-removed'}>
              ${t('agent_edit.' + action as I18nKey)} · ${preview.changes[object][action].join(', ')}
            </li>`)}</ul>
          </section>` : nothing;
        })}
      ` : nothing}
    </div>
    <div slot="footer" class="row hpf-footer">
      <button type="button" class="btn" data-hp="agent-edit-cancel" ?disabled=${state.applying}
        @click=${() => agent.closeReview()}>${t('btn.cancel')}</button>
      ${preview ? html`<button type="button" class="btn on" data-hp="agent-edit-apply"
        ?disabled=${state.applying || !!state.error && !state.retry}
        @click=${() => agent.applyEdit()}>${state.applying ? '…' : t('agent_edit.apply')}</button>` : nothing}
    </div>
  </hp-dialog>`;
}

export function renderAgentFloorEmpty(
  agent: AgentFloorController, openEditor: (() => void) | null, t: AgentFloorTranslate,
): TemplateResult {
  return html`<div class="empty-plan hpf-empty-state hpf-empty-state-overlay" data-hp="empty-plan" role="status">
    <span>${t('empty.plan_prompt')}</span>
    ${openEditor ? html`<button class="btn on" data-hp="empty-plan-edit"
      @pointerdown=${stopPropagation} @pointerup=${stopPropagation}
      @click=${(event: Event) => { event.stopPropagation(); openEditor(); }}>${t('empty.plan_editor')}</button>` : nothing}
    ${renderAgentFloorEntry(agent, t)}
  </div>`;
}
