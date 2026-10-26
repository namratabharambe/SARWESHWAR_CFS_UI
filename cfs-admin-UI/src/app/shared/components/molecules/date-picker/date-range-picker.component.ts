import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, inject, input, model, signal } from '@angular/core';
import { parseAnyDate } from 'shared/utils/date-filter.util';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const iso = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const label = (v: string) => {
  const d = parseAnyDate(v);
  return d ? `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}` : '';
};

/** One field for a from–to range: click it, pick the start day, then the end day. Values are yyyy-mm-dd. */
@Component({
  selector: 'app-date-range-picker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative w-full text-left">
      <div role="button" tabindex="0" (click)="toggle()" (keydown.enter)="toggle()"
        class="flex h-9 cursor-pointer select-none items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
        [class.ring-2]="open()" [class.ring-[#525EA7]/20]="open()">
        <span class="truncate" [class.text-slate-400]="!from()" [class.text-slate-900]="from()" [class.dark:text-white]="from()">
          {{ text() }}
        </span>
        @if (from()) {
          <button type="button" (click)="clear($event)" class="text-slate-400 hover:text-slate-700" aria-label="Clear range">&times;</button>
        }
      </div>

      @if (open()) {
        <div class="absolute left-0 z-[9999] mt-1.5 w-72 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl dark:border-slate-700 dark:bg-[#111a2d]"
          (click)="$event.stopPropagation()">
          <div class="mb-3 flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
            <button type="button" (click)="shift(-1)" class="h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Previous month">&lsaquo;</button>
            <span>{{ title() }}</span>
            <button type="button" (click)="shift(1)" class="h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Next month">&rsaquo;</button>
          </div>
          <div class="mb-1 grid grid-cols-7 text-center text-[10px] font-bold uppercase text-slate-400">
            @for (w of weekDays; track w) { <div class="py-1">{{ w }}</div> }
          </div>
          <div class="grid grid-cols-7 text-center" (mouseleave)="hover.set(null)">
            @for (c of cells(); track c.t) {
              <button type="button" (click)="pick(c.t)" (mouseenter)="hover.set(c.t)"
                class="h-8 text-xs font-semibold"
                [class.rounded-lg]="c.edge || !c.inRange"
                [class.bg-[#525EA7]]="c.edge" [class.text-white]="c.edge"
                [class.bg-[#525EA7]/15]="c.inRange && !c.edge"
                [class.text-slate-900]="c.cur && !c.edge" [class.dark:text-slate-200]="c.cur && !c.edge"
                [class.text-slate-300]="!c.cur && !c.edge"
                [class.ring-1]="c.today && !c.edge" [class.ring-[#525EA7]]="c.today && !c.edge">
                {{ c.n }}
              </button>
            }
          </div>
          <p class="mt-2 text-center text-[11px] text-slate-500">{{ picking() ? 'Select end date' : 'Select start date' }}</p>
        </div>
      }
    </div>
  `,
})
export class DateRangePickerComponent {
  private readonly el = inject(ElementRef<HTMLElement>);

  public readonly from = model<string>('');
  public readonly to = model<string>('');
  public readonly placeholder = input<string>('From – To');

  public readonly open = signal(false);
  public readonly view = signal(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  public readonly hover = signal<number | null>(null);
  /** Start picked, waiting for the end day. */
  public readonly picking = signal(false);
  public readonly weekDays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

  public readonly text = computed(() => {
    const f = label(this.from());
    const t = label(this.to());
    return f ? `${f} – ${t || '…'}` : this.placeholder();
  });
  public readonly title = computed(() => `${MONTHS[this.view().getMonth()]} ${this.view().getFullYear()}`);

  public readonly cells = computed(() => {
    const v = this.view();
    const start = parseAnyDate(this.from());
    const s = start ? day0(start) : null;
    const endD = parseAnyDate(this.to());
    // While picking the end, preview the range up to the hovered day.
    const e = endD ? day0(endD) : this.picking() ? this.hover() : null;
    const [lo, hi] = s !== null && e !== null ? [Math.min(s, e), Math.max(s, e)] : [s, s];
    const today = day0(new Date());
    const lead = (new Date(v.getFullYear(), v.getMonth(), 1).getDay() + 6) % 7; // Monday first
    const count = Math.ceil((lead + new Date(v.getFullYear(), v.getMonth() + 1, 0).getDate()) / 7) * 7;
    return Array.from({ length: count }, (_, i) => {
      const d = new Date(v.getFullYear(), v.getMonth(), 1 - lead + i);
      const t = day0(d);
      return {
        t,
        n: d.getDate(),
        cur: d.getMonth() === v.getMonth(),
        today: t === today,
        edge: t === lo || t === hi,
        inRange: lo !== null && hi !== null && t >= lo && t <= hi,
      };
    });
  });

  public toggle(): void {
    if (!this.open()) {
      const f = parseAnyDate(this.from());
      if (f) this.view.set(new Date(f.getFullYear(), f.getMonth(), 1));
    }
    this.open.update((o) => !o);
    this.picking.set(false);
  }

  public shift(n: number): void {
    const v = this.view();
    this.view.set(new Date(v.getFullYear(), v.getMonth() + n, 1));
  }

  public pick(t: number): void {
    if (!this.picking()) {
      this.from.set(iso(t));
      this.to.set('');
      this.picking.set(true);
      return;
    }
    const s = day0(parseAnyDate(this.from())!);
    this.from.set(iso(Math.min(s, t)));
    this.to.set(iso(Math.max(s, t)));
    this.picking.set(false);
    this.open.set(false);
  }

  public clear(e: Event): void {
    e.stopPropagation();
    this.from.set('');
    this.to.set('');
    this.picking.set(false);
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
