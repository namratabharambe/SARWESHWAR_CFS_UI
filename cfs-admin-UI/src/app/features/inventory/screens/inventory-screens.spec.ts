import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { advancedIsEmpty, EMPTY_ADVANCED, hasHold, matchesAdvanced, statusOf } from 'shared/types/inventory/inventory-view';
import { demoContainers } from 'shared/types/inventory/inventory-demo';
import { AuthService } from 'core/services/auth/auth.service';
import { InventoryStoreService } from '../inventory-store.service';

/** Signs in with the given role (holds can be created / released by a CustomOfficer only). */
const signInAs = (role: string) => {
  const auth = TestBed.inject(AuthService);
  auth.authenticated.set(true);
  auth.userClaims.set({ 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': [role], permission: [] });
};

const setup = (no = 'GESU1234567') => {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ no }), queryParamMap: convertToParamMap({}) } } }],
  });
  // live loading is on; these tests run on the sample containers
  TestBed.inject(InventoryService).ensureAll(); // as the screens do on open; then the sample rows replace the live load
  TestBed.inject(InventoryService).containers.set(demoContainers());
};

describe('inventory screens (sample data)', () => {
  it('sample list starts with the ten PDF rows and maps their statuses', () => {
    setup();
    const list = TestBed.inject(InventoryService).containers();
    expect(list.length).toBeGreaterThan(10);
    expect(list.slice(0, 5).map(statusOf)).toEqual(['Import', 'Export', 'Import', 'Gate-Out', 'Outbound']);
    expect(hasHold(list[2])).toBe(true);
  });

  it('advanced search matches by dwell range and hold', () => {
    setup();
    const list = TestBed.inject(InventoryService).containers();
    const hits = list.filter((c) => matchesAdvanced(c, { ...EMPTY_ADVANCED, dwellMin: '15', hold: 'Yes' }));
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((c) => c.daysInYard >= 15 && hasHold(c))).toBe(true);
    expect(advancedIsEmpty(EMPTY_ADVANCED)).toBe(true);
  });

  it('active hold blocks a move; releasing it allows the move', () => {
    setup();
    signInAs('CustomOfficer');
    const store = TestBed.inject(InventoryStoreService);
    const c = store.find('GESU1234567')!;
    expect(store.activeHolds(c).length).toBe(2);
    expect(store.canMove(c)).toBe(false);
    expect(store.dialog()?.kind).toBe('moveRestriction');
    store.close();
    store.holdsFor(c).forEach((h) => store.releaseHold(c, h.ref));
    // each release is POST /inventory/holds/{ref}/release (sample holds have no server id); the API answers released
    const http = TestBed.inject(HttpTestingController);
    const rels = http.match((r) => r.method === 'POST' && r.url.includes('/inventory/holds/') && r.url.endsWith('/release'));
    expect(rels.length).toBe(2);
    rels.forEach((r) => r.flush({ ref: decodeURIComponent(r.request.url.split('/').slice(-2)[0]), status: 'Released', releasedAt: '2026-12-09T10:00:00Z', releasedBy: 'Officer' }));
    expect(store.canMove(c)).toBe(true);
  });

  it('only a customs officer can create or release a hold (Site Admin cannot)', () => {
    setup();
    signInAs('SiteAdmin');
    const store = TestBed.inject(InventoryStoreService);
    const c = store.find('TCLU9876543')!;
    store.createHold(c, 'Customs Hold', 'Check', '');
    expect(store.activeHolds(c).length).toBe(0);
    expect(store.toast()).toContain('Only a customs officer');
    const held = store.find('GESU1234567')!;
    store.holdsFor(held).forEach((h) => store.releaseHold(held, h.ref));
    expect(store.activeHolds(held).length).toBe(2);
  });

  it('creating a hold updates the list Hold column', () => {
    setup();
    signInAs('CustomOfficer');
    const store = TestBed.inject(InventoryStoreService);
    const c = store.find('TCLU9876543')!;
    expect(hasHold(c)).toBe(false);
    store.createHold(c, 'Finance Hold', 'Unpaid dues', '');
    const http = TestBed.inject(HttpTestingController);
    http.expectOne((r) => r.url.endsWith('/inventory/holds/summary')).flush({ onHold: 0, heldOver48h: 0, heldToday: 0, releasedToday: 0, byType: [] });
    const post = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/inventory/containers/TCLU9876543/holds'));
    expect(post.request.body).toMatchObject({ type: 'Finance Hold', reason: 'Unpaid dues' });
    post.flush({ id: 'h-1', ref: post.request.body.ref, type: 'Finance Hold', reason: 'Unpaid dues', status: 'Active', createdAt: '2026-12-09T10:00:00Z', createdBy: 'Officer', containerNo: 'TCLU9876543' }, { status: 201, statusText: 'Created' });
    expect(hasHold(store.find('TCLU9876543')!)).toBe(true);
    expect(store.activeHolds(c).length).toBe(1);
  });

  it('renders the container detail page and every tab', async () => {
    setup();
    const { ContainerDetailComponent } = await import('./container-detail.component');
    const fixture = TestBed.createComponent(ContainerDetailComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('GESU1234567');
    const tabs = Array.from(el.querySelectorAll<HTMLButtonElement>('[role=tab]'));
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(['Overview', 'Container Card', 'Movement History', 'Documents', 'Customs / CHA', 'Holds (2)', 'Photos', 'Alerts', 'Audit Trail']);
    for (const t of tabs) {
      t.click();
      fixture.detectChanges();
      expect(el.querySelectorAll('.rp-card').length).toBeGreaterThan(0);
    }
  });

  it('shows a not-found state for an unknown container', async () => {
    setup('NOPE0000000');
    const { ContainerDetailComponent } = await import('./container-detail.component');
    const fixture = TestBed.createComponent(ContainerDetailComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Loading container NOPE0000000'); // asks for just this container first
    TestBed.inject(HttpTestingController).match((r) => r.url.endsWith('/containers') && r.params.get('search') === 'NOPE0000000').forEach((r) => r.flush({ items: [] }));
    fixture.detectChanges();
    expect(el.textContent).toContain('Container not found');
  });

  it('renders advanced search, dwell monitoring and the shell', async () => {
    setup();
    for (const load of [
      () => import('./advanced-search.component').then((m) => m.AdvancedSearchComponent),
      () => import('./dwell-monitoring.component').then((m) => m.DwellMonitoringComponent),
      () => import('../inventory-shell.component').then((m) => m.InventoryShellComponent),
    ]) {
      const fixture = TestBed.createComponent(await load());
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).children.length).toBeGreaterThan(0);
    }
  });
});

describe('container photos from GET /gate/visits/{visitId}', () => {
  it('reads the gate camera images of the container (live response shape)', async () => {
    const { photosOfVisit } = await import('./container-detail.component');
    const img = (type: string, cam: string) => ({ id: type, imageType: type, cameraId: cam, capturedAt: '2026-11-24T11:46:42Z', imageUrl: `https://blob/VISIT_${type}.jpg` });
    const visit = {
      visitId: 'VISIT-20261124-F1D11A0D', containerNumber: 'MSMU3228290',
      events: [{ eventType: 'GATE_OUT', images: [img('FRONT', 'gate-out-2'), img('REAR', 'gate-out-1'), img('LEFT', 'gate-out-3')] }],
      containers: [{ containerNumber: 'MSMU3228290', images: [img('FRONT', 'gate-out-2')] }],
    };
    const photos = photosOfVisit(visit, 'MSMU3228290');
    expect([...new Set(photos.map((p) => p.url))]).toEqual(['https://blob/VISIT_FRONT.jpg', 'https://blob/VISIT_REAR.jpg', 'https://blob/VISIT_LEFT.jpg']);
    expect(photos[0]).toMatchObject({ label: 'FRONT', group: 'Gate Out' });
  });
});

describe('Photos tab loads the gate visit images', () => {
  it('finds the visit of the container and shows GET /gate/visits/{visitId} images', async () => {
    setup();
    const { ContainerDetailComponent } = await import('./container-detail.component');
    const fixture = TestBed.createComponent(ContainerDetailComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    Array.from(el.querySelectorAll<HTMLButtonElement>('[role=tab]')).find((t) => t.textContent?.trim() === 'Photos')!.click();
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const list = http.expectOne((r) => r.url.endsWith('/gate/visits') && r.params.get('containerNumber') === 'GESU1234567');
    expect([list.request.params.get('page'), list.request.params.get('pageSize')]).toEqual(['1', '10']); // one small call, not every page
    list.flush({ items: [{ visitId: 'VISIT-1', containerNumber: 'GESU1234567' }] });
    // The listed visit names no event, so both are asked for: EventType=Gate_In and EventType=Gate_Out.
    const byId = http.expectOne((r) => r.url.endsWith('/gate/visits/VISIT-1') && r.params.get('EventType') === 'Gate_In');
    expect(byId.request.headers.has('X-Client-Id')).toBe(true);
    byId.flush({ visitId: 'VISIT-1', events: [{ eventType: 'GATE_IN', images: [{ id: 'a', imageType: 'FRONT', imageUrl: 'https://blob/a.jpg' }, { id: 'b', imageType: 'REAR', imageUrl: 'https://blob/b.jpg' }] }] });
    http.expectOne((r) => r.url.endsWith('/gate/visits/VISIT-1') && r.params.get('EventType') === 'Gate_Out')
      .flush({ visitId: 'VISIT-1', events: [{ eventType: 'GATE_OUT', images: [{ id: 'c', imageType: 'FRONT', imageUrl: 'https://blob/c.jpg' }] }] });
    fixture.detectChanges();
    const srcs = Array.from(el.querySelectorAll('img')).map((i) => i.getAttribute('src'));
    expect(srcs).toContain('https://blob/a.jpg');
    expect(srcs).toContain('https://blob/c.jpg'); // the gate-out images too
  });
});

describe('Inventory list: Container Details', () => {
  it('keeps only Container Type / Movement / Special Handling that have a value', async () => {
    const { toInventoryItem } = await import('shared/services/inventory-api.service');
    const row = { containerNo: 'OWIJ7359930', sizeType: '40', containerType: '-', movementCategory: '-', specialHandling: '-' };
    expect(toInventoryItem(row).details).toEqual([]); // all "-": nothing shown
    expect(toInventoryItem({ ...row, movementCategory: 'Loaded In', specialHandling: 'Heavy Lift (> 25 MT)' }).details).toEqual([
      { label: 'Movement', value: 'Loaded In' },
      { label: 'Special Handling', value: 'Heavy Lift (> 25 MT)' },
    ]);
  });
});

describe('Container Details: database nulls sent as "STRING"', () => {
  it('shows only real values; STRING / null / - count as no value', async () => {
    const { toInventoryItem } = await import('shared/services/inventory-api.service');
    const c = toInventoryItem({ containerNo: 'X', containerType: 'DOMESTIC', movementCategory: 'STRING', specialHandling: 'string' });
    expect(c.details).toEqual([{ label: 'Container Type', value: 'DOMESTIC' }]);
    expect(toInventoryItem({ containerNo: 'Y', containerType: null, movementCategory: '-', specialHandling: 'null' }).details).toEqual([]);
  });
});

describe('Inventory filter: Dwell (Days)', () => {
  it('keeps only the containers whose dwell is in the chosen range', () => {
    setup();
    const s = TestBed.inject(InventoryService);
    const all = s.filteredContainers().length;
    s.dwellFilter.set('15-30');
    const hit = s.filteredContainers();
    expect(hit.length).toBeLessThan(all);
    expect(hit.every((c) => c.daysInYard >= 15 && c.daysInYard <= 30)).toBe(true);
    expect(s.tableQuery()['dwell']).toBe('15-30'); // the Inventory table sends it to the server
    s.dwellFilter.set('');
    expect(s.filteredContainers().length).toBe(all);
  });
});

describe('Dwell Monitoring: Containers In Yard list', () => {
  it('asks one page at a time (page=1&pageSize=10&yardStatus=In Yard&yardStatus=Overstay); a gated-out row never shows', async () => {
    setup();
    const { DwellMonitoringComponent } = await import('./dwell-monitoring.component');
    const f = TestBed.createComponent(DwellMonitoringComponent);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.match((r) => r.url.endsWith('/inventory/containers') && r.params.get('pageSize') !== '10').forEach((r) => r.flush({ items: [], total: 0 })); // the Inventory service's own load
    const req = http.expectOne((r) => r.url.endsWith('/inventory/containers') && r.params.get('page') === '1' && r.params.get('pageSize') === '10' && !r.params.has('search'));
    expect(req.request.params.getAll('yardStatus')).toEqual(['In Yard', 'Overstay']);
    req.flush({
      items: [
        { containerNo: 'TRHU2574347', sizeType: '20', isoCode: '22G1', yardStatus: 'In Yard', gateInAt: '2026-11-26T08:52:07.405+00:00', gateOutAt: null, daysInYard: 3 },
        { containerNo: 'OWIJ7359930', sizeType: '40', isoCode: '45G1', yardStatus: 'Gate Out', gateInAt: '2026-11-25T10:46:06Z', gateOutAt: '2026-11-25T10:46:06Z', daysInYard: 0 },
      ],
      total: 57,
    });
    f.detectChanges();
    const text = (f.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('TRHU2574347');
    expect(text).toContain('22G1');
    expect(text).toContain('3 days');
    expect(text).toContain('20 ft');
    expect(text).not.toContain('OWIJ7359930'); // gated out: not in the yard (even if the API sends it)
    expect(text).toContain('of 57 containers');
    // Page 2 is one more call of 10 (the next page only when it is opened).
    f.componentInstance.page.set(2);
    f.detectChanges();
    http.expectOne((r) => r.url.endsWith('/inventory/containers') && r.params.get('page') === '2' && r.params.get('pageSize') === '10').flush({ items: [], total: 57 });
  });
});

describe('Dwell Monitoring list: search, Dwell (Days) and Status', () => {
  const row = (no: string, days: number, out = false) => ({ containerNo: no, isoCode: '22G1', sizeType: '20', yardStatus: out ? 'Gate Out' : 'In Yard', gateInAt: '2026-11-01T00:00:00Z', gateOutAt: out ? '2026-11-02T00:00:00Z' : null, daysInYard: days });
  const PAGE = [row('D2', 2), row('D5', 5), row('D10', 10), row('D20', 20), row('D20OUT', 20, true), row('D40', 40)];

  // The live summary (GET /inventory/dwell/summary, 8 Dec 2026): the server names the tiers and gives their ranges.
  const SUMMARY = { at: '2026-12-08T06:44:45Z', inYard: 2157, avgDwellDays: 20.8, previousInYard: 1749, tiers: [
    { label: '0-3', min: 0, max: 3, count: 539, previousCount: 444 }, { label: '4-7', min: 4, max: 7, count: 295, previousCount: 184 },
    { label: '8-15', min: 8, max: 15, count: 276, previousCount: 327 }, { label: '16-30', min: 16, max: 30, count: 255, previousCount: 139 },
    { label: '>30', min: 31, max: null, count: 792, previousCount: 655 } ] };

  it('Dwell (Days) and Status go to the server (dwellMin / dwellMax / yardStatus, sort=dwellDesc); the page shows the rows as sent', async () => {
    setup();
    const { DwellMonitoringComponent } = await import('./dwell-monitoring.component');
    const f = TestBed.createComponent(DwellMonitoringComponent);
    const http = TestBed.inject(HttpTestingController);
    f.detectChanges();
    http.match((r) => r.url.endsWith('/dwell/summary')).forEach((r) => r.flush(SUMMARY));
    http.match((r) => r.url.endsWith('/inventory/containers') && r.params.get('pageSize') !== '10').forEach((r) => r.flush({ items: [], total: 0 }));
    const page = () => {
      const reqs = http.match((r) => r.url.endsWith('/inventory/containers') && r.params.get('pageSize') === '10');
      const last = reqs[reqs.length - 1];
      reqs.forEach((r) => r.flush({ items: PAGE.filter((x) => !x.gateOutAt), total: 255 }));
      const q = last.request.params;
      return { yardStatus: q.getAll('yardStatus'), dwellMin: q.get('dwellMin'), dwellMax: q.get('dwellMax'), sort: q.get('sort') };
    };
    const c = f.componentInstance;
    expect(page()).toEqual({ yardStatus: ['In Yard', 'Overstay'], dwellMin: null, dwellMax: null, sort: 'dwellDesc' });

    // The options are the server's tiers.
    expect(c.tiers().map((t) => t.label)).toEqual(['0-3', '4-7', '8-15', '16-30', '> 30']);
    c.setDwell('16-30');
    f.detectChanges();
    expect(page()).toEqual({ yardStatus: ['In Yard', 'Overstay'], dwellMin: '16', dwellMax: '30', sort: 'dwellDesc' });
    expect(c.rows().map((x) => x.no)).toEqual(['D2', 'D5', 'D10', 'D20', 'D40']); // not filtered again here
    expect(c.total()).toBe(255); // the filtered total from the server = the 16-30 card

    c.setDwell('> 30');
    f.detectChanges();
    expect(page()).toEqual({ yardStatus: ['In Yard', 'Overstay'], dwellMin: '31', dwellMax: null, sort: 'dwellDesc' });

    c.setDwell('');
    c.setStatus('Overstay');
    c.setSort('gateInDesc');
    f.detectChanges();
    expect(page()).toEqual({ yardStatus: ['Overstay'], dwellMin: null, dwellMax: null, sort: 'gateInDesc' });
    expect(http.match((r) => r.url.endsWith('/inventory/containers') && r.params.get('pageSize') === '200').length).toBe(0);
  });

  it('cards: the server\'s tier labels and counts, change vs the previous period, average dwell', async () => {
    setup();
    const { DwellMonitoringComponent } = await import('./dwell-monitoring.component');
    const f = TestBed.createComponent(DwellMonitoringComponent);
    const http = TestBed.inject(HttpTestingController);
    f.detectChanges();
    http.match((r) => r.url.endsWith('/dwell/summary')).forEach((r) => r.flush(SUMMARY));
    f.detectChanges();
    const k = f.componentInstance.kpis();
    expect(k.map((x) => [x.label, x.value])).toEqual([['Total Containers', '2,157'], ['0-3 Days', '539'], ['4-7 Days', '295'], ['8-15 Days', '276'], ['16-30 Days', '255'], ['> 30 Days', '792']]);
    expect(k[0].delta).toBe('Avg 20.8 days in yard');
    expect(k[4]).toMatchObject({ delta: '+116 vs prev.', deltaTone: 'bad' });
    expect(k[3]).toMatchObject({ delta: '-51 vs prev.', deltaTone: 'good' });
  });

  it('search goes to the API', async () => {
    vi.useFakeTimers();
    setup();
    const { DwellMonitoringComponent } = await import('./dwell-monitoring.component');
    const f = TestBed.createComponent(DwellMonitoringComponent);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.match((r) => r.url.endsWith('/inventory/containers')).forEach((r) => r.flush({ items: [], total: 0 }));
    f.componentInstance.onSearch('TRHU');
    vi.advanceTimersByTime(300);
    f.detectChanges();
    expect(http.expectOne((r) => r.params.get('pageSize') === '10').request.params.get('search')).toBe('TRHU');
    vi.useRealTimers();
  });
});

describe('Container details: status from GET /inventory/containers', () => {
  it('shows Overstay (the inventory yardStatus), not the gate visit IN_YARD', async () => {
    setup('MEDU1122334');
    const { ContainerDetailComponent } = await import('./container-detail.component');
    const f = TestBed.createComponent(ContainerDetailComponent);
    const http = TestBed.inject(HttpTestingController);
    http
      .match((r) => r.url.endsWith('/inventory/containers') && r.params.get('search') === 'MEDU1122334')
      .forEach((r) => r.flush({ items: [{ containerNo: 'MEDU1122334', sizeType: '40', isoCode: '45G1', status: 'Import', currentLocation: '-', yardSlot: null, yardStatus: 'Overstay', lastAction: 'Gated In', gateInAt: '2026-10-06T08:15:39.21+00:00', gateOutAt: null, daysInYard: 52 }], total: 1 }));
    f.detectChanges();
    expect(f.componentInstance.yardPill()).toEqual({ text: 'Overstay', tone: 'red' });
    expect((f.nativeElement as HTMLElement).textContent).toContain('Overstay');
  });
});

describe('Inventory filter: Status options', () => {
  it('Gate Out keeps only gated-out containers', async () => {
    const { statusMatches } = await import('shared/types/inventory/inventory-view');
    const c = (out: boolean) => ({ id: 'x', containerNo: 'X', sizeType: '40', line: '-', fullEmpty: 'Full', cargoType: 'Import', currentLocation: out ? 'Gate Out' : 'In Yard', block: '-', row: '-', bay: '-', tier: '-', yardStatus: out ? 'Gate Out' : 'In Yard', lastAction: '', lastUpdated: '', daysInYard: 3, holds: '-', gateOutDate: out ? '2026-11-20' : undefined }) as any;
    expect([statusMatches(c(true), 'Gate Out'), statusMatches(c(false), 'Gate Out')]).toEqual([true, false]);
  });

  it('every filter pages on the server: one GET /containers/records page, rows shown as sent', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const s = TestBed.inject(InventoryService);
    const http = TestBed.inject(HttpTestingController);
    const rows = [
      { containerNo: 'A1', yardStatus: 'In Yard', gateInAt: '2026-11-26T00:00:00Z', gateOutAt: null, daysInYard: 2 },
      { containerNo: 'B2', yardStatus: 'Overstay', gateInAt: '2026-10-14T00:00:00Z', gateOutAt: null, daysInYard: 43 },
      { containerNo: 'C3', yardStatus: 'Gate Out', gateInAt: '2026-10-15T00:00:00Z', gateOutAt: '2026-10-15T01:00:00Z', daysInYard: 0 },
    ];
    // Status: In Yard as is, Gate Out as the API's Gate-Out, Overstay = In Yard for more than 7 days.
    for (const [status, sent, dwellMin] of [['Overstay', 'In Yard', '8'], ['Gate Out', 'Gate-Out', null], ['In Yard', 'In Yard', null]] as const) {
      s.setQuick('status', status);
      s.loadPage();
      const req = http.expectOne((r) => r.url.endsWith('/inventory/containers/records') && r.params.get('pageSize') === '10');
      expect([req.request.params.get('status'), req.request.params.get('dwellMin')]).toEqual([sent, dwellMin]);
      expect(req.request.params.get('includeNullYardLocation')).toBe('true'); // plain list: every record
      req.flush({ items: rows, totalCount: 3 });
      expect(s.paginatedContainers().map((c) => c.containerNo)).toEqual(['A1', 'B2', 'C3']); // as the server sent them
      expect(s.listTotal()).toBe(3);
    }
    // Quick filters, KPI card, location and dwell go in the same request (with the default newest-first sort); nothing
    // loads every container. (A column-header sort loads every matching row instead: table-sort.util.spec.)
    s.setQuick('status', 'All');
    s.setQuick('type', 'Reefer');
    s.selectKpiCard('Import');
    s.locationFilter.set('Gate Out');
    s.dwellFilter.set('4-7');
    s.loadPage();
    const p = http.expectOne((r) => r.url.endsWith('/inventory/containers/records')).request.params;
    expect(['type', 'byCargo', 'location', 'dwell', 'sort'].map((k) => p.get(k))).toEqual(['Reefer', 'Import', 'Gate Out', '4-7', 'date_desc']);
    http.expectNone((r) => r.url.endsWith('/inventory/containers'));
  });
});
