import { mergeUnique, pageHasMore, replaceUnique } from './pagination';

type Row = { id: string; n: number };
const getKey = (row: Row) => row.id;

describe('mergeUnique', () => {
  it('returns the same array when the page is empty', () => {
    const current: Row[] = [{ id: 'a', n: 1 }];
    expect(mergeUnique(current, [], getKey)).toBe(current);
  });

  it('appends unseen rows and skips duplicates', () => {
    const current: Row[] = [{ id: 'a', n: 1 }, { id: 'b', n: 2 }];
    const merged = mergeUnique(current, [{ id: 'b', n: 2 }, { id: 'c', n: 3 }], getKey);
    expect(merged.map((row) => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('keeps the newest copy of a row that shifted between pages', () => {
    const current: Row[] = [{ id: 'a', n: 1 }];
    const merged = mergeUnique(current, [{ id: 'a', n: 9 }], getKey);
    expect(merged).toHaveLength(1);
    expect(merged[0].n).toBe(1);
  });

  it('does not mutate the array it was given', () => {
    const current: Row[] = [{ id: 'a', n: 1 }];
    mergeUnique(current, [{ id: 'b', n: 2 }], getKey);
    expect(current).toHaveLength(1);
  });
});

describe('replaceUnique', () => {
  it('dedupes a page while preserving order', () => {
    const rows: Row[] = [{ id: 'b', n: 1 }, { id: 'a', n: 2 }, { id: 'b', n: 3 }];
    expect(replaceUnique(rows, getKey).map((row) => row.id)).toEqual(['b', 'a']);
  });
});

describe('pageHasMore', () => {
  it('treats a full page as possibly having more', () => {
    expect(pageHasMore(20, 20)).toBe(true);
  });
  it('treats a short page as the end of data', () => {
    expect(pageHasMore(19, 20)).toBe(false);
    expect(pageHasMore(0, 20)).toBe(false);
  });
});
