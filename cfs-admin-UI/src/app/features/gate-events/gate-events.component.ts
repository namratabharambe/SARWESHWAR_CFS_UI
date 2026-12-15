import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, HostListener, inject, OnInit, signal } from '@angular/core';
import { LiveRefreshService } from 'core/services/live-refresh.service';
import { FormsModule } from '@angular/forms';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { catchError, filter, forkJoin, map, of, skip, Observable } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { GateEventsActions } from './gate-events-layout/gate-events-layout.component';
import { containerUnread, demoBookingNo, demoGatePass, demoTaskId, stableHash } from './gate-events.util';
import { TranslatePipe } from 'shared/pipes';
import {
  GatePhotoStripComponent,
  GateCameraPhoto,
  ConfidenceBadgeComponent,
  StatusBadgeComponent,
} from 'shared/components';
import { DatePickerComponent } from 'shared/components/molecules/date-picker/date-picker.component';
import { DateRangePickerComponent } from 'shared/components/molecules/date-picker/date-range-picker.component';
import { TimeRangePickerComponent, timeOf, timedRange, withTime } from 'shared/components/molecules/date-picker/time-range-picker.component';
import { DropdownComponent } from 'shared/components/molecules/dropdown/dropdown.component';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { ImageViewerComponent } from 'shared/components/molecules/image-viewer/image-viewer.component';
import { FilterApplyEvent, FilterField, FilterValues } from 'shared/components/molecules/filter-panel/filter-panel.component';
import { GateEventDetailComponent } from './components/gate-event-detail/gate-event-detail.component';
import { ArrivalDetailsComponent } from './components/arrival-details/arrival-details.component';
import { DepartureValidationComponent } from './components/departure-validation/departure-validation.component';
import { OcrCorrection, ReviewCorrectionComponent } from './components/review-correction/review-correction.component';
import { EXCEPTION_TABS, ExceptionTab, GateIssue, inboundIssues, outboundIssues } from './gate-exceptions';
import { ManualGateEntryComponent } from './components/manual-gate-entry/manual-gate-entry.component';
import { NonErpContainerComponent } from './components/non-erp-container/non-erp-container.component';
import { GateEventService } from 'shared/services/gate-event.service';
import { LocalizationService } from 'core/services/localization.service';
import { AuthService } from 'core/services/auth/auth.service';
import { DashboardService } from 'app/features/dashboard/services/dashboard.service';
import { apiError } from 'app/features/tasks/task-store';
import { environment } from 'environment/environment';
import { SortHeaderComponent } from 'shared/components/atoms/sort-header/sort-header.component';
import { SortValue, sortRows } from 'shared/utility/table-sort.util';
import {
  GateEventDetailDto,
  GateEventCaptureRequest,
  VisitListItemDto,
  VisitsPagedResponse,
  GateCountsResponse,
} from 'shared/types/gate-event/gate-event.interface';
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
  ALL_EVENTS_FROM,
} from 'shared/utility/date-filter.util';

export type GateDirection = 'IN' | 'OUT';
export type EventStatus = 'Verified' | 'Review';

/** Inbound Truck Queue (PN120 board M09, screen 2). */
/** One day in ms: the window of the 24 Hrs KPI cards. */
const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * eventFrom when no date is picked: before any record, so the list is still by event time (newest capturedAt first).
 * Without it the API sorts visits by the day they were created, and a gate-out today of a container that came in
 * days ago sits pages down.
 */
export { ALL_EVENTS_FROM };

export type QueueTab = 'all' | 'queued' | 'processing' | 'review' | 'exceptions';
export type QueueStatus = 'Processed' | 'OCR Review' | 'Exception';

/** Departure Request List (PN120 board M09, screen 8). */
export type DepartureTab = 'all' | 'ready' | 'progress' | 'completed' | 'review';

/**
 * Truck Queue status from real data. Exception: no container number read, or damage flagged.
 * OCR Review: marked for review or OCR confidence under 90%. Otherwise Processed.
 * Queued / Processing need a gate queue state the API doesn't send yet.
 */
export function queueStatus(e: { containerNo: string; damageFlag: boolean; status: EventStatus; confidence: number }): QueueStatus {
  if (containerUnread(e.containerNo) || e.damageFlag) return 'Exception';
  if (e.status === 'Review' || e.confidence < 90) return 'OCR Review';
  return 'Processed';
}

export type { GateCameraPhoto };

/** Size filter options (same on every Gate Events page). */
const SIZE_OPTIONS = ['20 FT', '40 FT', '45 FT'];
/** Container length in feet from labels like "40 FT", "40' HC" or "2x 20 FT". */
const sizeFeet = (s: string | undefined): string => s?.match(/\d{2}/)?.[0] ?? '';

export interface ActiveLightboxGallery {
  photos: GateCameraPhoto[];
  currentIndex: number;
  eventTitle?: string;
}

export interface GateContainerRecord {
  index: number;
  containerNo: string;
  size: string;
  isoCode: string;
  confidence: number;
  tareWeight: string;
  sealNo1: string;
  sealNo2: string;
  customSealNo: string;
  cargoType: string;
  fullOrEmpty: string;
  location: string;
  condition: string;
  damageFlag: boolean;
  photos: GateCameraPhoto[];
}

export interface GateEventItem {
  id: string;
  eventTime: string;
  createdAt?: string;
  formattedCreatedAt?: string;
  timestamp: number;
  gate: string;
  direction: GateDirection;
  truckNo: string;
  containerNo: string;
  size: string;
  isDualContainer: boolean;
  containers: GateContainerRecord[];
  ocrResult: string;
  confidence: number;
  driver: string;
  status: EventStatus;
  damageFlag: boolean;
  photos: GateCameraPhoto[];
  notes?: string;
  rawDto?: GateEventDetailDto;
  rawVisit?: VisitListItemDto;
}


@Component({
  selector: 'app-gate-events',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TranslatePipe,
    GateEventDetailComponent,
    ArrivalDetailsComponent,
    DepartureValidationComponent,
    ReviewCorrectionComponent,
    ImageViewerComponent,
    ManualGateEntryComponent,
    NonErpContainerComponent,
    DatePickerComponent,
    DateRangePickerComponent,
    TimeRangePickerComponent,
    DropdownComponent,
    StatusBadgeComponent,
    PaginationComponent,
    SortHeaderComponent,
  ],
  templateUrl: './gate-events.component.html',
  styleUrls: ['./gate-events.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GateEventsComponent implements OnInit {
  private readonly gateEventService = inject(GateEventService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly dashboardService = inject(DashboardService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly locationSvc = inject(Location);
  private readonly i18n = inject(LocalizationService);

  public readonly gateMode = signal<'all' | 'in' | 'out'>('all');
  public readonly selectedKpiFilter = signal<string>('All');
  public readonly isNonErpView = signal<boolean>(false);
  public readonly events = signal<GateEventItem[]>([]);
  public readonly isLoading = signal<boolean>(false);
  public readonly activeTab = signal<'all' | 'arrivals' | 'departures'>('all');
  public readonly cycleFilter = signal<string>('All');
  public readonly directionFilter = signal<string>('All');
  public readonly gateFilter = signal<string>('All');
  public readonly confidenceFilter = signal<string>('All');
  public readonly dateFilter = signal<string>('');
  public readonly searchQuery = signal<string>('');

  // Filter panel state (date + direction reuse dateFilter / cycleFilter above)
  public readonly containerFilter = signal<string>('');
  public readonly sizeFilter = signal<string>('');
  public readonly statusFilter = signal<string>('');
  public readonly rangeFrom = signal<string>('');
  public readonly rangeTo = signal<string>('');
  public readonly sortBy = signal<string>('date-desc');

  public readonly sortOptions = computed(() => [
    { label: this.i18n.translate('GATE_EVENTS.SORT_DATE_DESC'), value: 'date-desc' },
    { label: this.i18n.translate('GATE_EVENTS.SORT_DATE_ASC'), value: 'date-asc' },
    { label: this.i18n.translate('GATE_EVENTS.SORT_CONTAINER_ASC'), value: 'container-asc' },
    { label: this.i18n.translate('GATE_EVENTS.SORT_CONTAINER_DESC'), value: 'container-desc' },
    { label: this.i18n.translate('GATE_EVENTS.SORT_DIR_CYCLE'), value: 'direction' },
    { label: this.i18n.translate('FILTER.SIZE'), value: 'size' },
    { label: this.i18n.translate('COMMON.STATUS'), value: 'status' },
  ]);

  public readonly filterFields = computed<FilterField[]>(() => {
    // Direction is a filter only on the "All" tab; Gate In / Gate Out tabs already fix it.
    const onAllTab = this.gateMode() === 'all';
    const fields: FilterField[] = [
      { key: 'date', label: this.i18n.translate('GATE_EVENTS.FILTER_DATE'), type: 'date' },
      { key: 'range', label: this.i18n.translate('FILTER.DATE_RANGE'), type: 'daterange' },
      { key: 'timeRange', label: this.i18n.translate('GATE_EVENTS.TIME_RANGE'), type: 'timerange' },
      { key: 'containerNo', label: this.i18n.translate('GATE_EVENTS.COL_CONTAINER'), type: 'text', placeholder: 'e.g. MSCU1234567' },
      ...(onAllTab ? [{
        key: 'direction',
        label: this.i18n.translate('GATE_EVENTS.SORT_DIR_CYCLE'),
        type: 'select',
        options: [
          { label: this.i18n.translate('GATE_EVENTS.ALL_DIRECTIONS'), value: 'All' },
          { label: this.i18n.translate('NAV.GATE_IN'), value: 'IN' },
          { label: this.i18n.translate('NAV.GATE_OUT'), value: 'OUT' },
        ],
      } as FilterField] : []),
      { key: 'size', label: this.i18n.translate('FILTER.SIZE'), type: 'select', options: [{ label: this.i18n.translate('GATE_EVENTS.ALL_SIZES'), value: 'All' }, ...SIZE_OPTIONS.map((x) => ({ label: x, value: x }))] },
      { key: 'confidence', label: this.i18n.translate('GATE_EVENTS.COL_CONFIDENCE'), type: 'select', options: this.confidenceOptions() },
      {
        key: 'status',
        label: this.i18n.translate('COMMON.STATUS'),
        type: 'select',
        options: [
          { label: this.i18n.translate('COMMON.ALL_STATUSES'), value: 'All' },
          { label: this.i18n.translate('GATE_EVENTS.STATUS_VERIFIED'), value: 'Verified' },
          { label: this.i18n.translate('GATE_EVENTS.IN_REVIEW'), value: 'Review' },
        ],
      },
    ];
    return fields;
  });

  public readonly filterValues = computed<FilterValues>(() => ({
    date: this.dateFilter(),
    rangeFrom: withTime(this.rangeFrom(), ''),
    rangeTo: withTime(this.rangeTo(), ''),
    timeFrom: timeOf(this.rangeFrom()),
    timeTo: timeOf(this.rangeTo()),
    containerNo: this.containerFilter(),
    direction: this.gateMode() === 'all' && this.cycleFilter() !== 'All' ? this.cycleFilter() : '',
    size: this.sizeFilter(),
    confidence: this.confidenceFilter() !== 'All' ? this.confidenceFilter() : '',
    status: this.statusFilter(),
  }));

  // Inline filter panel (toggled by the Filters tab); edits are drafted and only applied on Apply.
  public readonly showFilters = signal<boolean>(false);
  public readonly showExportMenu = signal<boolean>(false);
  public readonly draft = signal<FilterValues>({});
  public readonly draftSort = signal<string>('date-desc');
  public readonly activeFilterCount = computed<number>(
    () => Object.values(this.filterValues()).filter((v) => v && v !== 'All').length,
  );

  public toggleFilters(): void {
    if (!this.showFilters()) {
      this.draft.set({ ...this.filterValues() });
      this.draftSort.set(this.sortBy());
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
    const values = Object.fromEntries(
      Object.entries(this.draft()).filter(([, v]) => v && v !== 'All').map(([k, v]) => [k, v.trim()]),
    );
    this.onFilterApply({ values, sort: this.draftSort() });
    this.showFilters.set(false);
  }

  public resetFilters(): void {
    this.draft.set({});
    this.draftSort.set('date-desc');
    this.onFilterApply({ values: {}, sort: 'date-desc' });
    this.showFilters.set(false);
  }

  public readonly cycleOptions = [
    { value: 'All', label: 'All Cycles' },
    { value: 'IN', label: 'Gate In' },
    { value: 'OUT', label: 'Gate Out' },
  ];

  public readonly directionOptions = [
    { value: 'All', label: 'All Directions' },
    { value: 'IN', label: 'IN' },
    { value: 'OUT', label: 'OUT' },
  ];

  public readonly gateOptions = [
    { value: 'All', label: 'All Gates' },
    { value: 'GATE-01', label: 'GATE-01' },
    { value: 'GATE-02', label: 'GATE-02' },
    { value: 'GATE-03', label: 'GATE-03' },
  ];

  public readonly confidenceOptions = computed(() => [
    { value: 'All', label: this.i18n.translate('GATE_EVENTS.ALL_CONFIDENCE') },
    { value: 'High', label: this.i18n.translate('GATE_EVENTS.CONF_HIGH') },
    { value: 'Medium', label: this.i18n.translate('GATE_EVENTS.CONF_MEDIUM') },
    { value: 'Low', label: this.i18n.translate('GATE_EVENTS.CONF_LOW') },
  ]);

  public readonly pageSizeOptions = [
    { value: 10, label: '10 per page' },
    { value: 25, label: '25 per page' },
    { value: 50, label: '50 per page' },
  ];

  public readonly isGateInModalOpen = signal<boolean>(false);
  public readonly selectedIds = signal<Set<string>>(new Set());
  public readonly selectedEventForDetails = signal<GateEventItem | null>(null);
  public readonly alertMessage = signal<string>('');
  public readonly copyFeedback = signal<boolean>(false);
  public readonly exportDropdownOpen = signal<boolean>(false);
  public readonly activeLightboxGallery = signal<ActiveLightboxGallery | null>(null);

  public readonly activeLightboxPhoto = signal<{ title: string; url: string } | null>(null);

  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);

  /**
   * Arrival Details route (/gate-events/in/details[/:visitId]): shows one event in the detail view instead of
   * the list. Without a visit id it shows the latest arrival.
   */
  public readonly isDetailRoute = !!inject(ActivatedRoute, { optional: true })?.snapshot?.data?.['detail'];
  /** Which page of the section: main list, Exceptions (board 5 / 10) or Review & Manual Correction (board 6). */
  public readonly view: 'list' | 'exceptions' | 'review' = inject(ActivatedRoute, { optional: true })?.snapshot?.data?.['view'] ?? 'list';
  public readonly exceptionTab = signal<ExceptionTab>('all');
  public readonly detailState = signal<'loading' | 'missing' | 'ready'>('loading');
  private readonly layoutActions = inject(GateEventsActions, { optional: true });

  /** Order for ‹ ›: the section list's (shared by the layout), else this page's own list when opened directly. */
  private readonly detailOrder = computed<string[]>(() => {
    const shared = this.sharedOrder();
    return shared.length ? shared : this.filteredEvents().map((e) => this.visitIdOf(e));
  });
  private sharedOrder(): string[] {
    const a = this.layoutActions;
    return (this.gateMode() === 'out' ? a?.outboundOrder() : a?.inboundOrder()) ?? [];
  }
  private readonly detailPos = computed(() => {
    const cur = this.selectedEventForDetails();
    return cur ? this.detailOrder().indexOf(this.visitIdOf(cur)) : -1;
  });
  public readonly detailPrevId = computed(() => (this.detailPos() > 0 ? this.detailOrder()[this.detailPos() - 1] : null));
  public readonly detailNextId = computed(() => {
    const i = this.detailPos();
    return i >= 0 && i < this.detailOrder().length - 1 ? this.detailOrder()[i + 1] : null;
  });

  private visitIdOf(e: GateEventItem): string {
    return e.rawVisit?.visitId ?? e.id;
  }

  /** Inbound Truck Queue: selected status tab and the row whose Actions menu is open. */
  public readonly queueTab = signal<QueueTab>('all');
  public readonly departureTab = signal<DepartureTab>('all');
  public readonly openRowMenu = signal<string | null>(null);
  /** Only customs officers can put a container on hold from here (opens Customs Holds › New Hold). */
  public readonly canHold = computed(() => this.authService.isCustomsOfficer());
  public putOnHold(containerNo: string): void {
    this.openRowMenu.set(null);
    void this.router?.navigate(['/customs-holds'], { queryParams: { container: containerNo } });
  }
  public readonly menuPos = signal({ top: 0, left: 0 });

  /** Visits on the server for the current filters while paging server-side; null when every row is loaded. */
  private readonly serverTotal = signal<number | null>(null);
  /**
   * All tab with Direction "All": the number of events, Gate In total + Gate Out total. The API counts visits, and a
   * visit that came in and went out is 2 rows, so its totalCount is too low there. Null elsewhere (In / Out, Inbound,
   * Outbound: one row per visit, the API total is right).
   */
  public readonly allEventsTotal = signal<number | null>(null);
  private allEventsKey = '';
  private loadSeq = 0;

  /**
   * Filters the API can't apply. While any is set, every matching visit is loaded and paged in the browser.
   * Direction (Inbound / Outbound, All's In / Out filter) is not one: it goes to the API as eventType (see visitQuery).
   */
  public readonly needsAllRows = computed<boolean>(
    () =>
      this.view === 'exceptions' || // the Exceptions list is built from every row
      (this.gateMode() === 'in' && this.queueTab() !== 'all') ||
      (this.gateMode() === 'out' && this.departureTab() !== 'all') ||
      !!this.sizeFilter() ||
      !!this.statusFilter() ||
      this.confidenceFilter() !== 'All' ||
      this.sortBy() !== 'date-desc' ||
      // Gate In / Gate Out / Today cards go to the API (visitQuery); OCR Verified / In Review are checked here.
      this.selectedKpiFilter() === 'OCR Verified' ||
      this.selectedKpiFilter() === 'In Review',
  );

  /** Pager total: server count while paging server-side, else the filtered rows. */
  public readonly totalItems = computed<number>(() =>
    this.view === 'exceptions' ? this.exceptionRows().length : (this.serverTotal() ?? this.filteredEvents().length),
  );
  public readonly totalCount = signal<number>(0);
  public readonly totalCheckinCount = signal<number>(0);
  public readonly totalCheckoutCount = signal<number>(0);
  public readonly todayCheckinCount = signal<number>(0);
  public readonly todayCheckoutCount = signal<number>(0);
  public readonly gateCounts = signal<GateCountsResponse | null>(null);

  private isInitialized = false;
  private searchTimeout: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.syncGateMode(false);
    this.connectLayoutActions();

    if (this.router) {
      this.router.events
        .pipe(
          filter((event): event is NavigationEnd => event instanceof NavigationEnd),
          // The first one is the navigation that opened this page; ngOnInit already loaded for it.
          skip(1),
          // Stop listening when this page closes, or old instances keep reloading on every navigation.
          takeUntilDestroyed(),
        )
        .subscribe(() => {
          this.syncGateMode(true);
        });
    }

    let first = true;
    effect(() => {
      // Track site or client selection changes and reload visits (not on the first run: ngOnInit already loaded)
      const siteId = this.authService.selectedSiteId();
      const clientId = this.authService.selectedClientId();
      if (first) return void (first = false);
      if ((siteId || clientId) && this.isInitialized) {
        this.reload();
      }
    });
  }

  /**
   * Shows this page's buttons on the layout's sub-options row (Inbound: Non ERP + Manual Gate Entry,
   * Outbound: Non ERP), hidden on All and while a detail or Non ERP view is open, and handles their clicks.
   */
  private connectLayoutActions(): void {
    const actions = this.layoutActions;
    if (!actions) return;
    // List order for ‹ › on Arrival Details / Departure Validation (detail pages never overwrite it).
    effect(() => {
      if (this.isDetailRoute || this.view !== 'list') return;
      const ids = this.filteredEvents().map((e) => this.visitIdOf(e));
      if (this.gateMode() === 'in') actions.inboundOrder.set(ids);
      if (this.gateMode() === 'out') actions.outboundOrder.set(ids);
    });
    effect(() => {
      const mode = this.gateMode();
      const busy = this.isNonErpView() || !!this.selectedEventForDetails() || this.isDetailRoute || this.view !== 'list';
      actions.show.set(mode === 'all' || busy ? 'none' : mode);
    });
    actions.clicks.pipe(takeUntilDestroyed()).subscribe(() => this.openNonErpContainerModal());
    // Live data: new gate-ins / gate-outs and edits show without a Refresh click (saves, every 30 s while visible).
    // Not while every visit is loaded for a browser-only filter (many pages), nor on the one-visit detail route.
    inject(LiveRefreshService)
      .watch()
      .subscribe(() => {
        if (this.isInitialized && !this.isDetailRoute && !this.needsAllRows()) this.loadGateEvents(true);
      });
    inject(DestroyRef).onDestroy(() => actions.show.set('none'));
  }

  private syncGateMode(shouldLoad: boolean = true): void {
    const url = this.router?.url ?? '';
    const routeMode = this.route?.snapshot?.data?.['mode'];
    if (url.includes('/gate-events/out') || routeMode === 'out') {
      this.gateMode.set('out');
      this.cycleFilter.set('OUT');
    } else if (url.includes('/gate-events/in') || routeMode === 'in') {
      this.gateMode.set('in');
      this.cycleFilter.set('IN');
    } else {
      this.gateMode.set('all');
      this.cycleFilter.set('All');
    }
    this.selectedKpiFilter.set('All');
    this.currentPage.set(1);
    this.isNonErpView.set(false);
    if (!this.isDetailRoute) this.selectedEventForDetails.set(null);
    if (shouldLoad) {
      this.reload();
    }
  }

  /** Loads the list, or on the Arrival Details route the one event to show. */
  private reload(): void {
    if (this.isDetailRoute) this.loadDetail();
    else this.loadGateEvents();
  }

  /**
   * Detail routes: Inbound > Arrival Details and Outbound > Departure Validation. Loads the visit from the URL;
   * without one, the latest arrival (every visit has a gate-in) or the latest departure (first outbound row).
   */
  private loadDetail(): void {
    const visitId = this.route?.snapshot?.paramMap.get('visitId');
    const mode = this.gateMode();
    this.detailState.set('loading');
    const needOrder = !this.sharedOrder().length && !this.events().length;
    const pickFromList = !visitId && (mode === 'out' || this.view === 'review');
    const item$: Observable<GateEventItem | undefined> = visitId
      ? // Arrival Details = the Gate In event, Departure Validation = the Gate Out event (EventType picks its images).
        this.gateEventService
          .getVisitById(visitId, undefined, mode === 'in' ? 'GATE_IN' : mode === 'out' ? 'GATE_OUT' : undefined)
          .pipe(map((v) => (v ? this.mapVisitToGateEventItems(v, mode)[0] : undefined)))
      : pickFromList
        ? // Latest departure = first outbound row; Review opens the first event with an issue. The same load gives ‹ › their order.
          this.fetchAllVisits(this.visitQuery()).pipe(
            map((r) => {
              this.applyVisitsToTable(uniqueVisits(r.items), r.total);
              const rows = this.filteredEvents();
              return this.view === 'review' ? (rows.find((e) => this.issuesOf(e).length) ?? rows[0]) : rows[0];
            }),
          )
        : this.gateEventService
            .getVisits({ ...this.visitQuery(), page: 1, pageSize: 1 })
            .pipe(map((r) => (r?.items?.[0] ? this.mapVisitToGateEventItems(r.items[0], 'in')[0] : undefined)));
    if (needOrder && !pickFromList) this.loadGateEvents();
    item$.subscribe({
      next: (item) => {
        this.selectedEventForDetails.set(item ?? null);
        this.detailState.set(item ? 'ready' : 'missing');
      },
      error: () => this.detailState.set('missing'),
    });
  }

  /** View Details / row click: Truck Queue -> Inbound > Arrival Details, Departure Requests -> Outbound > Departure Validation. */
  /** Row menu "Create Task": the Create Task form with this container number filled in. */
  public createTask(e: GateEventItem): void {
    this.openRowMenu.set(null);
    void this.router?.navigate(['/tasks/create'], { queryParams: { container: e.containerNo } });
  }
  public viewDetails(e: GateEventItem): void {
    this.openRowMenu.set(null);
    const path = this.gateMode() === 'out' ? '/gate-events/out/validation' : '/gate-events/in/details';
    this.router?.navigate([path, this.visitIdOf(e)]);
  }

  public setMode(mode: 'all' | 'in' | 'out'): void {
    this.gateMode.set(mode);
    if (mode === 'all') {
      this.cycleFilter.set('All');
    } else if (mode === 'in') {
      this.cycleFilter.set('IN');
    } else {
      this.cycleFilter.set('OUT');
    }
    this.selectedKpiFilter.set('All');
    this.currentPage.set(1);
    this.isNonErpView.set(false);
    this.selectedEventForDetails.set(null);
    this.loadGateEvents();
  }

  /** The active card as the filter chip shows it, with its time window: "Total Gate In · 24 Hrs", "Today Gate In · Today". */
  public readonly kpiChip = computed(() => {
    const k = this.selectedKpiFilter();
    return k.startsWith('Total Gate') ? `${k} · 24 Hrs` : k.startsWith('Today') ? `${k} · since midnight` : k;
  });

  public selectKpiCard(kpi: string): void {
    if (this.selectedKpiFilter() === kpi) {
      this.selectedKpiFilter.set('All');
    } else {
      this.selectedKpiFilter.set(kpi);
    }
    this.currentPage.set(1);
    this.loadGateEvents(); // the card is part of the API query: load that card's events
  }

  public readonly fromDate = signal<string | undefined>(undefined);
  public readonly toDate = signal<string | undefined>(undefined);

  public ngOnInit(): void {
    this.isInitialized = true;
    this.reload();
  }

  public onDateFilterChange(val: string): void {
    this.dateFilter.set(val);
    if (val) {
      this.rangeFrom.set('');
      this.rangeTo.set('');
    }
    this.currentPage.set(1);

    if (!val) {
      this.fromDate.set(undefined);
      this.toDate.set(undefined);
      this.loadGateEvents();
      return;
    }

    const parsed = parseAnyDate(val);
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

    this.loadGateEvents();
  }

  @HostListener('document:click', ['$event'])
  public closeExportMenu(e: Event): void {
    const target = e.target as HTMLElement;
    if (this.showExportMenu() && !target.closest('[aria-haspopup="menu"], [role="menu"]')) this.showExportMenu.set(false);
    if (this.openRowMenu() && !target.closest('[data-row-menu]')) this.openRowMenu.set(null);
  }

  /** Applies the filter panel: date / range / container / direction go to the API; size / status / sort apply to the loaded rows. */
  public onFilterApply(e: FilterApplyEvent): void {
    let v = e.values;
    // The separate Time range goes on the dates: From time on the first day, To time on the last.
    const timed = timedRange(v['date'] ?? '', v['rangeFrom'] ?? '', v['rangeTo'] ?? '', v['timeFrom'] ?? '', v['timeTo'] ?? '');
    if (timed) v = { ...v, date: '', rangeFrom: timed.from, rangeTo: timed.to };
    this.containerFilter.set(v['containerNo'] ?? '');
    this.sizeFilter.set(v['size'] ?? '');
    this.statusFilter.set(v['status'] ?? '');
    this.confidenceFilter.set(v['confidence'] ?? 'All');
    if (this.gateMode() === 'all') this.cycleFilter.set(v['direction'] ?? 'All');
    this.sortBy.set(e.sort || 'date-desc');
    this.rangeFrom.set(v['rangeFrom'] ?? '');
    this.rangeTo.set(v['rangeTo'] ?? '');
    this.currentPage.set(1);

    const from = rangeStartMs(v['rangeFrom']);
    const to = rangeEndMs(v['rangeTo']);
    if (!v['date'] && (from !== undefined || to !== undefined)) {
      this.dateFilter.set('');
      // A picked time narrows the day; no time = the whole day.
      this.fromDate.set(from !== undefined ? new Date(from).toISOString() : undefined);
      this.toDate.set(to !== undefined ? new Date(to).toISOString() : undefined);
      this.loadGateEvents();
    } else {
      // Single date (or none) reuses the toolbar date logic, which also reloads.
      this.onDateFilterChange(v['date'] ?? '');
    }
  }

  /**
   * Filters sent to the API: site, client, date range, container / search text, and direction (eventType GATE_IN on
   * Inbound, GATE_OUT on Outbound, or All's In / Out filter), which the API applies before paging.
   * The date range goes as eventFrom / eventTo: events whose capturedAt is in it, so a gate-out on 7 Dec of a container
   * that came in on 5 Dec is listed under 7 Dec (from / to would pick visits by the day they were created).
   */
  private visitQuery() {
    const siteId = this.authService.getActiveSiteId() || undefined;
    const clientId = this.authService.getActiveClientId() || undefined;
    const from = this.fromDate();
    const to = this.toDate();

    // Search query parameter for server-side indexed lookup
    const query = this.searchQuery().trim();
    const containerNumber = this.containerFilter().trim() || query || undefined;

    const cycle = this.cycleFilter();
    // KPI card clicked: the API is asked for that card's events only: its direction, and its time window: the
    // "Total Gate In / Out (24 Hrs)" cards the last 24 hours, the Today cards since midnight. A picked date range wins.
    const kpi = this.selectedKpiFilter().replace(/\s+/g, ' ').trim();
    const kpiDir = /Gate In$/.test(kpi) ? 'GATE_IN' : /Gate Out$/.test(kpi) ? 'GATE_OUT' : undefined;
    const eventType = kpiDir ?? (cycle === 'IN' ? 'GATE_IN' : cycle === 'OUT' ? 'GATE_OUT' : undefined);
    const start = kpi.startsWith('Today') ? new Date().setHours(0, 0, 0, 0) : kpi.startsWith('Total Gate') ? Date.now() - DAY_MS : 0;
    const since = start && !from ? new Date(start).toISOString() : from;

    return { siteId, clientId, eventFrom: since || ALL_EVENTS_FROM, eventTo: to, containerNumber, eventType };
  }

  /** "Total Gate In / Out (24 Hrs)" cards: gate events of the last 24 hours (GateEventService.last24hGateCounts). */
  public readonly last24 = signal<{ gateIn: number | null; gateOut: number | null } | null>(null);

  private countsKey = '';
  /** `quiet` (live refresh): the table and cards stay on screen while the new ones load, and the counts are asked again. */
  public loadGateEvents(quiet = false): void {
    if (quiet) {
      this.countsKey = '';
      this.allEventsKey = '';
    } else this.isLoading.set(true);
    const query$ = this.visitQuery();
    const { siteId, clientId } = query$;

    // KPI cards: GET /gate/counts, once per site / client (paging and filters don't change it).
    const countsKey = `${siteId}|${clientId}`;
    if (countsKey !== this.countsKey) {
      this.countsKey = countsKey;
      this.gateEventService.last24hGateCounts(siteId, clientId).subscribe((n) => this.last24.set(n));
      this.gateEventService.getGateCounts(siteId, clientId).subscribe({
        next: (counts) => {
          if (counts) {
            this.gateCounts.set(counts);
            if (typeof counts.totalGateIn === 'number') this.totalCheckinCount.set(counts.totalGateIn);
            if (typeof counts.totalGateOut === 'number') this.totalCheckoutCount.set(counts.totalGateOut);
            if (typeof counts.todayArrivals === 'number') this.todayCheckinCount.set(counts.todayArrivals);
            else if (typeof counts.todayGateIn === 'number') this.todayCheckinCount.set(counts.todayGateIn);
            if (typeof counts.todayDepartures === 'number') this.todayCheckoutCount.set(counts.todayDepartures);
            else if (typeof counts.todayGateOut === 'number') this.todayCheckoutCount.set(counts.todayGateOut);
            if (typeof counts.totalCount === 'number') this.totalCount.set(counts.totalCount);
          }
        },
      });
    }

    this.loadAllEventsTotal(query$, quiet);

    // Server paging: page / pageSize follow the pager ("rows per page"), so only one page of visits is loaded.
    // A browser-only filter (size, status, OCR confidence, sort, KPI card) needs every matching visit instead.
    const seq = ++this.loadSeq;
    const source$ = this.needsAllRows()
      ? this.fetchAllVisits(query$).pipe(map((r) => ({ ...r, paged: false })))
      : this.gateEventService.getVisits({ ...query$, page: this.currentPage(), pageSize: this.pageSize() }).pipe(
          map((res: VisitsPagedResponse) => {
            const items: VisitListItemDto[] = res?.items ?? (Array.isArray(res) ? (res as any) : []);
            return { items, total: typeof res?.totalCount === 'number' ? res.totalCount : items.length, paged: true };
          }),
        );

    source$.subscribe({
      next: ({ items, total, paged }) => {
        if (seq !== this.loadSeq) return; // a newer request (page click, filter change) replaced this one
        this.isLoading.set(false);
        this.serverTotal.set(paged ? total : null);
        this.applyVisitsToTable(uniqueVisits(items), total);
      },
      error: () => {
        if (seq !== this.loadSeq) return;
        this.isLoading.set(false);
        if (quiet) return; // a failed live refresh keeps what is shown
        this.serverTotal.set(null);
        this.events.set([]);
        this.totalCount.set(0);
      },
    });
  }

  /**
   * All tab, Direction All, server paging: two count-only calls (eventType GATE_IN and GATE_OUT, 1 row each, no images)
   * with the same filters; their totals added are the events. Asked again only when the filters change, not per page.
   */
  private loadAllEventsTotal(query$: ReturnType<GateEventsComponent['visitQuery']>, quiet = false): void {
    // With a date range the API already counts events (eventFrom / eventTo), so its totalCount is the number.
    if (this.gateMode() !== 'all' || query$.eventType || this.needsAllRows() || query$.eventFrom || query$.eventTo) {
      this.allEventsKey = '';
      this.allEventsTotal.set(null);
      return;
    }
    const key = JSON.stringify(query$);
    if (key === this.allEventsKey) return;
    this.allEventsKey = key;
    if (!quiet) this.allEventsTotal.set(null);
    const count = (eventType: string) =>
      this.gateEventService.getVisits({ ...query$, eventType, page: 1, pageSize: 1, includeImages: false }).pipe(
        map((r: VisitsPagedResponse) => (typeof r?.totalCount === 'number' ? r.totalCount : null)),
        catchError(() => of(null)),
      );
    forkJoin([count('GATE_IN'), count('GATE_OUT')]).subscribe(([inN, outN]) => {
      if (key !== this.allEventsKey) return; // filters changed meanwhile
      this.allEventsTotal.set(inN !== null && outN !== null ? inN + outN : null);
    });
  }

  /**
   * Every visit matching the API filters, fetched page by page. Used while a browser-only filter is active
   * and for "Export -> All data".
   * ponytail: loads all matching visits in those cases; move those filters to the API if volumes grow large.
   */
  private fetchAllVisits(
    query$: ReturnType<GateEventsComponent['visitQuery']>,
  ): Observable<{ items: VisitListItemDto[]; total: number }> {
    return this.gateEventService.getAllVisits(query$).pipe(map((r) => ({ items: r.items, total: r.totalCount })));
  }

  private applyVisitsToTable(items: VisitListItemDto[], totalCount: number): void {
    if (items && items.length > 0) {
      const mapped: GateEventItem[] = [];
      items.forEach((visit: VisitListItemDto) => {
        const generated = this.mapVisitToGateEventItems(visit, this.gateMode());
        mapped.push(...generated);
      });
      // A visit sent as two items (one per event, event-time paging) gives two rows with the visit's id: keep them apart.
      const ids = new Set<string>();
      for (const row of mapped) {
        if (ids.has(row.id)) row.id = `${row.id}-${row.direction.toLowerCase()}`;
        ids.add(row.id);
      }

      // Sort descending by event date/time (newest visits first on all pages)
      mapped.sort((a, b) => {
        const tA = (typeof a.timestamp === 'number' && a.timestamp > 0) ? a.timestamp : (parseAnyDate(a.createdAt || a.eventTime)?.getTime() ?? 0);
        const tB = (typeof b.timestamp === 'number' && b.timestamp > 0) ? b.timestamp : (parseAnyDate(b.createdAt || b.eventTime)?.getTime() ?? 0);
        return tB - tA;
      });

      this.events.set(mapped);

      const listIn = mapped.filter((e) => e.direction === 'IN').length;
      const listOut = mapped.filter((e) => e.direction === 'OUT').length;
      const todayItemsIn = items.filter((v: any) => isVisitArrivalToday(v)).length;
      const todayItemsOut = items.filter((v: any) => isVisitDepartureToday(v)).length;
      const totalIn = items.filter((v: any) => isVisitArrival(v)).length;
      const totalOut = items.filter((v: any) => isVisitDeparture(v)).length;

      this.totalCount.set(totalCount || mapped.length);
      this.totalCheckinCount.set(totalIn || listIn);
      this.totalCheckoutCount.set(totalOut || listOut);
      this.todayCheckinCount.set(todayItemsIn);
      this.todayCheckoutCount.set(todayItemsOut);
    } else {
      this.events.set([]);
      this.totalCount.set(0);
      this.totalCheckinCount.set(0);
      this.totalCheckoutCount.set(0);
      this.todayCheckinCount.set(0);
      this.todayCheckoutCount.set(0);
    }
  }

  private buildContainerPhotos(
    containerNo: string,
    index: number,
    totalContainers: number,
    rawImages: any[] = [],
    visitId?: string,
    fallbackDate?: string,
  ): GateCameraPhoto[] {
    const photos: GateCameraPhoto[] = [];
    const prefix = totalContainers > 1 ? `Container ${index} (${containerNo.slice(0, 4)}) - ` : '';

    if (rawImages && rawImages.length > 0) {
      rawImages.forEach((img: any) => {
        const rawType = String(img.imageType ?? img.ImageType ?? img.type ?? img.Type ?? 'Camera Scan');
        const type = rawType.toUpperCase();
        let color = '#1f487e';
        if (type.includes('FRONT') || type.includes('OCR')) color = '#c9842a';
        else if (type.includes('REAR')) color = '#993030';
        else if (type.includes('LEFT') || type.includes('RIGHT')) color = '#1f487e';

        let url =
          img.imageUrl ?? img.ImageUrl ?? img.s3Url ?? img.S3Url ?? img.image ?? img.Image ?? img.url ?? img.Url ?? '';

        const imgId = img.id ?? img.Id;
        if (!url && imgId && visitId) {
          const gateBaseUrl = GateEventService.getResolvedGateBaseUrl();
          url = `${gateBaseUrl}/gate/visits/${encodeURIComponent(visitId)}/images/${encodeURIComponent(imgId)}`;
        }

        const tag = (img.cameraId ?? img.CameraId ?? img.deviceId ?? img.DeviceId ?? rawType) || `C${index}-CAM`;

        const imgCapturedAt =
          img.capturedAt ??
          img.CapturedAt ??
          img.createdAt ??
          img.CreatedAt ??
          img.timestamp ??
          img.Timestamp ??
          fallbackDate ??
          '';

        let formattedCreatedAt = '';
        if (imgCapturedAt) {
          const d = new Date(imgCapturedAt);
          if (!isNaN(d.getTime())) {
            formattedCreatedAt =
              d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
              ', ' +
              d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
          } else {
            formattedCreatedAt = String(imgCapturedAt);
          }
        }

        photos.push({
          label: `${prefix}${rawType.includes('View') || rawType.includes('Scan') ? rawType : `${rawType} View`}`,
          color,
          tag: String(tag),
          url: String(url),
          createdAt: imgCapturedAt || undefined,
          formattedCreatedAt: formattedCreatedAt || undefined,
        });
      });
    }

    return photos;
  }

  private mapVisitToGateEventItems(visit: any, mode: 'all' | 'in' | 'out'): GateEventItem[] {
    const eventsList: any[] = Array.isArray(visit.events)
      ? visit.events
      : Array.isArray(visit.Events)
        ? visit.Events
        : [];

    const hasIn = isVisitArrival(visit);
    const hasOut = isVisitDeparture(visit);

    const inEvent = eventsList.find((e: any) => {
      const t = String(e.eventType ?? e.EventType ?? '').toUpperCase();
      return t.includes('IN') || t.includes('ENTER');
    });

    const outEvent = eventsList.find((e: any) => {
      const t = String(e.eventType ?? e.EventType ?? '').toUpperCase();
      return t.includes('OUT') || t.includes('EXIT');
    });

    const items: GateEventItem[] = [];

    if (mode === 'in') {
      if (hasIn || !hasOut) {
        items.push(this.mapVisitToGateEventItem(visit, 'IN', inEvent || eventsList[0]));
      }
    } else if (mode === 'out') {
      if (hasOut || !hasIn) {
        items.push(this.mapVisitToGateEventItem(visit, 'OUT', outEvent || eventsList[0]));
      }
    } else {
      // mode === 'all'
      if (inEvent && outEvent) {
        items.push(this.mapVisitToGateEventItem(visit, 'OUT', outEvent, `${visit.visitId || visit.id}-out`));
        items.push(this.mapVisitToGateEventItem(visit, 'IN', inEvent, `${visit.visitId || visit.id}-in`));
      } else if (outEvent || inEvent) {
        // One event (e.g. only the one inside the date range): its own direction, whatever the visit's status says.
        items.push(this.mapVisitToGateEventItem(visit, outEvent ? 'OUT' : 'IN', outEvent || inEvent));
      } else if (hasOut) {
        items.push(this.mapVisitToGateEventItem(visit, 'OUT', outEvent || eventsList[0]));
      } else {
        items.push(this.mapVisitToGateEventItem(visit, 'IN', inEvent || eventsList[0]));
      }
    }

    return items;
  }

  private mapVisitToGateEventItem(
    visit: any,
    forceDir?: GateDirection,
    forceEvent?: any,
    customId?: string,
  ): GateEventItem {
    const id = customId || visit.visitId || visit.VisitId || visit.id || visit.Id || crypto.randomUUID();
    const eventsList: any[] = Array.isArray(visit.events)
      ? visit.events
      : Array.isArray(visit.Events)
        ? visit.Events
        : [];
    const visitDirection = String(visit.direction ?? visit.Direction ?? '').toUpperCase();
    const visitEventType = String(visit.eventType ?? visit.EventType ?? '').toUpperCase();
    const visitStatus = String(visit.status ?? visit.Status ?? '').toUpperCase();

    const hasOutEvent = eventsList.some((e: any) => {
      const t = String(e.eventType ?? e.EventType ?? '').toUpperCase();
      return t.includes('OUT') || t.includes('EXIT');
    });
    const isOutStatus = visitStatus.includes('DEPART') || visitStatus.includes('EXIT') || visitStatus.includes('OUT');
    const isOutType =
      visitEventType.includes('OUT') ||
      visitDirection.includes('OUT');

    const isOut = forceDir ? forceDir === 'OUT' : (hasOutEvent || isOutStatus || isOutType);
    const direction: GateDirection = forceDir ?? (isOut ? 'OUT' : 'IN');

    // Select primary event based on resolved direction or forced event
    let primaryEvent: any = forceEvent || null;
    if (!primaryEvent && eventsList.length > 0) {
      if (direction === 'OUT') {
        primaryEvent =
          eventsList.find((ev: any) => {
            const t = String(ev.eventType ?? ev.EventType ?? '').toUpperCase();
            return t.includes('OUT') || t.includes('EXIT');
          }) || eventsList[eventsList.length - 1];
      } else {
        primaryEvent =
          eventsList.find((ev: any) => {
            const t = String(ev.eventType ?? ev.EventType ?? '').toUpperCase();
            return t.includes('IN') || t.includes('ENTER');
          }) || eventsList[0];
      }
    }

    const capturedAt =
      primaryEvent?.capturedAt ??
      primaryEvent?.CapturedAt ??
      (direction === 'OUT' ? (visit.departedAt ?? visit.DepartedAt ?? visit.createdAt) : (visit.arrivedAt ?? visit.ArrivedAt ?? visit.createdAt)) ??
      new Date().toISOString();
    const dateObj = new Date(capturedAt);
    const eventTime = isNaN(dateObj.getTime())
      ? capturedAt
      : dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
        ', ' +
        dateObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

    const primaryType = String(primaryEvent?.eventType ?? primaryEvent?.EventType ?? '').toUpperCase();

    const rawDeviceId = primaryEvent?.deviceId ?? primaryEvent?.DeviceId ?? '';
    const gate = rawDeviceId ? `GATE-${rawDeviceId.slice(0, 4).toUpperCase()}` : (direction === 'OUT' ? 'GATE-02' : 'GATE-01');

    const truckNo =
      visit.truckNumber ??
      visit.TruckNumber ??
      primaryEvent?.detectedTruckNumber ??
      primaryEvent?.DetectedTruckNumber ??
      'MH 12 AB 0000';
    const driverName = visit.driverName ?? visit.DriverName ?? 'Driver (Unassigned)';

    // Aggregate all visit and event images
    const visitLevelImages: any[] = [];
    if (Array.isArray(visit.images)) visitLevelImages.push(...visit.images);
    if (Array.isArray(visit.Images)) visitLevelImages.push(...visit.Images);
    eventsList.forEach((ev) => {
      const evImgs = ev.images ?? ev.Images;
      if (Array.isArray(evImgs) && evImgs.length > 0) {
        visitLevelImages.push(...evImgs);
      }
    });

    // Extract all container records (only real containers from API payload)
    const rawContainersList: any[] = [];
    if (Array.isArray(visit.containers) && visit.containers.length > 0) {
      visit.containers.forEach((c: any) => {
        rawContainersList.push({
          ...c,
          images: (Array.isArray(c.images) && c.images.length > 0) ? c.images : visitLevelImages,
        });
      });
    } else if (Array.isArray(visit.Containers) && visit.Containers.length > 0) {
      visit.Containers.forEach((c: any) => {
        rawContainersList.push({
          ...c,
          images: (Array.isArray(c.Images) && c.Images.length > 0) ? c.Images : visitLevelImages,
        });
      });
    } else if (eventsList.length > 1) {
      // 2 events for 2 containers under the same visit
      eventsList.forEach((ev) => {
        rawContainersList.push({
          containerNumber: ev.detectedContainerNumber ?? ev.DetectedContainerNumber,
          containerNumberConfidence: ev.detectedContainerConfidence ?? ev.DetectedContainerConfidence,
          size: ev.detectedContainerSize ?? ev.DetectedContainerSize ?? '20 FT',
          isoCode: ev.detectedContainerIsoCode ?? '22G1',
          images: (Array.isArray(ev.images) && ev.images.length > 0) ? ev.images : (Array.isArray(ev.Images) && ev.Images.length > 0 ? ev.Images : visitLevelImages),
        });
      });
    } else {
      // Check if containerNumber contains multiple entries separated by comma or slash
      const rawCNo =
        visit.containerNumber ??
        visit.ContainerNumber ??
        primaryEvent?.detectedContainerNumber ??
        primaryEvent?.DetectedContainerNumber ??
        '';
      
      const parts = String(rawCNo).split(/[,/|]+/).map((s) => s.trim()).filter(Boolean);

      if (parts.length > 1) {
        parts.forEach((p, idx) => {
          rawContainersList.push({
            containerNumber: p,
            size: visit.containerSize ?? visit.ContainerSize ?? '20 FT',
            isoCode: String(visit.containerSize || '').includes('20') ? '22G1' : '45G1',
            containerNumberConfidence: 0.96 - idx * 0.02,
            images: idx === 0 ? (primaryEvent?.images ?? primaryEvent?.Images ?? visitLevelImages) : (eventsList[idx]?.images ?? eventsList[idx]?.Images ?? []),
          });
        });
      } else {
        // Exactly 1 container - do NOT synthesize any fake second container
        const cSize = visit.containerSize ?? visit.ContainerSize ?? '40 FT';
        rawContainersList.push({
          containerNumber: rawCNo || 'MSCU 000000 0',
          size: cSize,
          isoCode: String(cSize).includes('20') ? '22G1' : '45G1',
          containerNumberConfidence:
            visit.containerConfidence ??
            visit.ContainerConfidence ??
            primaryEvent?.detectedContainerConfidence ??
            0.95,
          images: primaryEvent?.images ?? primaryEvent?.Images ?? visitLevelImages,
        });
      }
    }

    const totalContainers = rawContainersList.length;
    const isDualContainer = totalContainers > 1;

    // Map each container into GateContainerRecord
    const containers: GateContainerRecord[] = rawContainersList.map((c, idx) => {
      const cNo = c.containerNumber ?? c.ContainerNumber ?? (idx === 0 ? 'MSCU 000000 0' : '');
      const rawConf = c.containerNumberConfidence ?? c.ContainerNumberConfidence ?? 0.96;
      const conf = Math.round(rawConf > 1 ? rawConf : rawConf * 100);
      const cSize = c.size ?? c.Size ?? (isDualContainer ? '20 FT' : '40 FT');
      const cIso = c.isoCode ?? (cSize.includes('20') ? '22G1' : '45G1');

      const cPhotos = this.buildContainerPhotos(cNo, idx + 1, totalContainers, c.images ?? [], id, capturedAt);

      return {
        index: idx + 1,
        containerNo: cNo,
        size: cSize,
        isoCode: cIso,
        confidence: conf,
        tareWeight: c.tareWeight ?? (cSize.includes('20') ? '2,250 kg' : '3,800 kg'),
        sealNo1: c.sealNo ?? c.sealNo1 ?? c.SealNo ?? '-',
        sealNo2: c.sealNo2 ?? c.SealNo2 ?? '-',
        customSealNo: c.customSealNo ?? c.CustomSealNo ?? '-',
        cargoType: c.cargoType ?? 'General Cargo',
        fullOrEmpty: c.fullOrEmpty ?? 'Full',
        location: c.location ?? 'A SHEL',
        condition: c.condition ?? 'Sound',
        damageFlag: Boolean(c.damageFlag),
        photos: cPhotos,
      };
    });

    const primaryContainer = containers[0];
    const containerNoDisplay = isDualContainer
      ? containers.map((c) => c.containerNo).join(', ')
      : primaryContainer?.containerNo || 'MSCU 000000 0';

    const overallConfidence = Math.round(
      containers.reduce((acc, c) => acc + c.confidence, 0) / (containers.length || 1),
    );

    // Aggregate photos
    const allPhotos: GateCameraPhoto[] = [];
    containers.forEach((c) => allPhotos.push(...c.photos));

    return {
      id,
      eventTime,
      createdAt: capturedAt,
      formattedCreatedAt: eventTime,
      timestamp: dateObj.getTime() || Date.now(),
      gate,
      direction,
      truckNo,
      containerNo: containerNoDisplay,
      size: isDualContainer ? '2x 20 FT' : (primaryContainer?.size || visit.containerSize || visit.ContainerSize || (rawContainersList[0]?.size ?? "40' HC")),
      isDualContainer,
      containers,
      ocrResult: containerNoDisplay,
      confidence: overallConfidence,
      driver: driverName,
      damageFlag: Boolean(
        visit.hasDamage ||
        visit.isDamaged ||
        visit.damageFlag ||
        visit.damageDetected ||
        (visit.damageCount && visit.damageCount > 0) ||
        primaryEvent?.damageDetected ||
        primaryEvent?.damageFlag ||
        eventsList.some((e) => e.damageDetected || e.damageFlag || e.hasDamage) ||
        containers.some((c) => c.damageFlag || (c.condition && c.condition.toLowerCase().includes('damage'))),
      ),
      status: (
        Boolean(
          visit.hasDamage ||
          visit.isDamaged ||
          visit.damageFlag ||
          visit.damageDetected ||
          (visit.damageCount && visit.damageCount > 0) ||
          primaryEvent?.damageDetected ||
          primaryEvent?.damageFlag ||
          eventsList.some((e) => e.damageDetected || e.damageFlag || e.hasDamage) ||
          containers.some((c) => c.damageFlag || (c.condition && c.condition.toLowerCase().includes('damage'))),
        ) ||
        overallConfidence < 90 ||
        String(visit.status || '').toUpperCase().includes('REVIEW') ||
        String(visit.status || '').toUpperCase().includes('PENDING') ||
        String(visit.status || '').toUpperCase().includes('HOLD')
      ) ? 'Review' : 'Verified',
      photos: allPhotos.slice(0, 8),
      notes: `Visit ID: ${id} | Load: ${isDualContainer ? '2x 20FT Dual Containers' : primaryContainer?.size || '40FT'}`,
      rawVisit: visit,
    };
  }

  private mapDtoToGateEventItem(dto: any): GateEventItem {
    const id = dto.id ?? dto.Id ?? crypto.randomUUID();
    const capturedAt = dto.capturedAt ?? dto.CapturedAt ?? dto.createdAt ?? dto.CreatedAt ?? new Date().toISOString();
    const dateObj = new Date(capturedAt);
    const eventTime = isNaN(dateObj.getTime())
      ? capturedAt
      : dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
        ', ' +
        dateObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

    const rawEventType = String(
      dto.eventType ??
        dto.EventType ??
        (this.cycleFilter() === 'OUT' || this.gateMode() === 'out' ? 'OUT' : 'IN'),
    ).toUpperCase();
    let direction: GateDirection = rawEventType.includes('OUT') || rawEventType.includes('EXIT') ? 'OUT' : 'IN';
    if (this.cycleFilter() === 'OUT' || this.gateMode() === 'out') {
      direction = 'OUT';
    } else if (this.cycleFilter() === 'IN' || this.gateMode() === 'in') {
      direction = 'IN';
    }
    const gate = dto.deviceId ?? dto.DeviceId ?? 'GATE-01';

    const truck = dto.truck ?? dto.Truck;
    const truckNo = truck?.truckNumber ?? truck?.TruckNumber ?? 'MH 12 AB 0000';
    const driver = dto.driver ?? dto.Driver;
    const driverName = driver?.driverName ?? driver?.DriverName ?? 'Driver';

    const rawContainersList: any[] = [];
    if (Array.isArray(dto.containers) && dto.containers.length > 0) {
      rawContainersList.push(...dto.containers);
    } else if (Array.isArray(dto.Containers) && dto.Containers.length > 0) {
      rawContainersList.push(...dto.Containers);
    } else {
      const container = dto.container ?? dto.Container;
      const cNo = container?.containerNumber ?? container?.ContainerNumber ?? 'MSCU 204918 2';
      const cSize = container?.size ?? container?.Size ?? '20 FT';
      const dtoImages = dto.images ?? dto.Images ?? [];

      rawContainersList.push({
        containerNumber: cNo,
        size: cSize,
        isoCode: cSize.includes('20') ? '22G1' : '45G1',
        containerNumberConfidence: container?.containerNumberConfidence ?? 0.95,
        images: dtoImages,
      });
    }

    const totalContainers = rawContainersList.length;
    const isDualContainer = totalContainers > 1;

    const containers: GateContainerRecord[] = rawContainersList.map((c, idx) => {
      const cNo = c.containerNumber ?? `MSCU 20491${idx} 2`;
      const rawConf = c.containerNumberConfidence ?? 0.96;
      const conf = Math.round(rawConf > 1 ? rawConf : rawConf * 100);
      const cSize = c.size ?? (isDualContainer ? '20 FT' : '40 FT');
      const cIso = cSize.includes('20') ? '22G1' : '45G1';
      const cPhotos = this.buildContainerPhotos(cNo, idx + 1, totalContainers, c.images ?? [], id, capturedAt);

      return {
        index: idx + 1,
        containerNo: cNo,
        size: cSize,
        isoCode: cIso,
        confidence: conf,
        tareWeight: cSize.includes('20') ? '2,250 kg' : '3,800 kg',
        sealNo1: c.sealNo ?? c.sealNo1 ?? '-',
        sealNo2: c.sealNo2 ?? '-',
        customSealNo: c.customSealNo ?? '-',
        cargoType: c.cargoType ?? 'General Cargo',
        fullOrEmpty: c.fullOrEmpty ?? 'Full',
        location: c.location ?? 'A SHEL',
        condition: c.condition ?? 'Sound',
        damageFlag: Boolean(c.damageFlag),
        photos: cPhotos,
      };
    });

    const primaryContainer = containers[0];
    const containerNoDisplay = isDualContainer
      ? containers.map((c) => c.containerNo).join(', ')
      : primaryContainer?.containerNo || 'MSCU 000000 0';

    const overallConfidence = Math.round(
      containers.reduce((acc, c) => acc + c.confidence, 0) / (containers.length || 1),
    );

    const allPhotos: GateCameraPhoto[] = [];
    containers.forEach((c) => allPhotos.push(...c.photos));

    return {
      id,
      eventTime,
      createdAt: capturedAt,
      formattedCreatedAt: eventTime,
      timestamp: dateObj.getTime() || Date.now(),
      gate,
      direction,
      truckNo,
      containerNo: containerNoDisplay,
      size: isDualContainer ? '2x 20 FT' : (primaryContainer?.size || dto.container?.size || dto.Container?.Size || (rawContainersList[0]?.size ?? "40' HC")),
      isDualContainer,
      containers,
      ocrResult: containerNoDisplay,
      confidence: overallConfidence,
      driver: driverName,
      status: overallConfidence >= 90 ? 'Verified' : 'Review',
      damageFlag: Boolean(
        dto.damageFlag ||
        dto.damageDetected ||
        dto.hasDamage ||
        dto.isDamaged ||
        (dto.condition && dto.condition.toLowerCase().includes('damage')) ||
        containers.some((c) => c.damageFlag || (c.condition && c.condition.toLowerCase().includes('damage'))),
      ),
      photos: allPhotos.slice(0, 8),
      notes: `Captured at ${gate} via automated optical lane sensor.`,
      rawDto: dto,
    };
  }


  // Metrics matching the reference UI cards
  public readonly metrics = computed(() => {
    const mode = this.gateMode();
    const list = this.events();
    const total = this.totalCount();
    const totalIn = this.totalCheckinCount();
    const totalOut = this.totalCheckoutCount();
    const todayInCount = this.todayCheckinCount();
    const todayOutCount = this.todayCheckoutCount();

    const counts = this.gateCounts();
    const todayArrivalsFromApi = counts?.todayArrivals ?? counts?.todayGateIn;
    const todayDeparturesFromApi = counts?.todayDepartures ?? counts?.todayGateOut;
    // The "(24 Hrs)" cards: the last 24 hours' gate events (as the Dashboard and the Gate Operations report count them);
    // /gate/counts' totals only while that count is not there.
    const last24 = this.last24();
    const totalGateInFromApi = last24?.gateIn ?? counts?.totalGateIn;
    const totalGateOutFromApi = last24?.gateOut ?? counts?.totalGateOut;
    const totalCountFromApi = counts?.totalCount;

    // Calculate today arrivals/departures strictly for TODAY
    const todayItemsIn = list.filter((e) => isCreatedToday(e.createdAt || e.timestamp) && e.direction === 'IN').length;
    const todayItemsOut = list.filter((e) => isCreatedToday(e.createdAt || e.timestamp) && e.direction === 'OUT').length;

    const todayIn = typeof todayArrivalsFromApi === 'number' ? todayArrivalsFromApi : Math.max(todayInCount, todayItemsIn);
    const todayOut = typeof todayDeparturesFromApi === 'number' ? todayDeparturesFromApi : Math.max(todayOutCount, todayItemsOut);

    const inCount = typeof totalGateInFromApi === 'number' ? totalGateInFromApi : (totalIn > 0 ? totalIn : (this.cycleFilter() === 'IN' ? total : list.filter((e) => e.direction === 'IN').length));
    const outCount = typeof totalGateOutFromApi === 'number' ? totalGateOutFromApi : (totalOut > 0 ? totalOut : (this.cycleFilter() === 'OUT' ? total : list.filter((e) => e.direction === 'OUT').length));
    const totalCurrentMode = mode === 'out' ? outCount : (mode === 'all' ? (typeof totalCountFromApi === 'number' ? totalCountFromApi : (inCount + outCount || total)) : inCount);

    const targetModeItems = mode === 'out'
      ? list.filter((e) => e.direction === 'OUT')
      : (mode === 'in'
        ? list.filter((e) => e.direction === 'IN')
        : list);

    // Mode-aware OCR Verified and In Review counts from GET /gate/counts
    const modeVerifiedFromApi = mode === 'in'
      ? (counts?.GateinocrVerifiedCount ?? counts?.gateInocrVerifiedCount)
      : (mode === 'out'
        ? (counts?.GateOutocrVerifiedCount ?? counts?.gateOutocrVerifiedCount)
        : (counts?.ocrVerified ?? counts?.ocrVerifiedCount ?? ((counts?.GateinocrVerifiedCount ?? 0) + (counts?.GateOutocrVerifiedCount ?? 0))));

    const modePendingFromApi = mode === 'in'
      ? (counts?.GateinReviewCount ?? counts?.gateInReviewCount)
      : (mode === 'out'
        ? (counts?.GateOutReviewCount ?? counts?.gateOutReviewCount)
        : (counts?.pendingReview ?? counts?.inReviewCount ?? ((counts?.GateinReviewCount ?? 0) + (counts?.GateOutReviewCount ?? 0))));

    const verifiedItems = typeof modeVerifiedFromApi === 'number' ? modeVerifiedFromApi : targetModeItems.filter((e) => e.status === 'Verified').length;
    const pendingReview = typeof modePendingFromApi === 'number' ? modePendingFromApi : targetModeItems.filter((e) => e.status === 'Review').length;
    const damagedCaptures = targetModeItems.filter((e) => e.damageFlag).length;

    const modeDenominator = mode === 'out' ? outCount : (mode === 'in' ? inCount : totalCurrentMode);

    const base = {
      todayArrivals: todayIn,
      arrivalsTrend: `${todayIn} arrivals today`,
      todayDepartures: todayOut,
      departuresTrend: `${todayOut} departures today`,
      // Big number: the total from GET /gate/counts; the "· today" line: that API's todayGateIn / todayGateOut.
      totalCheckin: inCount,
      totalCheckinTrend: `${todayIn} gate in · today`,
      totalCheckout: outCount,
      totalCheckoutTrend: `${todayOut} gate out · today`,
      totalAll: totalCurrentMode,
      totalAllTrend: `${mode === 'out' ? todayOut : mode === 'in' ? todayIn : todayIn + todayOut} operations · today`,
      // The API's OCR verified / review counts are totals (no today figure), so these lines do not say "today".
      ocrVerified: verifiedItems,
      ocrVerifiedPercent: `${modeDenominator > 0 ? Math.round((verifiedItems / modeDenominator) * 100) : 100}% verified`,
      pendingReview: pendingReview,
      pendingReviewTrend: `${pendingReview} pending review`,
      damagedCaptures: damagedCaptures,
      damagedTrend: damagedCaptures > 0 ? `${damagedCaptures} flagged` : '0 detected',
    };
    return base;
  });

  // Tab counts
  public readonly tabCounts = computed(() => {
    const counts = this.gateCounts();
    const list = this.events();
    const totalIn = typeof counts?.totalGateIn === 'number' ? counts.totalGateIn : this.totalCheckinCount();
    const totalOut = typeof counts?.totalGateOut === 'number' ? counts.totalGateOut : this.totalCheckoutCount();
    const inFromList = list.filter((e) => e.direction === 'IN').length;
    const outFromList = list.filter((e) => e.direction === 'OUT').length;

    const resolvedIn = totalIn > 0 ? totalIn : inFromList;
    const resolvedOut = totalOut > 0 ? totalOut : outFromList;
    const resolvedAll = typeof counts?.totalCount === 'number' ? counts.totalCount : (resolvedIn + resolvedOut);

    return {
      all: resolvedAll,
      in: resolvedIn,
      out: resolvedOut,
      arrivals: resolvedIn,
      departures: resolvedOut,
    };
  });

  // Filtered dataset across ALL pages and fields
  public readonly filteredEvents = computed<GateEventItem[]>(() => this.filterRows(this.events()));

  /** Truck Queue tabs with counts over the filtered rows (before the tab itself is applied). */
  /**
   * Inbound status tabs. Server-paged (only one page loaded): All is the server's total and the per-status counts show
   * as null ("—") until a status tab is opened, which loads every visit of the direction and counts them.
   */
  public readonly queueTabs = computed(() => {
    const paged = this.serverTotal();
    const rows = this.filterRows(this.events(), true);
    const count = (s: QueueStatus) => (paged === null ? rows.filter((r) => queueStatus(r) === s).length : null);
    return [
      { id: 'all' as QueueTab, label: 'COMMON.ALL', count: paged ?? rows.length, demo: false },
      { id: 'queued' as QueueTab, label: 'GATE_EVENTS.TAB_QUEUED', count: 0, demo: true },
      { id: 'processing' as QueueTab, label: 'GATE_EVENTS.TAB_PROCESSING', count: count('Processed'), demo: false },
      { id: 'review' as QueueTab, label: 'GATE_EVENTS.TAB_OCR_REVIEW', count: count('OCR Review'), demo: false },
      { id: 'exceptions' as QueueTab, label: 'TASKS.EXCEPTIONS', count: count('Exception'), demo: false },
    ];
  });

  /** Current page of the Truck Queue with the values its columns show. Booking No. and Docs are demo values. */
  public readonly queueRows = computed(() => {
    const offset = (this.displayPage() - 1) * this.pageSize();
    return this.paginatedEvents().map((e, i) => {
      const docs = stableHash(e.id + ':docs') % 4;
      return {
        e,
        no: offset + i + 1, // row number: not shown in the table, kept for paging logic and tests
        when: e.formattedCreatedAt || e.eventTime || '—',
        booking: demoBookingNo(e.id),
        docs,
        status: queueStatus(e),
      };
    });
  });

  /**
   * Departure Request List tabs. Outbound rows are visits that already passed gate-out, so every real row is
   * Completed; Ready / In Progress need departure requests the API doesn't send yet.
   */
  /** Outbound status tabs; server-paged, All and Completed (every departure) are the server's total, OCR Review shows "—". */
  public readonly departureTabs = computed(() => {
    const paged = this.serverTotal();
    const rows = this.filterRows(this.events(), true);
    const total = paged ?? rows.length;
    return [
      { id: 'all', label: 'COMMON.ALL', count: total, demo: false },
      { id: 'ready', label: 'GATE_EVENTS.TAB_READY', count: 0, demo: true },
      { id: 'progress', label: 'STATUS.IN_PROGRESS', count: 0, demo: true },
      { id: 'completed', label: 'STATUS.COMPLETED', count: total, demo: false },
      { id: 'review', label: 'GATE_EVENTS.TAB_OCR_REVIEW', count: paged === null ? rows.filter((e) => queueStatus(e) === 'OCR Review').length : null, demo: false },
    ];
  });

  /** Current page of the Departure Request List. Task ID and Gate Pass are demo values. */
  public readonly departureRows = computed(() => {
    const offset = (this.displayPage() - 1) * this.pageSize();
    return this.paginatedEvents().map((e, i) => {
      return {
        e,
        no: offset + i + 1, // row number: not shown in the table, kept for paging logic and tests
        when: e.formattedCreatedAt || e.eventTime || '—',
        taskId: demoTaskId(e.id, e.timestamp),
        gatePass: demoGatePass(e.id),
        status: 'Completed' as const,
      };
    });
  });

  /** Issues found on an event: gate-in checks on Inbound, the gate-out check on Outbound. */
  public issuesOf(e: GateEventItem): GateIssue[] {
    return this.gateMode() === 'out' ? outboundIssues(e) : inboundIssues(e);
  }

  /** Exceptions page: one row per issue on the filtered events. */
  private readonly allExceptionRows = computed(() =>
    this.filterRows(this.events(), true).flatMap((e) => this.issuesOf(e).map((issue) => ({ e, issue }))),
  );
  public readonly exceptionRows = computed(() => {
    const tab = this.exceptionTab();
    return tab === 'all' ? this.allExceptionRows() : this.allExceptionRows().filter((r) => r.issue.tab === tab);
  });
  public readonly exceptionTabs = computed(() => {
    const rows = this.allExceptionRows();
    return EXCEPTION_TABS[this.gateMode() === 'out' ? 'out' : 'in'].map((t) => ({
      ...t,
      count: t.demo ? 0 : t.id === 'all' ? rows.length : rows.filter((r) => r.issue.tab === t.id).length,
    }));
  });
  /** True when the selected Exceptions tab has no data source yet (demo). */
  public readonly exceptionTabIsDemo = computed(() => !!this.exceptionTabs().find((t) => t.id === this.exceptionTab())?.demo);

  /** Current page of exception rows with the values the table shows. */
  public readonly pagedExceptionRows = computed(() => {
    const size = this.pageSize();
    const start = (this.displayPage() - 1) * size;
    return this.exceptionRows()
      .slice(start, start + size)
      .map((r) => ({ ...r, when: r.e.formattedCreatedAt || r.e.eventTime || '—' }));
  });

  /** Status tabs of the open page: Truck Queue / Departure Requests, or the section's Exceptions; none on All. */
  public readonly sectionTabs = computed<{ id: string; label: string; count: number | null; demo: boolean }[]>(() =>
    this.view === 'exceptions'
      ? this.exceptionTabs()
      : this.gateMode() === 'in'
        ? this.queueTabs()
        : this.gateMode() === 'out'
          ? this.departureTabs()
          : [],
  );
  public readonly activeSectionTab = computed<string>(() =>
    this.view === 'exceptions' ? this.exceptionTab() : this.gateMode() === 'out' ? this.departureTab() : this.queueTab(),
  );

  public setSectionTab(id: string): void {
    if (this.view === 'exceptions') this.exceptionTab.set(id as ExceptionTab);
    else if (this.gateMode() === 'out') this.departureTab.set(id as DepartureTab);
    else this.queueTab.set(id as QueueTab);
    this.currentPage.set(1);
    this.ensureRowSource();
  }

  public setQueueTab(tab: QueueTab): void {
    this.queueTab.set(tab);
    this.currentPage.set(1);
    this.ensureRowSource();
  }

  public toggleRowMenu(id: string, e: Event): void {
    e.stopPropagation();
    // Fixed position so the table's overflow never clips the menu; opens upward near the bottom of the screen.
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const want = { top: r.bottom + 130 > window.innerHeight ? r.top - 4 - 88 : r.bottom + 4, left: Math.max(8, r.right - 192) };
    this.menuPos.set(want);
    this.openRowMenu.update((cur) => (cur === id ? null : id));
    // A transformed ancestor makes `fixed` relative to itself: measure where the menu really landed and correct the difference.
    requestAnimationFrame(() => {
      const m = document.querySelector('[data-row-menu] [role="menu"]')?.getBoundingClientRect();
      if (m && (Math.abs(m.left - want.left) > 1 || Math.abs(m.top - want.top) > 1)) {
        this.menuPos.set({ top: want.top - (m.top - want.top), left: want.left - (m.left - want.left) });
      }
    });
  }

  public openReview(e?: GateEventItem): void {
    this.openRowMenu.set(null);
    this.router?.navigate(['/gate-events', this.gateMode() === 'out' ? 'out' : 'in', 'review', ...(e ? [this.visitIdOf(e)] : [])]);
  }

  /** Save Correction (board screen 6): applies the corrected values on screen. Nothing is saved until a correction API exists. */
  public saveCorrection(c: OcrCorrection): void {
    const apply = (e: GateEventItem): GateEventItem => ({
      ...e,
      containerNo: c.container || e.containerNo,
      ocrResult: c.container || e.ocrResult,
      truckNo: c.truck || e.truckNo,
      size: c.sizeType || e.size,
      notes: c.notes || e.notes,
      status: c.needsReview ? 'Review' : 'Verified',
      containers: e.containers.map((x, i) => (i === 0 ? { ...x, containerNo: c.container || x.containerNo, sealNo1: c.seal || x.sealNo1 } : x)),
    });
    const cur = this.selectedEventForDetails();
    if (!cur) return;
    const containerNo = c.container || cur.containerNo;
    // PATCH /gate/visits/{visitId}; the screen shows the edit once the API has it ("40' HC" is sent as Size "40").
    this.gateEventService
      .patchVisit(this.visitIdOf(cur), {
        ContainerNumber: containerNo,
        Size: /\d+/.exec(c.sizeType || cur.size || '')?.[0] ?? '',
        TruckNumber: c.truck || cur.truckNo || 'NA',
        ...(c.seal ? { SealNo: c.seal } : {}),
        ...(c.notes.trim() ? { Notes: c.notes.trim() } : {}),
      })
      .subscribe({
        next: () => {
          this.selectedEventForDetails.set(apply(cur));
          this.events.update((list) => list.map((e) => (e.id === cur.id ? apply(e) : e)));
          this.showToast(`Gate event updated: container no. ${containerNo}.`);
          // Top-bar bell, for whoever is signed in: what they changed.
          const who = this.authService.userName().trim();
          this.dashboardService.addNotice('Gate event edited', `${who ? `${who}, you` : 'You'} edited the gate event: container no. ${containerNo}`);
        },
        error: (err) => this.showToast(`The gate event could not be updated. ${apiError(err, '')}`.trim()),
      });
  }

  /** Applies the toolbar, filter panel, KPI-card and (Inbound) status-tab filters plus sorting to a list of rows. */
  private filterRows(list: GateEventItem[], ignoreSectionTab = false): GateEventItem[] {
    const tab = !ignoreSectionTab && this.gateMode() === 'in' ? this.queueTab() : 'all';
    const depTab = !ignoreSectionTab && this.gateMode() === 'out' ? this.departureTab() : 'all';
    const cycle = this.cycleFilter();
    const mode = this.gateMode();
    const kpi = this.selectedKpiFilter().replace(/\s+/g, ' ').trim();
    const conf = this.confidenceFilter();
    const query = this.searchQuery().trim().toLowerCase();
    const dateStr = this.dateFilter().trim();
    const containerQ = this.containerFilter().replace(/\s+/g, '').toLowerCase();
    const size = this.sizeFilter();
    const status = this.statusFilter();
    const rangeStart = rangeStartMs(this.rangeFrom());
    const rangeEnd = rangeEndMs(this.rangeTo());

    const filtered = list.filter((item) => {
      if (tab === 'queued') return false; // no queue state from the API yet
      if (tab === 'processing' && queueStatus(item) !== 'Processed') return false;
      if (depTab === 'ready' || depTab === 'progress') return false; // no departure requests from the API yet
      if (tab === 'review' && queueStatus(item) !== 'OCR Review') return false;
      if (depTab === 'review' && queueStatus(item) !== 'OCR Review') return false;
      if (tab === 'exceptions' && queueStatus(item) !== 'Exception') return false;
      if (containerQ && !item.containerNo.replace(/\s+/g, '').toLowerCase().includes(containerQ)) return false;
      if (size && sizeFeet(item.size) !== sizeFeet(size)) return false;
      if (status && item.status !== status) return false;
      if (rangeStart !== undefined || rangeEnd !== undefined) {
        const t = this.eventTime(item);
        if (rangeStart !== undefined && t < rangeStart) return false;
        if (rangeEnd !== undefined && t > rangeEnd) return false;
      }

      // Gate Mode / Direction filter
      const targetDir = mode === 'out' || cycle === 'OUT' ? 'OUT' : (mode === 'in' || cycle === 'IN' ? 'IN' : 'All');
      if (targetDir !== 'All' && item.direction !== targetDir) return false;

      // Active KPI Card Filter
      // Total Gate In / Out (24 Hrs) cards: that direction in the last 24 hours (as the API was asked).
      if (kpi === 'Total Gate In' && (item.direction !== 'IN' || this.eventTime(item) < Date.now() - DAY_MS)) return false;
      if (kpi === 'Total Gate Out' && (item.direction !== 'OUT' || this.eventTime(item) < Date.now() - DAY_MS)) return false;
      // Today cards: GET /gate/counts todayGateIn / todayGateOut count today (since midnight), so the rows match that.
      const today = isCreatedToday(item.createdAt || item.timestamp || item.formattedCreatedAt || item.eventTime);
      if (kpi === 'Today Gate In' && (!today || item.direction !== 'IN')) return false;
      if (kpi === 'Today Gate Out' && (!today || item.direction !== 'OUT')) return false;
      if (kpi === 'OCR Verified' && item.status !== 'Verified') return false;
      if (kpi === 'In Review' && item.status !== 'Review') return false;

      if (conf === 'High' && item.confidence < 95) return false;
      if (conf === 'Medium' && (item.confidence < 90 || item.confidence >= 95)) return false;
      if (conf === 'Low' && item.confidence >= 90) return false;

      if (dateStr) {
        const matchesDate =
          matchesDateFilter(item.createdAt, dateStr) ||
          matchesDateFilter(item.timestamp, dateStr) ||
          matchesDateFilter(item.formattedCreatedAt, dateStr) ||
          matchesDateFilter(item.eventTime, dateStr);
        if (!matchesDate) {
          return false;
        }
      }

      if (query) {
        const matchesContainer = item.containerNo.toLowerCase().includes(query);
        const matchesTruck = item.truckNo.toLowerCase().includes(query);
        const matchesDriver = item.driver.toLowerCase().includes(query);
        const matchesGate = item.gate.toLowerCase().includes(query);
        const matchesOcr = item.ocrResult.toLowerCase().includes(query);
        const matchesStatus = item.status.toLowerCase().includes(query);
        const matchesSize = item.size?.toLowerCase().includes(query);
        const matchesNotes = item.notes?.toLowerCase().includes(query);
        const matchesCreatedDate = (item.formattedCreatedAt || item.eventTime).toLowerCase().includes(query);
        const matchesSubContainers = item.containers?.some(
          (c) =>
            c.containerNo.toLowerCase().includes(query) ||
            c.cargoType.toLowerCase().includes(query) ||
            c.fullOrEmpty.toLowerCase().includes(query) ||
            c.sealNo1?.toLowerCase().includes(query) ||
            c.sealNo2?.toLowerCase().includes(query) ||
            c.location?.toLowerCase().includes(query),
        );
        if (
          !matchesContainer &&
          !matchesTruck &&
          !matchesDriver &&
          !matchesGate &&
          !matchesOcr &&
          !matchesStatus &&
          !matchesSize &&
          !matchesNotes &&
          !matchesCreatedDate &&
          !matchesSubContainers
        ) {
          return false;
        }
      }

      return true;
    });

    // Sorted by the clicked column header (or Sort by in the filter panel); ties newest first.
    return sortRows(filtered, this.sortBy() || 'date-desc', (e, col) => this.sortValue(e, col), (a, b) => this.eventTime(b) - this.eventTime(a));
  }

  /** What a column is sorted by: the value the cell shows. */
  private sortValue(e: GateEventItem, col: string): SortValue {
    switch (col) {
      case 'date':
        return this.eventTime(e);
      case 'cycle':
      case 'direction':
        return e.direction;
      case 'truck':
        return e.truckNo;
      case 'container':
        return e.containerNo;
      case 'size':
        return e.size || (e.isDualContainer ? '2x 20 FT' : e.containers?.[0]?.size || "40' HC");
      case 'ocr':
        return e.ocrResult;
      case 'confidence':
        return e.confidence;
      case 'status':
        return e.status;
      case 'queueStatus':
        return queueStatus(e);
      case 'damage':
        return e.damageFlag;
      default:
        return this.eventTime(e);
    }
  }

  /**
   * A column header was clicked: sort every matching event by it (not just the page shown). Any sort other than the
   * API's own (newest first) loads every matching visit, as the other browser-side filters do; once they are loaded,
   * another column only re-sorts them.
   */
  public setSort(sort: string): void {
    const loadedAll = this.needsAllRows();
    this.sortBy.set(sort);
    this.draftSort.set(sort);
    this.currentPage.set(1);
    if (loadedAll !== this.needsAllRows()) this.loadGateEvents();
  }

  private eventTime(e: GateEventItem): number {
    return typeof e.timestamp === 'number' && e.timestamp > 0 ? e.timestamp : (parseAnyDate(e.createdAt || e.eventTime)?.getTime() ?? 0);
  }

  public readonly paginatedEvents = computed<GateEventItem[]>(() => {
    if (this.serverTotal() !== null) return this.filteredEvents(); // the server sent just this page
    const size = this.pageSize();
    const start = (this.displayPage() - 1) * size;
    return this.filteredEvents().slice(start, start + size);
  });

  /** Current page clamped to the last page, so a shrinking list (tab switch, filter) never shows an empty page. */
  public readonly displayPage = computed<number>(() => Math.min(this.currentPage(), this.totalPages()));

  public readonly totalPages = computed<number>(() => Math.max(1, Math.ceil(this.totalItems() / this.pageSize())));

  public setPage(page: number): void {
    if (page >= 1 && page <= this.totalPages() && page !== this.currentPage()) {
      this.currentPage.set(page);
      if (this.serverTotal() !== null) this.loadGateEvents();
    }
  }

  public prevPage(): void {
    if (this.currentPage() > 1) {
      this.setPage(this.currentPage() - 1);
    }
  }

  public nextPage(): void {
    if (this.currentPage() < this.totalPages()) {
      this.setPage(this.currentPage() + 1);
    }
  }

  public onPageSizeChange(size: number): void {
    this.pageSize.set(size);
    this.currentPage.set(1);
    if (!this.needsAllRows()) this.loadGateEvents();
  }

  /** Reloads when a browser-only filter was just turned on (needs every row) or off (back to server paging). */
  private ensureRowSource(): void {
    if (this.needsAllRows() === (this.serverTotal() !== null)) this.loadGateEvents();
  }

  private getFallbackGateEvents(cycle: string): GateEventItem[] {
    const list: GateEventItem[] = [];
    const lines = ['MSCU', 'MEDU', 'CMAU', 'HMMU', 'OOLU', 'COSU', 'EGLU', 'ZIMU', 'ONEU', 'MAEU'];
    const count = 40;
    const targetDir = cycle === 'OUT' || this.gateMode() === 'out' ? 'OUT' : 'IN';

    for (let i = 1; i <= count; i++) {
      const line = lines[(i - 1) % lines.length];
      const cNo = `${line} ${(700000 + i * 2931).toString().slice(0, 6)} ${(i * 3) % 10}`;
      const truck = `MH ${(43 + (i % 5)).toString().padStart(2, '0')} AB ${1000 + i * 77}`;
      const hoursAgo = i * 2.5;
      const d = new Date(Date.now() - hoursAgo * 3600000);
      const timeStr =
        d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
        ', ' +
        d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

      list.push({
        id: `gate-mock-${targetDir.toLowerCase()}-${i}`,
        eventTime: timeStr,
        createdAt: d.toISOString(),
        formattedCreatedAt: timeStr,
        timestamp: d.getTime(),
        gate: `GATE-0${(i % 3) + 1}`,
        direction: targetDir,
        truckNo: truck,
        containerNo: cNo,
        size: i % 3 === 0 ? '20 FT' : "40' HC",
        isDualContainer: false,
        containers: [
          {
            index: 1,
            containerNo: cNo,
            size: i % 3 === 0 ? '20 FT' : "40' HC",
            isoCode: i % 3 === 0 ? '22G1' : '45G1',
            confidence: 94 + (i % 6),
            tareWeight: i % 3 === 0 ? '2,250 kg' : '3,800 kg',
            sealNo1: `SEAL-${90000 + i * 19}`,
            sealNo2: '-',
            customSealNo: '-',
            cargoType: 'General Cargo',
            fullOrEmpty: i % 4 === 0 ? 'Empty' : 'Full',
            location: targetDir === 'OUT' ? 'Outbound Gate' : 'Block A / Bay 02',
            condition: 'Sound',
            damageFlag: false,
            photos: [],
          },
        ],
        ocrResult: cNo,
        confidence: 94 + (i % 6),
        driver: `Driver ${i}`,
        status: 'Verified',
        damageFlag: false,
        photos: [],
        notes: `Simulated Record ${i}`,
      });
    }
    return list;
  }

  public onSearchChange(q: string): void {
    this.searchQuery.set(q);
    this.currentPage.set(1);
    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }
    this.searchTimeout = setTimeout(() => {
      this.loadGateEvents();
    }, 300);
  }

  public onConfidenceChange(c: string): void {
    this.confidenceFilter.set(c);
    this.currentPage.set(1);
    this.ensureRowSource();
  }

  public onCycleFilterChange(cycle: string): void {
    this.cycleFilter.set(cycle);
    this.currentPage.set(1);
    this.loadGateEvents();
  }

  public readonly isAllSelected = computed<boolean>(() => {
    const current = this.paginatedEvents();
    if (!current.length) return false;
    const selected = this.selectedIds();
    return current.every((e) => selected.has(e.id));
  });

  public readonly selectedCount = computed<number>(() => this.selectedIds().size);

  public clearSelection(): void {
    this.selectedIds.set(new Set());
  }

  public setActiveTab(tab: 'all' | 'arrivals' | 'departures'): void {
    this.activeTab.set(tab);
    if (tab === 'arrivals') {
      this.cycleFilter.set('IN');
    } else if (tab === 'departures') {
      this.cycleFilter.set('OUT');
    } else {
      this.cycleFilter.set(this.gateMode() === 'all' ? 'All' : (this.gateMode() === 'out' ? 'OUT' : 'IN'));
    }
    this.currentPage.set(1);
    this.loadGateEvents();
  }

  public toggleSelectAll(): void {
    const current = this.paginatedEvents();
    const selected = new Set(this.selectedIds());

    if (this.isAllSelected()) {
      current.forEach((e) => selected.delete(e.id));
    } else {
      current.forEach((e) => selected.add(e.id));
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

  /** All tab row click: opens the same page as Inbound > Arrival Details (IN) or Outbound > Departure Validation (OUT). */
  public openDetails(event: GateEventItem): void {
    const path = event.direction === 'OUT' ? '/gate-events/out/validation' : '/gate-events/in/details';
    this.router?.navigate([path, this.visitIdOf(event)], { state: { fromAll: true } });
  }

  public closeDetails(): void {
    // On a detail page, Back returns to the list it was opened from (All, or the section's Truck Queue / Departure Requests).
    if (this.isDetailRoute) {
      // Opened from another screen of the app (Inventory, a task, the list...): go back to exactly that screen.
      if ((history.state?.navigationId ?? 0) > 1) return void this.locationSvc.back();
      if (history.state?.fromAll) {
        this.router?.navigate(['/gate-events']);
        return;
      }
      this.router?.navigate(['/gate-events', this.gateMode() === 'out' ? 'out' : 'in']);
      return;
    }
    this.selectedEventForDetails.set(null);
  }

  public viewSelectedDetails(): void {
    const selected = Array.from(this.selectedIds());
    if (selected.length > 0) {
      const found = this.events().find((e) => e.id === selected[0]);
      if (found) {
        this.openDetails(found);
        return;
      }
    }
    if (this.paginatedEvents().length > 0) {
      this.openDetails(this.paginatedEvents()[0]);
    }
  }

  public approveSelected(): void {
    const selected = this.selectedIds();
    if (!selected.size) {
      this.showToast('Please select at least one event to approve.');
      return;
    }

    this.events.update((list) =>
      list.map((item) => (selected.has(item.id) ? { ...item, status: 'Verified' as EventStatus } : item)),
    );

    this.showToast(`Approved ${selected.size} gate events successfully.`);
    this.selectedIds.set(new Set());
  }

  public reprocessOcr(): void {
    const selected = this.selectedIds();
    const count = selected.size || this.filteredEvents().length;
    this.showToast(`Reprocessing OCR neural model for ${count} container scans...`);
  }

  /** Exports the checked rows if any; otherwise the visible page or every row matching the filters. */
  public exportData(scope: 'page' | 'all' = 'all'): void {
    this.showExportMenu.set(false);
    const selected = this.selectedIds();
    const hasSelection = selected.size > 0;

    // Server-paged: only this page is loaded, so fetch every matching visit for "All data".
    if (scope === 'all' && !hasSelection && this.serverTotal() !== null) {
      this.showToast(this.i18n.translate('GATE_EVENTS.TOAST_PREPARING_EXPORT'));
      this.fetchAllVisits(this.visitQuery()).subscribe(({ items }) => {
        const rows = uniqueVisits(items).flatMap((v) => this.mapVisitToGateEventItems(v, this.gateMode()));
        this.downloadCsv(this.filterRows(rows), false, 0);
      });
      return;
    }

    const exceptionEvents = (rows: { e: GateEventItem }[]) => [...new Set(rows.map((r) => r.e))];
    const data = hasSelection
      ? this.events().filter((e) => selected.has(e.id))
      : this.view === 'exceptions'
        ? exceptionEvents(scope === 'page' ? this.pagedExceptionRows() : this.exceptionRows())
        : scope === 'page'
          ? this.paginatedEvents()
          : this.filteredEvents();
    this.downloadCsv(data, hasSelection, selected.size);
  }

  private downloadCsv(data: GateEventItem[], hasSelection: boolean, selectedCount: number): void {

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      ['Event Time,Cycle,Direction,Truck No,Container No,OCR Result,Confidence,Status,Damage Flag']
        .concat(
          data.map(
            (e) =>
              `"${e.eventTime}","${e.gate}","${e.direction}","${e.truckNo}","${e.containerNo}","${e.ocrResult}",${e.confidence}%,"${e.status}","${e.damageFlag ? 'Yes' : 'No'}"`,
          ),
        )
        .join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    const downloadName = hasSelection
      ? `gate-events-selected-${selectedCount}-${new Date().toISOString().slice(0, 10)}.csv`
      : `gate-events-${new Date().toISOString().slice(0, 10)}.csv`;
    link.setAttribute('download', downloadName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.showToast(
      hasSelection
        ? this.i18n.translate('GATE_EVENTS.TOAST_EXPORTED_SELECTED', { count: selectedCount })
        : this.i18n.translate('GATE_EVENTS.TOAST_EXPORTING_CSV'),
    );
  }

  public approveSingleEvent(event: GateEventItem): void {
    this.events.update((list) =>
      list.map((item) => (item.id === event.id ? { ...item, status: 'Verified' as EventStatus } : item)),
    );
    this.selectedEventForDetails.update((curr) => (curr ? { ...curr, status: 'Verified' } : null));
    this.showToast(this.i18n.translate('GATE_EVENTS.TOAST_VERIFIED', { containerNo: event.containerNo }));
  }

  public flagForInspection(event: GateEventItem): void {
    this.events.update((list) =>
      list.map((item) =>
        item.id === event.id ? { ...item, damageFlag: true, status: 'Review' as EventStatus } : item,
      ),
    );
    this.selectedEventForDetails.update((curr) => (curr ? { ...curr, damageFlag: true, status: 'Review' } : null));
    this.showToast(this.i18n.translate('GATE_EVENTS.TOAST_FLAGGED_INSPECTION', { containerNo: event.containerNo }));
  }

  public getEventDetail(event: GateEventItem) {
    const eventId = event.rawVisit?.visitId || event.id || 'VISIT-001';
    const cleanTruck = (event.truckNo || (event.rawVisit as any)?.truckNumber || '-').replace(/\s+/g, '').toUpperCase();
    const cleanContainer = (event.containerNo || 'MSCU1234567').replace(/\s+/g, '').toUpperCase();
    const primaryContainer = event.containers?.[0];
    const containerSize = primaryContainer?.size || (event.rawVisit?.containerSize ? `${event.rawVisit.containerSize} FT` : '40 FT');

    return {
      eventId,
      truckNo: cleanTruck,
      containerNo: cleanContainer,
      containerSize,
      fullOrEmpty: primaryContainer?.fullOrEmpty || 'Full',
      sealNo: primaryContainer?.sealNo1 && primaryContainer?.sealNo1 !== '-' ? primaryContainer.sealNo1 : ((event.rawVisit as any)?.sealNo || '-'),
      truckConfidence: event.rawVisit?.truckConfidence
        ? Math.round(event.rawVisit.truckConfidence * 100)
        : Math.max(95, event.confidence),
      containerConfidence: event.confidence,
      sizeConfidence: Math.max(92, event.confidence - 1),
      fullConfidence: Math.max(90, event.confidence - 2),
      sealConfidence: Math.max(90, event.confidence - 3),
      overallConfidence: event.confidence,
      gate: event.gate.replace('GATE-', 'Gate ').replace('0', ''),
      terminal: 'Prosper CFS Terminal',
      driver: event.driver || 'Driver (Unassigned)',
      driverPhone: (event.rawVisit as any)?.driverPhone || '9876543210',
      transporter: (event.rawVisit as any)?.transporterName || 'Logistics Transporter',
      appointmentLink: (event.rawVisit as any)?.appointmentNumber || `APPT-${eventId}`,
      operatorReviewStatus: event.status === 'Verified' ? 'Verified by Admin User' : 'Pending Operator Review',
      remarks: event.notes || 'No issues found',
      damageDetected: event.damageFlag,
      sealIntact: true,
      containerClean: true,
      doorCondition: 'Closed',
      temperature: 'N/A',
      capturedImages: event.photos.map((p, idx) => ({
        title: `${idx + 1}. ${p.label}`,
        time: event.eventTime,
        url: p.url || '',
        tag: p.tag || 'CAM',
      })),
      timeline: [
        {
          label: 'Captured',
          time: event.eventTime,
          actor: 'Camera System',
          icon: 'camera',
          color: 'blue',
        },
        {
          label: 'OCR Processed',
          time: event.eventTime,
          actor: 'AI Engine',
          icon: 'target',
          color: 'purple',
        },
        {
          label: 'Verified',
          time: event.eventTime,
          actor: 'Admin User',
          icon: 'shield',
          color: 'green',
        },
      ],
      systemNotes: [
        { text: `Gate visit recorded (${eventId}).`, time: 'Just now' },
        { text: 'OCR accuracy verified against gate lane cameras.', time: 'Just now' },
      ],
    };
  }

  public copyEventId(idStr: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(idStr);
    }
    this.copyFeedback.set(true);
    this.showToast(this.i18n.translate('GATE_EVENTS.TOAST_COPIED_ID', { id: idStr }));
    setTimeout(() => this.copyFeedback.set(false), 2500);
  }

  public toggleExportDropdown(): void {
    this.exportDropdownOpen.update((v) => !v);
  }

  public printEvent(): void {
    this.exportDropdownOpen.set(false);
    if (typeof window !== 'undefined') {
      window.print();
    }
  }

  public exportEventJson(event: GateEventItem): void {
    this.exportDropdownOpen.set(false);
    const detail = this.getEventDetail(event);
    const blob = new Blob([JSON.stringify({ ...event, detail }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${detail.eventId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    this.showToast(this.i18n.translate('GATE_EVENTS.TOAST_EXPORTED_JSON', { id: detail.eventId }));
  }

  public reRunOcrForEvent(event: GateEventItem): void {
    this.showToast(this.i18n.translate('GATE_EVENTS.TOAST_OCR_RERUN', { containerNo: event.containerNo }));
  }

  public markExceptionForEvent(event: GateEventItem): void {
    this.flagForInspection(event);
  }

  /** Create Task (event detail, arrival details, departure validation): the task form with this container filled in. */
  public createTaskForEvent(event: GateEventItem): void {
    this.createTask(event);
  }

  public openGateInModal(): void {
    this.isGateInModalOpen.set(true);
  }

  public openNonErpContainerModal(): void {
    this.isNonErpView.set(true);
  }

  public closeNonErpView(): void {
    this.isNonErpView.set(false);
  }

  public handleNonErpToast(message: string): void {
    this.showToast(message);
  }

  public closeGateInModal(): void {
    this.isGateInModalOpen.set(false);
  }

  public handleGateInSave(data: any): void {
    this.closeGateInModal();
    this.showToast(this.i18n.translate('GATE_EVENTS.TOAST_MANUAL_RECORDED'));

    const captureReq: GateEventCaptureRequest = {
      visitId: data?.visitId || `VISIT-${Date.now()}`,
      eventType: data?.direction || 'IN',
      deviceId: data?.gate || 'GATE-01',
      capturedAt: new Date().toISOString(),
      container: {
        containerNumber: data?.containerNo,
        containerNumberConfidence: 0.98,
        size: data?.size || '40FT',
      },
      truck: {
        truckNumber: data?.truckNo,
      },
      driver: {
        driverName: data?.driver,
      },
    };

    this.gateEventService.captureGateEvent(captureReq).subscribe({
      next: () => {
        this.countsKey = ''; // a new gate event changes the counts
        this.loadGateEvents();
      },
      error: () => {
        this.loadGateEvents();
      },
    });
  }

  public openRowLightbox(photos: GateCameraPhoto[], initialIndex: number = 0, eventTitle?: string, e?: MouseEvent): void {
    if (e) e.stopPropagation();
    if (!photos || photos.length === 0) return;
    const safeIndex = Math.max(0, Math.min(initialIndex, photos.length - 1));
    this.activeLightboxGallery.set({
      photos,
      currentIndex: safeIndex,
      eventTitle,
    });
  }

  /** Row whose photos are being fetched (shows a spinner on its photo icon). */
  public readonly photosLoadingId = signal<string | null>(null);

  public isPhotosLoading(e: GateEventItem): boolean {
    return this.photosLoadingId() === this.visitIdOf(e);
  }

  /** Photo icon click: fetch this record from GET /gate/visits/{visitId}, then open its images in the viewer. */
  public openVisitPhotos(e: GateEventItem, ev?: MouseEvent): void {
    ev?.stopPropagation();
    if (this.photosLoadingId()) return;
    const visitId = this.visitIdOf(e);
    this.photosLoadingId.set(visitId);
    // The row's own event: Gate In (inbound) or Gate Out (outbound), so the backend sends that event's images.
    this.gateEventService
      .getVisitById(visitId, undefined, e.direction === 'OUT' ? 'GATE_OUT' : e.direction === 'IN' ? 'GATE_IN' : undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((visit) => {
        this.photosLoadingId.set(null);
        const photos = (visit ? this.mapVisitToGateEventItems(visit, this.gateMode())[0]?.photos : undefined) ?? [];
        if (!photos.length) {
          this.showToast(this.i18n.translate('GATE_EVENTS.TOAST_NO_PHOTOS'));
          return;
        }
        this.openRowLightbox(photos, 0, e.containerNo || e.truckNo);
      });
  }

  public openLightbox(title: string, url: string, e?: MouseEvent): void {
    if (e) e.stopPropagation();
    this.activeLightboxGallery.set({
      photos: [{ label: title, tag: 'CAM', color: '#1f487e', url }],
      currentIndex: 0,
      eventTitle: title,
    });
    this.activeLightboxPhoto.set({ title, url });
  }

  public closeLightbox(): void {
    this.activeLightboxGallery.set(null);
    this.activeLightboxPhoto.set(null);
  }

  private showToast(msg: string): void {
    this.alertMessage.set(msg);
    setTimeout(() => {
      if (this.alertMessage() === msg) {
        this.alertMessage.set('');
      }
    }, 4000);
  }
}
