import { ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Vector3, type Camera } from 'three';
import { plan3dPointAtHeight } from './plan-3d-camera';
import type { ZigbeeNativeLink } from './zigbee-topology-overlay-bridge';

export interface ZigbeeWorldAnchor {
  point: Vector3;
  clearance: number;
}

const UP = new Vector3(0, 1, 0);

/** Keep the signal hue independent of room lighting and shade the curved sides. */
function shadeSides<T extends ConeGeometry | CylinderGeometry>(geometry: T): T {
  const normals = geometry.getAttribute('normal');
  const colors = new Float32Array(normals.count * 3);
  for (let i = 0; i < normals.count; i++) {
    const shade = .83 + .13 * normals.getX(i) + .04 * normals.getZ(i);
    colors.fill(shade, 3 * i, 3 * i + 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

export class Plan3dZigbeeRoutes {
  readonly group = new Group();
  private readonly cylinder = shadeSides(new CylinderGeometry(1, 1, 1, 12));
  private readonly cone = shadeSides(new ConeGeometry(1, 1, 12));
  private readonly arrows: { root: Group; shaft: Mesh; head: Mesh; material: MeshBasicMaterial }[] = [];
  private key = '';

  constructor() {
    this.group.name = 'zigbee-routes';
    this.group.visible = false;
  }

  private createArrow() {
    const material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const root = new Group();
    const shaft = new Mesh(this.cylinder, material);
    const head = new Mesh(this.cone, material);
    // Ink uses scene depth but never becomes a device or occluder in a pick.
    shaft.userData.plan3dPick = head.userData.plan3dPick = { occludes: false };
    root.add(shaft, head);
    this.group.add(root);
    const arrow = { root, shaft, head, material };
    this.arrows.push(arrow);
    return arrow;
  }

  present(links: readonly ZigbeeNativeLink[], anchor: (id: string) => ZigbeeWorldAnchor | undefined,
    camera: Camera, box: DOMRectReadOnly, visualScale: number, contrast?: string): boolean {
    // Match marker sizes in world units; anchors already include the grid scale.
    const shaftRadius = .75 * visualScale;
    const headRadius = 2.6 * visualScale;
    const maxHeadLength = 7 * visualScale;
    const segments = links.flatMap(link => {
      const origin = anchor(link.origin);
      if (!origin) return [];
      let target: ZigbeeWorldAnchor | undefined;
      if (typeof link.target === 'string') target = anchor(link.target);
      else {
        const [x, y] = link.target;
        const point = plan3dPointAtHeight(camera, (x - box.left) / box.width, (y - box.top) / box.height, origin.point.y);
        if (point) target = { point: new Vector3(point[0], origin.point.y, point[1]), clearance: 0 };
      }
      if (!target) return [];
      const [from, to] = link.direction === 'toward-origin' ? [target, origin] : [origin, target];
      const start = from.point.clone();
      const tip = to.point.clone();
      // Lift the ink off ribbon tops; marker faces retain their real depth.
      if (!from.clearance) start.y += shaftRadius;
      if (!to.clearance && typeof link.target === 'string') tip.y += shaftRadius;
      const axis = tip.clone().sub(start);
      const distance = axis.length();
      if (!(distance > visualScale)) return [];
      axis.divideScalar(distance);
      const horizontal = Math.hypot(axis.x, axis.z);
      const clearance = (radius: number) =>
        radius ? (radius + shaftRadius) / Math.max(horizontal, .01) : 0;
      const startGap = clearance(from.clearance), endGap = clearance(to.clearance);
      // A fixed fraction of a short link can place its orange shaft inside
      // an opaque endpoint cap. Rather than crossing a device face or drawing
      // a reversed arrow between touching cores, omit a route with no gap.
      if (distance - startGap - endGap <= visualScale) return [];
      start.addScaledVector(axis, startGap);
      tip.addScaledVector(axis, -endGap);
      return [{ start, tip, axis, color: contrast ?? link.color, origin: link.origin, target: link.target }];
    });
    if (!segments.length) return this.clear();
    const key = JSON.stringify([visualScale, segments]);
    if (this.group.visible && key === this.key) return false;
    this.key = key;

    for (const [index, { start, tip, axis, color, origin, target }] of segments.entries()) {
      const arrow = this.arrows[index] ?? this.createArrow();
      const length = start.distanceTo(tip);
      const headLength = Math.min(maxHeadLength, length * .35);
      const shaftLength = length - headLength;
      arrow.root.visible = true;
      arrow.root.userData = { origin, target };
      arrow.material.color.set(color);
      // The cylinder stops at the cone's base. The cone occupies the remaining length.
      const joint = tip.clone().addScaledVector(axis, -headLength);
      arrow.shaft.position.copy(start).lerp(joint, .5);
      arrow.shaft.quaternion.setFromUnitVectors(UP, axis);
      arrow.shaft.scale.set(shaftRadius, shaftLength, shaftRadius);
      arrow.head.position.copy(joint).lerp(tip, .5);
      arrow.head.quaternion.copy(arrow.shaft.quaternion);
      const radius = Math.min(headRadius, headLength * .65);
      arrow.head.scale.set(radius, headLength, radius);
    }
    for (let i = segments.length; i < this.arrows.length; i++) this.arrows[i].root.visible = false;
    this.group.visible = true;
    return true;
  }

  hide(): void { this.group.visible = false; }

  clear(): boolean {
    if (!this.key) return false;
    this.key = '';
    this.hide();
    return true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.cylinder.dispose();
    this.cone.dispose();
    for (const arrow of this.arrows) arrow.material.dispose();
    this.group.clear();
    this.arrows.length = 0;
  }
}
