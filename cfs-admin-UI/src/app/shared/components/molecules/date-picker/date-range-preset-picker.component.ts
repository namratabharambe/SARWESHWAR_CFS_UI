import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, inject, model, signal } from '@angular/core';
import { TimeRangePickerComponent, fmtAmPm } from './time-range-picker.component';

/** A time range [start, end) in epoch ms, with the label shown on the trigger (preset name or the dates). */
export interface DateRangeValue {
  start: number;
  end: number;
  label: string;
}

const HOUR_MS = 3_600_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day0 = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
const addDays = (t: number, n: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
};
const fmtDay = (t: number) => {
  const d = new Date(t);
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

/** Presets from PN120 board M06, screen 8. "Last 24 Hours" is rolling, aligned to whole hours. */
export const DATE_RANGE_PRESETS: { label: string; range: (now: number) => { start: number; end: number } }[] = [
  {
    label: 'Last 24 Hours',
    range: (now) => {
      const h = new Date(now);
      h.setMinutes(0, 0, 0);
      const end = h.getTime() + HOUR_MS;
      return { start: end - 24 * HOUR_MS, end };
    },
  },
  { label: 'Last 7 Days', range: (now) => ({ start: addDays(day0(now), -6), end: addDays(day0(now), 1) }) },
  { label: 'Last 30 Days', range: (now) => ({ start: addDays(day0(now), -29), end: addDays(day0(now), 1) }) },
  {
    label: 'This Month',
    range: (now) => {
      const d = new Date(now);
      return { start: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), end: addDays(day0(now), 1) };
    },
  },
  {
    label: 'Last Month',
    range: (now) => {
      const d = new Date(now);
      return { start: new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), end: new Date(d.getFullYear(), d.getMonth(), 1).getTime() };
    },
  },
];

export const CUSTOM_RANGE = 'Custom Range';

export function presetRange(label: string, now = Date.now()): DateRangeValue {
  const p = DATE_RANGE_PRESETS.find((x) => x.label === label) ?? DATE_RANGE_PRESETS[0];
  return { ...p.range(now), label: p.label };
}

/** Whole days [startDay, endDay] (inclusive) as a custom range value. */
export function customRange(startDay: number, endDay: number): DateRangeValue {
  const [lo, hi] = startDay <= endDay ? [startDay, endDay] : [endDay, startDay];
  return { start: lo, end: addDays(hi, 1), label: `${fmtDay(lo)} - ${fmtDay(hi)}` };
}

interface DayCell {
  t: number;
  n: number;
  edge: boolean;
  inRange: boolean;
  today: boolean;
  future: boolean;
}

/**
 * Date Range Picker with presets (PN120 board M06, screen 8): preset list, two-month calendar, range text,
 * Cancel and Apply. Changes stay in a draft until Apply.
 */
@Component({
  selector: 'app-date-range-preset-picker',
  standalone: true,
  imports: [TimeRangePickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative">
      <button type="button" (click)="toggle()" [attr.aria-expanded]="open()" aria-haspopup="dialog"
        class="flex h-9 items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 shadow-2xs transition-colors hover:border-brand cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
        <span class="whitespace-nowrap">{{ value().label }}@if (timeText()) {<span class="text-slate-500"> · {{ timeText() }}</span>}</span>
        <svg class="h-4 w-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>

      @if (open()) {
        <div role="dialog" aria-label="Select date range" (click)="$event.stopPropagation()"
          class="absolute right-0 z-[9999] mt-1.5 flex w-[min(640px,calc(100vw-32px))] flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl sm:flex-row dark:border-slate-700 dark:bg-[#111a2d]">
          <!-- Presets -->
          <ul class="flex shrink-0 flex-wrap gap-1 sm:w-36 sm:flex-col sm:border-r sm:border-slate-100 sm:pr-3 dark:sm:border-slate-800">
            @for (p of presetLabels; track p) {
              <li>
                <button type="button" (click)="choose(p)"
                  class="w-full whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors cursor-pointer"
                  [class.bg-brand/10]="draftLabel() === p" [class.text-brand]="draftLabel() === p"
                  [class.text-slate-600]="draftLabel() !== p" [class.dark:text-slate-300]="draftLabel() !== p"
                  [class.hover:bg-slate-50]="draftLabel() !== p" [class.dark:hover:bg-slate-800]="draftLabel() !== p">
                  {{ p }}
                </button>
              </li>
            }
          </ul>

          <div class="flex min-w-0 flex-1 flex-col gap-3">
            <!-- Month navigation -->
            <div class="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
              <button type="button" (click)="shift(-1)" class="h-7 w-7 rounded-lg text-base hover:bg-slate-100 cursor-pointer dark:hover:bg-slate-800" aria-label="Previous month">&lsaquo;</button>
              <span>{{ months()[0].title }}<span class="hidden sm:inline"> - {{ months()[1].title }}</span></span>
              <button type="button" (click)="shift(1)" class="h-7 w-7 rounded-lg text-base hover:bg-slate-100 cursor-pointer dark:hover:bg-slate-800" aria-label="Next month">&rsaquo;</button>
            </div>

            <!-- Two months (one on phones) -->
            <div class="grid grid-cols-1 gap-5 sm:grid-cols-2" (mouseleave)="hover.set(null)">
              @for (m of months(); track m.title; let mi = $index) {
                <div [class.hidden]="mi === 1" [class.sm:block]="mi === 1">
                  <div class="mb-1 text-center text-xs font-bold text-slate-900 dark:text-white">{{ m.title }}</div>
                  <div class="grid grid-cols-7 text-center text-[10px] font-bold text-slate-400">
                    @for (w of weekDays; track w) { <div class="py-1">{{ w }}</div> }
                  </div>
                  <div class="grid grid-cols-7 text-center">
                    @for (c of m.cells; track $index) {
                      @if (c) {
                        <button type="button" (click)="pick(c.t)" (mouseenter)="hover.set(c.t)" [disabled]="c.future"
                          class="h-8 text-xs font-semibold transition-colors"
                          [class.rounded-md]="c.edge || !c.inRange"
                          [class.bg-brand]="c.edge" [class.text-white]="c.edge"
                          [class.bg-brand/10]="c.inRange && !c.edge"
                          [class.text-slate-700]="!c.edge && !c.future" [class.dark:text-slate-200]="!c.edge && !c.future"
                          [class.hover:bg-slate-100]="!c.edge && !c.inRange && !c.future"
                          [class.dark:hover:bg-slate-800]="!c.edge && !c.inRange && !c.future"
                          [class.text-slate-300]="c.future" [class.dark:text-slate-600]="c.future"
                          [class.cursor-pointer]="!c.future" [class.cursor-not-allowed]="c.future"
                          [class.ring-1]="c.today && !c.edge" [class.ring-brand]="c.today && !c.edge">
                          {{ c.n }}
                        </button>
                      } @else {
                        <span></span>
                      }
                    }
                  </div>
                </div>
              }
            </div>

            <!-- Time range (optional): From time on the first day, To time on the last -->
            <div class="flex items-center gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <span class="shrink-0 text-[11px] font-bold uppercase tracking-wider text-slate-500">Time range</span>
              <div class="w-52"><app-time-range-picker [(from)]="draftTimeFrom" [(to)]="draftTimeTo" /></div>
            </div>

            <!-- Range text + actions -->
            <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <span class="rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {{ draftText() }}
              </span>
              <div class="flex gap-2">
                <button type="button" (click)="cancel()"
                  class="h-9 rounded-lg border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  Cancel
                </button>
                <button type="button" (click)="apply()"
                  class="h-9 rounded-lg bg-brand-accent px-5 text-xs font-bold text-brand-navy hover:bg-brand-accent-dark cursor-pointer">
                  Apply
                </button>
              </div>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class DateRangePresetPickerComponent {
  private readonly el = inject(ElementRef<HTMLElement>);

  public readonly value = model<DateRangeValue>(presetRange(DATE_RANGE_PRESETS[0].label));
  /** Optional time range ("HH:mm", '' = none), set together with the dates on Apply. */
  public readonly timeFrom = model<string>('');
  public readonly timeTo = model<string>('');
  public readonly draftTimeFrom = signal('');
  public readonly draftTimeTo = signal('');
  public readonly timeText = computed(() =>
    this.timeFrom() || this.timeTo() ? `${fmtAmPm(this.timeFrom()) || '…'} – ${fmtAmPm(this.timeTo()) || '…'}` : '',
  );

  public readonly presetLabels = [...DATE_RANGE_PRESETS.map((p) => p.label), CUSTOM_RANGE];
  public readonly weekDays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  public readonly open = signal(false);
  /** Draft selection: preset name or Custom Range, and inclusive start/end days. */
  public readonly draftLabel = signal<string>(DATE_RANGE_PRESETS[0].label);
  public readonly draftStart = signal<number | null>(null);
  public readonly draftEnd = signal<number | null>(null);
  /** Start picked, waiting for the end day. */
  public readonly picking = signal(false);
  public readonly hover = signal<number | null>(null);
  /** First day of the left-hand month. */
  public readonly view = signal<number>(new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime());

  public readonly draftText = computed(() => {
    const s = this.draftStart();
    if (s === null) return 'Select start date';
    const e = this.draftEnd();
    return e === null ? `${fmtDay(s)} - …` : `${fmtDay(Math.min(s, e))} - ${fmtDay(Math.max(s, e))}`;
  });

  public readonly months = computed(() => {
    const v = new Date(this.view());
    const s = this.draftStart();
    const e = this.draftEnd() ?? (this.picking() ? this.hover() : null) ?? s;
    const [lo, hi] = s === null || e === null ? [null, null] : [Math.min(s, e), Math.max(s, e)];
    const today = day0(Date.now());
    return [0, 1].map((k) => {
      const first = new Date(v.getFullYear(), v.getMonth() + k, 1);
      const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      const cells: (DayCell | null)[] = Array.from({ length: first.getDay() }, () => null);
      for (let n = 1; n <= days; n++) {
        const t = new Date(first.getFullYear(), first.getMonth(), n).getTime();
        cells.push({
          t,
          n,
          edge: t === lo || t === hi,
          inRange: lo !== null && hi !== null && t >= lo && t <= hi,
          today: t === today,
          future: t > today,
        });
      }
      return { title: `${MONTHS[first.getMonth()]} ${first.getFullYear()}`, cells };
    });
  });

  public toggle(): void {
    if (this.open()) {
      this.cancel();
      return;
    }
    // Start the draft from the applied value.
    const v = this.value();
    const isPreset = DATE_RANGE_PRESETS.some((p) => p.label === v.label);
    this.draftLabel.set(isPreset ? v.label : CUSTOM_RANGE);
    this.setDraftDays(v.start, v.end);
    this.draftTimeFrom.set(this.timeFrom());
    this.draftTimeTo.set(this.timeTo());
    this.picking.set(false);
    this.open.set(true);
  }

  public choose(label: string): void {
    this.draftLabel.set(label);
    this.picking.set(false);
    if (label !== CUSTOM_RANGE) {
      const r = presetRange(label);
      this.setDraftDays(r.start, r.end);
    }
  }

  public pick(t: number): void {
    this.draftLabel.set(CUSTOM_RANGE);
    if (!this.picking()) {
      this.draftStart.set(t);
      this.draftEnd.set(null);
      this.picking.set(true);
      return;
    }
    this.draftEnd.set(t);
    this.picking.set(false);
  }

  public shift(n: number): void {
    const v = new Date(this.view());
    this.view.set(new Date(v.getFullYear(), v.getMonth() + n, 1).getTime());
  }

  public apply(): void {
    const s = this.draftStart();
    if (this.draftLabel() !== CUSTOM_RANGE) {
      this.value.set(presetRange(this.draftLabel()));
    } else if (s !== null) {
      this.value.set(customRange(s, this.draftEnd() ?? s));
    }
    this.timeFrom.set(this.draftTimeFrom());
    this.timeTo.set(this.draftTimeTo());
    this.open.set(false);
  }

  public cancel(): void {
    this.open.set(false);
    this.picking.set(false);
  }

  /** Shows a [start, end) range as inclusive days and moves the calendar so the start month is on the left. */
  private setDraftDays(start: number, end: number): void {
    const s = day0(start);
    this.draftStart.set(s);
    this.draftEnd.set(day0(end - 1));
    const d = new Date(s);
    this.view.set(new Date(d.getFullYear(), d.getMonth(), 1).getTime());
  }

  @HostListener('document:click', ['$event'])
  public onDocClick(e: Event): void {
    if (this.open() && !this.el.nativeElement.contains(e.target)) this.cancel();
  }

  @HostListener('document:keydown.escape')
  public onEsc(): void {
    if (this.open()) this.cancel();
  }
}
