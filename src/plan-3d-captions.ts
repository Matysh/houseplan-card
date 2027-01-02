import { Plan3dPulseRing, pulseStyles, type PulseStyle } from './plan-3d-pulse';
import {
  BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, LinearFilter, Mesh,
  MeshBasicMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { isoDeviceFaceBounds } from './iso-device-face';
import { ICON_DEPTH_RATIO } from './marker-height';
import { iconGlyph, type MarkerRaster, type Plan3dMarker } from './plan-3d-markers';
import { markPlan3dInk } from './plan-3d-motion-layers';
import { captionSides } from './plan-3d-caption-depth';

const SATELLITES = '.lqi,.device-battery,.device-maintenance,.device-attention,.newdot,.activity-dot,.habadge,.vacwarn';
const PAGE = 2048;
const CLOSE_ROOM_LIMIT = 2;
type Rect = { x: number; y: number; w: number; h: number };
type Paint = { rect: Rect; opacity: number; color: string } & (
  { kind: 'text'; text: string; font: string; spacing: number } |
  { kind: 'icon'; paths: readonly { d: string; rule: CanvasFillRule }[]; bounds: readonly number[] } |
  { kind: 'box'; radius: number; border: number; stroke: string }
);
interface Caption {
  anchor: number[];
  planar?: boolean;
  depth?: number;
  bounds: Rect;
  paint: Paint[];
  pulse?: [number, number, number, number];
  pulseStyle?: PulseStyle;
  pulseSpread?: number;
  pulseLimits?: number[];
  pulseLift?: number;
  pulseRadius?: number;
  pulseDepth?: number;
  pulseStroke?: number;
  pulseAngle?: number;
}
interface Page {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  texture: CanvasTexture;
  positions: number[]; offsets: number[]; uv: number[]; pulses: number[];
  sides: number[];
  mesh?: Mesh<BufferGeometry, MeshBasicMaterial>;
  sideMesh?: Mesh<BufferGeometry, MeshBasicMaterial>;
}

interface CaptionTile extends Rect { caption: Caption }
interface Sheet { width: number; height: number; tiles: CaptionTile[] }

function authoredDensity({ w, h }: Rect): number {
  return Math.min(4, 1020 / Math.max(w, h));
}

function visibleDensity(caption: Caption, unit: number, { camera, width, height }: MarkerRaster): number {
  const { bounds: r, anchor: [x, y, z] } = caption;
  const corners = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]
    .map(([dx, dz]) => new Vector3(x + dx / unit, Math.max(y, .05), z + dz / unit).applyMatrix4(camera.matrixWorldInverse));
  if (corners.every(point => point.z >= 0)) return 0;
  // A caption can straddle the near plane at the end of a dolly. Keep its
  // projected bounds conservative and let the normal 3D depth test clip it.
  for (const point of corners) {
    point.z = Math.min(point.z, -.01);
    point.applyMatrix4(camera.projectionMatrix);
  }
  if (corners.every(p => p.x < -1) || corners.every(p => p.x > 1)
      || corners.every(p => p.y < -1) || corners.every(p => p.y > 1)) return 0;
  const span = (a: Vector3, b: Vector3) => Math.hypot((b.x - a.x) * width, (b.y - a.y) * height) / 2;
  const [a, b, c, d] = corners;
  return Math.max(span(a, b) / r.w, span(d, c) / r.w, span(a, d) / r.h, span(b, c) / r.h);
}

function roomDetail(captions: readonly Caption[], unit: number, raster: MarkerRaster): Map<number, number> {
  const work: { index: number; demand: number; density: number }[] = [];
  captions.forEach((caption, index) => {
    if (!caption.planar) return;
    const demand = visibleDensity(caption, unit, raster);
    const base = authoredDensity(caption.bounds);
    if (!(demand > base * 1.2)) return;
    const { w, h } = caption.bounds;
    const density = Math.min(2 ** Math.ceil(Math.log2(demand)), (PAGE - 8) / Math.max(w, h));
    if (density > base) work.push({ index, demand, density });
  });
  // Near the floor only a few captions occupy enough pixels to need detail.
  // Bound the extra texture and contour work even on an unusually dense floor.
  work.sort((a, b) => b.demand - a.demand);
  return new Map(work.slice(0, CLOSE_ROOM_LIMIT).map(({ index, density }) => [index, density]));
}

// Skip unused rows/columns on upload, especially when only a few indicators
// change with the room lights. A close-up tile still fits on the same page.
function layoutPages(captions: readonly Caption[], detail: ReadonlyMap<number, number>): Sheet[] {
  const sheets: Sheet[] = [];
  let x = 2, y = 2, row = 0, sheet: Sheet | undefined;
  for (const [index, caption] of captions.entries()) {
    if (caption.pulse) continue;
    const { bounds } = caption;
    const density = (caption.planar ? detail.get(index) : undefined) ?? authoredDensity(bounds);
    const w = Math.ceil(bounds.w * density), h = Math.ceil(bounds.h * density);
    if (!(w > 0 && h > 0)) continue;
    if (x + w + 4 > PAGE) { x = 2; y += row; row = 0; }
    if (!sheet || y + h + 4 > PAGE) {
      x = y = 2; row = 0;
      sheet = { width: 0, height: 0, tiles: [] };
      sheets.push(sheet);
    }
    sheet.tiles.push({ caption, x, y, w, h });
    x += w + 4; row = Math.max(row, h + 4);
    sheet.width = Math.max(sheet.width, x);
    sheet.height = y + row;
  }
  return sheets;
}

function union(rects: Rect[]): Rect {
  const x = Math.min(...rects.map(r => r.x)), y = Math.min(...rects.map(r => r.y));
  return { x: x - 1, y: y - 1, w: Math.max(...rects.map(r => r.x + r.w)) - x + 2,
    h: Math.max(...rects.map(r => r.y + r.h)) - y + 2 };
}

/** These are ordinary depth-tested 3D surfaces. DOM is read only when the
 * authored presentation changes. Camera motion reuses the atlas; a settled
 * close-up can refine both the glyph texture and its extruded contour. */
export class Plan3dCaptionLayer {
  readonly group = new Group();
  private pages: Page[] = [];
  private rings: Plan3dPulseRing[] = [];
  private paintOrder: Caption[] = [];
  private detail = new Map<number, number>();
  private signature = '';
  private pulseUntil = 0;
  private builds = 0;
  private measured = new Map<HTMLElement, readonly Caption[]>();
  private measuredUnit = 0;
  private readonly uniforms = {
    hpHeight: { value: 1 }, hpDensity: { value: 1 }, hpTime: { value: 0 },
  };

  constructor(private readonly document: Document) { this.group.visible = false; }

  update(height: number, density: number, now: number): void {
    this.uniforms.hpHeight.value = height;
    this.uniforms.hpDensity.value = density;
    this.uniforms.hpTime.value = now / 1000;
    for (const ring of this.rings) ring.update(now);
  }

  animated(now: number): boolean { return this.group.visible && now < this.pulseUntil; }
  get pulseRings(): readonly Plan3dPulseRing[] { return this.rings; }

  present(stage: Element, unit: number, now: number, changed: true | ReadonlySet<HTMLElement> = true,
    markers: readonly Plan3dMarker[] = [], raster?: MarkerRaster): void {
    const captions: Caption[] = [], win = this.document.defaultView;
    if (!win || !(unit > 0)) return;
    const markerById = new Map(markers.map(marker => [marker.id, marker]));
    const roots = [...stage.querySelectorAll<HTMLElement>('[data-hp-world]')];
    const all = changed === true || unit !== this.measuredUnit;
    const pending = roots.filter(root => all || changed.has(root) || !this.measured.has(root));
    const next = new Map(roots.map(root => [root, this.measured.get(root) ?? []]));
    const restores: (() => void)[] = [], nativeInk: { node: Element; opacity: string }[] = [];
    // Measure authored planes in one layout pass. Alternating transform/ink
    // writes and layout reads per caption forces a reflow for every marker.
    stage.setAttribute('data-hp-measure-captions', '');
    for (const room of pending.filter(root => root.matches('.roomlabel'))) {
      const transform = room.style.getPropertyValue('transform');
      const priority = room.style.getPropertyPriority('transform');
      room.style.setProperty('transform', 'translate(-50%,-50%)', 'important');
      restores.push(() => {
        if (transform) room.style.setProperty('transform', transform, priority);
        else room.style.removeProperty('transform');
      });
    }
    try { for (const root of pending) {
      const planar = root.matches('.roomlabel');
      // Door locks now share the physical device bodies, not camera-facing captions.
      const nodes = planar ? [...root.children] : [...root.querySelectorAll(SATELLITES)];
      const pulses = root.querySelectorAll<HTMLElement>('.device-pulse');
      const paintForRoot: Caption[] = [];
      next.set(root, paintForRoot);
      if (!nodes.length && !pulses.length) continue;
      const [x, z, y] = root.dataset.hpWorld!.split(',').map(Number);
      if (!Number.isFinite(x + y + z)) continue;
      const scale = planar ? 1 : Number(root.style.getPropertyValue('--hp-free-scale')) || 1;
      const box = root.getBoundingClientRect();
      const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
      const rect = (r: DOMRect): Rect => ({ x: (r.left - cx) / scale, y: (r.top - cy) / scale,
        w: r.width / scale, h: r.height / scale });
      const paint: Paint[] = [];
      const visit = (node: Element, alpha: number) => {
        const style = win.getComputedStyle(node);
        if (style.display === 'none') return;
        // The native paint flag hides only the duplicate DOM ink, not its
        // source appearance. Authored opacity still belongs to the texture.
        const hiddenByNative = node.hasAttribute('data-hp-caption-ink');
        const opacity = alpha * (hiddenByNative ? Number(node.getAttribute('data-hp-caption-opacity') ?? 1) : Number(style.opacity));
        const r = rect(node.getBoundingClientRect());
        if (r.w <= 0 || r.h <= 0) return;
        if (node.localName === 'ha-icon' || node.localName === 'ha-svg-icon') {
          const glyph = iconGlyph(node, 0);
          if (glyph?.kind === 'icon') paint.push({ kind: 'icon', rect: r, opacity, color: style.color,
            paths: glyph.paths, bounds: glyph.bounds });
          return;
        }
        const border = parseFloat(style.borderTopWidth) || 0;
        if (style.backgroundColor !== 'rgba(0, 0, 0, 0)' || border > 0) {
          const radius = parseFloat(style.borderTopLeftRadius) || 0;
          paint.push({ kind: 'box', rect: r, opacity, color: style.backgroundColor, border,
            radius: style.borderTopLeftRadius.includes('%') ? Math.min(r.w, r.h) * radius / 100 : radius,
            stroke: style.borderTopColor });
        }
        for (const child of node.childNodes) {
          if (child.nodeType === 1) visit(child as Element, opacity);
          else if (child.nodeType === 3 && child.textContent?.trim()) {
            const range = this.document.createRange(); range.selectNodeContents(child);
            const tr = rect(range.getBoundingClientRect());
            if (tr.w > 0 && tr.h > 0) paint.push({ kind: 'text', rect: tr, opacity, color: style.color,
              text: child.textContent, font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
              spacing: parseFloat(style.letterSpacing) || 0 });
          }
        }
      };
      const alpha = Number(win.getComputedStyle(root).opacity);
      for (const node of nodes) visit(node, alpha);
      if (paint.length) paintForRoot.push({ anchor: [x, y, z], planar,
        depth: planar ? .15 * parseFloat(win.getComputedStyle(root.querySelector('.rlname') ?? root).fontSize) : 0,
        paint, bounds: union(paint.map(p => p.rect)) });
      // Reuse the activity timeline; rings also obey the depth buffer.
      for (const pulse of pulses) {
        if (win.getComputedStyle(pulse).display === 'none') continue;
        const ring = pulse.querySelector('i'); if (!ring) continue;
        const style = win.getComputedStyle(ring);
        const marker = markerById.get(root.dataset.id ?? '');
        const stacked = !!root.querySelector('.device-shell.with-values:is(.pos-top,.pos-bottom)');
        let r = rect(pulse.getBoundingClientRect()), anchor = [x, y, z], angle = 0;
        if (marker) {
          const face = marker.faces.length === 1 ? marker.faces[0] : null;
          const box = face ?? isoDeviceFaceBounds(marker.faces);
          const d = marker.diameter * unit;
          r = { x: box.left*d, y: box.top*d,
            w: (box.right-box.left)*d, h: (box.bottom-box.top)*d };
          anchor = [marker.center[0], marker.height, marker.center[1]];
          angle = face?.angle ?? 0;
        }
        const short = pulse.classList.contains('short'), alarm = pulse.classList.contains('alarm');
        const pulseStyle = alarm ? 'alarm' : short ? 'event' : pulse.classList.contains('reason-presence')
          ? 'presence' : pulse.classList.contains('reason-transition') ? 'transition' : 'running';
        const profile = pulseStyles[pulseStyle];
        const elapsed = Number(ring.getAnimations()[0]?.currentTime ?? 0) / 1000;
        const start = now / 1000 - elapsed;
        const count = alarm ? 2 : 1;
        const rootStyle = win.getComputedStyle(root);
        const diameter = marker ? marker.diameter * unit : parseFloat(rootStyle.getPropertyValue('--dev-size')) || Math.min(r.w, r.h);
        const scale = parseFloat(rootStyle.getPropertyValue('--ripple-scale')) || 1.5;
        const reach = Math.max(0, (scale - 1) / 2) * diameter;
        // Contact clearances use floor axes. Convert them to the local axes
        // of a turned pill before building either of the two alarm waves.
        const limits = root.hasAttribute('data-hp-device-component') ? ['right','bottom','left','top'].map((_,i,sides) => {
          const side = sides[(i + Math.round(angle / (Math.PI / 2)) % 4 + 4) % 4];
          const gap = parseFloat(style.getPropertyValue('--hp-wave-' + side));
          return Number.isFinite(gap) ? gap * diameter : reach;
        }) : undefined;
        const pad = Math.min(diameter * .04, reach, ...limits ?? []);
        r = { x:r.x-pad, y:r.y-pad, w:r.w+2*pad, h:r.h+2*pad };
        const spread = Math.min(reach * profile.spread, reach - pad);
        const pulseLimits = limits?.map(limit => (limit - pad) / unit);
        for (let i = 0; i < count; i++) paintForRoot.push({ anchor, bounds: union([r]), pulseAngle: angle,
          pulseStyle,
          pulseSpread: spread, pulseLimits,
          pulseLift: diameter * profile.lift * (i === 0 ? 1 : -1),
          // Use the same top and body thickness as the physical marker.
          pulseDepth: marker?.thickness != null ? marker.thickness * unit : diameter * ICON_DEPTH_RATIO,
          pulseStroke: diameter * profile.stroke,
          pulseRadius: stacked ? diameter * .39375 + pad : Math.min(r.w,r.h) / 2,
          pulse: [short ? 1 : 2, start, profile.period, alarm ? .98 : .9],
          paint: [{ kind: 'box', rect: r, opacity: alpha, color: 'transparent', border: parseFloat(style.borderTopWidth),
            stroke: style.borderTopColor, radius: r.w / 2 }] });
      }
      for (const node of nodes) {
        if (!node.hasAttribute('data-hp-caption-ink')) nativeInk.push({ node, opacity: win.getComputedStyle(node).opacity });
      }
    } } finally {
      for (const restore of restores) restore();
      stage.removeAttribute('data-hp-measure-captions');
    }
    for (const { node, opacity } of nativeInk) {
      node.setAttribute('data-hp-caption-opacity', opacity);
      node.setAttribute('data-hp-caption-ink', '');
    }
    this.measured = next;
    this.measuredUnit = unit;
    for (const root of roots) captions.push(...next.get(root)!);
    const signature = JSON.stringify([unit, captions]);
    if (signature === this.signature) {
      if (raster) this.refine(stage, raster);
      return;
    }
    this.signature = signature;
    this.clearRings();
    this.pulseUntil = 0;
    // Like the 2D stacking order, device indicators sit above room text
    // where both are visible. They still depth-test against the scene.
    this.paintOrder = [...captions.filter(caption => caption.planar), ...captions.filter(caption => !caption.planar)];
    if (raster) this.detail = roomDetail(this.paintOrder, unit, raster);
    for (const caption of this.paintOrder) {
      if (caption.pulseLift && caption.pulse?.[0] === 2) this.pulseUntil = Infinity;
      else if (caption.pulse?.[0] === 1) this.pulseUntil = Math.max(this.pulseUntil,
        (caption.pulse[1] + caption.pulse[2]) * 1000);
      if (caption.pulse) this.addRing(caption, unit);
    }
    this.paintAtlas(stage);
  }

  refine(stage: Element, raster: MarkerRaster): void {
    if (!(this.measuredUnit > 0)) return;
    const detail = roomDetail(this.paintOrder, this.measuredUnit, raster);
    if (detail.size === this.detail.size && [...detail].every(([index, density]) => this.detail.get(index) === density)) return;
    this.detail = detail;
    this.paintAtlas(stage);
  }

  private paintAtlas(stage: Element): void {
    this.clearPages();
    this.builds++;
    for (const sheet of layoutPages(this.paintOrder, this.detail)) {
      const canvas = this.document.createElement('canvas');
      // Keep UVs on exact binary pixel boundaries, as on a full page.
      canvas.width = 2 ** Math.ceil(Math.log2(sheet.width));
      canvas.height = 2 ** Math.ceil(Math.log2(sheet.height));
      const context = canvas.getContext('2d', { willReadFrequently: true }); if (!context) continue;
      const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
      texture.minFilter = texture.magFilter = LinearFilter; texture.generateMipmaps = false;
      const page: Page = { canvas, context, texture, positions: [], offsets: [], uv: [], pulses: [], sides: [] };
      this.pages.push(page);
      for (const tile of sheet.tiles) this.add(tile, this.measuredUnit, page);
      this.finish(page);
    }
    stage.setAttribute('data-hp-caption-cache', JSON.stringify({ builds: this.builds, captions: this.paintOrder.length, detailTiles: this.detail.size,
      batches: this.pages.length, sideTriangles: this.pages.reduce((sum, page) => sum + page.sides.length / 9, 0) }));
  }

  private addRing(caption: Caption, unit: number): void {
    if (!caption.pulse) return;
    const paint = caption.paint[0];
    if (paint.kind !== 'box') return;
    const r = paint.rect, stroke = (caption.pulseStroke ?? paint.border) / unit;
    const ring = new Plan3dPulseRing(r.w / unit, r.h / unit, stroke, paint.stroke,
      caption.pulse, (caption.pulseSpread ?? 0) / unit, (caption.pulseRadius ?? Math.min(r.w,r.h)/2) / unit,
      (caption.pulseDepth ?? 0) / unit, (caption.pulseLift ?? 0) / unit, caption.pulseStyle, caption.pulseLimits);
    ring.mesh.position.set(caption.anchor[0] + (r.x + r.w / 2) / unit,
      caption.anchor[1], caption.anchor[2] + (r.y + r.h / 2) / unit);
    ring.mesh.rotation.y = -(caption.pulseAngle ?? 0);
    ring.update(this.uniforms.hpTime.value * 1000);
    markPlan3dInk(ring.mesh);
    this.rings.push(ring); this.group.add(ring.mesh);
  }

  private add({ caption, x: px, y: py, w, h }: CaptionTile, unit: number, page: Page): void {
    const bounds = caption.bounds, ctx = page.context;
    ctx.save(); ctx.translate(px, py); ctx.scale(w / bounds.w, h / bounds.h); ctx.translate(-bounds.x, -bounds.y);
    for (const p of caption.paint) {
      const r = p.rect; ctx.save(); ctx.globalAlpha = p.opacity; ctx.fillStyle = p.color;
      if (p.kind === 'text') {
        ctx.font = p.font; ctx.textBaseline = 'middle';
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${p.spacing}px`;
        ctx.fillText(p.text, r.x, r.y + r.h / 2);
      } else if (p.kind === 'icon') {
        ctx.translate(r.x, r.y); ctx.scale(r.w / p.bounds[2], r.h / p.bounds[3]); ctx.translate(-p.bounds[0], -p.bounds[1]);
        for (const path of p.paths) ctx.fill(new Path2D(path.d), path.rule);
      } else {
        const b = p.border / 2;
        ctx.beginPath(); ctx.roundRect(r.x + b, r.y + b, Math.max(0, r.w - p.border), Math.max(0, r.h - p.border),
          Math.max(0, p.radius - b)); ctx.fill();
        if (p.border > 0) { ctx.lineWidth = p.border; ctx.strokeStyle = p.stroke; ctx.stroke(); }
      }
      ctx.restore();
    }
    ctx.restore();
    // Keep floor-level ink just above the floor so it remains depth-tested
    // against furniture and walls without fighting the floor's depth.
    const [x, y, z] = caption.anchor;
    const inkHeight = Math.max(y, .05);
    if (caption.planar && caption.depth) captionSides(ctx.getImageData(px, py, w, h),
      bounds, [x, inkHeight, z], unit, caption.depth, page.sides);
    for (const [u, v] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) {
      const dx = (bounds.x + u * bounds.w) / unit, dz = (bounds.y + v * bounds.h) / unit;
      if (caption.planar) {
        page.positions.push(x + dx, inkHeight, z + dz);
        page.offsets.push(0, 0);
      } else {
        page.positions.push(...caption.anchor);
        page.offsets.push(dx, -dz);
      }
      page.uv.push((px + u * w) / page.canvas.width, 1 - (py + v * h) / page.canvas.height);
      page.pulses.push(...caption.pulse ?? [0, 0, 1, 1]);
    }
  }

  private finish(page: Page): void {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(page.positions, 3));
    geometry.setAttribute('hpOffset', new Float32BufferAttribute(page.offsets, 2));
    geometry.setAttribute('hpPulse', new Float32BufferAttribute(page.pulses, 4));
    geometry.setAttribute('uv', new Float32BufferAttribute(page.uv, 2));
    const material = new MeshBasicMaterial({ map: page.texture, transparent: true, depthTest: true,
      depthWrite: false, alphaTest: .015, toneMapped: false });
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = `attribute vec2 hpOffset; attribute vec4 hpPulse;
        uniform float hpHeight; uniform float hpDensity; uniform float hpTime; varying float hpAlpha;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        float density = hpHeight * projectionMatrix[1][1] / max(.001, -2.0 * mvPosition.z);
        float resize = clamp(density / hpDensity, .05, 1.5) * hpDensity / max(.001, density);
        float growth = 1.0; hpAlpha = 1.0;
        if(hpPulse.x > 0.0) {
          float elapsed = (hpTime - hpPulse.y) / hpPulse.z;
          float phase = fract(max(0.0, elapsed));
          growth += .5 * (1.0 - pow(1.0 - phase, 2.0));
          hpAlpha = hpPulse.w * (1.0 - phase);
          if(elapsed < 0.0 || (hpPulse.x < 1.5 && elapsed >= 1.0)) hpAlpha = 0.0;
        }
        mvPosition.xy += hpOffset * resize * growth;
        gl_Position = projectionMatrix * mvPosition;
      `);
      shader.fragmentShader = 'varying float hpAlpha;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>',
        'diffuseColor.a *= hpAlpha;\n#include <alphatest_fragment>');
    };
    material.customProgramCacheKey = () => 'houseplan-caption-billboard-v1';
    const mesh = new Mesh(geometry, material); mesh.frustumCulled = false;
    mesh.userData.plan3dPick = { occludes: false }; mesh.userData.plan3dCaption = true; markPlan3dInk(mesh);
    this.group.add(mesh); page.mesh = mesh; page.texture.needsUpdate = true;
    if (page.sides.length) {
      const sideGeometry = new BufferGeometry();
      sideGeometry.setAttribute('position', new Float32BufferAttribute(page.sides, 3));
      const sides = new Mesh(sideGeometry, new MeshBasicMaterial({ color: '#808080',
        side: DoubleSide, depthTest: true, depthWrite: true, toneMapped: false }));
      sides.userData.plan3dPick = { occludes: false }; sides.userData.plan3dCaption = true; markPlan3dInk(sides);
      this.group.add(sides); page.sideMesh = sides;
    }
  }

  private clearPages(): void {
    for (const page of this.pages) {
      page.mesh?.removeFromParent(); page.mesh?.geometry.dispose(); page.mesh?.material.dispose(); page.texture.dispose();
      page.sideMesh?.removeFromParent(); page.sideMesh?.geometry.dispose(); page.sideMesh?.material.dispose();
    }
    this.pages = [];
  }

  private clearRings(): void {
    for (const ring of this.rings) { ring.mesh.removeFromParent(); ring.dispose(); }
    this.rings = [];
  }

  dispose(): void {
    this.clearPages(); this.clearRings();
    this.measured.clear(); this.paintOrder = []; this.detail.clear();
    this.group.removeFromParent();
  }
}
