import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { ReportsComponent } from './reports.component';
import { GateEventService } from 'shared/services/gate-event.service';
import { ReportService } from 'shared/services/report.service';
import { GateOperationsReportRow } from 'shared/types/report/report.interface';

const MOCK_ROWS: GateOperationsReportRow[] = [
  {
    id: 'row-in-1',
    visitNo: 'VST-2026-0001',
    timestamp: '25 Nov 2026 09:00 AM',
    gateLane: 'GATE-01 (Inbound)',
    direction: 'IN',
    truckNo: 'MH04AB1234',
    driverName: 'Rajesh Kumar',
    containerNo: 'MSCU1234567',
    isoType: "40' HC",
    shippingLine: 'MSC',
    ocrStatus: 'Auto-Matched',
    turnaroundMinutes: 12,
    weighbridgeKg: 24000,
    status: 'Completed',
    dwellTime: '1h 10m',
    isNonErp: false,
  },
  {
    id: 'row-out-1',
    visitNo: 'VST-2026-0002',
    timestamp: '25 Nov 2026 11:30 AM',
    gateLane: 'GATE-02 (Outbound)',
    direction: 'OUT',
    truckNo: 'MH04CD5678',
    driverName: 'Suresh Patil',
    containerNo: 'TRHU9876543',
    isoType: "20' Standard",
    shippingLine: 'TRH',
    ocrStatus: 'Manual Verified',
    turnaroundMinutes: 18,
    weighbridgeKg: 19500,
    status: 'Gate Passed',
    dwellTime: '2h 05m',
    isNonErp: false,
  },
];

describe('ReportsComponent', () => {
  let component: ReportsComponent;
  let fixture: ComponentFixture<ReportsComponent>;
  let reportService: ReportService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReportsComponent],
      providers: [provideRouter([]), ReportService],
    }).compileComponents();

    fixture = TestBed.createComponent(ReportsComponent);
    component = fixture.componentInstance;
    reportService = TestBed.inject(ReportService);
    fixture.detectChanges();
  });

  it('should create ReportsComponent', () => {
    expect(component).toBeTruthy();
  });

  it('should not render the Gate Operation category pill button', () => {
    const el = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(el.querySelectorAll('button')).map((b) => b.textContent?.trim() ?? '');
    expect(buttons.some((text) => text.includes('Gate Operation'))).toBe(false);
  });

  it('should switch report categories', () => {
    component.setCategory('yard-occupancy');
    expect(reportService.selectedCategory()).toBe('yard-occupancy');
  });

  it('should calculate active KPIs dynamically', () => {
    const kpi = reportService.activeKpis();
    expect(kpi.metric1Label).toBeTruthy();
    expect(kpi.metric1Value).toBeDefined();
  });

  it('should open Export dropdown with All, GateIn, Gateout and CSV, Excel options', () => {
    const el = fixture.nativeElement as HTMLElement;
    const exportBtn = el.querySelector('.btn-export-main') as HTMLButtonElement;
    exportBtn.click();
    fixture.detectChanges();

    const menu = el.querySelector('.export-dropdown-menu') as HTMLElement;
    expect(menu).toBeTruthy();
    expect(menu.textContent).toContain('All');
    expect(menu.textContent).toContain('GateIn');
    expect(menu.textContent).toContain('Gateout');
    expect(menu.textContent).toContain('CSV');
    expect(menu.textContent).toContain('Excel');
  });

  it('should export All, GateIn, and Gateout rows as CSV according to selected option', async () => {
    reportService.gateOperationsData.set(MOCK_ROWS);
    let capturedBlob: Blob | undefined;
    let capturedFilename = '';
    URL.createObjectURL = (b: Blob | MediaSource) => {
      capturedBlob = b as Blob;
      return 'blob:test';
    };
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = function () {
      capturedFilename = this.getAttribute('download') ?? '';
    };

    component.setExportFormat('csv');
    component.setExportScope('ALL');
    component.exportData();
    const allCsv = await capturedBlob!.text();
    expect(capturedFilename).toContain('gate-operations-all-');
    expect(capturedFilename.endsWith('.csv')).toBe(true);
    expect(allCsv).toContain('MSCU1234567');
    expect(allCsv).toContain('TRHU9876543');

    component.setExportScope('GATE_IN');
    component.exportData();
    const inCsv = await capturedBlob!.text();
    expect(capturedFilename).toContain('gate-operations-gatein-');
    expect(inCsv).toContain('MSCU1234567');
    expect(inCsv).not.toContain('TRHU9876543');

    component.setExportScope('GATE_OUT');
    component.exportData();
    const outCsv = await capturedBlob!.text();
    expect(capturedFilename).toContain('gate-operations-gateout-');
    expect(outCsv).not.toContain('MSCU1234567');
    expect(outCsv).toContain('TRHU9876543');
  });

  it('should export All, GateIn, and Gateout rows as Excel according to selected format', async () => {
    reportService.gateOperationsData.set(MOCK_ROWS);
    let capturedBlob: Blob | undefined;
    let capturedFilename = '';
    URL.createObjectURL = (b: Blob | MediaSource) => {
      capturedBlob = b as Blob;
      return 'blob:test';
    };
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = function () {
      capturedFilename = this.getAttribute('download') ?? '';
    };

    component.setExportFormat('excel');
    component.setExportScope('GATE_IN');
    component.exportData();
    const inXls = await capturedBlob!.text();
    expect(capturedBlob!.type).toContain('application/vnd.ms-excel');
    expect(capturedFilename).toContain('gate-operations-gatein-');
    expect(capturedFilename.endsWith('.xls')).toBe(true);
    expect(inXls).toContain('MSCU1234567');
    expect(inXls).not.toContain('TRHU9876543');

    component.setExportScope('GATE_OUT');
    component.exportData();
    const outXls = await capturedBlob!.text();
    expect(capturedFilename).toContain('gate-operations-gateout-');
    expect(outXls).not.toContain('MSCU1234567');
    expect(outXls).toContain('TRHU9876543');

    component.setExportScope('ALL');
    component.exportData();
    const allXls = await capturedBlob!.text();
    expect(capturedFilename).toContain('gate-operations-all-');
    expect(allXls).toContain('MSCU1234567');
    expect(allXls).toContain('TRHU9876543');
  });
});

describe('ReportsComponent live /gate/visits API integration', () => {
  it('calls /gate/visits with page=1 and pageSize=10, maps fields, and supports server paging & KPI filtering', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ReportsComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });

    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ReportsComponent);
    const component = fixture.componentInstance;
    const reportService = TestBed.inject(ReportService);
    fixture.detectChanges();

    const countsReq = httpMock.expectOne(
      (r) => r.url === `${GateEventService.getResolvedGateBaseUrl()}/gate/counts` && r.method === 'GET',
    );
    countsReq.flush({ totalGateIn: 12, totalGateOut: 8, pendingReview: 1, InYard: 4, avgDwellTime: '1h 30m', activeAlert: 2 });

    const visitsReq = httpMock.expectOne(
      (r) =>
        r.url === `${GateEventService.getResolvedGateBaseUrl()}/gate/visits` &&
        r.params.get('page') === '1' &&
        r.params.get('pageSize') === '10',
    );
    visitsReq.flush({
      page: 1,
      pageSize: 10,
      totalCount: 2,
      totalPages: 1,
      items: [
        {
          visitId: 'visit-000101',
          visitNumber: 'VST-API-101',
          containerNumber: 'MSCU7654321',
          containerConfidence: 0.96,
          truckNumber: 'MH12XY9999',
          driverName: 'Amit Verma',
          status: 'DEPARTED',
          arrivedAt: '2026-11-25T08:00:00.000Z',
          departedAt: '2026-11-25T09:30:00.000Z',
          events: [
            { eventType: 'GATE_IN', capturedAt: '2026-11-25T08:00:00.000Z' },
            { eventType: 'GATE_OUT', capturedAt: '2026-11-25T09:30:00.000Z' },
          ],
        },
      ],
    });

    fixture.detectChanges();

    expect(component.gateOpKpis().gateIn).toBe(12);
    expect(component.gateOpKpis().gateOut).toBe(8);
    expect(component.gateOpKpis().exception).toBe(1);
    const kpiSectionText = (fixture.nativeElement as HTMLElement).querySelector('[aria-label="Gate Operation KPI Metrics"]')?.textContent ?? '';
    expect(kpiSectionText).toContain('12');
    expect(kpiSectionText).toContain('8');
    expect(reportService.gateOperationsData().length).toBe(2);
    expect(component.totalItems()).toBe(2);
    const rows = component.paginatedGateOps();
    expect(rows[0].visitNo).toBe('VST-API-101');
    expect(rows[0].direction).toBe('OUT');
    expect(rows[0].timestamp).toContain(',');
    expect(rows[0].dwellTime).toBe('1h 30m');
    expect(rows[0].ocrResult).toBe('MSCU7654321');
    expect(rows[0].ocrStatus).toBe('Auto-Matched');
    expect(rows[0].status).toBe('Active');
    expect(rows[1].direction).toBe('IN');
    expect(rows[1].status).toBe('Active');

    const tableText = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(tableText).not.toContain('Visit No');
    expect(tableText).not.toContain('Dwell Time');
    expect(tableText).not.toContain('OCR Status');
    expect(tableText).toContain('OCR Result');
    expect(tableText).not.toContain('VST-API-101');
    expect(tableText).not.toContain('1h 30m');
    expect(tableText).toContain('MSCU7654321');
    expect(tableText).toContain('MH12XY9999');
    expect(tableText).toContain('Amit Verma');

    // Page change triggers page=2&pageSize=10
    component.setPage(2);
    const page2Req = httpMock.expectOne(
      (r) =>
        r.url.endsWith('/gate/visits') &&
        r.params.get('page') === '2' &&
        r.params.get('pageSize') === '10',
    );
    page2Req.flush({ page: 2, pageSize: 10, totalCount: 2, totalPages: 1, items: [] });

    // Gate In KPI filter sends eventType=GATE_IN for the last 24 hours, resets to page=1, keeps only IN rows (as Gate Events)
    component.selectKpiFilter('GATE_IN');
    const gateInReq = httpMock.expectOne(
      (r) =>
        r.url.endsWith('/gate/visits') &&
        r.params.get('page') === '1' &&
        r.params.get('pageSize') === '10' &&
        r.params.get('eventType') === 'GATE_IN',
    );
    gateInReq.flush({
      page: 1,
      pageSize: 10,
      totalCount: 1,
      totalPages: 1,
      items: [
        {
          visitId: 'visit-in-only',
          containerNumber: 'MSCU1111111',
          status: 'DEPARTED',
          events: [
            { eventType: 'GATE_IN', capturedAt: new Date(Date.now() - 3_600_000).toISOString() }, // within the card's 24 hours
            { eventType: 'GATE_OUT', capturedAt: new Date(Date.now() - 1_800_000).toISOString() },
          ],
        },
      ],
    });
    expect(component.paginatedGateOps().map((r) => r.direction)).toEqual(['IN']);

    // Collapsible Gate Events style Filters panel: Cycle, Truck / Driver, Container No, OCR Result, Status, Date, Date range
    const el = fixture.nativeElement as HTMLElement;
    const filterBtn = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes('Filters')) as HTMLButtonElement;
    expect(filterBtn).toBeTruthy();
    filterBtn.click();
    fixture.detectChanges();
    const panelText = el.textContent ?? '';
    expect(panelText).toContain('Sort by');
    expect(panelText).toContain('Cycle');
    expect(panelText).toContain('Truck / Driver');
    expect(panelText).toContain('Container No');
    expect(panelText).toContain('OCR Result');
    expect(panelText).toContain('Status');
    expect(panelText).toContain('Date');
    expect(panelText).toContain('Date range');

    // Picking a single date sends that day as eventFrom / eventTo (event time, as Gate Events) and clears range
    component.setDraft('date', '2026-11-25');
    expect(component.draft().rangeFrom).toBe('');
    component.applyDraft();
    const dateFilteredReq = httpMock.expectOne(
      (r) =>
        r.url.endsWith('/gate/visits') &&
        r.params.get('page') === '1' &&
        r.params.get('pageSize') === '10' &&
        r.params.get('eventFrom') === new Date(2026, 10, 25).toISOString() &&
        r.params.get('eventTo') === new Date(2026, 10, 25, 23, 59, 59, 999).toISOString() &&
        !r.params.has('from'),
    );
    dateFilteredReq.flush({
      page: 1,
      pageSize: 10,
      totalCount: 1,
      totalPages: 1,
      items: [
        {
          visitId: 'visit-date-1',
          containerNumber: 'MSCU5555555',
          truckNumber: 'MH04ZZ1111',
          driverName: 'Ravi',
          status: 'IN_YARD',
          arrivedAt: '2026-11-25T10:00:00.000Z',
        },
      ],
    });
    expect(component.activeFilterCount()).toBe(1);
    expect(component.paginatedGateOps().map((r) => r.containerNo)).toEqual(['MSCU5555555']);

    // Column filters (truckDriver / containerNo / ocrResult / status) switch to loadAll so matches work across pages
    component.setDraft('rangeFrom', '2026-11-20');
    component.setDraft('rangeTo', '2026-11-26');
    expect(component.draft().date).toBe('');
    component.setDraft('truckDriver', 'MH04ZZ');
    component.setDraft('status', 'Pending');
    component.applyDraft();
    const allFilteredReq = httpMock.expectOne(
      (r) => r.url.endsWith('/gate/visits') && r.params.get('page') === '1' && r.params.get('pageSize') === '200',
    );
    allFilteredReq.flush({
      page: 1,
      pageSize: 200,
      totalCount: 2,
      totalPages: 1,
      items: [
        {
          visitId: 'visit-match',
          containerNumber: 'MSCU5555555',
          truckNumber: 'MH04ZZ1111',
          driverName: 'Ravi',
          status: 'HOLD',
          arrivedAt: '2026-11-25T10:00:00.000Z',
        },
        {
          visitId: 'visit-skip',
          containerNumber: 'TRHU9999999',
          truckNumber: 'MH01AA0001',
          driverName: 'Suresh',
          status: 'DEPARTED',
          arrivedAt: '2026-11-24T10:00:00.000Z',
        },
      ],
    });
    expect(component.paginatedGateOps().map((r) => r.containerNo)).toEqual(['MSCU5555555']);

    // Reset clears all panel filters and returns to server-paged mode
    component.resetFilters();
    const resetReq = httpMock.expectOne(
      (r) =>
        r.url.endsWith('/gate/visits') &&
        r.params.get('page') === '1' &&
        r.params.get('pageSize') === '10' &&
        !r.params.has('from'),
    );
    resetReq.flush({ page: 1, pageSize: 10, totalCount: 0, totalPages: 1, items: [] });
    expect(component.activeFilterCount()).toBe(0);

    // The Gate In / Out (24 Hrs) cards' own count requests (eventType, 1 row)
    httpMock.match((r) => r.url.endsWith('/gate/visits') && r.params.get('pageSize') === '1').forEach((r) => r.flush({ items: [], totalCount: 0 }));
    httpMock.verify();
  });
});
