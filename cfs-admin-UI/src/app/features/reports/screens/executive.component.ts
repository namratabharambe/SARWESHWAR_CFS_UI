import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { C, INVENTORY_STATUS, lastDays, wave } from '../reports-demo.data';
import { RpPageComponent } from '../ui/rp-page.component';
import { RP_UI } from '../ui/rp-widgets';

/** Screen 1: Executive KPI Dashboard. Gate In/Out, trend and yard inventory are live; occupancy, alerts delta and the rest are demo. */
@Component({
  selector: 'app-report-executive',
  standalone: true,
  imports: [DecimalPipe, RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Executive KPI Dashboard" module="Module 01 · Executive Overview">
      <ng-container filters>
        <app-date-range-preset-picker [(value)]="data.range" />
      </ng-container>

      <section class="rp-grid" style="--cols: 6" aria-label="Key metrics">
        <rp-kpi label="Total Containers" [value]="(data.totalContainers() || 1428) | number" icon="inventory_2" tone="blue" delta="↑ 1.2% vs last month" [demo]="!data.totalContainers()" />
        <rp-kpi label="Gate In" [value]="(data.hasGateData() ? data.gateIn() : 892) | number" icon="login" tone="green" delta="↑ 1.5%" [demo]="!data.hasGateData()" />
        <rp-kpi label="Gate Out" [value]="(data.hasGateData() ? data.gateOut() : 286) | number" icon="logout" tone="amber" delta="↓ 1.2%" deltaTone="bad" [demo]="!data.hasGateData()" />
        <rp-kpi label="Gate On-Site" [value]="data.yard().total || 240" icon="local_shipping" tone="sky" delta="↑ 1.0%" [demo]="!data.yard().total" />
        <rp-kpi label="Avg Dwell Time" value="2.4" unit="days" icon="schedule" tone="gray" delta="↓ 12%" [demo]="true" />
        <rp-kpi label="Active Alerts" [value]="data.activeAlerts() || 98" icon="warning_amber" tone="red" delta="↑ 21%" deltaTone="bad" [demo]="!data.activeAlerts()" />
      </section>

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
}
