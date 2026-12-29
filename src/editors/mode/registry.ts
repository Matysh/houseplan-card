import type { HouseplanEditorHostPort, HouseplanEditorRuntime } from '../../houseplan-editor-runtime';
import { DecorModeEditor } from './decor';
import { DevicesModeEditor } from './devices';
import { PlanModeEditor } from './plan';

export function createModeEditors(host: HouseplanEditorHostPort, runtime: HouseplanEditorRuntime) {
  return {
    plan: new PlanModeEditor(host, runtime),
    devices: new DevicesModeEditor(host, runtime),
    decor: new DecorModeEditor(host, runtime),
  };
}

export type ModeEditors = ReturnType<typeof createModeEditors>;
