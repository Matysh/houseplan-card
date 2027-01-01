import type { EditorEntry } from './editor-session';

/** Header order. A new editor is one more row; its code stays behind `load`. */
export const EDITORS: EditorEntry[] = [
  { id: 'plan', surface: 'mode', icon: 'mdi:floor-plan',
    label: 'mode.plan', shortLabel: 'mode.plan_short', tip: 'mode.plan_tip' },
  { id: 'devices', surface: 'mode', ownsMarkers: true, icon: 'mdi:lightbulb-on-outline', available: access => access.markers,
    label: 'mode.devices', shortLabel: 'mode.devices_short', tip: 'mode.devices_tip' },
  { id: 'decor', surface: 'mode', icon: 'mdi:sofa-outline',
    label: 'mode.decor', shortLabel: 'mode.decor_short', tip: 'mode.decor_tip' },
  { id: 'paint', surface: 'view-3d', icon: 'mdi:format-paint',
    label: 'mode.paint', shortLabel: 'mode.paint', tip: 'mode.paint_tip',
    load: () => import('./finishes/session') },
];

export function modeEditorOwnsMarkers(mode: string): boolean {
  return EDITORS.some(entry => entry.id === mode && entry.surface === 'mode' && !!entry.ownsMarkers);
}
