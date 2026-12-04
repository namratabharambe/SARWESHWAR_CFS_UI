import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, expand, map, of, reduce } from 'rxjs';
import { DateRangePresetPickerComponent } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';
import { GateEventService } from 'shared/services/gate-event.service';
import { downloadCsv, kpiSection, seriesSection, sliceSection } from 'shared/components/rp/rp-export';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData, RpSlice } from 'shared/components/rp/rp-widgets';
import { GatePass, mapGatePass } from '../../gate-events/gate-passes/gate-passes.component';
import { ReportsDataService, dayLabel } from '../reports-data.service';
import { C } from '../reports-demo.data';

const PAGE = 200;
const MAX_PAGES = 50;
const DAY_MS = 86_400_000;
const PALETTE = [C.blue, C.green, C.amber, C.violet, C.orange, C.red, C.navy, C.gray];
const n = (v: number): string => v.toLocaleString('en-US');
/** GATE_OUT -> Gate Out, GATEPASS_CREATED -> Gatepass Created. */
const words = (v: string) => (v ? v.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—');
const dayStart = (t: number) => new Date(new Date(t).setHours(0, 0, 0, 0)).getTime();

/** Counts per value, largest first; the rest after the 7th go into "Other". */
const slices = (list: GatePass[], key: (p: GatePass) => string): RpSlice[] => {
  const by = new Map<string, number>();
  for (const p of list) by.set(words(key(p)), (by.get(words(key(p))) ?? 0) + 1);
  const sorted = [...by].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 7).map(([label, value], i) => ({ label, value, color: PALETTE[i] }));
  const rest = sorted.slice(7).reduce((s, [, v]) => s + v, 0);
  return rest ? [...top, { label: 'Other', value: rest, color: C.gray }] : top;
};

/**
 * Gate & Appointments > Gate Pass Summary: the gate passes of GET /gate-passes (the Gate Events > Gate Pass tab),
 * those created in the selected range.
 */
@Component({
  selector: 'app-report-gate-passes',
  standalone: true,
  imports: [RpPageComponent, DateRangePresetPickerComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Gate Pass Summary" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <app-date-range-preset-picker [(value)]="data.range" />
      </ng-container>

      <rp-kpis [items]="kpis()" />

      @if (all() === null) {
        <p class="rp-axis py-8 text-center">Loading gate passes…</p>
      } @else {
        <section class="rp-grid" style="--cols: 3">
          <div class="rp-card rp-span-2">
            <div class="rp-card-head"><h3 class="rp-card-title">Gate Passes per Day</h3></div>
            <rp-chart [labels]="trend().labels" [bars]="trend().bars" label="Gate passes per day" />
          </div>
          <div class="rp-card">
            <div class="rp-card-head"><h3 class="rp-card-title">By Status</h3></div>
            <rp-donut [slices]="byStatus()" [center]="n(passes().length)" caption="Passes" />
          </div>
        </section>

        <section class="rp-grid" style="--cols: 3">
          <div class="rp-card">
            <div class="rp-card-head"><h3 class="rp-card-title">By Cycle</h3></div>
            <rp-donut [slices]="byCycle()" [center]="n(passes().length)" caption="Passes" />
          </div>
          <div class="rp-card">
            <div class="rp-card-head"><h3 class="rp-card-title">By Cargo Status</h3></div>
            <rp-donut [slices]="byCargo()" [center]="n(passes().length)" caption="Passes" />
          </div>
          <div class="rp-card">
            <div class="rp-card-head"><h3 class="rp-card-title">Top Partners</h3></div>
            <div class="rp-table-wrap">
              <table class="rp-table">
                <thead><tr><th>Partner</th><th class="num">Gate In</th><th class="num">Gate Out</th><th class="num">Total</th></tr></thead>
                <tbody>
                  @for (p of partners(); track p.partner) {
                    <tr><td class="truncate" [title]="p.partner">{{ p.partner }}</td><td class="num">{{ p.in }}</td><td class="num">{{ p.out }}</td><td class="num">{{ p.total }}</td></tr>
                  } @empty {
                    <tr><td colspan="4" class="rp-axis py-6 text-center">No gate passes in this range.</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </section>
      }
    </rp-page>
  `,
})
export class GatePassesReportComponent {
  public readonly data = inject(ReportsDataService);
  private readonly api = inject(GateEventService);
  public readonly n = n;

  // ponytail: GET /gate-passes has no date filter, so every page (200 each, at most 50) is loaded once and the range is
  // applied here. Ask the backend for from / to (and counts) on /gate-passes if the list grows large.
  public readonly all = toSignal(
    this.api.getGatePasses(1, PAGE).pipe(
      expand((r, i) => (r.items.length === PAGE && i + 1 < MAX_PAGES ? this.api.getGatePasses(i + 2, PAGE) : EMPTY)),
      map((r) => r.items),
      reduce((acc, items) => [...acc, ...items], [] as any[]),
      map((items) => items.map(mapGatePass)),
      catchError(() => of([] as GatePass[])),
    ),
    { initialValue: null },
  );

  /** Gate passes created in the selected range. */
  public readonly passes = computed(() => {
    const { start, end } = this.data.range();
    return (this.all() ?? []).filter((p) => {
      const t = new Date(p.createdAt).getTime();
      return t >= start && t < end;
    });
  });

  public readonly kpis = computed<RpKpiData[]>(() => {
    const list = this.passes();
    const gin = list.filter((p) => p.gateType === 'GATE_IN').length;
    const containers = new Set(list.map((p) => p.container).filter(Boolean)).size;
    return [
      { label: 'Gate Passes', value: n(list.length), icon: 'confirmation_number', tone: 'blue', delta: this.data.range().label, deltaTone: 'flat' },
      { label: 'Gate In Passes', value: n(gin), icon: 'local_shipping', tone: 'sky', delta: '', deltaTone: 'flat' },
      { label: 'Gate Out Passes', value: n(list.length - gin), icon: 'outbox', tone: 'green', delta: '', deltaTone: 'flat' },
      { label: 'Containers', value: n(containers), icon: 'inventory_2', tone: 'violet', delta: 'Distinct', deltaTone: 'flat' },
    ];
  });

  /** Gate In / Gate Out passes per day of the range (at most the last 31 days). */
  public readonly trend = computed(() => {
    const { start, end } = this.data.range();
    const days: number[] = [];
    for (let t = dayStart(start); t < end; t += DAY_MS) days.push(dayStart(t));
    const rows = days.slice(-31);
    const index = new Map(rows.map((t, i) => [t, i]));
    const gin = rows.map(() => 0);
    const gout = rows.map(() => 0);
    for (const p of this.passes()) {
      const i = index.get(dayStart(new Date(p.createdAt).getTime()));
      if (i !== undefined) (p.gateType === 'GATE_OUT' ? gout : gin)[i]++;
    }
    return {
      labels: rows.map(dayLabel),
      bars: [
        { name: 'Gate In', color: C.blue, data: gin },
        { name: 'Gate Out', color: C.green, data: gout },
      ],
    };
  });

  public readonly byStatus = computed(() => slices(this.passes(), (p) => p.status));
  public readonly byCycle = computed(() => slices(this.passes(), (p) => p.cycleType));
  public readonly byCargo = computed(() => slices(this.passes(), (p) => p.cargoStatus));

  /** The 10 partners with the most gate passes. */
  public readonly partners = computed(() => {
    const by = new Map<string, { partner: string; in: number; out: number; total: number }>();
    for (const p of this.passes()) {
      const key = p.partnerCode || p.sender || '—';
      const row = by.get(key) ?? { partner: key, in: 0, out: 0, total: 0 };
      p.gateType === 'GATE_OUT' ? row.out++ : row.in++;
      row.total++;
      by.set(key, row);
    }
    return [...by.values()].sort((a, b) => b.total - a.total).slice(0, 10);
  });

  public export(): void {
    const t = this.trend();
    downloadCsv('gate-pass-summary', 'Gate Pass Summary', this.data.range().label, [
      kpiSection(this.kpis()),
      seriesSection('Gate Passes per Day', t.labels, t.bars),
      sliceSection('By Status', this.byStatus()),
      sliceSection('By Cycle', this.byCycle()),
      sliceSection('By Cargo Status', this.byCargo()),
      { title: 'Top Partners', head: ['Partner', 'Gate In', 'Gate Out', 'Total'], rows: this.partners().map((p) => [p.partner, p.in, p.out, p.total]) },
      {
        title: 'Gate Passes',
        head: ['Gate Pass No.', 'Container No.', 'Size', 'Cargo Status', 'Cycle', 'Gate Type', 'Status', 'Partner Code', 'Created'],
        rows: this.passes().map((p) => [p.number, p.container, p.size, words(p.cargoStatus), words(p.cycleType), words(p.gateType), words(p.status), p.partnerCode, p.createdAt]),
      },
    ]);
  }
}
