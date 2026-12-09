import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { HOLD_ROWS, HOLD_TYPES, pillFor } from '../reports-demo.data';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';
import { downloadCsv, kpiSection, sliceSection } from 'shared/components/rp/rp-export';

/** Screen 13: Hold and Clearance Aging Report. No hold API yet, so this screen is demo data (OCR capture image is a placeholder). */
@Component({
  selector: 'app-report-holds',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Hold and Clearance Aging Report" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <select class="rp-select" aria-label="Customs type"><option>All Custom Types</option></select>
        <select class="rp-select" aria-label="Hold category"><option>Hold Category</option><option>Customs</option><option>Operational</option><option>Finance</option><option>Inspection</option></select>
        <app-date-range-preset-picker [(value)]="data.range" [(timeFrom)]="data.timeFrom" [(timeTo)]="data.timeTo" />
      </ng-container>

      <rp-kpis [items]="kpis" />

      <section class="rp-grid" style="--cols: 2">
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Hold Type Distribution</h3><span class="rp-demo">Demo</span></div>
          <rp-donut [slices]="types" center="76" caption="On-Hold" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Co-Hold Containers</h3><span class="rp-demo">Demo</span></div>
          <div class="relative overflow-hidden rounded-lg" style="height: 120px; background: #0f2851 url('assets/images/cfs-terminal-bg.jpg') center / cover">
            <span class="absolute left-2 top-2 text-[10px] font-bold text-white/80">OCR Capture</span>
            <span class="absolute inset-x-0 bottom-3 mx-auto w-fit rounded bg-white/90 px-3 py-1 text-base font-black tracking-widest text-slate-900">GESU1234567</span>
          </div>
          <dl class="mt-3 grid gap-1 text-xs" style="grid-template-columns: auto 1fr">
            <dt style="color: var(--rp-muted)">Container No.</dt><dd class="font-bold">GESU1234567</dd>
            <dt style="color: var(--rp-muted)">Co-Hold Status</dt><dd class="font-bold">Active</dd>
            <dt style="color: var(--rp-muted)">Detected on</dt><dd class="font-bold">24 Apr 2024 10:24</dd>
            <dt style="color: var(--rp-muted)">Gate/Lane</dt><dd class="font-bold">Gate 1 Inbound</dd>
          </dl>
        </div>
      </section>

      <section class="rp-card">
        <div class="rp-card-head"><h3 class="rp-card-title">On Hold Containers</h3><span class="rp-demo">Demo</span></div>
        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead><tr><th>Container No.</th><th>Hold Type</th><th>Days On Hold</th><th>SLA Status</th><th>Terminal Block</th></tr></thead>
            <tbody>
              @for (r of rows; track r.no) {
                <tr>
                  <td>{{ r.no }}</td><td>{{ r.type }}</td>
                  <td style="font-weight: 800" [style.color]="r.days >= 8 ? '#d93025' : r.days >= 4 ? '#c77700' : 'inherit'">{{ r.days }}</td>
                  <td><span [class]="'rp-pill ' + pill(r.sla)">{{ r.sla }}</span></td><td>{{ r.block }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </rp-page>
  `,
})
export class HoldsComponent {
  public readonly data = inject(ReportsDataService);
  public readonly types = HOLD_TYPES;
  public readonly rows = HOLD_ROWS;
  public readonly pill = pillFor;

  public readonly kpis: RpKpiData[] = [
    { label: 'On-Hold Containers', value: '76', icon: 'front_hand', tone: 'blue', delta: '↑ 12%', demo: true },
    { label: 'Hold > 3 Days', value: '28', icon: 'event_note', tone: 'amber', delta: '↑ 5%', deltaTone: 'bad', demo: true },
    { label: 'Hold > 7 Days', value: '14', icon: 'watch_later', tone: 'orange', delta: '↑ 8%', deltaTone: 'bad', demo: true },
    { label: 'Critical Hold', value: '8', icon: 'crisis_alert', tone: 'red', delta: '↑ 11%', deltaTone: 'bad', demo: true },
  ];

  public export(): void {
    downloadCsv('hold-clearance-aging', 'Hold and Clearance Aging Report', this.data.window().label, [
      kpiSection(this.kpis),
      sliceSection('Hold Type Distribution (Demo)', this.types),
      { title: 'OCR Capture (Demo)', head: ['Container No.', 'Co-Hold Status', 'Detected On', 'Gate/Lane'], rows: [['GESU1234567', 'Active', '24 Apr 2024 10:24', 'Gate 1 Inbound']] },
      { title: 'On Hold Containers (Demo)', head: ['Container No.', 'Hold Type', 'Days On Hold', 'SLA Status', 'Terminal Block'], rows: this.rows.map((r) => [r.no, r.type, r.days, r.sla, r.block]) },
    ]);
  }
}
