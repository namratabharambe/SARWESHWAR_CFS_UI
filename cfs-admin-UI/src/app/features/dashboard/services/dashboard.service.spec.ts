import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GateEventService } from 'shared/services/gate-event.service';
import { DashboardService } from './dashboard.service';

const HOUR = 3_600_000;
const base = new Date(2026, 9, 20).getTime();
const at = (h: number) => new Date(base + h * HOUR).toISOString();

const visit = (id: string, containerNumber: string, inH: number | null, outH: number | null): any => ({
  visitId: id,
  containerNumber,
  status: outH === null ? 'IN_YARD' : 'DEPARTED',
  createdAt: at(inH ?? outH ?? 0),
  events: [
    ...(inH === null ? [] : [{ eventType: 'GATE_IN', capturedAt: at(inH) }]),
    ...(outH === null ? [] : [{ eventType: 'GATE_OUT', capturedAt: at(outH) }]),
  ],
});

/**
 * Range = first 8 hours of the day. Real containers:
 *   A  in 1h, out 5h (4h dwell), came back in 7h  -> in yard at the end
 *   B  in 2h, never out                           -> in yard
 *   C  in 3h, out 9h (after the range)            -> in yard at the end, cycle not in range
 *   D1 / D2 on one visit, in 2h, out 4h (2h each) -> left, 2 completed cycles
 *   unread container number                        -> never counted as a container
 */
const VISITS = [
  visit('V1', 'MSCU1234567', 1, 5),
  visit('V2', 'TGHU7654321', 2, null),
  visit('V3', 'CAXU1112223', 3, 9),
  visit('V4', 'MSCU1234567', 7, null),
  visit('V5', 'MSCU 000000 0', 1, null),
  visit('V6', 'KKFU1000001, KKFU1000002', 2, 4),
];

describe('DashboardService (real gate data, selected date range)', () => {
  let service: DashboardService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(base + 30 * HOUR);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: GateEventService,
          useValue: { getGateCounts: () => of(null), getVisits: () => of({ items: VISITS, totalCount: VISITS.length }), getAllVisits: () => of({ items: VISITS, totalCount: VISITS.length }) },
        },
      ],
    });
    service = TestBed.inject(DashboardService);
    service.range.set({ start: base, end: base + 8 * HOUR, label: 'Test range' });
    service.loadGateActivities();
  });

  afterEach(() => vi.useRealTimers());

  it('In Yard = containers whose latest event at the end of the range is a Gate In (unread numbers ignored)', () => {
    expect(service.inYardCount()).toBe(3); // A (came back), B, C
    expect(service.yardBreakdown()).toEqual({ importCount: 3, exportCount: 0, emptyCount: 0, hazardousCount: 0, total: 3 });
    expect(service.inYardAt(base + 6 * HOUR)).toBe(2); // at 6h: A has left (5h) and not yet returned (7h); B and C remain
  });

  it('In Yard follows the moment asked for, not just now', () => {
    // 1h: A. 2h: A, B, D1, D2. 3h: A, B, C, D1, D2. After 4h D1/D2 leave; after 5h A leaves; 7h A returns.
    expect(service.inYardAt(base + 1 * HOUR)).toBe(1);
    expect(service.inYardAt(base + 3 * HOUR)).toBe(5);
    expect(service.inYardAt(base + 4 * HOUR + 1)).toBe(3);
    expect(service.inYardAt(base + 5 * HOUR + 1)).toBe(2);
    expect(service.inYardAt(base + 7 * HOUR)).toBe(3);
  });

  it('Avg Dwell is the mean days in the yard of the containers in the yard (A, B, C a few hours old -> 0.2)', () => {
    expect(service.avgDwell()).toEqual({ value: 0.2, unit: 'days', count: 3 });
    expect(service.kpiMetrics().find((k) => k.id === 'avg-dwell')).toMatchObject({ value: '0.2', unit: 'days', trendText: '3 in yard' });
  });

  it('Avg Dwell grows as containers age', () => {
    vi.setSystemTime(base + 12 * 24 * HOUR);
    service.range.set({ start: base, end: base + 12 * 24 * HOUR, label: 'Test range' });
    // A (back at 7h) and B (2h) are ~12 days old (mean 11.8); C left at 9h
    expect(service.avgDwell()).toEqual({ value: 11.8, unit: 'days', count: 2 });
  });

  it('Gate Summary averages are events per hour for a day-or-shorter range', () => {
    // Gate In events in range: V1, V2, V3, V4, V5, V6 = 6; Gate Out events in range: V1, V6 = 2; over 8 hours.
    expect(service.gateAverages()).toEqual({ unit: 'hour', in: 0.8, out: 0.3 });
  });

  it('Gate Summary averages are per day for longer ranges', () => {
    service.range.set({ start: base - 3 * 24 * HOUR, end: base + 8 * HOUR, label: 'Test range' });
    // 8h range end is capped at now (30h after base); elapsed = 3 days + 8h = 80h -> 3.33 days
    const a = service.gateAverages();
    expect(a.unit).toBe('day');
    expect(a.in).toBeCloseTo(6 / (80 / 24), 1);
  });

  it('shows no dwell when nothing is in the yard', () => {
    service.range.set({ start: base - 48 * HOUR, end: base - 24 * HOUR, label: 'Before any visit' });
    expect(service.avgDwell()).toBeNull();
    expect(service.kpiMetrics().find((k) => k.id === 'avg-dwell')).toMatchObject({ value: '—', trendText: 'No containers in yard' });
  });
});
