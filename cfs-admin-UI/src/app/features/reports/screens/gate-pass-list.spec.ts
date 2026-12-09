import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { GateEventService } from 'shared/services/gate-event.service';
import { CATALOG_DOMAINS } from '../reports-demo.data';
import { GatePassListComponent } from './gate-pass-list.component';

const pass = (i: number, gateType: string, container = `CONT${i}`) => ({
  id: String(i), gatePassNumber: `GP${i}`, containerNumber: container, containerSize: '40', gateType, partnerCode: 'P1',
  status: 'GATEPASS_CREATED', cycleType: 'IMPORT', cargoStatus: 'LADEN', createdAt: new Date(Date.UTC(2026, 11, 1) + i * 60_000).toISOString(),
});

/** The real GateEventService paging (getAllGatePasses) over a mocked GET /gate-passes page. */
const gateService = (getGatePasses: ReturnType<typeof vi.fn>) => Object.assign(Object.create(GateEventService.prototype), { getGatePasses }) as GateEventService;

const setup = (getGatePasses: ReturnType<typeof vi.fn>) => {
  TestBed.configureTestingModule({ imports: [GatePassListComponent], providers: [provideRouter([]), { provide: GateEventService, useValue: gateService(getGatePasses) }] });
  const f = TestBed.createComponent(GatePassListComponent);
  f.detectChanges();
  return f;
};

describe('Gate & Appointments > Gate Pass List', () => {
  it('is a tab next to Gate Pass Summary', () => {
    expect(CATALOG_DOMAINS.find((d) => d.id === 'gate')!.reports.slice(0, 2).map((r) => r.tab)).toEqual(['Gate Pass Summary', 'Gate Pass List']);
  });

  it('loads every page of /gate-passes, shows them newest first, and searches / filters / exports the matching rows', async () => {
    // Pages of 100: page 1 is full, so page 2 is asked for; page 2 is short, so loading stops.
    const page1 = Array.from({ length: 100 }, (_, i) => pass(i, i % 2 ? 'GATE_OUT' : 'GATE_IN'));
    const page2 = [...Array.from({ length: 100 }, (_, i) => pass(100 + i, i % 2 ? 'GATE_OUT' : 'GATE_IN'))];
    const page3 = [pass(500, 'GATE_OUT', 'TGBU4264959')];
    const getGatePasses = vi.fn((page: number) => of({ items: page === 1 ? page1 : page === 2 ? page2 : page3, total: null }));
    const f = setup(getGatePasses);
    const c = f.componentInstance;
    const el: HTMLElement = f.nativeElement;

    expect(getGatePasses.mock.calls.map((a) => [a[0], a[1]])).toEqual([[1, 100], [2, 100], [3, 100]]);
    expect(c.matching()).toHaveLength(201);
    expect(el.querySelectorAll('[data-gp-row]')).toHaveLength(30); // 30 per page
    expect(el.querySelector('[data-gp-row]')?.textContent).toContain('TGBU4264959'); // newest first
    expect(el.textContent).toContain('Gate Pass No.');

    // The list only: the summary is on the Gate Pass Summary tab.
    expect(el.querySelector('rp-kpis')).toBeNull();

    c.setQuery('tgbu4264959');
    f.detectChanges();
    expect(el.querySelectorAll('[data-gp-row]')).toHaveLength(1);
    c.setQuery('');
    c.setGateType('GATE_IN');
    f.detectChanges();
    expect(c.matching().every((p) => p.gateType === 'GATE_IN')).toBe(true);
    expect(c.matching()).toHaveLength(100);

    // Export: every matching pass (not just this page), CSV and Excel.
    let blob: Blob | undefined;
    URL.createObjectURL = (b: Blob | MediaSource) => ((blob = b as Blob), 'blob:x');
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = () => undefined;
    c.export('csv');
    const csv = await blob!.text();
    expect(csv).toContain('Gate Pass List');
    expect(csv).toContain('Gate Passes (100)');
    expect(csv).not.toContain('"Top Partners"');
    const passRows = csv.split('\n').filter((l) => /^"GP\d+"/.test(l));
    expect(passRows).toHaveLength(100);
    expect(passRows.every((l) => l.includes('"Gate In"'))).toBe(true);
    c.export('excel');
    expect(blob!.type).toContain('application/vnd.ms-excel');
  });

  it('says when the gate passes cannot be loaded', () => {
    const f = setup(vi.fn(() => throwError(() => new Error('down'))));
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-gp-error]')?.textContent).toContain('could not be loaded');
  });
});

describe('GateEventService.getAllGatePasses (both gate pass reports)', () => {
  const svcWith = gateService;
  const items = (n: number, from = 0) => Array.from({ length: n }, (_, i) => pass(from + i, 'GATE_IN'));

  it('asks 100 a page until a short page', () => {
    const get = vi.fn((page: number) => of({ items: page < 3 ? items(100, page * 100) : items(5, 900), total: null }));
    let got: any[] = [];
    svcWith(get).getAllGatePasses().subscribe((l) => (got = l));
    expect(get.mock.calls.map((a) => [a[0], a[1]])).toEqual([[1, 100], [2, 100], [3, 100]]);
    expect(got).toHaveLength(205);
  });

  it('falls back to 30 a page when 100 is refused, and keeps what came when a later page fails', () => {
    const get = vi.fn((page: number, size: number) =>
      size === 100 ? throwError(() => ({ status: 400 })) : page === 1 ? of({ items: items(30), total: null }) : throwError(() => ({ status: 500 })),
    );
    let got: any[] = [];
    svcWith(get).getAllGatePasses().subscribe((l) => (got = l));
    expect(get.mock.calls.map((a) => [a[0], a[1]])).toEqual([[1, 100], [1, 30], [2, 30]]);
    expect(got).toHaveLength(30);
  });

  it('the report says which HTTP error stopped it', () => {
    const f = setup(vi.fn(() => throwError(() => ({ status: 403, statusText: 'Forbidden' }))));
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-gp-error]')?.textContent).toContain('HTTP 403 Forbidden');
  });
});
