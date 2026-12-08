import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';

/** Live shapes (GET /inventory/containers/records, 7 Dec 2026). */
const rec = (id: string, no: string, inAt: string, outAt: string | null) => ({ id, containerNo: no, sizeType: '40', isoCode: '45G1', line: 'HLB', status: outAt ? 'Gate-Out' : 'In Yard', yardStatus: outAt ? 'Gate Out' : 'In Yard', gateInAt: inAt, gateOutAt: outAt, daysInYard: 0 });

describe('Inventory with a date filter lists gate events (like Gate Events)', () => {
  it('in and out on the day = 2 rows; a gate-out-only record is not a Gate In; a gate-out of an earlier arrival counts', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const s = TestBed.inject(InventoryService);
    const http = TestBed.inject(HttpTestingController);
    s.dateFilter.set('2026-12-07');
    expect(s.eventMode()).toBe(true);
    s.loadPage();

    const inReq = http.expectOne((r) => r.url.endsWith('/containers/records') && r.params.has('gateInFrom'));
    expect(inReq.request.params.has('gateOutFrom')).toBe(false);
    inReq.flush({ items: [
      rec('A', 'MSCU1000001', '2026-12-07T04:00:00Z', '2026-12-07T09:00:00Z'), // in and out today
      rec('B', 'MSCU1000002', '2026-12-07T05:00:00Z', null), // in today, still in the yard
      rec('C', 'HLBU3275433', '2026-12-07T10:00:00Z', '2026-12-07T10:00:00Z'), // gate-out only (in = out)
    ], totalCount: 3 });
    const outReq = http.expectOne((r) => r.url.endsWith('/containers/records') && r.params.has('gateOutFrom'));
    expect(outReq.request.params.has('gateInFrom')).toBe(false);
    expect(outReq.request.params.get('gateOutFrom')).toBe(inReq.request.params.get('gateInFrom'));
    outReq.flush({ items: [
      rec('A', 'MSCU1000001', '2026-12-07T04:00:00Z', '2026-12-07T09:00:00Z'),
      rec('C', 'HLBU3275433', '2026-12-07T10:00:00Z', '2026-12-07T10:00:00Z'),
      rec('D', 'MSCU1000004', '2026-12-05T06:00:00Z', '2026-12-07T08:00:00Z'), // came in on 5 Dec, left today
    ], totalCount: 3 });

    expect(s.listTotal()).toBe(5); // 2 gate ins (A, B) + 3 gate outs (A, C, D)
    expect(s.paginatedContainers().map((c) => `${c.containerNo} ${c.event}`)).toEqual([
      'HLBU3275433 Gate Out', 'MSCU1000001 Gate Out', 'MSCU1000004 Gate Out', 'MSCU1000002 Gate In', 'MSCU1000001 Gate In',
    ]); // newest event first
    expect(new Set(s.paginatedContainers().map((c) => c.id)).size).toBe(5);

    // Page change: no new calls.
    s.currentPage.set(1);
    s.loadPage();
    http.expectNone((r) => r.url.endsWith('/containers/records'));

    // No date: back to one row per container.
    s.dateFilter.set('');
    expect(s.eventMode()).toBe(false);
  });
});
