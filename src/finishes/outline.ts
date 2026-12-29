import { BufferGeometry, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments,
  Mesh, MeshBasicMaterial, type BufferGeometry as Geometry } from 'three';
import { union, type Geom } from 'polyclip-ts';
import { planFaceMesh, type Plan3dVertex } from '../plan-3d-mesh';
import type { FinishProjection } from './wall-faces';

type Point = [number, number];
type Face = readonly (readonly Plan3dVertex[])[];
type MeshSource = Mesh<Geometry>;

interface Plane {
  project(vertex: Plan3dVertex): Point;
  lift(point: Point): Plan3dVertex;
  bounds: Geom[];
}

/** Union the actual clipped wall faces in their own plane. Adjoining bands
 * disappear, while the exterior and every aperture remain in the outline. */
export function finishOutline(faces: readonly FinishProjection[]): Float32BufferAttribute {
  const planes = new Map<string, Plane>();
  const lines: number[] = [];
  for (const { basis, faces: sections, rounded } of faces) for (const section of sections) {
    if (rounded) {
      for (const ring of section) for (let index = 0; index < ring.length; index++) {
        const a = ring[index], b = ring[(index + 1) % ring.length];
        if (a[2] === b[2]) lines.push(a[0], a[2], a[1], b[0], b[2], b[1]);
      }
      continue;
    }
    const [x, y, h] = section[0][0];
    const tangent = basis === 'flat' ? undefined : basis.tangent;
    const tx = tangent?.[0] ?? 1, ty = tangent?.[1] ?? 0;
    const distance = x * ty - y * tx;
    const id = tangent ? JSON.stringify([Math.round(tx * 1e5), Math.round(ty * 1e5), Math.round(distance * 1e5)])
      : String(Math.round(h * 1e5));
    let plane = planes.get(id);
    if (!plane) {
      plane = tangent ? {
        project: ([a, b, z]) => [a * tx + b * ty, z],
        lift: ([d, z]) => [d * tx + distance * ty, d * ty - distance * tx, z], bounds: [],
      } : {
        project: ([a, b]) => [a, b], lift: ([a, b]) => [a, b, h], bounds: [],
      };
      planes.set(id, plane);
    }
    plane.bounds.push(section.map(ring => ring.map(plane!.project)));
  }
  for (const plane of planes.values()) {
    let outline: Geom;
    try {
      outline = union(plane.bounds[0], ...plane.bounds.slice(1));
    } catch { continue; }
    for (const polygon of outline as Point[][][]) for (const ring of polygon) {
      for (let index = 1; index < ring.length; index++) {
        const [ax, ay, az] = plane.lift(ring[index - 1]), [bx, by, bz] = plane.lift(ring[index]);
        lines.push(ax, az, ay, bx, bz, by);
      }
    }
  }
  return new Float32BufferAttribute(lines, 3);
}

export class PaintOutline {
  readonly group = new Group();
  private readonly line = new LineBasicMaterial({ color: '#67e8ff', depthWrite: false, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -8, toneMapped: false });
  private readonly fill = new MeshBasicMaterial({ color: '#6edbff', opacity: .14, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8, side: DoubleSide, toneMapped: false });
  private pulse = false;
  private started = 0;
  private transient = false;

  update(faces: readonly FinishProjection[], objects: readonly MeshSource[], pulse: boolean, flash = false,
    hover?: { faces: readonly FinishProjection[]; objects: readonly MeshSource[] }): void {
    this.clear();
    this.transient = flash;
    pulse ||= flash;
    this.pulse = pulse;
    this.started = 0;
    this.append(faces, objects, pulse);
    this.pulse = pulse && this.group.children.length > 0;
    if (hover) this.append(hover.faces, hover.objects, false);
  }

  private append(faces: readonly FinishProjection[], objects: readonly MeshSource[], pulse: boolean): void {
    if (faces.length) {
      const outline = new BufferGeometry();
      outline.setAttribute('position', finishOutline(faces));
      const line = new LineSegments(outline, this.line);
      line.renderOrder = 8;
      this.group.add(line);
      if (pulse) this.addFill(faces.flatMap(face => face.faces));
    }
    for (const object of objects) {
      object.updateWorldMatrix(true, false);
      const outline = new EdgesGeometry(object.geometry, 28);
      outline.applyMatrix4(object.matrixWorld);
      const line = new LineSegments(outline, this.line);
      line.renderOrder = 8;
      this.group.add(line);
      if (pulse) {
        const copy = object.geometry.clone();
        copy.applyMatrix4(object.matrixWorld);
        const mesh = new Mesh(copy, this.fill);
        mesh.renderOrder = 7;
        this.group.add(mesh);
      }
    }
  }

  private addFill(faces: readonly Face[]): void {
    const mesh = new Mesh(planFaceMesh(faces), this.fill);
    mesh.renderOrder = 7;
    this.group.add(mesh);
  }

  tick(time: number): boolean {
    if (!this.pulse) return false;
    this.started ||= time;
    const elapsed = time - this.started;
    if (this.transient && elapsed >= 650) {
      this.pulse = false;
      for (const item of this.group.children) if (item instanceof Mesh) item.visible = false;
      return false;
    }
    this.fill.opacity = this.transient ? .23 * Math.sin(Math.PI * elapsed / 650) : .08 + .12 * (1 - Math.cos(elapsed / 105)) / 2;
    return true;
  }

  clear(): void {
    for (const item of this.group.children as (Mesh | LineSegments)[]) item.geometry.dispose();
    this.group.clear();
    this.pulse = false;
  }

  dispose(): void {
    this.clear();
    this.line.dispose();
    this.fill.dispose();
  }
}
