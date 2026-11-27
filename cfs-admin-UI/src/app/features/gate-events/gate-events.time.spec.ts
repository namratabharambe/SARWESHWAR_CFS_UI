import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { GateEventsComponent } from './gate-events.component';
import { GateEventService } from 'shared/services/gate-event.service';

describe('Gate Events: Last 24 hrs and Today', () => {
  it('the Time filter keeps the last 24 hours or since midnight; the Today card keeps since midnight', () => {
    TestBed.configureTestingModule({ imports: [GateEventsComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    vi.spyOn(TestBed.inject(GateEventService), 'getVisits').mockReturnValue(of({ items: [], page: 1, pageSize: 25, totalCount: 0, totalPages: 0 } as any));
    const c = TestBed.createComponent(GateEventsComponent).componentInstance;
    const hour = 3600_000;
    const now = Date.now();
    const midnight = new Date().setHours(0, 0, 0, 0);
    const row = (id: string, t: number, direction: 'IN' | 'OUT' = 'IN') => ({ id, containerNo: id, truckNo: '', driver: '', gate: '', direction, status: 'Verified', confidence: 99, timestamp: t, createdAt: new Date(t).toISOString(), eventTime: '', formattedCreatedAt: '', photos: [] }) as any;
    // 2 h ago (today and last 24 h), 26 h ago (neither), and just before midnight when that is within 24 h (last 24 h, not today).
    const rows = [row('A', now - 2 * hour), row('B', now - 26 * hour), row('C', midnight - 60_000)];
    // Applying a filter reloads from the API (mocked empty here), so the rows are put back after each apply.
    const apply = (values: any) => { c.onFilterApply({ values, sort: 'date-desc' }); c.events.set(rows); };
    const ids = () => c.filteredEvents().map((e: any) => e.id).sort();

    apply({ time: 'last24' });
    expect(ids()).toEqual(now - (midnight - 60_000) <= 24 * hour ? ['A', 'C'] : ['A']);
    apply({ time: 'today' });
    expect(ids()).toEqual(midnight <= now - 2 * hour ? ['A'] : []);
    apply({});
    expect(ids()).toEqual(['A', 'B', 'C']);

    c.selectedKpiFilter.set('Today Gate In'); // todayGateIn: since midnight
    expect(ids()).not.toContain('B');
  });
});
