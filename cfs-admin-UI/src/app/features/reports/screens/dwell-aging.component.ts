import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { AGING_BUCKETS, C, pillFor, TOP_AGING } from '../reports-demo.data';
import { RpPageComponent } from '../ui/rp-page.component';
import { RP_UI } from '../ui/rp-widgets';

/** Screen 9: Dwell Time & Aging Analysis. Dwell needs a yard-stay API, so this screen is demo data. */
@Component({
  selector: 'app-report-dwell-aging',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Dwell Time & Aging Analysis" module="Module 08 · Inventory Aging">
      <ng-container filters>
        <select class="rp-select" aria-label="Containers"><option>All Containers</option></select>
        <select class="rp-select" aria-label="Equipment"><option>All Equipment</option></select>
        <app-date-range-preset-picker [(value)]="data.range" />
      </ng-container>

      <section class="rp-grid" style="--cols: 4">
        <rp-kpi label="Avg Dwell Time" value="2.4" unit="days" icon="schedule" tone="sky" delta="↓ 12%" [demo]="true" />
        <rp-kpi label="Aging Containers >15" value="286" icon="event_busy" tone="red" delta="↑ 12%" deltaTone="bad" [demo]="true" />
        <rp-kpi label="Aging Containers >30" value="124" icon="hourglass_top" tone="orange" delta="↑ 8%" deltaTone="bad" [demo]="true" />
        <rp-kpi label="Alert/Hold Containers" value="48" icon="warning_amber" tone="amber" delta="↑ 6%" deltaTone="bad" [demo]="true" />
      </section>

      <section class="rp-grid" style="--cols: 3">
        <div class="rp-card rp-span-2">
          <div class="rp-card-head"><h3 class="rp-card-title">Container Aging Buckets</h3><span class="rp-demo">Demo</span></div>
          <rp-chart [labels]="buckets.labels" [bars]="[{ name: 'Containers', color: '#1d78d8', data: buckets.data, colors: buckets.colors }]" [showLegend]="false" label="Container aging buckets" />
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
  public readonly buckets = AGING_BUCKETS;
  public readonly top = TOP_AGING;
  public readonly pill = pillFor;
  public readonly holdTypes = [
    { label: 'Customs', value: 45, color: C.blue },
    { label: 'Operations', value: 35, color: C.green },
    { label: 'Carrier', value: 20, color: C.red },
  ];
}
