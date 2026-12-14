import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ALL_EVENTS_FROM, GateEventsComponent } from './gate-events.component';
import { GateEventService } from 'shared/services/gate-event.service';
import { uniqueVisits } from 'shared/utility/date-filter.util';

/** "Gate Events – Filter by Event Time": GET /gate/visits?eventFrom=&eventTo= (events by capturedAt, counted and paged by event). */
const FROM = '2026-12-06T18:30:00.000Z'; // 7 Dec 2026, India time
const TO = '2026-12-07T18:29:59.999Z';

const ev = (id: string, eventType: string, capturedAt: string) => ({ id, eventType, capturedAt, images: [] });
/** Came in on 5 Dec, left on 7 Dec: with the 7 Dec range the API sends only its GATE_OUT. */
const leftToday = { visitId: 'V-5DEC', containerNumber: 'MSCU1111111', status: 'Departed', createdAt: '2026-12-05T04:00:00Z', events: [ev('e2', 'GATE_OUT', '2026-12-07T06:00:00Z')] };
/** Came in on 7 Dec, left on 8 Dec: only its GATE_IN is in the range, though the visit is Departed. */
const inToday = { visitId: 'V-7DEC', containerNumber: 'TGHU2222222', status: 'Departed', createdAt: '2026-12-07T03:00:00Z', events: [ev('e3', 'GATE_IN', '2026-12-07T03:00:00Z')] };
/** In and out on 7 Dec, split by the API into two items (one per event). */
const bothA = { visitId: 'V-BOTH', containerNumber: 'OOLU3333333', status: 'Departed', createdAt: '2026-12-07T02:00:00Z', events: [ev('e5', 'GATE_OUT', '2026-12-07T09:00:00Z')] };
const bothB = { ...bothA, events: [ev('e4', 'GATE_IN', '2026-12-07T02:00:00Z')] };

describe('Gate Events: date filter by event time (eventFrom / eventTo)', () => {
  const setup = () => {
    TestBed.configureTestingModule({ imports: [GateEventsComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    const svc = TestBed.inject(GateEventService);
    return { svc, http: TestBed.inject(HttpTestingController) };
  };

  it('the service sends eventFrom / eventTo, and not from / to', () => {
    const { svc, http } = setup();
    svc.getVisits({ eventFrom: FROM, eventTo: TO, eventType: 'GATE_OUT', page: 1, pageSize: 10 }).subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/gate/visits'));
    expect(req.request.params.get('eventFrom')).toBe(FROM);
    expect(req.request.params.get('eventTo')).toBe(TO);
    expect(req.request.params.get('eventType')).toBe('GATE_OUT');
    expect(req.request.params.has('from')).toBe(false);
    expect(req.request.params.has('to')).toBe(false);
  });

  it('a date on the screen is sent as event time; the list shows the gate-out of a container that came in earlier', () => {
    const { svc } = setup();
    const spy = vi.spyOn(svc, 'getVisits').mockReturnValue(of({ items: [bothA, leftToday, inToday, bothB], page: 1, pageSize: 10, totalCount: 274, totalPages: 28 } as any));
    const f = TestBed.createComponent(GateEventsComponent);
    const c = f.componentInstance;
    c.fromDate.set(FROM);
    c.toDate.set(TO);
    spy.mockClear();
    c.loadGateEvents();

    const q = spy.mock.calls.at(-1)![0]!;
    expect([q.eventFrom, q.eventTo, q.from, q.to]).toEqual([FROM, TO, undefined, undefined]);
    // the API's totalCount is already events: no extra Gate In + Gate Out count calls
    expect(spy.mock.calls.filter((call) => call[0]?.pageSize === 1 && call[0]?.eventFrom === q.eventFrom)).toHaveLength(0); // (the 24 Hrs cards' own count is separate)
    expect(c.allEventsTotal()).toBeNull();
    expect(c.totalItems()).toBe(274);

    const rows = c.events().map((e) => [e.rawVisit?.visitId, e.direction]);
    expect(rows).toEqual(
      expect.arrayContaining([
        ['V-5DEC', 'OUT'], // the gate-out on 7 Dec of a 5 Dec visit
        ['V-7DEC', 'IN'], // only its gate-in is in range: shown as IN, not OUT
        ['V-BOTH', 'IN'],
        ['V-BOTH', 'OUT'], // both halves of the split visit
      ]),
    );
    expect(rows).toHaveLength(4);
    expect(new Set(c.events().map((e) => e.id)).size).toBe(4); // row ids stay unique
  });

  it('the KPI cards (24 Hrs / Today) also go by event time', () => {
    const { svc } = setup();
    const spy = vi.spyOn(svc, 'getVisits').mockReturnValue(of({ items: [], page: 1, pageSize: 25, totalCount: 0, totalPages: 0 } as any));
    const c = TestBed.createComponent(GateEventsComponent).componentInstance;
    c.selectKpiCard('Today Gate Out');
    const q = spy.mock.calls.at(-1)![0]!;
    expect(q.eventFrom).toBe(new Date(new Date().setHours(0, 0, 0, 0)).toISOString());
    expect(q.from).toBeUndefined();
  });

  it('with no date picked the list is still by event time: a gate-out today of an older visit comes first', () => {
    const { svc } = setup();
    const spy = vi.spyOn(svc, 'getVisits').mockReturnValue(of({ items: [], page: 1, pageSize: 25, totalCount: 0, totalPages: 0 } as any));
    const c = TestBed.createComponent(GateEventsComponent).componentInstance;
    c.onDateFilterChange('');
    const q = spy.mock.calls.at(-1)![0]!;
    expect([q.eventFrom, q.eventTo, q.from]).toEqual([ALL_EVENTS_FROM, undefined, undefined]);
    expect(spy.mock.calls.filter((call) => call[0]?.pageSize === 1 && call[0]?.eventFrom === q.eventFrom)).toHaveLength(0); // (the 24 Hrs cards' own count is separate) // totalCount is events already
  });

  it('uniqueVisits keeps the two items of a split visit, and still drops a real repeat', () => {
    expect(uniqueVisits([bothA, bothB, { ...bothA }])).toHaveLength(2);
  });
});
