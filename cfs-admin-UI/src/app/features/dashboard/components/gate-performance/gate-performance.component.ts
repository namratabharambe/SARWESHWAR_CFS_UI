import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { GateActivityItem } from 'shared/types/dashboard/dashboard.interface';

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

/** Rounds up to 1, 2 or 5 × 10^n so axis ticks stay readable (at least 2). */
export function niceMax(v: number): number {
  if (v <= 2) return 2;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}

/**
 * Container Movement Trend (PN120 board M06, screen 2): stacked Gate In / Gate Out bars per bucket and an
 * In Yard line. Buckets are hours for a one-day range, days up to 31 days, weeks beyond that.
 * In Yard is worked back from the current count: in yard at time t = now − gate-ins after t + gate-outs after t.
 */
@Component({
  selector: 'app-gate-performance',
  standalone: true,
  templateUrl: './gate-performance.component.html',
  styleUrls: ['./gate-performance.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GatePerformanceComponent {
  public readonly activities = input<GateActivityItem[]>([]);
  public readonly start = input<number>(0);
  public readonly end = input<number>(0);
  public readonly inYardNow = input<number>(0);

  public readonly buckets = computed<MovementBucket[]>(() => {
    const start = this.start();
    const span = Math.max(HOUR_MS, this.end() - start);
    const step = span <= DAY_MS ? HOUR_MS : span <= 31 * DAY_MS ? DAY_MS : 7 * DAY_MS;
    const n = Math.ceil(span / step);
    const every = Math.ceil(n / 6);
    const now = Date.now();
    const stamped = this.activities().filter((a) => typeof a.timestamp === 'number' && a.timestamp > 0);

    return Array.from({ length: n }, (_, i) => {
      const bStart = start + i * step;
      const bEnd = bStart + step;
      let inCount = 0;
      let outCount = 0;
      let netAfter = 0; // gate-ins minus gate-outs after this bucket ends
      for (const a of stamped) {
        const t = a.timestamp!;
        if (t >= bStart && t < bEnd) {
          if (a.type === 'IN') inCount++;
          else outCount++;
        }
        if (t >= bEnd) netAfter += a.type === 'IN' ? 1 : -1;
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
        inYard: bStart > now ? null : Math.max(0, this.inYardNow() - netAfter),
        x: ((i + 0.5) / n) * 100,
      };
    });
  });

  public readonly barWidth = computed(() => (100 / this.buckets().length) * 0.6);
  public readonly barMax = computed(() => niceMax(Math.max(...this.buckets().map((b) => b.inCount + b.outCount))));
  public readonly lineMax = computed(() => niceMax(Math.max(0, ...this.buckets().map((b) => b.inYard ?? 0))));
  public readonly barTicks = computed(() => [this.barMax(), this.barMax() / 2, 0]);
  public readonly lineTicks = computed(() => [this.lineMax(), this.lineMax() / 2, 0]);

  public readonly linePoints = computed(() =>
    this.buckets()
      .filter((b) => b.inYard !== null)
      .map((b) => `${b.x.toFixed(2)},${this.yLine(b.inYard!).toFixed(2)}`)
      .join(' '),
  );

  public readonly hasData = computed(() => this.buckets().some((b) => b.inCount + b.outCount > 0));

  /** Bar height in % of plot height. */
  public h(v: number): number {
    return (v / this.barMax()) * 100;
  }

  /** Line y position in % from top. */
  public yLine(v: number): number {
    return 100 - (v / this.lineMax()) * 100;
  }
}
