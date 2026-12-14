import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { HOLD_ROWS, HOLD_TYPES, pillFor } from '../reports-demo.data';
import { RpPageComponent } from 'shared/components/organisms/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/organisms/rp/rp-widgets';
import { downloadCsv, kpiSection, sliceSection } from 'shared/components/organisms/rp/rp-export';

/** Screen 13: Hold and Clearance Aging Report. No hold API yet, so this screen is demo data (OCR capture image is a placeholder). */
@Component({
  selector: 'app-report-holds',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page [title]="'REPORTS.HOLDS_TITLE' | translate" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <select class="rp-select" [attr.aria-label]="'REPORTS.CUSTOMS_TYPE_ARIA' | translate"><option>{{ 'REPORTS.ALL_CUSTOM_TYPES' | translate }}</option></select>
        <select class="rp-select" [attr.aria-label]="'REPORTS.HOLD_CATEGORY' | translate"><option>{{ 'REPORTS.HOLD_CATEGORY' | translate }}</option><option>{{ 'REPORTS.CUSTOMS' | translate }}</option><option>{{ 'REPORTS.OPERATIONAL' | translate }}</option><option>{{ 'REPORTS.FINANCE' | translate }}</option><option>{{ 'REPORTS.INSPECTION' | translate }}</option></select>
        <app-date-range-preset-picker [(value)]="data.range" [(timeFrom)]="data.timeFrom" [(timeTo)]="data.timeTo" />
      </ng-container>

      <rp-kpis [items]="kpis" />

      <section class="rp-grid" style="--cols: 2">
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.HOLD_TYPE_DIST' | translate }}</h3><span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span></div>
          <rp-donut [slices]="types" center="76" [caption]="'TASKS.STATUS_ON_HOLD' | translate" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.CO_HOLD_CONTAINERS' | translate }}</h3><span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span></div>
          <div class="relative overflow-hidden rounded-lg" style="height: 120px; background: #0f2851 url('assets/images/cfs-terminal-bg.jpg') center / cover">
            <span class="absolute left-2 top-2 text-[10px] font-bold text-white/80">{{ 'REPORTS.OCR_CAPTURE' | translate }}</span>
            <span class="absolute inset-x-0 bottom-3 mx-auto w-fit rounded bg-white/90 px-3 py-1 text-base font-black tracking-widest text-slate-900">GESU1234567</span>
          </div>
          <dl class="mt-3 grid gap-1 text-xs" style="grid-template-columns: auto 1fr">
            <dt style="color: var(--rp-muted)">{{ 'COMMON.CONTAINER_NO' | translate }}</dt><dd class="font-bold">GESU1234567</dd>
            <dt style="color: var(--rp-muted)">{{ 'REPORTS.CO_HOLD_STATUS' | translate }}</dt><dd class="font-bold">{{ 'COMMON.ACTIVE' | translate }}</dd>
            <dt style="color: var(--rp-muted)">{{ 'REPORTS.DETECTED_ON' | translate }}</dt><dd class="font-bold">24 Apr 2024 10:24</dd>
            <dt style="color: var(--rp-muted)">{{ 'REPORTS.GATE_LANE' | translate }}</dt><dd class="font-bold">Gate 1 Inbound</dd>
          </dl>
        </div>
      </section>

      <section class="rp-card">
        <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.ON_HOLD_CONTAINERS' | translate }}</h3><span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span></div>
        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead><tr><th>{{ 'COMMON.CONTAINER_NO' | translate }}</th><th>{{ 'REPORTS.HOLD_TYPE' | translate }}</th><th>{{ 'REPORTS.DAYS_ON_HOLD' | translate }}</th><th>{{ 'REPORTS.SLA_STATUS' | translate }}</th><th>{{ 'REPORTS.TERMINAL_BLOCK' | translate }}</th></tr></thead>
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
  private readonly i18n = inject(LocalizationService);
  public readonly types = HOLD_TYPES;
  public readonly rows = HOLD_ROWS;
  public readonly pill = pillFor;

  public readonly kpis: RpKpiData[] = [
    { label: this.i18n.translate('REPORTS.ON_HOLD_CONTAINERS'), value: '76', icon: 'front_hand', tone: 'blue', delta: '↑ 12%', demo: true },
    { label: this.i18n.translate('REPORTS.HOLD_GT_3_DAYS'), value: '28', icon: 'event_note', tone: 'amber', delta: '↑ 5%', deltaTone: 'bad', demo: true },
    { label: this.i18n.translate('REPORTS.HOLD_GT_7_DAYS'), value: '14', icon: 'watch_later', tone: 'orange', delta: '↑ 8%', deltaTone: 'bad', demo: true },
    { label: this.i18n.translate('REPORTS.CRITICAL_HOLD'), value: '8', icon: 'crisis_alert', tone: 'red', delta: '↑ 11%', deltaTone: 'bad', demo: true },
  ];

  public export(): void {
    downloadCsv('hold-clearance-aging', this.i18n.translate('REPORTS.HOLDS_TITLE'), this.data.window().label, [
      kpiSection(this.kpis),
      sliceSection(`${this.i18n.translate('REPORTS.HOLD_TYPE_DIST')} (${this.i18n.translate('REPORTS.DEMO')})`, this.types),
      { title: `${this.i18n.translate('REPORTS.OCR_CAPTURE')} (${this.i18n.translate('REPORTS.DEMO')})`, head: [this.i18n.translate('COMMON.CONTAINER_NO'), this.i18n.translate('REPORTS.CO_HOLD_STATUS'), this.i18n.translate('REPORTS.DETECTED_ON'), this.i18n.translate('REPORTS.GATE_LANE')], rows: [['GESU1234567', this.i18n.translate('COMMON.ACTIVE'), '24 Apr 2024 10:24', 'Gate 1 Inbound']] },
      { title: `${this.i18n.translate('REPORTS.ON_HOLD_CONTAINERS')} (${this.i18n.translate('REPORTS.DEMO')})`, head: [this.i18n.translate('COMMON.CONTAINER_NO'), this.i18n.translate('REPORTS.HOLD_TYPE'), this.i18n.translate('REPORTS.DAYS_ON_HOLD'), this.i18n.translate('REPORTS.SLA_STATUS'), this.i18n.translate('REPORTS.TERMINAL_BLOCK')], rows: this.rows.map((r) => [r.no, r.type, r.days, r.sla, r.block]) },
    ]);
  }
}
