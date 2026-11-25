import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';
import { InventoryApiService, rowsOf, toInventoryItem } from 'shared/services/inventory-api.service';
import { ContainerInventoryItem } from 'shared/types/inventory/inventory.interface';
import { sizeOf } from 'shared/types/inventory/inventory-view';

const DEMO: [string, number, number, number][] = [
  ['MAERSK', 88, 156, 22], ['MSC', 42, 96, 14], ['CMA CGM', 24, 112, 9], ['ONE', 51, 30, 6], ['COSCO', 38, 56, 11], ['APL', 18, 44, 4], ['HMM', 105, 136, 18], ['Evergreen', 12, 28, 3],
];
const MAX_LINES = 8;

/** Shipping Line wise Inventory: 20, 40 and 45 ft containers per shipping line (live inventory; sample bars while it is empty). */
@Component({
  selector: 'app-shipping-line-inventory',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dashboard-card flex h-full flex-col p-4">
      <div class="mb-2 flex items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          <h3 class="card-title truncate">Shipping Line wise Inventory</h3>
          @if (isDemo()) {<span class="demo-tag" title="Sample values: no containers loaded yet">Demo</span>}
        </div>
        <a routerLink="/inventory" class="card-link">View All</a>
      </div>
      <div class="mb-1 flex items-center justify-center gap-4 text-[11px] font-semibold text-[#5a758d]">
        <span class="inline-flex items-center gap-1.5"><i class="h-2.5 w-2.5 rounded-sm bg-[#0d477e]"></i>20 ft</span>
        <span class="inline-flex items-center gap-1.5"><i class="h-2.5 w-2.5 rounded-sm bg-[#43bfc3]"></i>40 ft</span>
        <span class="inline-flex items-center gap-1.5"><i class="h-2.5 w-2.5 rounded-sm bg-[#7c6fd6]"></i>45 ft</span>
      </div>
      <div class="relative my-auto w-full">
        <svg class="h-auto max-h-[260px] w-full" viewBox="0 0 560 195" role="img" aria-label="20, 40 and 45 ft containers per shipping line">
          @for (t of ticks(); track t) {
            <line x1="40" x2="550" [attr.y1]="y(t)" [attr.y2]="y(t)" stroke="#e0eaf2" />
            <text x="34" [attr.y]="y(t) + 3" text-anchor="end" font-size="9" fill="#5a758d">{{ t }}</text>
          }
          @for (b of bars(); track b.line; let i = $index) {
            <g>
              <rect [attr.x]="x(i)" y="10" [attr.width]="slot() - 6" height="160" [attr.fill]="hover() === i ? 'rgba(0,105,188,0.06)' : 'transparent'" (mouseenter)="hover.set(i)" (mouseleave)="hover.set(-1)" />
              <rect class="pointer-events-none" [attr.x]="mid(i) - 20" [attr.y]="y(b.s20)" width="12" [attr.height]="170 - y(b.s20)" rx="2" fill="#0d477e" />
              <rect class="pointer-events-none" [attr.x]="mid(i) - 6" [attr.y]="y(b.s40)" width="12" [attr.height]="170 - y(b.s40)" rx="2" fill="#43bfc3" />
              <rect class="pointer-events-none" [attr.x]="mid(i) + 8" [attr.y]="y(b.s45)" width="12" [attr.height]="170 - y(b.s45)" rx="2" fill="#7c6fd6" />
              <text [attr.x]="mid(i)" y="186" text-anchor="middle" font-size="9" font-weight="600" fill="#3d5670">{{ short(b.line) }}</text>
            </g>
          }
        </svg>
        @if (hovered(); as h) {
          <div class="chart-tip" [style.left.%]="mid(h.i) / 5.6" style="top: 0; transform: translate(-50%, -20%)">
            <b>{{ h.line }}</b>
            <span><i style="background: #0d477e"></i>20 ft <b>{{ h.s20 }}</b></span>
            <span><i style="background: #43bfc3"></i>40 ft <b>{{ h.s40 }}</b></span>
            <span><i style="background: #7c6fd6"></i>45 ft <b>{{ h.s45 }}</b></span>
          </div>
        }
      </div>
    </div>
  `,
})
export class ShippingLineInventoryComponent {
  /**
   * One call, GET /inventory/containers?page=1&pageSize=200 (not every page of the inventory).
   * ponytail: counts the 200 newest records; a per-line count API would make it exact for any yard size.
   */
  private readonly list = toSignal(
    inject(InventoryApiService).containers({ page: 1, pageSize: 200 }).pipe(map((r) => rowsOf(r).map(toInventoryItem)), catchError(() => of([] as ContainerInventoryItem[]))),
    { initialValue: [] as ContainerInventoryItem[] },
  );

  /** Containers still in the yard, counted per shipping line; the busiest lines first. */
  private readonly live = computed(() => {
    const m = new Map<string, [number, number, number]>();
    for (const c of this.list()) {
      const line = (c.line || '').trim();
      if (!line || c.currentLocation === 'Gate Out' || c.lastAction === 'Gated Out') continue;
      const v = m.get(line) ?? [0, 0, 0];
      const size = sizeOf(c);
      v[size === '20' ? 0 : size === '45' ? 2 : 1]++;
      m.set(line, v);
    }
    const sum = (v: number[]) => v[0] + v[1] + v[2];
    return [...m].sort((a, b) => sum(b[1]) - sum(a[1])).slice(0, MAX_LINES).map(([line, v]) => [line, ...v] as [string, number, number, number]);
  });
  readonly isDemo = computed(() => this.live().length === 0);
  readonly bars = computed(() => (this.isDemo() ? DEMO : this.live()).map(([line, s20, s40, s45]) => ({ line, s20, s40, s45 })));
  readonly hover = signal(-1);
  readonly hovered = computed(() => (this.hover() < 0 ? null : { ...this.bars()[this.hover()], i: this.hover() }));
  private readonly max = computed(() => {
    const m = Math.max(1, ...this.bars().flatMap((b) => [b.s20, b.s40, b.s45]));
    const step = Math.pow(10, Math.floor(Math.log10(m)));
    return Math.ceil(m / step) * step;
  });
  readonly ticks = computed(() => [0, 1, 2, 3, 4].map((i) => Math.round((this.max() / 4) * i)));
  readonly slot = computed(() => 506 / Math.max(1, this.bars().length));
  y = (v: number) => 170 - (v / this.max()) * 150;
  x = (i: number) => 44 + i * this.slot();
  mid = (i: number) => this.x(i) + (this.slot() - 6) / 2;
  short = (s: string) => (s.length > 9 ? s.slice(0, 8) + '…' : s);
}
