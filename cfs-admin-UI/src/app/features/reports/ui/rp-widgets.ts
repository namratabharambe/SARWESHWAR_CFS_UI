import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type RpTone = 'blue' | 'green' | 'amber' | 'sky' | 'gray' | 'red' | 'orange' | 'violet';

/** Coloured KPI tile used at the top of every report screen. */
@Component({
  selector: 'rp-kpi',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div [class]="'rp-kpi tone-' + tone()">
      <span class="rp-kpi-icon"><span class="material-icons-outlined">{{ icon() }}</span></span>
      <div class="rp-kpi-body">
        <span class="rp-kpi-value">{{ value() }}@if (unit()) {<small>{{ unit() }}</small>}</span>
        <span class="rp-kpi-label">{{ label() }} @if (demo()) {<span class="rp-demo" title="Sample value: no API for this yet">Demo</span>}</span>
        @if (delta()) {
          <span [class]="'rp-kpi-delta ' + deltaTone()">{{ delta() }}</span>
        }
      </div>
    </div>
  `,
})
export class RpKpiComponent {
  public readonly label = input.required<string>();
  public readonly value = input.required<string | number | null>();
  public readonly unit = input<string>('');
  public readonly delta = input<string>('');
  public readonly deltaTone = input<'good' | 'bad' | 'flat'>('good');
  public readonly demo = input<boolean>(false);
  public readonly icon = input<string>('analytics');
  public readonly tone = input<RpTone>('blue');
}


export interface RpKpiData {
  label: string;
  value: string | number;
  unit?: string;
  delta?: string;
  deltaTone?: 'good' | 'bad' | 'flat';
  icon: string;
  tone: RpTone;
  /** True when the value is sample data, not from an API. */
  demo?: boolean;
}

/** A row of KPI tiles built from data, so the same array also feeds the CSV export. */
@Component({
  selector: 'rp-kpis',
  standalone: true,
  imports: [RpKpiComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rp-grid" [style.--cols]="items().length" aria-label="Key metrics">
      @for (k of items(); track k.label) {
        <rp-kpi [label]="k.label" [value]="k.value" [unit]="k.unit ?? ''" [delta]="k.delta ?? ''" [deltaTone]="k.deltaTone ?? 'good'" [icon]="k.icon" [tone]="k.tone" [demo]="!!k.demo" />
      }
    </section>
  `,
})
export class RpKpisComponent {
  public readonly items = input.required<RpKpiData[]>();
}

export interface RpSeries {
  name: string;
  color: string;
  data: number[];
  /** Per-bar colours (e.g. aging buckets that turn red). */
  colors?: string[];
  dashed?: boolean;
}

const W = 600;
const H = 210;
const L = 34;
const B = 22;
const T = 8;

/** Dependency-free SVG chart: grouped or stacked bars plus any number of lines on one axis. */
@Component({
  selector: 'rp-chart',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (showLegend()) {
      <div class="rp-legend">
        @for (s of legend(); track s.name) {
          <span><i [style.background]="s.color"></i>{{ s.name }}</span>
        }
      </div>
    }
    <svg class="rp-svg" [attr.viewBox]="'0 0 ' + W + ' ' + H" role="img" [attr.aria-label]="label()">
      @for (t of ticks(); track t.y) {
        <line class="rp-gridline" [attr.x1]="L" [attr.x2]="W" [attr.y1]="t.y" [attr.y2]="t.y" />
        <text class="rp-axis" text-anchor="end" [attr.x]="L - 6" [attr.y]="t.y + 3">{{ t.v }}</text>
      }
      @for (r of rects(); track $index) {
        <rect [attr.x]="r.x" [attr.y]="r.y" [attr.width]="r.w" [attr.height]="r.h" [attr.fill]="r.c" rx="1.5" />
      }
      @for (p of paths(); track p.name) {
        <path [attr.d]="p.d" fill="none" [attr.stroke]="p.color" stroke-width="2" stroke-linejoin="round" [attr.stroke-dasharray]="p.dashed ? '5 4' : null" />
      }
      @for (x of xs(); track $index) {
        <text class="rp-axis" text-anchor="middle" [attr.x]="x.x" [attr.y]="H - 6">{{ x.t }}</text>
      }
    </svg>
  `,
})
export class RpChartComponent {
  protected readonly W = W;
  protected readonly H = H;
  protected readonly L = L;

  public readonly labels = input.required<string[]>();
  public readonly bars = input<RpSeries[]>([]);
  public readonly lines = input<RpSeries[]>([]);
  public readonly stacked = input<boolean>(false);
  public readonly showLegend = input<boolean>(true);
  public readonly label = input<string>('Chart');

  protected readonly legend = computed(() => [...this.bars(), ...this.lines()].map((s) => ({ name: s.name, color: s.colors?.[0] ?? s.color })));

  private readonly max = computed(() => {
    const n = this.labels().length;
    const barTop = this.stacked()
      ? Math.max(0, ...Array.from({ length: n }, (_, i) => this.bars().reduce((a, s) => a + (s.data[i] ?? 0), 0)))
      : Math.max(0, ...this.bars().flatMap((s) => s.data));
    const top = Math.max(barTop, ...this.lines().flatMap((s) => s.data), 1);
    const step = Math.pow(10, Math.floor(Math.log10(top))) / 2;
    return Math.ceil(top / step) * step;
  });

  private y(v: number): number {
    return T + (H - B - T) * (1 - v / this.max());
  }

  protected readonly ticks = computed(() => [0, 1, 2, 3, 4].map((i) => ({ v: Math.round((this.max() / 4) * i), y: this.y((this.max() / 4) * i) })));

  private readonly slot = computed(() => (W - L) / Math.max(1, this.labels().length));

  protected readonly rects = computed(() => {
    const bars = this.bars();
    const slot = this.slot();
    const group = slot * 0.7;
    const w = this.stacked() ? group : group / Math.max(1, bars.length);
    const out: { x: number; y: number; w: number; h: number; c: string }[] = [];
    this.labels().forEach((_, i) => {
      let acc = 0;
      bars.forEach((s, k) => {
        const v = s.data[i] ?? 0;
        const h = (v / this.max()) * (H - B - T);
        const x = L + slot * i + (slot - group) / 2 + (this.stacked() ? 0 : w * k);
        const base = this.stacked() ? this.y(acc) : H - B;
        out.push({ x, w: Math.max(1, w - 1), h, y: base - h, c: s.colors?.[i] ?? s.color });
        if (this.stacked()) acc += v;
      });
    });
    return out;
  });

  protected readonly paths = computed(() =>
    this.lines().map((s) => ({
      name: s.name,
      color: s.color,
      dashed: s.dashed,
      d: s.data.map((v, i) => `${i ? 'L' : 'M'}${(L + this.slot() * (i + 0.5)).toFixed(1)} ${this.y(v).toFixed(1)}`).join(' '),
    })),
  );

  /** Show at most ~8 x labels so dense 30-day axes stay readable. */
  protected readonly xs = computed(() => {
    const every = Math.ceil(this.labels().length / 8);
    return this.labels()
      .map((t, i) => ({ t, x: L + this.slot() * (i + 0.5), i }))
      .filter((p) => p.i % every === 0);
  });
}

export interface RpSlice {
  label: string;
  value: number;
  color: string;
}

/** SVG donut with centre label and a legend showing share and count. */
@Component({
  selector: 'rp-donut',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rp-donut-wrap">
      <div class="rp-donut">
        <svg viewBox="0 0 42 42" aria-hidden="true">
          <circle cx="21" cy="21" r="15.915" fill="none" stroke="currentColor" stroke-opacity="0.08" stroke-width="6" />
          @for (a of arcs(); track a.label) {
            <circle cx="21" cy="21" r="15.915" fill="none" stroke-width="6" pathLength="100" [attr.stroke]="a.color" [attr.stroke-dasharray]="a.dash + ' ' + (100 - a.dash)" [attr.stroke-dashoffset]="a.offset" />
          }
        </svg>
        <div class="rp-donut-center">
          <b>{{ center() }}</b>
          <span>{{ caption() }}</span>
        </div>
      </div>
      @if (legend()) {
        <ul class="rp-donut-legend">
          @for (a of arcs(); track a.label) {
            <li>
              <i [style.background]="a.color"></i><span>{{ a.label }}</span><b>{{ a.pct }}%</b><span>({{ a.value }})</span>
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class RpDonutComponent {
  public readonly slices = input.required<RpSlice[]>();
  public readonly center = input<string | number | null>('');
  public readonly caption = input<string>('');
  public readonly legend = input<boolean>(true);

  protected readonly arcs = computed(() => {
    const total = this.slices().reduce((a, s) => a + s.value, 0) || 1;
    let used = 0;
    return this.slices().map((s) => {
      const dash = (s.value / total) * 100;
      const arc = { ...s, dash, offset: -used, pct: Math.round(dash) };
      used += dash;
      return arc;
    });
  });
}

/** Everything a screen needs from the ui folder in one import list. */
export const RP_UI = [RpKpisComponent, RpChartComponent, RpDonutComponent] as const;
