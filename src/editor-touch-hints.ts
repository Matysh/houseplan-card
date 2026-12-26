// Choose instructions by the primary input, independent of the inspector width.
// Keep the MediaQueryList live across pointer changes, including tablet mode.
let touchInput: MediaQueryList | undefined;
export function touchEditorHints(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  touchInput ??= window.matchMedia('(pointer: coarse), (hover: none)');
  return touchInput.matches;
}

// Keep touch-only controls available on hybrids whose primary pointer is a mouse.
let coarseEditorPointer: MediaQueryList | undefined;
export function hasCoarseEditorPointer(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  coarseEditorPointer ??= window.matchMedia('(any-pointer: coarse)');
  return coarseEditorPointer.matches;
}

const variants = new Map<string, string>([
  ['canvas.home_tip', 'canvas.home_tip_touch'],
  ['decor.backdrop_hint', 'decor.backdrop_hint_touch'],
  ['decor.image_place_hint', 'decor.image_place_hint_touch'],
  ['decor.model_placement_hint', 'decor.model_placement_hint_touch'],
  ['editor.device_magnets_help', 'editor.device_magnets_help_touch'],
  ['editor.device_settings', 'editor.device_settings_touch'],
  ['editor.invalid_color', 'editor.invalid_color_touch'],
  ['furn.place_hint', 'furn.place_hint_touch'],
  ['history.redo_named', 'history.redo_named_touch'],
  ['history.undo_named', 'history.undo_named_touch'],
  ['import.done', 'import.done_touch'],
  ['markup.hint_column', 'markup.hint_column_touch'],
  ['markup.hint_points', 'markup.hint_points_touch'],
  ['markup.hint_resize', 'markup.hint_resize_touch'],
  ['markup.hint_start', 'markup.hint_start_touch'],
  ['markup.hint_wallthick', 'markup.hint_wallthick_touch'],
  ['markup.line', 'markup.line_touch'],
  ['markup.shift_45', 'markup.shift_45_touch'],
  ['mode.decor_tip', 'mode.decor_tip_touch'],
  ['mode.devices_tip', 'mode.devices_tip_touch'],
  ['node_move_hint', 'node_move_hint_touch'],
  ['opening.features.reorder_hint', 'opening.features.reorder_hint_touch'],
  ['opening.features.reorder_preview_hint', 'opening.features.reorder_preview_hint_touch'],
  ['physical.column_size_title', 'physical.column_size_title_touch'],
  ['roof.gesture', 'roof.gesture_touch'],
  ['roof.place', 'roof.place_touch'],
  ['title.markup_add', 'title.markup_add_touch'],
  ['title.markup_column', 'title.markup_column_touch'],
  ['title.markup_delroom', 'title.markup_delroom_touch'],
  ['title.markup_merge', 'title.markup_merge_touch'],
  ['title.markup_split', 'title.markup_split_touch'],
  ['toast.delete_room_pick', 'toast.delete_room_pick_touch'],
  ['toast.opening_no_wall', 'toast.opening_no_wall_touch'],
  ['toast.paste_keyboard', 'toast.paste_keyboard_touch'],
  ['toast.room_face_create', 'toast.room_face_create_touch'],
  ['toast.space_added_onboard', 'toast.space_added_onboard_touch'],
  ['toast.wallthick_pick', 'toast.wallthick_pick_touch'],
]);

/** Only editor strings with an explicit touch variant can change. */
export function editorHintKey<K extends string>(key: K, dictionary: Record<K, string>): K {
  const alternate = variants.get(key);
  return alternate && Object.prototype.hasOwnProperty.call(dictionary, alternate) && touchEditorHints() ? alternate as K : key;
}
