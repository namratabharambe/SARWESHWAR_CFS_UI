import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { downloadCsv, kpiSection } from 'shared/components/rp/rp-export';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';
import { InventoryService } from 'shared/services/inventory.service';
import { InventoryDwellService } from '../inventory-dwell.service';
import { DWELL_BUCKETS } from 'shared/utils/dwell-tiers';
import { EMPTY_ADVANCED, locationCode, statusOf } from 'shared/types/inventory/inventory-view';

const DAY_MS = 86_400_000;
const TIER_ICONS = ['schedule', 'warning_amber', 'hourglass_top', 'event_busy', 'crisis_alert'] as const;
const TIER_TONES = ['green', 'green', 'amber', 'orange', 'red'] as const;

/** The shared dwell tiers (also used by the Inventory Dwell Time card). */
const TIERS = DWELL_BUCKETS;

const n = (v: number): string => v.toLocaleString('en-US');

/**
 * Screen 07: Dwell Monitoring & Aging Analysis. Counts, aging list and heatmap come from the gate visits (the same dwell
 * data as the Inventory Dwell Time card); the change arrows compare with the yard a week ago. Block, location and status
 * are looked up in the container list when the container is there, otherwise shown as unassigned.
 */
@Component({
  selector: 'app-dwell-monitoring',
  standalone: true,
  imports: [RouterLink, RpPageComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Dwell Monitoring & Aging Analysis" [heading]="true" [exportable]="true" (exported)="export()">
      <rp-kpis [items]="kpis()" />

      <section class="rp-grid" style="--cols: 3">
        <div class="rp-card rp-span-2">
          <div class="rp-card-head"><h3 class="rp-card-title">Dwell Time Heatmap (Containers Count)</h3><span class="rp-demo" title="Counts are real; the yard block is not recorded by the gate yet">Block: Demo</span></div>
          <div class="grid gap-1" style="grid-template-columns: 84px repeat(5, minmax(0, 1fr))">
            @for (row of heatmap(); track row.block) {
              <span class="self-center text-xs font-bold">{{ row.block }}{{ row.block === 'Unassigned' ? '' : ' Block' }}</span>
              @for (cell of row.cells; track $index) {
                <span class="flex h-11 items-center justify-center rounded-md text-xs font-black text-white" [style.background]="cell.color" [style.opacity]="cell.opacity" [title]="cell.count + ' containers'">{{ cell.count }}</span>
              }
            }
            <span></span>
            @for (t of tiers; track t.label) {<span class="text-center text-[10px] font-semibold" style="color: var(--rp-muted)">{{ t.label }} Days</span>}
          </div>
          <div class="rp-legend mt-3">@for (t of tiers; track t.label) {<span><i [style.background]="t.color"></i>{{ t.label }}</span>}</div>
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Top Aging Containers (> 14 Days)</h3><button type="button" class="text-xs font-bold" style="color: var(--rp-accent)" (click)="viewAll()">View All</button></div>
          <table class="rp-table">
            <thead><tr><th>Container No.</th><th class="num">Dwell</th><th>Yard Location <span class="rp-demo">Demo</span></th><th>Status</th></tr></thead>
            <tbody>
              @for (c of aging(); track c.containerNo) {
                <tr>
                  <td><a [routerLink]="['/inventory/container', c.containerNo]">{{ c.containerNo }}</a></td>
                  <td class="num">{{ c.days }}</td><td>{{ c.location }}</td>
                  <td><span [class]="'rp-pill ' + (c.hold ? 'red' : 'green')">{{ c.status }}</span></td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="ctr">No containers older than 14 days.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </rp-page>
  `,
})
export class DwellMonitoringComponent {
  public readonly inventory = inject(InventoryService);
  private readonly router = inject(Router);

  constructor() {
    this.inventory.ensureAll();
    this.dwell.ensureVisits();
  }

  public readonly tiers = TIERS;
  private readonly dwell = inject(InventoryDwellService);

  /** Containers in the yard now and a week ago, each with whole days since Gate In. */
  private readonly yard = computed(() => this.dwell.yardAt(Date.now()));
  private readonly yardBefore = computed(() => this.dwell.yardAt(Date.now() - 7 * DAY_MS));
  private readonly tally = (list: { days: number }[], min: number, max: number): number => list.filter((c) => c.days >= min && c.days <= max).length;

  /** Block, location and status of a container, when the container list has it. */
  private readonly known = computed(() => new Map(this.inventory.containers().map((c) => [c.containerNo.replace(/\s+/g, '').toUpperCase(), c])));

  /** "↑ 12%" against a week ago; nothing to compare when the yard was empty then. */
  private delta(now: number, before: number): string {
    if (!before) return now ? 'New' : '0%';
    const p = Math.round(((now - before) / before) * 100);
    return `${p > 0 ? '↑' : p < 0 ? '↓' : ''} ${Math.abs(p)}%`.trim();
  }

  public readonly kpis = computed<RpKpiData[]>(() => {
    const api = this.dwell.apiTiers();
    const ready = this.dwell.ready() || !!api;
    const v = (x: number) => (ready ? n(x) : '—');
    const total = api?.total ?? this.dwell.totalAt(Date.now());
    return [
      { label: 'Total Containers', value: v(total), icon: 'inventory_2', tone: 'blue', delta: api ? '' : ready ? this.delta(total, this.dwell.totalAt(Date.now() - 7 * DAY_MS)) : '', deltaTone: 'flat' },
      ...TIERS.map((t, i) => {
        const now = api ? api.counts[i] : this.tally(this.yard(), t.min, t.max);
        const before = this.tally(this.yardBefore(), t.min, t.max);
        return {
          label: `${t.label} Days`, value: v(now), icon: TIER_ICONS[i], tone: TIER_TONES[i], delta: api ? '' : ready ? this.delta(now, before) : '',
          deltaTone: i < 2 ? 'flat' : now > before ? 'bad' : 'good',
        } satisfies RpKpiData;
      }),
    ];
  });

  /** Yard blocks (up to eight; containers not in the container list are "Unassigned") by dwell tier; cell shade follows the count. */
  public readonly heatmap = computed(() => {
    const api = this.dwell.apiHeatmap();
    if (api) {
      const top = Math.max(1, ...api.flatMap((r) => r.counts));
      return api.slice(0, 8).map((r) => ({ block: r.name || 'Unassigned', cells: TIERS.map((t, k) => ({ count: r.counts[k], color: t.color, opacity: 0.35 + 0.65 * (r.counts[k] / top) })) }));
    }
    const known = this.known();
    const list = this.yard().map((c) => ({ days: c.days, block: known.get(c.containerNo)?.block || 'Unassigned' }));
    const blocks = [...new Set(list.map((c) => c.block))].sort().slice(0, 8);
    const counts = blocks.map((b) => TIERS.map((t) => list.filter((c) => c.block === b && c.days >= t.min && c.days <= t.max).length));
    const top = Math.max(1, ...counts.flat());
    return blocks.map((block, i) => ({ block, cells: TIERS.map((t, k) => ({ count: counts[i][k], color: t.color, opacity: 0.35 + 0.65 * (counts[i][k] / top) })) }));
  });

  public readonly aging = computed(() => {
    const api = this.dwell.apiAging();
    return api ? api.slice(0, 5).map((c) => ({ ...c, hold: '' })) : this.agingFromVisits();
  });

  private readonly agingFromVisits = computed(() =>
    [...this.yard()]
      .filter((c) => c.days > 14)
      .sort((a, b) => b.days - a.days)
      .slice(0, 5)
      .map((c) => {
        const k = this.known().get(c.containerNo);
        return { containerNo: c.containerNo, days: c.days, location: k ? locationCode(k) : '—', hold: k?.holds ?? '', status: k ? k.holds || statusOf(k) : 'In Yard' };
      }),
  );

  public viewAll(): void {
    this.inventory.setAdvanced({ ...EMPTY_ADVANCED, dwellMin: '15' });
    void this.router.navigate(['/inventory']);
  }

  public export(): void {
    downloadCsv('dwell-monitoring', 'Dwell Monitoring & Aging Analysis', 'Current yard', [
      kpiSection(this.kpis()),
      { title: 'Dwell Time Heatmap (containers per block and tier)', head: ['Block', ...TIERS.map((t) => `${t.label} Days`)], rows: this.heatmap().map((r) => [r.block, ...r.cells.map((c) => c.count)]) },
      { title: 'Top Aging Containers (> 14 Days)', head: ['Container No.', 'Dwell Days', 'Yard Location', 'Status'], rows: this.aging().map((c) => [c.containerNo, c.days, c.location, c.status]) },
    ]);
  }
}
