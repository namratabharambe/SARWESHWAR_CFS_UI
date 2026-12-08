import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { AuthService } from 'core/auth/auth.service';
import { CUSTOMS_HOLDS_KEY, CustomsHoldService } from './customs-hold.service';
import { CustomsHoldsComponent, heldFor } from './customs-holds.component';

const ROLE = 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role';

describe('Customs officer role and Customs Holds', () => {
  let http: HttpTestingController;
  const setup = (query: Record<string, string> = {}) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  };
  const asRole = (...roles: string[]) => {
    const auth = TestBed.inject(AuthService);
    auth.authenticated.set(true);
    auth.userClaims.set({ [ROLE]: roles, permission: [] });
    return auth;
  };

  beforeEach(() => localStorage.removeItem(CUSTOMS_HOLDS_KEY));
  afterEach(() => localStorage.removeItem(CUSTOMS_HOLDS_KEY));

  it('a CustomOfficer sees every operational module and Customs Holds, but not Stacker Operator or Admin', () => {
    setup();
    const auth = asRole('CustomOfficer', 'site-1|CustomOfficer');
    expect(auth.isCustomsOfficer()).toBe(true);
    for (const m of ['dashboard', 'gate-events', 'tasks', 'inventory', 'yard-map', 'reports', 'alerts', 'customs-holds']) expect(auth.hasModuleAccess(m)).toBe(true);
    expect(auth.hasModuleAccess('stacker-operator')).toBe(false);
    expect(auth.hasModuleAccess('admin')).toBe(false);
  });

  it('other roles do not get Customs Holds', () => {
    setup();
    const auth = asRole('GateOperator');
    expect(auth.isCustomsOfficer()).toBe(false);
    expect(auth.hasModuleAccess('customs-holds')).toBe(false);
  });

  it('creating a hold sends reason, material and notes to the API and marks the container held', () => {
    setup();
    asRole('CustomOfficer');
    const store = TestBed.inject(CustomsHoldService);
    const h = store.create({ containerNo: 'mscu1234567', type: 'Customs Hold', reason: 'Examination required', material: 'Electronics, 120 cartons', notes: 'BOE 445566' });
    const req = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/inventory/containers/MSCU1234567/holds'));
    expect(req.request.body).toMatchObject({ ref: h.ref, type: 'Customs Hold', reason: 'Examination required', material: 'Electronics, 120 cartons', notes: 'BOE 445566' });
    req.flush({ id: 'h-9' });
    expect(store.isHeld('MSCU1234567')).toBe(true);
    expect(store.find(h.ref)?.id).toBe('h-9');
    expect(JSON.parse(localStorage.getItem(CUSTOMS_HOLDS_KEY)!)[0].containerNo).toBe('MSCU1234567');
  });

  it('releasing sends the optional note and frees the container', () => {
    setup();
    asRole('CustomOfficer');
    const store = TestBed.inject(CustomsHoldService);
    const h = store.create({ containerNo: 'MSCU1234567', type: 'Customs Hold', reason: 'Check', material: '', notes: '' });
    http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/holds')).flush({ id: 'h-9' });
    store.release(h.ref, 'Out of Charge given').subscribe();
    const rel = http.expectOne((r) => r.url.endsWith('/inventory/holds/h-9/release'));
    expect(rel.request.body).toEqual({ note: 'Out of Charge given', remarks: 'Out of Charge given' });
    rel.flush({});
    expect(store.isHeld('MSCU1234567')).toBe(false);
    expect(store.find(h.ref)).toMatchObject({ status: 'Released', releaseNote: 'Out of Charge given' });
  });

  it('the page opens New Hold for ?container= (from Gate Events) and lists the hold after saving', () => {
    setup({ container: 'TCLU7654321' });
    asRole('CustomOfficer');
    const f = TestBed.createComponent(CustomsHoldsComponent);
    f.detectChanges();
    http.match((r) => r.method === 'GET').forEach((r) => r.flush({ sizeType: '40HC', line: 'MSC', yardSlot: 'A-01-02', cargoDescription: 'Garments' }));
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    expect(f.componentInstance.formOpen()).toBe(true);
    expect(f.componentInstance.containerNo()).toBe('TCLU7654321');
    expect(f.componentInstance.material()).toBe('Garments');

    f.componentInstance.reason.set('Mis-declaration suspected');
    f.componentInstance.create();
    http.match((r) => r.method === 'POST').forEach((r) => r.flush({}));
    f.detectChanges();
    expect(el.querySelectorAll('[data-hold-row]').length).toBe(1);
    expect(el.textContent).toContain('Mis-declaration suspected');
    expect(el.textContent).toContain('40HC · MSC · A-01-02');
  });

  it('a reason and a valid container number are required', () => {
    setup();
    asRole('CustomOfficer');
    const f = TestBed.createComponent(CustomsHoldsComponent);
    f.detectChanges();
    const c = f.componentInstance;
    c.openNew('BAD1');
    c.create();
    expect(c.formOpen()).toBe(true);
    expect(TestBed.inject(CustomsHoldService).holds()).toEqual([]);
  });

  it('held-for text', () => {
    expect(heldFor('2026-12-01T00:00:00Z', '2026-12-03T05:00:00Z')).toBe('2d 5h');
    expect(heldFor('2026-12-01T00:00:00Z', '2026-12-01T03:20:00Z')).toBe('3h 20m');
  });
});
