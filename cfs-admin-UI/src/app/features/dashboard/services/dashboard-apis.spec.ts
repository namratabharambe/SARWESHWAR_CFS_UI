import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { GateEventService } from 'shared/services/gate-event.service';
import { InventoryApiService } from 'shared/services/inventory-api.service';

/** The backend's Dashboard endpoints: the request sent and the response read. */
describe('Dashboard APIs', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });

  it('GET /gate/counts/series: from, to, bucket, tz sent; { bucket, items } read with inYard (ISO times with offset)', () => {
    let got: unknown;
    TestBed.inject(GateEventService).getCountsSeries('2026-12-02T00:00:00.000Z', '2026-12-03T00:00:00.000Z', 'hour').subscribe((p) => (got = p));
    const req = http.expectOne((r) => r.url.endsWith('/gate/counts/series'));
    expect(['from', 'to', 'bucket', 'tz'].map((k) => req.request.params.get(k))).toEqual(['2026-12-02T00:00:00.000Z', '2026-12-03T00:00:00.000Z', 'hour', 'Asia/Kolkata']);
    // The backend's shape (release notes): { bucket, items: [{ at, gateIn, gateOut, inYard }] }, at = yyyy-MM-ddTHH:mm:ss+05:30.
    req.flush({ bucket: 'hour', items: [{ at: '2026-12-04T09:00:00+05:30', gateIn: 12, gateOut: 9, inYard: 431 }, { at: '2026-12-04T10:00:00+05:30', gateIn: 0, gateOut: 0, inYard: 431 }] });
    expect(got).toEqual([
      { at: Date.parse('2026-12-04T03:30:00Z'), gateIn: 12, gateOut: 9, inYard: 431 },
      { at: Date.parse('2026-12-04T04:30:00Z'), gateIn: 0, gateOut: 0, inYard: 431 },
    ]);
  });

  it('GET /inventory/yard/summary: at and tz sent', () => {
    TestBed.inject(InventoryApiService).yardSummary('2026-12-04T10:00:00.000Z').subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/inventory/yard/summary'));
    expect([req.request.params.get('at'), req.request.params.get('tz')]).toEqual(['2026-12-04T10:00:00.000Z', 'Asia/Kolkata']);
    req.flush({});
  });

  it('GET /inventory/summary/by-line: In Yard, top 8 by default; plain list or { byLine }', () => {
    const api = TestBed.inject(InventoryApiService);
    const got: unknown[] = [];
    api.byLine().subscribe((l) => got.push(l));
    const req = http.expectOne((r) => r.url.endsWith('/inventory/summary/by-line'));
    expect([req.request.params.get('location'), req.request.params.get('top')]).toEqual(['In Yard', '8']);
    req.flush([{ line: 'MSC', total: 610, size20: 220, size40: 370, size45: 20 }]);
    api.byLine({ top: 3 }).subscribe((l) => got.push(l));
    http.expectOne((r) => r.url.endsWith('/inventory/summary/by-line')).flush({ byLine: [{ line: 'Others', total: 5, size20: 5 }] });
    expect(got).toEqual([[{ line: 'MSC', total: 610, size20: 220, size40: 370, size45: 20 }], [{ line: 'Others', total: 5, size20: 5, size40: 0, size45: 0 }]]);
  });

  it('GET /gate/visits: IncludeImages sent only when images are wanted', () => {
    const gate = TestBed.inject(GateEventService);
    gate.getVisits({ page: 1, pageSize: 200, includeImages: false }).subscribe();
    gate.getVisits({ page: 1, pageSize: 10 }).subscribe();
    const [noImg, img] = http.match((r) => r.url.endsWith('/gate/visits'));
    expect(noImg.request.params.has('IncludeImages')).toBe(false);
    expect(img.request.params.get('IncludeImages')).toBe('true');
  });
});
