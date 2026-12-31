/** Glazing and its two rails above the wall cut, independent of lighting. */
import { BoxGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { CANONICAL_VIEW_BASIS } from './view-coordinate-basis';
import type { RoofWindow } from './roof-window-geometry';

export class RoofWindowWorld {
  readonly group = new Group();
  private key = '';
  present(windows: readonly RoofWindow[], wallHeight: number, ink: string): boolean {
    const rail = 15 * CANONICAL_VIEW_BASIS.canonicalToScene;
    const key = JSON.stringify([windows, wallHeight, rail, ink]);
    if (key === this.key) return false;
    const changed = this.group.children.length > 0 || windows.length > 0;
    this.key = key;
    this.clearMeshes();
    for (const window of windows) {
      const width = window.width * 1000, depth = window.height * 1000, frame = new Group();
      const pane = new Mesh(new PlaneGeometry(width, depth), new MeshBasicMaterial({
        color: '#58a9d6', transparent: true, opacity: .18, side: DoubleSide, depthWrite: false,
      }));
      pane.userData.plan3dPick = { occludes: false };
      pane.rotation.x = -Math.PI / 2;
      pane.renderOrder = 500;
      frame.add(pane);
      for (const side of [-1, 1]) {
        const edge = new Mesh(new BoxGeometry(width, rail * .35, rail), new MeshBasicMaterial({color: ink}));
        edge.userData.plan3dPick = { occludes: false };
        edge.position.set(0, rail * .2, side * depth / 2);
        frame.add(edge);
      }
      frame.position.set(window.x * 1000, wallHeight + (40 * CANONICAL_VIEW_BASIS.canonicalToScene), window.y * 1000);
      frame.rotation.y = -window.angle * Math.PI / 180;
      this.group.add(frame);
    }
    return changed;
  }

  dispose(): void {
    this.key = '';
    this.clearMeshes();
  }

  private clearMeshes(): void {
    this.group.traverse(object => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
      }
    });
    this.group.clear();
  }
}
