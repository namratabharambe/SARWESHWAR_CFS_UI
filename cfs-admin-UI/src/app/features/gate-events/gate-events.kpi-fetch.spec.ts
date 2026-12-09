import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ALL_EVENTS_FROM, GateEventsComponent } from './gate-events.component';
import { GateEventService } from 'shared/services/gate-event.service';

describe('Gate Events: clicking a KPI card fetches only that card\'s events', () => {
  it('Total Gate In / Out (24 Hrs) send eventType + eventFrom = 24 h ago (event time); Today cards from midnight; one page each; chip says so; click again clears', () => {
    TestBed.configureTestingModule({ imports: [GateEventsComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const spy = vi.spyOn(TestBed.inject(GateEventService), 'getVisits').mockReturnValue(of({ items: [], page: 1, pageSize: 25, totalCount: 47, totalPages: 2 } as any));
    const c = TestBed.createComponent(GateEventsComponent).componentInstance;
    const last = () => spy.mock.calls.at(-1)![0]!;
    const midnight = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();

    const ago24 = (iso?: string) => Math.abs(Date.now() - 24 * 3600_000 - Date.parse(iso ?? '')) < 60_000;
    c.selectKpiCard('Total Gate Out');
    expect([last().eventType, last().page, ago24(last().eventFrom)]).toEqual(['GATE_OUT', 1, true]);
    expect(c.kpiChip()).toBe('Total Gate Out · 24 Hrs');
    expect(c.totalItems()).toBe(47); // the API's count for that card

    c.selectKpiCard('Total Gate In');
    expect([last().eventType, ago24(last().eventFrom)]).toEqual(['GATE_IN', true]);
    expect(c.kpiChip()).toBe('Total Gate In · 24 Hrs');

    c.selectKpiCard('Today Gate In');
    expect([last().eventType, last().eventFrom]).toEqual(['GATE_IN', midnight]);

    c.selectKpiCard('Today Gate In'); // same card again: back to every event
    expect([last().eventType, last().eventFrom]).toEqual([undefined, ALL_EVENTS_FROM]); // every event, by event time
  });
});
