import { Injectable, computed, inject, signal } from '@angular/core';
import { DashboardService } from 'app/features/dashboard/services/dashboard.service';
import { DateRangeValue, presetRange } from 'shared/components/molecules/date-picker/date-range-preset-picker.component';

const DAY_MS = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayStart = (t: number): number => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
export const dayLabel = (t: number): string => `${String(new Date(t).getDate()).padStart(2, '0')} ${MONTHS[new Date(t).getMonth()]}`;

/**
 * Live numbers for the report screens. It reuses DashboardService, which already loads gate visits, gate counts and
 * alerts from the existing APIs, so reports and dashboard always agree. Screens fall back to demo values (tagged
 * "Demo") for anything the API cannot supply yet.
 */
@Injectable({ providedIn: 'root' })
export class ReportsDataService {
  private readonly dashboard = inject(DashboardService);

  /** Date range shared by the report screens (independent from the dashboard's own range). */
  public readonly range = signal<DateRangeValue>(presetRange('Last 30 Days'));

  private readonly inRange = computed(() => {
    const { start, end } = this.range();
    return this.dashboard.gateActivities().filter((a) => (a.timestamp ?? 0) >= start && (a.timestamp ?? 0) < end);
  });

  public readonly gateIn = computed(() => this.inRange().filter((a) => a.type === 'IN').length);
  public readonly gateOut = computed(() => this.inRange().filter((a) => a.type === 'OUT').length);
  public readonly hasGateData = computed(() => this.gateIn() + this.gateOut() > 0);

  /** Gate In / Gate Out per day across the selected range. */
  public readonly daily = computed(() => {
    const { start, end } = this.range();
    const days: number[] = [];
    for (let t = dayStart(start); t < end; t += DAY_MS) days.push(t);
    const rows = days.slice(-31);
    const index = new Map(rows.map((t, i) => [t, i]));
    const gateIn = rows.map(() => 0);
    const gateOut = rows.map(() => 0);
    for (const a of this.inRange()) {
      const i = index.get(dayStart(a.timestamp ?? 0));
      if (i !== undefined) (a.type === 'IN' ? gateIn : gateOut)[i]++;
    }
    return { days: rows, labels: rows.map(dayLabel), gateIn, gateOut };
  });

  /** Containers in the yard now, split Import / Export / Empty (same rule as the dashboard donut). */
  public readonly yard = this.dashboard.yardBreakdown;
  public readonly activeAlerts = this.dashboard.activeAlertCount;
  public readonly avgTurnaroundMinutes = this.dashboard.avgTurnaroundMinutes;
  public readonly totalContainers = computed(() => this.dashboard.gateCounts()?.totalCount ?? 0);
}
