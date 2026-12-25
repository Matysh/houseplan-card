/** Live House Plan events for every signed-in user (#2009). */
export type HouseplanEventName = 'houseplan_config_updated' | 'houseplan_layout_updated'
  | 'houseplan_trail_updated' | 'houseplan_virtual_light_updated';
type Release = () => void;
type Receive = (event: any) => void;
interface EventConnection {
  connected?: boolean;
  subscribeEvents?: (receive: Receive, event: string) => Promise<Release>;
  subscribeMessage?: (receive: Receive, command: object, options?: { resubscribe?: boolean }) => Promise<Release>;
  addEventListener?: (event: string, listener: () => void) => void;
  removeEventListener?: (event: string, listener: () => void) => void;
}
export interface HouseplanEventSource {
  connection?: EventConnection;
  user?: { is_admin?: boolean };
}

const RETRY_MS = 1_000, RETRY_MAX_MS = 30_000;

const drop = (release: Release): void => {
  // The HA client returns a promise here and rejects it on a dying socket.
  try { void Promise.resolve(release()).catch(() => undefined); } catch { /* already gone */ }
};

/**
 * HA refuses `subscribe_events` for integration events to everyone but
 * administrators and logs an error for each attempt. Those users listen through
 * the integration's own command and never fall back to the refused one.
 */
export async function subscribeHouseplanEvent(
  source: HouseplanEventSource, receive: Receive, event: HouseplanEventName,
): Promise<Release> {
  const connection = source.connection;
  if (source.user?.is_admin !== false) return connection!.subscribeEvents!(receive, event);
  if (!connection?.subscribeMessage) throw new Error('House Plan events unavailable');

  let live = true, epoch = 0;
  let remove: Release | undefined, retry: ReturnType<typeof setTimeout> | undefined;
  const subscribe = async (own: number): Promise<void> => {
    const current = () => live && own === epoch;
    const release = await connection.subscribeMessage!(
      value => { if (current()) receive(value); },
      { type: 'houseplan/events/subscribe', event },
      { resubscribe: false },
    );
    if (current()) remove = release;
    else drop(release);
  };
  const lost = () => {
    epoch++;
    clearTimeout(retry);
    // Command ids restart with the next socket: release now, never after it opens.
    if (remove) drop(remove);
    remove = undefined;
  };
  // After an HA restart the socket opens before the integration registers its
  // commands. The client's own resubscribe would fail once and stay silent.
  const ready = () => {
    lost();
    const own = epoch;
    const attempt = (delay: number): void => {
      void subscribe(own).then(() => {
        // Whatever happened during the gap is unknown: ask for a fresh read.
        if (live && own === epoch) receive({ data: {} });
      }, () => {
        if (live && own === epoch) retry = setTimeout(() => attempt(Math.min(delay * 2, RETRY_MAX_MS)), delay);
      });
    };
    attempt(RETRY_MS);
  };
  const stop = () => {
    if (!live) return;
    live = false;
    connection.removeEventListener?.('disconnected', lost);
    connection.removeEventListener?.('ready', ready);
    lost();
  };
  connection.addEventListener?.('disconnected', lost);
  connection.addEventListener?.('ready', ready);
  try { await subscribe(epoch); }
  catch (error) { stop(); throw error; }
  return stop;
}
