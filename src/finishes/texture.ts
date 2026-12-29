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

function grain(ctx: Painter, side: number, amount: number, rand: () => number): void {
  const frame = ctx.getImageData(0, 0, side, side);
  const bytes = frame.data;
  for (let index = 0; index < bytes.length; index += 4) {
    const tone = (rand() + rand() - 1) * amount;
    for (let channel = 0; channel < 3; channel++) bytes[index + channel] += tone;
  }
  ctx.putImageData(frame, 0, 0);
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

function drawCells(ctx: Painter, finish: SurfaceFinish, side: number, rand: () => number, image?: CanvasImageSource): void {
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
      block(ctx, tint((shade - .55) * (finish.material === 'brick' ? .32 : .08)), x, y, w, h);
      block(ctx, tint(-.14), x, y + h - 1, w, 1);
    }
  }
  if (finish.material === 'brick') grain(ctx, side, 30, rand);
}

function drawWood(ctx: Painter, finish: SurfaceFinish, side: number, rand: () => number): void {
  const base = finish.color ?? '#d8b688';
  const plank = (x: number, y: number, w: number, h: number, seed: number) => {
    const local = noise(seed);
    block(ctx, base, x, y, w, h);
    block(ctx, tint((local() - .56) * .22), x, y, w, h);
    block(ctx, tint(-.27), x, y, w, 1.25);
    for (let line = 0; line < h / 3; line++) {
      const level = y + local() * h, start = x + local() * w;
      ctx.beginPath();
      ctx.moveTo(start, level);
      ctx.lineTo(Math.min(x + w, start + local() * w), level);
      ctx.strokeStyle = tint((local() - .63) * .18);
      ctx.stroke();
    }
  };
  if (finish.variant === 'herringbone') {
    const size = side / 8;
    ctx.save();
    ctx.translate(side / 2, side / 2);
    ctx.rotate(Math.PI / 4);
    ctx.scale(Math.SQRT2, Math.SQRT2);
    for (let run = -14; run < 14; run++) {
      for (let row = -3; row <= 3; row++) {
        const x = (run + row * 4) * size, y = (-run + row * 4) * size;
        plank(x, y, 4 * size, size, Math.abs(run % 4) * 157);
        ctx.save();
        ctx.translate(x + 5 * size, y);
        ctx.rotate(Math.PI / 2);
        plank(0, 0, 4 * size, size, Math.abs((run + 1) % 4) * 157);
        ctx.restore();
      }
    }
    ctx.restore();
  } else {
    const rows = finish.variant === 'laminate' ? 7 : 4;
    for (let row = 0; row < rows; row++) {
      for (const column of [-1, 0, 1])
        plank((column + (row % 3) / 3) * side, row * side / rows, side, side / rows, row + 315);
    }
  }
  grain(ctx, side, 10, rand);
}

function drawMarble(ctx: Painter, side: number): void {
  const frame = ctx.getImageData(0, 0, side, side);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const u = x * 2 * Math.PI / side, v = y * 2 * Math.PI / side;
      const twist = Math.sin(u + v) + .6 * Math.sin(4 * u - 3 * v) + .14 * Math.cos(12 * u + 4 * v);
      const vein = Math.abs(Math.sin(u - 2 * v + .74 * twist));
      const tone = -48 * Math.exp(-32 * vein) - 18 * Math.exp(-6 * vein) + 9 * Math.sin(u + 2 * v + twist);
      for (let channel = 0; channel < 3; channel++) frame.data[(y * side + x) * 4 + channel] += tone;
    }
  }
  ctx.putImageData(frame, 0, 0);
}

function drawWallpaper(ctx: Painter, variant: string | undefined, side: number): void {
  if (variant === 'stripe') {
    for (let column = 0; column < 4; column++) {
      block(ctx, tint(-.14), column * side / 4, 0, side / 10, side);
      block(ctx, tint(.42), column * side / 4 + side / 10, 0, side / 80, side);
    }
  }
  if (variant === 'pattern') {
    const step = side / 4;
    for (let row = -1; row <= 4; row++) {
      for (let column = -1; column <= 4; column++) {
        ctx.save();
        ctx.translate((column + (row & 1) / 2) * step, row * step);
        ctx.fillStyle = tint(.38);
        for (let petal = 0; petal < 4; petal++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(-step / 5, -step / 6, -step / 8, -step / 3, 0, -step / 2.5);
          ctx.bezierCurveTo(step / 8, -step / 3, step / 5, -step / 6, 0, 0);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }
}

/** Draw the same repeating source for the material picker and any 3D surface. */
export function drawFinishTile(document: Document, finish: SurfaceFinish, image?: CanvasImageSource,
  side = 256): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  block(ctx, finish.color ?? '#e8e4de', 0, 0, side, side);
  const rand = noise(677);
  switch (finish.material) {
    case 'tile':
      if (finish.variant === 'hexagon') drawHexagons(ctx, finish, side);
      else drawCells(ctx, finish, side, rand);
      break;
    case 'brick':
    case 'image':
      drawCells(ctx, finish, side, rand, image);
      break;
    case 'wood':
      drawWood(ctx, finish, side, rand);
      break;
    case 'wallpaper':
      drawWallpaper(ctx, finish.variant, side);
      grain(ctx, side, 13, rand);
      break;
    case 'stone':
      if (finish.variant === 'rough') grain(ctx, side, 48, rand);
      else drawMarble(ctx, side);
      break;
    case 'metal':
      for (let y = 0; y < side; y++) block(ctx, tint((rand() - .5) * .13 + .055 * Math.sin(y * 4 * Math.PI / side)), 0, y, side, 1);
      break;
    case 'plaster':
      grain(ctx, side, finish.variant === 'decorative' ? 44 : 22, rand);
      break;
    case 'concrete':
      grain(ctx, side, 25, rand);
      break;
    case 'carpet':
      grain(ctx, side, 72, rand);
      break;
  }
  return canvas;
}
