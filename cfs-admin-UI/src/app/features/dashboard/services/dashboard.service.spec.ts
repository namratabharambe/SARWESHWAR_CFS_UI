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
          useValue: { getGateCounts: () => of(null), getVisits: () => of({ items: VISITS, totalCount: VISITS.length }) },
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
    expect(service.yardBreakdown()).toEqual({ importCount: 3, exportCount: 0, emptyCount: 0, total: 3 });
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

  it('Avg Dwell averages only cycles with both Gate In and Gate Out whose Gate Out is in the range', () => {
    // A: 4h, D1: 2h, D2: 2h. C leaves after the range, B and the returning A never left.
    expect(service.avgDwell()).toEqual({ value: 2.7, unit: 'hrs', count: 3 });
  });

  it('shows the Avg Dwell tile only for date ranges of 7 days or more', () => {
    const tile = () => service.kpiMetrics().find((k) => k.id === 'avg-dwell')!;
    // 8 hours: hidden, with a hint
    expect(service.longRange()).toBe(false);
    expect(tile()).toMatchObject({ value: '—', unit: '', trendText: 'Select 7 days or more' });
    // 6 days: still hidden
    service.range.set({ start: base - 5 * 24 * HOUR, end: base + 24 * HOUR, label: 'Six days' });
    expect(service.rangeDays()).toBe(6);
    expect(tile().value).toBe('—');
    // 7 days: shown. Gate Outs inside the window: A 4h, D1 2h, D2 2h and C 6h (C leaves at 9h) -> 3.5h over 4 cycles
    service.range.set({ start: base - 6 * 24 * HOUR, end: base + 24 * HOUR, label: 'Last 7 Days' });
    expect(service.rangeDays()).toBe(7);
    expect(service.longRange()).toBe(true);
    expect(tile()).toMatchObject({ value: '3.5', unit: 'hrs', trendText: '4 completed cycles' });
    // 30 days: shown
    service.range.set({ start: base - 29 * 24 * HOUR, end: base + 24 * HOUR, label: 'Last 30 Days' });
    expect(tile().value).toBe('3.5');
  });

  it('switches Avg Dwell to days once the average passes 24 hours', () => {
    service.range.set({ start: base, end: base + 12 * HOUR, label: 'Test range' });
    expect(service.avgDwell()).toMatchObject({ unit: 'hrs' }); // C (6h) joins: still under a day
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

  it('shows no dwell when nothing completed in the range', () => {
    service.range.set({ start: base + 20 * HOUR, end: base + 24 * HOUR, label: 'Quiet range' });
    expect(service.avgDwell()).toBeNull();
    expect(service.kpiMetrics().find((k) => k.id === 'avg-dwell')).toMatchObject({ value: '—', trendText: 'Select 7 days or more' });
    service.range.set({ start: base + 10 * 24 * HOUR, end: base + 17 * 24 * HOUR, label: 'Quiet week' });
    expect(service.kpiMetrics().find((k) => k.id === 'avg-dwell')).toMatchObject({ value: '—', trendText: 'No completed cycles in range' });
  });
});
