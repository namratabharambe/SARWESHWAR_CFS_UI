import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { downloadCsv, kpiSection } from 'shared/components/rp/rp-export';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';
import { RP_UI, RpKpiData } from 'shared/components/rp/rp-widgets';
import { InventoryService } from 'shared/services/inventory.service';
import { EMPTY_ADVANCED, locationCode, statusOf } from 'shared/types/inventory/inventory-view';

/** Heat tiers, light to severe (dark green to red). */
const TIERS = [
  { label: '0-3', min: 0, max: 3, color: '#0b7a47' },
  { label: '4-7', min: 4, max: 7, color: '#5fbf7f' },
  { label: '8-14', min: 8, max: 14, color: '#f5b324' },
  { label: '15-30', min: 15, max: 30, color: '#f07a2a' },
  { label: '> 30', min: 31, max: Infinity, color: '#d93025' },
] as const;

const n = (v: number): string => v.toLocaleString('en-US');

/** Screen 07: Dwell Monitoring & Aging Analysis. Counts, heatmap and the aging list are computed from the container list; the deltas are demo. */
@Component({
  selector: 'app-dwell-monitoring',
  standalone: true,
  imports: [RouterLink, RpPageComponent, ...RP_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Dwell Monitoring & Aging Analysis" [exportable]="true" (exported)="export()">
      <rp-kpis [items]="kpis()" />

      <section class="rp-grid" style="--cols: 3">
        <div class="rp-card rp-span-2">
          <div class="rp-card-head"><h3 class="rp-card-title">Dwell Time Heatmap (Containers Count)</h3>@if (inventory.isDemo()) {<span class="rp-demo">Sample data</span>}</div>
          <div class="grid gap-1" style="grid-template-columns: 56px repeat(5, minmax(0, 1fr))">
            @for (row of heatmap(); track row.block) {
              <span class="self-center text-xs font-bold">{{ row.block }} Block</span>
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
            <thead><tr><th>Container No.</th><th class="num">Dwell</th><th>Yard Location</th><th>Status</th></tr></thead>
            <tbody>
              @for (c of aging(); track c.id) {
                <tr>
                  <td><a [routerLink]="['/inventory/container', c.containerNo]">{{ c.containerNo }}</a></td>
                  <td class="num">{{ c.daysInYard }}</td><td>{{ slot(c) }}</td>
                  <td><span [class]="'rp-pill ' + (c.holds ? 'red' : 'green')">{{ c.holds || status(c) }}</span></td>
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

  public readonly tiers = TIERS;
  public readonly slot = locationCode;
  public readonly status = statusOf;

  private readonly yard = computed(() => this.inventory.containers().filter((c) => c.currentLocation !== 'Gate Out' && c.lastAction !== 'Gated Out'));
  private readonly tally = (min: number, max: number): number => this.yard().filter((c) => c.daysInYard >= min && c.daysInYard <= max).length;

  public readonly kpis = computed<RpKpiData[]>(() => [
    { label: 'Total Containers', value: n(this.yard().length), icon: 'inventory_2', tone: 'blue', delta: '↑ 12%', demo: true },
    { label: '0-3 Days', value: n(this.tally(0, 3)), icon: 'schedule', tone: 'green', delta: '↓ 5%', deltaTone: 'flat', demo: true },
    { label: '4-7 Days', value: n(this.tally(4, 7)), icon: 'warning_amber', tone: 'amber', delta: '0%', deltaTone: 'flat', demo: true },
    { label: '8-14 Days', value: n(this.tally(8, 14)), icon: 'hourglass_top', tone: 'orange', delta: '↑ 8%', deltaTone: 'bad', demo: true },
    { label: '> 14 Days', value: n(this.tally(15, Infinity)), icon: 'crisis_alert', tone: 'red', delta: '↑ 25%', deltaTone: 'bad', demo: true },
  ]);

  /** Blocks A-E (whatever blocks exist, first five) by dwell tier; cell shade follows the count. */
  public readonly heatmap = computed(() => {
    const list = this.yard();
    const blocks = [...new Set(list.map((c) => c.block).filter((b): b is string => !!b))].sort().slice(0, 5);
    const counts = blocks.map((b) => TIERS.map((t) => list.filter((c) => c.block === b && c.daysInYard >= t.min && c.daysInYard <= t.max).length));
    const top = Math.max(1, ...counts.flat());
    return blocks.map((block, i) => ({ block, cells: TIERS.map((t, k) => ({ count: counts[i][k], color: t.color, opacity: 0.35 + 0.65 * (counts[i][k] / top) })) }));
  });

  public readonly aging = computed(() => [...this.yard()].filter((c) => c.daysInYard > 14).sort((a, b) => b.daysInYard - a.daysInYard).slice(0, 5));

  public viewAll(): void {
    this.inventory.setAdvanced({ ...EMPTY_ADVANCED, dwellMin: '15' });
    void this.router.navigate(['/inventory']);
  }

  public export(): void {
    downloadCsv('dwell-monitoring', 'Dwell Monitoring & Aging Analysis', 'Current yard', [
      kpiSection(this.kpis()),
      { title: 'Dwell Time Heatmap (containers per block and tier)', head: ['Block', ...TIERS.map((t) => `${t.label} Days`)], rows: this.heatmap().map((r) => [r.block, ...r.cells.map((c) => c.count)]) },
      { title: 'Top Aging Containers (> 14 Days)', head: ['Container No.', 'Dwell Days', 'Yard Location', 'Status'], rows: this.aging().map((c) => [c.containerNo, c.daysInYard, locationCode(c), c.holds || statusOf(c)]) },
    ]);
  }
}
