import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, inject, input, model, signal } from '@angular/core';
import { parseAnyDate, rangeEndMs, rangeStartMs } from 'shared/utility/date-filter.util';

type Side = 'from' | 'to';
const pad = (n: number) => String(n).padStart(2, '0');
/** "HH:mm" (24 h) -> "hh:mm AM/PM". */
export const fmtAmPm = (t: string) => (t ? `${pad(+t.slice(0, 2) % 12 || 12)}:${t.slice(3, 5)} ${+t.slice(0, 2) < 12 ? 'AM' : 'PM'}` : '');

/**
 * Time range field: shows "09:30 AM – 06:00 PM"; opens a panel with hour / minute / AM-PM columns for From and To.
 * Values are 24-hour "HH:mm", '' when not set. Separate from any date range.
 */
@Component({
  selector: 'app-time-range-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative w-full text-left">
      <div role="button" tabindex="0" (click)="toggle()" (keydown.enter)="toggle()" [attr.aria-expanded]="open()"
        class="flex h-9 cursor-pointer select-none items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
        [class.ring-2]="open()" [class.ring-brand/20]="open()">
        <span class="truncate" [class.text-slate-400]="!set()" [class.text-slate-900]="set()" [class.dark:text-white]="set()">{{ text() }}</span>
        @if (set()) {
          <button type="button" (click)="clear($event)" class="text-slate-400 hover:text-slate-700" aria-label="Clear time range">&times;</button>
        } @else {
          <svg class="h-4 w-4 shrink-0 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
          </svg>
        }
      </div>

      @if (open()) {
        <div class="absolute z-[9999] mt-1.5 w-[300px] rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-[#111a2d]"
          [class.left-0]="align() === 'left'" [class.right-0]="align() === 'right'" (click)="$event.stopPropagation()">
          <div class="grid grid-cols-2 gap-3">
            @for (s of sides; track s) {
              <div>
                <div class="mb-1.5 flex items-baseline justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <span>{{ s === 'from' ? 'From' : 'To' }}</span>
                  <span class="normal-case tracking-normal text-brand">{{ fmt(s) || '--:--' }}</span>
                </div>
                <div class="grid grid-cols-[1fr_1fr_auto] gap-1 rounded-xl border border-slate-100 p-1 dark:border-slate-800">
                  <ul class="h-40 overflow-y-auto" [attr.aria-label]="s + ' hour'">
                    @for (h of hours; track h) {
                      <li><button type="button" (click)="pick(s, 'h', h)" [class]="cell(part(s).h === h)">{{ h }}</button></li>
                    }
                  </ul>
                  <ul class="h-40 overflow-y-auto" [attr.aria-label]="s + ' minute'">
                    @for (m of minutes; track m) {
                      <li><button type="button" (click)="pick(s, 'm', m)" [class]="cell(part(s).m === m)">{{ m }}</button></li>
                    }
                  </ul>
                  <ul [attr.aria-label]="s + ' AM or PM'">
                    @for (a of ['AM', 'PM']; track a) {
                      <li><button type="button" (click)="pick(s, 'ap', a)" [class]="cell(part(s).ap === a && !!part(s).h)">{{ a }}</button></li>
                    }
                  </ul>
                </div>
              </div>
            }
          </div>
          <div class="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button type="button" (click)="clear($event)" class="h-8 rounded-lg border border-slate-200 px-3 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300">Clear</button>
            <button type="button" (click)="open.set(false)" class="h-8 rounded-lg bg-brand px-4 text-xs font-bold text-white">Done</button>
          </div>
        </div>
      }
    </div>
  `,
})
export class TimeRangePickerComponent {
  private readonly el = inject(ElementRef<HTMLElement>);

  public readonly from = model<string>('');
  public readonly to = model<string>('');
  public readonly placeholder = input<string>('From – To');
  /** Which edge of the field the panel lines up with. */
  public readonly align = input<'left' | 'right'>('left');

  public readonly open = signal(false);
  public readonly sides: Side[] = ['from', 'to'];
  public readonly hours = Array.from({ length: 12 }, (_, i) => pad(i + 1));
  public readonly minutes = Array.from({ length: 12 }, (_, i) => pad(i * 5));

  public readonly set = computed(() => !!(this.from() || this.to()));
  public readonly text = computed(() => (this.set() ? `${fmtAmPm(this.from()) || '…'} – ${fmtAmPm(this.to()) || '…'}` : this.placeholder()));

  public fmt(s: Side): string {
    return fmtAmPm(this[s]());
  }

  public part(s: Side): { h: string; m: string; ap: string } {
    const t = this[s]();
    if (!t) return { h: '', m: '', ap: '' };
    const h = +t.slice(0, 2);
    return { h: pad(h % 12 || 12), m: t.slice(3, 5), ap: h < 12 ? 'AM' : 'PM' };
  }

  public cell(on: boolean): string {
    return 'h-8 w-full rounded-lg text-xs font-semibold transition-colors ' +
      (on ? 'bg-brand text-white' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800');
  }

  /** Picking any part sets a full time; the rest defaults to From 12:00 AM / To 11:55 PM. */
  public pick(s: Side, k: 'h' | 'm' | 'ap', v: string): void {
    const cur = this.part(s);
    const dflt = s === 'from' ? { h: '12', m: '00', ap: 'AM' } : { h: '11', m: '55', ap: 'PM' };
    const p = { h: cur.h || dflt.h, m: cur.m || dflt.m, ap: cur.ap || dflt.ap, [k]: v };
    this[s].set(`${pad((+p.h % 12) + (p.ap === 'PM' ? 12 : 0))}:${p.m}`);
  }

  public toggle(): void {
    this.open.update((o) => !o);
  }

  public clear(e: Event): void {
    e.stopPropagation();
    this.from.set('');
    this.to.set('');
  }

  @HostListener('document:click', ['$event'])
  public onDocClick(e: Event): void {
    if (this.open() && !this.el.nativeElement.contains(e.target)) this.open.set(false);
  }

  @HostListener('document:keydown.escape')
  public onEsc(): void {
    this.open.set(false);
  }
}

/** The day of a date value as local yyyy-mm-dd ('' when none). */
const dayOf = (v: string) => {
  if (/^\d{4}-\d{2}-\d{2}/.test(v ?? '')) return v.slice(0, 10);
  const d = parseAnyDate(v);
  return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';
};
/** "yyyy-mm-dd" + "HH:mm" -> "yyyy-mm-ddTHH:mm" (just the date when no time). */
export const withTime = (day: string, time: string) => (day && time ? `${dayOf(day)}T${time}` : dayOf(day));
/** The "HH:mm" part of a range value, or ''. */
export const timeOf = (v: string) => /T(\d{2}:\d{2})/.exec(v ?? '')?.[1] ?? '';

/**
 * Filter panels: the separate Time range ("HH:mm" From / To) put on the dates. From time goes on the first day, To
 * time on the last day: the date range, else the single date, else today. Null when no time is set.
 */
export function timedRange(date: string, from: string, to: string, timeFrom: string, timeTo: string): { from: string; to: string } | null {
  if (!timeFrom && !timeTo) return null;
  const n = new Date();
  const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  const first = date || from || to || today;
  const last = date || to || from || today;
  return { from: withTime(first, timeFrom), to: withTime(last, timeTo) };
}

/**
 * A filter panel's Date, Date range and Time range as one window of epoch ms, both ends included (the To minute counts
 * whole). The Time range goes on the dates as timedRange puts it; with no time, whole days. An end left out is open.
 */
export function filterWindow(f: { date?: string; rangeFrom?: string; rangeTo?: string; timeFrom?: string; timeTo?: string }): { start?: number; end?: number } {
  const timed = timedRange(f.date ?? '', f.rangeFrom ?? '', f.rangeTo ?? '', f.timeFrom ?? '', f.timeTo ?? '');
  if (timed) return { start: rangeStartMs(timed.from), end: rangeEndMs(timed.to) };
  if (f.date) return { start: rangeStartMs(f.date), end: rangeEndMs(f.date) };
  return { start: rangeStartMs(f.rangeFrom), end: rangeEndMs(f.rangeTo) };
}
