import type { IsoOpeningPanel, IsoOpeningSurface } from '../iso-openings';
import type { Plan3dVertex } from '../plan-3d-mesh';
import type { OpeningFinish, OpeningPart } from '../surface-finish';
import type { FinishProjection } from './wall-faces';

type Face = readonly (readonly Plan3dVertex[])[];

export function paintableOpeningPart(surface: IsoOpeningSurface, ring: readonly Plan3dVertex[],
  pose?: IsoOpeningPanel['finishPose']): OpeningPart | undefined {
  const kind = surface.kind;
  let part: OpeningPart;
  if (kind === 'jamb-reveal' || kind === 'opening-lintel-underside') part = 'reveal';
  else if (kind === 'window-sill' || kind === 'window-sill-side') part = 'sill';
  else if (kind === 'door-frame' || kind === 'window-frame-side' || kind === 'window-frame-top' ||
    kind === 'window-mullion' || kind === 'window-sash-side' || kind === 'window-sash-top' || kind === 'window-sash-bottom') part = 'frame';
  else if (pose && (kind === 'leaf-front' || kind === 'leaf-back' || kind === 'door-rail' || kind === 'door-stile')) {
    if (kind === 'leaf-front' || kind === 'leaf-back') {
      part = kind === 'leaf-front' ? pose.front : pose.front === 'leaf_a' ? 'leaf_b' : 'leaf_a';
    } else {
      const centre = ring.reduce((sum, [x, y]) =>
        sum + (y - pose.hinge[1]) * pose.tangent[0] - (x - pose.hinge[0]) * pose.tangent[1], 0) / ring.length;
      part = centre >= 0 ? pose.front : pose.front === 'leaf_a' ? 'leaf_b' : 'leaf_a';
    }
  } else return;
  return part;
}

export function openingFinishProjection(surface: IsoOpeningSurface, face: Face, finish: OpeningFinish,
  pose?: IsoOpeningPanel['finishPose']): FinishProjection | undefined {
  const ring = face[0], part = paintableOpeningPart(surface, ring, pose);
  if (!part) return;
  const style = finish[part];
  if (!style) return;
  const flat = ring.every(vertex => vertex[2] === ring[0][2]);
  if (flat) return { finish: style, faces: [face], basis: 'flat' };
  if (pose && (part === 'leaf_a' || part === 'leaf_b')) {
    const sign = part === pose.front ? -1 : 1;
    const tangent = [pose.tangent[0] * sign, pose.tangent[1] * sign] as const;
    const start = pose.hinge[0] * tangent[0] + pose.hinge[1] * tangent[1];
    return { finish: style, faces: [face], basis: { tangent, start,
      frame: [Math.min(0, sign * pose.length), -pose.top, Math.max(0, sign * pose.length), -pose.bottom] } };
  }
  let longest = 0;
  let tangent: readonly [number, number] = [1, 0];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const x = b[0] - a[0], y = b[1] - a[1];
    const length = Math.hypot(x, y);
    if (length <= longest) continue;
    longest = length;
    tangent = [x / length, y / length];
  }
  return { finish: style, faces: [face], basis: { tangent, start: 0 } };
}
