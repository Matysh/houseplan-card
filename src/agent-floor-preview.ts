import { centimetresPerCell } from './physical-coordinates';
import { html, svg, type TemplateResult } from 'lit';

type Point = [number, number];
export interface DraftGeometry {
  title: string;
  coordinate_version?: number;
  cell_cm?: number;
  view_box: [number, number, number, number];
  rooms?: { name: string; poly: Point[] }[];
  wall_segments?: { id: string; a: Point; b: Point; cm: number }[];
  openings?: { x: number; y: number; angle: number; length: number; type: string; host?: { id: string } }[];
}

export function renderDraftGeometry(draft: DraftGeometry): TemplateResult {
  const box = draft.view_box;
  const physicalScale = centimetresPerCell(draft, 1) * 240;
  const textSize = Math.max(box[2], box[3]) * .026;
  const walls = new Map(draft.wall_segments?.map(wall => [wall.id, wall.cm]));
  const background = 'var(--card-background-color, white)';
  return html`<svg role="img" aria-label=${draft.title} data-hp="agent-floor-preview"
    viewBox=${box.join(' ')} style="display:block;width:100%;max-height:45vh;color:var(--primary-text-color);background:${background}">
    <title>${draft.title}</title>
    ${draft.rooms?.map(({ poly }) => svg`<polygon points=${poly.map(point => point.join(',')).join(' ')}
      fill="currentColor" fill-opacity=".08"/>`)}
    <g stroke="currentColor">${draft.wall_segments?.map(({ a, b, cm }) =>
      svg`<line x1=${a[0]} y1=${a[1]} x2=${b[0]} y2=${b[1]} stroke-width=${Math.max(.5, cm) / physicalScale} />`)}</g>
    ${draft.openings?.map(({ x, y, angle, length, type, host }) => {
      const dash = type === 'passage' ? '1 3' : type === 'window' ? '3 2' : 'none';
      return svg`<g transform=${`translate(${x} ${y}) rotate(${angle})`}>
        <line x1=${-length / 2} x2=${length / 2} stroke=${background} stroke-width=${((host && walls.get(host.id)) || 15) / physicalScale + .012} />
        <line x1=${-length / 2} x2=${length / 2} stroke="var(--primary-color, steelblue)"
          stroke-dasharray=${dash} stroke-width="2" vector-effect="non-scaling-stroke" />
      </g>`;
    })}
    ${draft.rooms?.map(({ name, poly }) => {
      const x = poly.reduce((sum, point) => sum + point[0], 0) / poly.length;
      const y = poly.reduce((sum, point) => sum + point[1], 0) / poly.length;
      return svg`<text x=${x} y=${y} text-anchor="middle" fill="currentColor" font-size=${textSize}>${name}</text>`;
    })}
  </svg>`;
}


export type EditObject = 'walls' | 'rooms' | 'openings';
export type EditKind = 'added' | 'changed' | 'removed';

export interface FloorEditPreview {
  before: DraftGeometry;
  after: DraftGeometry;
  changes: Record<EditObject, Record<EditKind, string[]>>;
  space_id: string;
  apply_code: string;
}
