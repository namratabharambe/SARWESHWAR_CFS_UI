import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { AuthService } from 'core/auth/auth.service';
import { ApiUrlService } from 'core/services/api.url.service';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { InventoryApiService, pick } from 'shared/services/inventory-api.service';
import { parseDwellSummary } from 'shared/utils/dwell-tiers';
import { ReportsDataService } from '../reports-data.service';
import { C, INVENTORY_STATUS, lastDays, wave } from '../reports-demo.data';
import { downloadCsv, downloadExcel, kpiSection, seriesSection, sliceSection } from 'shared/components/rp/rp-export';
import { RpExportFormat, RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';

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

/** Screen 1: Executive KPI Dashboard. KPI cards come from GET /gate/counts; Yard Inventory uses GET /inventory/counts; Yard Occupancy uses GET /yard/summary. */
@Component({
  selector: 'app-report-executive',
  standalone: true,
  imports: [DecimalPipe, RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page
      title="Executive KPI Dashboard"
      [exportable]="true"
      [exportFormats]="true"
      (exported)="export('csv')"
      (exportedFormat)="export($event)">
      <ng-container filters>
        <app-date-range-preset-picker [(value)]="data.range" />
      </ng-container>

      <rp-kpis [items]="kpis()" />

      <section class="rp-grid" style="--cols: 4">
        <div class="rp-card rp-span-2">
          <div class="rp-card-head">
            <h3 class="rp-card-title">Container Movement Trend</h3>
            @if (!data.hasGateData()) {<span class="rp-demo">Demo</span>}
          </div>
          <rp-chart [labels]="trend().labels" [bars]="trend().bars" [lines]="trend().lines" [stacked]="true" label="Container movement trend" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head">
            <h3 class="rp-card-title">Yard Inventory (Live)</h3>
            @if (!inventory().live) {<span class="rp-demo">Demo</span>}
          </div>
          <rp-donut [slices]="inventory().slices" [center]="inventory().total | number" caption="Containers" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head">
            <h3 class="rp-card-title">Yard Occupancy</h3>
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
      this.data.range();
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
        caption: `${n(occupied)} / ${n(totalSlots)} slots`,
        footer: totalBlocks > 0 ? `${n(available)} available · ${totalBlocks} blocks` : `${n(available)} slots available`,
        slices: [
          { label: 'Occupied', value: occupied, color: C.blue },
          { label: 'Free', value: available, color: '#d5dde8' },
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
      caption: '0 / 0 slots',
      footer: '0 slots available',
      slices: [
        { label: 'Occupied', value: 0, color: C.blue },
        { label: 'Free', value: 1, color: '#d5dde8' },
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

    const gateIn = hasTotalIn ? counts!.totalGateIn! : real ? d.gateIn() : 892;
    const gateOut = hasTotalOut ? counts!.totalGateOut! : real ? d.gateOut() : 286;
    const activeAlerts = hasAlerts ? rawAlerts! : d.activeAlerts() || 98;
    const ds = parseDwellSummary(this.liveDwellSummary());

    // Gate On-Site and Avg Dwell Time come from GET /inventory/dwell/summary.
    return [
      { label: 'Total Containers', value: n(totalContainers), icon: 'inventory_2', tone: 'blue', delta: '↑ 1.2% vs last month', demo: !hasTotalCount && !hasTotalIn && !hasTotalOut && !d.totalContainers() },
      { label: 'Gate In', value: n(gateIn), icon: 'login', tone: 'green', delta: '↑ 1.5%', demo: !hasTotalIn && !real },
      { label: 'Gate Out', value: n(gateOut), icon: 'logout', tone: 'amber', delta: '↓ 1.2%', deltaTone: 'bad', demo: !hasTotalOut && !real },
      { label: 'Gate On-Site', value: ds.inYard !== null ? n(ds.inYard) : '—', icon: 'local_shipping', tone: 'sky', delta: '' },
      { label: 'Avg Dwell Time', value: ds.avgDwellValue ?? '—', unit: ds.avgDwellValue !== null ? ds.avgDwellUnit : '', icon: 'schedule', tone: 'gray', delta: '' },
      { label: 'Active Alerts', value: n(activeAlerts), icon: 'warning_amber', tone: 'red', delta: '↑ 21%', deltaTone: 'bad', demo: !hasAlerts && !d.activeAlerts() },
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
        { name: 'Gate In', color: C.blue, data: gin },
        { name: 'Gate Out', color: C.green, data: gout },
        { name: 'Containers', color: C.amber, data: other },
      ],
      lines: [{ name: 'Total', color: C.orange, data: gin.map((v, i) => v + gout[i] + other[i]) }],
    };
  });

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
    const sections = [
      kpiSection(this.kpis()),
      seriesSection('Container Movement Trend (per day)', t.labels, [...t.bars, ...t.lines]),
      sliceSection('Yard Inventory', this.inventory().slices),
      sliceSection('Yard Occupancy', this.yardOccupancy().slices),
    ];

    if (format === 'excel') {
      downloadExcel('executive-kpi-dashboard', 'Executive KPI Dashboard', this.data.range().label, sections);
    } else {
      downloadCsv('executive-kpi-dashboard', 'Executive KPI Dashboard', this.data.range().label, sections);
    }
  }
}
