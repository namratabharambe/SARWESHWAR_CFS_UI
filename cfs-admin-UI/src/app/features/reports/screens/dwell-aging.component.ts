import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { C, pillFor, TOP_AGING } from '../reports-demo.data';
import { InventoryDwellService } from '../../inventory/inventory-dwell.service';
import { DWELL_BUCKETS } from 'shared/utils/dwell-tiers';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';
import { downloadCsv, kpiSection, sliceSection } from 'shared/components/rp/rp-export';

/**
 * Screen 9: Dwell Time & Aging Analysis. The aging buckets and the dwell KPIs are real (gate visits, the shared dwell
 * tiers); the hold donut and the top-aging table still need hold and yard-block data and stay demo.
 */
@Component({
  selector: 'app-report-dwell-aging',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Dwell Time & Aging Analysis" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <select class="rp-select" aria-label="Containers"><option>All Containers</option></select>
        <select class="rp-select" aria-label="Equipment"><option>All Equipment</option></select>
        <app-date-range-preset-picker [(value)]="data.range" />
      </ng-container>

      <rp-kpis [items]="kpis()" />

      <section class="rp-grid" style="--cols: 3">
        <div class="rp-card rp-span-2">
          <div class="rp-card-head"><h3 class="rp-card-title">Container Aging Buckets</h3></div>
          <rp-chart [labels]="buckets().labels" [bars]="[{ name: 'Containers', color: '#1d78d8', data: buckets().data, colors: buckets().colors }]" [showLegend]="false" label="Container aging buckets" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Alert Dwell Time</h3><span class="rp-demo">Demo</span></div>
          <rp-donut [slices]="holdTypes" center="Hold" caption="types" />
        </div>
      </section>

      <section class="rp-card">
        <div class="rp-card-head"><h3 class="rp-card-title">Top Aging Containers</h3><span class="rp-demo">Demo</span></div>
        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead><tr><th>Container ID</th><th>Age (Days)</th><th>Yard Block</th><th>Status</th><th>Customer</th></tr></thead>
            <tbody>
              @for (c of top; track c.id) {
                <tr><td><a>{{ c.id }}</a></td><td style="color: #d93025; font-weight: 800">{{ c.age }}</td><td>{{ c.block }}</td><td><span [class]="'rp-pill ' + pill(c.status)">{{ c.status }}</span></td><td>{{ c.customer }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </rp-page>
  `,
})
export class DwellAgingComponent {
  public readonly data = inject(ReportsDataService);
  private readonly dwell = inject(InventoryDwellService);

  constructor() {
    this.dwell.ensureVisits();
  }
  private readonly yard = computed(() => this.dwell.yardAt(Date.now()));
  /** Containers in the yard now per shared dwell tier. */
  public readonly buckets = computed(() => ({
    labels: DWELL_BUCKETS.map((b) => `${b.label} Days`),
    data: DWELL_BUCKETS.map((b) => this.yard().filter((c) => c.days >= b.min && c.days <= b.max).length),
    colors: DWELL_BUCKETS.map((b) => b.color),
  }));
  public readonly top = TOP_AGING;
  public readonly pill = pillFor;
  public readonly holdTypes = [
    { label: 'Customs', value: 45, color: C.blue },
    { label: 'Operations', value: 35, color: C.green },
    { label: 'Carrier', value: 20, color: C.red },
  ];

  public readonly kpis = computed<RpKpiData[]>(() => {
    const ready = this.dwell.ready();
    const list = this.yard();
    const avg = list.length ? Math.round((list.reduce((s, c) => s + c.days, 0) / list.length) * 10) / 10 : 0;
    const over = (min: number) => (ready ? String(list.filter((c) => c.days >= min).length) : '—');
    return [
      { label: 'Avg Dwell Time', value: ready ? String(avg) : '—', unit: 'days', icon: 'schedule', tone: 'sky' },
      { label: 'Aging Containers 15+ Days', value: over(15), icon: 'event_busy', tone: 'red' },
      { label: 'Aging Containers > 30 Days', value: over(31), icon: 'hourglass_top', tone: 'orange' },
      { label: 'Alert/Hold Containers', value: '48', icon: 'warning_amber', tone: 'amber', delta: '↑ 6%', deltaTone: 'bad', demo: true },
    ];
  });

  public export(): void {
    downloadCsv('dwell-time-aging-analysis', 'Dwell Time & Aging Analysis', this.data.range().label, [
      kpiSection(this.kpis()),
      { title: 'Container Aging Buckets', head: ['Aging Bucket', 'Containers'], rows: this.buckets().labels.map((l, i) => [l, this.buckets().data[i]]) },
      sliceSection('Alert Dwell Time by Hold Type (Demo)', this.holdTypes),
      { title: 'Top Aging Containers (Demo)', head: ['Container ID', 'Age (Days)', 'Yard Block', 'Status', 'Customer'], rows: this.top.map((c) => [c.id, c.age, c.block, c.status, c.customer]) },
    ]);
  }
}
