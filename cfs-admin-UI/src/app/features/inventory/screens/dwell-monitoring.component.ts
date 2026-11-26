import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription, catchError, last, of } from 'rxjs';
import { RouterLink } from '@angular/router';
import { InventoryApiService, pick, realValue, rowsOf } from 'shared/services/inventory-api.service';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { downloadCsv } from 'shared/components/rp/rp-export';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';
import { InventoryDwellService } from '../inventory-dwell.service';
import { DWELL_BUCKETS } from 'shared/utils/dwell-tiers';

const TIER_ICONS = ['schedule', 'warning_amber', 'hourglass_top', 'event_busy', 'crisis_alert'] as const;
const TIER_TONES = ['green', 'green', 'amber', 'orange', 'red'] as const;

/** The shared dwell tiers (also used by the Inventory Dwell Time card). */
const TIERS = DWELL_BUCKETS;

const n = (v: number): string => v.toLocaleString('en-US');

/** GET /inventory/containers rows -> the Containers In Yard list (gated-out stays left out). */
/** A container is overstaying once it has been in the yard more than this many days (same rule as the Inventory list). */
const OVERSTAY_DAYS = 7;

const inYardRows = (rows: any[]) =>
  rows
    .filter((x: any) => !x.gateOutAt && !/gate.?out/i.test(String(x.yardStatus ?? ''))) // in the yard only
    .map((x: any) => ({
      no: String(x.containerNo ?? x.containerNumber ?? ''),
      iso: realValue(x.isoCode),
      days: Number(x.daysInYard ?? x.dwellDays ?? 0) || 0,
      size: realValue(x.sizeType),
      status: realValue(x.yardStatus) || realValue(x.status),
      gateIn: String(x.gateInAt ?? ''),
    }));

/**
 * Screen 07: Dwell Monitoring & Aging Analysis: containers per dwell tier (GET /inventory/dwell/summary, else the gate
 * visits); the change arrows compare with the yard a week ago.
 */
@Component({
  selector: 'app-dwell-monitoring',
  standalone: true,
  imports: [RpPageComponent, RouterLink, PaginationComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`.dwell-list th, .dwell-list td { text-align: center !important; }`],
  template: `
    <rp-page title="Dwell Monitoring & Aging Analysis" [heading]="true" [exportable]="true" (exported)="export()">
      <rp-kpis [items]="kpis()" />

      <!-- Containers in the yard (GET /inventory/containers, gated-out stays hidden), 10 per page -->
      <section class="rp-card mt-4 !p-0 overflow-hidden">
        <div class="rp-card-head flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
          <h3 class="rp-card-title">Containers In Yard</h3>
          <div class="flex flex-wrap items-center gap-2">
            <!-- Search: container no. (sent to the API as search) -->
            <div class="relative flex w-64 items-center">
              <span class="material-icons-outlined pointer-events-none absolute left-3 text-base text-slate-400">search</span>
              <input type="text" [value]="q()" (input)="onSearch($any($event.target).value)" placeholder="Search container no..." aria-label="Search containers"
                class="h-9 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-8 text-xs font-medium text-slate-800 outline-none focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" />
              @if (q()) {<button type="button" class="absolute right-2.5 cursor-pointer text-xs text-slate-400 hover:text-slate-600" (click)="onSearch('')" aria-label="Clear search">✕</button>}
            </div>
            <!-- Filter: Dwell (Days): applied to the days in yard of the whole list -->
            <label class="flex items-center gap-1.5 text-xs font-bold" style="color: var(--rp-muted)">Dwell (Days)
              <select class="h-9 cursor-pointer rounded-xl border px-3 text-xs font-semibold outline-none" [value]="dwellRange()" (change)="setDwell($any($event.target).value)"
                [class]="dwellRange() ? 'border-brand bg-brand/10 text-brand' : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'">
                <option value="">All</option>
                @for (t of tiers; track t.label) {<option [value]="t.label">{{ t.label }} days</option>}
              </select>
            </label>
            <!-- Filter: Status = In Yard (every container in the list) / Overstay (in the yard more than 7 days) -->
            <label class="flex items-center gap-1.5 text-xs font-bold" style="color: var(--rp-muted)">Status
              <select class="h-9 cursor-pointer rounded-xl border px-3 text-xs font-semibold outline-none" [value]="status()" (change)="setStatus($any($event.target).value)"
                [class]="status() ? 'border-brand bg-brand/10 text-brand' : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'">
                <option value="">All</option><option value="In Yard">In Yard</option><option value="Overstay">Overstay (&gt; 7 days)</option>
              </select>
            </label>
            @if (q() || dwellRange() || status()) {
              <button type="button" (click)="onSearch(''); setDwell(''); setStatus('')" class="flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100">✕ Clear</button>
            }
          </div>
        </div>
        <div class="rp-table-wrap">
          <!-- Every column (header and rows) centred -->
          <table class="rp-table dwell-list">
            <thead><tr><th>Container No.</th><th>ISO Code</th><th>Dwell Time</th><th>Container Size</th><th>Status</th><th>Gate In</th></tr></thead>
            <tbody>
              @for (c of rows(); track c.no + c.gateIn) {
                <tr>
                  <td><a [routerLink]="['/inventory/container', c.no]">{{ c.no }}</a></td>
                  <td>{{ c.iso || '—' }}</td>
                  <td>{{ c.days }} {{ c.days === 1 ? 'day' : 'days' }}</td>
                  <td>{{ c.size ? c.size + ' ft' : '—' }}</td>
                  <td>@if (c.days > overstayDays) {<span class="rp-pill red">Overstay</span>} @else {<span class="rp-pill green">{{ c.status || 'In Yard' }}</span>}</td>
                  <td>{{ fmt(c.gateIn) }}</td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="ctr">{{ listLoading() ? 'Loading containers…' : listError() || (q() || dwellRange() || status() ? 'No containers match the search / filter.' : 'No containers in the yard.') }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        <app-pagination [totalItems]="total()" [currentPage]="page()" [pageSize]="pageSize()" [pageSizeOptions]="[10, 30, 50, 100]"
          itemLabel="containers" (pageChange)="page.set($event)" (pageSizeChange)="pageSize.set($event); page.set(1)" />
      </section>
    </rp-page>
  `,
})
export class DwellMonitoringComponent {
  private readonly dwell = inject(InventoryDwellService);
  private readonly api = inject(InventoryApiService);

  // ---- Containers In Yard list: GET /inventory/containers?page=&pageSize= (+ search); with a Dwell / Overstay filter every page, filtered here.
  public readonly page = signal(1);
  public readonly pageSize = signal(10);
  /** Search text (container no.) and the Dwell (Days) range ('' = all); both go to the API. */
  public readonly q = signal('');
  private readonly query = signal(''); // q, debounced
  public readonly dwellRange = signal('');
  public readonly tiers = TIERS;
  private searchTimer?: ReturnType<typeof setTimeout>;
  public onSearch(v: string): void {
    this.q.set(v);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => { this.query.set(v.trim()); this.page.set(1); }, v ? 300 : 0);
  }
  /** Status filter: '' = all, 'In Yard', 'Overstay' (in the yard more than OVERSTAY_DAYS). */
  public readonly status = signal<'' | 'In Yard' | 'Overstay'>('');
  public readonly overstayDays = OVERSTAY_DAYS;
  public setStatus(v: string): void {
    this.status.set(v === 'In Yard' || v === 'Overstay' ? v : '');
    this.page.set(1);
  }
  public setDwell(v: string): void {
    this.dwellRange.set(TIERS.some((t) => t.label === v) ? v : '');
    this.page.set(1);
  }
  public readonly rows = signal<{ no: string; iso: string; days: number; size: string; status: string; gateIn: string }[]>([]);
  public readonly total = signal(0);
  public readonly listLoading = signal(false);
  public readonly listError = signal('');
  private listSub?: Subscription;
  public readonly fmt = (iso: string) => {
    const d = new Date(iso);
    return iso && !isNaN(d.getTime()) ? d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '') : '—';
  };

  constructor() {
    effect(() => {
      const page = this.page();
      const pageSize = this.pageSize();
      const search = this.query();
      const filtered = !!this.dwellRange() || this.status() === 'Overstay';
      untracked(() => {
        this.listSub?.unsubscribe();
        this.listLoading.set(true);
        this.listError.set('');
        const fail = () => { this.rows.set([]); this.listLoading.set(false); this.listError.set('Containers could not be loaded.'); };
        if (filtered) {
          // Dwell range / Overstay: the API ignores dwellMin / dwellMax, so every page is loaded (cached for 20 s, so
          // paging does not ask again), filtered by days in yard here, and paged 10 at a time on screen.
          // ponytail: loads the whole inventory while a dwell filter is on; use dwellMin / dwellMax once the API applies them.
          this.listSub = this.api.allContainers(search ? { search } : {}).pipe(last()).subscribe({
            next: (all) => {
              const list = this.applyDays(inYardRows(all));
              this.total.set(list.length);
              this.rows.set(list.slice((page - 1) * pageSize, page * pageSize));
              this.listLoading.set(false);
            },
            error: fail,
          });
          return;
        }
        // ponytail: the API has no working in-yard filter yet (status=inyard and location=In Yard both return nothing), so
        // the page is asked for unfiltered and gated-out stays are hidden here; send the in-yard filter once the backend has one.
        this.listSub = this.api.containers({ page, pageSize, ...(search ? { search } : {}) }).subscribe({
          next: (r) => {
            const items = inYardRows(rowsOf(r));
            this.rows.set(items);
            this.total.set(Number(pick(r, 'total', 'totalCount') ?? items.length) || items.length);
            this.listLoading.set(false);
          },
          error: fail,
        });
      });
    });
    inject(DestroyRef).onDestroy(() => this.listSub?.unsubscribe());
  }

  /**
   * Dwell cards: GET /inventory/dwell/summary (one call). The gate visits are not loaded here any more (that was every
   * visit page, 200 at a time, only for a fallback count and the "vs last week" arrows).
   */
  public readonly kpis = computed<RpKpiData[]>(() => {
    const api = this.dwell.apiTiers();
    const v = (x: number | undefined) => (api && x != null ? n(x) : '—');
    return [
      { label: 'Total Containers', value: v(api?.total), icon: 'inventory_2', tone: 'blue', delta: '', deltaTone: 'flat' },
      ...TIERS.map((t, i) => ({ label: `${t.label} Days`, value: v(api?.counts[i]), icon: TIER_ICONS[i], tone: TIER_TONES[i], delta: '', deltaTone: 'flat' }) satisfies RpKpiData),
    ];
  });

  /** Dwell (Days) range and Status = Overstay, applied to the days in yard here (the API does not filter on dwell). */
  private applyDays<T extends { days: number }>(list: T[]): T[] {
    const tier = TIERS.find((t) => t.label === this.dwellRange());
    return list.filter((c) => (!tier || (c.days >= tier.min && c.days <= tier.max)) && (this.status() !== 'Overstay' || c.days > OVERSTAY_DAYS));
  }

  public readonly exporting = signal(false);
  /**
   * Export: the report header and the KPIs, then the WHOLE Containers In Yard list (every page, with the search and the
   * Dwell filter applied), not only the page on screen.
   */
  public export(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.api
      .allContainers(this.query() ? { search: this.query() } : {})
      .pipe(last(), catchError(() => of([] as any[])))
      .subscribe((all) => {
        const list = this.applyDays(inYardRows(all));
        const filter = [this.status() && this.status(), this.query() && `search "${this.query()}"`, this.dwellRange() && `dwell ${this.dwellRange()} days`].filter(Boolean).join(', ');
        downloadCsv('dwell-monitoring', 'Dwell Monitoring & Aging Analysis', 'Current yard', [
          // KPIs: Metric and Value only (no Change / Data Source columns).
          { title: 'KPIs', head: ['Metric', 'Value'], rows: this.kpis().map((k) => [k.label, k.value]) },
          {
            title: `Containers In Yard (${list.length})${filter ? ' - ' + filter : ''}`,
            head: ['Container No.', 'ISO Code', 'Dwell Time (Days)', 'Container Size', 'Status', 'Gate In'],
            // Gate In as text (="26 Nov 2026 14:22"): Excel would turn a date into a number and show ##### in a narrow column.
            rows: list.map((c) => [c.no, c.iso || '-', c.days, c.size ? c.size + ' ft' : '-', c.status || 'In Yard', c.gateIn ? `="${this.fmt(c.gateIn)}"` : '-']),
          },
        ]);
        this.exporting.set(false);
      });
  }
}
