import { Mesh, Vector3 } from 'three';
import type { LoadedModelAsset } from './model-assets';

type Point = readonly [number, number, number];

function trace(path: Path2D, points: readonly Point[]): void {
  if (points.length < 3) return;
  const [a, b, c] = points;
  const clockwise = (b[0] - a[0]) * (c[2] - a[2]) > (c[0] - a[0]) * (b[2] - a[2]);
  path.moveTo(a[0], a[2]);
  for (let i = 1; i < points.length; i++) {
    const point = points[clockwise ? i : points.length - i];
    path.lineTo(point[0], point[2]);
  }
  path.closePath();
}

function below(points: readonly Point[], height: number): Point[] {
  const clipped: Point[] = [];
  let previous = points[points.length - 1];
  for (const point of points) {
    if ((point[1] <= height) !== (previous[1] <= height)) {
      const t = (height - previous[1]) / (point[1] - previous[1]);
      clipped.push([previous[0] + (point[0] - previous[0]) * t, height,
        previous[2] + (point[2] - previous[2]) * t]);
    }
    if (point[1] <= height) clipped.push(point);
    previous = point;
  }
  return clipped;
}

/** Project the loaded mesh once into two small CPU bitmaps. Clipping the
 * second projection near the bottom retains separate contacts under legs. */
export function prepareStockModelShadows(asset: LoadedModelAsset): void {
  const [x, y, z] = asset.min;
  const [w, h, d] = asset.size;
  if (!(w > 0 && h > 0 && d > 0)) return;
  const silhouette = new Path2D(), contacts = new Path2D();
  const floor = y + h * .025;
  asset.scene.traverseVisible(object => {
    if (!(object instanceof Mesh)) return;
    const geometry = object.geometry;
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const count = index?.count ?? position?.count ?? 0;
    if (!position || count < 3) return;
    const world = new Vector3();
    const points = Array.from({ length: position.count }, (_, i): Point => {
      world.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
      return [world.x, world.y, world.z];
    });
    for (let i = 0; i + 2 < count; i += 3) {
      const triangle = [points[index ? index.getX(i) : i],
        points[index ? index.getX(i + 1) : i + 1], points[index ? index.getX(i + 2) : i + 2]];
      trace(silhouette, triangle);
      if (triangle.some(point => point[1] <= floor)) trace(contacts, below(triangle, floor));
    }
  });
  const density = 128 / Math.max(w, d);
  const paint = (path: Path2D): HTMLCanvasElement | undefined => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * density));
    canvas.height = Math.max(1, Math.round(d * density));
    const context = canvas.getContext('2d');
    if (!context) return undefined;
    context.setTransform(canvas.width / w, 0, 0, canvas.height / d, -x * canvas.width / w, -z * canvas.height / d);
    context.fillStyle = 'rgb(28,32,38)';
    context.fill(path);
    return canvas;
  };
  asset.shadowMask = paint(silhouette);
  asset.contactMask = paint(contacts);
}
