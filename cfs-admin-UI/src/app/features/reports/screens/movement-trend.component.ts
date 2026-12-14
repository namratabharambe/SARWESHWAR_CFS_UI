import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { C, INVENTORY_STATUS, lastDays, wave } from '../reports-demo.data';
import { downloadCsv, kpiSection, seriesSection, sliceSection } from 'shared/components/organisms/rp/rp-export';
import { RpPageComponent } from 'shared/components/organisms/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/organisms/rp/rp-widgets';

const n = (v: number): string => v.toLocaleString('en-US');

/** Screen 14: Container Movement & Inventory Trend. In/Out gate counts and the yard split are live; internal moves, SLA and trend are demo. */
@Component({
  selector: 'app-report-movement-trend',
  standalone: true,
  imports: [DecimalPipe, RpPageComponent, DateRangePresetPickerComponent, ...RP_UI, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page [title]="'REPORTS.MOVEMENT_TREND_TITLE' | translate" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <select class="rp-select" [attr.aria-label]="'REPORTS.FLEET_OPERATOR' | translate"><option>{{ 'REPORTS.ALL_FLEET_OPERATORS' | translate }}</option></select>
        <select class="rp-select" [attr.aria-label]="'COMMON.CONTAINER_TYPE' | translate"><option>{{ 'REPORTS.ALL_CONTAINER_TYPES' | translate }}</option><option>{{ 'REPORTS.CARGO_IMPORT' | translate }}</option><option>{{ 'REPORTS.CARGO_EXPORT' | translate }}</option><option>{{ 'REPORTS.CARGO_EMPTY' | translate }}</option></select>
        <app-date-range-preset-picker [(value)]="data.range" [(timeFrom)]="data.timeFrom" [(timeTo)]="data.timeTo" />
      </ng-container>

      <rp-kpis [items]="kpis()" />

      <section class="rp-grid" style="--cols: 3">
        <div class="rp-card rp-span-2">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.MOVEMENT_TREND_BY_TYPE' | translate }}</h3><span class="rp-demo" [title]="'REPORTS.INTERNAL_MOVES_SAMPLE_HINT' | translate">{{ 'REPORTS.INTERNAL_DEMO' | translate }}</span></div>
          <rp-chart [labels]="trend().labels" [bars]="trend().bars" [lines]="trend().lines" [stacked]="true" [label]="'REPORTS.MOVEMENT_TREND_BY_TYPE' | translate" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.INVENTORY_BY_STATUS' | translate }}</h3>@if (!data.yard().total) {<span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span>}</div>
          <rp-donut [slices]="inventory().slices" [center]="inventory().total | number" [caption]="'REPORTS.LIVE_WORD' | translate" />
          <h4 class="rp-card-title mt-3 text-sm">{{ 'REPORTS.INVENTORY_TREND' | translate }} <span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span></h4>
          <rp-chart [labels]="invTrend.labels" [lines]="invTrend.lines" [showLegend]="false" [label]="'REPORTS.INVENTORY_TREND' | translate" />
        </div>
      </section>

      <section class="rp-card">
        <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.DAILY_MOVEMENT_ANALYSIS' | translate }}</h3></div>
        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead><tr><th>{{ 'COMMON.DATE' | translate }}</th><th class="num">{{ 'REPORTS.IN_GATE' | translate }}</th><th class="num">{{ 'REPORTS.OUT_GATE' | translate }}</th><th class="num">{{ 'REPORTS.INTERNAL' | translate }} <span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span></th><th class="num">{{ 'REPORTS.TOTAL_ACTIVE_MOVES' | translate }}</th><th>{{ 'REPORTS.DAILY_TARGET_PCT' | translate }} <span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span></th></tr></thead>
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
  private readonly i18n = inject(LocalizationService);

  constructor() {
    // Gate events for the picked window (dates + time range), asked as Gate Events asks; again whenever it changes.
    effect(() => {
      this.data.window();
      untracked(() => this.data.loadForRange());
    });
  }

  public readonly trend = computed(() => {
    const d = this.data.daily();
    const real = this.data.hasGateData();
    const gin = real ? d.gateIn : wave(17, 260, 60, 2);
    const gout = real ? d.gateOut : wave(17, 230, 55, 4);
    const internal = gin.map((_, i) => Math.round((gin[i] + gout[i]) * 0.3 + (i % 4) * 4));
    return {
      labels: real ? d.labels : lastDays(17),
      bars: [
        { name: this.i18n.translate('REPORTS.IN_GATE'), color: C.navy, data: gin },
        { name: this.i18n.translate('REPORTS.OUT_GATE'), color: C.green, data: gout },
        { name: this.i18n.translate('REPORTS.INTERNAL_MOVE'), color: C.amber, data: internal },
      ],
      lines: [{ name: this.i18n.translate('REPORTS.TOTAL_MOVES'), color: C.red, data: gin.map((v, i) => v + gout[i] + internal[i]) }],
    };
  });

  public readonly inventory = computed(() => {
    const y = this.data.yard();
    if (!y.total) return { total: INVENTORY_STATUS.reduce((a, s) => a + s.value, 0), slices: INVENTORY_STATUS };
    return {
      total: y.total,
      slices: [
        { label: this.i18n.translate('REPORTS.CARGO_IMPORT'), value: y.importCount, color: C.navy },
        { label: this.i18n.translate('REPORTS.CARGO_EXPORT'), value: y.exportCount, color: C.green },
        { label: this.i18n.translate('REPORTS.CARGO_EMPTY'), value: y.emptyCount, color: C.blue },
      ],
    };
  });

  public readonly kpis = computed<RpKpiData[]>(() => {
    const t = this.trend();
    const real = this.data.hasGateData();
    return [
      { label: this.i18n.translate('REPORTS.TOTAL_MOVEMENT'), value: n(t.lines[0].data.reduce((a, b) => a + b, 0)), icon: 'swap_horiz', tone: 'blue', delta: '↑ 12%', demo: !real },
      { label: this.i18n.translate('REPORTS.LIVE_INVENTORY'), value: n(this.inventory().total), icon: 'inventory_2', tone: 'green', delta: '↑ 1.5%', demo: !this.data.yard().total },
      { label: this.i18n.translate('REPORTS.GATE_IN_TODAY'), value: n(t.bars[0].data.at(-1) ?? 0), icon: 'login', tone: 'amber', delta: '↓ 20%', deltaTone: 'bad', demo: !real },
      { label: this.i18n.translate('REPORTS.GATE_OUT_TODAY'), value: n(t.bars[1].data.at(-1) ?? 0), icon: 'logout', tone: 'sky', delta: '↑ 10%', demo: !real },
    ];
  });

  public readonly invTrend = { labels: lastDays(17), lines: [{ name: this.i18n.translate('REPORTS.INVENTORY_WORD'), color: C.blue, data: wave(17, 180, 90, 6).map((v, i) => v + i * 6) }] };

  /** Latest five days, newest first. */
  public readonly table = computed(() => {
    const t = this.trend();
    return t.labels
      .map((date, i) => ({ date, inGate: t.bars[0].data[i], outGate: t.bars[1].data[i], internal: t.bars[2].data[i], sla: 92 + ((i * 7) % 5) }))
      .slice(-5)
      .reverse();
  });

  public export(): void {
    const t = this.trend();
    downloadCsv('container-movement-inventory-trend', this.i18n.translate('REPORTS.MOVEMENT_TREND_TITLE'), this.data.window().label, [
      kpiSection(this.kpis()),
      seriesSection(`${this.i18n.translate('REPORTS.MOVEMENT_TREND_BY_TYPE')} (${this.i18n.translate('REPORTS.PER_DAY_LOWER')})`, t.labels, [...t.bars, ...t.lines]),
      sliceSection(this.i18n.translate('REPORTS.INVENTORY_BY_STATUS'), this.inventory().slices),
      seriesSection(`${this.i18n.translate('REPORTS.INVENTORY_TREND')} (${this.i18n.translate('REPORTS.DEMO')})`, this.invTrend.labels, this.invTrend.lines),
      {
        title: this.i18n.translate('REPORTS.DAILY_MOVEMENT_ANALYSIS'),
        head: [this.i18n.translate('COMMON.DATE'), this.i18n.translate('REPORTS.IN_GATE'), this.i18n.translate('REPORTS.OUT_GATE'), `${this.i18n.translate('REPORTS.INTERNAL')} (${this.i18n.translate('REPORTS.DEMO')})`, this.i18n.translate('REPORTS.TOTAL_ACTIVE_MOVES'), `${this.i18n.translate('REPORTS.DAILY_TARGET_PCT')} (${this.i18n.translate('REPORTS.DEMO')})`],
        rows: this.table().map((r) => [r.date, r.inGate, r.outGate, r.internal, r.inGate + r.outGate + r.internal, r.sla]),
      },
    ]);
  }
}
