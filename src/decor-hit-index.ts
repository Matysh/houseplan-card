import { orderEditorHits } from './editor-hit-order';

type Box = { left: number; top: number; right: number; bottom: number };
export type EditorPoint = { x: number; y: number };
type Part = { id: string; node: SVGGraphicsElement; box: Box; paint: number; margin: boolean;
  contains(point: EditorPoint): boolean; probes(): EditorPoint[] };
export type DecorHit = { id: string; nodes: SVGGraphicsElement[]; box: Box; parts: Part[]; paint: number };

const inside = (a: Box, p: EditorPoint): boolean => p.x >= a.left && p.x <= a.right && p.y >= a.top && p.y <= a.bottom;
const union = (a: Box, b: Box): Box => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) });
const inflate = (box: Box, d: number): Box => ({ left: box.left - d, top: box.top - d, right: box.right + d, bottom: box.bottom + d });

type HitBranch = { box: Box; parts?: Part[]; children?: [HitBranch, HitBranch] };
function branch(parts: Part[]): HitBranch {
  const box = parts.map(p => p.box).reduce(union);
  if (parts.length <= 8) return { box, parts };
  const x = box.right - box.left >= box.bottom - box.top;
  parts.sort((a, b) => x ? a.box.left + a.box.right - b.box.left - b.box.right : a.box.top + a.box.bottom - b.box.top - b.box.bottom);
  const mid = Math.floor(parts.length / 2);
  return { box, children: [branch(parts.slice(0, mid)), branch(parts.slice(mid))] };
}
function query(tree: HitBranch, point: EditorPoint, hits: Part[]): void {
  if (!inside(tree.box, point)) return;
  if (tree.parts) {
    for (const part of tree.parts) if (inside(part.box, point) && part.contains(point)) hits.push(part);
  } else tree.children?.forEach(child => query(child, point, hits));
}

type AlphaMask = { width: number; height: number; data: Uint8ClampedArray };
class DecorImageAlpha {
  private readonly images = new Map<string, AlphaMask | null>();
  private epoch = 0;
  get generation(): number { return this.epoch; }
  constructor(private readonly onChange: () => void) {}
  private changed(): void { this.epoch++; this.onChange(); }
  contains(node: SVGImageElement, x: number, y: number): boolean {
    const source = node.href.baseVal;
    if (!source) return false;
    if (!this.images.has(source)) {
      if (this.images.size === 64) {
        const oldest = this.images.keys().next().value!;
        const decoded = this.images.get(oldest);
        this.images.delete(oldest);
        if (decoded) this.changed();
      }
      this.images.set(source, null);
      const image = new Image();
      image.onload = () => {
        if (!this.images.has(source) || !image.naturalWidth || !image.naturalHeight) return;
        const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
        const surface = document.createElement('canvas');
        surface.width = Math.max(1, Math.round(image.naturalWidth * scale));
        surface.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const paint = surface.getContext('2d', { willReadFrequently: true });
        if (!paint) return;
        try {
          paint.drawImage(image, 0, 0, surface.width, surface.height);
          this.images.set(source, { width: surface.width, height: surface.height,
            data: paint.getImageData(0, 0, surface.width, surface.height).data });
          this.changed();
        } catch { /* An unreadable image still owns its editable frame. */ }
      };
      image.src = source;
    }
    const mask = this.images.get(source);
    if (!mask) return true;
    const px = Math.min(mask.width - 1, Math.floor(x * mask.width));
    const py = Math.min(mask.height - 1, Math.floor(y * mask.height));
    return mask.data[(py * mask.width + px) * 4 + 3] > 4;
  }
}

function measure(node: SVGGraphicsElement, id: string, paint: number, alpha: DecorImageAlpha): Part | null {
  const matrix = node.getScreenCTM();
  if (!matrix || node.classList.contains('derasehit')) return null;
  const silhouette = node.classList.contains('dfurniturefill');
  const margin = !silhouette && (node.classList.contains('dselecthit') || node.classList.contains('dfurniturehit'));
  const style = getComputedStyle(node);
  if (style.visibility === 'hidden' || Number(style.opacity) === 0) return null;
  const geometry = node instanceof SVGGeometryElement ? node : null;
  const fill = silhouette || style.fill !== 'none' && Number(style.fillOpacity) > 0;
  const stroke = !silhouette && (margin || style.stroke !== 'none' && Number(style.strokeOpacity) > 0);
  if (geometry && !fill && !stroke) return null;
  const inverse = matrix.inverse(), bbox = node.getBBox();
  const client = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(matrix);
  const corners = [client(bbox.x, bbox.y), client(bbox.x + bbox.width, bbox.y),
    client(bbox.x + bbox.width, bbox.y + bbox.height), client(bbox.x, bbox.y + bbox.height)];
  const width = Number.parseFloat(style.strokeWidth) || 0;
  const scale = style.vectorEffect === 'non-scaling-stroke' ? 1 : Math.max(Math.hypot(matrix.a, matrix.b), Math.hypot(matrix.c, matrix.d));
  const box = inflate({ left: Math.min(...corners.map(p => p.x)), top: Math.min(...corners.map(p => p.y)),
    right: Math.max(...corners.map(p => p.x)), bottom: Math.max(...corners.map(p => p.y)) }, stroke ? width * scale / 2 : 0);
  const contains = (point: EditorPoint): boolean => {
    const local = new DOMPoint(point.x, point.y).matrixTransform(inverse);
    return geometry
      ? fill && geometry.isPointInFill(local) || stroke && geometry.isPointInStroke(local)
      : local.x >= bbox.x && local.x <= bbox.x + bbox.width && local.y >= bbox.y && local.y <= bbox.y + bbox.height
        && (!(node instanceof SVGImageElement) || bbox.width > 0 && bbox.height > 0
          && alpha.contains(node, (local.x - bbox.x) / bbox.width, (local.y - bbox.y) / bbox.height));
  };
  let samples: EditorPoint[] | undefined;
  let sampleGeneration = -1;
  const probes = (): EditorPoint[] => {
    // The projected box is still valid when a PNG mask arrives, but samples
    // qualified by the old (undecoded) alpha must not survive it.
    const generation = node instanceof SVGImageElement ? alpha.generation : -1;
    if (samples && sampleGeneration === generation) return samples;
    sampleGeneration = generation;
    if (!geometry && !(node instanceof SVGImageElement)) return samples = corners;
    // Include both the actual outline and interior witnesses. Outer contours
    // are also checked in the reverse direction to catch enclosed holes.
    const length = geometry?.getTotalLength() ?? 0;
    const points = geometry ? Array.from({ length: 96 }, (_, i) => geometry.getPointAtLength(length * i / 96))
      .map(p => client(p.x, p.y)) : [];
    for (let x = 1; x < 8; x++) for (let y = 1; y < 8; y++) {
      const probe = client(bbox.x + bbox.width * x / 8, bbox.y + bbox.height * y / 8);
      if (contains(probe)) points.push(probe);
    }
    return samples = points;
  };
  return { id, node, box, paint, margin, contains, probes };
}

function encloses(outer: DecorHit, inner: DecorHit): boolean {
  const contains = (hit: DecorHit, p: EditorPoint) => hit.parts.some(part => part.contains(p));
  const inside = inner.parts.flatMap(part => part.probes());
  if (!inside.length || !inside.every(point => contains(outer, point))) return false;
  // A hole or narrow concavity wholly inside the smaller object may escape
  // its boundary probes. Inspect points just to either side of the cover.
  return outer.parts.every(part => part.probes().every(p =>
    [[.25, 0],[-.25, 0],[0, .25],[0, -.25]].every(([x,y]) => {
      const probe = { x: p.x + x, y: p.y + y };
      return !contains(inner, probe) || contains(outer, probe);
    })));
}

/** Camera changes invalidate screen geometry. Local edits rebuild the tree
 * without asking the browser to measure unaffected SVG nodes again. */
export class DecorHitIndex {
  private layer: SVGGraphicsElement | null = null;
  private observer: MutationObserver | undefined;
  private frame = '';
  private dirty = true;
  private measurements = new WeakMap<Element, Part | null>();
  private tree: HitBranch | undefined;
  private readonly owners = new Map<string, DecorHit>();
  private readonly containment = new WeakMap<DecorHit, WeakMap<DecorHit, boolean>>();
  private readonly alpha = new DecorImageAlpha(() => { this.dirty = true; });

  clear(): void {
    this.observer?.disconnect();
    this.layer = null;
    this.frame = '';
    this.dirty = true;
    this.measurements = new WeakMap();
    this.tree = undefined;
    this.owners.clear();
  }

  private forgetSubtree(node: Element): void {
    this.measurements.delete(node);
    for (const child of node.querySelectorAll('*')) this.measurements.delete(child);
  }

  private invalidate(records: readonly MutationRecord[]): void {
    if (!records.length) return;
    this.dirty = true;
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      // Style/transforms flow down the SVG tree; text or bounds changes can
      // flow up. A reparented child may also inherit a different transform.
      if (target && record.type === 'attributes') this.forgetSubtree(target);
      for (let parent = target; parent && parent !== this.layer; parent = parent.parentElement)
        this.measurements.delete(parent);
      if (record.type === 'childList')
        for (const added of record.addedNodes) if (added instanceof Element) this.forgetSubtree(added);
    }
  }

  at(root: ParentNode, point: EditorPoint): DecorHit[] {
    const layer = root.querySelector<SVGGraphicsElement>('.stage .decorlayer');
    const matrix = layer?.getScreenCTM();
    if (!layer || !matrix) return [];
    if (this.layer !== layer) {
      this.clear();
      this.layer = layer;
      this.observer ??= new MutationObserver(records => this.invalidate(records));
      this.observer.observe(layer, { attributes: true, childList: true, subtree: true, characterData: true });
    }
    if (this.observer) this.invalidate(this.observer.takeRecords());
    // A browser may return an SVGMatrix whose string carries no coefficients.
    const frame = [matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f].join(',');
    if (frame !== this.frame) this.measurements = new WeakMap();
    if (this.dirty || frame !== this.frame) this.rebuild(layer, frame);
    const local: Part[] = [];
    if (this.tree) query(this.tree, point, local);
    const drawn = local.filter(part => !part.margin);
    const hits = [...new Set((drawn.length ? drawn : local).map(part => part.id))].map(id => this.owners.get(id)!);
    return orderEditorHits(hits.sort((a, b) => b.paint - a.paint), this.encloses);
  }

  private encloses = (outer: DecorHit, inner: DecorHit): boolean => {
    // Rebuild replaces the hit objects, so old pairs can be collected.
    let pairs = this.containment.get(outer);
    if (!pairs) {
      pairs = new WeakMap();
      this.containment.set(outer, pairs);
    }
    const cached = pairs.get(inner);
    if (cached !== undefined) return cached;
    const result = encloses(outer, inner);
    pairs.set(inner, result);
    return result;
  };

  private rebuild(layer: SVGGraphicsElement, frame: string): void {
    this.frame = frame;
    this.dirty = false;
    this.owners.clear();
    const parts: Part[] = [];
    for (const node of layer.querySelectorAll<SVGGraphicsElement>('[data-hp="decor"][data-id]')) {
      const id = node.dataset.editorOwner ?? node.dataset.id;
      if (!id) continue;
      const children = node instanceof SVGGElement ? [...node.querySelectorAll<SVGGraphicsElement>('image, rect:not(.dselecthit)')] : [node];
      for (const element of children) {
        let measurement = this.measurements.get(element);
        if (measurement === undefined || measurement && measurement.id !== id) {
          measurement = measure(element, id, parts.length, this.alpha);
          this.measurements.set(element, measurement);
        }
        if (!measurement) continue;
        const part = measurement.paint === parts.length ? measurement : { ...measurement, paint: parts.length };
        parts.push(part);
        const owner = this.owners.get(id);
        if (!owner) {
          this.owners.set(id, { id, nodes: [element], box: part.box, parts: [part], paint: part.paint });
        } else if (!part.margin) {
          if (owner.parts.every(piece => piece.margin)) { owner.parts = []; owner.nodes = []; owner.box = part.box; }
          owner.parts.push(part);
          owner.nodes.push(element);
          owner.box = union(owner.box, part.box);
          owner.paint = part.paint;
        }
      }
    }
    this.tree = parts.length ? branch(parts) : undefined;
  }
}
