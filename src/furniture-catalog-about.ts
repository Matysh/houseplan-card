import { css, html, nothing } from 'lit';
import type { FurnitureCatalogClient } from './furniture-catalog';
import type { I18nKey } from './i18n';

type Translate = (key: I18nKey, vars?: Record<string, string | number>) => string;

export const furnitureCatalogAboutStyles = css`
  .furniture-catalog-about { display:grid; gap:0.4rem; margin-block:0.8rem; overflow-wrap:anywhere; }
  .furniture-catalog-about h3 { margin:0; font-size:1em; }
  .furniture-catalog-about ha-icon { --mdc-icon-size:16px; vertical-align:text-bottom; }
  .furniture-catalog-about button { justify-self:start; max-width:100%; min-height:44px; white-space:normal; }
`;

/** Shared by the information-only About and the existing feedback dialog. */
export function renderFurnitureCatalogAbout(client: FurnitureCatalogClient, t: Translate, admin: boolean) {
  const { status, reference, loading } = client.state;
  const recommendationState = !client.available ? client.readFailed ? 'unavailable' : 'checking'
    : status?.recommendationState ?? 'unreported';
  const updating = client.refreshPending || !!status?.refreshing;
  return html`<section class="furniture-catalog-about" data-hp="about-furniture-catalog"
      aria-labelledby="about-furniture-catalog-title" aria-busy=${updating || recommendationState === 'checking' ? 'true' : 'false'}>
    <h3 id="about-furniture-catalog-title">${t('catalog.about.title')}</h3>
    ${client.available ? html`<div>${t('catalog.about.installed', { v: reference?.version ?? '—' })}</div>
      <div>${t('catalog.about.recommended', { v: status?.recommended?.version ?? '—' })}</div>` : nothing}
    <div role="status" aria-live="polite">
      ${['missing', 'outdated', 'unknown', 'unavailable'].includes(recommendationState)
        ? html`<ha-icon icon="mdi:alert-outline" aria-hidden="true"></ha-icon>` : nothing}
      ${t(`catalog.about.${recommendationState}`)}
      ${client.available && client.readFailed ? html`<div>${t('catalog.about.unavailable')}</div>` : nothing}
      ${updating || loading ? html`<div>${t('catalog.about.updating')}</div>` : nothing}
      ${!updating && !loading && (client.refreshFailed || status?.latestError || status?.result === 'failed')
        ? html`<div>${t(reference ? 'catalog.about.retained' : 'catalog.about.failed')}</div>`
        : !updating && !loading && (status?.result === 'updated' || status?.result === 'unchanged')
          ? html`<div>${t(`catalog.about.${status.result}`)}</div>` : nothing}
    </div>
    ${status?.managedBy === 'host'
      ? html`<div>${t('catalog.about.host')}</div>
          <button type="button" class="btn" data-hp="catalog-read-status"
            @click=${() => client.readStatus()}>${t('catalog.about.read_status')}</button>`
      : status?.managedBy === 'integration' && admin
        ? html`<button type="button" class="btn" data-hp="catalog-refresh" ?disabled=${updating}
            @click=${() => void client.refresh()}>${t('catalog.about.refresh')}</button>`
        : status?.managedBy === 'integration'
          ? html`<div>${t('catalog.about.admin')}</div>` : nothing}
  </section>`;
}
