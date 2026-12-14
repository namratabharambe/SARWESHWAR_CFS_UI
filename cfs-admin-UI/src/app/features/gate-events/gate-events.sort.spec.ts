import { describe, expect, it } from 'vitest';
import { sortRows } from 'shared/utility/table-sort.util';

// The Gate Events component sorts with sortRows over its rows (sortValue per column); this checks the rule it relies on.
describe('Gate Events column sort', () => {
  const ev = (containerNo: string, confidence: number, t: number) => ({ containerNo, confidence, t });
  const rows = [ev('MSCU2', 91, 3), ev('HLBU9', 99, 1), ev('MSCU10', 91, 2)];
  it('sorts every loaded event by the column, ties newest first', () => {
    const newest = (a: { t: number }, b: { t: number }) => b.t - a.t;
    expect(sortRows(rows, 'container-asc', (e) => e.containerNo, newest).map((e) => e.containerNo)).toEqual(['HLBU9', 'MSCU2', 'MSCU10']);
    expect(sortRows(rows, 'confidence-desc', (e) => e.confidence, newest).map((e) => e.containerNo)).toEqual(['HLBU9', 'MSCU2', 'MSCU10']);
    expect(sortRows(rows, 'confidence-asc', (e) => e.confidence, newest).map((e) => e.containerNo)).toEqual(['MSCU2', 'MSCU10', 'HLBU9']);
  });
});
