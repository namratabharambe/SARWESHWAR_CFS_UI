import { ChangeDetectionStrategy, Component, Injectable, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { Subject, filter, map, switchMap } from 'rxjs';
import { AuthService } from 'core/auth/auth.service';
import { GateEventService } from 'shared/services/gate-event.service';

type Section = 'all' | 'in' | 'out';

/**
 * Lets the list page put its buttons (Non ERP Container, Manual Gate Entry) on the layout's sub-options row.
 * The page sets which buttons show; the layout sends button clicks back to the page.
 */
@Injectable()
export class GateEventsActions {
  public readonly show = signal<'none' | 'in' | 'out'>('none');
  public readonly clicks = new Subject<'non-erp' | 'manual-entry'>();
  /** Visit ids in the Truck Queue's current order (filters and tab applied), for ‹ › on Arrival Details. */
  public readonly inboundOrder = signal<string[]>([]);
  /** Visit ids in the Departure Requests' current order, for ‹ › on Departure Validation. */
  public readonly outboundOrder = signal<string[]>([]);
}

interface SubTab {
  label: string;
  /** Path segment after /gate-events/in|out; '' is the section's main list. */
  path: string;
}

/** Sub-options per section (PN120 board M09). Inbound: screens 2–6. Outbound: 8, 9, 10 and 6. All has none. */
const SUB_TABS: Record<Section, SubTab[]> = {
  all: [],
  in: [
    { label: 'Truck Queue', path: '' },
    { label: 'Arrival Details', path: 'details' },
    { label: 'Appointments', path: 'appointments' },
    { label: 'Exception Arrivals', path: 'exceptions' },
    { label: 'Review & Manual Correction', path: 'review' },
  ],
  out: [
    { label: 'Departure Requests', path: '' },
    { label: 'Departure Validation', path: 'validation' },
    { label: 'Outbound Exceptions', path: 'exceptions' },
    { label: 'Review & Manual Correction', path: 'review' },
  ],
};

const MAIN_TABS: { section: Section; label: string; link: string }[] = [
  { section: 'all', label: 'All', link: '/gate-events' },
  { section: 'in', label: 'Inbound', link: '/gate-events/in' },
  { section: 'out', label: 'Outbound', link: '/gate-events/out' },
];

/**
 * Gate Events frame: main titles (All | Inbound | Outbound) on top, the section's sub-options below,
 * then the selected page. Each page brings its own filter bar.
 */
@Component({
  selector: 'app-gate-events-layout',
  standalone: true,
  imports: [RouterLink, RouterOutlet],
  providers: [GateEventsActions],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-4">
      <header class="flex flex-col gap-3">
        <!-- Title left, main titles centered on the page (1fr | auto | 1fr) -->
        <div class="flex flex-col gap-3 md:grid md:grid-cols-[1fr_auto_1fr] md:items-center">
        <h1 class="text-[28px] md:text-3xl font-black tracking-tight leading-tight text-[#0f2851] dark:text-white">Gate Events</h1>

        <nav class="inline-flex items-center self-start rounded-xl border border-slate-200/60 bg-slate-100 p-1 shadow-2xs dark:border-slate-700/60 dark:bg-slate-800"
          aria-label="Gate Events sections">
          @for (t of mainTabs; track t.section) {
            <a [routerLink]="t.link" [attr.aria-current]="section() === t.section ? 'page' : null"
              class="flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-bold transition-all"
              [class.bg-brand]="section() === t.section" [class.text-white]="section() === t.section"
              [class.shadow-xs]="section() === t.section"
              [class.text-slate-600]="section() !== t.section" [class.dark:text-slate-300]="section() !== t.section"
              [class.hover:text-brand]="section() !== t.section">
              <span>{{ t.label }}</span>
              @if (counts()[t.section] !== null) {
                <span class="rounded-full px-1.5 text-[10px] font-extrabold"
                  [class.bg-white/25]="section() === t.section"
                  [class.bg-slate-200/90]="section() !== t.section" [class.text-slate-700]="section() !== t.section"
                  [class.dark:bg-slate-700]="section() !== t.section" [class.dark:text-slate-300]="section() !== t.section">
                  {{ counts()[t.section] }}
                </span>
              }
            </a>
          }
        </nav>
        <span class="hidden md:block" aria-hidden="true"></span>
        </div>

        <!-- Sub-options of the selected section, page actions on the right -->
        @if (subTabs().length) {
          <div class="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-slate-200 dark:border-slate-800">
          <nav class="flex flex-wrap items-center gap-1" [attr.aria-label]="section() === 'in' ? 'Inbound pages' : 'Outbound pages'">
            @for (t of subTabs(); track t.path) {
              <a [routerLink]="link(t)" [attr.aria-current]="sub() === t.path ? 'page' : null"
                class="-mb-px border-b-2 px-4 py-2.5 text-xs font-bold transition-colors"
                [class.border-brand]="sub() === t.path" [class.text-brand]="sub() === t.path"
                [class.dark:text-blue-300]="sub() === t.path"
                [class.border-transparent]="sub() !== t.path" [class.text-slate-500]="sub() !== t.path"
                [class.hover:text-slate-800]="sub() !== t.path" [class.dark:hover:text-white]="sub() !== t.path">
                {{ t.label }}
              </a>
            }
          </nav>

          @if (actions.show() !== 'none') {
            <div class="flex flex-wrap items-center justify-end gap-2.5 pb-2">
              <button type="button" (click)="actions.clicks.next('non-erp')" title="Non ERP Container"
                class="flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white shadow-xs transition-all hover:bg-brand-dark active:scale-95 cursor-pointer">
                <svg class="h-4 w-4 stroke-current fill-none" viewBox="0 0 24 24" stroke-width="2">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                  <line x1="12" y1="22.08" x2="12" y2="12" />
                </svg>
                <span>Non ERP Container</span>
              </button>
              @if (actions.show() === 'in') {
                <button type="button" (click)="actions.clicks.next('manual-entry')" title="Manual Gate Entry"
                  class="flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white shadow-xs transition-all hover:bg-brand-dark active:scale-95 cursor-pointer">
                  <svg class="h-4 w-4 stroke-current fill-none" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                  <span>Manual Gate Entry</span>
                </button>
              }
            </div>
          }
          </div>
        }
      </header>

      <router-outlet />
    </div>
  `,
})
export class GateEventsLayoutComponent {
  private readonly router = inject(Router);
  public readonly mainTabs = MAIN_TABS;
  public readonly actions = inject(GateEventsActions);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** URL segments after /gate-events, e.g. ['in', 'details', 'V-1']. */
  private readonly segments = computed(() => this.url().split(/[?#]/)[0].split('/').filter(Boolean).slice(1));

  public readonly section = computed<Section>(() => {
    const s = this.segments()[0];
    return s === 'in' || s === 'out' ? s : 'all';
  });

  public readonly subTabs = computed(() => SUB_TABS[this.section()]);

  /** Active sub-option: the segment after the section when it names one, else the main list. */
  public readonly sub = computed(() => {
    const seg = this.segments()[1] ?? '';
    return this.subTabs().some((t) => t.path === seg) ? seg : '';
  });

  public link(t: SubTab): string {
    return `/gate-events/${this.section()}${t.path ? '/' + t.path : ''}`;
  }

  /** Totals for the main titles from GET /gate/counts, reloaded when the site or client changes. */
  private readonly gateService = inject(GateEventService);
  private readonly auth = inject(AuthService);
  private readonly context = computed(() => ({ site: this.auth.selectedSiteId(), client: this.auth.selectedClientId() }));
  private readonly gateCounts = toSignal(
    toObservable(this.context).pipe(switchMap((c) => this.gateService.getGateCounts(c.site || undefined, c.client || undefined))),
    { initialValue: null },
  );
  /** null hides the badge when the API has no number. */
  public readonly counts = computed<Record<Section, number | null>>(() => {
    const c = this.gateCounts();
    const num = (v: unknown) => (typeof v === 'number' ? v : null);
    return { all: num(c?.totalCount), in: num(c?.totalGateIn), out: num(c?.totalGateOut) };
  });
}
