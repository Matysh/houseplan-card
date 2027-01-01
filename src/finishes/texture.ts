import { applySample } from './library';
import { sampleFor } from './samples';
import { textureDetail } from './relief';
import { finishCellDimensions, type SurfaceFinish } from '../surface-finish';

type Painter = CanvasRenderingContext2D;

function noise(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

function tint(value: number): string {
  return value < 0 ? 'rgba(0,0,0,' + -value + ')' : 'rgba(255,255,255,' + value + ')';
}

function block(ctx: Painter, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function drawHexagons(ctx: Painter, finish: SurfaceFinish, side: number): void {
  const radius = side / Math.sqrt(3);
  const width = finishCellDimensions(finish)?.[0] ?? 30;
  ctx.save();
  ctx.scale(1, 1 / Math.sqrt(3));
  ctx.strokeStyle = finish.joint?.color ?? '#d0d0cc';
  ctx.lineWidth = Math.max(.1, (finish.joint?.mm ?? 0) * side / (10 * width));
  for (let row = -1; row <= 3; row++) {
    for (let column = -1; column <= 2; column++) {
      const x = (column + (row & 1) / 2) * side, y = row * 1.5 * radius;
      ctx.beginPath();
      for (let point = 0; point < 6; point++) {
        const angle = point * Math.PI / 3;
        ctx.lineTo(x + radius * Math.sin(angle), y + radius * Math.cos(angle));
      }
      ctx.closePath();
      if (finish.joint?.mm) ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCells(ctx: Painter, finish: SurfaceFinish, side: number, image?: CanvasImageSource): void {
  const cell = side / 2;
  const [width, height] = finishCellDimensions(finish) ?? [30, 30];
  const joint = (finish.joint?.mm ?? 0) / 10;
  const gapX = Math.min(cell - 1, cell * joint / width), gapY = Math.min(cell - 1, cell * joint / height);
  if (gapX || gapY) block(ctx, finish.joint?.color ?? '#d0d0cc', 0, 0, side, side);
  for (let row = 0; row < 2; row++) {
    for (let column = -1; column < 3; column++) {
      const x = (column + (row && finish.layout === 'half' ? .5 : 0)) * cell + gapX / 2;
      const y = row * cell + gapY / 2, w = cell - gapX, h = cell - gapY;
      if (image) {
        ctx.drawImage(image, x, y, w, h);
        continue;
      }
      block(ctx, finish.color ?? '#e8e4de', x, y, w, h);
      const wrappedColumn = ((column % 2) + 2) % 2;
      const shade = noise(21 + row * 571 + wrappedColumn * 773)();
      if (finish.material === 'tile') block(ctx, tint((shade - .55) * .08), x, y, w, h);
    }
  }
}

/** Draw the same repeating source for the material picker and any 3D surface. */
export function drawFinishTile(document: Document, finish: SurfaceFinish, image?: CanvasImageSource,
  side = 256): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const sample = sampleFor(finish);
  // A readback from a GPU canvas waits for every shader the page is linking.
  const ctx = canvas.getContext('2d', { willReadFrequently: !!sample });
  if (!ctx) return canvas;
  block(ctx, finish.color ?? '#e8e4de', 0, 0, side, side);
  switch (finish.material) {
    case 'tile':
      if (finish.variant === 'hexagon') drawHexagons(ctx, finish, side);
      else drawCells(ctx, finish, side);
      textureDetail(ctx, finish, side);
      break;
    case 'brick':
    case 'image':
      drawCells(ctx, finish, side, image);
      break;
  }
  if (sample) applySample(ctx, finish, sample);
  return canvas;
}
