interface DialogHost { renderRoot: ParentNode; _dangerConfirm: unknown; _markerDialog: unknown }

/** Close the device dialog through its own `hp-close` path: the shared save/discard guard decides. */
export async function leaveMarkerDialog(host: DialogHost): Promise<boolean> {
  const tick = () => new Promise(resolve => setTimeout(resolve, 30));
  host.renderRoot.querySelector('#marker-dialog')?.dispatchEvent(new CustomEvent('hp-close'));
  await tick();
  while (host._dangerConfirm) await tick();
  await tick();
  return !host._markerDialog;
}
