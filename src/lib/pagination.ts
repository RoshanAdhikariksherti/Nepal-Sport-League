/**
 * Pure helpers shared by every paginated list in the app. Keeping them free of
 * React/native imports makes them trivially unit-testable (see pagination.test.ts).
 */

/**
 * Merge a freshly fetched page into the rows already on screen, dropping rows
 * that are already present and keeping the first occurrence.
 *
 * Offset pagination is not stable under concurrent inserts (a new row at the
 * top of an ordered query shifts every later row down by one). De-duplicating by
 * a stable key prevents the duplicated-row flicker that produces on-device.
 */
export function mergeUnique<T>(current: readonly T[], incoming: readonly T[], getKey: (item: T) => string): T[] {
  if (incoming.length === 0) return current as T[];
  const seen = new Set<string>();
  for (const item of current) seen.add(getKey(item));
  const merged = current.slice() as T[];
  for (const item of incoming) {
    const key = getKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

/** Replace the current rows with a de-duplicated first page. */
export function replaceUnique<T>(rows: readonly T[], getKey: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    const key = getKey(row);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

/**
 * A short page is the only reliable "end of data" signal for RPCs that do not
 * return a total count. Asking for exactly `pageSize` rows back means there may
 * be another page.
 */
export function pageHasMore(rowsReturned: number, pageSize: number): boolean {
  return rowsReturned >= pageSize;
}
