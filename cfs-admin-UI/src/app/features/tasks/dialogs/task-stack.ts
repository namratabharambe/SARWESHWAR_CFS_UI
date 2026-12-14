import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { ContainerSearch, Found } from '../container-search';
import { SettingsStore } from '../task-store';
import { tierName, TOP_TIER } from 'app/features/yard-map/yard-map.service';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';

const COLORS = ['#2f9e5a', '#2f6fd6', '#d33b32'];

/**
 * Stack Details: the container's stack drawn as a real stack, levels G (ground), 1, 2, 3 by default. A tier with no container (or none
 * known) is drawn empty. Shown in the Create Task popup, the task detail page and the stacker operator's task screen.
 * Give it a container number (`no`), or an already loaded container (`found`).
 */
@Component({
  selector: 'app-stack-view',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading()) {<p class="py-6 text-center text-sm text-slate-500">{{ 'TASKS.LOADING_STACK' | translate }}</p>}
    @else if (!c()) {<p class="py-6 text-center text-sm text-slate-500">{{ error() || ('TASKS.NO_CONTAINER_SELECTED' | translate) }}</p>}
    @else {
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div class="flex items-stretch justify-center gap-3 rounded-xl bg-slate-100 p-4 dark:bg-slate-900">
          <div class="flex w-16 flex-col gap-1 text-right text-xs font-semibold text-slate-600 dark:text-slate-400">
            @for (r of rows(); track r.tier) {<span class="flex h-16 items-center justify-end rounded bg-slate-300 px-2 dark:bg-slate-700">{{ 'YARD.TIER' | translate }} {{ r.name }}</span>}
          </div>
          <div class="flex w-full max-w-[260px] flex-col gap-1">
            @for (r of rows(); track r.tier) {
              @if (r.no) {
                <div class="relative flex h-16 items-center justify-center rounded-md text-base font-extrabold tracking-wide text-white shadow-md" [style.background]="r.color">
                  {{ r.no }}
                  @if (r.hold) {<span class="absolute -right-2 -top-2 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-red-600 shadow">{{ 'NAV.ALERTS' | translate }}</span>}
                </div>
              } @else {
                <div class="flex h-16 items-center justify-center rounded-md border-2 border-dashed border-slate-300 text-sm font-semibold text-slate-400 dark:border-slate-600">{{ 'YARD.EMPTY' | translate }}</div>
              }
            }
          </div>
        </div>
        <div class="flex flex-col gap-4">
          <section class="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
            <div class="bg-slate-50 px-4 py-2 text-sm font-bold text-[#0f2851] dark:bg-slate-800 dark:text-white">{{ 'TASKS.CONTAINERS_IN_STACK' | translate }}</div>
            @for (r of rows(); track r.tier) {
              <div class="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-2.5 text-sm dark:border-slate-700">
                <b class="text-slate-900 dark:text-white">{{ r.no || ('YARD.EMPTY' | translate) }}</b>
                <span class="rounded bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">{{ 'YARD.TIER' | translate }} {{ r.name }}</span>
                @if (r.no) {<span class="rounded px-2 py-0.5 text-xs font-bold" [class]="r.hold ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'">{{ (r.hold ? 'STATUS.HOLD' : 'COMMON.OK') | translate }}</span>}
                @else {<span class="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500 dark:bg-slate-800">—</span>}
              </div>
            }
          </section>
          <section>
            <h3 class="mb-2 text-sm font-bold text-[#0f2851] dark:text-white">{{ 'TASKS.RECOMMENDED_MOVE_SEQ' | translate }}</h3>
            @for (s of plan(); track $index) {
              <div class="mb-2 flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
                <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" [class]="s.main ? 'bg-blue-600' : 'bg-amber-500'">{{ $index + 1 }}</span>
                <span class="flex-1 text-slate-800 dark:text-slate-200">{{ s.text }}</span>
                <span class="rounded px-2 py-0.5 text-xs font-bold" [class]="s.main ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'">{{ (s.main ? 'TASKS.TARGET' : 'TASKS.REQUIRED') | translate }}</span>
              </div>
            }
          </section>
          @if (planner() || optimize()) {
            <div class="flex flex-wrap justify-end gap-2">
              @if (optimize()) {
                <button type="button" class="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800" (click)="showOptimization.emit()"><span class="material-icons text-lg">visibility</span>{{ 'TASKS.VIEW_OPTIMIZATION' | translate }}</button>
              }
              @if (planner()) {
                <button type="button" class="cursor-pointer rounded-lg bg-amber-400 px-4 py-2 text-sm font-bold text-slate-900 hover:bg-amber-500" (click)="openPlanner()">{{ 'TASKS.OPEN_CASCADING_PLANNER' | translate }}</button>
              }
            </div>
          }
        </div>
      </div>
    }
  `,
})
export class StackViewComponent {
  private readonly search = inject(ContainerSearch);
  private readonly settings = inject(SettingsStore);
  private readonly router = inject(Router);
  private readonly i18n = inject(LocalizationService);

  /** Container number to load (when `found` is not given). */
  readonly no = input('');
  readonly found = input<Found | undefined>(undefined);
  /** Destination of the target move, when known. */
  readonly dest = input('');
  /** Show the "Open Cascading Planner" button (the admin pages; not the operator tablet). */
  readonly planner = input(true);
  /** Show the "View Optimization" button (the Create Task popup). */
  readonly optimize = input(false);
  readonly showOptimization = output<void>();

  private readonly loaded = signal<Found | undefined>(undefined);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly c = computed(() => this.found() ?? this.loaded());

  private readonly loader = effect(() => {
    const no = this.no().trim().toUpperCase();
    if (this.found() || !no) return;
    untracked(() => {
      this.loading.set(true);
      this.error.set('');
      this.search.search(no).subscribe((hits) => {
        const hit = hits.find((h) => h.no === no);
        if (!hit) { this.loading.set(false); this.loaded.set(undefined); this.error.set(this.i18n.translate('TASKS.CONTAINER_NOT_FOUND', { no })); return; }
        this.search.load(hit).subscribe({
          next: (f) => { this.loaded.set(f); this.loading.set(false); },
          error: () => { this.loaded.set(hit); this.loading.set(false); },
        });
      });
    });
  });

  /** Levels top to bottom: the containers above, the container itself, the rest empty. At least G, 1, 2, 3. */
  readonly rows = computed(() => {
    const cn = this.c();
    if (!cn) return [];
    const above = cn.aboveDetail ?? (cn.above ?? []).map((no) => ({ no, hold: undefined as string | undefined }));
    const t = /Tier\s*(G|\d+)/i.exec(cn.detail)?.[1];
    const own = !t ? 1 : /^g$/i.test(t) ? 0 : Number(t); // G = ground (0)
    const top = Math.max(TOP_TIER, own + above.length);
    const at = new Map<number, { no: string; hold?: string }>();
    at.set(own, { no: cn.no, hold: cn.hold });
    above.forEach((b, i) => at.set(own + above.length - i, { no: b.no, hold: b.hold })); // dig-out order: first = top
    return Array.from({ length: top + 1 }, (_, i) => {
      const tier = top - i;
      const o = at.get(tier);
      return { tier, name: tierName(tier), no: o?.no ?? '', hold: o?.hold, color: COLORS[tier % COLORS.length] };
    });
  });

  readonly plan = computed(() => {
    const cn = this.c();
    if (!cn) return [];
    const temp = this.settings.settings().tempArea;
    const dest = this.dest() || cn.suggested?.slot || '…';
    return [
      // Each container above goes to Parking AI's buffer slot for it (cascading plan), else to the temp area.
      ...(cn.aboveDetail ?? (cn.above ?? []).map((no) => ({ no, suggested: undefined }))).map((b) => ({
        text: this.i18n.translate('TASKS.MOVE_TO_SLOT', { no: b.no, dest: (cn.cascade && b.suggested?.slot) || temp }),
        main: false,
      })),
      {
        text: cn.cascade && !cn.suggested?.slot && !this.dest()
          ? this.i18n.translate('TASKS.PICK_AT_SLOT', { no: cn.no, loc: cn.cascade.target || cn.location })
          : this.i18n.translate('TASKS.MOVE_TO_SLOT', { no: cn.no, dest }),
        main: true,
      },
    ];
  });

  openPlanner(): void {
    this.router.navigate(['/tasks/cascading'], { queryParams: { container: this.c()?.no } });
  }
}
