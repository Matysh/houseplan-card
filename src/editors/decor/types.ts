/**
 * Typed persisted model of the decorative layer.
 *
 * Coordinates stay normalised against the square plan canvas.  Physical
 * presentation (`width_cm`) is deliberately separate from geometry: resizing
 * an object must never make its outline thicker.
 */
export const DECOR_BOX_KINDS = ['rect', 'ellipse', 'furniture', 'image', 'model3d'] as const;
export type DecorBoxKind = (typeof DECOR_BOX_KINDS)[number];
export type DecorKind = 'line' | 'text' | DecorBoxKind;

export interface DecorBase {
  id: string;
  kind: DecorKind;
  color?: string;
  /** Opacity of the stroke, glyphs or furniture drawing. */
  opacity?: number;
  /** Physical stroke width. */
  width_cm?: number;
}

export interface DecorLine extends DecorBase {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Missing/solid keeps the legacy appearance; dashed is selected in properties. */
  line_style?: 'solid' | 'dashed';
}

export interface DecorBoxBase extends DecorBase {
  x: number;
  y: number;
  w: number;
  h: number;
  angle?: number;
}

export interface DecorRect extends DecorBoxBase {
  kind: 'rect';
  fill?: boolean;
  fill_color?: string;
  fill_opacity?: number;
}

export interface DecorEllipse extends DecorBoxBase {
  kind: 'ellipse';
  fill?: boolean;
  fill_color?: string;
  fill_opacity?: number;
}

export interface DecorText extends DecorBase {
  kind: 'text';
  x: number;
  y: number;
  text: string;
  /** Physical font size. */
  size_cm?: number;
  angle?: number;
  /** Legacy live-text fields; new writes keep references inside `text`. */
  entity?: string | null;
  attr?: string | null;
  unit?: string | null;
}

export interface DecorFurniture extends DecorBoxBase {
  railing?: import('../../stairs').StairRailing;
  material_colors?: Record<string, string>;
  material_patterns?: Record<string,string>;
  material_modes?: Record<string,string>;
  kind: 'furniture';
  /** #1778: this model is one appearance of the device. */
  light?: import('../../light-model-links').LightLink;
  /** #1778: without `elevation_cm` the height comes from the catalog or from what is underneath. Survives unlinking. */
  elevation_auto?: true;
  symbol: string;
  /** Physical 3D dimensions; absent values preserve the library volume. */
  height_cm?: number;
  elevation_cm?: number;
  /** Mounted equipment is derived from its desk; the tower keeps its own box. */
  workstation?: 'mounted' | 'tower';
  /** Same-space computer/tower owned by this mounted desk. */
  workstation_tower_id?: string;
  /** Explicit same-space support for a television on a stand. */
  tv_cabinet_id?: string;
  /** Mirroring is presentation state; persisted extents always stay positive. */
  flip_h?: boolean;
  flip_v?: boolean;
}

export interface DecorImage extends DecorBoxBase {
  kind: 'image';
  /** SHA-256 of the canonical bytes stored by the integration. */
  asset_id: string;
  flip_h?: boolean;
  flip_v?: boolean;
}

export interface DecorModel3d extends Omit<DecorImage, 'kind'> {
  material_colors?: Record<string, string>;
  material_patterns?: Record<string,string>;
  material_modes?: Record<string,string>;
  kind: 'model3d';
  name: string;
  height_cm: number;
  elevation_cm: number;
}

/** Presentation-only attributes for stock models synthesized from a furniture record. */
export interface StockFurnitureModel extends DecorModel3d {
  /** #1778: the body of a device: its pick owner and the materials that shine with it. */
  fixture?: { marker: string; glow: readonly string[] };
  /** #1778: a lamp stands on it. The coarse shadow proxy may rise above the real top
   * and black out the surface right under the lamp, so this item casts its exact geometry. */
  exactShadow?: boolean;
  stock: { opacity: number; finishes?: readonly import('../../model-finishes').ModelFinish[]; spiral?: 'up' | 'down'; spiralFloor?: string };
}

export type DecorShape = DecorLine | DecorRect | DecorEllipse | DecorText | DecorFurniture | DecorImage | DecorModel3d;

export function isImageBox(shape: DecorShape): shape is DecorImage | DecorModel3d {
  return shape.kind === 'image' || shape.kind === 'model3d';
}

/** Session default / resolved per-object visual style. */
export interface DecorStyle {
  color: string;
  opacity: number;
  widthCm: number;
  fill: boolean;
  fillColor: string;
  fillOpacity: number;
}

export interface DecorImageTransform {
  x: number;
  y: number;
  w: number;
  h: number;
  angle?: number;
  opacity?: number;
}
