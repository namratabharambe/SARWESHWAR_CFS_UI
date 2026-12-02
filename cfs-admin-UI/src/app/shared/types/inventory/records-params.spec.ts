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
