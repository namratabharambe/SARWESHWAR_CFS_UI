import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { catchError, concatMap, from, map, mergeMap, Observable, of, Subscription, tap, toArray } from 'rxjs';
import { containerBody, saveError } from 'app/features/inventory/bulk/container-template';
import {
  AddInventoryFormData,
  BlockUtilization,
  ContainerInventoryItem,
  ContainerYardStatus,
  InventoryFilterOptions,
  InventoryKpiMetrics,
  InventoryTypeDistribution,
  LocationUtilizationItem,
} from 'shared/types/inventory/inventory.interface';
import { GateEventService } from 'shared/services/gate-event.service';
import { InventoryApiService, pagedTotal, pick, rowsOf, toInventoryItem } from 'shared/services/inventory-api.service';
import { AuthService } from 'core/services/auth/auth.service';
import { DEMO_PREFIX, demoContainers } from 'shared/types/inventory/inventory-demo';
import { AdvancedQuery, EMPTY_ADVANCED, conditionOf, hasHold, lifecycleOf, locationCode, matchesAdvanced, matchesQuick, NO_QUICK, oneRowPerStay, QuickFilters, rangeBound, recordsParams, sizeLabel, statusMatches, typeLabel } from 'shared/types/inventory/inventory-view';
import { SortValue, sortRows } from 'shared/utility/table-sort.util';
import { DWELL_BUCKETS } from 'shared/utility/dwell-tiers';
import { VisitListItemDto, GateCountsResponse } from 'shared/types/gate-event/gate-event.interface';
import {
  isCreatedToday,
  isVisitArrival,
  isVisitDeparture,
  isVisitArrivalToday,
  isVisitDepartureToday,
  matchesDateFilter,
  parseAnyDate,
  uniqueVisits,
  rangeEndMs,
  rangeStartMs,
} from 'shared/utility/date-filter.util';

/** Off while the backend holds test data: the page shows sample containers (ids start with DEMO-) instead of live ones. */
const LIVE_DATA_ENABLED = true;

/** One container of a bulk upload: added, or why not. */
export interface BulkAddResult {
  containerNo: string;
  ok: boolean;
  error: string;
  /** Excel row number, when known. */
  rowNo?: number;
}

/** One row of a bulk upload: its Excel row number and the container. */
export interface BulkRow {
  rowNo: number;
  data: AddInventoryFormData;
}

/** Most rows POST /inventory/containers/bulk takes in one request. */
export const BULK_MAX = 500;

@Injectable({ providedIn: 'root' })
export class InventoryService {
  private readonly gateEventService = inject(GateEventService);
  private readonly authService = inject(AuthService);
  private readonly api = inject(InventoryApiService);

  /** GET /inventory/summary for the active date range; null until (unless) the API answers. */
  public readonly summary = signal<any>(null);
  /** GET /inventory/counts (Inventory by Type); null until the API answers. */
  public readonly counts = signal<any>(null);
  /** GET /inventory/lookups: shipping lines and yard blocks for the quick filters. */
  public readonly lookups = signal<{ lines: string[]; blocks: string[] }>({ lines: [], blocks: [] });
  /** Containers from GET /inventory/containers, merged over the gate-visit list when they arrive. */
  private apiItems: ContainerInventoryItem[] = [];
  /** GET /inventory/containers rows only (one per container record, the same rows the table pages through). */
  public readonly apiContainers = signal<ContainerInventoryItem[]>([]);
  private loadSeq = 0;
  /** The list stays in its loading state until BOTH the gate visits and the inventory API rows are in, so rows never
   *  show first with blank Customer / CHA and Yard Location and fill in a moment later. */
  private visitsPending = false;
  private apiPending = false;
  private settleLoading(): void {
    if (!this.visitsPending && !this.apiPending) this.isLoading.set(false);
  }
  private visitsSub?: Subscription;
  /** The GET /inventory/containers pages of the every-container load. */
  private containersSub?: Subscription;
  /** True once the every-container load has started; false again if it was stopped half way. */
  private loaded = false;
  private overviewSeq = 0;
  /** Stops an unfinished every-container load (the Dashboard calls it when left, so other screens are not slowed). */
  public stopLoading(): void {
    if (!this.visitsPending && !this.apiPending) return;
    this.visitsSub?.unsubscribe();
    this.containersSub?.unsubscribe();
    this.loadSeq++;
    this.visitsPending = this.apiPending = false;
    this.isLoading.set(false);
    this.loaded = false;
  }
  /**
   * Every container (gate visits merged with GET /inventory/containers), loaded once, only for screens that need the
   * whole list (filters the API can't apply, Type donut, CHA portal, dwell, search). Not loaded on creation.
   */
  public ensureAll(): void {
    if (!this.loaded) this.loadLiveGateData(this.activeGateMode());
  }

  // ---- Inventory table: always one page from GET /inventory/containers/records, every filter applied on the server.
  // The every-container load (GET /inventory/containers, all pages of 200) is left to screens that total the whole yard
  // (dwell, CHA portal); the Inventory table no longer triggers it.
  public readonly serverPaged = computed(() => true);

  /**
   * The table's GET /inventory/containers/records query from everything set on the Inventory screen: Advanced Search,
   * quick filters, KPI card, Gate In / Out, search box, date / range, location, dwell and sort. Advanced Search wins
   * where both set the same field. Open filters go as "All" (location "All locations").
   */
  public readonly tableQuery = computed(() => {
    const q = this.quick();
    const a = this.advanced() ?? EMPTY_ADVANCED;
    const kpi = this.selectedKpiFilter().trim();
    const mode = this.activeGateMode();
    const set = (v?: string) => (v && v !== 'All' ? v : '');
    const day = (v: string) => {
      const d = parseAnyDate(v);
      return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : undefined;
    };
    const p = recordsParams(a, this.currentPage(), this.pageSize());
    // Quick Status: In Yard / Overstay (in yard more than 7 days) / Gate Out.
    const st = set(a.status) || set(q.status);
    p['status'] = st === 'Overstay' ? 'In Yard' : st === 'Gate Out' ? 'Gate-Out' : st || 'All';
    if ((st === 'Overstay' || kpi.startsWith('Overstay')) && p['dwellMin'] === undefined) p['dwellMin'] = 8;
    p['byCargo'] = set(q.cargo) || (['Import', 'Export', 'Empty'].includes(kpi) ? kpi : '') || 'All';
    p['size'] = set(a.size) || set(q.size) || set(this.sizeFilter()) || 'All';
    p['type'] = set(a.type) || set(q.type) || 'All';
    p['shippingLine'] = set(a.line) || set(q.line) || set(this.filter().shippingLine) || 'All';
    p['yardBlock'] = set(a.block) || set(q.block) || 'All';
    p['holdStatus'] = set(a.hold) || set(q.hold) || 'All';
    const gate = mode === 'GATE_IN' || kpi === 'Total Gate In' ? 'In Yard' : mode === 'GATE_OUT' || kpi === 'Total Gate Out' ? 'Gate Out' : '';
    p['location'] = set(this.locationFilter()) || gate || 'All locations';
    p['dwell'] = set(this.dwellFilter()) || 'All';
    p['containerNo'] ??= this.containerFilter().replace(/\s+/g, '') || undefined;
    p['search'] = this.filter().searchQuery?.trim() || undefined;
    // Date / range: the local (IST) day or minute as a UTC instant (rangeBound), as Gate Events sends it. The API's own
    // date=yyyy-mm-dd is a UTC day (05:30 to 05:29 IST), so a single date goes as that local day's gateIn range instead.
    const at = (v: string, end: boolean) => rangeBound(/T\d{2}:\d{2}/.test(v) ? `${day(v)}T${v.slice(11, 16)}` : day(v), end);
    const one = this.dateFilter() && !this.rangeFrom() && !this.rangeTo() ? this.dateFilter() : '';
    p['gateInFrom'] ??= this.rangeFrom() ? at(this.rangeFrom(), false) : one ? at(one, false) : undefined;
    p['gateInTo'] ??= this.rangeTo() ? at(this.rangeTo(), true) : one ? at(one, true) : undefined;
    p['sort'] = this.sortBy().replace('-', '_'); // date-desc -> date_desc
    return p;
  });
  /** The table page from the server; null until loaded. */
  public readonly serverPage = signal<{ items: ContainerInventoryItem[]; total: number } | null>(null);
  public readonly pageLoading = signal(false);
  private pageSub?: Subscription;
  /**
   * With a date (or date range) on the Inventory screen the table lists gate EVENTS, like Gate Events: a container
   * that came in and went out in the range is two rows (Gate In, Gate Out), so the counts match.
   */
  public readonly eventMode = computed(() => !!(this.dateFilter() || this.rangeFrom() || this.rangeTo()));
  /**
   * Sorted by a column header (anything but the server's own newest-first order): every matching row is loaded and
   * sorted here, so the sort covers all pages, not just the one shown.
   */
  public readonly sortsAll = computed(() => (this.sortBy() || 'date-desc') !== 'date-desc');
  /** Every row for the current filters (all pages), reused while only the page or the sort changes. */
  private allCache: { key: string; rows: ContainerInventoryItem[] } | null = null;

  /** One table page. `force` (Refresh) asks the server again instead of reusing the loaded rows. */
  public loadPage(force = false, quiet = false): void {
    if (force) this.allCache = null;
    if (this.eventMode() || this.sortsAll()) return this.loadAllPage(quiet);
    this.pageSub?.unsubscribe();
    // quiet (live refresh): the rows stay on screen until the new ones arrive, no spinner.
    if (!quiet) this.pageLoading.set(true);
    this.pageSub = this.api.records(this.tableQuery()).subscribe({
      next: (r) => {
        // The rows exactly as the server pages them, so every page is full and the total matches.
        this.serverPage.set({ items: rowsOf(r).map(toInventoryItem), total: pagedTotal(r, this.currentPage(), this.pageSize()) });
        this.pageLoading.set(false);
      },
      error: () => {
        if (!quiet) this.serverPage.set({ items: [], total: 0 });
        this.pageLoading.set(false);
      },
    });
  }

  /** What a column header sorts by: the value its cell shows. */
  private sortValue(c: ContainerInventoryItem, col: string): SortValue {
    switch (col) {
      case 'container':
        return c.containerNo;
      case 'size':
        return sizeLabel(c);
      case 'type':
        return typeLabel(c);
      case 'status':
        return lifecycleOf(c);
      case 'cargo':
        return c.cargoType;
      case 'line':
        return c.line;
      case 'customer':
        return [c.customerName, c.cha].filter((v) => !!v).join(' / ');
      case 'location':
        return locationCode(c);
      case 'dwell':
        return c.daysInYard;
      case 'hold':
        return hasHold(c);
      case 'condition':
        return conditionOf(c);
      default: // date: the event time on the event list, else gate in
        return this.rowTime(c);
    }
  }
  private rowTime(c: ContainerInventoryItem): number {
    return parseAnyDate(c.eventAt || c.arrivalDate || c.lastUpdated)?.getTime() ?? 0;
  }

  /**
   * Every matching row, sorted and paged here: with a date / range, the event list (GET /containers/records twice with
   * the same filters, once by gate-in time and once by gate-out time, every page of each; a record whose gate-in time
   * equals its gate-out time is a gate-out with no gate-in, so it is not a Gate In row); else every container record.
   * ponytail: loads every row (pages of 100, at most 100 pages); ask the API for sort on every column if lists get large.
   */
  private loadAllPage(quiet = false): void {
    const q = { ...this.tableQuery() };
    delete q['page'];
    delete q['pageSize'];
    delete q['sort'];
    const events = this.eventMode();
    const key = JSON.stringify({ q, events });
    const show = (rows: ContainerInventoryItem[]) => {
      const sorted = sortRows(rows, this.sortBy() || 'date-desc', (c, col) => this.sortValue(c, col), (a, b) => this.rowTime(b) - this.rowTime(a));
      const start = (this.currentPage() - 1) * this.pageSize();
      this.serverPage.set({ items: sorted.slice(start, start + this.pageSize()), total: sorted.length });
      this.pageLoading.set(false);
    };
    if (this.allCache?.key === key) return show(this.allCache.rows);
    this.pageSub?.unsubscribe();
    if (!quiet) this.pageLoading.set(true);
    const every = (query: Record<string, any>): Observable<ContainerInventoryItem[]> =>
      this.api.records({ ...query, page: 1, pageSize: 100 }).pipe(
        mergeMap((first) => {
          const total = Number(pick(first, 'totalCount', 'total') ?? 0);
          const pages = Math.min(Math.ceil(total / 100), 100);
          const rest = Array.from({ length: Math.max(0, pages - 1) }, (_, i) => i + 2);
          return from(rest).pipe(
            mergeMap((page) => this.api.records({ ...query, page, pageSize: 100 }), 4),
            toArray(),
            map((more) => [first, ...more].flatMap((r) => rowsOf(r).map(toInventoryItem))),
          );
        }),
      );
    let rows$: Observable<ContainerInventoryItem[]>;
    if (events) {
      const outQ: Record<string, string | number | boolean | undefined> = { ...q, gateOutFrom: q['gateInFrom'], gateOutTo: q['gateInTo'] };
      delete outQ['gateInFrom'];
      delete outQ['gateInTo'];
      rows$ = every(q).pipe(
        mergeMap((ins) => every(outQ).pipe(map((outs) => ({ ins, outs })))),
        map(({ ins, outs }) => [
          ...ins.filter((c) => !(c.gateOutDate && c.arrivalDate === c.gateOutDate)).map((c) => ({ ...c, id: `${c.id}|in`, event: 'Gate In' as const, eventAt: c.arrivalDate })),
          ...outs.filter((c) => c.gateOutDate).map((c) => ({ ...c, id: `${c.id}|out`, event: 'Gate Out' as const, eventAt: c.gateOutDate })),
        ]),
      );
    } else rows$ = every(q);
    this.pageSub = rows$.subscribe({
      next: (rows) => {
        this.allCache = { key, rows };
        show(rows);
      },
      error: () => {
        this.serverPage.set({ items: [], total: 0 });
        this.pageLoading.set(false);
      },
    });
  }

  /** Rows matching the filters: the server's total while paging there, else the filtered list. */
  public readonly listTotal = computed(() => (this.serverPaged() && this.serverPage() ? this.serverPage()!.total : this.filteredContainers().length));
  /** Table spinner: the page request while paging on the server, else the every-container load. */
  public readonly tableLoading = computed(() => (this.serverPaged() ? this.pageLoading() || !this.serverPage() : this.isLoading()));

  // Active Gate Mode ('ALL' | 'GATE_IN' | 'GATE_OUT')
  public readonly activeGateMode = signal<'ALL' | 'GATE_IN' | 'GATE_OUT'>('ALL');

  // Loading state for live API fetching
  public readonly isLoading = signal<boolean>(false);

  // Total server count
  public readonly totalServerCount = signal<number>(0);

  /**
   * Dynamically calculate Days in Yard depending on the container's arrival date
   */
  public calculateDaysInYard(arrivalDateStr?: string): number {
    if (!arrivalDateStr) return 0;
    const arrival = new Date(arrivalDateStr);
    if (isNaN(arrival.getTime())) return 0;
    const now = new Date();
    const diffMs = Math.max(0, now.getTime() - arrival.getTime());
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
  }

  // Live database gate counts
  public readonly gateCounts = signal<GateCountsResponse | null>(null);
  public readonly gateInTotalCount = signal<number>(0);
  public readonly todayGateInCount = signal<number>(0);
  public readonly gateOutTotalCount = signal<number>(0);
  public readonly todayGateOutCount = signal<number>(0);

  public readonly fromDate = signal<string | undefined>(undefined);
  public readonly toDate = signal<string | undefined>(undefined);

  // Collection signal initialized with all items (both Gate In and Gate Out)
  public readonly containers = signal<ContainerInventoryItem[]>([]);

  // Active Selected Container for Drawer / Details
  public readonly selectedContainer = signal<ContainerInventoryItem | null>(null);

  // Modal Open States
  public readonly isAddModalOpen = signal<boolean>(false);
  public readonly isDrawerOpen = signal<boolean>(false);
  public readonly isMoveModalOpen = signal<boolean>(false);

  // Filter Signals (Kept simple, driven by Gate In / Gate Out toggle & Date)
  public readonly selectedKpiFilter = signal<string>('All');
  public readonly dateFilter = signal<string>('');
  public readonly filter = signal<InventoryFilterOptions>({
    containerNo: '',
    shippingLine: 'All',
    block: 'All',
    row: 'All',
    bay: 'All',
    tier: 'All',
    size: 'All',
    type: 'All',
    status: 'All',
    fullEmpty: 'All',
    customer: 'All',
    searchQuery: '',
    dateFilter: '',
  });

  public selectKpiCard(kpi: string): void {
    if (this.selectedKpiFilter() === kpi) {
      this.selectedKpiFilter.set('All');
    } else {
      this.selectedKpiFilter.set(kpi);
    }
    this.currentPage.set(1);
  }

  /** True while the list shows sample containers instead of live ones. */
  public readonly isDemo = computed<boolean>(() => this.containers().some((c) => c.id.startsWith(DEMO_PREFIX)));

  /** Quick filter bar (Status, Size, Type, Shipping Line, Yard Block, Hold) of the Master Terminal View. */
  public readonly quick = signal<QuickFilters>({ ...NO_QUICK });
  /** Result of the Advanced Search screen; null when no advanced search is active. */
  public readonly advanced = signal<AdvancedQuery | null>(null);

  public setQuick<K extends keyof QuickFilters>(key: K, val: QuickFilters[K]): void {
    this.quick.update((q) => ({ ...q, [key]: val }));
    this.currentPage.set(1);
  }
  public setAdvanced(a: AdvancedQuery | null): void {
    this.advanced.set(a);
    this.currentPage.set(1);
  }

  public updateFilter<K extends keyof InventoryFilterOptions>(key: K, val: InventoryFilterOptions[K]): void {
    this.filter.update((f) => ({ ...f, [key]: val }));
    this.currentPage.set(1);
  }

  // Filter panel state (applied to the loaded containers)
  public readonly containerFilter = signal<string>('');
  public readonly sizeFilter = signal<string>('');
  public readonly locationFilter = signal<string>('');
  /** Dwell (Days) filter: a dwell range label from DWELL_BUCKETS ('0-3', '4-7', '8-14', '15-30', '> 30'); '' = all. */
  public readonly dwellFilter = signal<string>('');
  public readonly rangeFrom = signal<string>('');
  public readonly rangeTo = signal<string>('');
  public readonly sortBy = signal<string>('date-desc');

  /** Location as shown in the table: a container is "Gate Out" once it has left, otherwise "In Yard". */
  public locationOf(c: ContainerInventoryItem): 'Gate Out' | 'In Yard' {
    return c.currentLocation === 'Gate Out' || c.lastAction === 'Gated Out' ? 'Gate Out' : 'In Yard';
  }

  /** Loads a from–to range from the API (either end may be empty). */
  public setDateRange(from: string, to: string): void {
    this.rangeFrom.set(from);
    this.rangeTo.set(to);
    this.dateFilter.set('');
    this.currentPage.set(1);
    const f = rangeStartMs(from);
    const t = rangeEndMs(to);
    this.fromDate.set(f !== undefined ? new Date(f).toISOString() : undefined);
    this.toDate.set(t !== undefined ? new Date(t).toISOString() : undefined);
    // The Inventory table reloads its page by itself (tableQuery); no every-container load.
  }

  public setDateFilter(date: string): void {
    this.dateFilter.set(date);
    if (date) {
      this.rangeFrom.set('');
      this.rangeTo.set('');
    }
    this.currentPage.set(1);

    if (!date) {
      this.fromDate.set(undefined);
      this.toDate.set(undefined);
      return;
    }

    const parsed = parseAnyDate(date);
    if (parsed) {
      const year = parsed.getFullYear();
      const month = parsed.getMonth();
      const day = parsed.getDate();
      const start = new Date(year, month, day, 0, 0, 0).toISOString();
      const end = new Date(year, month, day, 23, 59, 59, 999).toISOString();
      this.fromDate.set(start);
      this.toDate.set(end);
    } else {
      this.fromDate.set(undefined);
      this.toDate.set(undefined);
    }
  }

  // Pagination Signals (Default pageSize 10 for clean 1, 2, 3, 4 page navigation)
  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);

  // Toast Signal
  public readonly toastMessage = signal<string | null>(null);

  constructor() {
    // Nothing big loads here: the Inventory table asks for one page (loadPage) and screens that need every container
    // call ensureAll().
    this.api.lookups().subscribe({
      next: (l) => {
        const names = (v: unknown): string[] => (Array.isArray(v) ? v : []).map((x) => (typeof x === 'string' ? x : String(x?.value ?? x?.name ?? x?.code ?? x?.label ?? ''))).filter(Boolean);
        this.lookups.set({ lines: names(pick(l, 'lines', 'shippingLines')), blocks: names(pick(l, 'yardBlocks', 'blocks')) });
      },
      error: () => {},
    });

    // Reactively refresh when active site or client changes
    effect(() => {
      const sId = this.authService.selectedSiteId();
      const cId = this.authService.selectedClientId();
      if ((sId || cId) && untracked(() => this.loaded)) {
        untracked(() => this.loadLiveGateData(this.activeGateMode()));
      } else if ((sId || cId) && untracked(() => this.overviewSeq > 0)) {
        untracked(() => this.loadOverview()); // only the KPI cards were loaded: refresh just those
      }
    });
  }

  /**
   * Switches active gate mode ('ALL' | 'GATE_IN' | 'GATE_OUT') and triggers live API fetch
   */
  public setGateMode(mode: 'ALL' | 'GATE_IN' | 'GATE_OUT'): void {
    if (this.activeGateMode() === mode) {
      this.activeGateMode.set('ALL');
    } else {
      this.activeGateMode.set(mode);
    }
    this.currentPage.set(1);
    // The Inventory table reloads its page by itself (tableQuery); no every-container load.
  }

  public loadVisitsData(): void {
    this.loadLiveGateData();
  }

  /**
   * Fetches live data from backend Gate API with full counts and date filters matching Gate Events module
   */
  public loadLiveGateData(mode: 'ALL' | 'GATE_IN' | 'GATE_OUT' = this.activeGateMode()): void {
    this.loaded = true;
    // ponytail: live loading is off while the API holds test data; set LIVE_DATA_ENABLED to true to bring it back.
    this.containers.set(LIVE_DATA_ENABLED ? [] : demoContainers());
    this.gateCounts.set(null);
    this.selectedContainer.set(null);
    [this.totalServerCount, this.gateInTotalCount, this.gateOutTotalCount, this.todayGateInCount, this.todayGateOutCount].forEach((c) => c.set(0));
    this.isLoading.set(false);
    if (!LIVE_DATA_ENABLED) return;
    this.isLoading.set(true);
    const seq = ++this.loadSeq;
    this.visitsSub?.unsubscribe();
    this.visitsPending = false;
    this.apiPending = true;
    this.apiItems = [];
    this.apiContainers.set([]);
    this.summary.set(null);
    const siteId = this.authService.getActiveSiteId() || undefined;
    const clientId = this.authService.getActiveClientId() || undefined;
    const from = this.fromDate();
    const to = this.toDate();

    this.loadOverview();
    // Every container (all pages of GET /inventory/containers): only for filters the server cannot apply.
    this.containersSub?.unsubscribe();
    this.containersSub = this.api.allContainers({ gateInFrom: from, gateInTo: to }).subscribe({
      next: (rows) => {
        if (seq !== this.loadSeq) return;
        this.apiItems = rows.map(toInventoryItem);
        this.apiContainers.set(this.apiItems);
        this.apiPending = false;
        if (!this.apiItems.length) return this.loadVisits(seq, siteId, clientId, from, to);
        // The API rows are the list (one row per stay); no gate-visit load needed.
        this.containers.set([]);
        this.applyApi();
        if (!this.totalServerCount()) this.totalServerCount.set(this.containers().length);
        this.selectedContainer.set(this.containers()[0] ?? null);
        this.settleLoading();
      },
      error: () => {
        if (seq !== this.loadSeq) return;
        this.apiPending = false;
        this.loadVisits(seq, siteId, clientId, from, to);
      },
    });

  }

  /**
   * KPI cards only: GET /inventory/summary and GET /gate/counts (two small calls). The Inventory page calls this on
   * open; its table pages itself (page N of 10), so no full container list is needed for it.
   */
  public loadOverview(quiet = false): void {
    if (!LIVE_DATA_ENABLED) return;
    const seq = ++this.overviewSeq;
    const siteId = this.authService.getActiveSiteId() || undefined;
    const clientId = this.authService.getActiveClientId() || undefined;
    if (!quiet) this.summary.set(null); // quiet (live refresh): the KPI cards keep their numbers until the new ones arrive
    this.api.summary(this.fromDate(), this.toDate()).subscribe({ next: (s) => seq === this.overviewSeq && this.summary.set(s), error: () => {} });
    this.api.counts().subscribe({ next: (c) => seq === this.overviewSeq && this.counts.set(c), error: () => {} });
    // Fetch database gate counts directly from GET /gate/counts
    this.gateEventService.getGateCounts(siteId, clientId).subscribe({
      next: (counts) => {
        if (counts && seq === this.overviewSeq) {
          this.gateCounts.set(counts);
          if (typeof counts.totalGateIn === 'number') this.gateInTotalCount.set(counts.totalGateIn);
          if (typeof counts.totalGateOut === 'number') this.gateOutTotalCount.set(counts.totalGateOut);
          const todayIn = counts.todayArrivals ?? counts.todayGateIn;
          if (typeof todayIn === 'number') this.todayGateInCount.set(todayIn);
          const todayOut = counts.todayDepartures ?? counts.todayGateOut;
          if (typeof todayOut === 'number') this.todayGateOutCount.set(todayOut);
          if (typeof counts.totalCount === 'number') this.totalServerCount.set(counts.totalCount);
        }
      },
      error: () => {},
    });

  }

  /**
   * Fallback list from every gate visit (all pages of GET /gate/visits, with images). Used only when GET
   * /inventory/containers fails or returns nothing: that API now carries the yard status, gate times and slot itself,
   * so loading every visit on each open, site change or refresh is not needed.
   */
  private loadVisits(seq: number, siteId?: string, clientId?: string, from?: string, to?: string): void {
    this.visitsPending = true;
    this.isLoading.set(true);
    this.visitsSub?.unsubscribe();
    this.visitsSub = this.gateEventService
      .getAllVisits({ siteId, clientId, from, to })
      .subscribe({
        next: ({ items }) => {
          if (seq !== this.loadSeq) return;
          this.visitsPending = false;
          this.settleLoading();
          items = uniqueVisits(items);
          if (items && items.length > 0) {
            const mapped = this.mapVisitsToInventoryItems(items, 'ALL');
            mapped.sort((a, b) => {
              const tA = (a.arrivalDate ? new Date(a.arrivalDate).getTime() : 0) || 0;
              const tB = (b.arrivalDate ? new Date(b.arrivalDate).getTime() : 0) || 0;
              return tB - tA;
            });
            this.containers.set(oneRowPerStay(mapped));
            this.applyApi();
            this.totalServerCount.set(mapped.length);

            const counts = this.gateCounts();
            const listIn = mapped.filter((c) => c.lastAction === 'Gated In' || c.currentLocation === 'In Yard').length;
            const listOut = mapped.filter((c) => c.lastAction === 'Gated Out' || c.currentLocation === 'Gate Out').length;
            const todayIn = typeof (counts?.todayArrivals ?? counts?.todayGateIn) === 'number'
              ? (counts?.todayArrivals ?? counts?.todayGateIn)!
              : items.filter((v: any) => isVisitArrivalToday(v)).length;
            const todayOut = typeof (counts?.todayDepartures ?? counts?.todayGateOut) === 'number'
              ? (counts?.todayDepartures ?? counts?.todayGateOut)!
              : items.filter((v: any) => isVisitDepartureToday(v)).length;
            const totalIn = typeof counts?.totalGateIn === 'number'
              ? counts.totalGateIn
              : (items.filter((v: any) => isVisitArrival(v)).length || listIn);
            const totalOut = typeof counts?.totalGateOut === 'number'
              ? counts.totalGateOut
              : (items.filter((v: any) => isVisitDeparture(v)).length || listOut);

            this.gateInTotalCount.set(totalIn);
            this.gateOutTotalCount.set(totalOut);
            this.todayGateInCount.set(todayIn);
            this.todayGateOutCount.set(todayOut);
            if (typeof counts?.totalCount === 'number') {
              this.totalServerCount.set(counts.totalCount);
            }

            if (mapped.length > 0) {
              this.selectedContainer.set(mapped[0]);
            }
          } else {
            this.containers.set([]);
            this.applyApi();
            const counts = this.gateCounts();
            if (counts && typeof counts.totalGateIn === 'number') {
              this.gateInTotalCount.set(counts.totalGateIn);
              this.gateOutTotalCount.set(counts.totalGateOut ?? 0);
              this.todayGateInCount.set(counts.todayGateIn ?? counts.todayArrivals ?? 0);
              this.todayGateOutCount.set(counts.todayGateOut ?? counts.todayDepartures ?? 0);
              this.totalServerCount.set(counts.totalCount ?? ((counts.totalGateIn ?? 0) + (counts.totalGateOut ?? 0)));
            } else {
              this.totalServerCount.set(0);
              this.gateInTotalCount.set(0);
              this.gateOutTotalCount.set(0);
              this.todayGateInCount.set(0);
              this.todayGateOutCount.set(0);
            }
            this.selectedContainer.set(null);
          }
        },
        error: () => {
          if (seq !== this.loadSeq) return;
          this.visitsPending = false;
          this.settleLoading();
          this.containers.set([]);
          this.applyApi();
          const counts = this.gateCounts();
          if (counts && typeof counts.totalGateIn === 'number') {
            this.gateInTotalCount.set(counts.totalGateIn);
            this.gateOutTotalCount.set(counts.totalGateOut ?? 0);
            this.todayGateInCount.set(counts.todayGateIn ?? counts.todayArrivals ?? 0);
            this.todayGateOutCount.set(counts.todayGateOut ?? counts.todayDepartures ?? 0);
            this.totalServerCount.set(counts.totalCount ?? ((counts.totalGateIn ?? 0) + (counts.totalGateOut ?? 0)));
          } else {
            this.totalServerCount.set(0);
            this.gateInTotalCount.set(0);
            this.gateOutTotalCount.set(0);
            this.todayGateInCount.set(0);
            this.todayGateOutCount.set(0);
          }
          this.selectedContainer.set(null);
        },
      });
  }

  /**
   * Merges the inventory-API containers into the list. Container details (customer, CHA, line, booking, BOE, seal,
   * cargo) are filled by container number from the API row, whichever side it is on: a container that came in and
   * left has a Gate In row here but only a Gate Out row in the API. The yard slot, holds and yard status come only
   * from the API row on the same side (a departed container has no slot). API containers not in the list are added.
   */
  private applyApi(): void {
    const api = this.apiItems;
    if (!api.length) return;
    const key = (c: ContainerInventoryItem) => `${c.containerNo}|${c.currentLocation}`;
    const byKey = new Map(api.map((a) => [key(a), a]));
    const byNo = new Map(api.map((a) => [a.containerNo, a]));
    const real = (v?: string) => (v && v !== '-' ? v : undefined);
    this.containers.update((list) => {
      const seen = new Set<string>();
      const merged = list.map((c) => {
        const same = byKey.get(key(c));
        const a = same ?? byNo.get(c.containerNo);
        if (!a) return c;
        if (same) seen.add(key(c));
        return {
          ...c,
          ...(same
            ? {
                block: real(same.block) ?? c.block, row: real(same.row) ?? c.row, bay: real(same.bay) ?? c.bay, tier: real(same.tier) ?? c.tier,
                holds: real(same.holds) ?? c.holds,
                yardStatus: same.yardStatus === 'Hold' || same.yardStatus === 'Ready Out' ? same.yardStatus : c.yardStatus,
                isStarred: c.isStarred || same.isStarred,
              }
            : {}),
          line: real(a.line) ?? c.line,
          customerName: a.customerName ?? c.customerName, cha: a.cha ?? c.cha, bookingNo: a.bookingNo ?? c.bookingNo, blNumber: a.blNumber ?? c.blNumber,
          cargoDescription: a.cargoDescription ?? c.cargoDescription, grossWeightKg: a.grossWeightKg ?? c.grossWeightKg,
          sealNo: a.sealNo ?? c.sealNo, isoCode: a.isoCode ?? c.isoCode, tareWeight: a.tareWeight ?? c.tareWeight,
          cargoType: a.cargoType ?? c.cargoType,
          hazardous: a.hazardous ?? c.hazardous,
        };
      });
      const extra = api.filter((a) => !seen.has(key(a))).map((a) => ({ ...a, id: `api-${a.containerNo}-${a.currentLocation}` }));
      return oneRowPerStay([...merged, ...extra]);
    });
  }

  private mapVisitsToInventoryItems(visits: any[], mode: 'ALL' | 'GATE_IN' | 'GATE_OUT'): ContainerInventoryItem[] {
    const result: ContainerInventoryItem[] = [];

    visits.forEach((v, index) => {
      const eventsList = Array.isArray(v.events) ? v.events : Array.isArray(v.Events) ? v.Events : [];
      const hasIn = isVisitArrival(v);
      const hasOut = isVisitDeparture(v);

      const inEvent = eventsList.find((ev: any) => {
        const t = String(ev.eventType ?? ev.EventType ?? '').toUpperCase();
        return t.includes('IN') || t.includes('ENTER');
      });
      const outEvent = eventsList.find((ev: any) => {
        const t = String(ev.eventType ?? ev.EventType ?? '').toUpperCase();
        return t.includes('OUT') || t.includes('EXIT');
      });

      const directionsToGenerate: ('IN' | 'OUT')[] = [];
      if (mode === 'GATE_IN') {
        if (hasIn || !hasOut) directionsToGenerate.push('IN');
      } else if (mode === 'GATE_OUT') {
        if (hasOut || !hasIn) directionsToGenerate.push('OUT');
      } else {
        // mode === 'ALL': a visit with a gate-out is one row for the whole stay (gated out); otherwise it is in the yard.
        if (hasOut || (inEvent && outEvent)) {
          directionsToGenerate.push('OUT');
        } else {
          directionsToGenerate.push('IN');
        }
      }

      directionsToGenerate.forEach((dir) => {
        const primaryEvent = dir === 'OUT' ? (outEvent || eventsList[0] || null) : (inEvent || eventsList[0] || null);
        const arrivalDate =
          primaryEvent?.capturedAt ?? primaryEvent?.CapturedAt ?? (dir === 'OUT' ? (v.departedAt ?? v.DepartedAt ?? v.createdAt) : (v.arrivedAt ?? v.ArrivedAt ?? v.createdAt)) ?? new Date().toISOString();
        // A visit that came in and left is one stay: gate-in time as its arrival, gate-out time recorded, days between them.
        const inAt = inEvent?.capturedAt ?? inEvent?.CapturedAt ?? v.arrivedAt ?? v.ArrivedAt;
        const outAt = dir === 'OUT' ? arrivalDate : undefined;
        const stayIn = dir === 'OUT' && inEvent && inAt ? inAt : undefined;
        const daysInYard = stayIn && outAt ? Math.max(0, Math.floor((Date.parse(outAt) - Date.parse(stayIn)) / 86_400_000)) || 0 : this.calculateDaysInYard(arrivalDate);

        const dateObj = new Date(arrivalDate);
        const formattedDate = isNaN(dateObj.getTime())
          ? arrivalDate
          : dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
            ', ' +
            dateObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

        const rawContainers = Array.isArray(v.containers) && v.containers.length > 0
          ? v.containers
          : Array.isArray(v.Containers) && v.Containers.length > 0
            ? v.Containers
            : null;

        if (rawContainers && rawContainers.length > 0) {
          rawContainers.forEach((cItem: any, cIdx: number) => {
            const cNumber =
              cItem.containerNumber ||
              cItem.ContainerNumber ||
              v.containerNumber ||
              v.ContainerNumber ||
              '-';
            const cSize = cItem.size || cItem.Size || v.containerSize || v.ContainerSize || '-';
            const rawFullEmpty = cItem.fullOrEmpty || cItem.FullOrEmpty;
            const fullEmpty = rawFullEmpty?.toLowerCase().includes('empty') ? 'Empty' : 'Full';

            let cargoType: 'Export' | 'Import' | 'Empty' = fullEmpty === 'Empty' ? 'Empty' : (dir === 'OUT' ? 'Export' : 'Import');
            const rawCt = cItem.cargoType || cItem.CargoType;
            if (rawCt) {
              const ct = rawCt.toLowerCase();
              if (ct.includes('export')) cargoType = 'Export';
              else if (ct.includes('empty')) cargoType = 'Empty';
              else if (ct.includes('import')) cargoType = 'Import';
            }

            const isOut = dir === 'OUT';
            const conditionText = String(cItem.condition ?? cItem.Condition ?? '').trim();
            const damaged = cItem.damageFlag === true || cItem.DamageFlag === true || /damag/i.test(conditionText);

            result.push({
              id: `${v.visitId || v.VisitId || index}-${dir.toLowerCase()}-${cIdx}`,
              containerNo: String(cNumber).toUpperCase(),
              sizeType: String(cSize),
              line: '-', // the gate does not report the shipping line
              fullEmpty,
              cargoType,
              currentLocation: isOut ? 'Gate Out' : 'In Yard',
              block: '-',
              row: '-',
              bay: '-',
              tier: '-',
              yardStatus: isOut ? 'Gate Out' : daysInYard > 7 ? 'Overstay' : 'In Yard',
              lastAction: isOut ? 'Gated Out' : 'Gated In',
              arrivalDate: stayIn ?? arrivalDate,
              gateOutDate: outAt,
              lastUpdated: formattedDate,
              daysInYard,
              holds: '-',
              sealNo: cItem.sealNo || cItem.SealNo || undefined,
              isoCode: cItem.isoCode || cItem.IsoCode || primaryEvent?.detectedContainerIsoCode || primaryEvent?.DetectedContainerIsoCode || undefined,
              tareWeight: cItem.tareWeight || cItem.TareWeight || undefined,
              gateLocation: cItem.location || cItem.Location || undefined,
              hasWarning: damaged,
              warningText: damaged ? conditionText || 'Damage reported at the gate' : undefined,
              customerName: undefined,
              bookingNo: undefined,
            });
          });
        } else {
          const cNumber =
            v.containerNumber ||
            v.ContainerNumber ||
            primaryEvent?.detectedContainerNumber ||
            primaryEvent?.DetectedContainerNumber ||
            '-';
          const cSize =
            v.containerSize ||
            v.ContainerSize ||
            primaryEvent?.detectedContainerSize ||
            primaryEvent?.DetectedContainerSize ||
            '-';

          const isOut = dir === 'OUT';
          const fullEmpty = 'Full';
          const cargoType: 'Export' | 'Import' | 'Empty' = isOut ? 'Export' : 'Import';

          result.push({
            id: `${v.visitId || v.VisitId || `live-${index}`}-${dir.toLowerCase()}`,
            containerNo: String(cNumber).toUpperCase(),
            sizeType: String(cSize),
            line: '-', // the gate does not report the shipping line
            fullEmpty,
            cargoType,
            currentLocation: isOut ? 'Gate Out' : 'In Yard',
            block: '-',
            row: '-',
            bay: '-',
            tier: '-',
            yardStatus: isOut ? 'Gate Out' : daysInYard > 7 ? 'Overstay' : 'In Yard',
            lastAction: isOut ? 'Gated Out' : 'Gated In',
            arrivalDate: stayIn ?? arrivalDate,
            gateOutDate: outAt,
            lastUpdated: formattedDate,
            daysInYard,
            holds: '-',
            isoCode: primaryEvent?.detectedContainerIsoCode || primaryEvent?.DetectedContainerIsoCode || undefined,
            customerName: undefined,
            bookingNo: undefined,
          });
        }
      });
    });

    return result;
  }

  // Filtered list across ALL records and pages
  public readonly filteredContainers = computed<ContainerInventoryItem[]>(() => {
    let list = this.containers();
    const mode = this.activeGateMode();

    if (mode === 'GATE_IN') {
      list = list.filter((c) => c.lastAction === 'Gated In' || c.currentLocation !== 'Gate Out');
    } else if (mode === 'GATE_OUT') {
      list = list.filter((c) => c.lastAction === 'Gated Out' || c.currentLocation === 'Gate Out');
    }

    // KPI Card Filter
    const kpi = this.selectedKpiFilter().trim();
    if (kpi === 'Total Gate In') {
      list = list.filter((c) => c.lastAction === 'Gated In' || c.currentLocation !== 'Gate Out');
    } else if (kpi === 'Total Gate Out') {
      list = list.filter((c) => c.lastAction === 'Gated Out' || c.currentLocation === 'Gate Out');
    } else if (kpi === 'Import') {
      list = list.filter((c) => c.cargoType === 'Import');
    } else if (kpi === 'Export') {
      list = list.filter((c) => c.cargoType === 'Export');
    } else if (kpi === 'Empty') {
      list = list.filter((c) => c.cargoType === 'Empty' || c.fullEmpty === 'Empty');
    } else if (kpi === 'Overstay' || kpi === 'Overstay (>7 Days)') {
      list = list.filter((c) => c.daysInYard > 7);
    }

    if (this.filter().shippingLine && this.filter().shippingLine !== 'All') {
      list = list.filter((c) => c.line === this.filter().shippingLine);
    }

    list = list.filter((c) => matchesQuick(c, this.quick()));
    const adv = this.advanced();
    if (adv) list = list.filter((c) => matchesAdvanced(c, adv));

    const q = this.filter().searchQuery?.trim().toLowerCase();

    if (q) {
      list = list.filter(
        (c) =>
          c.containerNo.toLowerCase().includes(q) ||
          c.line.toLowerCase().includes(q) ||
          c.sizeType.toLowerCase().includes(q) ||
          c.fullEmpty.toLowerCase().includes(q) ||
          c.cargoType?.toLowerCase().includes(q) ||
          c.currentLocation.toLowerCase().includes(q) ||
          c.yardStatus.toLowerCase().includes(q) ||
          c.lastAction.toLowerCase().includes(q) ||
          c.lastUpdated.toLowerCase().includes(q) ||
          (c.arrivalDate && c.arrivalDate.toLowerCase().includes(q)) ||
          c.bookingNo?.toLowerCase().includes(q) ||
          c.customerName?.toLowerCase().includes(q) ||
          c.cargoDescription?.toLowerCase().includes(q) ||
          c.blNumber?.toLowerCase().includes(q) ||
          c.sealNo?.toLowerCase().includes(q) ||
          c.block?.toLowerCase().includes(q) ||
          c.row?.toLowerCase().includes(q) ||
          c.bay?.toLowerCase().includes(q) ||
          c.tier?.toLowerCase().includes(q),
      );
    }

    const dStr = this.dateFilter()?.trim();
    if (dStr) {
      list = list.filter((c) => {
        return (
          matchesDateFilter(c.arrivalDate, dStr) ||
          matchesDateFilter(c.lastUpdated, dStr)
        );
      });
    }

    const containerQ = this.containerFilter().replace(/\s+/g, '').toLowerCase();
    if (containerQ) list = list.filter((c) => c.containerNo.replace(/\s+/g, '').toLowerCase().includes(containerQ));
    if (this.sizeFilter()) list = list.filter((c) => c.sizeType === this.sizeFilter());
    if (this.locationFilter()) list = list.filter((c) => this.locationOf(c) === this.locationFilter());
    const dwell = DWELL_BUCKETS.find((b) => b.label === this.dwellFilter());
    if (dwell) list = list.filter((c) => c.daysInYard >= dwell.min && c.daysInYard <= dwell.max);

    const rangeStart = rangeStartMs(this.rangeFrom());
    const rangeEnd = rangeEndMs(this.rangeTo());
    if (rangeStart !== undefined || rangeEnd !== undefined) {
      list = list.filter((c) => {
        const t = this.containerTime(c);
        return (rangeStart === undefined || t >= rangeStart) && (rangeEnd === undefined || t <= rangeEnd);
      });
    }

    const sort = this.sortBy();
    const byDate = (a: ContainerInventoryItem, b: ContainerInventoryItem) => this.containerTime(b) - this.containerTime(a);
    const text = (x: string, y: string) => x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' });
    return [...list].sort((a, b) => {
      switch (sort) {
        case 'date-asc':
          return -byDate(a, b);
        case 'container-asc':
          return text(a.containerNo, b.containerNo) || byDate(a, b);
        case 'container-desc':
          return text(b.containerNo, a.containerNo) || byDate(a, b);
        case 'size':
          return text(a.sizeType, b.sizeType) || byDate(a, b);
        case 'location':
          return text(this.locationOf(a), this.locationOf(b)) || byDate(a, b);
        default:
          return byDate(a, b);
      }
    });
  });

  private containerTime(c: ContainerInventoryItem): number {
    return parseAnyDate(c.arrivalDate || c.lastUpdated)?.getTime() ?? 0;
  }

  // KPI Metrics (Calculated from actual live inventory records and database gate counts)
  public readonly kpiMetrics = computed<InventoryKpiMetrics>(() => {
    const list = this.containers();
    const mode = this.activeGateMode();
    const counts = this.gateCounts();

    const inFromList = list.filter((c) => c.lastAction === 'Gated In' || c.currentLocation === 'In Yard').length;
    const outFromList = list.filter((c) => c.lastAction === 'Gated Out' || c.currentLocation === 'Gate Out').length;
    const gateIn = typeof counts?.totalGateIn === 'number' ? counts.totalGateIn : (this.gateInTotalCount() > 0 ? this.gateInTotalCount() : inFromList);
    const gateOut = typeof counts?.totalGateOut === 'number' ? counts.totalGateOut : (this.gateOutTotalCount() > 0 ? this.gateOutTotalCount() : outFromList);

    const totalFromApi = typeof counts?.totalCount === 'number' ? counts.totalCount : this.totalServerCount();
    const total = mode === 'GATE_IN' ? gateIn : (mode === 'GATE_OUT' ? gateOut : (totalFromApi || (gateIn + gateOut) || list.length));

    const sm = this.summary();
    // GET /inventory/summary: { total, byCargo: { import, export, empty, hazardous }, overstay: { count, thresholdDays }, ... }
    const fromSummary = (...keys: string[]): number | undefined => {
      const v = pick(pick(sm, 'byCargo') ?? sm, ...keys) ?? (keys.includes('overstay') ? pick(pick(sm, 'overstay'), 'count') : undefined);
      return v === undefined || isNaN(Number(v)) ? undefined : Number(v);
    };
    const imports = fromSummary('importCount', 'imports', 'import') ?? list.filter((c) => c.cargoType === 'Import').length;
    const exports = fromSummary('exportCount', 'exports', 'export') ?? list.filter((c) => c.cargoType === 'Export').length;
    const empties = fromSummary('emptyCount', 'empties', 'empty') ?? list.filter((c) => c.cargoType === 'Empty' || c.fullEmpty === 'Empty').length;
    const overstays = fromSummary('overstayCount', 'overstay') ?? list.filter((c) => c.daysInYard > 7).length;

    const todayIn = typeof (counts?.todayGateIn ?? counts?.todayArrivals) === 'number'
      ? (counts?.todayGateIn ?? counts?.todayArrivals)!
      : this.todayGateInCount();
    const todayOut = typeof (counts?.todayGateOut ?? counts?.todayDepartures) === 'number'
      ? (counts?.todayGateOut ?? counts?.todayDepartures)!
      : this.todayGateOutCount();

    return {
      totalContainers: total,
      totalTrend: `${total} active`,
      gateInCount: gateIn,
      gateInTrend: `${todayIn} arrivals today`,
      gateOutCount: gateOut,
      gateOutTrend: `${todayOut} departures today`,
      importCount: imports,
      importTrend: `${imports} import units`,
      exportCount: exports,
      exportTrend: `${exports} export units`,
      emptyCount: empties,
      emptyTrend: `${empties} empty units`,
      overstayCount: overstays,
      overstayTrend: `${overstays} >7 days`,
    };
  });

  // Type Distribution: Export, Import, Empty (Real live proportions)
  public readonly typeDistributions = computed<InventoryTypeDistribution[]>(() => {
    const list = this.containers();
    const exp = list.filter((c) => c.cargoType === 'Export').length;
    const imp = list.filter((c) => c.cargoType === 'Import').length;
    const emp = list.filter((c) => c.cargoType === 'Empty' || c.fullEmpty === 'Empty').length;

    const sum = exp + imp + emp || list.length || 1;
    const expPct = +((exp / sum) * 100).toFixed(1);
    const impPct = +((imp / sum) * 100).toFixed(1);
    const empPct = +Math.max(0, 100 - expPct - impPct).toFixed(1);

    return [
      { type: 'Export', count: exp, percent: expPct, color: '#2563eb' },
      { type: 'Import', count: imp, percent: impPct, color: '#10b981' },
      { type: 'Empty', count: emp, percent: empPct, color: '#8b5cf6' },
    ];
  });

  // Location Utilization: Yard and Gate (Calculated from actual container count)
  public readonly locationUtilizations = computed<LocationUtilizationItem[]>(() => {
    const totalInYard = this.containers().length;
    const yardCapacity = Math.max(100, totalInYard * 2);
    const yardPercent = Math.min(100, Math.round((totalInYard / yardCapacity) * 100));

    const gateOccupied = totalInYard;
    const gateCapacity = Math.max(50, totalInYard * 2);
    const gatePercent = Math.min(100, Math.round((gateOccupied / gateCapacity) * 100));

    return [
      {
        location: 'Yard',
        percent: yardPercent,
        occupied: totalInYard,
        capacity: yardCapacity,
        color: '#0069bc',
        icon: 'warehouse',
      },
      {
        location: 'Gate',
        percent: gatePercent,
        occupied: gateOccupied,
        capacity: gateCapacity,
        color: '#10b981',
        icon: 'sensor_door',
      },
    ];
  });

  // Paginated containers
  public readonly paginatedContainers = computed<ContainerInventoryItem[]>(() => {
    if (this.serverPaged() && this.serverPage()) return this.serverPage()!.items;
    const list = this.filteredContainers();
    const page = this.displayPage();
    const size = this.pageSize();
    const start = (page - 1) * size;
    return list.slice(start, start + size);
  });

  /** Current page clamped to the last page, so a shrinking list (tab switch, filter) never shows an empty page. */
  public readonly displayPage = computed<number>(() => Math.min(this.currentPage(), this.totalPages()));

  // Total pages
  public readonly totalPages = computed<number>(() => {
    const total = this.listTotal();
    const size = this.pageSize();
    return Math.max(1, Math.ceil(total / size));
  });

  // 1-based start item index on current page
  public readonly pageStart = computed<number>(() => {
    const total = this.listTotal();
    if (total === 0) return 0;
    return (this.currentPage() - 1) * this.pageSize() + 1;
  });

  // 1-based end item index on current page
  public readonly pageEnd = computed<number>(() => {
    const total = this.listTotal();
    return Math.min(this.currentPage() * this.pageSize(), total);
  });

  // Actions
  public selectContainer(c: ContainerInventoryItem): void {
    this.selectedContainer.set(c);
    this.isDrawerOpen.set(true);
  }

  public openDrawer(c: ContainerInventoryItem): void {
    this.selectedContainer.set(c);
    this.isDrawerOpen.set(true);
  }

  public closeDrawer(): void {
    this.isDrawerOpen.set(false);
  }

  public openMoveModal(c: ContainerInventoryItem): void {
    this.selectedContainer.set(c);
    this.isMoveModalOpen.set(true);
  }

  public closeMoveModal(): void {
    this.isMoveModalOpen.set(false);
  }

  public toggleStar(id: string, event: MouseEvent): void {
    event.stopPropagation();
    const target = this.containers().find((c) => c.id === id) ?? this.serverPage()?.items.find((c) => c.id === id);
    this.containers.update((items) => items.map((c) => (c.id === id ? { ...c, isStarred: !c.isStarred } : c)));
    this.serverPage.update((p) => p && { ...p, items: p.items.map((c) => (c.id === id ? { ...c, isStarred: !c.isStarred } : c)) });
    if (target) this.api.star(target.containerNo, !target.isStarred).subscribe({ error: () => {} });
  }

  public setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }

  public setPageSize(size: number): void {
    this.pageSize.set(size);
    this.currentPage.set(1);
  }

  public setSearchQuery(q: string): void {
    this.filter.update((f) => ({ ...f, searchQuery: q }));
    this.currentPage.set(1);
  }

  /**
   * Add Container (one): POST /inventory/containers. Nothing is shown until the API has it; then the table page and the
   * KPI cards reload so the new container appears like any other. Errors go back to the form.
   */
  public addInventory(formData: AddInventoryFormData): Observable<unknown> {
    return this.api.addContainer(containerBody(formData)).pipe(
      tap(() => {
        this.reloadAfterAdd();
        this.showToast(`Container ${formData.containerNo} added to the inventory.`);
      }),
    );
  }

  /**
   * Bulk upload: POST /inventory/containers/bulk with up to 500 rows per request (more are sent in turn). The API saves
   * each row on its own and answers per row (rowNo, ok, error), which is reported through onEach. If the server has no
   * bulk route yet (404 / 405 / 501) the rows are sent one by one instead. The table reloads once at the end.
   */
  public addInventoryBulk(rows: BulkRow[], onEach?: (r: BulkAddResult) => void, fileName?: string): Observable<BulkAddResult[]> {
    const chunks: BulkRow[][] = [];
    for (let i = 0; i < rows.length; i += BULK_MAX) chunks.push(rows.slice(i, i + BULK_MAX));
    let oneByOne = false;
    return from(chunks).pipe(
      concatMap((chunk) => (oneByOne ? this.addOneByOne(chunk, onEach) : this.addChunk(chunk, fileName, onEach, () => (oneByOne = true)))),
      toArray(),
      map((parts) => parts.flat()),
      tap((results) => {
        if (results.some((r) => r.ok)) this.reloadAfterAdd();
      }),
    );
  }

  /** One POST /bulk for up to 500 rows; a row the API leaves out of its results is counted as failed. */
  private addChunk(chunk: BulkRow[], fileName: string | undefined, onEach: ((r: BulkAddResult) => void) | undefined, noRoute: () => void): Observable<BulkAddResult[]> {
    const items = chunk.map((r) => ({ rowNo: r.rowNo, ...containerBody(r.data) }));
    return this.api.addContainersBulk({ ...(fileName ? { fileName } : {}), items }).pipe(
      map((res) => {
        const list: any[] = Array.isArray(res?.results) ? res.results : Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
        return chunk.map((r): BulkAddResult => {
          const no = r.data.containerNo.toUpperCase();
          const hit = list.find((x) => Number(x?.rowNo) === r.rowNo) ?? list.find((x) => String(x?.containerNo ?? '').toUpperCase() === no);
          if (!hit) return { rowNo: r.rowNo, containerNo: r.data.containerNo, ok: false, error: 'The server sent no result for this row.' };
          const ok = hit.ok === true || hit.success === true || /^(added|created|ok|success)$/i.test(String(hit.status ?? ''));
          return { rowNo: r.rowNo, containerNo: r.data.containerNo, ok, error: ok ? '' : String(hit.error ?? hit.message ?? 'Not added.') };
        });
      }),
      tap((results) => results.forEach((x) => onEach?.(x))),
      catchError((err) => {
        if ([404, 405, 501].includes(err?.status)) {
          noRoute();
          return this.addOneByOne(chunk, onEach);
        }
        const error = saveError(err);
        const failed = chunk.map((r): BulkAddResult => ({ rowNo: r.rowNo, containerNo: r.data.containerNo, ok: false, error }));
        failed.forEach((x) => onEach?.(x));
        return of(failed);
      }),
    );
  }

  /** Fallback while the bulk route is missing: POST /inventory/containers once per row, 3 at a time. */
  private addOneByOne(chunk: BulkRow[], onEach?: (r: BulkAddResult) => void): Observable<BulkAddResult[]> {
    return from(chunk).pipe(
      mergeMap(
        (r) =>
          this.api.addContainer(containerBody(r.data)).pipe(
            map((): BulkAddResult => ({ rowNo: r.rowNo, containerNo: r.data.containerNo, ok: true, error: '' })),
            catchError((err) => of<BulkAddResult>({ rowNo: r.rowNo, containerNo: r.data.containerNo, ok: false, error: saveError(err) })),
            tap((x) => onEach?.(x)),
          ),
        3,
      ),
      toArray(),
    );
  }

  /**
   * Container Detail > Edit: PUT /inventory/containers/{no} with the container's basic data. When the number changes the
   * backend is to rename it on every screen (gate visits, inventory, tasks, yard map, yard events); `reason` goes in its
   * audit. The table and cards reload after a save.
   */
  public updateContainer(no: string, data: AddInventoryFormData, reason: string): Observable<unknown> {
    const { yardStatus: _ys, yardSlot: _slot, ...basic } = containerBody(data) as Record<string, unknown>;
    return this.api
      .updateContainer(no, {
        ...basic,
        isHazardous: !!data.isHazardous,
        ...(no.replace(/\s+/g, '').toUpperCase() !== data.containerNo ? { previousContainerNo: no } : {}),
        ...(reason ? { reason } : {}),
      })
      .pipe(tap(() => this.reloadAfterAdd()));
  }

  /** New containers show in the table and the KPI cards. */
  private reloadAfterAdd(): void {
    this.loadPage();
    this.loadOverview();
  }

  /**
   * POST /inventory/containers/{no}/moves, and the screen follows once the API accepts it. A refused move (e.g. 409
   * "MSCU1234567 is on Customs Hold (HOLD…)") leaves the container where it was and shows the API's message.
   */
  public moveContainer(id: string, newLocation: { block: string; row: string; bay: string; tier: string }): void {
    const moved = this.containers().find((c) => c.id === id);
    if (!moved || moved.id.startsWith(DEMO_PREFIX)) return this.applyMove(id, newLocation);
    this.api.move(moved.containerNo, { toBlock: newLocation.block, toRow: newLocation.row, toBay: newLocation.bay, toTier: newLocation.tier }).subscribe({
      next: () => this.applyMove(id, newLocation),
      error: (e) => {
        const msg = e?.error?.message ?? (typeof e?.error === 'string' ? e.error : '');
        this.showToast(msg || `${moved.containerNo} could not be moved. Please try again.`);
        this.closeMoveModal();
      },
    });
  }

  private applyMove(id: string, newLocation: { block: string; row: string; bay: string; tier: string }): void {
    const locString = 'In Yard';
    const now = new Date();
    const formatted = `${now.getDate()} May 2025 ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

    this.containers.update((items) =>
      items.map((c) =>
        c.id === id
          ? {
              ...c,
              currentLocation: locString,
              block: newLocation.block,
              row: newLocation.row,
              bay: newLocation.bay,
              tier: newLocation.tier,
              lastAction: `Moved within Yard (${newLocation.block}/${newLocation.row})`,
              lastUpdated: formatted,
            }
          : c,
      ),
    );

    const sel = this.selectedContainer();
    if (sel && sel.id === id) {
      this.selectedContainer.set({
        ...sel,
        currentLocation: locString,
        block: newLocation.block,
        row: newLocation.row,
        bay: newLocation.bay,
        tier: newLocation.tier,
        lastAction: `Moved within Yard (${newLocation.block}/${newLocation.row})`,
        lastUpdated: formatted,
      });
    }

    this.showToast(`Relocated container to ${locString}`);
    this.closeMoveModal();
  }

  public toggleHold(id: string, holdType: string): void {
    this.containers.update((items) =>
      items.map((c) => {
        if (c.id === id) {
          const isCurrentlyHeld = c.yardStatus === 'Hold';
          return {
            ...c,
            yardStatus: isCurrentlyHeld ? 'In Yard' : 'Hold',
            holds: isCurrentlyHeld ? '-' : holdType || 'Customs Hold',
            lastAction: isCurrentlyHeld ? 'Hold Removed' : 'Hold Placed',
            lastUpdated: 'Just now',
          };
        }
        return c;
      }),
    );
    this.showToast(`Hold status toggled for container.`);
  }

  public showToast(msg: string): void {
    this.toastMessage.set(msg);
    setTimeout(() => {
      if (this.toastMessage() === msg) {
        this.toastMessage.set(null);
      }
    }, 4000);
  }
}