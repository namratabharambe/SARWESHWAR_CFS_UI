import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { C, INVENTORY_STATUS, lastDays, wave } from '../reports-demo.data';
import { downloadCsv, kpiSection, seriesSection, sliceSection } from 'shared/components/rp/rp-export';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';

const n = (v: number): string => v.toLocaleString('en-US');

/** Screen 1: Executive KPI Dashboard. Gate In/Out, trend and yard inventory are live; occupancy, alerts delta and the rest are demo. */
@Component({
  selector: 'app-report-executive',
  standalone: true,
  imports: [DecimalPipe, RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Executive KPI Dashboard" [exportable]="true" (exported)="export()">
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
export class ExecutiveComponent {
  public readonly data = inject(ReportsDataService);

  public readonly occupancy = [
    { label: 'Occupied', value: 68, color: C.blue },
    { label: 'Free', value: 32, color: '#d5dde8' },
  ];

  public readonly kpis = computed<RpKpiData[]>(() => {
    const d = this.data;
    const real = d.hasGateData();
    return [
      { label: 'Total Containers', value: n(d.totalContainers() || 1428), icon: 'inventory_2', tone: 'blue', delta: '↑ 1.2% vs last month', demo: !d.totalContainers() },
      { label: 'Gate In', value: n(real ? d.gateIn() : 892), icon: 'login', tone: 'green', delta: '↑ 1.5%', demo: !real },
      { label: 'Gate Out', value: n(real ? d.gateOut() : 286), icon: 'logout', tone: 'amber', delta: '↓ 1.2%', deltaTone: 'bad', demo: !real },
      { label: 'Gate On-Site', value: n(d.yard().total || 240), icon: 'local_shipping', tone: 'sky', delta: '↑ 1.0%', demo: !d.yard().total },
      { label: 'Avg Dwell Time', value: '2.4', unit: 'days', icon: 'schedule', tone: 'gray', delta: '↓ 12%', demo: true },
      { label: 'Active Alerts', value: n(d.activeAlerts() || 98), icon: 'warning_amber', tone: 'red', delta: '↑ 21%', deltaTone: 'bad', demo: !d.activeAlerts() },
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

  public export(): void {
    const t = this.trend();
    downloadCsv('executive-kpi-dashboard', 'Executive KPI Dashboard', this.data.range().label, [
      kpiSection(this.kpis()),
      seriesSection('Container Movement Trend (per day)', t.labels, [...t.bars, ...t.lines]),
      sliceSection('Yard Inventory', this.inventory().slices),
      sliceSection('Yard Occupancy (Demo)', this.occupancy),
    ]);
  }
}
