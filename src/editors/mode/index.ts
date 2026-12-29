import type { HouseplanEditorHostPort, HouseplanEditorRuntime } from '../../houseplan-editor-runtime';
import { DecorModeEditor } from './decor';
import { DevicesModeEditor } from './devices';
import type { ModeEditor } from './mode-editor';

export interface ModeEditors {
  readonly plan?: ModeEditor;
  readonly devices: DevicesModeEditor;
  readonly decor: DecorModeEditor;
}

export function createModeEditors(host: HouseplanEditorHostPort, runtime: HouseplanEditorRuntime): ModeEditors {
  return { devices: new DevicesModeEditor(host, runtime), decor: new DecorModeEditor(host, runtime) };
}
