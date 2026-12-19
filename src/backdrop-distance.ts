import { clampCanvasN, fitInSquare, NORM_W, PLAN_SCALE_MAX, PLAN_SCALE_MIN, planRect } from './space-geometry';
import { centimetresPerCell } from './physical-coordinates';
import type { BackdropPlan } from './backdrop-frame-gesture';

export function backdropDistance(plan: BackdropPlan, points: number[][], input: string, imperial: boolean, pitch: number) {
  const [a,b] = points;
  const raw = input.trim().replace(',', '.');
  if (!a || !b || !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw)) return null;
  const cm = Number(raw) * (imperial ? 30.48 : 100);
  const length = Math.hypot(b[0]-a[0], b[1]-a[1]);
  const cell = centimetresPerCell(plan);
  if (!(length > 1e-8 && pitch > 0 && cm > 0)) return null;
  const k = cm * pitch / (length * cell);
  const r = planRect(plan), base = fitInSquare(plan.plan_aspect, NORM_W);
  // A uniform world-space dilation about A commutes with the existing
  // rotation and unequal stretches. The stored offset precedes rotation.
  const w = r.w*k, h = r.h*k, sx = w/base.w, sy = h/base.h;
  const x = a[0]+(r.x-a[0])*k, y = a[1]+(r.y-a[1])*k;
  const dx = (x-base.x)/NORM_W, dy = (y-base.y)/NORM_W;
  if (![sx,sy].every(v => v>=PLAN_SCALE_MIN && v<=PLAN_SCALE_MAX)
    || dx!==clampCanvasN(dx) || dy!==clampCanvasN(dy)) return null;
  return { dx, dy, sx, sy, x, y, w, h, angle:r.angle ?? 0, k };
}
