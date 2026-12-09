import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { GatePassesReportComponent } from './gate-passes-report.component';

const now = Date.now();
const pass = (i: number, gateType: string, partnerCode: string, ageMs = 60_000) => ({
  id: String(i), gatePassNumber: `GP${i}`, containerNumber: `CONT${i % 3}`, gateType, partnerCode,
  status: 'GATEPASS_CREATED', cycleType: 'IMPORT', cargoStatus: 'LADEN', createdAt: new Date(now - ageMs).toISOString(),
});

describe('Gate Pass Summary report', () => {
  it('sums up every gate pass of the Gate Pass List by default, and the picked dates / Gate Type when set', () => {
    // Page 1 is full (pages of 100), so page 2 is asked for; page 2 is short, so loading stops.
    const page1 = Array.from({ length: 200 }, (_, i) => pass(i, i < 150 ? 'GATE_IN' : 'GATE_OUT', i < 120 ? 'P1' : 'P2'));
    const page2 = [pass(900, 'GATE_OUT', 'P2'), pass(901, 'GATE_IN', 'P3', 10 * 86_400_000)]; // 901: 10 days ago
    const getGatePasses = vi.fn((page: number) => of({ items: page === 1 ? page1 : page2, total: null }));
    TestBed.configureTestingModule({ providers: [{ provide: GateEventService, useValue: Object.assign(Object.create(GateEventService.prototype), { getGatePasses }) }] });
    const c = TestBed.runInInjectionContext(() => new GatePassesReportComponent());

    expect(getGatePasses.mock.calls.map((a) => a[0])).toEqual([1, 2]);
    // No filter: all 202 (the Gate Pass List's count), not just the last 24 hours.
    expect(c.kpis().map((k) => k.value)).toEqual(['202', '151', '51', '3']); // containers CONT0-CONT2
    expect(c.kpis()[0].delta).toBe('All gate passes');
    expect('partners' in c).toBe(false); // no Top Partners
    expect(c.byStatus()).toEqual([expect.objectContaining({ label: 'Gatepass Created', value: 202 })]);
    expect(c.trend().bars[0].data.reduce((s, v) => s + v, 0)).toBe(151); // per day, from the first pass (10 days ago) to today

    // Dates from yesterday: 901 drops out; Gate Out only: 51.
    const d = new Date(now - 86_400_000);
    c.rangeFrom.set(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    expect(c.kpis()[0].value).toBe('201');
    c.gateType.set('GATE_OUT');
    expect(c.kpis().map((k) => k.value).slice(0, 3)).toEqual(['51', '0', '51']);
    expect(c.filtered()).toBe(true);
    c.clear();
    expect(c.kpis()[0].value).toBe('202');
  });
});
