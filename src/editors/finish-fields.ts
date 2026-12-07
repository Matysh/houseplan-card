import './furniture-surface';
import { editSurface, parseSurfaceEdit, type SurfaceMaps } from '../furniture-patterns';
import { html } from 'lit';
import type { ColorPickerLabels, HpColorOpacity } from '../hp-color-opacity';
import type { ModelFinish, FinishColors } from '../model-finishes';
import { propertiesT, type PropertiesString } from './properties/strings';

export function finishFields(
  slots: readonly ModelFinish[],
  colors: FinishColors | undefined,
  language: string,
  labels: ColorPickerLabels,
  change: (key: string, color: string) => void,
  patterns?: FinishColors,
  update?: (patch: SurfaceMaps) => void,
  modes?: FinishColors,
) {
  return slots.map((slot) => {
    const color = colors?.[slot.key] ?? slot.color;
    const label = propertiesT(language, ('finish_' + slot.key.split('.')[1]) as PropertiesString);
    if (update) {
      const maps = { material_colors: colors, material_patterns: patterns, material_modes: modes };
      return html`<hp-furniture-surface
        data-material=${slot.key}
        .finishSlot=${slot}
        .maps=${maps}
        .label=${label}
        .lang=${language}
        .pickerLabels=${labels}
        @hp-surface-edit=${(e: CustomEvent<string>) => {
          const edit = parseSurfaceEdit(e.detail);
          if (edit) update(editSurface(maps, slot.key, edit));
        }}
      ></hp-furniture-surface>`;
    }
    return html`<div class="hpf-field">
      <span class="hpf-label">${label}</span>
      <hp-color-opacity
        data-model-finish=${slot.key}
        hide-label
        flat-swatch
        .label=${label}
        .triggerLabel=${label}
        .pickerLabels=${labels}
        .showOpacity=${false}
        .color=${color}
        .readout=${color.toUpperCase()}
        @hp-color-opacity-commit=${(e: CustomEvent<{ color: string }>) => change(slot.key, e.detail.color)}
        @hp-color-opacity-close=${(e: Event) => {
          (e.currentTarget as HpColorOpacity).color = color;
        }}
      >
      </hp-color-opacity>
    </div>`;
  });
}
