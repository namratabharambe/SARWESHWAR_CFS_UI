import { Injectable, computed, effect, signal } from '@angular/core';
import {
  DATE_RANGE_PRESETS,
  DateRangeValue,
  presetRange,
} from 'shared/components/molecules/date-picker/date-range-preset-picker.component';

const KEY = 'sa_date_range';
const DAY_MS = 86_400_000;

const restore = (): DateRangeValue => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as DateRangeValue | null;
    if (saved?.label) {
      // A preset is recalculated so "Last 7 Days" still means the last 7 days; a custom range is kept as picked.
      if (DATE_RANGE_PRESETS.some((p) => p.label === saved.label)) return presetRange(saved.label);
      if (Number.isFinite(saved.start) && Number.isFinite(saved.end)) return saved;
    }
  } catch { /* storage unavailable or unreadable: use the default */ }
  return presetRange('Last 30 Days');
};

/**
 * The one date range for every Super Admin page: picked with the same date range picker as the CFS pages, in the
 * top bar, and read by each page.
 */
@Injectable({ providedIn: 'root' })
export class DateRangeService {
  readonly range = signal<DateRangeValue>(restore());

  /** Number of days the range covers. */
  readonly days = computed(() => Math.max(1, Math.round((this.range().end - this.range().start) / DAY_MS)));

  /** The "this week / month / quarter" wording a page uses for its trend captions. */
  readonly trendKey = computed(() => (this.days() <= 7 ? 'Last 7 Days' : this.days() <= 31 ? 'Last 30 Days' : 'Last 90 Days'));

  constructor() {
    effect(() => {
      try { sessionStorage.setItem(KEY, JSON.stringify(this.range())); } catch { /* ignore */ }
    });
  }
}
