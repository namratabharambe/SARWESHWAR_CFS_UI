import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { advancedIsEmpty, EMPTY_ADVANCED, hasHold, matchesAdvanced, statusOf } from 'shared/types/inventory/inventory-view';
import { demoContainers } from 'shared/types/inventory/inventory-demo';
import { InventoryStoreService } from '../inventory-store.service';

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
    const store = TestBed.inject(InventoryStoreService);
    const c = store.find('GESU1234567')!;
    expect(store.activeHolds(c).length).toBe(2);
    expect(store.canMove(c)).toBe(false);
    expect(store.dialog()?.kind).toBe('moveRestriction');
    store.close();
    store.holdsFor(c).forEach((h) => store.releaseHold(c, h.ref));
    expect(store.canMove(c)).toBe(true);
  });

  it('creating a hold updates the list Hold column', () => {
    setup();
    const store = TestBed.inject(InventoryStoreService);
    const c = store.find('TCLU9876543')!;
    expect(hasHold(c)).toBe(false);
    store.createHold(c, 'Finance Hold', 'Unpaid dues', '');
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
    const byId = http.expectOne((r) => r.url.endsWith('/gate/visits/VISIT-1'));
    expect(byId.request.headers.has('X-Client-Id')).toBe(true);
    byId.flush({ visitId: 'VISIT-1', events: [{ eventType: 'GATE_IN', images: [{ id: 'a', imageType: 'FRONT', imageUrl: 'https://blob/a.jpg' }, { id: 'b', imageType: 'REAR', imageUrl: 'https://blob/b.jpg' }] }] });
    fixture.detectChanges();
    expect(Array.from(el.querySelectorAll('img')).map((i) => i.getAttribute('src'))).toContain('https://blob/a.jpg');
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
    expect(s.serverPaged()).toBe(false); // a dwell range is applied to the whole list
    s.dwellFilter.set('');
    expect(s.filteredContainers().length).toBe(all);
  });
});

describe('Dwell Monitoring: Containers In Yard list', () => {
  it('asks GET /inventory/containers?page=1&pageSize=10 and lists container, ISO, dwell, size, status, gate in (gated-out hidden)', async () => {
    setup();
    const { DwellMonitoringComponent } = await import('./dwell-monitoring.component');
    const f = TestBed.createComponent(DwellMonitoringComponent);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const req = http.expectOne((r) => r.url.endsWith('/inventory/containers') && r.params.get('page') === '1' && r.params.get('pageSize') === '10' && !r.params.has('search'));
    expect(req.request.params.has('location')).toBe(false); // no in-yard filter on the API yet
    expect([req.request.params.get('page'), req.request.params.get('pageSize')]).toEqual(['1', '10']);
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
    expect(text).not.toContain('OWIJ7359930'); // gated out: not in the yard
    expect(text).toContain('of 57 containers');
    // No gate visits are loaded for this page (that was every page, 200 at a time).
    expect(http.match((r) => r.url.includes('/gate/visits')).length).toBe(0);
  });
});

describe('Dwell Monitoring list: search, Dwell (Days) and Status', () => {
  const row = (no: string, days: number, out = false) => ({ containerNo: no, isoCode: '22G1', sizeType: '20', yardStatus: out ? 'Gate Out' : 'In Yard', gateInAt: '2026-11-01T00:00:00Z', gateOutAt: out ? '2026-11-02T00:00:00Z' : null, daysInYard: days });
  const ALL = [row('D2', 2), row('D5', 5), row('D10', 10), row('D20', 20), row('D20OUT', 20, true), row('D40', 40)];

  it('Dwell 15-30 / > 30 and Overstay are applied to the days in yard of the whole list (every page), 10 per page', async () => {
    setup();
    const { DwellMonitoringComponent } = await import('./dwell-monitoring.component');
    const f = TestBed.createComponent(DwellMonitoringComponent);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.match((r) => r.params.get('pageSize') === '10').forEach((r) => r.flush({ items: [], total: 0 }));
    const c = f.componentInstance;

    c.setDwell('15-30');
    f.detectChanges();
    http.expectOne((r) => r.url.endsWith('/inventory/containers') && r.params.get('pageSize') === '200').flush({ items: ALL, total: ALL.length });
    expect(c.rows().map((x) => x.no)).toEqual(['D20']); // the gated-out stay is left out
    expect(c.total()).toBe(1);

    c.setDwell('> 30');
    f.detectChanges();
    expect(c.rows().map((x) => x.no)).toEqual(['D40']); // the whole list is cached: no new call

    c.setDwell('');
    c.setStatus('Overstay');
    f.detectChanges();
    expect(c.rows().map((x) => x.no)).toEqual(['D10', 'D20', 'D40']);
  });

  it('search goes to the API', async () => {
    vi.useFakeTimers();
    setup();
    const { DwellMonitoringComponent } = await import('./dwell-monitoring.component');
    const f = TestBed.createComponent(DwellMonitoringComponent);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.match((r) => r.params.get('pageSize') === '10').forEach((r) => r.flush({ items: [], total: 0 }));
    f.componentInstance.onSearch('TRHU');
    vi.advanceTimersByTime(300);
    f.detectChanges();
    expect(http.expectOne((r) => r.params.get('pageSize') === '10').request.params.get('search')).toBe('TRHU');
    vi.useRealTimers();
  });
});

describe('Inventory filter: Status options', () => {
  it('Gate Out keeps only gated-out containers', async () => {
    const { statusMatches } = await import('shared/types/inventory/inventory-view');
    const c = (out: boolean) => ({ id: 'x', containerNo: 'X', sizeType: '40', line: '-', fullEmpty: 'Full', cargoType: 'Import', currentLocation: out ? 'Gate Out' : 'In Yard', block: '-', row: '-', bay: '-', tier: '-', yardStatus: out ? 'Gate Out' : 'In Yard', lastAction: '', lastUpdated: '', daysInYard: 3, holds: '-', gateOutDate: out ? '2026-11-20' : undefined }) as any;
    expect([statusMatches(c(true), 'Gate Out'), statusMatches(c(false), 'Gate Out')]).toEqual([true, false]);
  });
});
