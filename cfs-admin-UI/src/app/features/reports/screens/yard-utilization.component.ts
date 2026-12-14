import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { C, lastDays, wave } from '../reports-demo.data';
import { YardMapService } from '../../yard-map/yard-map.service';
import { ParkingSlot } from '../../yard-map/yard-map.models';
import { RpPageComponent } from 'shared/components/organisms/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/organisms/rp/rp-widgets';
import { downloadCsv, kpiSection, seriesSection } from 'shared/components/organisms/rp/rp-export';

/**
 * Screen 8: Yard Utilization. Same data as the Yard Map: the slots of GET /yardops/api/parking-spots with the containers
 * of COMPLETED tasks placed on them (drop-locations + tasks?status=COMPLETED). Counted in container positions:
 * capacity = sum of maxTiers, occupied = containers placed in the slots.
 * The Occupancy Trend stays demo until GET /gate/counts/series sends inYard per day.
 */
@Component({
  selector: 'app-report-yard-utilization',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page [title]="'REPORTS.TAB_YARD_UTILIZATION' | translate" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <app-date-range-preset-picker [(value)]="data.range" [(timeFrom)]="data.timeFrom" [(timeTo)]="data.timeTo" />
      </ng-container>

      <rp-kpis [items]="kpis()" />

      <section class="rp-grid" style="--cols: 2">
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.OCCUPANCY_TREND' | translate }}</h3><span class="rp-demo">{{ 'REPORTS.DEMO' | translate }}</span></div>
          <rp-chart [labels]="trend.labels" [lines]="trend.lines" [label]="'REPORTS.OCCUPANCY_TREND' | translate" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.BLOCK_UTILIZATION' | translate }}</h3></div>
          <table class="rp-table">
            <tbody>
              @for (b of util(); track b.block) {
                <tr [class.hl]="b.pct >= 90"><td>{{ 'TASKS.BLOCK_LABEL' | translate }} {{ b.block }}</td><td>{{ b.label }}<span class="rp-meter"><i [style.width.%]="b.pct" [style.background]="b.pct >= 90 ? '#e04848' : b.pct >= 70 ? '#f5b324' : '#16aa69'"></i></span></td></tr>
              } @empty {
                <tr><td class="rp-axis py-6 text-center">{{ (yard.parkingSpotsLoading() ? 'REPORTS.LOADING_SLOTS' : 'REPORTS.NO_YARD_SLOTS_FOUND') | translate }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </rp-page>
  `,
})
export class YardUtilizationComponent {
  public readonly data = inject(ReportsDataService);
  public readonly yard = inject(YardMapService);
  private readonly i18n = inject(LocalizationService);

  constructor() {
    // The containers in the slots, exactly as the Yard Map shows them.
    this.yard.loadDrops();
  }

  /** Containers the Yard Map shows in a slot (one per tier), never above its tiers. */
  private static used(s: ParkingSlot): number {
    return Math.min(s.maxTiers ?? 3, s.tiers?.length ?? 0);
  }

  /** Block Utilization: positions used / positions per block, blocks in name order (A, B, …, 10 after 9). */
  public readonly util = computed(() => {
    const by = new Map<string, { used: number; cap: number }>();
    for (const s of this.yard.placedSlots()) {
      if (!s.block) continue;
      const t = by.get(s.block) ?? { used: 0, cap: 0 };
      t.used += YardUtilizationComponent.used(s);
      t.cap += s.maxTiers ?? 3;
      by.set(s.block, t);
    }
    return [...by]
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([block, t]) => {
        const pct = t.cap ? Math.round((t.used / t.cap) * 100) : 0;
        return { block, pct, label: `${pct}% (${t.used} / ${t.cap})${pct >= 90 ? ` ${this.i18n.translate('REPORTS.FULL_LOWER')}` : ''}` };
      });
  });

  public readonly trend = {
    labels: lastDays(30),
    lines: [
      { name: this.i18n.translate('REPORTS.ACTUAL_OCCUPANCY'), color: C.navy, data: wave(30, 650, 110, 2) },
      { name: this.i18n.translate('REPORTS.TARGET_CAPACITY'), color: C.amber, data: wave(30, 720, 40, 5), dashed: true },
      { name: this.i18n.translate('REPORTS.MAX_CAPACITY'), color: C.red, data: Array(30).fill(900) },
    ],
  };

  public readonly kpis = computed<RpKpiData[]>(() => {
    const slots = this.yard.placedSlots();
    const cap = slots.reduce((n, s) => n + (s.maxTiers ?? 3), 0);
    const used = slots.reduce((n, s) => n + YardUtilizationComponent.used(s), 0);
    const f = (n: number) => n.toLocaleString('en-US');
    // ponytail: no "vs last week" until there is occupancy history (inYard per day on GET /gate/counts/series).
    return [
      { label: this.i18n.translate('REPORTS.YARD_OCCUPANCY'), value: cap ? `${Math.round((used / cap) * 100)}%` : '—', icon: 'donut_large', tone: 'blue', delta: this.i18n.translate('REPORTS.NOW_WORD'), deltaTone: 'flat' },
      { label: this.i18n.translate('REPORTS.OCCUPIED_POSITIONS'), value: f(used), icon: 'view_module', tone: 'sky', delta: this.i18n.translate('REPORTS.CONTAINERS_IN_SLOTS'), deltaTone: 'flat' },
      { label: this.i18n.translate('REPORTS.EMPTY_POSITIONS'), value: f(cap - used), icon: 'check_box_outline_blank', tone: 'blue', delta: this.i18n.translate('REPORTS.FREE_TIERS'), deltaTone: 'flat' },
      { label: this.i18n.translate('REPORTS.TOTAL_CAPACITY'), value: f(cap), icon: 'storage', tone: 'sky', delta: `${f(slots.length)} ${this.i18n.translate('REPORTS.SLOTS_LOWER')}`, deltaTone: 'flat' },
    ];
  });

  public export(): void {
    downloadCsv('yard-utilization', this.i18n.translate('REPORTS.YARD_UTILIZATION_SHORT'), this.data.window().label, [
      kpiSection(this.kpis()),
      seriesSection(`${this.i18n.translate('REPORTS.OCCUPANCY_TREND')} (${this.i18n.translate('REPORTS.DEMO')})`, this.trend.labels, this.trend.lines),
      { title: this.i18n.translate('REPORTS.BLOCK_UTILIZATION'), head: [this.i18n.translate('TASKS.BLOCK_LABEL'), this.i18n.translate('REPORTS.UTILIZATION_PCT'), this.i18n.translate('REPORTS.NOTE')], rows: this.util().map((b) => [b.block, b.pct, b.label]) },
    ]);
  }
}
