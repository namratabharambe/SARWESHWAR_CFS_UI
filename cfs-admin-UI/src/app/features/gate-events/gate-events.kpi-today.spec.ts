import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { GateEventsComponent } from './gate-events.component';
import { GateEventService } from 'shared/services/gate-event.service';

describe('Gate Events KPI cards: "· today" lines from GET /gate/counts', () => {
  it('big number is the total; the today line is todayGateIn / todayGateOut', () => {
    TestBed.configureTestingModule({ imports: [GateEventsComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    vi.spyOn(TestBed.inject(GateEventService), 'getVisits').mockReturnValue(of({ items: [], page: 1, pageSize: 25, totalCount: 0, totalPages: 0 } as any));
    const c = TestBed.createComponent(GateEventsComponent).componentInstance;
    c.gateCounts.set({ totalGateIn: 114, totalGateOut: 161, totalCount: 275, todayGateIn: 49, todayGateOut: 47, ocrVerified: 263, pendingReview: 8 } as any);

    const m = c.metrics();
    expect([m.totalCheckin, m.totalCheckinTrend]).toEqual([114, '49 gate in · today']);
    expect([m.totalCheckout, m.totalCheckoutTrend]).toEqual([161, '47 gate out · today']);
    expect([m.totalAll, m.totalAllTrend]).toEqual([275, '96 operations · today']);
    expect(m.pendingReviewTrend).toBe('8 pending review'); // a total: not labelled today

    c.gateMode.set('out');
    expect(c.metrics().totalAllTrend).toBe('47 operations · today');
  });
});
