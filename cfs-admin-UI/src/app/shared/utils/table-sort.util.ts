export type SortDir = 'asc' | 'desc';

/**
 * A list's sort as one string: `<column>-<asc|desc>` ("date-desc", "container-asc"). An older value with no
 * direction ("size", "status", from the filter panel's Sort by) is ascending.
 */
export function parseSort(sort: string): { col: string; dir: SortDir } {
  const m = /^(.*)-(asc|desc)$/.exec(sort ?? '');
  return m ? { col: m[1], dir: m[2] as SortDir } : { col: sort ?? '', dir: 'asc' };
}

/** The sort after clicking a column header: the same column flips; another column starts at `firstDir`. */
export function nextSort(current: string, col: string, firstDir: SortDir = 'asc'): string {
  const s = parseSort(current);
  return s.col === col ? `${col}-${s.dir === 'asc' ? 'desc' : 'asc'}` : `${col}-${firstDir}`;
}

export type SortValue = string | number | boolean | null | undefined;

/** Numbers by size, text A–Z with numbers in it compared as numbers (B-2 before B-10); empty values always last. */
export function compareSortValues(a: SortValue, b: SortValue, dir: SortDir): number {
  const empty = (v: SortValue) => v === null || v === undefined || v === '' || v === '—' || v === '-' || (typeof v === 'number' && isNaN(v));
  if (empty(a) || empty(b)) return empty(a) === empty(b) ? 0 : empty(a) ? 1 : -1;
  const x = typeof a === 'boolean' ? Number(a) : a;
  const y = typeof b === 'boolean' ? Number(b) : b;
  const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
  return dir === 'asc' ? c : -c;
}

/** A sorted copy of `rows` by `sort` (see parseSort); ties keep `tieBreak`'s order (e.g. newest first). */
export function sortRows<T>(rows: T[], sort: string, value: (row: T, col: string) => SortValue, tieBreak?: (a: T, b: T) => number): T[] {
  const { col, dir } = parseSort(sort);
  return [...rows].sort((a, b) => compareSortValues(value(a, col), value(b, col), dir) || (tieBreak ? tieBreak(a, b) : 0));
}
