/** #2166: the soft shadows that tie a floor and the models around it to the background.
 * Everything is painted into one plan-space texture below the floor: no extra draw,
 * no visible ground, and nothing that depends on the camera. */
import { Mesh, Vector3 } from 'three';
import { pointInPhysicalGeometry } from './physical-geometry';
import { RENDER_UNITS_PER_CM as cm } from './physical-coordinates';
import { sunDirOnPlan } from './sun';
import type { PlacedModel } from './lab-models';
import type { LoadedModelAsset } from './model-assets';
import type { WindowSource } from './plan-3d-sky';
import type { IsoOpeningBasis } from './iso-openings';

type Point = readonly [number, number];
type Polygon = readonly (readonly Point[])[];

/** Sunlight that reaches the ground. `direction` is the plan vector towards the sun. */
export interface ExteriorSun { direction: Point; elevation: number; power: number; haze: number }
/** Present in View only. Without `sun` the contact shadow stands alone. */
export interface ExteriorLight { sun?: ExteriorSun }

/** The Moon lights rooms but casts nothing outside, and an unknown north has no honest direction. */
export function exteriorSunOf(source: WindowSource | undefined, north: number | null): ExteriorSun | undefined {
  if (!source || source.lunar || north === null || !(source.elevation > 0) || !(source.intensity > 0)) return;
  return { direction: sunDirOnPlan(source.azimuth, north), elevation: source.elevation,
    power: source.intensity, haze: source.haze };
}

const INK = [20, 28, 43, 255];
const LONGEST = 2.4;
/** Plan offset of the shadow per unit of height. The cotangent is eased into a fixed
 * limit, so a low sun never stretches a shadow beyond the surroundings of the house. */
export function shadowSlope(sun: ExteriorSun | undefined): Point {
  if (!sun) return [0, 0];
  const length = LONGEST * Math.tanh(1 / (LONGEST * Math.tan(sun.elevation * Math.PI / 180)));
  return [-sun.direction[0] * length, -sun.direction[1] * length];
}

export interface OutdoorModel {
  asset: LoadedModelAsset; x: number; y: number; angle: number;
  scale: PlacedModel['scale'];
  /** Signed by reflection. */
  width: number; depth: number;
  /** Half of the turned bounds. */
  rx: number; ry: number; bottom: number; top: number;
}

/** Models that stand outside or cross the outline. They keep their authored placement:
 * instancing and the camera-dependent batches have no part in a shadow. */
export function outdoorModels(placed: readonly PlacedModel[], floor: readonly Polygon[],
  planWidth: number, planHeight: number): OutdoorModel[] {
  const result: OutdoorModel[] = [];
  for (const { shape, asset, scale } of placed) {
    if (shape.elevation_cm < 0 || !asset.size.every(n => n > 0)) continue;
    const x = (shape.x + shape.w / 2) * planWidth, y = (shape.y + shape.h / 2) * planHeight;
    const width = asset.size[0] * scale[0], depth = asset.size[2] * scale[2], bottom = shape.elevation_cm * cm;
    const angle = (shape.angle ?? 0) * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const sides = [-.5, 0, .5];
    const indoors = sides.every(a => sides.every(b => pointInPhysicalGeometry(
      [x + a * width * c - b * depth * s, y + a * width * s + b * depth * c], floor as never)));
    if (indoors) continue;
    result.push({ asset, x, y, angle, scale, width, depth,
      rx: (Math.abs(width * c) + Math.abs(depth * s)) / 2, ry: (Math.abs(width * s) + Math.abs(depth * c)) / 2,
      bottom, top: bottom + asset.size[1] * scale[1] });
  }
  return result;
}

const castBlur = (model: OutdoorModel, slope: Point) =>
  cm * 2 + model.top * (.046 + .023 * Math.hypot(slope[0], slope[1]));
const CONTACT_MARGIN = 65 * cm, CONTACT_REACH = 60 * cm;

/** What stands on the floor and how high. A terrace without walls casts no house-sized shadow. */
export interface HouseBody { polygons: readonly Polygon[]; height: number }
interface Masonry {
  walls: unknown; wallHeightFootprints?: readonly { height: number; geometry: unknown }[];
  openings: readonly Pick<IsoOpeningBasis, 'type' | 'wallHeight' | 'face'>[];
}
/** The authored wall heights, so lowering walls for the camera leaves the shadow alone.
 * Doors, windows and gates close their gap; only an open passage lets the light through. */
export function houseBodies({ walls, wallHeightFootprints, openings }: Masonry, wallHeight: number): HouseBody[] {
  const masonry = wallHeightFootprints?.length
    ? wallHeightFootprints.map(({ geometry, height }) => ({ polygons: geometry as readonly Polygon[], height }))
    : [{ polygons: walls as readonly Polygon[], height: wallHeight }];
  return [...masonry, ...openings.filter(opening => opening.type !== 'passage').map(({ wallHeight: height, face }) =>
    ({ polygons: [[[face.selectedStart, face.selectedEnd, face.oppositeEnd, face.oppositeStart]]], height }))];
}

export interface GroundShadowInput {
  floor: readonly Polygon[]; scale: number; house: readonly HouseBody[];
  /** Nothing below the floor, for a layer that is painted over a plan image. */
  outside: boolean;
  /** Absent in editors and with contrast colours: only the plain halo of the floor remains. */
  light?: ExteriorLight; models: readonly OutdoorModel[];
}
export interface GroundBounds { x: number; y: number; w: number; h: number }

/** Every soft edge has to end inside the texture, also that of a model taller than the house. */
export function groundShadowBounds({ floor, scale, house, light, models }: GroundShadowInput): GroundBounds | undefined {
  const sun = light?.sun, slope = shadowSlope(sun);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const include = (x: number, y: number, rx: number, ry: number) => {
    minX = Math.min(minX, x - rx); maxX = Math.max(maxX, x + rx);
    minY = Math.min(minY, y - ry); maxY = Math.max(maxY, y + ry);
  };
  const near = Math.max(scale * 20, light ? CONTACT_MARGIN : 0);
  for (const polygon of floor) for (const ring of polygon) for (const [x, y] of ring) include(x, y, near, near);
  if (sun) {
    // A fence or a column stands apart from the floor, so the foot of a wall counts as well as
    // the end of its shadow. All walls are softened together, by the blur of the highest.
    const blur = 3 * houseBlur(sun, slope, highest(house));
    for (const { polygons, height } of house) for (const polygon of polygons) for (const ring of polygon) for (const [x, y] of ring) {
      include(x, y, blur, blur);
      include(x + slope[0] * height, y + slope[1] * height, blur, blur);
    }
  }
  for (const model of models) {
    include(model.x, model.y, model.rx + near, model.ry + near);
    if (!sun) continue;
    const blur = 3 * castBlur(model, slope);
    include(model.x + slope[0] * model.top, model.y + slope[1] * model.top, model.rx + blur, model.ry + blur);
  }
  const bounds = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  return bounds.w > 0 && bounds.h > 0 && Number.isFinite(bounds.w + bounds.h) ? bounds : undefined;
}

const highest = (house: readonly HouseBody[]) => house.reduce((top, { height }) => Math.max(top, height), 0);
const houseBlur = (sun: ExteriorSun, slope: Point, height: number) =>
  height * (.07 + .075 * sun.haze + .048 * Math.hypot(slope[0], slope[1]));

/** Three box passes approximate a Gaussian. Colour is constant, so only coverage is filtered. */
export function blurAlpha(data: Uint8ClampedArray, width: number, height: number, sigma: number): void {
  const radius = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2)), size = radius * 2 + 1;
  const line = new Float32Array(Math.max(width, height));
  const sweep = (start: number, step: number, count: number) => {
    let sum = 0;
    for (let i = 0; i < count; i++) line[i] = data[start + i * step];
    for (let i = 0; i < Math.min(radius, count); i++) sum += line[i];
    for (let i = 0; i < count; i++) {
      if (i + radius < count) sum += line[i + radius];
      if (i > radius) sum -= line[i - radius - 1];
      data[start + i * step] = sum / size;
    }
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < height; y++) sweep(y * width * 4 + 3, 4, width);
    for (let x = 0; x < width; x++) sweep(x * 4 + 3, width * 4, height);
  }
}

/** `area` is where the unblurred shape lies. Without it the shape may be anywhere. */
type Brush = (sigma: number, alpha: number, ink: string, draw: (context: CanvasRenderingContext2D) => void, area?: GroundBounds) => void;

/** `sigma` is in plan units. WebKit has no canvas filter: there the shape is drawn on a coarse
 * layer, blurred by hand and enlarged, which costs little because a wide blur has no detail. */
function softBrush(context: CanvasRenderingContext2D, density: number): Brush {
  const { canvas } = context;
  if ('filter' in context) return (sigma, alpha, ink, draw) => {
    context.save();
    context.filter = `blur(${Math.max(.85, sigma * density)}px)`;
    context.globalAlpha = alpha;
    context.fillStyle = ink;
    draw(context);
    context.restore();
  };
  const target = context as CanvasRenderingContext2D;
  return (sigma, alpha, ink, draw, area) => {
    const pixels = Math.max(.85, sigma * density), reduce = Math.min(1, 2 / pixels), m = target.getTransform();
    // A model needs only its own surroundings, however large the plot is.
    const reach = 3 * pixels + 3;
    const x = area ? Math.max(0, Math.floor(area.x * m.a + m.e - reach)) : 0;
    const y = area ? Math.max(0, Math.floor(area.y * m.d + m.f - reach)) : 0;
    const w = (area ? Math.min(canvas.width, Math.ceil((area.x + area.w) * m.a + m.e + reach)) : canvas.width) - x;
    const h = (area ? Math.min(canvas.height, Math.ceil((area.y + area.h) * m.d + m.f + reach)) : canvas.height) - y;
    if (w <= 0 || h <= 0) return;
    const layer = canvas.ownerDocument.createElement('canvas');
    layer.width = Math.max(1, Math.ceil(w * reduce));
    layer.height = Math.max(1, Math.ceil(h * reduce));
    const paint = layer.getContext('2d', { willReadFrequently: true });
    if (!paint) return;
    const kx = layer.width / w, ky = layer.height / h;
    paint.setTransform(m.a * kx, 0, 0, m.d * ky, (m.e - x) * kx, (m.f - y) * ky);
    draw(paint);
    paint.setTransform(1, 0, 0, 1, 0, 0);
    // Only coverage is blurred. The ink is laid over it afterwards, also where the layer was empty.
    const image = paint.getImageData(0, 0, layer.width, layer.height);
    blurAlpha(image.data, layer.width, layer.height, pixels * reduce);
    paint.putImageData(image, 0, 0);
    paint.globalCompositeOperation = 'source-in';
    paint.fillStyle = ink;
    paint.fillRect(0, 0, layer.width, layer.height);
    target.save();
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.globalAlpha = alpha;
    target.drawImage(layer, x, y, w, h);
    target.restore();
    // WebKit keeps the memory of a dropped canvas until it is collected.
    layer.width = layer.height = 0;
  };
}

/** Mark the pixels of one triangle, whichever way it winds. A triangle smaller than a pixel
 * still marks one, or a finely meshed body would dissolve. */
export function stampTriangle(cover: Uint8Array, width: number, height: number, p: ArrayLike<number>): void {
  const top = Math.max(0, Math.ceil(Math.min(p[1], p[3], p[5]) - .5));
  const bottom = Math.min(height - 1, Math.floor(Math.max(p[1], p[3], p[5]) - .5));
  let hit = false;
  for (let row = top; row <= bottom; row++) {
    const y = row + .5;
    let left = Infinity, right = -Infinity;
    for (let i = 0; i < 6; i += 2) {
      const j = (i + 2) % 6, y0 = p[i + 1], y1 = p[j + 1];
      if (y0 === y1 || y < Math.min(y0, y1) || y > Math.max(y0, y1)) continue;
      const x = p[i] + (p[j] - p[i]) * (y - y0) / (y1 - y0);
      left = Math.min(left, x); right = Math.max(right, x);
    }
    const from = Math.max(0, Math.ceil(left - .5)), to = Math.min(width - 1, Math.floor(right - .5));
    if (from > to) continue;
    hit = true;
    cover.fill(1, row * width + from, row * width + to + 1);
  }
  if (hit) return;
  const x = Math.floor((p[0] + p[2] + p[4]) / 3), y = Math.floor((p[1] + p[3] + p[5]) / 3);
  if (x >= 0 && y >= 0 && x < width && y < height) cover[y * width + x] = 1;
}

/** The footprint of a model together with its shadow along `slope`, before softening. */
function modelArea(model: OutdoorModel, slope: Point): GroundBounds {
  const dx = slope[0] * model.top, dy = slope[1] * model.top;
  return { x: model.x - model.rx + Math.min(0, dx), y: model.y - model.ry + Math.min(0, dy),
    w: 2 * model.rx + Math.abs(dx), h: 2 * model.ry + Math.abs(dy) };
}

/** Flatten the turned triangles along the light into a small local mask. They overlap
 * there as plain coverage; the mask is softened once, so nothing darkens twice. Stamping
 * keeps a heavy imported model cheap, where a canvas path of its triangles would stall. */
function projectModel(document: Document, model: OutdoorModel, slope: Point, density: number) {
  const { x: left, y: top, w, h } = modelArea(model, slope);
  const k = Math.min(384 / Math.max(w, h), density * 1.5);
  const mask = document.createElement('canvas');
  mask.width = Math.max(1, Math.ceil(w * k));
  mask.height = Math.max(1, Math.ceil(h * k));
  const ink = mask.getContext('2d');
  if (!ink) return;
  const cover = new Uint8Array(mask.width * mask.height), corners = new Float64Array(6);
  const { min, size, scene } = model.asset;
  const c = Math.cos(model.angle), s = Math.sin(model.angle), v = new Vector3();
  scene.updateMatrixWorld(true);
  scene.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const position = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
    if (!position) return;
    const flat = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const a = (v.x - min[0] - size[0] / 2) * model.scale[0], b = (v.z - min[2] - size[2] / 2) * model.scale[2];
      const height = model.bottom + (v.y - min[1]) * model.scale[1];
      flat[i * 2] = (model.x - left + a * c - b * s + slope[0] * height) * k;
      flat[i * 2 + 1] = (model.y - top + a * s + b * c + slope[1] * height) * k;
    }
    const count = index?.count ?? position.count;
    for (let i = 0; i + 2 < count; i += 3) {
      for (let j = 0; j < 3; j++) {
        const at = 2 * (index ? index.getX(i + j) : i + j);
        corners[j * 2] = flat[at];
        corners[j * 2 + 1] = flat[at + 1];
      }
      stampTriangle(cover, mask.width, mask.height, corners);
    }
  });
  const pixels = ink.createImageData(mask.width, mask.height);
  for (let i = 0; i < cover.length; i++) if (cover[i]) pixels.data.set(INK, i * 4);
  ink.putImageData(pixels, 0, 0);
  return (context: CanvasRenderingContext2D) => context.drawImage(mask, left, top, mask.width / k, mask.height / k);
}

function paintModel(document: Document, brush: Brush, model: OutdoorModel, slope: Point, density: number, strength: number): void {
  const ink = '#141c2b', { shadowMask, contactMask } = model.asset, foot = modelArea(model, [0, 0]);
  if (strength > 0) {
    const cast = projectModel(document, model, slope, density);
    if (cast) brush(castBlur(model, slope), .44 * strength, ink, cast, modelArea(model, slope));
  }
  if (model.bottom >= CONTACT_REACH) return;
  const lift = model.bottom / CONTACT_REACH;
  const under = (mask: HTMLCanvasElement) => (context: CanvasRenderingContext2D) => {
    const w = Math.abs(model.width), h = Math.abs(model.depth);
    context.translate(model.x, model.y);
    context.rotate(model.angle);
    context.scale(Math.sign(model.width), Math.sign(model.depth));
    context.drawImage(mask, -w / 2, -h / 2, w, h);
  };
  if (shadowMask?.width) brush((14 + lift * 16) * cm, .43 * (1 - lift), 'rgb(28,32,38)', under(shadowMask), foot);
  else {
    const body = projectModel(document, model, [0, 0], density);
    if (body) brush(castBlur(model, [0, 0]), .45 * (1 - lift), ink, body, foot);
  }
  if (contactMask?.width && lift < .25) brush((2.4 + lift * 12) * cm, .85 * (1 - lift * 4), 'rgb(28,32,38)', under(contactMask), foot);
}

export function paintGroundShadow(document: Document, input: GroundShadowInput): { canvas: HTMLCanvasElement; bounds: GroundBounds } | undefined {
  const { floor, scale, house, outside, light, models } = input, sun = light?.sun;
  const bounds = groundShadowBounds(input);
  if (!bounds) return;
  const { x, y, w, h } = bounds;
  const density = Math.min(2, (light ? 1536 : 1024) / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * density);
  canvas.height = Math.ceil(h * density);
  const context = canvas.getContext('2d');
  if (!context) return;
  context.setTransform(canvas.width / w, 0, 0, canvas.height / h, -x * canvas.width / w, -y * canvas.height / h);
  const outline = new Path2D();
  for (const polygon of floor) for (const ring of polygon) {
    ring.forEach(([px, py], i) => i ? outline.lineTo(px, py) : outline.moveTo(px, py));
    outline.closePath();
  }
  const brush = softBrush(context, density), slope = shadowSlope(sun);
  const fill = (path: Path2D, rule?: CanvasFillRule) => (target: CanvasRenderingContext2D) => target.fill(path, rule);
  const strength = sun ? Math.min(1, Math.sqrt(sun.power) * 1.18) * (1 - .3 * sun.haze) : 0;
  if (sun && house.length) {
    const blur = houseBlur(sun, slope, highest(house));
    // Extrude each wall edge along the light. Equal winding unites the strips,
    // so corners are not darkened twice.
    const extrude = (share: number) => {
      const shape = new Path2D();
      for (const { polygons, height } of house) {
        const dx = slope[0] * height, dy = slope[1] * height;
        for (const polygon of polygons) for (const ring of polygon) for (let i = 0; i < ring.length; i++) {
          let a = ring[i], b = ring[(i + 1) % ring.length];
          if ((b[0] - a[0]) * dy < (b[1] - a[1]) * dx) [a, b] = [b, a];
          shape.moveTo(a[0], a[1]);
          shape.lineTo(b[0], b[1]);
          shape.lineTo(b[0] + dx * share, b[1] + dy * share);
          shape.lineTo(a[0] + dx * share, a[1] + dy * share);
          shape.closePath();
        }
      }
      return shape;
    };
    brush(blur, strength * .38, 'rgb(27,35,54)', fill(extrude(1)));
    brush(blur * .67, strength * .12, 'rgb(27,35,54)', fill(extrude(.47)));
    context.globalCompositeOperation = 'destination-out';
    context.fillStyle = '#000';
    context.fill(outline, 'evenodd');
    context.globalCompositeOperation = 'source-over';
  }
  const clipOutside = () => {
    const exterior = new Path2D(outline);
    exterior.rect(x, y, w, h);
    context.clip(exterior, 'evenodd');
  };
  if (outside) clipOutside();
  brush(Math.max(5 * scale, 1 / density), .24, 'rgb(25,40,51)', fill(outline, 'evenodd'));
  if (light) {
    // The floor owns everything inside its outline, including the indoor half of
    // the contact shadow under a model on the threshold.
    if (!outside) clipOutside();
    // A tight seam at the foundation inside a softer halo.
    for (const [reach, alpha] of [[15, .34], [4, .58]] as const)
      brush(Math.max(reach * cm, 1 / density), alpha, 'rgb(14,20,30)', fill(outline, 'evenodd'));
    for (const model of models) paintModel(document, brush, model, slope, density, strength);
  }
  return { canvas, bounds };
}
