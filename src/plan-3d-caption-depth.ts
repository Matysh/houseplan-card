type Rect = { x: number; y: number; w: number; h: number };

/** Extrude the antialiased glyph contour, including holes. The cached sides
 * are world geometry, so orbiting needs neither DOM shadows nor new rasters. */
export function captionSides(image: Pick<ImageData, 'data' | 'width' | 'height'>,
  bounds: Rect, anchor: readonly number[], unit: number, depth: number, out: number[]): void {
  const { data, width, height } = image;
  const cut = 127.5;
  const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3];
  const segment = (a: number[], b: number[]) => {
    const ax = anchor[0] + (bounds.x + a[0] * bounds.w / width) / unit;
    const az = anchor[2] + (bounds.y + a[1] * bounds.h / height) / unit;
    const bx = anchor[0] + (bounds.x + b[0] * bounds.w / width) / unit;
    const bz = anchor[2] + (bounds.y + b[1] * bounds.h / height) / unit;
    const top = anchor[1], bottom = top - depth / unit;
    out.push(ax, top, az, bx, top, bz, ax, bottom, az,
      bx, top, bz, bx, bottom, bz, ax, bottom, az);
  };
  for (let y = 0; y < height - 1; y++) for (let x = 0; x < width - 1; x++) {
    const a = alpha(x, y), b = alpha(x + 1, y), c = alpha(x + 1, y + 1), d = alpha(x, y + 1);
    const mask = Number(a >= cut) | (Number(b >= cut) << 1) | (Number(c >= cut) << 2) | (Number(d >= cut) << 3);
    if (mask === 0 || mask === 15) continue;
    const values = [a, b, c, d];
    const points = [[x + .5, y + .5], [x + 1.5, y + .5], [x + 1.5, y + 1.5], [x + .5, y + 1.5]];
    const crossings: number[][] = [];
    for (let edge = 0; edge < 4; edge++) {
      const next = (edge + 1) % 4, a = values[edge], b = values[next];
      if ((a >= cut) === (b >= cut)) continue;
      const t = (cut - a) / (b - a);
      crossings.push([points[edge][0] + t * (points[next][0] - points[edge][0]),
        points[edge][1] + t * (points[next][1] - points[edge][1])]);
    }
    if (crossings.length === 2) segment(crossings[0], crossings[1]);
    else {
      const connected = values.reduce((sum, value) => sum + value, 0) / 4 >= cut;
      if ((mask === 5) === connected) {
        segment(crossings[0], crossings[1]); segment(crossings[2], crossings[3]);
      } else {
        segment(crossings[0], crossings[3]); segment(crossings[1], crossings[2]);
      }
    }
  }
}
