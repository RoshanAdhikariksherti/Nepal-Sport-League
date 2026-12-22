import { supabase } from './supabase';
import { realtimeStatusLogger } from './diagnostics';

/**
 * Central, refcounted realtime channel registry.
 *
 * The Phase-0 audit found the existing per-screen lifecycle to be exemplary
 * (20/20 channels paired, 0 leaks) but hand-rolled 20x, and flagged that two
 * screens mounted at once (home tab + map tab on `challenges`, or two views on
 * `spot_posts` / `messages`) each open their own Supabase channel for the same
 * table (audit R-01/02/03). This manager lets identical subscriptions share ONE
 * underlying channel: the channel is created on the first consumer and removed
 * only when the last consumer releases it.
 *
 * It is intentionally dependency-free and transport-injected so the pure
 * refcount logic can be unit-tested without React or a live Supabase client.
 * No backend/schema change is made or implied here — publication membership is
 * DB-side and out of scope; this only manages client subscribe/unsubscribe.
 */

export type RealtimeEvent = '*' | 'INSERT' | 'UPDATE' | 'DELETE';

export interface RealtimePayload {
  eventType?: string;
  schema?: string;
  table?: string;
  commit_timestamp?: string;
  errors?: unknown;
  new?: Record<string, unknown>;
  old?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export type RealtimeHandler = (payload: RealtimePayload) => void;

/** Minimal shape of a Supabase realtime channel that this manager relies on. */
export interface ChannelLike {
  on(
    type: 'postgres_changes',
    filter: Record<string, unknown>,
    callback: (payload: RealtimePayload) => void,
  ): ChannelLike;
  subscribe(logger?: (status: string, error?: Error) => void): ChannelLike;
}

/** Minimal shape of the Supabase client surface used for channel lifecycle. */
export interface RealtimeTransport {
  channel(name: string): ChannelLike;
  removeChannel(channel: ChannelLike): unknown;
}

export interface AcquireOptions {
  table: string;
  event?: RealtimeEvent;
  filter?: string;
  handler: RealtimeHandler;
}

export interface RealtimeLease {
  release: () => void;
}

export interface RealtimeManager {
  acquire: (options: AcquireOptions) => RealtimeLease;
  /** Number of currently live (refcount > 0) shared channels. For tests/diagnostics. */
  size: () => number;
  /** Current refcount for a key, or 0 when nothing is subscribed. For tests/diagnostics. */
  refCount: (parts: ChannelKeyParts) => number;
}

export interface ChannelKeyParts {
  table: string;
  event?: RealtimeEvent;
  filter?: string;
}

/**
 * Stable sharing key for a subscription. Includes `event` so a consumer that
 * only wants `INSERT` never receives `UPDATE`/`DELETE` noise from a co-located
 * `*` consumer — sharing is limited to subscriptions with identical semantics,
 * which is strictly safer than the table+filter-only key while still deduping
 * the audit's same-table double-subscriptions (all three use `event: '*'`).
 */
export function channelKey(parts: ChannelKeyParts): string {
  const event = parts.event ?? '*';
  return `${parts.table}|${event}|${parts.filter ?? ''}`;
}

let nameCounter = 0;

/**
 * Physical channel name for a freshly created channel. The counter makes every
 * creation unique so a StrictMode/fast-refresh remount never collides with a
 * channel Supabase is still tearing down (a reused name would otherwise be
 * handed back already-subscribed and reject additional `.on()` calls). Sharing
 * is achieved at the registry level by reusing the stored channel object, so a
 * unique physical name does not prevent dedup.
 */
export function buildChannelName(parts: ChannelKeyParts, counter: number): string {
  return `rt:${parts.table}:${parts.event ?? '*'}:${parts.filter ?? '-'}:${counter}`;
}

interface RegistryEntry {
  channel: ChannelLike;
  handlers: Set<RealtimeHandler>;
  refCount: number;
}

export interface CreateManagerOptions {
  statusLogger?: (channel: string) => (status: string, error?: Error) => void;
  onError?: (message: string, cause: unknown) => void;
}

export function createRealtimeManager(
  transport: RealtimeTransport,
  options: CreateManagerOptions = {},
): RealtimeManager {
  const registry = new Map<string, RegistryEntry>();
  const statusLogger = options.statusLogger ?? realtimeStatusLogger;
  const report = options.onError
    ?? ((message: string, cause: unknown) => { console.error(`[realtime-manager] ${message}`, cause); });

  return {
    acquire({ table, event = '*', filter, handler }: AcquireOptions): RealtimeLease {
      const key = channelKey({ table, event, filter });
      let entry = registry.get(key);

      if (!entry) {
        const name = buildChannelName({ table, event, filter }, ++nameCounter);
        const handlers = new Set<RealtimeHandler>();
        entry = { channel: undefined as unknown as ChannelLike, handlers, refCount: 0 };

        const dispatch = (payload: RealtimePayload) => {
          // Copy first: a handler may release (mutating the set) while iterating.
          for (const fn of Array.from(handlers)) {
            try {
              fn(payload);
            } catch (cause) {
              report(`handler error on "${name}"`, cause);
            }
          }
        };

        try {
          const channel = transport.channel(name);
          const filterSpec: Record<string, unknown> = { event, schema: 'public', table };
          if (filter) filterSpec.filter = filter;
          channel.on('postgres_changes', filterSpec, dispatch);
          channel.subscribe(statusLogger(name));
          entry.channel = channel;
        } catch (cause) {
          report(`failed to open channel "${name}"`, cause);
          // Return an inert lease: no channel exists, nothing to remove.
          return { release() {} };
        }

        registry.set(key, entry);
      }

      const bound = entry;
      bound.handlers.add(handler);
      bound.refCount += 1;

      let released = false;
      return {
        release() {
          if (released) return;
          released = true;
          bound.handlers.delete(handler);
          bound.refCount -= 1;
          if (bound.refCount <= 0 && registry.get(key) === bound) {
            registry.delete(key);
            try {
              void transport.removeChannel(bound.channel);
            } catch (cause) {
              report('failed to remove channel', cause);
            }
          }
        },
      };
    },
    size() {
      return registry.size;
    },
    refCount(parts: ChannelKeyParts) {
      return registry.get(channelKey(parts))?.refCount ?? 0;
    },
  };
}

/** Process-wide manager used by `useRealtimeChannel`. */
export const realtimeManager: RealtimeManager = createRealtimeManager({
  channel: (name) => supabase.channel(name) as unknown as ChannelLike,
  removeChannel: (channel) => supabase.removeChannel(channel as never),
});
