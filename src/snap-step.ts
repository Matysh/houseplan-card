/** Physical editor increments. The model, camera and View never read this preference. */
const metric = [0.1, 0.5, 1, 5, 10, 25, 50, 100];
// Exact decimal centimetres for 1/16, 1/8, 1/4, 1/2, 1, 2, 6 in and 1, 2, 3 ft.
const imperial = [0.15875, 0.3175, 0.635, 1.27, 2.54, 5.08, 15.24, 30.48, 60.96, 91.44];
export const SNAP_CENTIMETRES: readonly number[] = [...metric, ...imperial];
export function snapOptions(inches: boolean, units: { mm: string; cm: string; m: string }) {
  const labels = ['1/16″', '1/8″', '1/4″', '1/2″', '1″', '2″', '6″', '1′', '2′', '3′'];
  return (inches ? imperial : metric).map((cm, i) => ({
    cm, label: inches ? labels[i] : cm < 1 ? cm * 10 + ' ' + units.mm
      : cm === 100 ? '1 ' + units.m : cm + ' ' + units.cm,
  }));
}

export class SnapPreference {
  private key = '';
  private value = 0;
  constructor(private storage: () => Storage | undefined) {}
  read(user: string, inches: boolean): number {
    const key = 'houseplan_snap_v1:' + (inches ? 'in:' : 'cm:') + user;
    if (this.key !== key) {
      this.key = key;
      this.value = inches ? 2.54 : 1;
      try {
        const stored = Number(this.storage()?.getItem(key));
        if ((inches ? imperial : metric).includes(stored)) this.value = stored;
      } catch { /* Browser storage is optional. */ }
    }
    return this.value;
  }
  set(user: string, inches: boolean, cm: number): void {
    if (!(inches ? imperial : metric).includes(cm)) return;
    this.read(user, inches);
    this.value = cm;
    try { this.storage()?.setItem(this.key, String(cm)); } catch { /* Keep it for this session. */ }
  }
}
