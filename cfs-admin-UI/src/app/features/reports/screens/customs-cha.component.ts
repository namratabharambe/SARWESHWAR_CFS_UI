import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { CHA_ROWS, CLEARANCE_TAT, DOC_SUBMISSION } from '../reports-demo.data';
import { RpPageComponent } from 'shared/components/organisms/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/organisms/rp/rp-widgets';
import { downloadCsv, kpiSection, sliceSection } from 'shared/components/organisms/rp/rp-export';

/** Screen 12: Customs / CHA Status Report. No customs API yet, so this screen is demo data. */
@Component({
  selector: 'app-report-customs-cha',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page [title]="'REPORTS.CUSTOMS_CHA_TITLE' | translate" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <select class="rp-select" [attr.aria-label]="'REPORTS.CUSTOMS' | translate"><option>{{ 'REPORTS.ALL_CUSTOMS' | translate }}</option></select>
        <select class="rp-select" [attr.aria-label]="'REPORTS.CHA' | translate"><option>{{ 'REPORTS.ALL_CHA' | translate }}</option></select>
        <app-date-range-preset-picker [(value)]="data.range" [(timeFrom)]="data.timeFrom" [(timeTo)]="data.timeTo" />
      </ng-container>

      <rp-kpis [items]="kpis" />

      <section class="rp-grid" style="--cols: 2">
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.CLEARANCE_TAT' | translate }}</h3><span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span></div>
          <rp-chart [labels]="tat.labels" [bars]="[{ name: 'CONTAINERS', color: '#1d78d8', data: tat.data, colors: tat.colors }]" [showLegend]="false" [label]="'REPORTS.CLEARANCE_TAT' | translate" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.CLEARANCE_EFFICIENCY' | translate }}</h3><span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span></div>
          <rp-donut [slices]="docs" center="KPI" [caption]="'REPORTS.DOC_SUBMISSION' | translate" />
        </div>
      </section>

      <section class="rp-card">
        <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.CHA_WISE_STATUS' | translate }}</h3><span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span></div>
        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead><tr><th>{{ 'REPORTS.CHA_NAME' | translate }}</th><th class="num">{{ 'COMMON.TOTAL' | translate }}</th><th class="num">{{ 'REPORTS.HELD' | translate }}</th><th class="num">{{ 'REPORTS.CLEARED' | translate }}</th><th class="num">{{ 'REPORTS.UNDER_PROCESS' | translate }}</th><th class="num">{{ 'ALERTS.TITLE_ALERTS' | translate }}</th></tr></thead>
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
  private readonly i18n = inject(LocalizationService);
  public readonly tat = CLEARANCE_TAT;
  public readonly docs = DOC_SUBMISSION;
  public readonly rows = CHA_ROWS;

  public readonly kpis: RpKpiData[] = [
    { label: this.i18n.translate('REPORTS.CUSTOMS_HELD'), value: '426', icon: 'lock', tone: 'red', delta: '↑ 25%', deltaTone: 'bad', demo: true },
    { label: this.i18n.translate('REPORTS.CLEARED'), value: '312', icon: 'verified_user', tone: 'green', delta: '↑ 73%', demo: true },
    { label: this.i18n.translate('REPORTS.UNDER_PROCESS'), value: '86', icon: 'settings', tone: 'amber', delta: '↓ 20%', deltaTone: 'bad', demo: true },
    { label: this.i18n.translate('ALERTS.TITLE_ALERTS'), value: '28', icon: 'notification_important', tone: 'red', delta: '↑ 7%', deltaTone: 'bad', demo: true },
  ];

  public export(): void {
    downloadCsv('customs-cha-status', this.i18n.translate('REPORTS.CUSTOMS_CHA_TITLE'), this.data.window().label, [
      kpiSection(this.kpis),
      { title: `${this.i18n.translate('REPORTS.CLEARANCE_TAT')} (${this.i18n.translate('REPORTS.DEMO')})`, head: [this.i18n.translate('REPORTS.TURNAROUND_BUCKET'), this.i18n.translate('COMMON.CONTAINERS')], rows: this.tat.labels.map((l, i) => [l, this.tat.data[i]]) },
      sliceSection(`${this.i18n.translate('REPORTS.DOC_SUBMISSION')} (${this.i18n.translate('REPORTS.DEMO')})`, this.docs),
      { title: `${this.i18n.translate('REPORTS.CHA_WISE_STATUS')} (${this.i18n.translate('REPORTS.DEMO')})`, head: [this.i18n.translate('REPORTS.CHA_NAME'), this.i18n.translate('COMMON.TOTAL'), this.i18n.translate('REPORTS.HELD'), this.i18n.translate('REPORTS.CLEARED'), this.i18n.translate('REPORTS.UNDER_PROCESS'), this.i18n.translate('ALERTS.TITLE_ALERTS')], rows: this.rows.map((r) => [r.name, r.total, r.held, r.cleared, r.under, r.alerts]) },
    ]);
  }
}
