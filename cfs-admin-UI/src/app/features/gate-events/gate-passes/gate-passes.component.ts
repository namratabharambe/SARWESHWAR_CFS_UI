import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { realValue } from 'shared/services/inventory-api.service';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { TranslatePipe } from 'shared/pipes';

/** One gate pass (GET /gate-passes), as the table shows it. */
export interface GatePass {
  id: string;
  number: string;
  container: string;
  size: string;
  cargoStatus: string;
  cycleType: string;
  gateType: string;
  status: string;
  containerType: string;
  movementCategory: string;
  specialHandling: string;
  partnerCode: string;
  sender: string;
  receiver: string;
  createdAt: string;
  updatedAt: string;
}

export function mapGatePass(p: any): GatePass {
  return {
    id: String(p?.id ?? ''),
    number: realValue(p?.gatePassNumber),
    container: realValue(p?.containerNumber),
    size: realValue(p?.containerSize),
    cargoStatus: realValue(p?.cargoStatus),
    cycleType: realValue(p?.cycleType),
    gateType: realValue(p?.gateType),
    status: realValue(p?.status),
    containerType: realValue(p?.containerType),
    movementCategory: realValue(p?.movementCategory),
    specialHandling: realValue(p?.specialHandling),
    partnerCode: realValue(p?.partnerCode),
    sender: realValue(p?.sender),
    receiver: realValue(p?.receiver),
    createdAt: String(p?.createdAt ?? ''),
    updatedAt: String(p?.updatedAt ?? ''),
  };
}

const fmt = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '');
};
/** GATE_OUT -> Gate Out, GATEPASS_CREATED -> Gatepass Created. */
const words = (v: string) => (v ? v.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—');

/** Gate Events > Gate Pass: the gate passes from GET /gate-passes, 30 per page (page 1 first), like Yard Events. */
@Component({
  selector: 'app-gate-passes',
  standalone: true,
  imports: [PaginationComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      th, td { border: 1px solid #e2e8f0; }
      :host-context(.dark) th, :host-context(.dark) td { border-color: #334155; }
    `,
  ],
  template: `
    <section class="overflow-hidden rounded-[14px] border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111a2e]">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
        <!-- Search: any text in the list (gate pass no., container, status, cycle, partner ...) -->
        <div class="relative flex min-w-[240px] max-w-md flex-1 items-center">
          <span class="material-icons-outlined pointer-events-none absolute left-3 text-base text-slate-400">search</span>
          <input type="text" [value]="q()" (input)="setQuery($any($event.target).value)" [placeholder]="'GATE_EVENTS.PASS_SEARCH_PLACEHOLDER' | translate" [attr.aria-label]="'GATE_EVENTS.PASS_SEARCH_ARIA' | translate"
            class="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-8 text-xs font-medium text-slate-800 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
          @if (q()) {<button type="button" class="absolute right-2.5 cursor-pointer text-xs text-slate-400 hover:text-slate-600" (click)="setQuery('')" [attr.aria-label]="'COMMON.CLEAR' | translate">✕</button>}
        </div>
        <div class="flex items-center gap-2">
          <!-- Filter: Gate Type = Gate In / Gate Out -->
          <label class="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">{{ 'GATE_EVENTS.COL_GATE_TYPE' | translate }}
            <select class="h-9 cursor-pointer rounded-xl border px-3 text-xs font-semibold outline-none" [value]="gateType()" (change)="setGateType($any($event.target).value)"
              [class]="gateType() ? 'border-brand bg-brand/10 text-brand' : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'">
              <option value="">{{ 'COMMON.ALL' | translate }}</option><option value="GATE_IN">{{ 'NAV.GATE_IN' | translate }}</option><option value="GATE_OUT">{{ 'NAV.GATE_OUT' | translate }}</option>
            </select>
          </label>
          @if (q() || gateType()) {
            <button type="button" (click)="setQuery(''); setGateType('')" class="flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100">✕ {{ 'COMMON.CLEAR' | translate }}</button>
          }
        <button type="button" (click)="reload()" [title]="'COMMON.REFRESH' | translate"
          class="flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-200">
          <span class="material-icons text-base" [class.animate-spin]="loading()">refresh</span>{{ 'COMMON.REFRESH' | translate }}
        </button>
        </div>
      </div>

      @if (error()) {<p class="px-4 py-3 text-sm font-semibold text-red-600">{{ error() }}</p>}

      <div class="overflow-x-auto">
        <table class="w-full text-left text-[13px] text-slate-800 dark:text-slate-200">
          <thead class="bg-slate-100 text-[13px] font-bold text-[#0f2851] dark:bg-slate-800/60 dark:text-slate-100">
            <tr>
              @for (h of headers; track h) {<th class="whitespace-nowrap px-3 py-3">{{ h | translate }}</th>}
            </tr>
          </thead>
          <tbody>
            @for (p of rows(); track p.id; let i = $index) {
              <tr [class]="i % 2 ? 'bg-slate-50 dark:bg-slate-800/30' : ''">
                <td class="whitespace-nowrap px-3 py-2.5 font-mono font-bold text-blue-700 dark:text-sky-400">{{ p.number || '—' }}</td>
                <td class="whitespace-nowrap px-3 py-2.5 font-mono font-bold">{{ p.container || '—' }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ p.size ? p.size + ' ft' : '—' }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ words(p.cargoStatus) }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ words(p.cycleType) }}</td>
                <td class="whitespace-nowrap px-3 py-2.5 font-semibold" [class]="p.gateType === 'GATE_OUT' ? 'text-orange-600' : 'text-sky-600'">{{ words(p.gateType) }}</td>
                <td class="whitespace-nowrap px-3 py-2.5 font-semibold text-emerald-600">{{ words(p.status) }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ p.containerType || '—' }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ p.movementCategory || '—' }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ p.specialHandling || '—' }}</td>
                <td class="max-w-[160px] truncate px-3 py-2.5 font-mono text-xs" [title]="p.partnerCode">{{ p.partnerCode || '—' }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ p.sender || '—' }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ p.receiver || '—' }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ fmt(p.createdAt) }}</td>
                <td class="whitespace-nowrap px-3 py-2.5">{{ fmt(p.updatedAt) }}</td>
              </tr>
            } @empty {
              <tr><td [attr.colspan]="headers.length" class="py-12 text-center text-slate-500">{{ (loading() ? 'GATE_EVENTS.LOADING_PASSES' : q() || gateType() ? 'GATE_EVENTS.NO_PASSES_MATCH' : 'GATE_EVENTS.NO_PASSES') | translate }}</td></tr>
            }
          </tbody>
        </table>
      </div>

      <app-pagination [totalItems]="totalItems()" [currentPage]="page()" [pageSize]="pageSize()" [pageSizeOptions]="[10, 30, 50, 100]"
        [itemLabel]="'GATE_EVENTS.PASS_ITEM_LABEL' | translate" (pageChange)="page.set($event)" (pageSizeChange)="setPageSize($event)" />
    </section>
  `,
})
export class GatePassesComponent {
  private readonly api = inject(GateEventService);
  readonly fmt = fmt;
  readonly words = words;
  readonly headers = [
    'GATE_EVENTS.COL_GATE_PASS_NO',
    'TABLE.CONTAINER_NO',
    'FILTER.SIZE',
    'GATE_EVENTS.COL_CARGO_STATUS',
    'GATE_EVENTS.COL_CYCLE',
    'GATE_EVENTS.COL_GATE_TYPE',
    'COMMON.STATUS',
    'GATE_EVENTS.COL_CONTAINER_TYPE',
    'GATE_EVENTS.COL_MOVEMENT_CAT',
    'GATE_EVENTS.COL_SPECIAL_HANDLING',
    'GATE_EVENTS.COL_PARTNER_CODE',
    'GATE_EVENTS.COL_SENDER',
    'GATE_EVENTS.COL_RECEIVER',
    'GATE_EVENTS.COL_CREATED',
    'GATE_EVENTS.COL_UPDATED',
  ];

  /** 30 per page; page 1 first. */
  readonly page = signal(1);
  readonly pageSize = signal(30);
  private readonly pageRows = signal<GatePass[]>([]);
  /** Every gate pass, when the API ignores page / pageSize and sends them all: then the screen pages them itself. */
  private readonly all = signal<GatePass[] | null>(null);
  private readonly apiTotal = signal<number | null>(null);
  /** Search text and the Gate Type filter ('' = all, GATE_IN, GATE_OUT). */
  readonly q = signal('');
  readonly gateType = signal<'' | 'GATE_IN' | 'GATE_OUT'>('');
  setQuery(v: string): void {
    this.q.set(v);
    this.page.set(1);
  }
  setGateType(v: string): void {
    this.gateType.set(v === 'GATE_IN' || v === 'GATE_OUT' ? v : '');
    this.page.set(1);
  }
  /** Passes matching the search and the Gate Type (the whole list when the API sent it all, else this page). */
  private readonly matching = computed(() => {
    const q = this.q().trim().toLowerCase();
    const g = this.gateType();
    return (this.all() ?? this.pageRows()).filter(
      (p) =>
        (!g || p.gateType === g) &&
        (!q || [p.number, p.container, p.size, p.cargoStatus, p.cycleType, p.gateType, words(p.gateType), p.status, words(p.status), p.containerType, p.movementCategory, p.specialHandling, p.partnerCode, p.sender, p.receiver, fmt(p.createdAt)]
          .some((v) => v.toLowerCase().includes(q))),
    );
  });
  readonly rows = computed(() => (this.all() ? this.matching().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()) : this.matching()));
  private readonly filtering = computed(() => !!this.q().trim() || !!this.gateType());
  /** The API's count (or the matching count while searching / filtering); without one, seen so far plus one page while full. */
  readonly totalItems = computed(() =>
    this.all() || this.filtering()
      ? this.matching().length
      : (this.apiTotal() ?? (this.page() - 1) * this.pageSize() + this.rows().length + (this.rows().length === this.pageSize() ? this.pageSize() : 0)),
  );
  readonly loading = signal(false);
  readonly error = signal('');
  private readonly tick = signal(0);
  private sub?: Subscription;

  constructor() {
    effect(() => {
      const page = this.page();
      const size = this.pageSize();
      this.tick();
      untracked(() => {
        if (this.all()) return; // the whole list is here already: the page is cut from it
        this.sub?.unsubscribe();
        this.loading.set(true);
        this.error.set('');
        this.sub = this.api.getGatePasses(page, size).subscribe({
          next: (r) => {
            const list = r.items.map(mapGatePass);
            if (list.length > size) this.all.set(list);
            else { this.pageRows.set(list); this.apiTotal.set(r.total); }
            this.loading.set(false);
          },
          error: () => { this.pageRows.set([]); this.loading.set(false); this.error.set('Gate passes could not be loaded.'); },
        });
      });
    });
    inject(DestroyRef).onDestroy(() => this.sub?.unsubscribe());
  }

  setPageSize(n: number): void {
    this.pageSize.set(n);
    this.page.set(1);
  }
  reload(): void {
    this.all.set(null);
    this.tick.update((n) => n + 1);
  }
}
