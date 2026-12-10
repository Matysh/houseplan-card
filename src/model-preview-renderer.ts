import { WebGLRenderer, Mesh, Texture, BufferGeometry, type Material, type Object3D } from 'three';

const IDLE_MS = 30_000;
interface PreviewContext {
  renderer: WebGLRenderer;
  timer?: ReturnType<typeof setTimeout>;
  lost: () => void;
}
const contexts = new WeakMap<Document, PreviewContext>();

function release(doc: Document, context: PreviewContext): void {
  if (contexts.get(doc) !== context) return;
  contexts.delete(doc);
  clearTimeout(context.timer);
  const { renderer } = context;
  renderer.domElement.removeEventListener('webglcontextlost', context.lost);
  const lost = renderer.getContext().isContextLost();
  renderer.dispose();
  if (!lost) renderer.forceContextLoss();
}

/** Painting and readback are synchronous, so concurrent decodes serialize here. */
export function withModelPreviewRenderer<T>(paint: (renderer: WebGLRenderer) => T): T {
  const doc = document;
  let context = contexts.get(doc);
  if (context?.renderer.getContext().isContextLost()) {
    release(doc, context);
    context = undefined;
  }
  if (!context) {
    const renderer = new WebGLRenderer({ canvas: doc.createElement('canvas'), alpha: true, antialias: true });
    const created: PreviewContext = { renderer, lost: () => release(doc, created) };
    renderer.domElement.addEventListener('webglcontextlost', created.lost);
    contexts.set(doc, created);
    context = created;
  }
  const { renderer } = context;
  clearTimeout(context.timer);
  try {
    const result = paint(renderer);
    if (renderer.getContext().isContextLost()) throw Error('preview_context_lost');
    return result;
  } finally {
    renderer.clippingPlanes = [];
    renderer.renderLists.dispose();
    if (renderer.getContext().isContextLost()) release(doc, context);
    else context.timer = setTimeout(() => release(doc, context), IDLE_MS);
  }
}

/** Share image Sources and immutable attributes, not the owning objects.
 * A preview cleanup must never dispatch dispose on the visible scene's GLB. */
export function cloneModelForPreview(source: Object3D): { model: Object3D; dispose: () => void } {
  const geometries = new Map<BufferGeometry, BufferGeometry>();
  const materials = new Map<Material, Material>();
  const textures = new Map<Texture, Texture>();
  const cloneMaterial = (material: Material): Material => {
    const existing = materials.get(material);
    if (existing) return existing;
    const copy = material.clone();
    materials.set(material, copy);
    const properties = copy as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(properties)) {
      if (!(value instanceof Texture)) continue;
      let clone = textures.get(value);
      if (!clone) {
        clone = value.clone();
        textures.set(value, clone);
      }
      properties[key] = clone;
    }
    return copy;
  };
  const model = source.clone(true);
  model.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const sourceGeometry: BufferGeometry = object.geometry;
    let geometry = geometries.get(sourceGeometry);
    if (!geometry) {
      geometry = new BufferGeometry();
      geometry.attributes = { ...sourceGeometry.attributes };
      geometry.setIndex(sourceGeometry.index);
      geometry.morphAttributes = { ...sourceGeometry.morphAttributes };
      geometry.morphTargetsRelative = sourceGeometry.morphTargetsRelative;
      for (const { start, count, materialIndex } of sourceGeometry.groups) geometry.addGroup(start, count, materialIndex);
      geometry.setDrawRange(sourceGeometry.drawRange.start, sourceGeometry.drawRange.count);
      geometry.boundingBox = sourceGeometry.boundingBox?.clone() ?? null;
      geometry.boundingSphere = sourceGeometry.boundingSphere?.clone() ?? null;
      geometries.set(sourceGeometry, geometry);
    }
    object.geometry = geometry;
    object.material = Array.isArray(object.material)
      ? object.material.map(cloneMaterial) : cloneMaterial(object.material);
  });
  return { model, dispose: () => {
    for (const geometry of geometries.values()) geometry.dispose();
    for (const material of materials.values()) material.dispose();
    for (const texture of textures.values()) texture.dispose();
  } };
}
