import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from 'core/services/auth/auth.service';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { ReportService } from 'shared/services/report.service';
import { GateOperationsReportRow, ReportCategory } from 'shared/types/report/report.interface';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { DatePickerComponent } from 'shared/components/molecules/date-picker/date-picker.component';
import { DateRangePickerComponent } from 'shared/components/molecules/date-picker/date-range-picker.component';
import { DropdownComponent } from 'shared/components/molecules/dropdown/dropdown.component';
import { StatusBadgeComponent } from 'shared/components/atoms/status-badge/status-badge.component';
import { parseAnyDate } from 'shared/utility/date-filter.util';
import { TimeRangePickerComponent, filterWindow } from 'shared/components/molecules/date-picker/time-range-picker.component';

export type GateOperationKpiFilter = 'ALL' | 'GATE_IN' | 'GATE_OUT' | 'NON_ERP_GATE_IN' | 'NON_ERP_GATE_OUT' | 'EXCEPTION';
export type GateExportScope = 'ALL' | 'GATE_IN' | 'GATE_OUT';
export type GateExportFormat = 'csv' | 'excel';
export type GateOperationSort =
  | 'date-desc'
  | 'date-asc'
  | 'cycle'
  | 'truck-asc'
  | 'container-asc'
  | 'container-desc'
  | 'ocr-asc'
  | 'status';
export type GateCycleFilter = 'All' | 'IN' | 'OUT';
export type GateStatusFilter = 'All' | 'Active' | 'Pending';

export interface GateOperationDraftFilter {
  sort: GateOperationSort;
  cycle: GateCycleFilter;
  truckDriver: string;
  containerNo: string;
  ocrResult: string;
  status: GateStatusFilter;
  date: string;
  rangeFrom: string;
  rangeTo: string;
  /** Time range "HH:mm" ('' = none): From time on the first day, To time on the last (as Gate Events). */
  timeFrom: string;
  timeTo: string;
}

const DAY_MS = 86_400_000;

const DEFAULT_GATE_FILTER: GateOperationDraftFilter = {
  sort: 'date-desc',
  cycle: 'All',
  truckDriver: '',
  containerNo: '',
  ocrResult: '',
  status: 'All',
  date: '',
  rangeFrom: '',
  rangeTo: '',
  timeFrom: '',
  timeTo: '',
};

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    PaginationComponent,
    DatePickerComponent,
    DateRangePickerComponent,
    TimeRangePickerComponent,
    DropdownComponent,
    StatusBadgeComponent,
    TranslatePipe,
  ],
  templateUrl: './reports.component.html',
  styleUrls: ['./reports.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportsComponent implements OnInit, OnDestroy {
  public readonly reportService = inject(ReportService);
  private readonly authService = inject(AuthService, { optional: true });
  private readonly i18n = inject(LocalizationService);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private siteEffectInitialized = false;

  constructor() {
    if (this.authService) {
      effect(() => {
        this.authService?.selectedSiteId();
        this.authService?.selectedClientId();
        if (!this.siteEffectInitialized) {
          this.siteEffectInitialized = true;
          return;
        }
        this.currentPage.set(1);
        this.loadGateOperations();
      });
    }
  }

  public ngOnInit(): void {
    // Fresh 24-hour totals each time the page opens, as Gate Events loads them (not the ones from earlier in the session).
    this.reportService.refreshGateCounts();
    this.loadGateOperations();
  }

  public ngOnDestroy(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
  }

  // Active KPI Filter (like Tasks KPI Cards)
  public readonly selectedKpiFilter = signal<GateOperationKpiFilter>('ALL');

  // Search and Collapsible Table Filters matching Gate Events (table columns + Date / Date range)
  public readonly searchQuery = signal<string>('');
  public readonly appliedFilter = signal<GateOperationDraftFilter>({ ...DEFAULT_GATE_FILTER });
  public readonly draft = signal<GateOperationDraftFilter>({ ...DEFAULT_GATE_FILTER });
  public readonly showFilters = signal<boolean>(false);
  public readonly dateFilter = computed<string>(() => this.appliedFilter().date);

  public readonly sortOptions = computed<{ label: string; value: GateOperationSort }[]>(() => [
    { label: this.i18n.translate('REPORTS.SORT_DATE_NEW'), value: 'date-desc' },
    { label: this.i18n.translate('REPORTS.SORT_DATE_OLD'), value: 'date-asc' },
    { label: this.i18n.translate('TASKS.CYCLE'), value: 'cycle' },
    { label: this.i18n.translate('REPORTS.TRUCK_DRIVER'), value: 'truck-asc' },
    { label: this.i18n.translate('REPORTS.SORT_CONTAINER_AZ'), value: 'container-asc' },
    { label: this.i18n.translate('REPORTS.SORT_CONTAINER_ZA'), value: 'container-desc' },
    { label: this.i18n.translate('REPORTS.OCR_RESULT'), value: 'ocr-asc' },
    { label: this.i18n.translate('COMMON.STATUS'), value: 'status' },
  ]);

  public readonly cycleOptions = computed<{ label: string; value: GateCycleFilter }[]>(() => [
    { label: this.i18n.translate('REPORTS.ALL_CYCLES'), value: 'All' },
    { label: this.i18n.translate('REPORTS.GATE_IN'), value: 'IN' },
    { label: this.i18n.translate('REPORTS.GATE_OUT'), value: 'OUT' },
  ]);

  public readonly statusOptions = computed<{ label: string; value: GateStatusFilter }[]>(() => [
    { label: this.i18n.translate('ALERTS.OPT_ALL_STATUSES'), value: 'All' },
    { label: this.i18n.translate('COMMON.ACTIVE'), value: 'Active' },
    { label: this.i18n.translate('COMMON.PENDING'), value: 'Pending' },
  ]);

  public readonly activeFilterCount = computed<number>(() => {
    const f = this.appliedFilter();
    let count = 0;
    if (f.sort !== 'date-desc') count++;
    if (f.cycle !== 'All') count++;
    if (f.truckDriver.trim()) count++;
    if (f.containerNo.trim()) count++;
    if (f.ocrResult.trim()) count++;
    if (f.status !== 'All') count++;
    if (f.date.trim()) count++;
    if (f.rangeFrom.trim() || f.rangeTo.trim()) count++;
    if (f.timeFrom || f.timeTo) count++;
    return count;
  });

  public displayStatus(row: GateOperationsReportRow): string {
    if (row.status === 'Completed' || row.status === 'Gate Passed') return 'Active';
    if (row.status === 'Held') return 'Pending';
    return row.status;
  }

  // Row selection for selective export (matching inventory page)
  public readonly selectedIds = signal<Set<string>>(new Set());
  public readonly selectedCount = computed<number>(() => this.selectedIds().size);

  // Export dropdown state & selections
  public readonly showExportMenu = signal<boolean>(false);
  public readonly exportScope = signal<GateExportScope>('ALL');
  public readonly exportFormat = signal<GateExportFormat>('csv');

  public readonly exportScopeOptions: readonly { id: GateExportScope; label: string; slug: string }[] = [
    { id: 'ALL', label: 'All', slug: 'all' },
    { id: 'GATE_IN', label: 'GateIn', slug: 'gatein' },
    { id: 'GATE_OUT', label: 'Gateout', slug: 'gateout' },
  ];

  public readonly exportFormatOptions: readonly { id: GateExportFormat; label: string; icon: string }[] = [
    { id: 'csv', label: 'CSV', icon: 'description' },
    { id: 'excel', label: 'Excel', icon: 'table_view' },
  ];

  public readonly selectedExportScopeLabel = computed<string>(() => {
    return this.exportScopeOptions.find((o) => o.id === this.exportScope())?.label ?? 'All';
  });

  public readonly selectedExportFormatLabel = computed<string>(() => {
    return this.exportFormatOptions.find((f) => f.id === this.exportFormat())?.label ?? 'CSV';
  });

  // Pagination
  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);

  public readonly isAllSelected = computed<boolean>(() => {
    const current = this.paginatedGateOps();
    if (!current.length) return false;
    const selected = this.selectedIds();
    return current.every((r) => selected.has(r.id));
  });

  public toggleSelectAll(): void {
    const current = this.paginatedGateOps();
    const selected = new Set(this.selectedIds());
    if (this.isAllSelected()) {
      current.forEach((r) => selected.delete(r.id));
    } else {
      current.forEach((r) => selected.add(r.id));
    }
    this.selectedIds.set(selected);
  }

  public toggleSelect(id: string): void {
    const selected = new Set(this.selectedIds());
    if (selected.has(id)) {
      selected.delete(id);
    } else {
      selected.add(id);
    }
    this.selectedIds.set(selected);
  }

  public isSelected(id: string): boolean {
    return this.selectedIds().has(id);
  }

  // Client-side filters (search, column filters, custom sort, or exception/non-ERP KPI cards) load all pages before filtering
  public readonly needsAllRows = computed<boolean>(() => {
    const kpi = this.selectedKpiFilter();
    const f = this.appliedFilter();
    const cycleConflict =
      (kpi === 'GATE_IN' && f.cycle === 'OUT') || (kpi === 'GATE_OUT' && f.cycle === 'IN');
    return (
      Boolean(this.searchQuery().trim()) ||
      kpi === 'EXCEPTION' ||
      kpi === 'NON_ERP_GATE_IN' ||
      kpi === 'NON_ERP_GATE_OUT' ||
      f.sort !== 'date-desc' ||
      Boolean(f.truckDriver.trim()) ||
      Boolean(f.containerNo.trim()) ||
      Boolean(f.ocrResult.trim()) ||
      f.status !== 'All' ||
      cycleConflict
    );
  });

  /**
   * Gate In / Gate Out cards: the gate events of the last 24 hours, counted as on Gate Events' "(24 Hrs)" cards and the
   * Dashboard (GateEventService.last24hGateCounts). Until that answers, GET /gate/counts, else the loaded rows of 24 hours.
   */
  public readonly gateOpKpis = computed(() => {
    const rows = this.reportService.gateOperationsData();
    const counts = this.reportService.gateCounts();
    const since = Date.now() - DAY_MS;
    const last24 = (dir: 'IN' | 'OUT') => rows.filter((r) => r.direction === dir && !r.isNonErp && this.rowTimestampMs(r) >= since).length;

    const n24 = this.reportService.last24();
    const gateIn = n24?.gateIn ?? (typeof counts?.totalGateIn === 'number' ? counts.totalGateIn : last24('IN'));
    const gateOut = n24?.gateOut ?? (typeof counts?.totalGateOut === 'number' ? counts.totalGateOut : last24('OUT'));

    const nonErpGateIn = rows.filter((r) => r.direction === 'IN' && r.isNonErp).length;
    const nonErpGateOut = rows.filter((r) => r.direction === 'OUT' && r.isNonErp).length;

    const exceptionFromApi = counts?.pendingReview ?? counts?.inReviewCount ?? ((counts?.GateinReviewCount ?? 0) + (counts?.GateOutReviewCount ?? 0));
    const exception = typeof exceptionFromApi === 'number'
      ? exceptionFromApi
      : rows.filter((r) => r.ocrStatus === 'Exception' || r.status === 'Held' || r.status === 'Pending').length;

    return {
      gateIn,
      gateOut,
      nonErpGateIn,
      nonErpGateOut,
      exception,
    };
  });

  private rowTimestampMs(r: GateOperationsReportRow): number {
    const t = r.rawDate ? new Date(r.rawDate).getTime() : (parseAnyDate(r.timestamp)?.getTime() ?? 0);
    return Number.isFinite(t) ? t : 0;
  }

  private applyTableFiltersAndSort(source: GateOperationsReportRow[]): GateOperationsReportRow[] {
    const f = this.appliedFilter();
    const cycle = f.cycle;
    const truckQ = f.truckDriver.trim().toLowerCase();
    const containerQ = f.containerNo.replace(/\s+/g, '').toLowerCase();
    const ocrQ = f.ocrResult.replace(/\s+/g, '').toLowerCase();
    const st = f.status && f.status !== 'All' ? f.status : '';
    // Date / Date range / Time range as one window: the rows' event time must be in it (the API was asked the same).
    const { start: rangeStart, end: rangeEnd } = this.activeWindow();

    const out = source.filter((r) => {
      if (cycle !== 'All' && r.direction !== cycle) return false;
      if (
        truckQ &&
        !r.truckNo.toLowerCase().includes(truckQ) &&
        !r.driverName.toLowerCase().includes(truckQ)
      ) {
        return false;
      }
      if (containerQ && !r.containerNo.replace(/\s+/g, '').toLowerCase().includes(containerQ)) {
        return false;
      }
      if (ocrQ) {
        const ocrText = (r.ocrResult || r.containerNo).replace(/\s+/g, '').toLowerCase();
        const matchesDual = r.containers?.some((c) => c.containerNo.replace(/\s+/g, '').toLowerCase().includes(ocrQ));
        if (!ocrText.includes(ocrQ) && !matchesDual) return false;
      }
      if (st && this.displayStatus(r) !== st) return false;
      if (rangeStart !== undefined || rangeEnd !== undefined) {
        const t = this.rowTimestampMs(r);
        if ((rangeStart !== undefined && t < rangeStart) || (rangeEnd !== undefined && t > rangeEnd)) return false;
      }
      return true;
    });

    if (f.sort === 'date-desc') return out;
    const byDate = (a: GateOperationsReportRow, b: GateOperationsReportRow) => this.rowTimestampMs(b) - this.rowTimestampMs(a);
    const text = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    return [...out].sort((a, b) => {
      switch (f.sort) {
        case 'date-asc':
          return -byDate(a, b);
        case 'cycle':
          return text(a.direction, b.direction) || byDate(a, b);
        case 'truck-asc':
          return text(a.truckNo, b.truckNo) || text(a.driverName, b.driverName) || byDate(a, b);
        case 'container-asc':
          return text(a.containerNo, b.containerNo) || byDate(a, b);
        case 'container-desc':
          return text(b.containerNo, a.containerNo) || byDate(a, b);
        case 'ocr-asc':
          return text(a.ocrResult || a.containerNo, b.ocrResult || b.containerNo) || byDate(a, b);
        case 'status':
          return text(this.displayStatus(a), this.displayStatus(b)) || byDate(a, b);
        default:
          return byDate(a, b);
      }
    });
  }

  // Filtered rows applying search query, active KPI card filter, and Gate Operations table filters
  public readonly filteredGateOpsWithKpi = computed(() => {
    let rows = this.reportService.filteredGateRows();
    const kpi = this.selectedKpiFilter();
    if (kpi === 'GATE_IN') {
      rows = rows.filter((r) => r.direction === 'IN' && !r.isNonErp);
    } else if (kpi === 'GATE_OUT') {
      rows = rows.filter((r) => r.direction === 'OUT' && !r.isNonErp);
    } else if (kpi === 'NON_ERP_GATE_IN') {
      rows = rows.filter((r) => r.direction === 'IN' && r.isNonErp);
    } else if (kpi === 'NON_ERP_GATE_OUT') {
      rows = rows.filter((r) => r.direction === 'OUT' && r.isNonErp);
    } else if (kpi === 'EXCEPTION') {
      rows = rows.filter((r) => r.ocrStatus === 'Exception' || r.status === 'Held' || r.status === 'Pending');
    }

    return this.applyTableFiltersAndSort(rows);
  });

  public readonly paginatedGateOps = computed(() => {
    const list = this.filteredGateOpsWithKpi();
    if (this.reportService.gateVisitsTotal() !== null) {
      return list;
    }
    const start = (this.currentPage() - 1) * this.pageSize();
    return list.slice(start, start + this.pageSize());
  });

  public readonly totalItems = computed(() => {
    return this.reportService.gateVisitsTotal() ?? this.filteredGateOpsWithKpi().length;
  });

  // Single category button: Gate Operation
  public readonly categories: {
    id: ReportCategory;
    transKey: string;
    label: string;
    icon: string;
  }[] = [
      {
        id: 'gate-operations',
        transKey: 'REPORTS.GATE_OPERATIONS',
        label: 'Gate Operation',
        icon: 'sensor_occupied',
      },
    ];

  public readonly datePresets = [
    { value: 'today', label: 'Today' },
    { value: 'yesterday', label: 'Yesterday' },
    { value: 'last7days', label: 'Last 7 Days' },
    { value: 'last30days', label: 'Last 30 Days' },
    { value: 'monthToDate', label: 'Month to Date' },
  ] as const;

  public readonly selectedPresetLabel = computed(() => {
    const currentPreset = this.reportService.filter().preset;
    const found = this.datePresets.find((dp) => dp.value === currentPreset);
    return found ? found.label : 'Today';
  });

  /** The filter window in words for exports: "09 Dec 2026, 09:30 AM – 09 Dec 2026, 06:00 PM", or "All dates". */
  public windowLabel(): string {
    const { start, end } = filterWindow(this.appliedFilter());
    const f = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
    if (start === undefined && end === undefined) return this.i18n.translate('REPORTS.ALL_DATES');
    return `${start !== undefined ? f(start) : '…'} – ${end !== undefined ? f(end) : '…'}`;
  }

  /**
   * The window the table shows: the filters' date / date range / time range. With none picked, a clicked Gate In or Gate
   * Out card shows that card's last 24 hours (as on Gate Events).
   */
  private activeWindow(): { start?: number; end?: number } {
    const w = filterWindow(this.appliedFilter());
    const kpi = this.selectedKpiFilter();
    if (w.start === undefined && w.end === undefined && (kpi === 'GATE_IN' || kpi === 'GATE_OUT')) return { start: Date.now() - DAY_MS };
    return w;
  }

  /** The filter window as ISO for the API (eventFrom / eventTo): the date or date range, with the time range on it. */
  private getDateRangeBounds(): { from?: string; to?: string } {
    const { start, end } = this.activeWindow();
    return { from: start !== undefined ? new Date(start).toISOString() : undefined, to: end !== undefined ? new Date(end).toISOString() : undefined };
  }

  private getApiEventType(): string | undefined {
    const kpi = this.selectedKpiFilter();
    const cycle = this.appliedFilter().cycle;
    if (kpi === 'GATE_IN' && cycle !== 'OUT') return 'GATE_IN';
    if (kpi === 'GATE_OUT' && cycle !== 'IN') return 'GATE_OUT';
    if (kpi !== 'GATE_IN' && kpi !== 'GATE_OUT') {
      if (cycle === 'IN') return 'GATE_IN';
      if (cycle === 'OUT') return 'GATE_OUT';
    }
    return undefined;
  }

  public loadGateOperations(): void {
    const { from, to } = this.getDateRangeBounds();
    this.reportService.loadGateOperationsData({
      page: this.currentPage(),
      pageSize: this.pageSize(),
      from,
      to,
      eventType: this.getApiEventType(),
      loadAll: this.needsAllRows(),
    });
  }

  public setCategory(cat: ReportCategory): void {
    this.reportService.setCategory(cat);
    this.currentPage.set(1);
  }

  public selectKpiFilter(filter: GateOperationKpiFilter): void {
    if (this.selectedKpiFilter() === filter) {
      this.selectedKpiFilter.set('ALL');
    } else {
      this.selectedKpiFilter.set(filter);
    }
    this.currentPage.set(1);
    this.loadGateOperations();
  }

  public clearKpiFilter(): void {
    this.selectedKpiFilter.set('ALL');
    this.currentPage.set(1);
    this.loadGateOperations();
  }

  public setDatePreset(preset: (typeof this.datePresets)[number]['value']): void {
    this.reportService.setDatePreset(preset);
    this.currentPage.set(1);
  }

  public onSearchInput(value: string): void {
    this.searchQuery.set(value);
    this.reportService.setSearchQuery(value);
    this.currentPage.set(1);
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.searchTimer = setTimeout(() => {
      this.loadGateOperations();
    }, 300);
  }

  public onDateFilterChange(val: string): void {
    this.draft.update((d) => ({ ...d, date: val, ...(val ? { rangeFrom: '', rangeTo: '' } : {}) }));
    this.appliedFilter.update((f) => ({ ...f, date: val, ...(val ? { rangeFrom: '', rangeTo: '' } : {}) }));
    this.currentPage.set(1);
    this.loadGateOperations();
  }

  public toggleFilters(): void {
    if (!this.showFilters()) {
      this.draft.set({ ...this.appliedFilter() });
    }
    this.showFilters.update((v) => !v);
  }

  public setDraft<K extends keyof GateOperationDraftFilter>(key: K, value: GateOperationDraftFilter[K]): void {
    this.draft.update((d) => {
      const next = { ...d, [key]: value ?? DEFAULT_GATE_FILTER[key] };
      // Single date and date range are mutually exclusive: picking one clears the other.
      if (value && key === 'date') {
        next.rangeFrom = '';
        next.rangeTo = '';
      }
      if (value && (key === 'rangeFrom' || key === 'rangeTo')) {
        next.date = '';
      }
      return next;
    });
  }

  public applyDraft(): void {
    const d = this.draft();
    this.appliedFilter.set({
      sort: d.sort || 'date-desc',
      cycle: d.cycle || 'All',
      truckDriver: (d.truckDriver || '').trim(),
      containerNo: (d.containerNo || '').trim(),
      ocrResult: (d.ocrResult || '').trim(),
      status: d.status || 'All',
      date: (d.date || '').trim(),
      rangeFrom: (d.rangeFrom || '').trim(),
      rangeTo: (d.rangeTo || '').trim(),
      timeFrom: d.timeFrom || '',
      timeTo: d.timeTo || '',
    });
    this.currentPage.set(1);
    this.showFilters.set(false);
    this.loadGateOperations();
  }

  public resetFilters(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.searchQuery.set('');
    this.reportService.setSearchQuery('');
    this.draft.set({ ...DEFAULT_GATE_FILTER });
    this.appliedFilter.set({ ...DEFAULT_GATE_FILTER });
    this.currentPage.set(1);
    this.showFilters.set(false);
    this.loadGateOperations();
  }

  public setPage(page: number): void {
    this.currentPage.set(page);
    if (!this.needsAllRows()) {
      this.loadGateOperations();
    }
  }

  public setPageSize(size: number): void {
    this.pageSize.set(size);
    this.currentPage.set(1);
    if (!this.needsAllRows()) {
      this.loadGateOperations();
    }
  }

  @HostListener('document:click', ['$event'])
  public closeExportMenu(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (this.showExportMenu() && target && !target.closest('[data-export-menu]')) {
      this.showExportMenu.set(false);
    }
  }

  public toggleExportMenu(event: Event): void {
    event.stopPropagation();
    this.showExportMenu.update((open) => !open);
  }

  public setExportScope(scope: GateExportScope): void {
    this.exportScope.set(scope);
  }

  public setExportFormat(format: GateExportFormat): void {
    this.exportFormat.set(format);
  }

  /** Filters rows by search, date, optional selection, and export scope (All / GateIn / Gateout). */
  public getExportRows(
    scope: GateExportScope = this.exportScope(),
    sourceRows?: GateOperationsReportRow[],
  ): GateOperationsReportRow[] {
    let rows = sourceRows ?? this.reportService.filteredGateRows();

    if (sourceRows) {
      const q = this.searchQuery().toLowerCase().trim();
      if (q) {
        rows = rows.filter(
          (r) =>
            r.visitNo.toLowerCase().includes(q) ||
            r.containerNo.toLowerCase().includes(q) ||
            r.truckNo.toLowerCase().includes(q) ||
            r.driverName.toLowerCase().includes(q) ||
            r.shippingLine.toLowerCase().includes(q) ||
            r.gateLane.toLowerCase().includes(q) ||
            (r.ocrResult ?? '').toLowerCase().includes(q) ||
            r.ocrStatus.toLowerCase().includes(q) ||
            r.status.toLowerCase().includes(q),
        );
      }
    }

    rows = this.applyTableFiltersAndSort(rows);

    const selected = this.selectedIds();
    if (selected.size > 0) {
      rows = rows.filter((r) => selected.has(r.id));
    }

    if (scope === 'GATE_IN') {
      return rows.filter((r) => r.direction === 'IN');
    }
    if (scope === 'GATE_OUT') {
      return rows.filter((r) => r.direction === 'OUT');
    }
    return rows;
  }

  public exportData(
    scope: GateExportScope = this.exportScope(),
    format: GateExportFormat = this.exportFormat(),
  ): void {
    this.showExportMenu.set(false);
    const scopeMeta = this.exportScopeOptions.find((o) => o.id === scope) ?? this.exportScopeOptions[0];

    if (this.selectedIds().size === 0 && this.reportService.gateVisitsTotal() !== null) {
      const { from, to } = this.getDateRangeBounds();
      const eventType = scope === 'GATE_IN' ? 'GATE_IN' : scope === 'GATE_OUT' ? 'GATE_OUT' : undefined;
      this.reportService.showToast(`${this.i18n.translate('REPORTS.PREPARING_PREFIX')} ${scopeMeta.label} ${this.i18n.translate('REPORTS.EXPORT_LOWER')}...`);
      this.reportService.fetchAllGateOperationsData({ from, to, eventType }).subscribe((allRows) => {
        this.performExport(this.getExportRows(scope, allRows), scopeMeta, format);
      });
      return;
    }

    this.performExport(this.getExportRows(scope), scopeMeta, format);
  }

  private performExport(
    data: GateOperationsReportRow[],
    scopeMeta: { id: GateExportScope; label: string; slug: string },
    format: GateExportFormat,
  ): void {
    if (!data.length) {
      this.reportService.showToast(`${this.i18n.translate('COMMON.NO_PREFIX')} ${scopeMeta.label} ${this.i18n.translate('REPORTS.NO_RECORDS_TO_EXPORT')}`);
      return;
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    const baseFilename = `gate-operations-${scopeMeta.slug}-${dateStamp}`;

    if (format === 'excel') {
      this.downloadExcel(data, `${baseFilename}.xls`, scopeMeta.label);
    } else {
      this.downloadCsv(data, `${baseFilename}.csv`);
    }

    const formatLabel = format === 'excel' ? 'Excel' : 'CSV';
    this.reportService.showToast(
      this.selectedIds().size > 0
        ? `${this.i18n.translate('REPORTS.EXPORTED_PREFIX')} ${data.length} ${this.i18n.translate('REPORTS.SELECTED_LOWER')} ${scopeMeta.label} ${this.i18n.translate('REPORTS.RECORDS_TO')} ${formatLabel}.`
        : `${this.i18n.translate('REPORTS.EXPORTED_PREFIX')} ${data.length} ${scopeMeta.label} ${this.i18n.translate('REPORTS.GATE_OP_RECORDS_TO')} ${formatLabel}.`,
    );
  }

  public exportCsv(scope: GateExportScope = this.exportScope()): void {
    this.exportData(scope, 'csv');
  }

  public exportXls(scope: GateExportScope = this.exportScope()): void {
    this.exportData(scope, 'excel');
  }

  private downloadCsv(data: GateOperationsReportRow[], filename: string): void {
    const esc = (v: string | number): string => `"${String(v).replace(/"/g, '""')}"`;
    const headers = ['Timestamp', 'Direction', 'Truck No', 'Driver Name', 'Container No', 'OCR Result', 'Status'];
    const lines = [
      headers.map(esc).join(','),
      ...data.map((r) =>
        [
          r.timestamp,
          r.direction === 'IN' ? 'Gate In' : 'Gate Out',
          r.truckNo,
          r.driverName,
          r.containerNo,
          r.ocrResult || r.containerNo,
          this.displayStatus(r),
        ]
          .map(esc)
          .join(','),
      ),
    ];

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    this.triggerDownload(blob, filename);
  }

  private downloadExcel(data: GateOperationsReportRow[], filename: string, scopeLabel: string): void {
    const escHtml = (v: string | number): string =>
      String(v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const rowsHtml = data
      .map(
        (r, idx) => `
          <tr style="background-color: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
            <td>${escHtml(r.timestamp)}</td>
            <td>${escHtml(r.direction === 'IN' ? 'Gate In' : 'Gate Out')}</td>
            <td>${escHtml(r.truckNo)}</td>
            <td>${escHtml(r.driverName)}</td>
            <td><b>${escHtml(r.containerNo)}</b></td>
            <td>${escHtml(r.ocrResult || r.containerNo)}</td>
            <td>${escHtml(this.displayStatus(r))}</td>
          </tr>`,
      )
      .join('');

    const xlsTemplate = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
        <head>
          <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
          <style>
            table { border-collapse: collapse; width: 100%; font-family: 'Segoe UI', Arial, sans-serif; font-size: 11pt; }
            th, td { border: 1px solid #cbd5e1; padding: 8px 12px; text-align: left; }
          </style>
        </head>
        <body>
          <h2 style="color: #0f172a; margin-bottom: 4px;">Gate Operations Report (${escHtml(scopeLabel)})</h2>
          <p style="color: #64748b; font-size: 10pt; margin-top: 0;">Period: <b>${escHtml(this.windowLabel())}</b> | Records: <b>${data.length}</b> | Exported: <b>${escHtml(new Date().toLocaleString())}</b></p>
          <table>
            <thead>
              <tr style="background-color: #1e3a8a; color: #ffffff; font-weight: bold;">
                <th>Timestamp</th>
                <th>Direction</th>
                <th>Truck No</th>
                <th>Driver Name</th>
                <th>Container No</th>
                <th>OCR Result</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </body>
      </html>`;

    const blob = new Blob(['\uFEFF' + xlsTemplate], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    this.triggerDownload(blob, filename);
  }

  private triggerDownload(blob: Blob, filename: string): void {
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}
