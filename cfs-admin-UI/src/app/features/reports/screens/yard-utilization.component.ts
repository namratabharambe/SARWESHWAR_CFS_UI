import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { BLOCK_UTILIZATION, C, HEATMAP, lastDays, SLOT_COLORS, SlotState, wave, YARD_BLOCKS } from '../reports-demo.data';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';
import { downloadCsv, kpiSection, seriesSection } from 'shared/components/rp/rp-export';

/** Screen 8: Yard Utilization & Block Heatmap. No slot-capacity API yet, so the whole screen is demo data. */
@Component({
  selector: 'app-report-yard-utilization',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Yard Utilization & Block Heatmap" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <select class="rp-select" aria-label="Client"><option>Global Logistics Ltd</option></select>
        <select class="rp-select" aria-label="Container type"><option>All Container Types</option></select>
        <app-date-range-preset-picker [(value)]="data.range" />
      </ng-container>

      <rp-kpis [items]="kpis" />

      <section class="rp-grid" style="--cols: 2">
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Yard Block Heatmap</h3><span class="rp-demo">Demo</span></div>
          <div class="grid gap-[3px]" style="grid-template-columns: 18px repeat(12, minmax(0, 1fr))">
            @for (row of heatmap; track $index) {
              <span class="rp-axis self-center" style="font-size: 11px">{{ blocks[$index] }}</span>
              @for (cell of row; track $index) {
                <span class="aspect-square rounded-[3px]" [style.background]="colors[cell]" [title]="cell"></span>
              }
            }
            <span></span>
            @for (b of bays; track b) {<span class="rp-axis text-center" style="font-size: 10px">{{ b }}</span>}
          </div>
          <div class="rp-legend mt-3">
            @for (s of states; track s) {<span><i [style.background]="colors[s]"></i>{{ s }}</span>}
          </div>
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Occupancy Trend</h3><span class="rp-demo">Demo</span></div>
          <rp-chart [labels]="trend.labels" [lines]="trend.lines" label="Occupancy trend" />
          <h4 class="rp-card-title mt-3 text-sm">Block Utilization</h4>
          <table class="rp-table">
            <tbody>
              @for (b of util; track b.block) {
                <tr [class.hl]="b.pct >= 90"><td>Block {{ b.block }}</td><td>{{ b.label }}<span class="rp-meter"><i [style.width.%]="b.pct" [style.background]="b.pct >= 90 ? '#e04848' : b.pct >= 70 ? '#f5b324' : '#16aa69'"></i></span></td></tr>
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
  public readonly heatmap = HEATMAP;
  public readonly blocks = YARD_BLOCKS;
  public readonly bays = Array.from({ length: 12 }, (_, i) => i + 1);
  public readonly colors = SLOT_COLORS;
  public readonly states = Object.keys(SLOT_COLORS) as SlotState[];
  public readonly util = BLOCK_UTILIZATION;
  public readonly trend = {
    labels: lastDays(30),
    lines: [
      { name: 'Actual Occupancy', color: C.navy, data: wave(30, 650, 110, 2) },
      { name: 'Target Capacity', color: C.amber, data: wave(30, 720, 40, 5), dashed: true },
      { name: 'Max Capacity', color: C.red, data: Array(30).fill(900) },
    ],
  };

  public readonly kpis: RpKpiData[] = [
    { label: 'Yard Occupancy', value: '68%', icon: 'donut_large', tone: 'blue', delta: '↑ 4.5% vs last week', demo: true },
    { label: 'Occupied Slots', value: '3,412', icon: 'view_module', tone: 'sky', delta: '↑ 12%', demo: true },
    { label: 'Empty Slots', value: '1,588', icon: 'check_box_outline_blank', tone: 'blue', delta: '↓ 15%', deltaTone: 'bad', demo: true },
    { label: 'Total Capacity', value: '5,000', icon: 'storage', tone: 'sky', delta: 'No Change', deltaTone: 'flat', demo: true },
  ];

  public export(): void {
    downloadCsv('yard-utilization-block-heatmap', 'Yard Utilization & Block Heatmap', this.data.range().label, [
      kpiSection(this.kpis),
      { title: 'Yard Block Heatmap (Demo)', head: ['Block', ...this.bays.map((b) => `Bay ${b}`)], rows: this.heatmap.map((row, i) => [this.blocks[i], ...row]) },
      seriesSection('Occupancy Trend (Demo)', this.trend.labels, this.trend.lines),
      { title: 'Block Utilization (Demo)', head: ['Block', 'Utilization %', 'Note'], rows: this.util.map((b) => [b.block, b.pct, b.label]) },
    ]);
  }
}
