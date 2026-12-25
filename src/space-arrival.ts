interface SpaceArrivalHost {
  _space: string;
  _commitSpace(id: string): boolean;
  _restoreZoom(): void;
}

/** Open a floor that was just created or imported. The camera on screen belongs
 * to the floor before it, and only a late config event used to replace it. */
export function openArrivedSpace(host: SpaceArrivalHost, id: string): void {
  const arrived = host._space !== id;
  if (host._commitSpace(id) && arrived) host._restoreZoom();
}
