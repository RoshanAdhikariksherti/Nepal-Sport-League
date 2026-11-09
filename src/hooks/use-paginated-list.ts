import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { friendlyError } from '@/lib/errors';
import { mergeUnique, pageHasMore, replaceUnique } from '@/lib/pagination';

export type Page<T> = {
  /** Rows for this page, already ordered exactly as they should appear. */
  rows: T[];
  /** True total when the query can provide one (e.g. count(*) over ()). */
  total?: number | null;
};

export type PaginatedListOptions<T> = {
  /**
   * Identity of the query. Any change (search text, filter, tab) resets the
   * list and fetches page one again. Screens pass every filter here, so a
   * keystroke cannot leave rows from the previous query on screen.
   */
  queryKey: string;
  fetchPage: (offset: number, limit: number) => Promise<Page<T>>;
  getKey: (item: T) => string;
  pageSize?: number;
  /** Delay before the first page is requested (search debounce). */
  debounceMs?: number;
  /** When false the hook stays idle and clears its rows. */
  enabled?: boolean;
};

export type PaginatedList<T> = {
  items: T[];
  /** Loading only until the first page resolves; re-focus keeps rows on screen. */
  status: 'loading' | 'ready' | 'error';
  error: string;
  hasMore: boolean;
  total: number | null;
  loadingMore: boolean;
  loadMore: () => void;
  refresh: () => void;
  /** Escape hatch for optimistic updates (mark-as-read, delete, mute). */
  setItems: (update: T[] | ((current: T[]) => T[])) => void;
};

/**
 * Offset-paginated list with focus refresh, request de-duplication and
 * out-of-order response protection.
 *
 * Why a hook instead of duplicating the logic in every screen:
 *  - only one page request is in flight per query, so re-focusing a screen
 *    cannot stack duplicate requests;
 *  - responses belonging to a superseded query (fast typing, tab switch) are
 *    dropped instead of overwriting the newer results;
 *  - rows are merged by key, which absorbs the duplicate rows that offset
 *    pagination produces when new records are inserted while paging.
 */
export function usePaginatedList<T>({
  queryKey,
  fetchPage,
  getKey,
  pageSize = 20,
  debounceMs = 0,
  enabled = true,
}: PaginatedListOptions<T>): PaginatedList<T> {
  const [items, setItems] = useState<T[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(true);
  const [total, setTotal] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  // Callbacks are read through a ref refreshed after every commit, so fetchPage
  // and getKey never have to be dependencies of the fetch effect: a re-render
  // cannot cancel an in-flight page request.
  const callbacksRef = useRef({ fetchPage, getKey });
  useLayoutEffect(() => {
    callbacksRef.current = { fetchPage, getKey };
  });

  // Mutable request bookkeeping. A ref keeps a superseded request from writing
  // into the state of the query that replaced it.
  const stateRef = useRef({ requestId: 0, offset: 0, hasMore: true, loadingMore: false, mounted: true, queryKey: '' });

  useEffect(() => {
    const state = stateRef.current;
    state.mounted = true;
    return () => {
      state.mounted = false;
      // Invalidate any in-flight request so its late response is ignored.
      state.requestId += 1;
    };
  }, []);

  const loadFirstPage = useCallback(async () => {
    const state = stateRef.current;
    const requestId = ++state.requestId;
    state.offset = 0;
    state.hasMore = true;
    state.loadingMore = false;

    if (!enabled) {
      setItems([]);
      setStatus('ready');
      setHasMore(false);
      setError('');
      return;
    }

    // Keep existing rows visible while re-validating on focus; only a cold
    // list shows the skeleton.
    setStatus((current) => (current === 'ready' ? current : 'loading'));
    try {
      const page = await callbacksRef.current.fetchPage(0, pageSize);
      if (!state.mounted || requestId !== state.requestId) return;
      state.offset = page.rows.length;
      state.hasMore = pageHasMore(page.rows.length, pageSize);
      setItems(replaceUnique(page.rows, callbacksRef.current.getKey));
      setHasMore(state.hasMore);
      setTotal(typeof page.total === 'number' ? page.total : null);
      setError('');
      setStatus('ready');
    } catch (cause) {
      if (!state.mounted || requestId !== state.requestId) return;
      setError(friendlyError(cause));
      setStatus('error');
    }
  }, [enabled, pageSize]);

  useFocusEffect(
    useCallback(() => {
      // Recording the key here makes the dependency explicit: a new query cancels
      // the pending debounce from the previous one instead of racing it.
      stateRef.current.queryKey = queryKey;
      if (debounceMs > 0) {
        const timer = setTimeout(() => { void loadFirstPage(); }, debounceMs);
        return () => clearTimeout(timer);
      }
      void loadFirstPage();
      return undefined;
    }, [loadFirstPage, debounceMs, queryKey]),
  );

  const loadMore = useCallback(() => {
    const state = stateRef.current;
    if (!state.mounted || !enabled) return;
    if (!state.hasMore || state.loadingMore || state.offset === 0) return;

    state.loadingMore = true;
    setLoadingMore(true);
    const requestId = state.requestId;
    const offset = state.offset;

    void (async () => {
      try {
        const page = await callbacksRef.current.fetchPage(offset, pageSize);
        if (!state.mounted || requestId !== state.requestId) return;
        state.offset = offset + page.rows.length;
        state.hasMore = pageHasMore(page.rows.length, pageSize);
        setItems((current) => mergeUnique(current, page.rows, callbacksRef.current.getKey));
        setHasMore(state.hasMore);
        if (typeof page.total === 'number') setTotal(page.total);
      } catch (cause) {
        if (!state.mounted || requestId !== state.requestId) return;
        // A failed page must not wipe the rows the user can already see.
        setError(friendlyError(cause));
      } finally {
        if (state.mounted && requestId === state.requestId) {
          state.loadingMore = false;
          setLoadingMore(false);
        }
      }
    })();
  }, [enabled, pageSize]);

  const refresh = useCallback(() => { void loadFirstPage(); }, [loadFirstPage]);

  return { items, status, error, hasMore, total, loadingMore, loadMore, refresh, setItems };
}
