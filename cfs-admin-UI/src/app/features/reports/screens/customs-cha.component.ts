import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { CHA_ROWS, CLEARANCE_TAT, DOC_SUBMISSION } from '../reports-demo.data';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';
import { downloadCsv, kpiSection, sliceSection } from 'shared/components/rp/rp-export';

/** Screen 12: Customs / CHA Status Report. No customs API yet, so this screen is demo data. */
@Component({
  selector: 'app-report-customs-cha',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Customs / CHA Status Report" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <select class="rp-select" aria-label="Customs"><option>All Customs</option></select>
        <select class="rp-select" aria-label="CHA"><option>All CHA (Customs House Agents)</option></select>
        <app-date-range-preset-picker [(value)]="data.range" [(timeFrom)]="data.timeFrom" [(timeTo)]="data.timeTo" />
      </ng-container>

      <rp-kpis [items]="kpis" />

      <section class="rp-grid" style="--cols: 2">
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Clearance Turnaround Time</h3><span class="rp-demo">Demo</span></div>
          <rp-chart [labels]="tat.labels" [bars]="[{ name: 'Containers', color: '#1d78d8', data: tat.data, colors: tat.colors }]" [showLegend]="false" label="Clearance turnaround time" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Clearance Efficiency</h3><span class="rp-demo">Demo</span></div>
          <rp-donut [slices]="docs" center="KPI" caption="Document submission" />
        </div>
      </section>

      <section class="rp-card">
        <div class="rp-card-head"><h3 class="rp-card-title">CHA Wise Status</h3><span class="rp-demo">Demo</span></div>
        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead><tr><th>CHA Name</th><th class="num">Total</th><th class="num">Held</th><th class="num">Cleared</th><th class="num">Under Process</th><th class="num">Alerts</th></tr></thead>
            <tbody>
              @for (r of rows; track r.name) {
                <tr>
                  <td>{{ r.name }}</td><td class="num">{{ r.total }}</td>
                  <td class="num"><span class="rp-pill red">{{ r.held }}</span></td>
                  <td class="num"><span class="rp-pill green">{{ r.cleared }}</span></td>
                  <td class="num">{{ r.under }}</td>
                  <td class="num"><span [class]="'rp-pill ' + (r.alerts ? 'red' : 'gray')">{{ r.alerts }}</span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </rp-page>
  `,
})
export class CustomsChaComponent {
  public readonly data = inject(ReportsDataService);
  public readonly tat = CLEARANCE_TAT;
  public readonly docs = DOC_SUBMISSION;
  public readonly rows = CHA_ROWS;

  public readonly kpis: RpKpiData[] = [
    { label: 'Customs Held', value: '426', icon: 'lock', tone: 'red', delta: '↑ 25%', deltaTone: 'bad', demo: true },
    { label: 'Cleared', value: '312', icon: 'verified_user', tone: 'green', delta: '↑ 73%', demo: true },
    { label: 'Under Process', value: '86', icon: 'settings', tone: 'amber', delta: '↓ 20%', deltaTone: 'bad', demo: true },
    { label: 'Alerts', value: '28', icon: 'notification_important', tone: 'red', delta: '↑ 7%', deltaTone: 'bad', demo: true },
  ];

  public export(): void {
    downloadCsv('customs-cha-status', 'Customs / CHA Status Report', this.data.window().label, [
      kpiSection(this.kpis),
      { title: 'Clearance Turnaround Time (Demo)', head: ['Turnaround Bucket', 'Containers'], rows: this.tat.labels.map((l, i) => [l, this.tat.data[i]]) },
      sliceSection('Document Submission (Demo)', this.docs),
      { title: 'CHA Wise Status (Demo)', head: ['CHA Name', 'Total', 'Held', 'Cleared', 'Under Process', 'Alerts'], rows: this.rows.map((r) => [r.name, r.total, r.held, r.cleared, r.under, r.alerts]) },
    ]);
  }
}
