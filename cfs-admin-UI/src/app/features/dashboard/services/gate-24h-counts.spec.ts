import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { GateEventService } from 'shared/services/gate-event.service';
import { InventoryApiService } from 'shared/services/inventory-api.service';
import { presetRange } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { GateEventsComponent } from 'app/features/gate-events/gate-events.component';
import { DashboardService } from './dashboard.service';

/** Gate In / Gate Out of the last 24 hours: one count, the same on the Dashboard, Gate Events and the Gate Operations report. */
describe('Last 24 hours gate counts', () => {
  it('GateEventService.last24hGateCounts counts GATE_IN and GATE_OUT events from now - 24 h to now (totalCount, 1 row)', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const now = Date.parse('2026-12-09T08:00:00Z');
    let got: unknown;
    TestBed.inject(GateEventService).last24hGateCounts('S', 'C', now).subscribe((n) => (got = n));
    const reqs = http.match((r) => r.url.endsWith('/gate/visits'));
    expect(reqs).toHaveLength(2);
    for (const r of reqs) {
      expect(r.request.params.get('eventFrom')).toBe('2026-12-08T08:00:00.000Z');
      expect(r.request.params.get('eventTo')).toBe('2026-12-09T08:00:00.000Z');
      expect(r.request.params.get('pageSize')).toBe('1');
      r.flush({ items: [], totalCount: r.request.params.get('eventType') === 'GATE_IN' ? 171 : 187 });
    }
    expect(got).toMatchObject({ gateIn: 171, gateOut: 187 });
  });

  const gate = (series: unknown[] | null) => ({
    last24hGateCounts: vi.fn(() => of({ gateIn: 171, gateOut: 187, from: 0, to: 0 })),
    getCountsSeries: () => of(series ?? []),
    getGateCounts: () => of({ totalGateIn: 9999, totalGateOut: 9999, totalCount: 19998 }),
    getVisits: () => of({ items: [] }),
  });
  const inv = { yardSummary: () => of(null), dwellSummary: () => of(null), summary: () => of(null) };

  it('Dashboard, Last 24 Hours: Gate In / Out / Total are that count (not the hourly series or /gate/counts)', () => {
    const g = gate([{ at: Date.now() - 2 * 3_600_000, gateIn: 3, gateOut: 1, inYard: null }]);
    TestBed.configureTestingModule({ providers: [{ provide: GateEventService, useValue: g }, { provide: InventoryApiService, useValue: inv }] });
    const d = TestBed.inject(DashboardService);
    d.loadGateActivities();
    TestBed.flushEffects();
    const k = Object.fromEntries(d.kpiMetrics().map((m) => [m.id, m.value]));
    expect([k['gate-in'], k['gate-out'], k['total-containers']]).toEqual(['171', '187', '358']);

    // Another range (or a time range) is not "the last 24 hours": the series for that range is used.
    d.range.set(presetRange('Last 7 Days'));
    TestBed.flushEffects();
    expect(d.gate24()).toBeNull();
    d.range.set(presetRange('Last 24 Hours'));
    d.timeFrom.set('09:00');
    expect(d.gate24()).toBeNull();
  });

  it('Gate Events: the Total Gate In / Out (24 Hrs) cards are that count', () => {
    const g = gate(null);
    TestBed.configureTestingModule({
      imports: [GateEventsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: GateEventService, useValue: { ...g, getVisits: () => of({ items: [], totalCount: 0 }), getAllVisits: () => of({ items: [], totalCount: 0 }) } }],
    });
    const c = TestBed.createComponent(GateEventsComponent).componentInstance;
    c.loadGateEvents();
    expect(g.last24hGateCounts).toHaveBeenCalledTimes(1);
    expect([c.metrics().totalCheckin, c.metrics().totalCheckout]).toEqual([171, 187]);
  });
});
