import type { HouseplanEditorHostPort, HouseplanEditorRuntime } from '../../houseplan-editor-runtime';
import { DevicesModeEditor } from './devices';
import type { ModeEditor } from './mode-editor';

export interface ModeEditors {
  readonly plan?: ModeEditor;
  readonly devices: DevicesModeEditor;
  readonly decor?: ModeEditor;
}

export function createModeEditors(host: HouseplanEditorHostPort, runtime: HouseplanEditorRuntime): ModeEditors {
  return { devices: new DevicesModeEditor(host, runtime) };
}
