import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from 'shared/pipes';
import { mergeFortyFootSlots, tierName, tierRowsOf, YardMapService } from '../yard-map.service';

/**
 * The Yard Map's LEVEL / TIER ELEVATION card for the slot a container sits in (task detail > Stack Details).
 * The slot is found by the container number on the map's placed slots, else by `slot` (a slot name).
 */
@Component({
  selector: 'app-tier-elevation',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
      <div class="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
        <span class="flex items-center gap-1.5"><span class="material-icons text-xs">layers</span>{{ 'YARD.LEVEL_TIER_ELEVATION' | translate }}{{ found() ? ' · ' + found()!.name : '' }}</span>
        @if (rows().length) {
          <span class="rounded-md border border-emerald-200 bg-emerald-100 px-1.5 py-0.5 font-mono text-[9.5px] font-black text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">{{ 'YARD.LEVEL_RATIO' | translate:{ level: name(top()), total: name(rows().length - 1) } }}</span>
        }
      </div>
      @if (!found()) {
        <p class="mt-2 text-xs text-slate-500">{{ (yard.eventDrops().length || yard.drops().length || yard.completedDrops().length ? 'YARD.NOT_PLACED_ON_SLOT' : 'YARD.LOADING_YARD') | translate }}</p>
      } @else {
        <div class="mt-2 flex flex-col gap-1.5 font-mono text-xs">
          @for (r of rows(); track r.level) {
            <div class="flex flex-col gap-1 rounded-lg border px-3 py-1.5"
              [class]="has(r) ? 'border-brand bg-brand text-white' : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'">
              <span class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold">{{ 'FILTER.TIER' | translate }} {{ r.name }} ({{ r.label }})</span>
                @if (r.halves.length) {<span class="rounded bg-amber-100 px-1.5 text-[9px] font-black uppercase text-amber-800">{{ 'YARD.SHARED' | translate }}</span>}
                @else if (!r.items.length) {<span class="text-[9.5px] font-bold">{{ 'YARD.EMPTY_LEVEL' | translate }}</span>}
              </span>
              @for (c of r.items; track c.no) {
                <span class="flex items-center gap-2 text-[9.5px] font-bold">{{ c.no }} · {{ c.size }} ft
                  <button type="button" class="ml-auto shrink-0 cursor-pointer rounded p-0.5 leading-none hover:bg-black/10" (click)="open(c.no)" [title]="'COMMON.VIEW_DETAILS' | translate" [attr.aria-label]="'COMMON.VIEW_DETAILS' | translate"><span class="material-icons text-[15px]">visibility</span></button></span>
              }
              @for (h of r.halves; track h.name) {
                <span class="flex items-center gap-2 text-[9.5px] font-bold">{{ h.name }}: {{ h.no }}{{ h.no !== '—' ? ' · 20 ft' : '' }}
                  @if (h.no !== '—') {<button type="button" class="ml-auto shrink-0 cursor-pointer rounded p-0.5 leading-none hover:bg-black/10" (click)="open(h.no)" [title]="'COMMON.VIEW_DETAILS' | translate" [attr.aria-label]="'COMMON.VIEW_DETAILS' | translate"><span class="material-icons text-[15px]">visibility</span></button>}</span>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class TierElevationComponent {
  readonly yard = inject(YardMapService);
  private readonly router = inject(Router);
  /** Container to find on the map. */
  readonly no = input('');
  /** Slot name to fall back to when the container is not on the map (e.g. the task's destination). */
  readonly slot = input('');

  constructor() {
    this.yard.watchLive?.(); // live data: reloads when containers are placed / moved, no Refresh click
    if (this.yard.loadEventDrops) {
      this.yard.loadEventDrops();
    } else {
      this.yard.loadDrops();
    }
  }

  private readonly slots = computed(() => mergeFortyFootSlots(this.yard.placedSlots()));
  readonly found = computed(() => {
    const no = this.no().trim().toUpperCase();
    const slot = this.slot().trim().toLowerCase();
    return this.slots().find((s) => no && s.tiers?.some((t) => t.containerNo === no)) ?? this.slots().find((s) => slot && s.name.toLowerCase() === slot);
  });
  readonly rows = computed(() => tierRowsOf(this.found()));
  readonly top = computed(() => Math.max(0, ...(this.found()?.tiers ?? []).map((t) => t.tier)));
  readonly name = tierName;
  /** Highlights the level holding this task's container. */
  has = (r: { items: { no: string }[]; halves: { no: string }[] }) => [...r.items, ...r.halves].some((c) => c.no === this.no().trim().toUpperCase());
  open(no: string): void {
    void this.router.navigate(['/inventory/container', no]);
  }
}
