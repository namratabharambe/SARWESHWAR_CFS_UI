import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { DashboardService } from './dashboard.service';
import { normalizeGateCounts } from 'shared/types/gate-event/gate-event.interface';

describe('Dashboard KPI cards: totals from GET /gate/counts', () => {
  it('Gate In / Gate Out / Total show totalGateIn / totalGateOut / totalCount, with today underneath', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const s = TestBed.inject(DashboardService);
    s.gateCounts.set(normalizeGateCounts({ totalGateIn: 114, totalGateOut: 157, todayGateIn: 46, todayGateOut: 45, totalCount: 271, InYard: 2125, avgDwellTime: '5.9' }));
    const card = (id: string) => s.kpiMetrics().find((k) => k.id === id)!;
    expect(card('gate-in')).toMatchObject({ label: 'Gate In', value: '114', trendText: '46 today' });
    expect(card('gate-out')).toMatchObject({ label: 'Gate Out', value: '157', trendText: '45 today' });
    expect(card('total-containers')).toMatchObject({ label: 'Total Gate Events', value: '271', trendText: '91 today', route: '/gate-events' });
    expect(card('in-yard')).toMatchObject({ label: 'In Yard', value: '—' });
    expect(card('avg-dwell')).toMatchObject({ label: 'Avg Dwell Time', value: '—' });

    s.dwellSummary.set({ tiers: [100, 200, 300, 400, 649], inYard: 1649, avgDwellDays: 4.3 });
    expect(card('in-yard')).toMatchObject({ label: 'In Yard', value: '1,649' });
    expect(card('avg-dwell')).toMatchObject({ label: 'Avg Dwell Time', value: '4.3', unit: 'days', trendText: '1,649 in yard' });
  });
});
