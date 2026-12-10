import { AsyncDirective, directive } from 'lit/async-directive.js';
import { adoptDecorAssets, type DecorAsset } from '../decor-assets';
import type { HouseplanEditorHostPort } from '../houseplan-editor-runtime';
import type { I18nKey } from '../i18n';
import type { SpaceDialogState } from '../space-dialog';
import { BACKGROUND_SLOTS, spaceBackgroundOf, type SpaceBackground } from '../space-background';

export const BACKGROUND_FILE_ACCEPT = '.png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml';
export const BACKGROUND_FILE_LIMIT = 10 * 1024 * 1024;
type UploadHost = Pick<HouseplanEditorHostPort, 'planHost' | '_t'>;

/** Only called by Save. Never commit any changed reference until every upload succeeds. */
export async function uploadSpaceBackgrounds(
  host: UploadHost, draft: SpaceDialogState, stillCurrent: () => boolean,
): Promise<{ background: SpaceBackground | undefined; assets: DecorAsset[] }> {
  const background = draft.backgroundImages && spaceBackgroundOf(draft.backgroundImages);
  const assets: DecorAsset[] = [];
  for (const slot of BACKGROUND_SLOTS) {
    const file = draft.backgroundUploads?.[slot];
    if (!file || !background || !stillCurrent()) continue;
    try {
      const body = new FormData();
      body.append('file', file, file.name);
      const response = await host.planHost.http.request('/api/houseplan/assets/upload?purpose=background', { method: 'POST', body });
      const data = (await response.json().catch(() => ({}))) || {};
      const asset = adoptDecorAssets({ assets: [data.asset] }).values().next().value;
      if (!response.ok || data.error || !asset) {
        const messages: Record<string, I18nKey> = {
          invalid_format: 'backup.error.invalid_image', invalid_image: 'backup.error.invalid_image',
          unsupported_image: 'backup.error.unsupported_image',
          too_large: data.reason === 'file_bytes' ? 'space.background_image_too_large' : 'backdrop.too_large_title',
          capacity_exceeded: 'decor.image_error_capacity',
        };
        throw new Error(host._t(messages[String(data.error)] || 'backup.error.io_error'));
      }
      background[slot] = asset.asset_id;
      assets.push(asset);
    } catch (error) {
      const err = error instanceof Error ? error.message : host._t('backup.error.io_error');
      throw new Error(host._t('decor.image_upload_failed', { err }));
    }
  }
  return { background, assets };
}

/** A local preview is an img URL, not inline SVG, and shares the img part lifetime. */
class FilePreview extends AsyncDirective {
  private file?: File;
  private url?: string;

  render(file: File): string {
    if (file !== this.file) {
      this.disconnected();
      this.file = file;
    }
    if (!this.url && this.isConnected) this.url = URL.createObjectURL(file);
    return this.url || '';
  }

  protected disconnected(): void {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = undefined;
  }

  protected reconnected(): void {
    if (this.file) this.setValue(this.render(this.file));
  }
}

export const filePreview = directive(FilePreview);
