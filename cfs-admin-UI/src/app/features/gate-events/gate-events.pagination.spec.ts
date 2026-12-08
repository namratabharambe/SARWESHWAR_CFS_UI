import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { GateEventsComponent, queueStatus } from './gate-events.component';
import { laneFromDevice } from './gate-events.util';
import { GateEventService } from 'shared/services/gate-event.service';

/** Fake server: 40 visits, 25 completed (gate in + gate out), 15 still in yard. Pages by visit. */
function visit(i: number, out: boolean) {
  const t = Date.UTC(2026, 9, 20, 0, 0) + i * 60_000;
  const ev = (type: string, at: number) => ({
    sourceEventId: `${type}-${i}`,
    eventType: type,
    capturedAt: new Date(at).toISOString(),
    detectedContainerNumber: `MSCU${String(1000000 + i)}`,
    detectedContainerConfidence: 0.97,
    detectedContainerSize: i % 2 ? '40' : '20',
    images: [],
  });
  return {
    visitId: `V-${i}`,
    containerNumber: `MSCU${String(1000000 + i)}`,
    containerConfidence: 0.97,
    containerSize: i % 2 ? '40' : '20',
    truckNumber: `MH12AB${1000 + i}`,
    status: out ? 'DEPARTED' : 'IN_YARD',
    createdAt: new Date(t).toISOString(),
    events: out ? [ev('GATE_IN', t), ev('GATE_OUT', t + 30 * 60_000)] : [ev('GATE_IN', t)],
  };
}
const ALL = Array.from({ length: 40 }, (_, i) => visit(i, i < 25));

function setup(cap = 1000) {
  TestBed.configureTestingModule({
    imports: [GateEventsComponent],
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  const svc = TestBed.inject(GateEventService);
  vi.spyOn(svc, 'getGateCounts').mockReturnValue(of({ totalGateIn: 40, totalGateOut: 25, totalCount: 40 } as any));
  const getVisits = vi.spyOn(svc, 'getVisits').mockImplementation((o: any) => {
    const list = o?.eventType ? ALL.filter((v) => v.events.some((e) => e.eventType === o.eventType)) : ALL;
    const page = o?.page ?? 1;
    const size = Math.min(o?.pageSize ?? 25, cap);
    const items = list.slice((page - 1) * size, page * size);
    return of({ items, page, pageSize: size, totalCount: list.length, totalPages: Math.ceil(list.length / size) } as any);
  });
  const fixture = TestBed.createComponent(GateEventsComponent);
  fixture.detectChanges();
  return { c: fixture.componentInstance, getVisits };
}

describe('GateEventsComponent server paging', () => {
  it('sends the direction to the API: none on All, GATE_IN on Inbound, GATE_OUT on Outbound', () => {
    const { c, getVisits } = setup();
    for (const [mode, type] of [['all', undefined], ['in', 'GATE_IN'], ['out', 'GATE_OUT']] as const) {
      c.setMode(mode);
      const sent = getVisits.mock.lastCall![0] as any;
      expect(sent.eventType).toBe(type);
    }
  });

  for (const [mode, dir, total] of [['in', 'IN', 40], ['out', 'OUT', 25]] as const) {
    it(`${mode}: pages ${dir} rows on the server (one page per request), exact rows per page`, () => {
      const { c, getVisits } = setup();
      c.setMode(mode);
      expect(c.needsAllRows()).toBe(false);
      expect(getVisits).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, pageSize: 10, eventType: `GATE_${dir}` }));
      for (const size of [10, 25]) {
        c.onPageSizeChange(size);
        const pages = Math.ceil(total / size);
        let seen = 0;
        for (let p = 1; p <= pages; p++) {
          c.setPage(p);
          const rows = c.paginatedEvents();
          expect(rows.length).toBe(p < pages ? size : total - size * (pages - 1));
          expect(rows.every((e) => e.direction === dir)).toBe(true);
          seen += rows.length;
        }
        expect(seen).toBe(total);
        expect(c.totalPages()).toBe(pages);
      }
    });
  }

  it('all: pages by visit; a visit with gate in and gate out shows both rows', () => {
    const { c, getVisits } = setup();
    c.setMode('all');
    c.onPageSizeChange(10);
    expect(getVisits).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, pageSize: 10 }));
    expect(c.totalPages()).toBe(4); // 40 visits / 10
    expect(c.paginatedEvents().length).toBe(20); // the first 10 visits all have gate in + gate out
  });

  it('All: a browser-only filter loads every visit; clearing it goes back to server paging', () => {
    const { c } = setup();
    c.onPageSizeChange(25);
    c.setMode('all');
    expect(c.needsAllRows()).toBe(false);
    c.onFilterApply({ values: { size: '40' }, sort: 'date-desc' });
    expect(c.needsAllRows()).toBe(true);
    expect(c.events().length).toBe(65); // every visit loaded, not just one page
    const forty = c.events().filter((e) => e.size === '40').length;
    expect(forty).toBeGreaterThan(0);
    expect(c.paginatedEvents().length).toBe(Math.min(25, forty));
    expect(c.paginatedEvents().every((e) => e.size === '40')).toBe(true);

    c.resetFilters();
    expect(c.needsAllRows()).toBe(false);
    expect(c.totalPages()).toBe(2); // 40 visits / 25, server-paged again
  });

  it('loads every visit when the server caps page size (browser-only sort active)', () => {
    const { c } = setup(15);
    c.setMode('all');
    c.onFilterApply({ values: {}, sort: 'date-asc' });
    expect(c.filteredEvents().length).toBe(65);
    const ids = c.filteredEvents().map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('Inbound Truck Queue: status tabs count and filter rows; Queued / Processing are empty demo tabs', () => {
    const { c } = setup();
    c.setMode('in');
    c.onPageSizeChange(10);
    const tabs = Object.fromEntries(c.queueTabs().map((t) => [t.id, t.count]));
    expect(tabs).toEqual({ all: 40, queued: 0, processing: null, review: null, exceptions: null }); // per-status: "—" until opened
    expect(c.queueRows().length).toBe(10);
    expect(c.queueRows()[0]).toMatchObject({ no: 1, status: 'Processed' });
    c.setPage(2);
    expect(c.queueRows()[0].no).toBe(11);
    c.setQueueTab('queued');
    expect(c.queueRows().length).toBe(0);
    expect(c.currentPage()).toBe(1);
  });
});

describe('Outbound Departure Request List', () => {
  it('lists departures as Completed; Ready / In Progress are empty demo tabs', () => {
    const { c } = setup();
    c.setMode('out');
    c.onPageSizeChange(10);
    const tabs = Object.fromEntries(c.sectionTabs().map((t) => [t.id, t.count]));
    expect(tabs).toEqual({ all: 25, ready: 0, progress: 0, completed: 25, review: null });
    const rows = c.departureRows();
    expect(rows.length).toBe(10);
    expect(rows.every((r) => r.status === 'Completed' && r.e.direction === 'OUT')).toBe(true);
    expect(rows[0].taskId).toMatch(/^DEP\d{9}$/);
    expect(rows[0].gatePass).toMatch(/^GP-\d{6}$/);
    c.setPage(3);
    expect(c.departureRows()[0].no).toBe(21);
    c.setSectionTab('ready');
    expect(c.departureRows().length).toBe(0);
    c.setSectionTab('completed');
    expect(c.paginatedEvents().length).toBe(10);
  });
});

describe('Truck Queue helpers', () => {
  const row = { containerNo: 'MSCU1234567', damageFlag: false, status: 'Verified' as const, confidence: 97 };
  it('derives the status from real data', () => {
    expect(queueStatus(row)).toBe('Processed');
    expect(queueStatus({ ...row, confidence: 85 })).toBe('OCR Review');
    expect(queueStatus({ ...row, status: 'Review' })).toBe('OCR Review');
    expect(queueStatus({ ...row, damageFlag: true })).toBe('Exception');
    expect(queueStatus({ ...row, containerNo: 'MSCU 000000 0' })).toBe('Exception');
    expect(queueStatus({ ...row, containerNo: '' })).toBe('Exception');
  });
  it('reads the lane from the camera device id', () => {
    expect(laneFromDevice('CAM-L6-IN-01')).toBe('L6');
    expect(laneFromDevice('lane_2')).toBe('L2');
    expect(laneFromDevice('9f3a2b1c-77')).toBe('9F3A2B1C-77'); // no lane number: the whole id
    expect(laneFromDevice('EDGE-GATE-01')).toBe('EDGE-GATE-01'); // not a cut-off EDGE-G
    expect(laneFromDevice('')).toBe('—');
  });
});

describe('GateEventsComponent All tab: event count', () => {
  it('Direction All shows Gate In + Gate Out events (65 = 40 in + 25 out), not the 40 visits; In / Out and Inbound show the API total', () => {
    const { c, getVisits } = setup();
    c.setMode('all');
    expect(c.allEventsTotal()).toBe(65); // a visit that came in and went out is 2 rows
    expect(c.totalItems()).toBe(40); // pages are still counted in visits: no empty pages at the end
    const counts = getVisits.mock.calls.map((a) => a[0] as any).filter((o) => o.pageSize === 1);
    expect(counts.map((o) => [o.eventType, o.includeImages])).toEqual([['GATE_IN', false], ['GATE_OUT', false]]);

    // Page change: the count is not asked again.
    c.setPage(2);
    expect(getVisits.mock.calls.filter((a) => (a[0] as any).pageSize === 1).length).toBe(2);

    c.onFilterApply({ values: { direction: 'IN' }, sort: '' } as any);
    expect(c.allEventsTotal()).toBeNull();
    expect(c.totalItems()).toBe(40);
    c.onFilterApply({ values: { direction: 'All' }, sort: '' } as any);
    expect(c.allEventsTotal()).toBe(65);

    c.setMode('in');
    expect(c.allEventsTotal()).toBeNull();
  });
});
