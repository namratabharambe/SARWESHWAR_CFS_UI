import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { GateEventService } from 'shared/services/gate-event.service';
import { REPORTS_ROUTES } from '../reports.routes';
import { builtCount, CATALOG_DOMAINS } from '../reports-demo.data';

const setup = () => {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
};

/** Every report screen must render from the demo/empty-API state without throwing. */
describe('report screens', () => {
  it('counts only built reports (Yard Operations has 4)', () => {
    expect(builtCount(CATALOG_DOMAINS.find((d) => d.id === 'yard')!)).toBe(4);
    expect(CATALOG_DOMAINS.some((d) => d.id === 'billing')).toBe(false); // Customer & Billing removed
  });

  const leaves = REPORTS_ROUTES.flatMap((r) => (r.children ? r.children.filter((c) => c.loadComponent).map((c) => ({ name: `${r.path}/${c.path}`, load: c.loadComponent! })) : r.loadComponent && r.path !== undefined ? [{ name: r.path || 'catalog', load: r.loadComponent }] : []));

  for (const { name, load } of leaves) {
    it(`renders /reports/${name}`, async () => {
      setup();
      const Cmp = (await load()) as any;
      const fixture = TestBed.createComponent(Cmp);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelectorAll('.rp-page, .reports-page').length).toBeGreaterThan(0);
    });
  }

  it('exports a CSV with KPI and table sections from a report page', async () => {
    setup();
    const { ExecutiveComponent } = await import('./executive.component');
    const fixture = TestBed.createComponent(ExecutiveComponent);
    fixture.detectChanges();
    let blob: Blob | undefined;
    URL.createObjectURL = (b: Blob | MediaSource) => ((blob = b as Blob), 'blob:x');
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = () => undefined;
    fixture.componentInstance.export();
    const text = await blob!.text();
    expect(text).toContain('"KPIs"');
    expect(text).toContain('"Container Movement Trend (per day)"');
    expect(text).toContain('"Yard Inventory"');
  });

  it('defaults Executive KPI Dashboard filter to Last 24 Hours, reloads data when filter changes, and offers CSV & Excel export', async () => {
    setup();
    const httpMock = TestBed.inject(HttpTestingController);
    const { ExecutiveComponent } = await import('./executive.component');
    const { presetRange } = await import('shared/components/molecules/date-picker/date-range-preset-picker.component');
    const fixture = TestBed.createComponent(ExecutiveComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.data.range().label).toBe('Last 24 Hours');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Last 24 Hours');

    const countsReq = httpMock.expectOne(
      (r) =>
        r.url === `${GateEventService.getResolvedGateBaseUrl()}/gate/counts` &&
        r.method === 'GET' &&
        r.params.has('from') &&
        r.params.has('to'),
    );
    countsReq.flush({
      totalCount: 320,
      totalGateIn: 185,
      totalGateOut: 135,
      InYard: 50,
      avgDwellTime: '1.8 days',
      activeAlert: 7,
    });

    const visitsReq = httpMock.expectOne(
      (r) =>
        r.url === `${GateEventService.getResolvedGateBaseUrl()}/gate/visits` &&
        r.params.has('eventFrom') &&
        r.params.has('eventTo') &&
        r.params.get('pageSize') !== '1' &&
        !r.params.has('from'),
    );
    visitsReq.flush({ page: 1, pageSize: 200, totalCount: 0, totalPages: 0, items: [] });
    // Last 24 Hours: Gate In / Out are the last 24 hours' gate events (the Dashboard / Gate Events count: eventType, 1 row).
    const counts24 = httpMock.match((r) => r.url.endsWith('/gate/visits') && r.params.get('pageSize') === '1');
    expect(counts24.map((r) => r.request.params.get('eventType')).sort()).toEqual(['GATE_IN', 'GATE_OUT']);
    counts24.forEach((r) => r.flush({ items: [], totalCount: r.request.params.get('eventType') === 'GATE_IN' ? 171 : 187 }));

    const invCountsReq = httpMock.expectOne(
      (r) => r.url.endsWith('/inventory/counts') && r.method === 'GET',
    );
    invCountsReq.flush({
      totalContainers: 365,
      byCargo: {
        import: 180,
        export: 110,
        empty: 75,
      },
    });

    const dwellSummaryReq = httpMock.expectOne(
      (r) => r.url.includes('/inventory/dwell/summary') && r.method === 'GET',
    );
    dwellSummaryReq.flush({
      tiers: [10, 12, 8, 10, 10],
      inYard: 50,
      avgDwellDays: 5.9,
    });

    const yardSummaryReq = httpMock.expectOne(
      (r) => r.url.endsWith('/yard/summary') && r.method === 'GET',
    );
    yardSummaryReq.flush({
      totalBlocks: 4,
      totalSlots: 1000,
      occupied: 720,
      available: 280,
      occupiedPercentage: 72,
      availablePercentage: 28,
    });
    fixture.detectChanges();

    expect(fixture.componentInstance.inventory()).toMatchObject({
      live: true,
      total: 365,
      slices: [
        { label: 'Import', value: 180 },
        { label: 'Export', value: 110 },
        { label: 'Empty', value: 75 },
      ],
    });
    expect(fixture.componentInstance.yardOccupancy()).toMatchObject({
      live: true,
      center: '72%',
      caption: '720 / 1,000 slots',
      footer: '280 available · 4 blocks',
    });
    expect(el.textContent).toContain('365');
    expect(el.textContent).toContain('72%');
    expect(el.textContent).toContain('720 / 1,000 slots');
    expect(el.textContent).not.toContain('Transhipment');
    expect(el.textContent).not.toContain('On Hold');
    const occupancyCard = Array.from(el.querySelectorAll('.rp-card')).find((c) => c.textContent?.includes('Yard Occupancy'));
    expect(occupancyCard?.querySelector('.rp-demo')).toBeNull();

    const kpis = fixture.componentInstance.kpis();
    expect(kpis.find((k) => k.label === 'Total Containers')?.value).toBe('320');
    expect(kpis.find((k) => k.label === 'Gate In')?.value).toBe('171');
    expect(kpis.find((k) => k.label === 'Gate Out')?.value).toBe('187');
    expect(kpis.find((k) => k.label === 'Gate On-Site')?.value).toBe('50');
    expect(kpis.find((k) => k.label === 'Avg Dwell Time')).toMatchObject({ value: '5.9', unit: 'days' });
    expect(kpis.find((k) => k.label === 'Active Alerts')?.value).toBe('7');

    // Changing date range filter reloads counts and visits with new range params
    fixture.componentInstance.data.range.set(presetRange('Last 7 Days'));
    fixture.detectChanges();

    const countsReq7 = httpMock.expectOne(
      (r) => r.url === `${GateEventService.getResolvedGateBaseUrl()}/gate/counts` && r.params.has('from') && r.params.has('to'),
    );
    countsReq7.flush({
      totalCount: 610,
      totalGateIn: 350,
      totalGateOut: 260,
      InYard: 90,
      avgDwellTime: '2.1 days',
      activeAlert: 12,
    });

    const nowIso = new Date().toISOString();
    const visitsReq7 = httpMock.expectOne(
      (r) => r.url === `${GateEventService.getResolvedGateBaseUrl()}/gate/visits` && r.params.has('eventFrom') && r.params.has('eventTo') && r.params.get('pageSize') !== '1',
    );
    visitsReq7.flush({
      page: 1,
      pageSize: 200,
      totalCount: 1,
      totalPages: 1,
      items: [
        {
          visitId: 'V-EXEC-1',
          containerNumber: 'MSCU1112223',
          status: 'IN_YARD',
          createdAt: nowIso,
          events: [{ eventType: 'GATE_IN', capturedAt: nowIso }],
        },
      ],
    });
    // (Last 7 Days is not the last 24 hours: the 24 h count asked again is not used)
    httpMock.match((r) => r.url.endsWith('/gate/visits') && r.params.get('pageSize') === '1').forEach((r) => r.flush({ items: [], totalCount: 5 }));
    fixture.detectChanges();

    const updatedKpis = fixture.componentInstance.kpis();
    expect(updatedKpis.find((k) => k.label === 'Total Containers')?.value).toBe('610');
    expect(updatedKpis.find((k) => k.label === 'Gate In')?.value).toBe('1');
    expect(fixture.componentInstance.data.hasGateData()).toBe(true);

    // Export dropdown shows CSV and Excel options
    const exportBtn = el.querySelector('.rp-filters .rp-btn.accent') as HTMLButtonElement;
    exportBtn.click();
    fixture.detectChanges();
    const menu = el.querySelector('.rp-export-menu') as HTMLElement;
    expect(menu).toBeTruthy();
    expect(menu.textContent).toContain('CSV');
    expect(menu.textContent).toContain('Excel');

    // Exporting Excel produces application/vnd.ms-excel blob
    let blob: Blob | undefined;
    URL.createObjectURL = (b: Blob | MediaSource) => ((blob = b as Blob), 'blob:x');
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = () => undefined;
    fixture.componentInstance.export('excel');
    expect(blob!.type).toContain('application/vnd.ms-excel');
    const xlsText = await blob!.text();
    expect(xlsText).toContain('Executive KPI Dashboard');
    expect(xlsText).toContain('610');

    httpMock.verify();
  });

  it('DwellAgingComponent calls dwell/summary and paginated inventory/containers without visits, heatmap, or lookups calls', async () => {
    setup();
    const httpMock = TestBed.inject(HttpTestingController);
    const { DwellAgingComponent } = await import('./dwell-aging.component');
    const fixture = TestBed.createComponent(DwellAgingComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';
    expect(text).toContain('Container No');
    expect(text).toContain('Gate In');
    expect(text).toContain('Dwell (Days)');
    expect(text).toContain('Yard Location');
    expect(text).toContain('Status');
    expect(text).toContain('Customer');
    expect(text).not.toContain('All Containers');
    expect(text).not.toContain('All Equipment');
    expect(CATALOG_DOMAINS.find((d) => d.id === 'containers')?.reports.map((r) => r.tab)).toEqual(['Dwell Time & Aging']);
    expect(el.querySelector('app-date-range-preset-picker')).toBeNull();

    httpMock.expectNone((r) => r.url.includes('/gate/visits'));
    httpMock.expectNone((r) => r.url.includes('/dwell/heatmap'));
    httpMock.expectNone((r) => r.url.includes('/lookups'));
    httpMock.expectNone((r) => r.url.includes('/dwell/aging'));
    httpMock.expectNone((r) => r.url.endsWith('/inventory/summary'));

    const summaryReq = httpMock.expectOne((r) => r.url.includes('/inventory/dwell/summary'));
    summaryReq.flush({ tiers: [10, 5, 3, 4, 2], avgDwellDays: 8.6 });

    const nowIso = new Date().toISOString();
    const oldGateIn = '2026-10-01T10:00:00.000Z';
    const oldGateOut = '2026-10-18T10:00:00.000Z';

    const page1Req = httpMock.expectOne(
      (r) => r.url.endsWith('/inventory/containers') && r.params.get('page') === '1' && r.params.get('pageSize') === '10',
    );
    page1Req.flush({
      total: 25,
      items: [
        {
          id: 'c1',
          containerNo: 'MSCU9998887',
          daysInYard: 24,
          yardSlot: { block: 'A', row: '2', bay: '04', tier: '1' },
          gateInAt: '2026-11-02T09:15:00.000Z',
          status: 'In Yard',
          customerName: 'Acme Imports',
          cha: 'Global CHA',
        },
      ],
    });
    fixture.detectChanges();

    // Top date preset picker, KPI cards, Alert Dwell Time, Inventory by Type, and Dwell Time are removed; Container Aging Buckets renders
    expect(el.querySelector('rp-kpis')).toBeNull();
    expect(el.textContent).not.toContain('Alert Dwell Time');
    expect(el.textContent).not.toContain('Inventory by Type');
    expect(el.textContent).not.toContain('Dwell monitoring');
    expect(el.textContent).toContain('Container Aging Buckets');
    expect(el.textContent).toContain('Total Containers');
    expect(el.textContent).toContain('Containers by Dwell Days'); // the bar chart card
    expect(fixture.componentInstance.buckets().data).toEqual([10, 5, 3, 4, 2]);
    expect(fixture.componentInstance.buckets().total).toBe(24);
    expect(fixture.componentInstance.top()[0]).toMatchObject({
      containerNo: 'MSCU9998887',
      daysInYard: 24,
      block: 'A',
      row: '2',
      bay: '04',
      tier: '1',
      customerName: 'Acme Imports',
      cha: 'Global CHA',
    });
    expect(el.textContent).toContain('02 Nov 2026');
    expect(el.textContent).toContain('A-2-04-1');
    expect(el.textContent).toContain('Overstay'); // 24 days in the yard: more than 7 days is Overstay
    expect(el.textContent).toContain('Acme Imports / Global CHA');
    expect(fixture.componentInstance.totalItems()).toBe(25);
    expect(el.querySelector('app-pagination')).toBeTruthy();

    // Export dropdown sits inside Container Inventory table toolbar (not in .rp-head) and exposes Current Data / All Data + CSV / Excel
    expect(el.querySelector('.rp-filters .rp-btn.accent')).toBeNull();
    const exportBtn = el.querySelector('.rp-card .btn-export-main') as HTMLButtonElement;
    expect(exportBtn).toBeTruthy();
    exportBtn.click();
    fixture.detectChanges();
    const exportMenu = el.querySelector('.rp-card .rp-export-menu') as HTMLElement;
    expect(exportMenu).toBeTruthy();
    expect(exportMenu.textContent).toContain('Current Data');
    expect(exportMenu.textContent).toContain('All Data');
    expect(exportMenu.textContent).toContain('CSV');
    expect(exportMenu.textContent).toContain('Excel');

    let blob: Blob | undefined;
    URL.createObjectURL = (b: Blob | MediaSource) => ((blob = b as Blob), 'blob:x');
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = () => undefined;

    fixture.componentInstance.export('csv', 'current');
    expect(blob!.type).toContain('text/csv');
    const csvCurrent = await blob!.text();
    expect(csvCurrent).toContain('MSCU9998887');
    expect(csvCurrent).toContain('A-2-04-1');
    expect(csvCurrent).toContain('Acme Imports / Global CHA');
    expect(csvCurrent).not.toContain('MAEU1112223');

    fixture.componentInstance.export('excel', 'all');
    const allExportReq = httpMock.expectOne(
      (r) =>
        r.url.endsWith('/inventory/containers') &&
        r.params.get('page') === '1' &&
        r.params.get('pageSize') === '200' &&
        !r.params.has('gateInFrom'),
    );
    allExportReq.flush({
      total: 3,
      items: [
        { id: 's1', containerNo: 'MSCU9998887', daysInYard: 24, yardSlot: { block: 'A', row: '2', bay: '04', tier: '1' }, status: 'In Yard', gateInAt: nowIso, customerName: 'Acme Imports', cha: 'Global CHA' },
        { id: 's2', containerNo: 'MAEU1112223', daysInYard: 5, yardSlot: { block: 'B', row: '1', bay: '02' }, status: 'In Yard', gateInAt: '2026-11-10T10:00:00.000Z', customerName: 'Beta Freight' },
        { id: 's3', containerNo: 'HLXU7776665', daysInYard: 35, status: 'Gate Out', gateInAt: oldGateIn, gateOutAt: oldGateOut, customerName: 'Gamma Shipping' },
      ],
    });
    expect(blob!.type).toContain('application/vnd.ms-excel');
    const xlsText = await blob!.text();
    expect(xlsText).toContain('Dwell Time &amp; Aging Analysis');
    expect(xlsText).toContain('MSCU9998887');
    expect(xlsText).toContain('MAEU1112223');
    expect(xlsText).toContain('HLXU7776665');

    fixture.componentInstance.setPage(2);
    const page2Req = httpMock.expectOne(
      (r) => r.url.endsWith('/inventory/containers') && r.params.get('page') === '2' && r.params.get('pageSize') === '10',
    );
    page2Req.flush({
      total: 25,
      items: [
        { id: 'c2', containerNo: 'MAEU1112223', dwellDays: 5, yardSlot: { block: 'B', row: '01', bay: '02' }, status: 'In Yard', customerName: 'MAERSK' },
      ],
    });
    fixture.detectChanges();
    expect(fixture.componentInstance.top()[0]).toMatchObject({ containerNo: 'MAEU1112223', daysInYard: 5, customerName: 'MAERSK' });

    fixture.componentInstance.setPageSize(25);
    const resizeReq = httpMock.expectOne(
      (r) => r.url.endsWith('/inventory/containers') && r.params.get('page') === '1' && r.params.get('pageSize') === '25',
    );
    resizeReq.flush({ total: 25, items: [] });

    // Collapsible filter panel includes Date & Date range and filters table rows accurately
    const filterBtn = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes('Filters')) as HTMLButtonElement;
    expect(filterBtn).toBeTruthy();
    filterBtn.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Dwell (Days)');
    expect(el.textContent).toContain('Yard Location');
    expect(el.textContent).toContain('Customer');
    expect(el.textContent).toContain('Date');
    expect(el.textContent).toContain('Date range');

    fixture.componentInstance.setDraft('date', '2026-11-10');
    expect(fixture.componentInstance.draft().rangeFrom).toBe('');
    fixture.componentInstance.applyDraft();
    fixture.detectChanges();
    expect(fixture.componentInstance.activeFilterCount()).toBe(1);
    expect(fixture.componentInstance.top().map((r) => r.containerNo)).toEqual(['MAEU1112223']);

    fixture.componentInstance.setDraft('rangeFrom', '2026-10-01');
    fixture.componentInstance.setDraft('rangeTo', '2026-10-05');
    expect(fixture.componentInstance.draft().date).toBe('');
    fixture.componentInstance.applyDraft();
    fixture.detectChanges();
    expect(fixture.componentInstance.top().map((r) => r.containerNo)).toEqual(['HLXU7776665']);

    // Clear resets back to unfiltered server-paged mode
    fixture.componentInstance.clearFilters();
    const resetReq = httpMock.expectOne(
      (r) => r.url.endsWith('/inventory/containers') && r.params.get('page') === '1' && r.params.get('pageSize') === '25',
    );
    resetReq.flush({ total: 25, items: [] });
    expect(fixture.componentInstance.activeFilterCount()).toBe(0);

    httpMock.verify();
  });
});
