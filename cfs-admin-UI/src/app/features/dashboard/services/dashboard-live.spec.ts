import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { InventoryApiService } from 'shared/services/inventory-api.service';
import { DashboardService } from './dashboard.service';

/** The Dashboard cards with the backend's range APIs: counts series + yard summary at the range end. */
describe('Dashboard cards from the range APIs', () => {
  it('Gate In / Out / Total from the series for the range; In Yard, Avg Dwell and the donut from yard summary', () => {
    const now = Date.now();
    const H = 3_600_000;
    // Last 24 Hours: two points inside the range, one in the 24 h before it (for the trend).
    const series = [
      { at: now - 30 * H, gateIn: 10, gateOut: 10, inYard: 400 },
      { at: now - 5 * H, gateIn: 12, gateOut: 9, inYard: 420 },
      { at: now - 2 * H, gateIn: 3, gateOut: 1, inYard: 431 },
    ];
    const yard = { at: '', inYard: 431, avgDwell: { value: 3.44, unit: 'days' }, byCargo: { import: 210, export: 150, empty: 71, hazardousBreakdown: { import: 6, export: 3, empty: 0 } } };
    const gate = { last24hGateCounts: () => of({ gateIn: null, gateOut: null }), getCountsSeries: vi.fn(() => of(series)), getGateCounts: () => of({ totalGateIn: 9999, totalGateOut: 9999 }), getVisits: () => of({ items: [] }) };
    const inv = { yardSummary: vi.fn(() => of(yard)), dwellSummary: () => of(null), summary: () => of(null) };
    TestBed.configureTestingModule({ providers: [{ provide: GateEventService, useValue: gate }, { provide: InventoryApiService, useValue: inv }] });
    const d = TestBed.inject(DashboardService);
    d.loadGateActivities();
    TestBed.flushEffects();

    expect(gate.getCountsSeries).toHaveBeenCalledTimes(1);
    expect(inv.yardSummary).toHaveBeenCalledTimes(1);
    const k = Object.fromEntries(d.kpiMetrics().map((m) => [m.id, m]));
    expect(k['gate-in'].value).toBe('15'); // not the all-time 9,999
    expect(k['gate-out'].value).toBe('10');
    expect(k['total-containers'].value).toBe('25');
    expect(k['gate-in'].trendText).toContain('50%'); // 15 vs 10 the day before
    expect(k['in-yard'].value).toBe('431');
    expect([k['avg-dwell'].value, k['avg-dwell'].unit]).toEqual(['3.4', 'days']);
    expect(d.yardBreakdown()).toEqual(expect.objectContaining({ importCount: 204, exportCount: 147, emptyCount: 71, hazardousCount: 9, total: 431 }));
  });
});
