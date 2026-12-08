import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { InventoryDwellService } from '../../../inventory/inventory-dwell.service';
import { DWELL_BUCKETS } from 'shared/utils/dwell-tiers';

const R = 40;
const C = 2 * Math.PI * R;

/**
 * Dwell Monitoring donut: containers in the yard by dwell tier, from the same data and labels as Inventory > Dwell
 * Monitoring. Rendered without a card of its own: it sits beside the Yard Inventory donut in that card.
 */
@Component({
  selector: 'app-container-aging',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col' },
  template: `
    <div class="mb-2 w-full">
      <h4 class="truncate text-xs font-extrabold text-[#0f2851]">Dwell Monitoring <span class="font-semibold text-[#5a758d]">(Days)</span></h4>
    </div>
    <div class="flex items-center justify-center gap-2.5">
    <div class="relative h-[96px] w-[96px] shrink-0">
      <svg class="h-full w-full -rotate-90" viewBox="0 0 100 100" role="img" aria-label="Containers by days in yard">
        <circle cx="50" cy="50" [attr.r]="r" fill="none" stroke="#e8f0f8" stroke-width="12" />
        @for (s of slices(); track s.label) {
          <circle cx="50" cy="50" [attr.r]="r" fill="none" [attr.stroke]="s.color" [attr.stroke-dasharray]="s.dash" [attr.stroke-dashoffset]="s.offset"
            [attr.stroke-width]="hover() === s.label ? 15 : 12" (mouseenter)="hover.set(s.label)" (mouseleave)="hover.set('')" />
        }
      </svg>
      <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span class="text-base font-black text-[#041d3c]">{{ total() }}</span>
        <span class="text-[9.5px] font-semibold text-[#5a758d]">Containers</span>
      </div>
      @if (hovered(); as h) {
        <div class="chart-tip" style="left: 50%; top: 0; transform: translate(-50%, -105%)">
          <b>{{ h.label }}</b>
          <span><i [style.background]="h.color"></i>Containers <b>{{ h.count }}</b></span>
          <span>Share <b>{{ h.pct }}%</b></span>
        </div>
      }
    </div>
    <ul class="flex min-w-0 flex-col gap-1.5 text-[11.5px] text-[#3d5670]">
      @for (s of slices(); track s.label) {
        <li class="flex cursor-default items-center gap-2" (mouseenter)="hover.set(s.label)" (mouseleave)="hover.set('')">
          <i class="h-2 w-2 shrink-0 rounded-full" [style.background]="s.color"></i>
          <span class="flex-1 whitespace-nowrap pr-2 font-semibold">{{ s.short }}</span>
          <b class="font-extrabold text-[#041d3c]">{{ s.count }}</b>
        </li>
      }
    </ul>
    </div>
  `,
})
export class ContainerAgingComponent {
  private readonly dwell = inject(InventoryDwellService);

  // Counts come from GET /inventory/dwell/summary (one call); every gate visit page is not loaded for this widget.
  readonly r = R;
  readonly hover = signal('');
  readonly hovered = computed(() => this.slices().find((x) => x.label === this.hover()) ?? null);
  private readonly counts = computed(() => {
    const api = this.dwell.apiTiers();
    if (api) return api.counts;
    const yard = this.dwell.yardAt(Date.now());
    return DWELL_BUCKETS.map((t) => yard.filter((c) => c.days >= t.min && c.days <= t.max).length);
  });
  readonly total = computed(() => this.dwell.apiTiers()?.total ?? this.counts().reduce((a, b) => a + b, 0));
  readonly slices = computed(() => {
    const data = this.counts();
    const sum = data.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    const names = this.dwell.apiTiers()?.tiers;
    return DWELL_BUCKETS.map((t, i) => {
      const len = (data[i] / sum) * C;
      const short = names?.[i]?.label ?? t.label; // the server's tier name (e.g. 8-15) when it sends one
      const s = { label: `${short} Days`, short, color: t.color, count: data[i], pct: Math.round((data[i] / sum) * 100), dash: `${len} ${C - len}`, offset: -acc };
      acc += len;
      return s;
    });
  });
}
