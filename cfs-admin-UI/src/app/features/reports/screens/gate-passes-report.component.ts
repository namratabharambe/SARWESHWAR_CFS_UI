import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { DateRangePickerComponent } from 'shared/components/molecules/date-picker/date-range-picker.component';
import { TimeRangePickerComponent, filterWindow } from 'shared/components/molecules/date-picker/time-range-picker.component';
import { GateEventService } from 'shared/services/gate-event.service';
import { downloadCsv, kpiSection, seriesSection, sliceSection } from 'shared/components/organisms/rp/rp-export';
import { RpPageComponent } from 'shared/components/organisms/rp/rp-page.component';
import { RP_UI, RpKpiData, RpSlice } from 'shared/components/organisms/rp/rp-widgets';
import { GatePass, mapGatePass } from '../../gate-events/gate-passes/gate-passes.component';
import { dayLabel } from '../reports-data.service';
import { C } from '../reports-demo.data';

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

/** Gate Passes / Gate In / Gate Out / distinct Containers tiles for a list of passes. */
function passKpis(list: GatePass[], caption: string): RpKpiData[] {
  const gin = list.filter((p) => p.gateType === 'GATE_IN').length;
  const containers = new Set(list.map((p) => p.container).filter(Boolean)).size;
  return [
    { label: 'Gate Passes', value: n(list.length), icon: 'confirmation_number', tone: 'blue', delta: caption, deltaTone: 'flat' },
    { label: 'Gate In Passes', value: n(gin), icon: 'local_shipping', tone: 'sky', delta: '', deltaTone: 'flat' },
    { label: 'Gate Out Passes', value: n(list.length - gin), icon: 'outbox', tone: 'green', delta: '', deltaTone: 'flat' },
    { label: 'Containers', value: n(containers), icon: 'inventory_2', tone: 'violet', delta: 'Distinct', deltaTone: 'flat' },
  ];
}

/**
 * Gate & Appointments > Gate Pass Summary: the summary of the Gate Pass List's gate passes (GET /gate-passes, the Gate
 * Events > Gate Pass tab): all of them, or those created in an optional date / time range, and of one Gate Type.
 */
@Component({
  selector: 'app-report-gate-passes',
  standalone: true,
  imports: [RpPageComponent, DateRangePickerComponent, TimeRangePickerComponent, ...RP_UI, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      /* Donuts in one column each: a little smaller, centred, the legend full width under them. */
      :host ::ng-deep .gps-donut .rp-donut-wrap { flex-direction: column; gap: 10px; }
      :host ::ng-deep .gps-donut .rp-donut { width: 118px; height: 118px; }
      :host ::ng-deep .gps-donut .rp-donut-legend { width: 100%; }
      :host ::ng-deep .gps-donut .rp-donut-legend li span:first-of-type { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    `,
  ],
  template: `
    <rp-page [title]="'REPORTS.TAB_GATE_PASSES' | translate" [exportable]="true" (exported)="export()">
      <!-- Every gate pass (the Gate Pass List's) unless a date / time range or Gate Type is picked -->
      <ng-container filters>
        <div class="w-56" data-gps-dates><app-date-range-picker [from]="rangeFrom()" [to]="rangeTo()" (fromChange)="rangeFrom.set($event)" (toChange)="rangeTo.set($event)" /></div>
        <div class="w-48" data-gps-times><app-time-range-picker [from]="timeFrom()" [to]="timeTo()" (fromChange)="timeFrom.set($event)" (toChange)="timeTo.set($event)" /></div>
        <select class="rp-select" [attr.aria-label]="'REPORTS.GATE_TYPE_ARIA' | translate" data-gps-gate-type [value]="gateType()" (change)="gateType.set($any($event.target).value)">
          <option value="">{{ 'REPORTS.ALL_GATE_TYPES' | translate }}</option><option value="GATE_IN">{{ 'REPORTS.GATE_IN' | translate }}</option><option value="GATE_OUT">{{ 'REPORTS.GATE_OUT' | translate }}</option>
        </select>
        @if (filtered()) {
          <button type="button" class="rp-btn" data-gps-clear (click)="clear()">✕ {{ 'COMMON.CLEAR' | translate }}</button>
        }
      </ng-container>

      <rp-kpis [items]="kpis()" />

      @if (all() === null) {
        <p class="rp-axis py-8 text-center">{{ 'REPORTS.LOADING_GATE_PASSES' | translate }}</p>
      } @else {
        <!-- One row: the per-day bars over two columns, then the three donuts (donut above its legend) -->
        <section class="rp-grid gps-row" style="--cols: 5">
          <div class="rp-card rp-span-2" data-gps-per-day>
            <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.GATE_PASSES_PER_DAY' | translate }}</h3></div>
            <rp-chart [labels]="trend().labels" [bars]="trend().bars" [label]="'REPORTS.GATE_PASSES_PER_DAY' | translate" />
          </div>
          <div class="rp-card gps-donut">
            <div class="rp-card-head"><h3 class="rp-card-title">{{ 'ALERTS.BY_STATUS' | translate }}</h3></div>
            <rp-donut [slices]="byStatus()" [center]="n(passes().length)" [caption]="'REPORTS.PASSES_WORD' | translate" />
          </div>
          <div class="rp-card gps-donut">
            <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.BY_CYCLE' | translate }}</h3></div>
            <rp-donut [slices]="byCycle()" [center]="n(passes().length)" [caption]="'REPORTS.PASSES_WORD' | translate" />
          </div>
          <div class="rp-card gps-donut">
            <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.BY_CARGO_STATUS' | translate }}</h3></div>
            <rp-donut [slices]="byCargo()" [center]="n(passes().length)" [caption]="'REPORTS.PASSES_WORD' | translate" />
          </div>
        </section>
      }
    </rp-page>
  `,
})
export class GatePassesReportComponent {
  private readonly api = inject(GateEventService);
  private readonly i18n = inject(LocalizationService);
  public readonly n = n;

  // ponytail: GET /gate-passes has no date filter, so every page is loaded once (getAllGatePasses: 100 a page, or 30) and the range is
  // applied here. Ask the backend for from / to (and counts) on /gate-passes if the list grows large.
  public readonly all = toSignal(
    this.api.getAllGatePasses().pipe(
      map((items) => items.map(mapGatePass)),
      catchError(() => of([] as GatePass[])),
    ),
    { initialValue: null },
  );

  /** Optional filters: created date range / time range ('' = none) and Gate Type ('' = all). */
  public readonly rangeFrom = signal('');
  public readonly rangeTo = signal('');
  public readonly timeFrom = signal('');
  public readonly timeTo = signal('');
  public readonly gateType = signal('');
  public readonly filtered = computed(() => !!(this.rangeFrom() || this.rangeTo() || this.timeFrom() || this.timeTo() || this.gateType()));
  public clear(): void {
    for (const s of [this.rangeFrom, this.rangeTo, this.timeFrom, this.timeTo, this.gateType]) s.set('');
  }

  /** The created-time window picked, both ends included (none = every gate pass). */
  private readonly window = computed(() => filterWindow({ rangeFrom: this.rangeFrom(), rangeTo: this.rangeTo(), timeFrom: this.timeFrom(), timeTo: this.timeTo() }));

  /** The gate passes summed up: all of them (as the Gate Pass List shows), or those in the picked window / Gate Type. */
  public readonly passes = computed(() => {
    const { start, end } = this.window();
    const g = this.gateType();
    return (this.all() ?? []).filter((p) => {
      const t = new Date(p.createdAt).getTime();
      return (start === undefined || t >= start) && (end === undefined || t <= end) && (!g || p.gateType === g);
    });
  });

  /** What the numbers cover, for the first tile and the export. */
  public readonly scope = computed(() => {
    const { start, end } = this.window();
    const f = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
    const period = start === undefined && end === undefined ? this.i18n.translate('REPORTS.ALL_GATE_PASSES') : `${start !== undefined ? f(start) : '…'} – ${end !== undefined ? f(end) : '…'}`;
    return this.gateType() ? `${period} · ${words(this.gateType())}` : period;
  });

  public readonly kpis = computed<RpKpiData[]>(() => {
    const list = this.passes();
    const gin = list.filter((p) => p.gateType === 'GATE_IN').length;
    const containers = new Set(list.map((p) => p.container).filter(Boolean)).size;
    return [
      { label: this.i18n.translate('REPORTS.GATE_PASSES'), value: n(list.length), icon: 'confirmation_number', tone: 'blue', delta: this.scope(), deltaTone: 'flat' },
      { label: this.i18n.translate('REPORTS.GATE_IN_PASSES'), value: n(gin), icon: 'local_shipping', tone: 'sky', delta: '', deltaTone: 'flat' },
      { label: this.i18n.translate('REPORTS.GATE_OUT_PASSES'), value: n(list.length - gin), icon: 'outbox', tone: 'green', delta: '', deltaTone: 'flat' },
      { label: this.i18n.translate('COMMON.CONTAINERS'), value: n(containers), icon: 'inventory_2', tone: 'violet', delta: this.i18n.translate('REPORTS.DISTINCT_WORD'), deltaTone: 'flat' },
    ];
  });

  /** Gate In / Gate Out passes per day: of the picked window, else from the first gate pass to today (at most the last 31 days). */
  public readonly trend = computed(() => {
    const w = this.window();
    const times = this.passes().map((p) => new Date(p.createdAt).getTime()).filter((t) => !isNaN(t));
    const end = w.end ?? Math.max(Date.now(), ...times);
    const start = Math.max(w.start ?? Math.min(end, ...times), end - 30 * DAY_MS);
    const days: number[] = [];
    for (let t = dayStart(start); t <= end; t += DAY_MS) days.push(dayStart(t));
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
        { name: this.i18n.translate('REPORTS.GATE_IN'), color: C.blue, data: gin },
        { name: this.i18n.translate('REPORTS.GATE_OUT'), color: C.green, data: gout },
      ],
    };
  });

  public readonly byStatus = computed(() => slices(this.passes(), (p) => p.status));
  public readonly byCycle = computed(() => slices(this.passes(), (p) => p.cycleType));
  public readonly byCargo = computed(() => slices(this.passes(), (p) => p.cargoStatus));


  public export(): void {
    const t = this.trend();
    downloadCsv('gate-pass-summary', this.i18n.translate('REPORTS.TAB_GATE_PASSES'), this.scope(), [
      kpiSection(this.kpis()),
      seriesSection(this.i18n.translate('REPORTS.GATE_PASSES_PER_DAY'), t.labels, t.bars),
      sliceSection(this.i18n.translate('ALERTS.BY_STATUS'), this.byStatus()),
      sliceSection(this.i18n.translate('REPORTS.BY_CYCLE'), this.byCycle()),
      sliceSection(this.i18n.translate('REPORTS.BY_CARGO_STATUS'), this.byCargo()),
      {
        title: this.i18n.translate('REPORTS.GATE_PASSES'),
        head: [
          this.i18n.translate('GATE_PASSES.COL_NUMBER'), this.i18n.translate('COMMON.CONTAINER_NO'), this.i18n.translate('COMMON.SIZE'),
          this.i18n.translate('GATE_PASSES.COL_CARGO_STATUS'), this.i18n.translate('TASKS.CYCLE'), this.i18n.translate('GATE_PASSES.COL_GATE_TYPE'),
          this.i18n.translate('COMMON.STATUS'), this.i18n.translate('GATE_PASSES.COL_PARTNER_CODE'), this.i18n.translate('COMMON.CREATED'),
        ],
        rows: this.passes().map((p) => [p.number, p.container, p.size, words(p.cargoStatus), words(p.cycleType), words(p.gateType), words(p.status), p.partnerCode, p.createdAt]),
      },
    ]);
  }
}
