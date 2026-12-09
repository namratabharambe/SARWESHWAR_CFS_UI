import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { C, lastDays, wave } from '../reports-demo.data';
import { YardMapService } from '../../yard-map/yard-map.service';
import { ParkingSlot } from '../../yard-map/yard-map.models';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';
import { downloadCsv, kpiSection, seriesSection } from 'shared/components/rp/rp-export';

/**
 * Screen 8: Yard Utilization. Same data as the Yard Map: the slots of GET /yardops/api/parking-spots with the containers
 * of COMPLETED tasks placed on them (drop-locations + tasks?status=COMPLETED). Counted in container positions:
 * capacity = sum of maxTiers, occupied = containers placed in the slots.
 * The Occupancy Trend stays demo until GET /gate/counts/series sends inYard per day.
 */
@Component({
  selector: 'app-report-yard-utilization',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Yard Utilization & Block Heatmap" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <app-date-range-preset-picker [(value)]="data.range" [(timeFrom)]="data.timeFrom" [(timeTo)]="data.timeTo" />
      </ng-container>

      <rp-kpis [items]="kpis()" />

      <section class="rp-grid" style="--cols: 2">
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Occupancy Trend</h3><span class="rp-demo">Demo</span></div>
          <rp-chart [labels]="trend.labels" [lines]="trend.lines" label="Occupancy trend" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Block Utilization</h3></div>
          <table class="rp-table">
            <tbody>
              @for (b of util(); track b.block) {
                <tr [class.hl]="b.pct >= 90"><td>Block {{ b.block }}</td><td>{{ b.label }}<span class="rp-meter"><i [style.width.%]="b.pct" [style.background]="b.pct >= 90 ? '#e04848' : b.pct >= 70 ? '#f5b324' : '#16aa69'"></i></span></td></tr>
              } @empty {
                <tr><td class="rp-axis py-6 text-center">{{ yard.parkingSpotsLoading() ? 'Loading slots…' : 'No yard slots found.' }}</td></tr>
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
        return { block, pct, label: `${pct}% (${t.used} / ${t.cap})${pct >= 90 ? ' full' : ''}` };
      });
  });

  public readonly trend = {
    labels: lastDays(30),
    lines: [
      { name: 'Actual Occupancy', color: C.navy, data: wave(30, 650, 110, 2) },
      { name: 'Target Capacity', color: C.amber, data: wave(30, 720, 40, 5), dashed: true },
      { name: 'Max Capacity', color: C.red, data: Array(30).fill(900) },
    ],
  };

  public readonly kpis = computed<RpKpiData[]>(() => {
    const slots = this.yard.placedSlots();
    const cap = slots.reduce((n, s) => n + (s.maxTiers ?? 3), 0);
    const used = slots.reduce((n, s) => n + YardUtilizationComponent.used(s), 0);
    const f = (n: number) => n.toLocaleString('en-US');
    // ponytail: no "vs last week" until there is occupancy history (inYard per day on GET /gate/counts/series).
    return [
      { label: 'Yard Occupancy', value: cap ? `${Math.round((used / cap) * 100)}%` : '—', icon: 'donut_large', tone: 'blue', delta: 'Now', deltaTone: 'flat' },
      { label: 'Occupied Positions', value: f(used), icon: 'view_module', tone: 'sky', delta: 'Containers in slots', deltaTone: 'flat' },
      { label: 'Empty Positions', value: f(cap - used), icon: 'check_box_outline_blank', tone: 'blue', delta: 'Free tiers', deltaTone: 'flat' },
      { label: 'Total Capacity', value: f(cap), icon: 'storage', tone: 'sky', delta: `${f(slots.length)} slots`, deltaTone: 'flat' },
    ];
  });

  public export(): void {
    downloadCsv('yard-utilization', 'Yard Utilization', this.data.window().label, [
      kpiSection(this.kpis()),
      seriesSection('Occupancy Trend (Demo)', this.trend.labels, this.trend.lines),
      { title: 'Block Utilization', head: ['Block', 'Utilization %', 'Note'], rows: this.util().map((b) => [b.block, b.pct, b.label]) },
    ]);
  }
}
