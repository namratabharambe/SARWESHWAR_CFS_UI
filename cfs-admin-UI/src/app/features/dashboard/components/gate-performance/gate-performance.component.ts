import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { GateActivityItem } from 'shared/types/dashboard/dashboard.interface';
import { TranslatePipe } from 'shared/pipes';

export interface MovementBucket {
  label: string;
  /** Show this label on the x-axis (labels are thinned to about six). */
  showLabel: boolean;
  inCount: number;
  outCount: number;
  /** Containers in yard at the end of the bucket; null for buckets that start in the future. */
  inYard: number | null;
  /** Bucket center, 0..100 % of plot width. */
  x: number;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * One shared Y axis for bars and line: steps of 5 (0-5, 5-10, ...) while values are small, then 10, 20, 25, 50, 100 ...
 * so there are never more than five intervals.
 */
export function chartAxis(max: number): { max: number; ticks: number[] } {
  const top = Math.max(5, Math.ceil(max));
  let step = 5;
  for (let p = 1; Math.ceil(top / step) > 5; ) {
    const next = [5, 10, 20, 25, 50].map((m) => m * p).find((s) => s > step);
    if (next) step = next;
    else p *= 10;
  }
  const axisMax = Math.ceil(top / step) * step;
  return { max: axisMax, ticks: Array.from({ length: axisMax / step + 1 }, (_, i) => axisMax - i * step) };
}

/**
 * Container Movement Trend (PN120 board M06, screen 2): Gate In and Gate Out bars side by side per bucket, and an
 * In Yard line on the same Y axis. Buckets are hours for a one-day range, days up to 31 days, weeks beyond that.
 * In Yard at the end of a bucket is the number of containers whose latest gate event up to then is a Gate In;
 * the line is only drawn for date ranges of 7 days or more.
 */
@Component({
  selector: 'app-gate-performance',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './gate-performance.component.html',
  styleUrls: ['./gate-performance.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GatePerformanceComponent {
  public readonly activities = input<GateActivityItem[]>([]);
  public readonly start = input<number>(0);
  public readonly end = input<number>(0);
  /** Containers in the yard at a given time (from the dashboard service). */
  public readonly inYardAt = input<(t: number) => number>(() => 0);
  /** Gate In / Gate Out per hour or day from GET /gate/counts/series; when set, the bars count these, not the activities. */
  public readonly series = input<{ at: number; gateIn: number; gateOut: number; inYard: number | null }[] | null>(null);
  /** The In Yard line is drawn only when this is true (date ranges of 7 days or more). */
  public readonly showInYard = input<boolean>(true);

  public readonly buckets = computed<MovementBucket[]>(() => {
    const start = this.start();
    const span = Math.max(HOUR_MS, this.end() - start);
    const step = span <= DAY_MS ? HOUR_MS : span <= 31 * DAY_MS ? DAY_MS : 7 * DAY_MS;
    const n = Math.ceil(span / step);
    const every = Math.ceil(n / 6);
    const now = Date.now();
    const stamped = this.activities().filter((a) => typeof a.timestamp === 'number' && a.timestamp > 0);
    const inYardAt = this.inYardAt();
    const showInYard = this.showInYard();
    const series = this.series();

    return Array.from({ length: n }, (_, i) => {
      const bStart = start + i * step;
      const bEnd = bStart + step;
      let inCount = 0;
      let outCount = 0;
      let seriesYard: number | null = null; // inYard of the last series point in this bucket (= at its end)
      if (series) {
        for (const p of series) if (p.at >= bStart && p.at < bEnd) (inCount += p.gateIn), (outCount += p.gateOut), (seriesYard = p.inYard ?? seriesYard);
      } else for (const a of stamped) {
        const t = a.timestamp!;
        if (t >= bStart && t < bEnd) {
          if (a.type === 'IN') inCount++;
          else outCount++;
        }
      }
      const d = new Date(bStart);
      return {
        label:
          step === HOUR_MS
            ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
            : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
        showLabel: i % every === 0,
        inCount,
        outCount,
        inYard: !showInYard || bStart > now ? null : (seriesYard ?? inYardAt(Math.min(bEnd, now))),
        x: ((i + 0.5) / n) * 100,
      };
    });
  });

  public readonly axis = computed(() => chartAxis(Math.max(0, ...this.buckets().flatMap((b) => [b.inCount, b.outCount, b.inYard ?? 0]))));

  /** Width of one bar; the In and Out bars of a bucket touch each other. */
  public readonly barWidth = computed(() => (100 / this.buckets().length) * 0.34);

  public readonly linePoints = computed(() =>
    this.buckets()
      .filter((b) => b.inYard !== null)
      .map((b) => `${b.x.toFixed(2)},${this.y(b.inYard!).toFixed(2)}`)
      .join(' '),
  );

  public readonly hasData = computed(() => this.buckets().some((b) => b.inCount + b.outCount > 0 || (b.inYard ?? 0) > 0));

  /** Bar height in % of plot height. */
  public h(v: number): number {
    return (v / this.axis().max) * 100;
  }

  /** Y position in % from the top. */
  public y(v: number): number {
    return 100 - this.h(v);
  }
}
