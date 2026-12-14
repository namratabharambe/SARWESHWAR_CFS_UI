import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { AuthService } from 'core/services/auth/auth.service';
import { ApiUrlService } from 'core/services/api.url.service';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { InventoryApiService, pick } from 'shared/services/inventory-api.service';
import { parseDwellSummary } from 'shared/utility/dwell-tiers';
import { ReportsDataService } from '../reports-data.service';
import { C, INVENTORY_STATUS, lastDays, wave } from '../reports-demo.data';
import { downloadCsv, downloadExcel, kpiSection, seriesSection, sliceSection } from 'shared/components/organisms/rp/rp-export';
import { RpExportFormat, RpPageComponent } from 'shared/components/organisms/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/organisms/rp/rp-widgets';
import { RouterLink } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { GatePerformanceComponent } from 'app/features/dashboard/components/gate-performance/gate-performance.component';

const n = (v: number): string => v.toLocaleString('en-US');

const normalizeKey = (k: string): string => k.toLowerCase().replace(/[^a-z0-9]/g, '');

function readNumericValue(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '' && !isNaN(Number(raw))) return Number(raw);
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const inner = pick(raw, 'count', 'total', 'value', 'containers');
    if (inner !== undefined && inner !== null && !isNaN(Number(inner))) return Number(inner);
  }
  return undefined;
}

function readBucketCount(sources: unknown[], candidateKeys: string[]): number | undefined {
  const normalizedCandidates = candidateKeys.map(normalizeKey);
  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    if (Array.isArray(src)) {
      for (const item of src) {
        const name = String(pick(item, 'cargoType', 'status', 'type', 'label', 'name', 'key') ?? '');
        if (name && normalizedCandidates.includes(normalizeKey(name))) {
          const val = readNumericValue(item);
          if (val !== undefined) return val;
        }
      }
      continue;
    }
    const obj = src as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      if (normalizedCandidates.includes(normalizeKey(k))) {
        const val = readNumericValue(v);
        if (val !== undefined) return val;
      }
    }
    const items = pick(obj, 'items', 'data', 'list');
    if (Array.isArray(items)) {
      const fromItems = readBucketCount([items], candidateKeys);
      if (fromItems !== undefined) return fromItems;
    }
  }
  return undefined;
}

const DB_COLORS: Record<string, string> = { Import: '#16aa69', Export: '#29a3e8', Empty: '#94a3b8' };

/** The main Dashboard's card look (tokens, card, title, tooltip, donut) for the two cards that copy it. */
const EXEC_DB_STYLES = `
  :host ::ng-deep .exec-db {
    --db-surface: #ffffff; --db-line: #e0eaf2; --db-text: #041d3c; --db-text-2: #3d5670; --db-muted: #5a758d; --db-accent: #0069bc;
    --db-shadow: 0 2px 10px -6px rgba(4, 29, 60, 0.18); --db-shadow-hover: 0 10px 26px -10px rgba(4, 29, 60, 0.25);
    --db-series-in: #16aa69; --db-series-out: #29a3e8; --db-series-yard: #e8552a;
  }
  :host-context(.dark) ::ng-deep .exec-db {
    --db-surface: #162038; --db-line: #2b3a5c; --db-text: #eef2ff; --db-text-2: #b3c0dc; --db-muted: #8494b6; --db-accent: #4da3ff;
    --db-shadow: 0 8px 26px -10px rgba(0, 0, 0, 0.6); --db-shadow-hover: 0 16px 36px -12px rgba(0, 0, 0, 0.75);
    --db-series-in: #34d399; --db-series-out: #38bdf8; --db-series-yard: #fb923c;
  }
  :host ::ng-deep .exec-db .dashboard-card { background: var(--db-surface) !important; border: 1px solid var(--db-line) !important; border-radius: 12px !important; box-shadow: var(--db-shadow) !important; }
  :host ::ng-deep .exec-db .dashboard-card:hover { box-shadow: var(--db-shadow-hover) !important; }
  :host ::ng-deep .exec-db .card-title { font-size: 15px; font-weight: 700; color: var(--db-text); }
  :host ::ng-deep .exec-db .card-link { flex-shrink: 0; font-size: 12px; font-weight: 600; color: var(--db-accent); text-decoration: underline; text-underline-offset: 2px; }
  :host ::ng-deep .exec-db .chart-tip { position: absolute; z-index: 5; display: flex; min-width: 130px; flex-direction: column; gap: 3px; padding: 8px 10px; border: 1px solid var(--db-line); border-radius: 10px; background: var(--db-surface); box-shadow: var(--db-shadow-hover); font-size: 11px; color: var(--db-text-2); pointer-events: none; }
  :host ::ng-deep .exec-db .chart-tip b { color: var(--db-text); }
  :host ::ng-deep .exec-db .chart-tip span { display: flex; align-items: center; gap: 6px; }
  :host ::ng-deep .exec-db .chart-tip span b { margin-left: auto; }
  :host ::ng-deep .exec-db .chart-tip i { height: 7px; width: 7px; border-radius: 2px; }
  .donut-wrap { position: relative; height: 120px; width: 120px; flex-shrink: 0; }
  .donut { height: 100%; width: 100%; transform: rotate(-90deg); }
  .donut-track { fill: none; stroke: var(--db-line); stroke-width: 5; }
  .donut-arc { fill: none; stroke-width: 5; transition: stroke-dasharray 0.4s ease; cursor: pointer; }
  .donut-center { position: absolute; inset: 0; pointer-events: none; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .donut-value { font-size: 18px; font-weight: 800; line-height: 1.1; color: var(--db-text); }
  .donut-label { font-size: 10px; font-weight: 600; color: var(--db-muted); }
  .legend-row { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--db-text-2); }
  .legend-dot { height: 8px; width: 8px; flex-shrink: 0; border-radius: 50%; }
  .legend-name { font-weight: 600; }
  .legend-val { margin-left: auto; padding-left: 10px; font-weight: 800; color: var(--db-text); }
`;

/** Screen 1: Executive KPI Dashboard. KPI cards come from GET /gate/counts; Yard Inventory uses GET /inventory/counts; Yard Occupancy uses GET /yard/summary. */
@Component({
  selector: 'app-report-executive',
  standalone: true,
  imports: [DecimalPipe, RouterLink, RpPageComponent, DateRangePresetPickerComponent, GatePerformanceComponent, ...RP_UI, TranslatePipe],
  styles: [EXEC_DB_STYLES],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page
      [title]="'REPORTS.EXEC_TITLE' | translate"
      [exportable]="true"
      [exportFormats]="true"
      (exported)="export('csv')"
      (exportedFormat)="export($event)">
      <ng-container filters>
        <app-date-range-preset-picker [(value)]="data.range" [(timeFrom)]="data.timeFrom" [(timeTo)]="data.timeTo" />
      </ng-container>

      <rp-kpis [items]="kpis()" />

      <!-- Container Movement Trend and Yard Inventory: the same cards as the main Dashboard -->
      <section class="rp-grid exec-db" style="--cols: 4">
        <app-gate-performance class="rp-span-2 block min-w-0" [activities]="data.rangeActivities()" [start]="data.window().start" [end]="data.window().end" [showInYard]="false" />
        <div class="dashboard-card flex h-full min-w-0 flex-col p-4">
          <div class="mb-3 flex items-center justify-between gap-2">
            <h3 class="card-title truncate">{{ 'REPORTS.YARD_INVENTORY_LIVE' | translate }}</h3>
            @if (inventory().live) {<a routerLink="/inventory" class="card-link">{{ 'COMMON.VIEW_MORE' | translate }}</a>} @else {<span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span>}
          </div>
          <div class="flex flex-1 items-center justify-center gap-3">
            <div class="donut-wrap">
              <svg viewBox="0 0 42 42" class="donut" role="img" [attr.aria-label]="inventory().total + ' ' + ('REPORTS.CONTAINERS_LOWER' | translate)">
                <circle cx="21" cy="21" r="15.9" class="donut-track" />
                @for (s of invDonut(); track s.label) {
                  @if (s.dash > 0) {
                    <circle cx="21" cy="21" r="15.9" pathLength="100" class="donut-arc" [style.stroke]="s.color" [style.stroke-width]="invHover() === s.label ? 6.5 : 5"
                      (mouseenter)="invHover.set(s.label)" (mouseleave)="invHover.set('')" [attr.stroke-dasharray]="s.dash + ' ' + (100 - s.dash)" [attr.stroke-dashoffset]="s.offset" />
                  }
                }
              </svg>
              <div class="donut-center">
                <span class="donut-value">{{ inventory().total | number }}</span>
                <span class="donut-label">{{ 'COMMON.CONTAINERS' | translate }}</span>
              </div>
              @if (invHovered(); as h) {
                <div class="chart-tip" style="left: 50%; top: 0; transform: translate(-50%, -105%)">
                  <b>{{ cargoKey(h.label) | translate }}</b>
                  <span><i [style.background]="h.color"></i>{{ 'COMMON.CONTAINERS' | translate }} <b>{{ h.value | number }}</b></span>
                  <span>{{ 'REPORTS.SHARE' | translate }} <b>{{ h.pct }}%</b></span>
                </div>
              }
            </div>
            <ul class="flex min-w-0 flex-col gap-1.5">
              @for (s of invDonut(); track s.label) {
                <li class="legend-row" (mouseenter)="invHover.set(s.label)" (mouseleave)="invHover.set('')">
                  <span class="legend-dot" [style.background]="s.color"></span>
                  <span class="legend-name">{{ cargoKey(s.label) | translate }}</span>
                  <span class="legend-val">{{ s.value | number }}</span>
                </li>
              }
            </ul>
          </div>
        </div>
        <div class="rp-card">
          <div class="rp-card-head">
            <h3 class="rp-card-title">{{ 'REPORTS.YARD_OCCUPANCY' | translate }}</h3>
          </div>
          <rp-donut [slices]="yardOccupancy().slices" [center]="yardOccupancy().center" [caption]="yardOccupancy().caption" [legend]="false" />
          <p class="mt-2 text-center text-xs font-bold" style="color: #0f9d58">{{ yardOccupancy().footer }}</p>
        </div>
      </section>
    </rp-page>
  `,
})
export class ExecutiveComponent implements OnInit, OnDestroy {
  public readonly data = inject(ReportsDataService);
  private readonly i18n = inject(LocalizationService);
  private readonly http = inject(HttpClient, { optional: true });
  private readonly apiUrlService = inject(ApiUrlService, { optional: true });
  private readonly inventoryApi = inject(InventoryApiService, { optional: true });
  private readonly auth = inject(AuthService, { optional: true });
  private rangeEffectInitialized = false;
  private siteEffectInitialized = false;
  private countsSub?: Subscription;
  private dwellSummarySub?: Subscription;
  private yardSummarySub?: Subscription;

  public readonly liveCounts = signal<unknown | null>(null);
  public readonly liveDwellSummary = signal<unknown | null>(null);
  public readonly liveYardSummary = signal<Record<string, any> | null>(null);

  constructor() {
    effect(() => {
      this.data.window();
      if (!this.rangeEffectInitialized) {
        this.rangeEffectInitialized = true;
        return;
      }
      untracked(() => this.data.loadForRange());
    });

    if (this.auth) {
      effect(() => {
        this.auth?.selectedSiteId();
        this.auth?.selectedClientId();
        if (!this.siteEffectInitialized) {
          this.siteEffectInitialized = true;
          return;
        }
        untracked(() => {
          this.data.loadForRange();
          this.loadInventoryCounts();
          this.loadDwellSummary();
          this.loadYardSummary();
        });
      });
    }
  }

  public ngOnInit(): void {
    this.data.loadForRange();
    this.loadInventoryCounts();
    this.loadDwellSummary();
    this.loadYardSummary();
  }

  public ngOnDestroy(): void {
    this.countsSub?.unsubscribe();
    this.dwellSummarySub?.unsubscribe();
    this.yardSummarySub?.unsubscribe();
  }

  public loadInventoryCounts(): void {
    if (!this.inventoryApi) {
      this.liveCounts.set(null);
      return;
    }
    this.countsSub?.unsubscribe();
    this.countsSub = this.inventoryApi.counts().subscribe({
      next: (res) => this.liveCounts.set(res ?? null),
      error: () => this.liveCounts.set(null),
    });
  }

  public loadDwellSummary(): void {
    if (!this.inventoryApi) {
      this.liveDwellSummary.set(null);
      return;
    }
    this.dwellSummarySub?.unsubscribe();
    this.dwellSummarySub = this.inventoryApi.dwellSummary().subscribe({
      next: (res) => this.liveDwellSummary.set(res ?? null),
      error: () => this.liveDwellSummary.set(null),
    });
  }

  public loadYardSummary(): void {
    if (!this.http) {
      this.liveYardSummary.set(null);
      return;
    }
    const base = (this.apiUrlService?.yardOpsApiUrl || 'https://api.smartyard.prosperinfotech.com/yardops/api').replace(/\/+$/, '');
    const endpoint = base.endsWith('/yard/summary') ? base : `${base}/yard/summary`;
    this.yardSummarySub?.unsubscribe();
    this.yardSummarySub = this.http.get<any>(endpoint).subscribe({
      next: (res) => {
        const payload =
          res && typeof res === 'object' && 'data' in res && res.data
            ? res.data
            : res && typeof res === 'object' && 'result' in res && res.result
              ? res.result
              : res && typeof res === 'object' && 'summary' in res && res.summary
                ? res.summary
                : res;
        this.liveYardSummary.set(payload && typeof payload === 'object' ? payload : null);
      },
      error: () => this.liveYardSummary.set(null),
    });
  }

  public readonly yardOccupancy = computed(() => {
    const s = this.liveYardSummary();
    if (s) {
      const blocksArr = Array.isArray(pick(s, 'blocks')) ? pick(s, 'blocks') : [];
      const sumBlock = (keys: string[]) =>
        blocksArr.reduce((acc: number, b: any) => acc + (readNumericValue(pick(b, ...keys)) ?? 0), 0);

      const totalSlots = readNumericValue(pick(s, 'totalSlots', 'total')) ?? (blocksArr.length ? sumBlock(['totalSlots', 'total', 'capacity']) : 0);
      const rawOccupied =
        readNumericValue(pick(s, 'occupied', 'occupiedSlots')) ?? (blocksArr.length ? sumBlock(['occupied', 'occupiedSlots']) : undefined);
      const rawAvailable =
        readNumericValue(pick(s, 'available', 'availableSlots', 'free')) ?? (blocksArr.length ? sumBlock(['available', 'availableSlots', 'free']) : undefined);
      const rawPct = readNumericValue(pick(s, 'occupiedPercentage', 'occupancyPercentage', 'percentage'));
      const totalBlocks = readNumericValue(pick(s, 'totalBlocks', 'blocksCount')) ?? blocksArr.length;

      const occupied = rawOccupied ?? (totalSlots > 0 && rawAvailable !== undefined ? Math.max(0, totalSlots - rawAvailable) : 0);
      const available = rawAvailable ?? Math.max(0, totalSlots - occupied);
      const pctRaw = rawPct ?? (totalSlots > 0 ? (occupied / totalSlots) * 100 : 0);
      const pct = Math.round(pctRaw * 10) / 10;
      const pctText = Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
      return {
        live: true,
        occupied,
        available,
        totalSlots,
        totalBlocks,
        center: pctText,
        caption: `${n(occupied)} / ${n(totalSlots)} ${this.i18n.translate('REPORTS.SLOTS_LOWER')}`,
        footer: totalBlocks > 0 ? `${n(available)} ${this.i18n.translate('REPORTS.AVAILABLE_LOWER')} · ${totalBlocks} ${this.i18n.translate('REPORTS.BLOCKS_LOWER')}` : `${n(available)} ${this.i18n.translate('REPORTS.SLOTS_AVAILABLE_LOWER')}`,
        slices: [
          { label: this.i18n.translate('YARD_MAP.OCCUPIED'), value: occupied, color: C.blue },
          { label: this.i18n.translate('REPORTS.FREE'), value: available, color: '#d5dde8' },
        ],
      };
    }

    return {
      live: false,
      occupied: 0,
      available: 0,
      totalSlots: 0,
      totalBlocks: 0,
      center: '0%',
      caption: `0 / 0 ${this.i18n.translate('REPORTS.SLOTS_LOWER')}`,
      footer: `0 ${this.i18n.translate('REPORTS.SLOTS_AVAILABLE_LOWER')}`,
      slices: [
        { label: this.i18n.translate('YARD_MAP.OCCUPIED'), value: 0, color: C.blue },
        { label: this.i18n.translate('REPORTS.FREE'), value: 1, color: '#d5dde8' },
      ],
    };
  });

  public readonly kpis = computed<RpKpiData[]>(() => {
    const d = this.data;
    const counts = d.gateCounts();
    const real = d.hasGateData();

    const hasTotalCount = typeof counts?.totalCount === 'number';
    const hasTotalIn = typeof counts?.totalGateIn === 'number';
    const hasTotalOut = typeof counts?.totalGateOut === 'number';
    const rawAlerts = counts?.activeAlert ?? counts?.activeAlerts;
    const hasAlerts = typeof rawAlerts === 'number';

    const totalContainers = hasTotalCount
      ? counts!.totalCount!
      : hasTotalIn || hasTotalOut
        ? (counts?.totalGateIn ?? 0) + (counts?.totalGateOut ?? 0)
        : d.totalContainers() || 1428;

    // Gate In / Out: the window's gate events, counted as Gate Events counts them (same eventFrom / eventTo query);
    // /gate/counts only while those have not loaded.
    // Default view (Last 24 Hours, no time range): the last 24 hours' gate events, the same count as the Dashboard and Gate Events.
    const g24 = d.gate24();
    const live = !!g24 || d.eventsLoaded();
    const gateIn = g24 ? g24.gateIn : live ? d.gateIn() : hasTotalIn ? counts!.totalGateIn! : 892;
    const gateOut = g24 ? g24.gateOut : live ? d.gateOut() : hasTotalOut ? counts!.totalGateOut! : 286;
    const activeAlerts = hasAlerts ? rawAlerts! : d.activeAlerts() || 98;
    const ds = parseDwellSummary(this.liveDwellSummary());

    // Gate On-Site and Avg Dwell Time come from GET /inventory/dwell/summary.
    return [
      { label: this.i18n.translate('REPORTS.KPI_TOTAL_CONTAINERS'), value: n(totalContainers), icon: 'inventory_2', tone: 'blue', delta: `↑ 1.2% ${this.i18n.translate('REPORTS.VS_LAST_MONTH')}`, demo: !hasTotalCount && !hasTotalIn && !hasTotalOut && !d.totalContainers() },
      { label: this.i18n.translate('REPORTS.GATE_IN'), value: n(gateIn), icon: 'login', tone: 'green', delta: '↑ 1.5%', demo: !live && !hasTotalIn },
      { label: this.i18n.translate('REPORTS.GATE_OUT'), value: n(gateOut), icon: 'logout', tone: 'amber', delta: '↓ 1.2%', deltaTone: 'bad', demo: !live && !hasTotalOut },
      { label: this.i18n.translate('REPORTS.KPI_GATE_ON_SITE'), value: ds.inYard !== null ? n(ds.inYard) : '—', icon: 'local_shipping', tone: 'sky', delta: '' },
      { label: this.i18n.translate('REPORTS.KPI_AVG_DWELL_TIME'), value: ds.avgDwellValue ?? '—', unit: ds.avgDwellValue !== null ? ds.avgDwellUnit : '', icon: 'schedule', tone: 'gray', delta: '' },
      { label: this.i18n.translate('REPORTS.KPI_ACTIVE_ALERTS'), value: n(activeAlerts), icon: 'warning_amber', tone: 'red', delta: '↑ 21%', deltaTone: 'bad', demo: !hasAlerts && !d.activeAlerts() },
    ];
  });

  public readonly trend = computed(() => {
    const d = this.data.daily();
    const real = this.data.hasGateData();
    const labels = real ? d.labels : lastDays(30);
    const gin = real ? d.gateIn : wave(30, 30, 14, 1);
    const gout = real ? d.gateOut : wave(30, 22, 10, 3);
    const other = real ? gin.map(() => 0) : wave(30, 12, 6, 5);
    return {
      labels,
      bars: [
        { name: this.i18n.translate('REPORTS.GATE_IN'), color: C.blue, data: gin },
        { name: this.i18n.translate('REPORTS.GATE_OUT'), color: C.green, data: gout },
        { name: this.i18n.translate('COMMON.CONTAINERS'), color: C.amber, data: other },
      ],
      lines: [{ name: this.i18n.translate('COMMON.TOTAL'), color: C.orange, data: gin.map((v, i) => v + gout[i] + other[i]) }],
    };
  });

  public cargoKey(label: string): string {
    return label === 'Import' ? 'REPORTS.CARGO_IMPORT' : label === 'Export' ? 'REPORTS.CARGO_EXPORT' : label === 'Empty' ? 'REPORTS.CARGO_EMPTY' : label;
  }

  /** Yard Inventory donut in the main Dashboard's colours (Import green, Export blue, Empty grey). */
  public readonly invHover = signal('');
  public readonly invDonut = computed(() => {
    const inv = this.inventory();
    const sum = inv.slices.reduce((a, s) => a + s.value, 0) || 1;
    let offset = 0;
    return inv.slices.map((s) => {
      const dash = (s.value / sum) * 100;
      const row = { label: s.label, value: s.value, color: DB_COLORS[s.label] ?? s.color, dash, offset: -offset, pct: Math.round(dash) };
      offset += dash;
      return row;
    });
  });
  public readonly invHovered = computed(() => this.invDonut().find((s) => s.label === this.invHover()) ?? null);

  public readonly inventory = computed(() => {
    const apiData = this.liveCounts();
    if (apiData && typeof apiData === 'object') {
      const byCargo = pick(apiData, 'byCargo', 'cargo');
      const byStatus = pick(apiData, 'byStatus', 'status');
      const sources = [byCargo, byStatus, apiData];

      const importVal = readBucketCount(sources, ['import', 'imports', 'importCount']) ?? 0;
      const exportVal = readBucketCount(sources, ['export', 'exports', 'exportCount']) ?? 0;
      const emptyVal = readBucketCount(sources, ['empty', 'empties', 'emptyCount']) ?? 0;

      const slices = [
        { label: 'Import', value: importVal, color: C.navy },
        { label: 'Export', value: exportVal, color: C.green },
        { label: 'Empty', value: emptyVal, color: C.blue },
      ];
      const sliceSum = slices.reduce((sum, s) => sum + s.value, 0);
      const apiTotal = readBucketCount([apiData, byCargo, byStatus], ['totalContainers', 'total', 'inYard', 'totalInYard']);
      const total = apiTotal ?? sliceSum;
      if (apiTotal !== undefined || sliceSum > 0) {
        return { live: true, total, slices };
      }
    }

    const y = this.data.yard();
    if (!y.total) {
      const demoSlices = INVENTORY_STATUS.filter((s) => s.label === 'Import' || s.label === 'Export' || s.label === 'Empty');
      return {
        live: false,
        total: demoSlices.reduce((a, s) => a + s.value, 0),
        slices: demoSlices,
      };
    }
    return {
      live: true,
      total: y.total,
      slices: [
        { label: 'Import', value: y.importCount, color: C.navy },
        { label: 'Export', value: y.exportCount, color: C.green },
        { label: 'Empty', value: y.emptyCount, color: C.blue },
      ],
    };
  });

  public export(format: RpExportFormat = 'csv'): void {
    const t = this.trend();
    const title = this.i18n.translate('REPORTS.EXEC_TITLE');
    const sections = [
      kpiSection(this.kpis()),
      seriesSection(this.i18n.translate('REPORTS.CONTAINER_MOVEMENT_TREND_PER_DAY'), t.labels, [...t.bars, ...t.lines]),
      sliceSection(this.i18n.translate('REPORTS.YARD_INVENTORY'), this.inventory().slices),
      sliceSection(this.i18n.translate('REPORTS.YARD_OCCUPANCY'), this.yardOccupancy().slices),
    ];

    if (format === 'excel') {
      downloadExcel('executive-kpi-dashboard', title, this.data.window().label, sections);
    } else {
      downloadCsv('executive-kpi-dashboard', title, this.data.window().label, sections);
    }
  }
}
