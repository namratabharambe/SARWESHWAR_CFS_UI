import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { AuthService } from 'core/services/auth/auth.service';
import { CustomsHoldService, holdError, toCustomsHold } from './customs-hold.service';
import { CustomsHoldsComponent, heldFor } from './customs-holds.component';

const ROLE = 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role';
const BASE = '/gate/api/v1/inventory';

/** Response bodies exactly as in the backend's API document (Customs Holds, CFS.Gate). */
const API_HOLD = {
  id: '01a0c2f3-5d1e-7a20-9b44-2f1c7e9d0a11',
  ref: 'HOLD20261208-001',
  type: 'Customs Hold',
  reason: 'Mis-declared cargo',
  remarks: 'Examine before release',
  status: 'Active',
  createdBy: 'Sarveshwar Panvel',
  createdAt: '2026-12-08T06:30:00Z',
  releasedBy: null,
  releasedAt: null,
  containerNo: 'MSCU1234567',
  material: 'Electronic goods, 120 cartons',
  notes: 'Examine before release',
  createdByUserId: '01a0c2f3-0000-0000-0000-000000000001',
  releasedByUserId: null,
  releaseNote: null,
  container: { sizeType: '40HC', shippingLine: 'MSC', location: 'B-04-02-1', cargoDescription: 'Electronics' },
};
const API_RELEASED = {
  ...API_HOLD,
  status: 'Released',
  releasedBy: 'Sarveshwar Panvel',
  releasedAt: '2026-12-08T09:15:00Z',
  releasedByUserId: '01a0c2f3-0000-0000-0000-000000000001',
  releaseNote: 'Examined and cleared',
};
const API_SUMMARY = { onHold: 12, heldOver48h: 3, heldToday: 4, releasedToday: 2, byType: [{ type: 'Customs Hold', count: 9 }, { type: 'Inspection Hold', count: 3 }] };

describe('Customs Holds, bound to the hold API', () => {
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
  const isGet = (path: string) => (r: { method: string; url: string }) => r.method === 'GET' && r.url.endsWith(path);
  const conflict = (req: TestRequest, message: string) => req.flush({ message }, { status: 409, statusText: 'Conflict' });

  afterEach(() => http?.verify({ ignoreCancelled: true }));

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

  it('reads the documented hold shape, container details included', () => {
    expect(toCustomsHold(API_HOLD)).toEqual({
      id: API_HOLD.id, ref: 'HOLD20261208-001', containerNo: 'MSCU1234567', type: 'Customs Hold', reason: 'Mis-declared cargo',
      material: 'Electronic goods, 120 cartons', notes: 'Examine before release', createdBy: 'Sarveshwar Panvel', createdAt: '2026-12-08T06:30:00Z',
      status: 'Active', releasedAt: undefined, releasedBy: undefined, releaseNote: undefined,
      size: '40HC', line: 'MSC', location: 'B-04-02-1', cargo: 'Electronics',
    });
    expect(toCustomsHold(API_RELEASED)).toMatchObject({ status: 'Released', releasedBy: 'Sarveshwar Panvel', releasedAt: '2026-12-08T09:15:00Z', releaseNote: 'Examined and cleared' });
  });

  it('API 1 + 2: the screen lists GET /inventory/holds (tab, search, page) and shows the summary counts', async () => {
    setup();
    asRole('CustomOfficer');
    const f = TestBed.createComponent(CustomsHoldsComponent);
    f.detectChanges();
    const list = http.expectOne((r) => r.method === 'GET' && r.url.endsWith(`${BASE}/holds`));
    expect(list.request.params.get('status')).toBe('Active');
    expect(list.request.params.get('page')).toBe('1');
    expect(list.request.params.get('pageSize')).toBe('25');
    expect(list.request.params.get('sort')).toBe('createdDesc');
    list.flush({ items: [API_HOLD], total: 42, page: 1, pageSize: 25 });
    const sum = http.expectOne(isGet(`${BASE}/holds/summary`));
    expect(sum.request.params.get('tz')).toBeTruthy();
    sum.flush(API_SUMMARY);
    f.detectChanges();

    const el: HTMLElement = f.nativeElement;
    expect(el.querySelectorAll('[data-hold-row]').length).toBe(1);
    expect(el.textContent).toContain('MSCU1234567');
    expect(el.textContent).toContain('40HC · MSC · B-04-02-1');
    expect(el.textContent).toContain('Electronic goods, 120 cartons');
    expect(el.textContent).toContain('Sarveshwar Panvel');
    expect(f.componentInstance.kpis().map((k) => k.value)).toEqual([12, 3, 4, 2]);
    expect(el.querySelector('[data-holds-pager]')!.textContent).toContain('1–25 of 42');

    // next page
    (el.querySelector('[data-page-next]') as HTMLButtonElement).click();
    expect(http.expectOne(isGet(`${BASE}/holds`)).request.params.get('page')).toBe('2');

    // Released tab: status=Released, back to page 1
    f.componentInstance.setTab('Released');
    const rel = http.expectOne(isGet(`${BASE}/holds`));
    expect(rel.request.params.get('status')).toBe('Released');
    expect(rel.request.params.get('page')).toBe('1');
    rel.flush({ items: [API_RELEASED], total: 1, page: 1, pageSize: 25 });

    // All tab: no status
    f.componentInstance.setTab('All');
    expect(http.expectOne(isGet(`${BASE}/holds`)).request.params.has('status')).toBe(false);

    // search goes to the server after typing stops
    vi.useFakeTimers();
    f.componentInstance.setSearch('MSCU');
    vi.advanceTimersByTime(300);
    vi.useRealTimers();
    expect(http.expectOne(isGet(`${BASE}/holds`)).request.params.get('search')).toBe('MSCU');
  });

  it('API 4: create posts the documented body with a HOLDyyyymmdd-nnn ref, then lists it', () => {
    setup({ container: 'MSCU1234567' });
    asRole('CustomOfficer');
    const f = TestBed.createComponent(CustomsHoldsComponent);
    f.detectChanges();
    http.expectOne(isGet(`${BASE}/holds`)).flush({ items: [], total: 0, page: 1, pageSize: 25 });
    http.expectOne(isGet(`${BASE}/holds/summary`)).flush(API_SUMMARY);
    // the form looks the container up and fills size, line, location and cargo
    http.expectOne(isGet(`${BASE}/containers/MSCU1234567`)).flush({ sizeType: '40HC', shippingLine: 'MSC', location: 'B-04-02-1', cargoDescription: 'Electronics', activeHoldCount: 0, activeHoldTypes: [], holds: 'None' });
    const c = f.componentInstance;
    expect(c.formOpen()).toBe(true);
    expect(c.material()).toBe('Electronics');

    c.reason.set('Mis-declared cargo');
    c.material.set('Electronic goods, 120 cartons');
    c.notes.set('Examine before release');
    c.create();
    expect(c.saving()).toBe(true);
    http.expectOne(isGet(`${BASE}/holds/summary`)).flush(API_SUMMARY); // 4 held today -> this is the 5th
    const post = http.expectOne((r) => r.method === 'POST' && r.url.endsWith(`${BASE}/containers/MSCU1234567/holds`));
    const day = new Date();
    const ymd = `${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}`;
    expect(post.request.body).toEqual({
      ref: `HOLD${ymd}-005`, type: 'Customs Hold', reason: 'Mis-declared cargo', material: 'Electronic goods, 120 cartons',
      notes: 'Examine before release', remarks: 'Examine before release',
    });
    post.flush(API_HOLD, { status: 201, statusText: 'Created' });
    expect(c.formOpen()).toBe(false);
    expect(c.toast()).toContain('MSCU1234567 is now on hold (HOLD20261208-001)');
    // list and counts reload
    http.expectOne(isGet(`${BASE}/holds`)).flush({ items: [API_HOLD], total: 1, page: 1, pageSize: 25 });
    http.expectOne(isGet(`${BASE}/holds/summary`)).flush({ ...API_SUMMARY, onHold: 13 });
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelectorAll('[data-hold-row]').length).toBe(1);
  });

  it('API 4 errors: the API message shows in the form (404 not in yard, 409 already held, 403 not an officer)', () => {
    setup();
    asRole('CustomOfficer');
    const f = TestBed.createComponent(CustomsHoldsComponent);
    f.detectChanges();
    http.expectOne(isGet(`${BASE}/holds`)).flush({ items: [], total: 0, page: 1, pageSize: 25 });
    http.expectOne(isGet(`${BASE}/holds/summary`)).flush(API_SUMMARY);
    const c = f.componentInstance;
    c.openNew('MSCU1234567');
    http.expectOne(isGet(`${BASE}/containers/MSCU1234567`)).flush({});
    c.reason.set('Check');

    const attempt = (status: number, message: string) => {
      c.create();
      http.expectOne(isGet(`${BASE}/holds/summary`)).flush(API_SUMMARY);
      http.expectOne((r) => r.method === 'POST').flush({ message }, { status, statusText: 'Error' });
      f.detectChanges();
      expect(c.formOpen()).toBe(true);
      expect((f.nativeElement as HTMLElement).querySelector('[data-form-error]')!.textContent!.trim()).toBe(message);
    };
    attempt(404, "Container 'MSCU1234567' was not found in the yard at this site.");
    attempt(409, "Container 'MSCU1234567' already has an active Customs Hold.");
    attempt(403, 'Only a customs officer can create a hold.');
    attempt(400, 'Container No must be 4 uppercase letters followed by 7 digits (no spaces).');
  });

  it('blocks a second active hold of the same type up front (activeHoldTypes), but allows another type', () => {
    setup();
    asRole('CustomOfficer');
    const f = TestBed.createComponent(CustomsHoldsComponent);
    f.detectChanges();
    http.match(() => true).forEach((r) => r.flush({ items: [], total: 0 }));
    const c = f.componentInstance;
    c.openNew('MSCU1234567');
    http.expectOne(isGet(`${BASE}/containers/MSCU1234567`)).flush({ activeHoldCount: 1, activeHoldTypes: ['Customs Hold'], holds: 'Customs Hold' });
    expect(c.alreadyHeld()).toBe(true);
    c.reason.set('Again');
    c.create();
    http.expectNone((r) => r.method === 'POST');
    c.type.set('Inspection Hold');
    expect(c.alreadyHeld()).toBe(false);
  });

  it('API 5: release posts the note to /holds/{id}/release; 409 already released shows the message and refreshes', () => {
    setup();
    asRole('CustomOfficer');
    const f = TestBed.createComponent(CustomsHoldsComponent);
    f.detectChanges();
    http.expectOne(isGet(`${BASE}/holds`)).flush({ items: [API_HOLD], total: 1, page: 1, pageSize: 25 });
    http.expectOne(isGet(`${BASE}/holds/summary`)).flush(API_SUMMARY);
    f.detectChanges();
    const c = f.componentInstance;

    c.openRelease(c.rows()[0]);
    c.releaseNote.set('Examined and cleared');
    c.release();
    const rel = http.expectOne((r) => r.method === 'POST' && r.url.endsWith(`${BASE}/holds/${API_HOLD.id}/release`));
    expect(rel.request.body).toEqual({ note: 'Examined and cleared', remarks: 'Examined and cleared' });
    rel.flush(API_RELEASED);
    expect(c.releasing()).toBeNull();
    expect(c.toast()).toContain('Hold HOLD20261208-001 released');
    http.expectOne(isGet(`${BASE}/holds`)).flush({ items: [], total: 0, page: 1, pageSize: 25 });
    http.expectOne(isGet(`${BASE}/holds/summary`)).flush({ ...API_SUMMARY, onHold: 11 });

    // someone else released it first
    c.openRelease(toCustomsHold(API_HOLD));
    c.release();
    conflict(http.expectOne((r) => r.method === 'POST'), "Hold 'HOLD20261208-001' is already released.");
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[data-release-error]')!.textContent!.trim()).toBe("Hold 'HOLD20261208-001' is already released.");
    http.expectOne(isGet(`${BASE}/holds`)).flush({ items: [], total: 0 });
    http.expectOne(isGet(`${BASE}/holds/summary`)).flush(API_SUMMARY);
  });

  it('API 5: a hold without an id is released by its ref', () => {
    setup();
    asRole('CustomOfficer');
    TestBed.inject(CustomsHoldService).release({ ref: 'HOLD20261208-001' }).subscribe();
    const rel = http.expectOne((r) => r.method === 'POST' && r.url.endsWith(`${BASE}/holds/HOLD20261208-001/release`));
    expect(rel.request.body).toEqual({});
    rel.flush(API_RELEASED);
  });

  it('a reason and a valid container number are required; nothing is sent without them', () => {
    setup();
    asRole('CustomOfficer');
    const f = TestBed.createComponent(CustomsHoldsComponent);
    f.detectChanges();
    http.match(() => true).forEach((r) => r.flush({ items: [], total: 0 }));
    const c = f.componentInstance;
    c.openNew('BAD1');
    c.create();
    expect(c.formOpen()).toBe(true);
    http.expectNone((r) => r.method === 'POST');
  });

  it('read-only users see holds but have no Create or Release', () => {
    setup();
    asRole('SiteAdmin');
    const f = TestBed.createComponent(CustomsHoldsComponent);
    f.detectChanges();
    http.expectOne(isGet(`${BASE}/holds`)).flush({ items: [API_HOLD], total: 1, page: 1, pageSize: 25 });
    http.expectOne(isGet(`${BASE}/holds/summary`)).flush(API_SUMMARY);
    f.detectChanges();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelectorAll('[data-hold-row]').length).toBe(1);
    expect(el.querySelector('[data-release]')).toBeNull();
  });

  it('shows a load error with Try again', () => {
    setup();
    asRole('CustomOfficer');
    const f = TestBed.createComponent(CustomsHoldsComponent);
    f.detectChanges();
    http.expectOne(isGet(`${BASE}/holds`)).flush({ message: 'Holds are unavailable right now.' }, { status: 503, statusText: 'Service Unavailable' });
    http.expectOne(isGet(`${BASE}/holds/summary`)).flush(API_SUMMARY);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[data-holds-error]')!.textContent).toContain('Holds are unavailable right now.');
  });

  it('while GET /holds and /holds/summary are 404 on the server, the list and counts come from the held containers', () => {
    setup();
    asRole('CustomOfficer');
    const f = TestBed.createComponent(CustomsHoldsComponent);
    f.detectChanges();
    const notFound = { statusCode: 404, message: 'Resource not found' };
    http.expectOne(isGet(`${BASE}/holds`)).flush(notFound, { status: 404, statusText: 'Not Found' });
    http.expectOne(isGet(`${BASE}/holds/summary`)).flush(notFound, { status: 404, statusText: 'Not Found' });
    // one load of the held containers serves both
    const rec = http.expectOne(isGet(`${BASE}/containers/records`));
    expect(rec.request.params.get('holdStatus')).toBe('Yes');
    rec.flush({
      items: [
        { containerNo: 'MSCU1234567', sizeType: '40HC', line: 'MSC', location: 'B-04-02-1', activeHoldCount: 1, activeHoldTypes: ['Customs Hold'], holds: 'Customs Hold' },
        { containerNo: 'TGHU7777777', sizeType: '20GP', line: 'ONE', location: 'C-01-01-2', activeHoldCount: 1, activeHoldTypes: ['Customs Hold'], holds: 'Customs Hold' },
        { containerNo: 'OOLU5555555', sizeType: '40GP', line: 'OOCL', location: 'A-02-03-1', gateInAt: '2026-12-01T05:00:00Z', activeHoldCount: 1, activeHoldTypes: ['Inspection Hold'], holds: 'Inspection Hold' },
      ],
      totalCount: 3,
    });
    http.expectOne(isGet(`${BASE}/containers/MSCU1234567/holds`)).flush({ items: [API_HOLD, { ...API_RELEASED, id: 'old', ref: 'HOLD20261201-002', createdAt: '2026-12-01T06:00:00Z' }] });
    http.expectOne(isGet(`${BASE}/containers/TGHU7777777/holds`)).flush({ items: [{ ...API_HOLD, id: 'h-2', ref: 'HOLD20261208-002', containerNo: 'TGHU7777777', container: undefined }] });
    http.expectOne(isGet(`${BASE}/containers/OOLU5555555/holds`)).flush({ items: [] }); // held, but no history
    f.detectChanges();

    const c = f.componentInstance;
    const el: HTMLElement = f.nativeElement;
    expect(c.store.usingFallback()).toBe(true);
    expect(el.querySelector('[data-holds-fallback]')).toBeTruthy();
    expect(c.rows().map((h) => h.containerNo).sort()).toEqual(['MSCU1234567', 'OOLU5555555', 'TGHU7777777']); // the 3 on hold
    expect(c.kpis()[0].value).toBe(3);
    const partial = c.rows().find((h) => h.containerNo === 'OOLU5555555')!;
    expect(partial).toMatchObject({ partial: true, type: 'Inspection Hold', location: 'A-02-03-1' });
    expect(c.rows().find((h) => h.containerNo === 'TGHU7777777')!.line).toBe('ONE'); // container facts from the row
    // Release only where there is a hold record to release
    expect(el.querySelectorAll('[data-release]').length).toBe(2);

    // the Released tab: released holds of those containers; /holds is not tried again
    c.setTab('Released');
    http.expectNone(isGet(`${BASE}/holds`));
    f.detectChanges();
    expect(c.rows().map((h) => h.ref)).toEqual(['HOLD20261201-002']);
  });

  it('the dashboard list and counts also fall back', () => {
    setup();
    asRole('CustomOfficer');
    const store = TestBed.inject(CustomsHoldService);
    let got: { items: { containerNo: string }[]; total: number } | undefined;
    store.list({ status: 'Active', sort: 'createdAsc', page: 1, pageSize: 5 }).subscribe((r) => (got = r));
    http.expectOne(isGet(`${BASE}/holds`)).flush({ message: 'Resource not found' }, { status: 404, statusText: 'Not Found' });
    http.expectOne(isGet(`${BASE}/containers/records`)).flush({ items: [{ containerNo: 'MSCU1234567', activeHoldTypes: ['Customs Hold'] }] });
    http.expectOne(isGet(`${BASE}/containers/MSCU1234567/holds`)).flush({ items: [API_HOLD] });
    expect(got).toMatchObject({ total: 1, items: [{ containerNo: 'MSCU1234567' }] });
  });

  it('other errors are not hidden by the fallback', () => {
    setup();
    asRole('CustomOfficer');
    const store = TestBed.inject(CustomsHoldService);
    let err = '';
    store.list({ page: 1, pageSize: 25 }).subscribe({ error: (e) => (err = holdError(e)) });
    http.expectOne(isGet(`${BASE}/holds`)).flush({ message: 'Only site users can view holds.' }, { status: 403, statusText: 'Forbidden' });
    http.expectNone(isGet(`${BASE}/containers/records`));
    expect(err).toBe('Only site users can view holds.');
  });

  it('error text: the API message, or a plain fallback', () => {
    expect(holdError({ status: 409, error: { message: 'MSCU1234567 is on Customs Hold (HOLD20261208-001).' } })).toBe('MSCU1234567 is on Customs Hold (HOLD20261208-001).');
    expect(holdError({ status: 0, error: null })).toContain('could not be reached');
    expect(holdError({ status: 500, error: null }, 'Could not save.')).toBe('Could not save.');
  });

  it('held-for text', () => {
    expect(heldFor('2026-12-01T00:00:00Z', '2026-12-03T05:00:00Z')).toBe('2d 5h');
    expect(heldFor('2026-12-01T00:00:00Z', '2026-12-01T03:20:00Z')).toBe('3h 20m');
  });
});
