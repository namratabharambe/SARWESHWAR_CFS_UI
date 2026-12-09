import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { filterWindow } from 'shared/components/molecules/date-picker/time-range-picker.component';
import { customRange } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { GateEventService } from 'shared/services/gate-event.service';
import { ReportService } from 'shared/services/report.service';
import { ReportsDataService } from './reports-data.service';
import { ReportsComponent } from './reports.component';

/** The "(24 Hrs)" cards' count requests (eventType, 1 row): answers them; the list request is left. */
const flush24 = (http: HttpTestingController, gateIn = 0, gateOut = 0) =>
  http
    .match((r) => r.url.endsWith('/gate/visits') && r.params.get('pageSize') === '1')
    .forEach((r) => r.flush({ items: [], totalCount: r.request.params.get('eventType') === 'GATE_IN' ? gateIn : gateOut }));
const list = (http: HttpTestingController) => http.expectOne((r) => r.url.endsWith('/gate/visits') && r.params.get('pageSize') !== '1');

const at = (h: number, m = 0) => new Date(2026, 11, 9, h, m).toISOString();
/** Visit V1 came in on 9 Dec 10:00 and went out 14:30; V2 came in 15:00 (sent once per event, as event-time paging does). */
const visits = [
  { visitId: 'V1', containerNumber: 'TGBU4264959', status: 'DEPARTED', events: [{ id: 'e1', eventType: 'GATE_IN', capturedAt: at(10) }] },
  { visitId: 'V1', containerNumber: 'TGBU4264959', status: 'DEPARTED', events: [{ id: 'e2', eventType: 'GATE_OUT', capturedAt: at(14, 30) }] },
  { visitId: 'V2', containerNumber: 'MSCU1234567', status: 'IN_YARD', events: [{ id: 'e3', eventType: 'GATE_IN', capturedAt: at(15) }] },
];

describe('filterWindow (date / date range / time range in report filters)', () => {
  it('puts the From time on the first day and the To time (whole minute) on the last', () => {
    expect(filterWindow({ rangeFrom: '2026-12-08', rangeTo: '2026-12-09', timeFrom: '09:30', timeTo: '18:00' })).toEqual({
      start: new Date(2026, 11, 8, 9, 30).getTime(),
      end: new Date(2026, 11, 9, 18, 0).getTime() + 59_999,
    });
    expect(filterWindow({ date: '2026-12-09', timeFrom: '13:00' })).toEqual({
      start: new Date(2026, 11, 9, 13).getTime(),
      end: new Date(2026, 11, 9, 23, 59, 59, 999).getTime(),
    });
    expect(filterWindow({ date: '2026-12-09' })).toEqual({ start: new Date(2026, 11, 9).getTime(), end: new Date(2026, 11, 9, 23, 59, 59, 999).getTime() });
    expect(filterWindow({})).toEqual({ start: undefined, end: undefined });
  });
});

describe('Gate Operations report: time range, by event time like Gate Events', () => {
  it('sends the date + time range as eventFrom / eventTo, keeps both events of a split visit, and exports what the table counts', () => {
    TestBed.configureTestingModule({ imports: [ReportsComponent], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(ReportsComponent);
    const c = f.componentInstance;
    f.detectChanges();
    http.match((r) => r.url.endsWith('/gate/counts')).forEach((r) => r.flush({}));
    flush24(http);
    // No date: every event, newest first (as Gate Events with no date).
    const first = list(http);
    expect(first.request.params.get('eventFrom')).toBe('2000-01-01T00:00:00.000Z');
    expect(first.request.params.has('from')).toBe(false);
    first.flush({ items: [], totalCount: 0 });

    c.toggleFilters();
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-gate-time-range]')).toBeTruthy();

    c.setDraft('date', '2026-12-09');
    c.setDraft('timeFrom', '14:00');
    c.setDraft('timeTo', '16:00');
    c.applyDraft();
    expect(c.activeFilterCount()).toBe(2); // date + time range
    const req = list(http);
    expect(req.request.params.get('eventFrom')).toBe(new Date(2026, 11, 9, 14).toISOString());
    expect(req.request.params.get('eventTo')).toBe(new Date(new Date(2026, 11, 9, 16).getTime() + 59_999).toISOString());
    // The API sends V1's gate-out (14:30) and V2's gate-in (15:00); V1's gate-in (10:00) is outside and also left out here.
    req.flush({ items: visits, totalCount: 2 });
    f.detectChanges();

    const rows = c.filteredGateOpsWithKpi();
    expect(rows.map((r) => [r.containerNo, r.direction])).toEqual([['MSCU1234567', 'IN'], ['TGBU4264959', 'OUT']]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    expect(c.totalItems()).toBe(2);
    expect(c.getExportRows('ALL', TestBed.inject(ReportService).mapVisitsToGateOperationRows(visits)).length).toBe(2);
    expect(c.windowLabel()).toContain('09 Dec 2026');
  });

  it('keeps a lone gate-in of a departed visit as Gate In (its own direction)', () => {
    const rows = TestBed.runInInjectionContext(() => new ReportService()).mapVisitsToGateOperationRows([visits[0]]);
    expect(rows.map((r) => r.direction)).toEqual(['IN']);
  });
});

describe('ReportsDataService: picker time range and event counts', () => {
  it('applies the time range to the dates and counts gate events as Gate Events does', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const data = TestBed.inject(ReportsDataService);
    data.range.set(customRange(new Date(2026, 11, 9).getTime(), new Date(2026, 11, 9).getTime()));
    data.timeFrom.set('09:00');
    data.timeTo.set('17:00');
    expect(data.window().start).toBe(new Date(2026, 11, 9, 9).getTime());
    expect(data.window().end).toBe(new Date(2026, 11, 9, 17, 1).getTime());
    expect(data.window().label).toContain('09:00 AM – 05:00 PM');

    data.loadForRange();
    http.match((r) => r.url.endsWith('/gate/counts')).forEach((r) => r.flush({ totalGateIn: 99, totalGateOut: 99 }));
    flush24(http); // the 24 h count (not used: a time range is set)
    const req = http.expectOne((r) => r.url === `${GateEventService.getResolvedGateBaseUrl()}/gate/visits` && r.params.get('pageSize') !== '1');
    expect(req.request.params.get('eventFrom')).toBe(new Date(2026, 11, 9, 9).toISOString());
    expect(req.request.params.has('from')).toBe(false);
    req.flush({ items: visits, totalCount: 3, totalPages: 1 });

    expect(data.eventsLoaded()).toBe(true);
    expect([data.gateIn(), data.gateOut()]).toEqual([2, 1]);
  });
});

describe('Gate Operations Gate In / Out cards: the 24-hour count Gate Events and the Dashboard show', () => {
  it('counts the gate events of the last 24 hours, asks again on each visit, and a card click lists those events', () => {
    TestBed.configureTestingModule({ imports: [ReportsComponent], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const open = (gateIn: number, gateOut: number) => {
      const f = TestBed.createComponent(ReportsComponent);
      f.detectChanges();
      const counts = http.match((r) => r.url.endsWith('/gate/visits') && r.params.get('pageSize') === '1');
      expect(counts.map((r) => r.request.params.get('eventType')).sort()).toEqual(['GATE_IN', 'GATE_OUT']);
      const from = Date.parse(counts[0].request.params.get('eventFrom')!);
      const to = Date.parse(counts[0].request.params.get('eventTo')!);
      expect(to - from).toBe(86_400_000);
      expect(Math.abs(to - Date.now())).toBeLessThan(5_000);
      counts.forEach((r) => r.flush({ items: [], totalCount: r.request.params.get('eventType') === 'GATE_IN' ? gateIn : gateOut }));
      // /gate/counts' totals are not what the cards show
      http.expectOne((r) => r.url.endsWith('/gate/counts')).flush({ totalGateIn: 9999, totalGateOut: 9999 });
      list(http).flush({ items: [], totalCount: 0 });
      f.detectChanges();
      return f;
    };
    const f1 = open(171, 187);
    expect(f1.componentInstance.gateOpKpis()).toMatchObject({ gateIn: 171, gateOut: 187 });
    expect(f1.nativeElement.textContent).toContain('Gate In (24 Hrs)');
    expect(f1.nativeElement.textContent).toContain('Gate Out (24 Hrs)');
    f1.destroy();

    // Opening the page again counts again (Gate Events does too).
    const f2 = open(175, 190);
    expect(f2.componentInstance.gateOpKpis()).toMatchObject({ gateIn: 175, gateOut: 190 });

    const before = Date.now();
    f2.componentInstance.selectKpiFilter('GATE_IN');
    const req = list(http);
    expect(req.request.params.get('eventType')).toBe('GATE_IN');
    const from = Date.parse(req.request.params.get('eventFrom')!);
    expect(from).toBeGreaterThanOrEqual(before - 86_400_000 - 5);
    expect(from).toBeLessThanOrEqual(Date.now() - 86_400_000 + 5);
    req.flush({ items: [], totalCount: 0 });
  });
});
