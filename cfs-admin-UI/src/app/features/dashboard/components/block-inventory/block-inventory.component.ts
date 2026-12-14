import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { TranslatePipe } from 'shared/pipes';

const BLOCKS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
/** Sample values per block: [20 ft, 40 ft, 45 ft containers, empty slots]. */
const DEMO: [number, number, number, number][] = [[42, 28, 12, 82], [36, 51, 8, 60], [58, 34, 15, 45], [24, 40, 6, 70], [47, 19, 10, 30], [31, 26, 4, 55], [18, 33, 9, 90], [27, 12, 3, 64], [14, 9, 5, 20]];
const LINE = '#f59e0b';

/** Block wise inventory: 20 ft / 40 ft bars per yard block, with an optional empty-slots line (sample data for now). */
@Component({
  selector: 'app-block-inventory',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      .sw { position: relative; width: 32px; height: 18px; flex-shrink: 0; border: 0; border-radius: 999px; background: #cbd5e1; cursor: pointer; transition: background 0.15s; }
      .sw::after { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: transform 0.15s; }
      .sw.on { background: #f59e0b; }
      .sw.on::after { transform: translateX(14px); }
    `,
  ],
  template: `
    <div class="dashboard-card flex h-full flex-col p-4">
      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          <h3 class="card-title truncate">{{ 'DASHBOARD.BLOCK_INVENTORY' | translate }}</h3>
          <span class="demo-tag" [title]="'DASHBOARD.DEMO_BLOCK_TITLE' | translate">{{ 'DASHBOARD.DEMO' | translate }}</span>
        </div>
        <div class="flex items-center gap-3">
          <label class="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-[#5a758d]">
            <button type="button" class="sw" [class.on]="showEmpty()" role="switch" [attr.aria-checked]="showEmpty()" [attr.aria-label]="'DASHBOARD.SHOW_EMPTY_SLOTS_ARIA' | translate" (click)="showEmpty.set(!showEmpty())"></button>
            {{ 'DASHBOARD.EMPTY_SLOTS' | translate }}
          </label>
        </div>
      </div>
      <div class="mb-1 flex items-center justify-center gap-4 text-[11px] font-semibold text-[#5a758d]">
        <span class="inline-flex items-center gap-1.5"><i class="h-2.5 w-2.5 rounded-sm bg-[#0d477e]"></i>{{ 'DASHBOARD.SIZE_20_FT' | translate }}</span>
        <span class="inline-flex items-center gap-1.5"><i class="h-2.5 w-2.5 rounded-sm bg-[#43bfc3]"></i>{{ 'DASHBOARD.SIZE_40_FT' | translate }}</span>
        <span class="inline-flex items-center gap-1.5"><i class="h-2.5 w-2.5 rounded-sm bg-[#7c6fd6]"></i>{{ 'DASHBOARD.SIZE_45_FT' | translate }}</span>
        @if (showEmpty()) {<span class="inline-flex items-center gap-1.5"><i class="h-0.5 w-4 rounded-sm" [style.background]="line"></i>{{ 'DASHBOARD.EMPTY_SLOTS' | translate }}</span>}
      </div>
      <div class="relative my-auto w-full">
        <svg class="h-auto max-h-[260px] w-full" viewBox="0 0 560 195" role="img" [attr.aria-label]="'DASHBOARD.BLOCK_CHART_ARIA' | translate">
          @for (t of ticks(); track t) {
            <line x1="40" x2="550" [attr.y1]="y(t)" [attr.y2]="y(t)" stroke="#e0eaf2" />
            <text x="34" [attr.y]="y(t) + 3" text-anchor="end" font-size="9" fill="#5a758d">{{ t }}</text>
          }
          @for (b of bars(); track b.block; let i = $index) {
            <g>
              <rect [attr.x]="x(i)" y="10" width="46" height="160" [attr.fill]="hover() === i ? 'rgba(0,105,188,0.06)' : 'transparent'" (mouseenter)="hover.set(i)" (mouseleave)="hover.set(-1)" />
              <rect class="pointer-events-none" [attr.x]="x(i) + 3" [attr.y]="y(b.s20)" width="12" [attr.height]="170 - y(b.s20)" rx="2" fill="#0d477e" />
              <rect class="pointer-events-none" [attr.x]="x(i) + 17" [attr.y]="y(b.s40)" width="12" [attr.height]="170 - y(b.s40)" rx="2" fill="#43bfc3" />
              <rect class="pointer-events-none" [attr.x]="x(i) + 31" [attr.y]="y(b.s45)" width="12" [attr.height]="170 - y(b.s45)" rx="2" fill="#7c6fd6" />
              <text [attr.x]="x(i) + 23" y="186" text-anchor="middle" font-size="10" font-weight="600" fill="#3d5670">{{ b.block }}</text>
            </g>
          }
          @if (showEmpty()) {
            <polyline class="pointer-events-none" [attr.points]="linePoints()" fill="none" [attr.stroke]="line" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
            @for (b of bars(); track b.block; let i = $index) {
              <circle class="pointer-events-none" [attr.cx]="x(i) + 23" [attr.cy]="y(b.empty)" [attr.r]="hover() === i ? 4.5 : 3" fill="#fff" [attr.stroke]="line" stroke-width="2" />
            }
          }
        </svg>
        @if (hovered(); as h) {
          <div class="chart-tip" [style.left.%]="(x(h.i) + 23) / 5.6" style="top: 0; transform: translate(-50%, -20%)">
            <b>{{ 'DASHBOARD.BLOCK_PREFIX' | translate }} {{ h.block }}</b>
            <span><i style="background: #0d477e"></i>{{ 'DASHBOARD.SIZE_20_FT' | translate }} <b>{{ h.s20 }}</b></span>
            <span><i style="background: #43bfc3"></i>{{ 'DASHBOARD.SIZE_40_FT' | translate }} <b>{{ h.s40 }}</b></span>
            <span><i style="background: #7c6fd6"></i>{{ 'DASHBOARD.SIZE_45_FT' | translate }} <b>{{ h.s45 }}</b></span>
            @if (showEmpty()) {<span><i [style.background]="line"></i>{{ 'DASHBOARD.EMPTY_SLOTS' | translate }} <b>{{ h.empty }}</b></span>}
          </div>
        }
      </div>
    </div>
  `,
})
export class BlockInventoryComponent {
  readonly line = LINE;
  /** Corner switch: show or hide the empty-slots line. */
  readonly showEmpty = signal(true);
  readonly hover = signal(-1);
  readonly hovered = computed(() => (this.hover() < 0 ? null : { ...this.bars()[this.hover()], i: this.hover() }));
  readonly bars = computed(() => BLOCKS.map((block, i) => ({ block, s20: DEMO[i][0], s40: DEMO[i][1], s45: DEMO[i][2], empty: DEMO[i][3] })));
  /** Axis top: covers the bars, and the line too while it is shown. */
  private readonly max = computed(() => {
    const m = Math.max(1, ...this.bars().flatMap((b) => [b.s20, b.s40, b.s45, this.showEmpty() ? b.empty : 0]));
    const step = Math.pow(10, Math.floor(Math.log10(m)));
    return Math.ceil(m / step) * step;
  });
  readonly ticks = computed(() => [0, 1, 2, 3, 4].map((i) => Math.round((this.max() / 4) * i)));
  readonly linePoints = computed(() => this.bars().map((b, i) => `${this.x(i) + 23},${this.y(b.empty)}`).join(' '));
  y = (v: number) => 170 - (v / this.max()) * 150;
  x = (i: number) => 44 + i * 56.5;
}
