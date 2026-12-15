import { CommonModule } from '@angular/common';
import { LiveRefreshService } from 'core/services/live-refresh.service';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { LocalizationService } from 'core/services/localization.service';
import { AuthService } from 'core/services/auth/auth.service';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { InventoryService } from 'shared/services/inventory.service';
import { AddInventoryFormData, ContainerInventoryItem } from 'shared/types/inventory/inventory.interface';
import { AddInventoryModalComponent } from './components/add-inventory-modal/add-inventory-modal.component';
import { BulkUploadModalComponent } from './components/bulk-upload-modal/bulk-upload-modal.component';
import { InventoryDwellService } from './inventory-dwell.service';
import { InventoryStoreService } from './inventory-store.service';
import { conditionOf, fmtDateTime, hasHold, isGateOut, KIND_COLORS, kindOf, lifecycleOf, locationCode, sizeLabel, statusOf, typeCounts, typeLabel, Lifecycle, RowStatus } from 'shared/types/inventory/inventory-view';
import { MoveContainerModalComponent } from './components/move-container-modal/move-container-modal.component';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { DatePickerComponent } from 'shared/components/molecules/date-picker/date-picker.component';
import { DateRangePickerComponent } from 'shared/components/molecules/date-picker/date-range-picker.component';
import { TimeRangePickerComponent, timeOf, timedRange, withTime } from 'shared/components/molecules/date-picker/time-range-picker.component';
import { DropdownComponent } from 'shared/components/molecules/dropdown/dropdown.component';
import { FilterApplyEvent, FilterField, FilterValues } from 'shared/components/molecules/filter-panel/filter-panel.component';
import { TranslatePipe } from 'shared/pipes';
import { SortHeaderComponent } from 'shared/components/atoms/sort-header/sort-header.component';
import { DWELL_BUCKETS } from 'shared/utility/dwell-tiers';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    SortHeaderComponent,
    AddInventoryModalComponent,
    BulkUploadModalComponent,
    MoveContainerModalComponent,
    PaginationComponent,
    DatePickerComponent,
    DateRangePickerComponent,
    TimeRangePickerComponent,
    DropdownComponent,
    TranslatePipe,
  ],
  templateUrl: './inventory.component.html',
  styleUrls: ['./inventory.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventoryComponent {
  public readonly inventoryService = inject(InventoryService);
  public readonly auth = inject(AuthService);
  public readonly store = inject(InventoryStoreService);
  private readonly router = inject(Router);
  private readonly i18n = inject(LocalizationService);

  // Row helpers for the Screen 01 columns
  public readonly statusOf = statusOf;
  /** On hold per the API row (activeHoldCount / activeHoldTypes / holds; kept up to date after create and release). */
  public readonly hasHold = (c: ContainerInventoryItem): boolean => hasHold(c);
  /** "+" before the container number (customs officers): opens Create Hold for that row. Not for gated-out rows, which the API cannot hold. */
  public readonly canHoldFromList = (c: ContainerInventoryItem): boolean => this.store.canManageHolds() && !isGateOut(c) && c.yardStatus !== 'Gate Out';
  public readonly conditionOf = conditionOf;
  public readonly locationCode = locationCode;
  /** Customer and CHA from the inventory API; '—' when neither is recorded (never the truck driver). */
  public readonly customerCha = (c: ContainerInventoryItem): string => [c.customerName, c.cha].filter((v) => !!v).join(' / ') || '—';
  /** Eye icon in the title row: show or hide the analytics cards. */
  /** Cards and charts start hidden; the eye button shows them. */
  public readonly showCards = signal(false);
  public readonly lifecycleOf = lifecycleOf;
  public readonly sizeLabel = sizeLabel;
  public readonly typeLabel = typeLabel;

  public lifecycleClass(s: Lifecycle): string {
    const tone: Record<Lifecycle, string> = {
      'Gate In': 'border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300',
      'In Yard': 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
      Overstay: 'border border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300',
      'Location Updated': 'border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
      'Gate Out': 'border border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950/60 dark:text-purple-300',
    };
    return tone[s];
  }
  public readonly gateIn = (c: ContainerInventoryItem): string => fmtDateTime(c.arrivalDate || c.lastUpdated);
  public readonly fmtDateTime = fmtDateTime;

  public readonly searchFocus = signal<boolean>(false);
  public readonly rowMenu = signal<string>('');
  /** Screen position of the open row menu. It is fixed to the screen so the table's scroll area cannot clip it. */
  public readonly rowMenuPos = signal<{ top?: number; bottom?: number; right: number }>({ right: 0 });

  constructor() {
    const inv = this.inventoryService;
    // Table: always one page of GET /inventory/containers/records with every filter applied on the server.
    // KPI cards (summary + counts + gate counts) are asked for right after the first table page, so the table's call
    // is not queued behind them. Every container (all pages of 200) is fetched only for filters the server cannot apply.
    let first = true;
    effect(() => {
      // Any filter, page or site change: the query changes, one page is asked for.
      inv.tableQuery();
      this.auth.selectedSiteId(); this.auth.selectedClientId();
      untracked(() => {
        inv.loadPage();
        if (first) (first = false), inv.loadOverview();
      });
    });
    // Live data: the KPI cards and this table page reload quietly (saves, task / gate activity, every 30 s).
    inject(LiveRefreshService)
      .watch()
      .subscribe(() => {
        if (!inv.serverPaged()) return; // the every-container view reloads on Refresh only (many pages)
        inv.loadOverview(true);
        inv.loadPage(true, true);
      });
    // Close the open row menu on an outside click, any scroll or a resize, since it no longer moves with its row.
    const close = () => this.rowMenu() && this.rowMenu.set('');
    document.addEventListener('scroll', close, true);
    document.addEventListener('click', close);
    window.addEventListener('resize', close);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('scroll', close, true);
      document.removeEventListener('click', close);
      window.removeEventListener('resize', close);
    });
  }

  /** Opens the menu under the 3-dots button, or above it when there is not enough room below (last rows). */
  public toggleRowMenu(e: MouseEvent, id: string): void {
    if (this.rowMenu() === id) return this.rowMenu.set('');
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const right = window.innerWidth - r.right;
    const room = window.innerHeight - r.bottom;
    this.rowMenuPos.set(room < 240 ? { bottom: window.innerHeight - r.top + 4, right } : { top: r.bottom + 4, right });
    this.rowMenu.set(id);
  }

  /** Quick filter bar: options come from the loaded containers so they match the data. */
  public readonly quickFilters = computed(() => {
    const list = this.inventoryService.containers();
    const lookups = this.inventoryService.lookups();
    // Options in the loaded containers plus those from GET /inventory/lookups.
    const uniq = (f: (c: ContainerInventoryItem) => string | undefined, extra: string[]) =>
      ['All', ...[...new Set([...list.map(f), ...extra].filter((v): v is string => !!v && v !== '-'))].sort()];
    return [
      { key: 'status' as const, label: this.i18n.translate('COMMON.STATUS'), options: ['All', 'In Yard', 'Overstay', 'Gate Out'] }, // Status filter: In Yard, Overstay, Gate Out only
      { key: 'cargo' as const, label: this.i18n.translate('INVENTORY.BY_CARGO'), options: ['All', 'Import', 'Export', 'Empty', 'Hazardous'] },
      { key: 'size' as const, label: this.i18n.translate('FILTER.SIZE'), options: ['All', '20', '40', '45'] },
      { key: 'type' as const, label: this.i18n.translate('FILTER.TYPE'), options: ['All', 'Dry', 'HC', 'Reefer', 'Tank'] },
      { key: 'line' as const, label: this.i18n.translate('FILTER.LINE'), options: uniq((c) => c.line, lookups.lines) },
      { key: 'block' as const, label: this.i18n.translate('FILTER.BLOCK'), options: uniq((c) => c.block, lookups.blocks) },
      { key: 'hold' as const, label: this.i18n.translate('INVENTORY.HOLD_STATUS'), options: ['All', 'Yes', 'No'] },
    ];
  });

  public translateOption(value: string): string {
    const map: Record<string, string> = {
      All: 'COMMON.ALL',
      Yes: 'COMMON.YES',
      No: 'COMMON.NO',
      'In Yard': 'STATUS.IN_YARD',
      Overstay: 'INVENTORY.OVERSTAY',
      'Gate Out': 'INVENTORY.GATE_OUT',
      Import: 'INVENTORY.IMPORT',
      Export: 'INVENTORY.EXPORT',
      Empty: 'INVENTORY.EMPTY',
      Hazardous: 'INVENTORY.HAZARDOUS',
    };
    return map[value] ? this.i18n.translate(map[value]) : value;
  }

  /** Quick Search dropdown: up to six matches by container, booking or BOE once two characters are typed. */
  public readonly suggestions = computed(() => {
    const q = this.inventoryService.filter().searchQuery.trim().toLowerCase().replace(/\s+/g, '');
    if (q.length < 2) return [];
    // The full list when it is loaded; else the server page (the search already goes to the API there).
    const inv = this.inventoryService;
    const list = inv.containers().length ? inv.containers() : (inv.serverPage()?.items ?? []);
    return list
      .filter((c) => [c.containerNo, c.bookingNo, c.blNumber].some((v) => v?.toLowerCase().replace(/\s+/g, '').includes(q)))
      .slice(0, 6);
  });

  public statusClass(s: RowStatus): string {
    const tone: Record<RowStatus, string> = {
      'In Yard': 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
      Import: 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
      Export: 'border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300',
      'Gate-Out': 'border border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950/60 dark:text-purple-300',
      Outbound: 'border border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900 dark:bg-orange-950/60 dark:text-orange-300',
      'Special Hold': 'border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300',
    };
    return tone[s];
  }

  /** Lets a click on a suggestion land before the dropdown hides. */
  public blurSearch(): void {
    setTimeout(() => this.searchFocus.set(false), 150);
  }

  public openDetail(c: ContainerInventoryItem): void {
    void this.router.navigate(['/inventory/container', c.containerNo]);
  }

  public requestMove(c: ContainerInventoryItem): void {
    if (this.store.canMove(c)) this.inventoryService.openMoveModal(c);
  }

  public locate(c: ContainerInventoryItem): void {
    void this.router.navigate(['/yard-map'], { queryParams: { q: c.containerNo } });
  }

  /** Donut segment being hovered; every other type fades. */
  public readonly hoverType = signal<string>('');
  public readonly hoverCount = computed(() => this.typeMix().segments.find((s) => s.type === this.hoverType())?.count ?? 0);

  /** Inventory by Type: counts per container kind (types the data does not have show 0). */
  public readonly typeMix = computed(() => {
    // Counts per type from GET /inventory/summary when it sends them (no full list needed); else from the containers
    // already loaded for other filters (the inventory records, like the table, not the gate-visit merge).
    const fromApi = typeCounts(this.inventoryService.counts()) ?? typeCounts(this.inventoryService.summary());
    const api = this.inventoryService.apiContainers();
    const list = api.length ? api : this.inventoryService.containers();
    const countOf = (type: string) => (fromApi ? (fromApi[type.toLowerCase()] ?? 0) : list.filter((c) => kindOf(c) === type).length);
    const total = fromApi ? Object.keys(KIND_COLORS).reduce((n, t) => n + countOf(t), 0) : list.length;
    let offset = 0;
    const segments = Object.entries(KIND_COLORS).map(([type, color]) => {
      const count = countOf(type);
      const percent = total ? +((count / total) * 100).toFixed(1) : 0;
      const seg = { type, color, count, percent, offset };
      offset += percent;
      return seg;
    });
    return { total, segments };
  });

  /** Dwell Time: real gate-visit data, as of the date picked above (now by default). */
  public readonly dwellBars = inject(InventoryDwellService).dwell;
  public readonly pageSizeOptions = [
    { value: 10, label: '10 per page' },
    { value: 25, label: '25 per page' },
    { value: 50, label: '50 per page' },
  ];

  public selectGateMode(mode: 'ALL' | 'GATE_IN' | 'GATE_OUT'): void {
    this.inventoryService.setGateMode(mode);
  }

  public selectKpiCard(kpi: string): void {
    this.inventoryService.selectKpiCard(kpi);
  }

  public readonly sortOptions = computed(() => [
    { label: this.i18n.translate('INVENTORY.SORT_DATE_DESC'), value: 'date-desc' },
    { label: this.i18n.translate('INVENTORY.SORT_DATE_ASC'), value: 'date-asc' },
    { label: this.i18n.translate('INVENTORY.SORT_CONTAINER_ASC'), value: 'container-asc' },
    { label: this.i18n.translate('INVENTORY.SORT_CONTAINER_DESC'), value: 'container-desc' },
    { label: this.i18n.translate('FILTER.SIZE'), value: 'size' },
    { label: this.i18n.translate('TABLE.LOCATION'), value: 'location' },
  ]);

  /** Panel fields, in the order the old quick-filter bar showed them, then container no, location and dates. */
  public readonly filterFields = computed<FilterField[]>(() => [
    ...this.quickFilters().map((f) => ({ key: 'q_' + f.key, label: f.label, type: 'select' as const, options: f.options.map((o) => ({ label: this.translateOption(o), value: o })) })),
    { key: 'containerNo', label: this.i18n.translate('TABLE.CONTAINER_NO'), type: 'text', placeholder: this.i18n.translate('INVENTORY.CONTAINER_EXAMPLE') },
    {
      key: 'location',
      label: this.i18n.translate('TABLE.LOCATION'),
      type: 'select',
      options: [
        { label: this.i18n.translate('INVENTORY.ALL_LOCATIONS'), value: 'All' },
        { label: this.i18n.translate('STATUS.IN_YARD'), value: 'In Yard' },
        { label: this.i18n.translate('INVENTORY.GATE_OUT'), value: 'Gate Out' },
      ],
    },
    {
      key: 'dwell',
      label: this.i18n.translate('INVENTORY.DWELL_DAYS'),
      type: 'select',
      options: [{ label: this.i18n.translate('COMMON.ALL'), value: 'All' }, ...DWELL_BUCKETS.map((b) => ({ label: this.i18n.translate('INVENTORY.N_DAYS_RANGE', { range: b.label }), value: b.label }))],
    },
    { key: 'date', label: this.i18n.translate('COMMON.DATE'), type: 'date' },
    { key: 'range', label: this.i18n.translate('INVENTORY.DATE_RANGE'), type: 'daterange' },
    { key: 'time', label: this.i18n.translate('INVENTORY.TIME_RANGE'), type: 'timerange' },
  ]);

  public readonly filterValues = computed<FilterValues>(() => {
    const s = this.inventoryService;
    const q = s.quick();
    return {
      q_status: q.status, q_size: q.size, q_type: q.type, q_line: q.line, q_block: q.block, q_hold: q.hold, q_cargo: q.cargo ?? 'All',
      containerNo: s.containerFilter(),
      location: s.locationFilter(),
      dwell: s.dwellFilter(),
      date: s.dateFilter(),
      // Dates and the separate Time range are shown apart; they are put together on Apply.
      rangeFrom: withTime(s.rangeFrom(), ''),
      rangeTo: withTime(s.rangeTo(), ''),
      timeFrom: timeOf(s.rangeFrom()),
      timeTo: timeOf(s.rangeTo()),
    };
  });

  // Inline filter panel (toggled by the Filters button); edits are drafted and only applied on Apply.
  public readonly showFilters = signal<boolean>(false);
  public readonly draft = signal<FilterValues>({});
  public readonly draftSort = signal<string>('date-desc');
  public readonly activeFilterCount = computed<number>(() => Object.values(this.filterValues()).filter((v) => v && v !== 'All').length);

  public toggleFilters(): void {
    if (!this.showFilters()) {
      this.draft.set({ ...this.filterValues() });
      this.draftSort.set(this.inventoryService.sortBy());
    }
    this.showFilters.update((v) => !v);
  }

  public setDraft(key: string, value: string): void {
    this.draft.update((d) => {
      const next = { ...d, [key]: value ?? '' };
      // A single date and a date range can't both apply: picking one clears the other.
      if (value && key === 'date') next['rangeFrom'] = next['rangeTo'] = '';
      if (value && (key === 'rangeFrom' || key === 'rangeTo')) next['date'] = '';
      return next;
    });
  }

  public applyDraft(): void {
    const values = Object.fromEntries(Object.entries(this.draft()).filter(([, v]) => v && v !== 'All').map(([k, v]) => [k, v.trim()]));
    this.onFilterApply({ values, sort: this.draftSort() });
    this.showFilters.set(false);
  }

  public clearFilters(): void {
    this.draft.set({});
    this.draftSort.set('date-desc');
    this.onFilterApply({ values: {}, sort: 'date-desc' });
    this.showFilters.set(false);
  }

  public onFilterApply(e: FilterApplyEvent): void {
    const s = this.inventoryService;
    const v = e.values;
    s.containerFilter.set(v['containerNo'] ?? '');
    s.sizeFilter.set('');
    for (const k of ['status', 'size', 'type', 'line', 'block', 'hold', 'cargo'] as const) s.setQuick(k, v['q_' + k] || 'All');
    s.locationFilter.set(v['location'] ?? '');
    s.dwellFilter.set(v['dwell'] ?? '');
    s.sortBy.set(e.sort || 'date-desc');
    const timed = timedRange(v['date'] ?? '', v['rangeFrom'] ?? '', v['rangeTo'] ?? '', v['timeFrom'] ?? '', v['timeTo'] ?? '');
    if (timed) {
      s.setDateRange(timed.from, timed.to); // From time on the first day, To time on the last
    } else if (!v['date'] && (v['rangeFrom'] || v['rangeTo'])) {
      s.setDateRange(v['rangeFrom'] ?? '', v['rangeTo'] ?? '');
    } else {
      s.rangeFrom.set('');
      s.rangeTo.set('');
      s.setDateFilter(v['date'] ?? '');
    }
  }

  public resetFilters(): void {
    this.inventoryService.selectedKpiFilter.set('All');
    this.inventoryService.setGateMode('ALL');
    this.inventoryService.setSearchQuery('');
    this.onFilterApply({ values: {}, sort: 'date-desc' });
  }

  public openAddModal(): void {
    this.inventoryService.isAddModalOpen.set(true);
  }

  public closeAddModal(): void {
    this.inventoryService.isAddModalOpen.set(false);
  }

  /** The form saves through the API itself; nothing more to do once it reports the container added. */
  public handleSaveInventory(_data: AddInventoryFormData): void {}

  /** Add Containers menu: one container (form) or many (Excel bulk upload). */
  public readonly addMenuOpen = signal(false);
  public readonly bulkOpen = signal(false);
  public openAddOne(): void {
    this.addMenuOpen.set(false);
    this.inventoryService.isAddModalOpen.set(true);
  }
  public openBulk(): void {
    this.addMenuOpen.set(false);
    this.bulkOpen.set(true);
  }

  public openMoveModal(c: ContainerInventoryItem, event?: MouseEvent): void {
    event?.stopPropagation();
    this.inventoryService.openMoveModal(c);
  }

  public closeMoveModal(): void {
    this.inventoryService.closeMoveModal();
  }

  public handleMove(evt: { id: string; location: { block: string; row: string; bay: string; tier: string } }): void {
    this.inventoryService.moveContainer(evt.id, evt.location);
  }


  public refresh(): void {
    const inv = this.inventoryService;
    // Paged table: reload the KPI cards and this page only; with other filters the full list is in use, so reload that.
    if (inv.serverPaged()) {
      inv.loadOverview();
      inv.loadPage(true);
    } else inv.loadLiveGateData(inv.activeGateMode());
    this.inventoryService.showToast(this.i18n.translate('INVENTORY.LIVE_REFRESHED'));
  }

  /** A column header was clicked: every matching container is sorted by it (see InventoryService.sortsAll), from page 1. */
  public setSort(sort: string): void {
    this.inventoryService.sortBy.set(sort);
    this.draftSort.set(sort);
    this.inventoryService.setPage(1);
  }

  public setPage(page: number): void {
    this.inventoryService.setPage(page);
  }

  public setPageSize(size: number): void {
    this.inventoryService.setPageSize(size);
  }

  public printReport(): void {
    window.print();
  }
}