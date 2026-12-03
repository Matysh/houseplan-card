type StartupLease = { finish(): void };
const activeByWindow = new WeakMap<Window, Map<string, number>>();

function storageOf(win: Window): Storage | undefined {
  // The browsing session survives a renderer restart/reload, while a second
  // browser tab can start the same floor independently.
  try { return win.sessionStorage; }
  catch {
    // Embedded clients can expose only one of the two storage surfaces.
    try { return win.localStorage; }
    catch { return undefined; }
  }
}

/** Arm before the first GPU call. Only this document's active leases can be
 * released by an orderly teardown. An interrupted previous page stays held
 * until an explicit retry and a new confirmed frame. */
export function beginPlan3dStartup(win: Window, build: string, scope: string,
  retry: boolean): StartupLease | 'interrupted' {
  const key = 'houseplan:3d-start:' + scope;
  const storage = storageOf(win);
  let active = activeByWindow.get(win);
  if (!active) activeByWindow.set(win, active = new Map());
  const leases = active;
  const count = leases.get(key) ?? 0;
  try {
    if (!retry && !count && storage?.getItem(key) === build) return 'interrupted';
    storage?.setItem(key, build);
  } catch { /* Storage restrictions should keep the plan usable. */ }
  leases.set(key, count + 1);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    win.removeEventListener('pagehide', finish);
    const remaining = (leases.get(key) ?? 1) - 1;
    if (remaining > 0) { leases.set(key, remaining); return; }
    leases.delete(key);
    try {
      if (storage?.getItem(key) === build) storage.removeItem(key);
    } catch { /* Storage restrictions should keep the plan usable. */ }
  };
  win.addEventListener('pagehide', finish);
  return { finish };
}
