import { captureToast } from '../toast-presentation';
/** #819: one post-confirmation deletion path for editor and onboarding. */
import type { HouseplanEditorHostPort } from '../houseplan-editor-runtime';
import { collectSpaceMarkerDependencies, type SpaceDeletionDependencyReport } from '../space-deletion';
import { revealSpaceDeleteBlocker } from './space-form';

/** Call only after an accepted confirmation; re-resolve its target before writing. */
export async function completeSpaceDeletion(
  host: HouseplanEditorHostPort,
  spaceId: string,
  dependencies: SpaceDeletionDependencyReport,
  removeMarkers = false,
): Promise<void> {
  const showToast = captureToast(host);
  const currentDialog = host._spaceDialog;
  const currentConfig = host._serverCfg;
  if (!currentDialog || currentDialog.mode !== 'edit'
    || currentDialog.busy || currentDialog.spaceId !== spaceId || !currentConfig) return;
  if (!currentConfig.spaces.some((space) => space.id === spaceId)) return;
  const currentDependencies = collectSpaceMarkerDependencies(
    currentConfig, host._layout || {}, spaceId,
  );
  const currentlyDeletingLastSpace = currentConfig.spaces.length === 1
    && currentConfig.spaces[0]?.id === spaceId;
  // #819 AC4: the plan moved under the confirmation — nothing is deleted.
  if (removeMarkers ? `${currentDependencies.markerIds}` !== `${dependencies.markerIds}`
    : currentDependencies.count && !currentlyDeletingLastSpace) {
    host._spaceDialog = { ...currentDialog, deleteBlockers: currentDependencies.count };
    void revealSpaceDeleteBlocker(host);
    return;
  }
  host._spaceDialog = { ...currentDialog, deleteBlockers: 0, busy: true };
  const current = host._configWriteGuard();
  try {
    if (host._saveConfigDebounced.pending()) host._saveConfigDebounced.flush();
    if (host._persistLayout.pending()) host._persistLayout.flush();
    await host._writeChain;
    if (!current()) return;
    await host.planHost.request({
      type: 'houseplan/space/delete',
      space_id: spaceId,
      expected_config_rev: host._cfgRev,
      expected_layout_rev: host._layoutRev,
      ...(host._haOpeningFeaturesApi ? { opening_features_api: host._haOpeningFeaturesApi } : {}),
      ...(host._haFurnitureWorkstationApi ? { furniture_workstation_api: host._haFurnitureWorkstationApi } : {}),
      ...(host._haModelAssetsApi === 1 ? { model_assets_api: 1 } : {}),
      ...(host._haCoordinateApi === 1 ? { coordinate_api: 1 } : {}),
      // Only when asked: an older integration refuses an unknown key.
      ...(removeMarkers ? { remove_markers: true } : {}),
    });
    const [configResponse, layoutResponse] = await Promise.all([
      host._getAuthoritativeConfig(),
      host.planHost.request<import('../config-adoption').LayoutResponse>({ type: 'houseplan/layout/get' }),
    ]);
    // #500: revisions come with re-read bodies, never from the delete reply.
    const adopted = await host._adoptAuthoritative({
      cfgResp: configResponse, layResp: layoutResponse, reason: 'space-delete', profile: 'post-write', isCurrent: current,
      afterAdopt: () => {
        // Select the destination and request its camera in the same adoption
        // task. Retaining the deleted floor's camera clips the fallback floor.
        const previous = host._space;
        host._spaceDialog = null;
        if (previous === spaceId) host._commitSpace(host._serverCfg!.spaces[0]?.id || '');
        host._regSignature = '';
        host._maybeRebuildDevices();
        if (host._space && host._space !== previous) host._restoreZoom();
      },
    });
    // Asset wait: the scheduled reload owns the tail; nothing has been adopted.
    if (adopted.status !== 'adopted') {
      host._spaceDialog = { ...currentDialog, busy: false };
      host.requestUpdate();
      return;
    }
    showToast(host._t('toast.space_deleted'), 'toast.space_deleted');
  } catch (error: unknown) {
    if (!current()) return;
    const failure = error as { code?: string };
    if (failure?.code === 'conflict' || failure?.code === 'space_in_use') {
      await Promise.all([host._reloadConfigOnly(true), host._reloadLayoutOnly()]);
    }
    const refreshedConfig = host._serverCfg;
    if (host._spaceDialog && refreshedConfig) {
      const refreshed = collectSpaceMarkerDependencies(refreshedConfig, host._layout || {}, spaceId);
      const stillLastSpace = refreshedConfig.spaces.length === 1
        && refreshedConfig.spaces[0]?.id === spaceId;
      host._spaceDialog = {
        ...host._spaceDialog, busy: false, deleteBlockers: stillLastSpace ? 0 : refreshed.count,
      };
      if (!stillLastSpace && refreshed.count) void revealSpaceDeleteBlocker(host);
    }
    showToast(host._t('toast.delete_failed', { err: host._errText(error) }), 'toast.delete_failed');
  }
}
