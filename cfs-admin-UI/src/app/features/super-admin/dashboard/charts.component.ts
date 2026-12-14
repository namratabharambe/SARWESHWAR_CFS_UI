import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from 'app/shared/pipes';
import { MonthPoint, SiteStatusSlice } from './dashboard.models';

const W = 480;
const H = 220;
const PAD = { l: 40, r: 10, t: 10, b: 26 };

/** Shared scale: nice max, 4 gridlines, x/y mappers. */
function scale(data: MonthPoint[]) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const mag = Math.pow(10, Math.floor(Math.log10(max / 4)));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s * 4 >= max)!;
  const top = step * 4;
  const ticks = [0, 1, 2, 3, 4].map((i) => step * i);
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  return {
    ticks,
    y: (v: number) => PAD.t + ih - (v / top) * ih,
    x: (i: number, n: number) => PAD.l + (iw / n) * (i + 0.5),
    band: iw / data.length,
  };
}

const AXIS_STYLES = `
  svg { width: 100%; height: auto; display: block; }
  text { font-size: 11px; fill: #5f7490; }
  .grid { stroke: #e3eaf2; }
`;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-bar-chart',
  imports: [TranslatePipe],
  template: `
    <svg [attr.viewBox]="'0 0 ' + w + ' ' + h" role="img" [attr.aria-label]="label() || ('SUPER_ADMIN.BAR_CHART' | translate)">
      @for (t of s().ticks; track t) {
        <line class="grid" [attr.x1]="pad.l" [attr.x2]="w - pad.r" [attr.y1]="s().y(t)" [attr.y2]="s().y(t)" />
        <text [attr.x]="pad.l - 6" [attr.y]="s().y(t) + 4" text-anchor="end">{{ t }}</text>
      }
      @for (d of data(); track d.month; let i = $index) {
        <rect
          [attr.x]="s().x(i, data().length) - s().band * 0.3"
          [attr.y]="s().y(d.value)"
          [attr.width]="s().band * 0.6"
          [attr.height]="s().y(0) - s().y(d.value)"
          rx="2" fill="#0d477e"><title>{{ d.month }}: {{ d.value }}</title></rect>
        <text [attr.x]="s().x(i, data().length)" [attr.y]="h - 8" text-anchor="middle">{{ d.month }}</text>
      }
    </svg>
  `,
  styles: AXIS_STYLES,
})
export class BarChartComponent {
  readonly data = input.required<MonthPoint[]>();
  readonly label = input('');
  readonly w = W;
  readonly h = H;
  readonly pad = PAD;
  readonly s = computed(() => scale(this.data()));
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-line-chart',
  imports: [TranslatePipe],
  template: `
    <svg [attr.viewBox]="'0 0 ' + w + ' ' + h" role="img" [attr.aria-label]="label() || ('SUPER_ADMIN.LINE_CHART' | translate)">
      @for (t of s().ticks; track t) {
        <line class="grid" [attr.x1]="pad.l" [attr.x2]="w - pad.r" [attr.y1]="s().y(t)" [attr.y2]="s().y(t)" />
        <text [attr.x]="pad.l - 6" [attr.y]="s().y(t) + 4" text-anchor="end">{{ t }}</text>
      }
      <polyline [attr.points]="points()" fill="none" stroke="#0d477e" stroke-width="2.5" stroke-linejoin="round" />
      @for (d of data(); track d.month; let i = $index) {
        <circle [attr.cx]="s().x(i, data().length)" [attr.cy]="s().y(d.value)" r="3.5" fill="#fff" stroke="#0d477e" stroke-width="2">
          <title>{{ d.month }}: {{ d.value }}</title>
        </circle>
        <text [attr.x]="s().x(i, data().length)" [attr.y]="h - 8" text-anchor="middle">{{ d.month }}</text>
      }
    </svg>
  `,
  styles: AXIS_STYLES,
})
export class LineChartComponent {
  readonly data = input.required<MonthPoint[]>();
  readonly label = input('');
  readonly w = W;
  readonly h = H;
  readonly pad = PAD;
  readonly s = computed(() => scale(this.data()));
  readonly points = computed(() =>
    this.data()
      .map((d, i) => `${this.s().x(i, this.data().length)},${this.s().y(d.value)}`)
      .join(' '),
  );
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-donut-chart',
  imports: [TranslatePipe],
  template: `
    <div class="d">
      <svg viewBox="0 0 120 120" role="img" [attr.aria-label]="'SUPER_ADMIN.SITES_BY_STATUS_ARIA' | translate:{ total: total() }">
        @for (a of arcs(); track a.label) {
          <circle cx="60" cy="60" r="44" fill="none" [attr.stroke]="a.color" stroke-width="16"
            [attr.stroke-dasharray]="a.dash" [attr.stroke-dashoffset]="a.offset" transform="rotate(-90 60 60)">
            <title>{{ a.label }}: {{ a.count }}</title>
          </circle>
        }
        <text x="60" y="58" text-anchor="middle" class="n">{{ total() }}</text>
        <text x="60" y="73" text-anchor="middle" class="l">{{ 'SUPER_ADMIN.TOTAL_SITES' | translate }}</text>
      </svg>
      <ul>
        @for (a of arcs(); track a.label) {
          <li><i [style.background]="a.color"></i>{{ a.count }} <span>{{ a.label }}</span></li>
        }
      </ul>
    </div>
  `,
  styles: `
    .d { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; justify-content: center; }
    svg { width: 150px; height: 150px; flex-shrink: 0; }
    .n { font-size: 22px; font-weight: 700; fill: var(--sa-text); }
    .l { font-size: 8px; fill: var(--sa-muted); }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; font-size: 13px; font-weight: 600; }
    li { display: flex; align-items: center; gap: 8px; }
    li span { font-weight: 400; color: var(--sa-muted); }
    i { width: 10px; height: 10px; border-radius: 50%; }
  `,
})
export class DonutChartComponent {
  readonly slices = input.required<SiteStatusSlice[]>();
  readonly total = computed(() => this.slices().reduce((a, s) => a + s.count, 0));
  readonly arcs = computed(() => {
    const C = 2 * Math.PI * 44;
    let acc = 0;
    return this.slices().map((s) => {
      const len = (s.count / (this.total() || 1)) * C;
      const arc = { ...s, dash: `${len} ${C - len}`, offset: -acc };
      acc += len;
      return arc;
    });
  });
}
