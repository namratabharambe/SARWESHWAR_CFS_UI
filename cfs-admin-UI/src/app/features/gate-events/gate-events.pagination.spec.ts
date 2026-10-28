import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { GateEventsComponent } from './gate-events.component';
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
    const list = ALL;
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
  it('sends the same payload on All, Inbound and Outbound (no direction parameters)', () => {
    const { c, getVisits } = setup();
    for (const mode of ['all', 'in', 'out'] as const) {
      c.setMode(mode);
      const sent = getVisits.mock.lastCall![0] as any;
      expect(sent.eventType).toBeUndefined();
    }
  });

  for (const [mode, dir, total] of [['in', 'IN', 40], ['out', 'OUT', 25]] as const) {
    it(`${mode}: loads every visit and pages ${dir} rows in the browser, exact rows per page`, () => {
      const { c } = setup(15);
      c.setMode(mode);
      expect(c.needsAllRows()).toBe(true);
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
});
