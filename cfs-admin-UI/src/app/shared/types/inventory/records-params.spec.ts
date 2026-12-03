import { EMPTY_ADVANCED, recordsParams } from './inventory-view';

describe('Advanced Search -> GET /inventory/containers/records', () => {
  it('sends "All" for open dropdowns, includeNullYardLocation=true, and only the filled-in text / date fields', () => {
    const p = recordsParams({ ...EMPTY_ADVANCED, containerNo: ' MSKU1234567 ', size: '40', line: 'MAERSK', hazardous: 'Yes', reefer: 'No', truck: 'MH01' }, 2, 10);
    expect(p).toMatchObject({
      page: 2, pageSize: 10, includeNullYardLocation: true, sort: 'date_desc',
      status: 'All', byCargo: 'All', size: '40', type: 'All', shippingLine: 'MAERSK', yardBlock: 'All', holdStatus: 'All',
      location: 'All locations', dwell: 'All', containerNo: 'MSKU1234567', hazardous: true, reefer: false,
    });
    expect(p['boe']).toBeUndefined(); // empty text: left out
    expect(p['gateInFrom']).toBeUndefined();
    expect('truck' in p).toBe(false); // no API filter for it
  });
});

import { pagedTotal } from 'shared/services/inventory-api.service';

describe('Paged list total (Next page in the Inventory table)', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));
  it('finds the total under the usual names, nested, or from total pages', () => {
    expect(pagedTotal({ items: rows(10), totalCount: 57 }, 1, 10)).toBe(57);
    expect(pagedTotal({ data: rows(10), totalRecords: 57 }, 1, 10)).toBe(57);
    expect(pagedTotal({ items: rows(10), pagination: { total: 57 } }, 1, 10)).toBe(57);
    expect(pagedTotal({ records: rows(10), totalPages: 6 }, 1, 10)).toBe(60);
  });
  it('no total sent: a full page still allows Next; a short page is the last', () => {
    expect(pagedTotal(rows(10), 1, 10)).toBe(11);
    expect(pagedTotal({ items: rows(4) }, 3, 10)).toBe(24);
  });
});

describe('Inventory row: a task destination is not the yard location until the task is completed', () => {
  it('In Progress task already in its destination slot: "Moving to F-5-A-1", no slot; Completed / no task: the slot', async () => {
    const { toInventoryItem } = await import('shared/services/inventory-api.service');
    const { locationCode } = await import('shared/types/inventory/inventory-view');
    const row = (taskStatus: string, taskDestination = 'F-5-A-1') => ({
      containerNo: 'TRHU1202788', currentLocation: 'F-5-A-1', yardSlot: { block: 'F', row: '5', bay: 'A', tier: '1' },
      yardStatus: 'In Yard', gateInAt: '2026-12-02T10:27:05Z', gateOutAt: null, taskId: 'TSK-001011', taskStatus, taskDestination,
    });
    const open = toInventoryItem(row('IN_PROGRESS'));
    expect([open.block, locationCode(open)]).toEqual(['-', 'Moving to F-5-A-1']);
    expect(locationCode(toInventoryItem(row('ASSIGNED')))).toBe('Moving to F-5-A-1');
    expect(locationCode(toInventoryItem(row('COMPLETED')))).toBe('F-5-A-1');
    expect(locationCode(toInventoryItem(row('-', '-')))).toBe('F-5-A-1'); // no task
    expect(locationCode(toInventoryItem(row('IN_PROGRESS', 'C-3-H-1')))).toBe('F-5-A-1'); // slot is not the task's destination
  });
});
