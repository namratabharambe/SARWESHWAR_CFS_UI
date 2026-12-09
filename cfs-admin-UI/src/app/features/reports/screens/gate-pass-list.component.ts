import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Subscription, catchError, map, of } from 'rxjs';
import { GateEventService } from 'shared/services/gate-event.service';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { RpExportFormat, RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RpSection, downloadCsv, downloadExcel } from 'shared/components/rp/rp-export';
import { GatePass, mapGatePass } from '../../gate-events/gate-passes/gate-passes.component';

const fmt = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '');
};
/** GATE_OUT -> Gate Out, GATEPASS_CREATED -> Gatepass Created. */
const words = (v: string) => (v ? v.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—');
const HEADERS = ['Gate Pass No.', 'Container No.', 'Size', 'Cargo Status', 'Cycle', 'Gate Type', 'Status', 'Container Type', 'Movement Category', 'Special Handling', 'Partner Code', 'Sender', 'Receiver', 'Created', 'Updated'];
/** One row as the table and the export show it. */
const cells = (p: GatePass): string[] => [
  p.number || '—', p.container || '—', p.size ? `${p.size} ft` : '—', words(p.cargoStatus), words(p.cycleType), words(p.gateType), words(p.status),
  p.containerType || '—', p.movementCategory || '—', p.specialHandling || '—', p.partnerCode || '—', p.sender || '—', p.receiver || '—', fmt(p.createdAt), fmt(p.updatedAt),
];

/**
 * Gate & Appointments > Gate Pass List: the gate passes of Gate Events' Gate Pass tab (GET /gate-passes, same columns),
 * newest first, with search, the Gate Type filter and CSV / Excel export of the rows that match.
 */
@Component({
  selector: 'app-report-gate-pass-list',
  standalone: true,
  imports: [RpPageComponent, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      .gp-table th, .gp-table td { border: 1px solid #e2e8f0; }
      :host-context(.dark) .gp-table th, :host-context(.dark) .gp-table td { border-color: #334155; }
    `,
  ],
  template: `
    <rp-page title="Gate Pass List" [exportable]="true" [exportFormats]="true" (exported)="export('csv')" (exportedFormat)="export($event)">
      <ng-container filters>
        <div class="relative flex min-w-[240px] items-center">
          <span class="material-icons-outlined pointer-events-none absolute left-3 text-base text-slate-400">search</span>
          <input type="text" class="rp-input" style="padding-left: 2.1rem" data-gp-search [value]="q()" (input)="setQuery($any($event.target).value)"
            placeholder="Search gate pass, container, status..." aria-label="Search gate passes" />
        </div>
        <select class="rp-select" aria-label="Gate type" data-gp-gate-type [value]="gateType()" (change)="setGateType($any($event.target).value)">
          <option value="">All Gate Types</option><option value="GATE_IN">Gate In</option><option value="GATE_OUT">Gate Out</option>
        </select>
        @if (q() || gateType()) {
          <button type="button" class="rp-btn" data-gp-clear (click)="setQuery(''); setGateType('')">✕ Clear</button>
        }
        <button type="button" class="rp-btn" (click)="reload()" title="Refresh"><span class="material-icons text-base" [class.animate-spin]="loading()">refresh</span> Refresh</button>
      </ng-container>

      <section class="rp-card" style="padding: 0; overflow: hidden">
        <div class="rp-card-head" style="padding: 12px 16px 0">
          <h3 class="rp-card-title">Gate Passes</h3>
          <span class="text-xs" style="color: var(--rp-muted)" data-gp-count>{{ matching().length }} of {{ (all() ?? []).length }}</span>
        </div>
        @if (error()) {<p class="px-4 py-3 text-sm font-semibold text-red-600" data-gp-error>{{ error() }}</p>}
        <div class="overflow-x-auto">
          <table class="gp-table w-full text-left text-[13px] text-slate-800 dark:text-slate-200">
            <thead class="bg-slate-100 text-[13px] font-bold text-[#0f2851] dark:bg-slate-800/60 dark:text-slate-100">
              <tr>@for (h of headers; track h) {<th class="whitespace-nowrap px-3 py-3">{{ h }}</th>}</tr>
            </thead>
            <tbody>
              @for (p of rows(); track p.id || $index; let i = $index) {
                <tr data-gp-row [class]="i % 2 ? 'bg-slate-50 dark:bg-slate-800/30' : ''">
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
                <tr><td [attr.colspan]="headers.length" class="py-12 text-center text-slate-500" data-gp-empty>
                  {{ loading() ? 'Loading gate passes…' : q() || gateType() ? 'No gate passes match the search / filter.' : 'No gate passes.' }}
                </td></tr>
              }
            </tbody>
          </table>
        </div>
        <app-pagination [totalItems]="matching().length" [currentPage]="page()" [pageSize]="pageSize()" [pageSizeOptions]="[10, 30, 50, 100]"
          itemLabel="gate passes" (pageChange)="page.set($event)" (pageSizeChange)="setPageSize($event)" />
      </section>
    </rp-page>
  `,
})
export class GatePassListComponent {
  private readonly api = inject(GateEventService);
  public readonly fmt = fmt;
  public readonly words = words;
  public readonly headers = HEADERS;

  /** Every gate pass (null while loading). GET /gate-passes has no search or filter, so all pages are loaded once. */
  public readonly all = signal<GatePass[] | null>(null);
  public readonly loading = signal(false);
  public readonly error = signal('');
  public readonly q = signal('');
  public readonly gateType = signal<'' | 'GATE_IN' | 'GATE_OUT'>('');
  public readonly page = signal(1);
  public readonly pageSize = signal(30);
  private sub?: Subscription;

  /** Passes matching the search (any column, as on Gate Events) and Gate Type, newest first. */
  public readonly matching = computed(() => {
    const q = this.q().trim().toLowerCase();
    const g = this.gateType();
    return (this.all() ?? [])
      .filter((p) => (!g || p.gateType === g) && (!q || [p.number, p.container, p.size, p.cargoStatus, p.cycleType, p.gateType, p.status, p.containerType, p.movementCategory, p.specialHandling, p.partnerCode, p.sender, p.receiver, ...cells(p)].some((v) => (v ?? '').toLowerCase().includes(q))))
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  });
  public readonly rows = computed(() => this.matching().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  constructor() {
    this.reload();
    inject(DestroyRef).onDestroy(() => this.sub?.unsubscribe());
  }

  public setQuery(v: string): void {
    this.q.set(v);
    this.page.set(1);
  }
  public setGateType(v: string): void {
    this.gateType.set(v === 'GATE_IN' || v === 'GATE_OUT' ? v : '');
    this.page.set(1);
  }
  public setPageSize(n: number): void {
    this.pageSize.set(n);
    this.page.set(1);
  }

  public reload(): void {
    this.sub?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.sub = this.api
      .getAllGatePasses()
      .pipe(
        map((items) => items.map(mapGatePass)),
        catchError((e) => {
          // The server's answer, so the cause can be told apart (401 sign-in, 403 access, 400 request, 5xx server).
          const status = e?.status ? ` (HTTP ${e.status}${e.statusText ? ' ' + e.statusText : ''})` : '';
          this.error.set(`Gate passes could not be loaded${status}.`);
          return of([] as GatePass[]);
        }),
      )
      .subscribe((list) => {
        this.all.set(list);
        this.loading.set(false);
      });
  }

  /** Every pass matching the search / filter (all pages), as the table shows them. */
  public export(format: RpExportFormat): void {
    // /gate-passes has no dates: the export's period line says so, with the search / filter applied.
    const filters = ['All dates', this.q().trim() && `search "${this.q().trim()}"`, this.gateType() && words(this.gateType())].filter(Boolean).join(' · ');
    const sections: RpSection[] = [{ title: `Gate Passes (${this.matching().length})`, head: HEADERS, rows: this.matching().map(cells) }];
    (format === 'excel' ? downloadExcel : downloadCsv)('gate-pass-list', 'Gate Pass List', filters, sections);
  }
}
