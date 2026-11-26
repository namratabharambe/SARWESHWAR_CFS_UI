import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { GatePassesComponent, mapGatePass } from './gate-passes.component';

/** GET /gate-passes (live shape). */
const PASS = {
  id: 'c82f282f', gatePassNumber: 'GP-SAR-2026-00999', containerNumber: 'TGHU7654321', containerSize: '40', cargoStatus: 'EMPTY',
  cycleType: 'EXPORT', gateType: 'GATE_OUT', status: 'GATEPASS_CREATED', containerType: null, movementCategory: null, specialHandling: null,
  partnerCode: 'eac12267-9f12-460c-9a67-38f941ff8a5c', sender: null, receiver: null, createdAt: '2026-10-05T11:48:54.182521+00:00', updatedAt: '2026-10-05T11:48:54.182521+00:00',
};

describe('Gate Events > Gate Pass', () => {
  it('reads a gate pass (nulls are empty)', () => {
    expect(mapGatePass(PASS)).toMatchObject({ number: 'GP-SAR-2026-00999', container: 'TGHU7654321', size: '40', gateType: 'GATE_OUT', containerType: '', sender: '' });
  });

  it('asks GET /gate-passes?page=1&pageSize=30 and shows a row per pass, with the shared pager', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(GatePassesComponent);
    f.detectChanges();
    const req = TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/gate-passes'));
    expect([req.request.params.get('page'), req.request.params.get('pageSize')]).toEqual(['1', '30']);
    req.flush({ items: [PASS, { ...PASS, id: 'x', gatePassNumber: 'GP-SAR-2026-00991', gateType: 'GATE_IN' }], totalCount: 2 });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelectorAll('tbody tr').length).toBe(2);
    expect(el.textContent).toContain('GP-SAR-2026-00999');
    expect(el.textContent).toContain('Gate Out');
    expect(el.textContent!.replace(/\s+/g, ' ')).toContain('Showing 1 to 2 of 2 gate passes');
  });
});

describe('Gate Pass: search and Gate Type filter', () => {
  it('searches any text and filters Gate In / Gate Out', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(GatePassesComponent);
    f.detectChanges();
    TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/gate-passes')).flush({
      items: [PASS, { ...PASS, id: 'b', gatePassNumber: 'GP-SAR-2026-00991', containerNumber: 'MSCU1234567', gateType: 'GATE_IN' }, { ...PASS, id: 'c', gatePassNumber: 'GP-SAR-2026-TEST02', containerNumber: 'MSCU8888888', gateType: 'GATE_IN' }],
      totalCount: 3,
    });
    const c = f.componentInstance;
    c.setGateType('GATE_IN');
    expect(c.rows().map((p) => p.number)).toEqual(['GP-SAR-2026-00991', 'GP-SAR-2026-TEST02']);
    expect(c.totalItems()).toBe(2);
    c.setQuery('8888');
    expect(c.rows().map((p) => p.container)).toEqual(['MSCU8888888']);
    c.setQuery('');
    c.setGateType('');
    expect(c.totalItems()).toBe(3);
  });
});
