import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { C, GATE_LANES, lastDays, wave } from '../reports-demo.data';
import { downloadCsv, kpiSection, seriesSection, sliceSection } from 'shared/components/rp/rp-export';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';

const n = (v: number): string => v.toLocaleString('en-US');

/** Screen 10: Gate Throughput & Turnaround. Gate In/Out, trend and average turnaround are live; SLA, lanes and shifts are demo. */
@Component({
  selector: 'app-report-gate-throughput',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Gate Throughput & Turnaround" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <select class="rp-select" aria-label="Gate"><option>All Gates</option><option>Gate 1</option><option>Gate 2</option></select>
        <select class="rp-select" aria-label="Transaction type"><option>All Transaction Types</option><option>Gate In</option><option>Gate Out</option></select>
        <app-date-range-preset-picker [(value)]="data.range" />
      </ng-container>

      <rp-kpis [items]="kpis()" />

      <section class="rp-grid" style="--cols: 3">
        <div class="rp-card rp-span-2">
          <div class="rp-card-head"><h3 class="rp-card-title">Gate Transactions Trend</h3>@if (!data.hasGateData()) {<span class="rp-demo">Demo</span>}</div>
          <rp-chart [labels]="trend().labels" [bars]="trend().bars" [lines]="trend().lines" label="Gate transactions trend" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Lane Utilization</h3><span class="rp-demo">Demo</span></div>
          <rp-donut [slices]="shifts" center="67%" caption="Peak" />
        </div>
      </section>

      <section class="rp-grid" style="--cols: 3">
        <div class="rp-card rp-span-2">
          <div class="rp-card-head"><h3 class="rp-card-title">Gate Transactions Trend (Stacked)</h3>@if (!data.hasGateData()) {<span class="rp-demo">Demo</span>}</div>
          <rp-chart [labels]="trend().labels" [bars]="trend().bars" [lines]="trend().lines" [stacked]="true" label="Gate transactions, stacked" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Gate Performance</h3><span class="rp-demo">Demo</span></div>
          <div class="rp-table-wrap">
            <table class="rp-table">
              <thead><tr><th>Gate Lane</th><th class="num">Total</th><th class="num">Avg Turn.</th><th>SLA</th></tr></thead>
              <tbody>
                @for (l of lanes; track l.lane) {
                  <tr>
                    <td>{{ l.lane }}</td><td class="num">{{ l.total }}</td><td class="num">{{ l.turn }} min</td>
                    <td><span [class]="'rp-pill ' + (l.sla >= 96 ? 'green' : l.sla >= 94 ? 'amber' : 'red')">{{ l.sla }}%</span></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </rp-page>
  `,
})
export class GateThroughputComponent {
  public readonly data = inject(ReportsDataService);
  public readonly lanes = GATE_LANES;
  public readonly shifts = [
    { label: 'Morning', value: 38, color: C.blue },
    { label: 'Mid-Day', value: 27, color: C.green },
    { label: 'Evening', value: 22, color: C.amber },
    { label: 'Night', value: 13, color: C.orange },
  ];

  public readonly kpis = computed<RpKpiData[]>(() => {
    const d = this.data;
    const real = d.hasGateData();
    return [
      { label: 'Gate-In Transactions', value: n(real ? d.gateIn() : 286), icon: 'local_shipping', tone: 'blue', delta: '↑ 12%', demo: !real },
      { label: 'Gate-Out Transactions', value: n(real ? d.gateOut() : 240), icon: 'outbox', tone: 'green', delta: '↑ 10%', demo: !real },
      { label: 'Average Turnaround Time', value: d.avgTurnaroundMinutes() || 32, unit: 'min', icon: 'timer', tone: 'red', delta: '↓ 15%', demo: !d.avgTurnaroundMinutes() },
      { label: 'Gate SLA Compliance', value: '96%', icon: 'verified', tone: 'green', delta: '↑ 6%', demo: true },
    ];
  });

  public readonly trend = computed(() => {
    const d = this.data.daily();
    const real = this.data.hasGateData();
    const gin = real ? d.gateIn : wave(30, 95, 40, 2);
    const gout = real ? d.gateOut : wave(30, 80, 35, 4);
    return {
      labels: real ? d.labels : lastDays(30),
      bars: [
        { name: 'Gate-In', color: C.blue, data: gin },
        { name: 'Gate-Out', color: C.green, data: gout },
      ],
      lines: [{ name: 'Total', color: C.orange, data: gin.map((v, i) => v + gout[i]) }],
    };
  });

  public export(): void {
    const t = this.trend();
    downloadCsv('gate-throughput-turnaround', 'Gate Throughput & Turnaround', this.data.range().label, [
      kpiSection(this.kpis()),
      seriesSection('Gate Transactions Trend (per day)', t.labels, [...t.bars, ...t.lines]),
      sliceSection('Lane Utilization by Shift (Demo)', this.shifts),
      { title: 'Gate Performance (Demo)', head: ['Gate Lane', 'Total Transactions', 'Avg Turnaround (min)', 'SLA Compliance %'], rows: this.lanes.map((l) => [l.lane, l.total, l.turn, l.sla]) },
    ]);
  }
}
