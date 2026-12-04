import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { ReportsDataService } from '../reports-data.service';
import { GatePassesReportComponent } from './gate-passes-report.component';

const now = Date.now();
const pass = (i: number, gateType: string, partnerCode: string, ageMs = 60_000) => ({
  id: String(i), gatePassNumber: `GP${i}`, containerNumber: `CONT${i % 3}`, gateType, partnerCode,
  status: 'GATEPASS_CREATED', cycleType: 'IMPORT', cargoStatus: 'LADEN', createdAt: new Date(now - ageMs).toISOString(),
});

describe('Gate Pass Summary report', () => {
  it('loads every page of /gate-passes and counts those created in the range', () => {
    // Page 1 is full (200), so page 2 is asked for; page 2 is short, so loading stops.
    const page1 = Array.from({ length: 200 }, (_, i) => pass(i, i < 150 ? 'GATE_IN' : 'GATE_OUT', i < 120 ? 'P1' : 'P2'));
    const page2 = [pass(900, 'GATE_OUT', 'P2'), pass(901, 'GATE_IN', 'P3', 10 * 86_400_000)]; // 901 is outside Last 24 Hours
    const getGatePasses = vi.fn((page: number) => of({ items: page === 1 ? page1 : page2, total: null }));
    TestBed.configureTestingModule({ providers: [{ provide: GateEventService, useValue: { getGatePasses } }, { provide: ReportsDataService, useValue: { range: () => ({ label: 'Last 24 Hours', start: now - 86_400_000, end: now + 1 }) } }] });
    const c = TestBed.runInInjectionContext(() => new GatePassesReportComponent());

    expect(getGatePasses.mock.calls.map((a) => a[0])).toEqual([1, 2]);
    expect(c.kpis().map((k) => k.value)).toEqual(['201', '150', '51', '3']);
    expect(c.partners().map((p) => [p.partner, p.in, p.out])).toEqual([['P1', 120, 0], ['P2', 30, 51]]);
    expect(c.byStatus()).toEqual([expect.objectContaining({ label: 'Gatepass Created', value: 201 })]);
  });
});
