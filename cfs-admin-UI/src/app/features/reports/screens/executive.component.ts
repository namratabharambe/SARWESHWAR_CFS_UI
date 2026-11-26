import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject } from '@angular/core';
import { AuthService } from 'core/auth/auth.service';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { C, INVENTORY_STATUS, lastDays, wave } from '../reports-demo.data';
import { downloadCsv, downloadExcel, kpiSection, seriesSection, sliceSection } from 'shared/components/rp/rp-export';
import { RpExportFormat, RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';

const n = (v: number): string => v.toLocaleString('en-US');

/** Screen 1: Executive KPI Dashboard. KPI cards come from GET /gate/counts; trend and yard inventory use live/demo data. */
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
            @if (!data.yard().total) {<span class="rp-demo">Demo</span>}
          </div>
          <rp-donut [slices]="inventory().slices" [center]="inventory().total | number" caption="Containers" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head">
            <h3 class="rp-card-title">Yard Occupancy</h3>
            <span class="rp-demo">Demo</span>
          </div>
          <rp-donut [slices]="occupancy" center="68%" caption="3,412 / 5,000 slots" [legend]="false" />
          <p class="mt-2 text-center text-xs font-bold" style="color: #0f9d58">↑ 6%</p>
        </div>
      </section>
    </rp-page>
  `,
})
export class ExecutiveComponent implements OnInit {
  public readonly data = inject(ReportsDataService);
  private readonly auth = inject(AuthService, { optional: true });
  private filterEffectInitialized = false;

  constructor() {
    effect(() => {
      this.data.range();
      this.auth?.selectedSiteId();
      this.auth?.selectedClientId();
      if (!this.filterEffectInitialized) {
        this.filterEffectInitialized = true;
        return;
      }
      this.data.loadForRange();
    });
  }

  public ngOnInit(): void {
    this.data.loadForRange();
  }

  public readonly occupancy = [
    { label: 'Occupied', value: 68, color: C.blue },
    { label: 'Free', value: 32, color: '#d5dde8' },
  ];

  public readonly kpis = computed<RpKpiData[]>(() => {
    const d = this.data;
    const counts = d.gateCounts();
    const real = d.hasGateData();

    const hasTotalCount = typeof counts?.totalCount === 'number';
    const hasTotalIn = typeof counts?.totalGateIn === 'number';
    const hasTotalOut = typeof counts?.totalGateOut === 'number';
    const rawInYard = counts?.InYard ?? counts?.inYard;
    const hasInYard = typeof rawInYard === 'number';
    const rawDwell = counts?.avgDwellTime;
    const hasDwell = typeof rawDwell === 'string' && rawDwell.trim() !== '';
    const rawAlerts = counts?.activeAlert ?? counts?.activeAlerts;
    const hasAlerts = typeof rawAlerts === 'number';

    const totalContainers = hasTotalCount
      ? counts!.totalCount!
      : hasTotalIn || hasTotalOut
        ? (counts?.totalGateIn ?? 0) + (counts?.totalGateOut ?? 0)
        : d.totalContainers() || 1428;

    const gateIn = hasTotalIn ? counts!.totalGateIn! : real ? d.gateIn() : 892;
    const gateOut = hasTotalOut ? counts!.totalGateOut! : real ? d.gateOut() : 286;
    const inYard = hasInYard ? rawInYard! : d.yard().total || 240;
    const dwellNumericOnly = hasDwell && /^\d+(\.\d+)?$/.test(rawDwell!.trim());
    const dwellValue = hasDwell ? rawDwell!.trim() : '2.4';
    const dwellUnit = hasDwell ? (dwellNumericOnly ? 'days' : undefined) : 'days';
    const activeAlerts = hasAlerts ? rawAlerts! : d.activeAlerts() || 98;

    return [
      { label: 'Total Containers', value: n(totalContainers), icon: 'inventory_2', tone: 'blue', delta: '↑ 1.2% vs last month', demo: !hasTotalCount && !hasTotalIn && !hasTotalOut && !d.totalContainers() },
      { label: 'Gate In', value: n(gateIn), icon: 'login', tone: 'green', delta: '↑ 1.5%', demo: !hasTotalIn && !real },
      { label: 'Gate Out', value: n(gateOut), icon: 'logout', tone: 'amber', delta: '↓ 1.2%', deltaTone: 'bad', demo: !hasTotalOut && !real },
      { label: 'Gate On-Site', value: n(inYard), icon: 'local_shipping', tone: 'sky', delta: '↑ 1.0%', demo: !hasInYard && !d.yard().total },
      { label: 'Avg Dwell Time', value: dwellValue, unit: dwellUnit, icon: 'schedule', tone: 'gray', delta: '↓ 12%', demo: !hasDwell },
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
    const y = this.data.yard();
    if (!y.total) return { total: INVENTORY_STATUS.reduce((a, s) => a + s.value, 0), slices: INVENTORY_STATUS };
    return {
      total: y.total,
      slices: [
        { label: 'Import', value: y.importCount, color: C.navy },
        { label: 'Export', value: y.exportCount, color: C.green },
        { label: 'Empty', value: y.emptyCount, color: C.gray },
      ],
    };
  });

  public export(format: RpExportFormat = 'csv'): void {
    const t = this.trend();
    const sections = [
      kpiSection(this.kpis()),
      seriesSection('Container Movement Trend (per day)', t.labels, [...t.bars, ...t.lines]),
      sliceSection('Yard Inventory', this.inventory().slices),
      sliceSection('Yard Occupancy (Demo)', this.occupancy),
    ];

    if (format === 'excel') {
      downloadExcel('executive-kpi-dashboard', 'Executive KPI Dashboard', this.data.range().label, sections);
    } else {
      downloadCsv('executive-kpi-dashboard', 'Executive KPI Dashboard', this.data.range().label, sections);
    }
  }
}
