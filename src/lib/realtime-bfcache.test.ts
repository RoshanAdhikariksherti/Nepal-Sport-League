import { installBfcacheRecovery, type RealtimeRecoveryClient } from './realtime-bfcache';

// The recovery installer is pure and dependency-injected (no real DOM), so it
// runs in the repo's `node` jest environment. We emulate the Page Lifecycle
// targets with a minimal EventTarget that records handlers and can dispatch.

type Handler = EventListener;

class FakeTarget {
  listeners = new Map<string, Set<Handler>>();
  addEventListener = (type: string, fn: Handler) => {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
  };
  removeEventListener = (type: string, fn: Handler) => {
    this.listeners.get(type)?.delete(fn);
  };
  dispatch(type: string, event: Partial<Event> = {}) {
    for (const fn of Array.from(this.listeners.get(type) ?? [])) {
      (fn as (e: Partial<Event>) => void)(event);
    }
  }
  has(type: string) {
    return (this.listeners.get(type)?.size ?? 0) > 0;
  }
}

function makeClient(connected: boolean): RealtimeRecoveryClient & {
  connect: jest.Mock;
  disconnect: jest.Mock;
  setConnected: (v: boolean) => void;
} {
  let state = connected;
  return {
    isConnected: () => state,
    connect: jest.fn(() => {
      state = true;
    }),
    disconnect: jest.fn(() => {
      state = false;
    }),
    setConnected: (v: boolean) => {
      state = v;
    },
  };
}

const noop = () => undefined;

describe('installBfcacheRecovery', () => {
  it('registers freeze/resume on the document and pageshow on the window', () => {
    const doc = new FakeTarget();
    const win = new FakeTarget();
    installBfcacheRecovery(makeClient(true), { doc: doc as never, win: win as never, log: noop });
    expect(doc.has('freeze')).toBe(true);
    expect(doc.has('resume')).toBe(true);
    expect(win.has('pageshow')).toBe(true);
  });

  it('disconnects cleanly on freeze only when connected', () => {
    const doc = new FakeTarget();
    const client = makeClient(true);
    installBfcacheRecovery(client, { doc: doc as never, win: new FakeTarget() as never, log: noop });

    doc.dispatch('freeze');
    expect(client.disconnect).toHaveBeenCalledTimes(1);

    // Already disconnected → a second freeze must not disconnect again.
    doc.dispatch('freeze');
    expect(client.disconnect).toHaveBeenCalledTimes(1);
  });

  it('reconnects on resume only when disconnected', () => {
    const doc = new FakeTarget();
    const client = makeClient(false);
    installBfcacheRecovery(client, { doc: doc as never, win: new FakeTarget() as never, log: noop });

    doc.dispatch('resume');
    expect(client.connect).toHaveBeenCalledTimes(1);

    // Now connected → a redundant resume must not reconnect.
    doc.dispatch('resume');
    expect(client.connect).toHaveBeenCalledTimes(1);
  });

  it('reconnects on pageshow only when the page was restored from cache', () => {
    const win = new FakeTarget();
    const client = makeClient(false);
    installBfcacheRecovery(client, { doc: new FakeTarget() as never, win: win as never, log: noop });

    win.dispatch('pageshow', { persisted: false } as Partial<Event>);
    expect(client.connect).not.toHaveBeenCalled();

    win.dispatch('pageshow', { persisted: true } as Partial<Event>);
    expect(client.connect).toHaveBeenCalledTimes(1);
  });

  it('disposer removes every listener', () => {
    const doc = new FakeTarget();
    const win = new FakeTarget();
    const client = makeClient(true);
    const dispose = installBfcacheRecovery(client, { doc: doc as never, win: win as never, log: noop });

    dispose();
    expect(doc.has('freeze')).toBe(false);
    expect(doc.has('resume')).toBe(false);
    expect(win.has('pageshow')).toBe(false);

    doc.dispatch('freeze');
    expect(client.disconnect).not.toHaveBeenCalled();
  });

  it('is a no-op when there are no browser globals', () => {
    const client = makeClient(true);
    const dispose = installBfcacheRecovery(client, { log: noop });
    expect(() => dispose()).not.toThrow();
    expect(client.disconnect).not.toHaveBeenCalled();
  });
});
