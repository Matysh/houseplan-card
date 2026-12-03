import { Matrix4, Vector4, type Camera } from 'three';

/** Project a horizontal, world-sized label into its matching DOM hit plane.
 * Local CSS x/y follow the unrotated 2D plan axes; the label never billboards. */
export function plan3dLabelPlane(camera: Camera, anchor: readonly [number, number, number],
  unit: number, width: number, height: number): number[] {
  const matrix = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const origin = new Vector4(...anchor, 1).applyMatrix4(matrix);
  const x = new Vector4(1 / unit, 0, 0, 0).applyMatrix4(matrix);
  const y = new Vector4(0, 0, 1 / unit, 0).applyMatrix4(matrix);
  const w = Math.abs(origin.w) > 1e-8 ? origin.w : 1e-8;
  return [
    (x.x - origin.x / w * x.w) * width / (2 * w), -(x.y - origin.y / w * x.w) * height / (2 * w), 0, x.w / w,
    (y.x - origin.x / w * y.w) * width / (2 * w), -(y.y - origin.y / w * y.w) * height / (2 * w), 0, y.w / w,
    0, 0, 1, 0, 0, 0, 0, 1,
  ];
}
