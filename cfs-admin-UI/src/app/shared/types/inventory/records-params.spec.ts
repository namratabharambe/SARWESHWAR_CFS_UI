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

describe('Inventory date range -> whole local days, sent as UTC (like Gate Events)', () => {
  const utc = (y: number, m: number, d: number, h: number, mi: number, se: number) => new Date(y, m - 1, d, h, mi, se).toISOString().replace(/\.\d{3}Z$/, 'Z');

  it('a bare day = its local 00:00:00 to 23:59:59 as UTC; a picked minute is kept (To to :59); a zoned value as sent', () => {
    const p = recordsParams({ ...EMPTY_ADVANCED, gateInFrom: '2026-12-07', gateInTo: '2026-12-07', gateOutFrom: '2026-12-01T10:30', gateOutTo: '2026-12-08T10:30Z' }, 1, 10);
    expect([p['gateInFrom'], p['gateInTo'], p['gateOutFrom'], p['gateOutTo']]).toEqual([utc(2026, 12, 7, 0, 0, 0), utc(2026, 12, 7, 23, 59, 59), utc(2026, 12, 1, 10, 30, 0), '2026-12-08T10:30Z']);
    expect(String(p['gateInFrom'])).toMatch(/Z$/);
  });

  it('the Inventory screen: date range and single date both go as the local day in UTC (no UTC-day date=)', async () => {
    const { TestBed } = await import('@angular/core/testing');
    const { provideHttpClient } = await import('@angular/common/http');
    const { provideHttpClientTesting } = await import('@angular/common/http/testing');
    const { provideRouter } = await import('@angular/router');
    const { InventoryService } = await import('shared/services/inventory.service');
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const s = TestBed.inject(InventoryService);
    s.rangeFrom.set('2026-12-07');
    s.rangeTo.set('2026-12-07');
    expect([s.tableQuery()['gateInFrom'], s.tableQuery()['gateInTo']]).toEqual([utc(2026, 12, 7, 0, 0, 0), utc(2026, 12, 7, 23, 59, 59)]);
    s.rangeTo.set('2026-12-07T18:45');
    expect(s.tableQuery()['gateInTo']).toBe(utc(2026, 12, 7, 18, 45, 59));
    s.rangeFrom.set('');
    s.rangeTo.set('');
    s.dateFilter.set('2026-12-05');
    const q = s.tableQuery();
    expect([q['gateInFrom'], q['gateInTo'], q['date']]).toEqual([utc(2026, 12, 5, 0, 0, 0), utc(2026, 12, 5, 23, 59, 59), undefined]);
  });
});
