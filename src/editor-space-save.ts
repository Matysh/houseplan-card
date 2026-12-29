import { supersedeDeferredWrite } from './config-adoption';
import type { HouseplanEditorHostPort, HouseplanEditorRuntime } from './houseplan-editor-runtime';
import type { ServerConfig } from './types';
import { contentFingerprint } from './visual-continuity';

export interface EditorSpaceSave {
  readonly scope: string;
  /** Saved plan revision the draft was started from. */
  readonly revision: number;
  readonly historyName: string;
  /** The draft still belongs to the open session. */
  owns(): boolean;
  change(space: ServerConfig['spaces'][number]): ServerConfig['spaces'][number];
}

/** The save every session shares: one queue, a revision check, rollback and one undo step. */
export async function saveEditorSpace(host: HouseplanEditorHostPort, runtime: HouseplanEditorRuntime | null | undefined,
  save: EditorSpaceSave): Promise<void> {
  const current = host._configWriteGuard();
  const owns = () => current() && save.owns() && host._space === save.scope;
  await host._writeChain.catch(() => undefined);
  const base = host._serverCfg;
  if (!owns() || !runtime || !base)
    throw Object.assign(new Error('config authority changed'), { code: 'context-changed' });
  if (host._cfgRev !== save.revision) throw Object.assign(new Error('conflict'), { code: 'conflict' });

  const before = runtime._geometrySnapshot(save.scope);
  const candidate = { ...base, spaces: base.spaces.map(item => item.id === save.scope ? save.change(item) : item) };
  const attempt = runtime._stageOptimisticConfig(base, candidate);
  const restoreDeferred = supersedeDeferredWrite(host._saveConfigDebounced);
  try {
    await runtime._saveConfigNow(attempt, () => owns() && host._cfgRev === save.revision
      && contentFingerprint(host._serverCfg) === attempt.attemptedFingerprint, owns);
    if (owns()) runtime._recordGeometry(save.historyName, before);
  } catch (error) {
    if (owns()) restoreDeferred(host._rollbackOptimistic(attempt));
    host.requestUpdate();
    throw error;
  }
}
