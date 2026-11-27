import { describe, expect, it } from 'vitest';
import { typeCounts } from './inventory-view';

describe('typeCounts (Inventory by Type from GET /inventory/summary)', () => {
  it('reads an object or a list, case-insensitively', () => {
    expect(typeCounts({ byType: { Dry: 10, Reefer: 2 } })).toEqual({ dry: 10, reefer: 2 });
    expect(typeCounts({ types: [{ type: 'Dry', count: 4 }, { name: 'Tanker', value: 1 }] })).toEqual({ dry: 4, tanker: 1 });
  });
  it('reads GET /inventory/counts byType.items', () => {
    const counts = { totalContainers: 1662, byType: { total: 1662, dry: { count: 1662, percentage: 100 }, items: [{ type: 'Dry', count: 1662 }, { type: 'Open Top', count: 3 }, { type: 'Reefer', count: 0 }] } };
    expect(typeCounts(counts)).toEqual({ dry: 1662, 'open top': 3, reefer: 0 });
  });
  it('is null when the summary has no type breakdown', () => {
    expect(typeCounts({ total: 5, byCargo: { import: 3 } })).toBeNull();
    expect(typeCounts(null)).toBeNull();
  });
});
