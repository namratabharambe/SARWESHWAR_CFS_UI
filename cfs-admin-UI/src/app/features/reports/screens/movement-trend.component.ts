import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { C, INVENTORY_STATUS, lastDays, wave } from '../reports-demo.data';
import { RpPageComponent } from '../ui/rp-page.component';
import { RP_UI } from '../ui/rp-widgets';

/** Screen 14: Container Movement & Inventory Trend. In/Out gate counts and the yard split are live; internal moves, SLA and trend are demo. */
@Component({
  selector: 'app-report-movement-trend',
  standalone: true,
  imports: [DecimalPipe, RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Container Movement & Inventory Trend" module="Module 16 · Flow & Stock Analytics">
      <ng-container filters>
        <select class="rp-select" aria-label="Fleet operator"><option>All Fleet Operators</option></select>
        <select class="rp-select" aria-label="Container type"><option>All Container Types</option><option>Import</option><option>Export</option><option>Empty</option></select>
        <app-date-range-preset-picker [(value)]="data.range" />
      </ng-container>

      <section class="rp-grid" style="--cols: 4">
        <rp-kpi label="Total Movement" [value]="(totalMoves() | number) || '1,428'" icon="swap_horiz" tone="blue" delta="↑ 12%" [demo]="!data.hasGateData()" />
        <rp-kpi label="Live Inventory" [value]="(inventory().total | number) || ''" icon="inventory_2" tone="green" delta="↑ 1.5%" [demo]="!data.yard().total" />
        <rp-kpi label="Gate In Today" [value]="todayIn() | number" icon="login" tone="amber" delta="↓ 20%" deltaTone="bad" [demo]="!data.hasGateData()" />
        <rp-kpi label="Gate Out Today" [value]="todayOut() | number" icon="logout" tone="sky" delta="↑ 10%" [demo]="!data.hasGateData()" />
      </section>

      <section class="rp-grid" style="--cols: 3">
        <div class="rp-card rp-span-2">
          <div class="rp-card-head"><h3 class="rp-card-title">Movement Trend by Type</h3><span class="rp-demo" title="Internal moves are sample data">Internal: Demo</span></div>
          <rp-chart [labels]="trend().labels" [bars]="trend().bars" [lines]="trend().lines" [stacked]="true" label="Movement trend by type" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Inventory by Status</h3>@if (!data.yard().total) {<span class="rp-demo">Demo</span>}</div>
          <rp-donut [slices]="inventory().slices" [center]="inventory().total | number" caption="Live" />
          <h4 class="rp-card-title mt-3 text-sm">Inventory Trend <span class="rp-demo">Demo</span></h4>
          <rp-chart [labels]="invTrend.labels" [lines]="invTrend.lines" [showLegend]="false" label="Inventory trend" />
        </div>
      </section>

      <section class="rp-card">
        <div class="rp-card-head"><h3 class="rp-card-title">Daily Movement Analysis</h3></div>
        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead><tr><th>Date</th><th class="num">In-Gate</th><th class="num">Out-Gate</th><th class="num">Internal <span class="rp-demo">Demo</span></th><th class="num">Total Active Moves</th><th>Daily Target % <span class="rp-demo">Demo</span></th></tr></thead>
            <tbody>
              @for (r of table(); track r.date) {
                <tr>
                  <td>{{ r.date }}</td><td class="num">{{ r.inGate }}</td><td class="num">{{ r.outGate }}</td><td class="num">{{ r.internal }}</td>
                  <td class="num">{{ r.inGate + r.outGate + r.internal }}</td>
                  <td><span [class]="'rp-pill ' + (r.sla >= 95 ? 'green' : r.sla >= 93 ? 'amber' : 'red')">{{ r.sla }}% SLA</span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </rp-page>
  `,
})
export class MovementTrendComponent {
  public readonly data = inject(ReportsDataService);

  public readonly trend = computed(() => {
    const d = this.data.daily();
    const real = this.data.hasGateData();
    const gin = real ? d.gateIn : wave(17, 260, 60, 2);
    const gout = real ? d.gateOut : wave(17, 230, 55, 4);
    const internal = (real ? d.gateIn : gin).map((_, i) => Math.round((gin[i] + gout[i]) * 0.3 + (i % 4) * 4));
    return {
      labels: real ? d.labels : lastDays(17),
      bars: [
        { name: 'In-Gate', color: C.navy, data: gin },
        { name: 'Out-Gate', color: C.green, data: gout },
        { name: 'Internal Move', color: C.amber, data: internal },
      ],
      lines: [{ name: 'Total Moves', color: C.red, data: gin.map((v, i) => v + gout[i] + internal[i]) }],
    };
  });

  public readonly totalMoves = computed(() => this.trend().lines[0].data.reduce((a, b) => a + b, 0));
  public readonly todayIn = computed(() => this.trend().bars[0].data.at(-1) ?? 0);
  public readonly todayOut = computed(() => this.trend().bars[1].data.at(-1) ?? 0);

  public readonly inventory = computed(() => {
    const y = this.data.yard();
    if (!y.total) return { total: INVENTORY_STATUS.reduce((a, s) => a + s.value, 0), slices: INVENTORY_STATUS };
    return {
      total: y.total,
      slices: [
        { label: 'Import', value: y.importCount, color: C.navy },
        { label: 'Export', value: y.exportCount, color: C.green },
        { label: 'Empty', value: y.emptyCount, color: C.blue },
      ],
    };
  });

  public readonly invTrend = { labels: lastDays(17), lines: [{ name: 'Inventory', color: C.blue, data: wave(17, 180, 90, 6).map((v, i) => v + i * 6) }] };

  /** Latest five days, newest first. */
  public readonly table = computed(() => {
    const t = this.trend();
    return t.labels
      .map((date, i) => ({ date, inGate: t.bars[0].data[i], outGate: t.bars[1].data[i], internal: t.bars[2].data[i], sla: 92 + ((i * 7) % 5) }))
      .slice(-5)
      .reverse();
  });
}
