import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ReportsDataService } from '../reports-data.service';
import { C, lastDays, OPERATORS, TASK_TYPES, wave } from '../reports-demo.data';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';
import { downloadCsv, kpiSection, seriesSection, sliceSection } from 'shared/components/rp/rp-export';

/** Screen 11: Task Productivity / Rehandle / Cascading Moves. Tasks have no report API yet, so this screen is demo data. */
@Component({
  selector: 'app-report-task-productivity',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Task Productivity / Rehandle / Cascading Moves" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <select class="rp-select" aria-label="Equipment"><option>All Equipment</option></select>
        <select class="rp-select" aria-label="Task type"><option>All Task Types</option></select>
        <app-date-range-preset-picker [(value)]="data.range" />
      </ng-container>

      <rp-kpis [items]="kpis" />

      <section class="rp-grid" style="--cols: 3">
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Task Type Distribution</h3><span class="rp-demo">Demo</span></div>
          <rp-donut [slices]="types" center="1,428" caption="Tasks" />
        </div>
        <div class="rp-card rp-span-2">
          <div class="rp-card-head"><h3 class="rp-card-title">Moves Trend by Task Type</h3><span class="rp-demo">Demo</span></div>
          <rp-chart [labels]="trend.labels" [bars]="trend.bars" [lines]="trend.lines" [stacked]="true" label="Moves trend by task type" />
        </div>
      </section>

      <section class="rp-card">
        <div class="rp-card-head"><h3 class="rp-card-title">Rehandles & Cascading Moves Analysis</h3><span class="rp-demo">Demo</span></div>
        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead><tr><th>Equipment ID</th><th>Operator Name</th><th class="num">Total Tasks</th><th class="num">Rehandles</th><th class="num">Cascading Moves</th><th>Productivity (Moves/Hr)</th></tr></thead>
            <tbody>
              @for (o of operators; track o.eq) {
                <tr>
                  <td>{{ o.eq }}</td><td>{{ o.name }}</td><td class="num">{{ o.total }}</td><td class="num">{{ o.rehandle }}</td><td class="num">{{ o.cascade }}%</td>
                  <td>{{ o.prod }}<span class="rp-meter"><i [style.width.%]="o.prod * 2" [style.background]="o.prod >= 40 ? '#16aa69' : o.prod >= 35 ? '#f5b324' : '#e04848'"></i></span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </rp-page>
  `,
})
export class TaskProductivityComponent {
  public readonly data = inject(ReportsDataService);
  public readonly types = TASK_TYPES;
  public readonly operators = OPERATORS;
  public readonly trend = {
    labels: lastDays(30),
    bars: [
      { name: 'Yard Moves', color: C.navy, data: wave(30, 270, 40, 1) },
      { name: 'Gate In', color: C.green, data: wave(30, 80, 30, 3) },
      { name: 'Cascading', color: C.amber, data: wave(30, 90, 30, 5) },
    ],
    lines: [{ name: 'Rehandles', color: C.gray, data: Array(30).fill(430), dashed: true }],
  };

  public readonly kpis: RpKpiData[] = [
    { label: 'Total Tasks Completed', value: '1,428', icon: 'task_alt', tone: 'blue', delta: '↑ 12%', demo: true },
    { label: 'Moves Per Hour (Avg Productivity)', value: '42.5', icon: 'speed', tone: 'green', delta: '↑ 8%', demo: true },
    { label: 'Average Rehandles Per Container', value: '0.8', icon: 'replay', tone: 'amber', delta: '↓ 6%', demo: true },
    { label: 'Cascading Moves Ratio', value: '12%', icon: 'account_tree', tone: 'red', delta: '↑ 4%', deltaTone: 'bad', demo: true },
  ];

  public export(): void {
    downloadCsv('task-productivity-rehandle-cascading', 'Task Productivity / Rehandle / Cascading Moves', this.data.range().label, [
      kpiSection(this.kpis),
      sliceSection('Task Type Distribution (Demo)', this.types),
      seriesSection('Moves Trend by Task Type (Demo)', this.trend.labels, [...this.trend.bars, ...this.trend.lines]),
      { title: 'Rehandles & Cascading Moves Analysis (Demo)', head: ['Equipment ID', 'Operator Name', 'Total Tasks', 'Rehandles per Container', 'Cascading Moves %', 'Productivity (Moves/Hr)'], rows: this.operators.map((o) => [o.eq, o.name, o.total, o.rehandle, o.cascade, o.prod]) },
    ]);
  }
}
