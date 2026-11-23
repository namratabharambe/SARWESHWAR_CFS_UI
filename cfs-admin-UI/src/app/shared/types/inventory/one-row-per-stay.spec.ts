import { ContainerInventoryItem } from './inventory.interface';
import { lifecycleOf, oneRowPerStay } from './inventory-view';

const row = (id: string, no: string, out: boolean, at: string, extra: Partial<ContainerInventoryItem> = {}): ContainerInventoryItem => ({
  id, containerNo: no, sizeType: '40', line: '-', fullEmpty: 'Full', currentLocation: out ? 'Gate Out' : 'In Yard', block: out ? '-' : 'B', row: '-', bay: '-', tier: '-',
  yardStatus: out ? 'Gate Out' : 'In Yard', lastAction: out ? 'Gated Out' : 'Gated In', lastUpdated: at, daysInYard: 0, holds: '-',
  arrivalDate: at, ...(out ? { gateOutDate: at } : {}), ...extra,
});

describe('oneRowPerStay', () => {
  it('updates the gate-in row with its later gate-out instead of listing a second row', () => {
    const list = oneRowPerStay([
      row('in-1', 'MSCU1', false, '2026-11-01T10:00:00Z', { line: 'MSC' }),
      row('out-1', 'MSCU1', true, '2026-11-04T12:00:00Z'),
      row('in-2', 'TCNU2', false, '2026-11-02T09:00:00Z'),
    ]);
    expect(list.map((c) => c.id)).toEqual(['in-1', 'in-2']);
    const stay = list[0];
    expect(lifecycleOf(stay)).toBe('Gate Out');
    expect(stay.arrivalDate).toBe('2026-11-01T10:00:00Z');
    expect(stay.gateOutDate).toBe('2026-11-04T12:00:00Z');
    expect(stay.daysInYard).toBe(3);
    expect(stay.line).toBe('MSC');
    expect(lifecycleOf(list[1])).toBe('In Yard');
  });
  it('keeps a new gate-in after the gate-out as In Yard, and a gate-out with no gate-in as it is', () => {
    const list = oneRowPerStay([
      row('in-1', 'MSCU1', false, '2026-11-01T10:00:00Z'),
      row('out-1', 'MSCU1', true, '2026-11-04T12:00:00Z'),
      row('in-2', 'MSCU1', false, '2026-11-10T08:00:00Z'),
      row('out-9', 'ZZZU9', true, '2026-11-05T08:00:00Z'),
    ]);
    expect(list.map((c) => [c.id, lifecycleOf(c)])).toEqual([['in-1', 'Gate Out'], ['in-2', 'In Yard'], ['out-9', 'Gate Out']]);
  });
});
