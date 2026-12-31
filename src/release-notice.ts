import { css, html, nothing } from 'lit';

import type { Notice } from './release-notice-state';

export const noticeActions = [
  'settings-3d', 'furniture-catalog', 'editor:plan', 'editor:devices', 'editor:decor', 'editor:paint',
] as const;
export type NoticeAction = typeof noticeActions[number];
const standaloneLink = /^\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)$/;
const fullList = /^https:\/\/github\.com\/Matysh\/houseplan-card\/(?:issues\?q=|milestone\/\d+)/i;

function inline(text: string) {
  return text.split(/(\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https:\/\/[^\s)]+\))/g).map(part => {
    const link = standaloneLink.exec(part);
    if (link) return html`<a href=${link[2]} target="_blank" rel="noopener noreferrer">${link[1]}</a>`;
    if (part.startsWith('**') && part.endsWith('**')) return html`<strong>${part.slice(2, -2)}</strong>`;
    return part;
  });
}

type Translate = (key: 'release_notice.title' | 'release_notice.close' | 'release_notice.full_list' | 'release_notice.dismiss') => string;

export function renderReleaseNotice(
  notice: Notice, language: string, t: Translate, close: () => void, actionLabel: (action: NoticeAction) => string | null,
  run: (action: NoticeAction) => void,
) {
  const blocks = (language === 'ru' ? notice.ru : notice.en).split(/\n[^\S\n]*\n/).slice(1)
    .map(block => block.trim()).filter(Boolean);
  const last = standaloneLink.exec(blocks[blocks.length - 1] ?? '');
  const listUrl = last && fullList.test(last[2]) ? last[2]
    : `https://github.com/Matysh/houseplan-card/issues?q=is:issue+is:closed+milestone:${notice.version}+label:user-affected`;
  if (last && listUrl === last[2]) blocks.pop();
  return html`<div class="release-notice-layer">
    <aside class="release-notice" aria-labelledby="release-notice-title">
      <ha-card>
        <header class="release-notice-heading">
          <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
          <div><h2 id="release-notice-title">${t('release_notice.title')}</h2><p>Houseplan ${notice.version}</p></div>
          <button type="button" class="btn ghost release-notice-close" data-hp="action" data-action="release-notice-close" aria-label=${t('release_notice.close')}
            @click=${close}><ha-icon icon="mdi:close"></ha-icon></button>
        </header>
        <div class="release-notice-content" tabindex="0" aria-labelledby="release-notice-title">
          ${blocks.map((block, index) => {
            const item = /^(\S+) \*\*(.+?)\*\* (.+)$/s.exec(block);
            const binding = notice.actions.find((row): row is { paragraph: number; action: NoticeAction } =>
              !!row && typeof row === 'object' && 'paragraph' in row && row.paragraph === index + 1
              && 'action' in row && noticeActions.some(action => action === row.action));
            const label = binding ? actionLabel(binding.action) : null;
            const button = binding && label ? html`<button type="button" class="btn ghost release-notice-action" data-hp="action" data-action="release-notice-shortcut" data-destination=${binding.action}
              @click=${() => run(binding.action)}>${label} →</button>` : nothing;
            return item && /\p{Extended_Pictographic}/u.test(item[1]) ? html`<div class="release-notice-item">
              <span aria-hidden="true">${item[1]}</span><div><strong>${item[2]}</strong><p>${inline(item[3])}</p>${button}</div>
            </div>` : html`<div class="release-notice-text"><p>${inline(block)}</p>${button}</div>`;
          })}
        </div>
        <footer class="release-notice-footer">
          <a href=${listUrl} target="_blank" rel="noopener noreferrer">${last && listUrl === last[2] ? last[1] : t('release_notice.full_list')} ↗</a>
          <button type="button" class="btn on" data-hp="action" data-action="release-notice-dismiss" @click=${close}>${t('release_notice.dismiss')}</button>
        </footer>
      </ha-card>
    </aside>
  </div>`;
}

/** The overlay is a sibling of the editor stage. Its geometry stays outside
 * the stage's flex layout, pointer gestures and touch-action rules. */
export class ReleaseNoticePlacement {
  private stage: HTMLElement | null = null;
  private layer: HTMLElement | null = null;
  private observer?: ResizeObserver;

  sync(layer: HTMLElement | null, stage: HTMLElement | null): void {
    if (this.layer !== layer || this.stage !== stage) {
      this.observer?.disconnect();
      this.layer = layer;
      this.stage = stage;
      if (layer && stage) {
        this.observer ??= new ResizeObserver(this.measure);
        this.observer.observe(stage);
      }
    }
    this.measure();
  }

  private measure = (): void => {
    const { stage, layer } = this, parent = layer?.offsetParent;
    if (!stage || !layer || !(parent instanceof HTMLElement)) return;
    const rect = stage.getBoundingClientRect(), anchor = parent.getBoundingClientRect();
    layer.style.left = `${rect.left - anchor.left + parent.scrollLeft - parent.clientLeft}px`;
    layer.style.top = `${rect.top - anchor.top + parent.scrollTop - parent.clientTop}px`;
    layer.style.width = `${rect.width}px`;
    layer.style.height = `${rect.height}px`;
    layer.toggleAttribute('data-positioned', rect.width > 0 && rect.height > 0);
  };
}

export const releaseNoticeStyles = css`
  .release-notice-layer {
    position: absolute; z-index: 20; display: grid; place-items: center; visibility: hidden;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    min-width: 0; pointer-events: none; padding: 16px; box-sizing: border-box;
  }
  .release-notice-layer[data-positioned] { visibility: visible; }
  .release-notice {
    width: min(490px, 100%); max-height: 100%; min-height: 0; min-width: 0; pointer-events: auto;
    color: var(--primary-text-color); border-radius: 18px; box-shadow: 0 16px 42px #0007;
    display: flex; flex-direction: column;
  }
  :host([panel-host]) .release-notice > ha-card {
    --ha-card-background: var(--card-background-color, #222329);
    --ha-card-border-radius: 18px; --ha-card-border-width: 1px;
    --ha-card-border-color: var(--divider-color, #454752);
    border: 1px solid var(--divider-color, #454752); border-radius: 18px;
    overflow: hidden; width: auto; height: auto; min-height: 0; display: flex; flex-direction: column;
  }
  .release-notice-heading, .release-notice-footer {
    display: flex; align-items: center; gap: 12px; padding: 16px 20px; flex: none;
  }
  .release-notice-heading { border-bottom: 1px solid var(--divider-color, #454752); }
  .release-notice-heading > ha-icon { --mdc-icon-size: 24px; color: var(--hp-accent, #eaa100); }
  .release-notice-heading div { flex: 1; }
  .release-notice-heading h2 { font-size: 20px; font-weight: 650; line-height: 1.2; margin: 0; }
  .release-notice-heading p { color: var(--secondary-text-color); font-size: 13px; margin: 4px 0 0; }
  .release-notice .release-notice-close { min-width: 34px; min-height: 34px; padding: 4px; }
  .release-notice-content {
    max-height: min(680px, calc(100dvh - 235px)); overflow: auto; overscroll-behavior: contain;
    min-height: 0; scrollbar-width: thin; padding: 1px 20px 14px; touch-action: pan-y;
  }
  .release-notice-item {
    padding: 13px 0; display: grid; grid-template-columns: 25px minmax(0, 1fr); gap: 9px;
    border-bottom: 1px solid var(--divider-color, #454752);
  }
  .release-notice-item > span { font-size: 17px; line-height: 21px; }
  .release-notice-item div > strong { font-size: 14px; font-weight: 650; line-height: 20px; }
  .release-notice-content p {
    color: color-mix(in srgb, var(--primary-text-color) 76%, var(--secondary-text-color));
    font-size: 13px; line-height: 1.45; margin: 3px 0 0; overflow-wrap: anywhere;
  }
  .release-notice-text { margin-top: 13px; }
  .release-notice .release-notice-action { margin-top: 8px; min-height: 30px; padding: 4px 9px; font-size: 12.5px; }
  .release-notice-footer { justify-content: space-between; border-top: 1px solid var(--divider-color, #454752); }
  .release-notice a { color: var(--hp-accent, #eaa100); font-size: 13px; text-decoration: none; overflow-wrap: anywhere; }
  .release-notice a:hover { text-decoration: underline; }
  .release-notice-footer .btn { min-height: 34px; padding-inline: 16px; }
`;
