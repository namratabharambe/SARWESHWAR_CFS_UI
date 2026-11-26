import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { DashboardService } from './dashboard.service';
import { normalizeGateCounts } from 'shared/types/gate-event/gate-event.interface';

describe('Dashboard KPI cards: last 24 hours from GET /gate/counts', () => {
  it('Gate In / Gate Out / Total show the last-24-hour counts, labelled so, with the totals underneath', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const s = TestBed.inject(DashboardService);
    s.gateCounts.set(normalizeGateCounts({ totalGateIn: 135, totalGateOut: 166, todayGateIn: 46, todayGateOut: 29, totalCount: 301, InYard: 2038 }));
    const card = (id: string) => s.kpiMetrics().find((k) => k.id === id)!;
    expect(card('gate-in')).toMatchObject({ label: 'Gate In (Last 24 Hrs)', value: '46', trendText: '135 in total' });
    expect(card('gate-out')).toMatchObject({ label: 'Gate Out (Last 24 Hrs)', value: '29', trendText: '166 in total' });
    expect(card('total-containers')).toMatchObject({ label: 'Total Gate Events (Last 24 Hrs)', value: '75', trendText: '301 in total' });
  });
});
