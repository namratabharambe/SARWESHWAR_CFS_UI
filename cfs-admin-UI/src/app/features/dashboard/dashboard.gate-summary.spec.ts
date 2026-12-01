import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { DashboardComponent } from './dashboard.component';
import { DashboardService } from './services/dashboard.service';
import { normalizeGateCounts } from 'shared/types/gate-event/gate-event.interface';

describe('Dashboard Gate Summary: totals from GET /gate/counts', () => {
  it('IN / OUT are totalGateIn / totalGateOut and the header shows totalCount', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const c = TestBed.createComponent(DashboardComponent).componentInstance;
    TestBed.inject(DashboardService).gateCounts.set(normalizeGateCounts({ totalGateIn: 114, totalGateOut: 161, totalCount: 275 }));
    expect(c.gateSummary().map((g) => [g.label, g.count])).toEqual([['IN', 114], ['OUT', 161]]);
    expect(c.gateTotal()).toBe(275);
  });
});
