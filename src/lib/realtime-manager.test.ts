import {
  createRealtimeManager,
  channelKey,
  buildChannelName,
  type ChannelLike,
  type RealtimeHandler,
  type RealtimePayload,
} from './realtime-manager';

// Isolate the pure manager from the live Supabase client and diagnostics module
// so the unit test never boots a real client in the node test environment.
// jest.mock is hoisted above the import by babel-plugin-jest.
jest.mock('./supabase', () => ({ supabase: {} }));
jest.mock('./diagnostics', () => ({ realtimeStatusLogger: () => () => {} }));

// The manager's transport is injected, so no live Supabase client is needed.
// The hook itself is not exercised here because jest runs in a `node`
// testEnvironment (jest.config.js) without a DOM/react-test-renderer harness,
// making effect-level rendering unreliable; the pure refcount + key logic is
// what guards against the audit's same-table double-subscription regression.

function makeChannel() {
  const listeners: ((payload: RealtimePayload) => void)[] = [];
  const channel: ChannelLike & {
    filterSpec?: Record<string, unknown>;
    subscribeCount: number;
  } = {
    on: jest.fn((_type: string, filter: Record<string, unknown>, cb: (p: RealtimePayload) => void) => {
      channel.filterSpec = filter;
      listeners.push(cb);
      return channel;
    }),
    subscribe: jest.fn(() => {
      channel.subscribeCount += 1;
      return channel;
    }),
    filterSpec: undefined,
    subscribeCount: 0,
  };
  const emit = (payload: RealtimePayload) => {
    for (const cb of listeners) cb(payload);
  };
  return { channel, emit };
}

function makeTransport() {
  const created: { name: string; channel: ReturnType<typeof makeChannel>['channel'] }[] = [];
  const removed: string[] = [];
  const transport = {
    channel: jest.fn((name: string) => {
      const { channel, emit } = makeChannel();
      created.push({ name, channel });
      (channel as unknown as { __emit: typeof emit }).__emit = emit;
      return channel;
    }),
    removeChannel: jest.fn((channel: ChannelLike) => {
      const found = created.find((c) => c.channel === channel);
      removed.push(found?.name ?? 'unknown');
      return Promise.resolve();
    }),
  };
  const emitAll = (payload: RealtimePayload) => {
    for (const { channel } of created) {
      (channel as unknown as { __emit: (p: RealtimePayload) => void }).__emit(payload);
    }
  };
  return { transport, created, removed, emitAll };
}

const noopLogger = () => () => {};

describe('channelKey', () => {
  it('defaults event to * and empty filter', () => {
    expect(channelKey({ table: 'challenges' })).toBe('challenges|*|');
  });
  it('includes event and filter so different semantics do not share', () => {
    expect(channelKey({ table: 'messages', event: 'INSERT', filter: 'conversation_id=eq.1' }))
      .toBe('messages|INSERT|conversation_id=eq.1');
    expect(channelKey({ table: 'messages', event: '*', filter: 'conversation_id=eq.1' }))
      .not.toBe(channelKey({ table: 'messages', event: 'INSERT', filter: 'conversation_id=eq.1' }));
  });
});

describe('buildChannelName', () => {
  it('produces a unique physical name per counter value', () => {
    const a = buildChannelName({ table: 'challenges' }, 1);
    const b = buildChannelName({ table: 'challenges' }, 2);
    expect(a).not.toBe(b);
    expect(a).toContain('challenges');
  });
});

describe('createRealtimeManager refcounting', () => {
  it('creates the channel on the first acquire', () => {
    const { transport, created } = makeTransport();
    const manager = createRealtimeManager(transport, { statusLogger: noopLogger });
    const handler: RealtimeHandler = jest.fn();
    manager.acquire({ table: 'challenges', handler });
    expect(created).toHaveLength(1);
    expect(created[0].channel.subscribeCount).toBe(1);
    expect(manager.size()).toBe(1);
    expect(manager.refCount({ table: 'challenges' })).toBe(1);
  });

  it('shares ONE channel across two consumers of the same table+event+filter (audit R-01)', () => {
    const { transport, created } = makeTransport();
    const manager = createRealtimeManager(transport, { statusLogger: noopLogger });
    const h1 = jest.fn();
    const h2 = jest.fn();
    const l1 = manager.acquire({ table: 'challenges', handler: h1 });
    const l2 = manager.acquire({ table: 'challenges', handler: h2 });
    expect(created).toHaveLength(1);
    expect(manager.refCount({ table: 'challenges' })).toBe(2);

    // One row change fans out to both handlers through the single channel.
    (created[0].channel as unknown as { __emit: (p: RealtimePayload) => void })
      .__emit({ eventType: 'UPDATE' });
    expect(h1).toHaveBeenCalledTimes(1);
    expect(h2).toHaveBeenCalledTimes(1);

    l1.release();
    l2.release();
  });

  it('removes the channel only when the LAST consumer releases', () => {
    const { transport, removed } = makeTransport();
    const manager = createRealtimeManager(transport, { statusLogger: noopLogger });
    const l1 = manager.acquire({ table: 'spot_posts', handler: jest.fn() });
    const l2 = manager.acquire({ table: 'spot_posts', handler: jest.fn() });

    l1.release();
    expect(removed).toHaveLength(0);
    expect(manager.refCount({ table: 'spot_posts' })).toBe(1);

    l2.release();
    expect(removed).toHaveLength(1);
    expect(manager.size()).toBe(0);
  });

  it('release is idempotent (double release does not over-decrement)', () => {
    const { transport, removed } = makeTransport();
    const manager = createRealtimeManager(transport, { statusLogger: noopLogger });
    const l1 = manager.acquire({ table: 'messages', handler: jest.fn() });
    const l2 = manager.acquire({ table: 'messages', handler: jest.fn() });
    l1.release();
    l1.release();
    expect(removed).toHaveLength(0);
    l2.release();
    expect(removed).toHaveLength(1);
  });

  it('does not share channels with different event or filter', () => {
    const { transport, created } = makeTransport();
    const manager = createRealtimeManager(transport, { statusLogger: noopLogger });
    manager.acquire({ table: 'messages', event: 'INSERT', filter: 'conversation_id=eq.1', handler: jest.fn() });
    manager.acquire({ table: 'messages', event: '*', filter: 'conversation_id=eq.1', handler: jest.fn() });
    expect(created).toHaveLength(2);
  });

  it('passes the filter through to the channel spec', () => {
    const { transport, created } = makeTransport();
    const manager = createRealtimeManager(transport, { statusLogger: noopLogger });
    manager.acquire({ table: 'messages', event: 'UPDATE', filter: 'conversation_id=eq.9', handler: jest.fn() });
    expect(created[0].channel.filterSpec).toEqual({
      event: 'UPDATE',
      schema: 'public',
      table: 'messages',
      filter: 'conversation_id=eq.9',
    });
  });

  it('a throwing handler is isolated and logged, other handlers still run', () => {
    const { transport, created } = makeTransport();
    const onError = jest.fn();
    const manager = createRealtimeManager(transport, { statusLogger: noopLogger, onError });
    const bad: RealtimeHandler = () => { throw new Error('boom'); };
    const good = jest.fn();
    manager.acquire({ table: 'challenges', handler: bad });
    manager.acquire({ table: 'challenges', handler: good });
    (created[0].channel as unknown as { __emit: (p: RealtimePayload) => void })
      .__emit({ eventType: 'INSERT' });
    expect(good).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('handler error'), expect.any(Error));
  });

  it('returns an inert lease and logs when channel creation throws', () => {
    const transport = {
      channel: jest.fn(() => { throw new Error('connect failed'); }),
      removeChannel: jest.fn(),
    };
    const onError = jest.fn();
    const manager = createRealtimeManager(transport, { statusLogger: noopLogger, onError });
    const lease = manager.acquire({ table: 'challenges', handler: jest.fn() });
    expect(manager.size()).toBe(0);
    expect(() => lease.release()).not.toThrow();
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('failed to open channel'), expect.any(Error));
  });
});
