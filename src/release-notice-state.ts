type Operation = 'get' | 'claim' | 'seen';
export interface Notice { version: string; showWhatsNew: boolean; ru: string; en: string; actions: unknown[] }
export interface NoticeContext {
  version: string;
  authority: object;
  mode: string;
  autoReady: boolean;
  canEdit: boolean;
  request?: (operation: Operation) => Promise<unknown>;
}

function decodeNotice(value: unknown, version: string): Notice | null {
  const data = value as Partial<Notice> | null;
  if (!data || data.version !== version || typeof data.en !== 'string' || typeof data.ru !== 'string') return null;
  return { version, showWhatsNew: data.showWhatsNew === true, en: data.en, ru: data.ru,
    actions: Array.isArray(data.actions) ? data.actions : [] };
}

interface Session {
  authority: object;
  version: string;
  notice: Notice | null;
  lookup: 'new' | 'loading' | 'loaded' | 'failed';
  connected: boolean;
  attempted: boolean;
  waiting: boolean;
  openIn: string | null;
  manual: boolean;
}

/** One client request per authority. HA is the owner of the persisted claim. */
export class ReleaseNotice {
  private session?: Session;

  constructor(private readonly context: () => NoticeContext | null, private readonly refresh: () => void) {}

  private current(): { session: Session; context: NoticeContext } | null {
    const context = this.context(), session = this.session;
    return session && context?.authority === session.authority && context.version === session.version
      ? { session, context } : null;
  }

  get available(): boolean { return !!this.current()?.session.notice; }

  get visible(): Notice | null {
    const current = this.current();
    return current && current.session.openIn === current.context.mode ? current.session.notice : null;
  }

  sync(): void {
    const context = this.context();
    if (!context) { this.reset(); return; }
    const session = this.current()?.session ?? (this.session = {
      authority: context.authority, version: context.version, notice: null, lookup: 'new', connected: false,
      attempted: false, waiting: false, openIn: null, manual: false,
    });
    if (session.openIn !== null && session.openIn !== context.mode) {
      session.openIn = null;
      this.refresh();
    }
    const request = context.request;
    if (!request) { session.connected = false; return; }
    if (!session.connected && session.lookup === 'failed') session.lookup = 'new';
    session.connected = true;
    if (session.lookup === 'new') {
      session.lookup = 'loading';
      void request('get').then(value => {
        if (this.current()?.session !== session) return;
        session.lookup = 'loaded';
        session.notice = decodeNotice(value, context.version);
        this.refresh();
      }).catch(() => { session.lookup = 'failed'; });
      return;
    }
    if (!context.canEdit || !context.autoReady || !session.notice?.showWhatsNew) return;
    if (session.waiting) {
      session.waiting = false;
      session.openIn = context.mode;
      this.refresh();
    } else if (!session.attempted) {
      session.attempted = true;
      void request('claim').then(granted => {
        if (this.current()?.session !== session || session.manual || granted !== true) return;
        session.waiting = true;
        this.sync();
      }).catch(() => undefined);
    }
  }

  open(): boolean {
    const current = this.current();
    if (!current?.session.notice) return false;
    const { session, context } = current;
    const alreadyManual = session.manual;
    session.attempted = true;
    session.manual = true;
    session.waiting = false;
    session.openIn = context.mode;
    if (context.canEdit && session.notice?.showWhatsNew && !alreadyManual)
      void context.request?.('seen').catch(() => undefined);
    this.refresh();
    return true;
  }

  dismiss(): boolean {
    const session = this.session;
    if (!session || session.openIn === null) return false;
    session.openIn = null;
    this.refresh();
    return true;
  }

  reset(): void {
    const changed = this.session?.openIn !== null && this.session?.openIn !== undefined;
    this.session = undefined;
    if (changed) this.refresh();
  }
}
