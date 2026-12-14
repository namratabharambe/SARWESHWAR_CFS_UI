import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { PageHeaderComponent } from '../../dialogs/task-header';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { TaskStore, apiError } from '../../task-store';
import { Recommendation, TaskApi } from '../../task-api';

export interface Factor {
  icon: string;
  label: string;
  weight: number;
  score: number;
  note: string;
}

// Spec Fig 5.1 weights and scores for slot B-04-01 (weights sum to 100).
export const BASE: Factor[] = [
  { icon: 'route', label: 'Minimize Travel Distance', weight: 25, score: 95, note: 'Short distance (120 m)' },
  { icon: 'fact_check', label: 'Category Match', weight: 20, score: 98, note: 'Export container fit' },
  { icon: 'view_week', label: 'Stack Height Suitability', weight: 15, score: 88, note: 'Tier 1 optimal' },
  { icon: 'local_shipping', label: 'Departure Readiness', weight: 15, score: 90, note: 'Close to gate (ready in 2 days)' },
  { icon: 'warning', label: 'Hazard/Reefer Compliance', weight: 10, score: 100, note: 'No restriction' },
  { icon: 'layers', label: 'Minimize Reshuffle', weight: 10, score: 85, note: 'No containers above' },
  { icon: 'person', label: 'Operator Proximity', weight: 5, score: 78, note: 'Near operator (TY04)' },
];

/** A slot in the API's yardSlot order Block-Row-Bay-Tier: F-2-A-1 = Block F | Row 2 | Bay A | Tier 1 (tier optional). */
export const slotDetail = (s: string, i18n?: LocalizationService) => {
  const m = /^([A-Z0-9]+)-(\d+)-([A-Z])(?:-([A-Z0-9]+))?$/i.exec(s.trim());
  if (!m) return s;
  const [, block, row, bay, tier] = m;
  const b = i18n ? i18n.translate('TASKS.BLOCK_LABEL') : 'Block';
  const r = i18n ? i18n.translate('TASKS.ROW_LABEL') : 'Row';
  const ba = i18n ? i18n.translate('TASKS.BAY_LABEL') : 'Bay';
  const t = i18n ? i18n.translate('TASKS.TIER_LABEL') : 'Tier';
  return `${b} ${block.toUpperCase()} | ${r} ${+row} | ${ba} ${bay.toUpperCase()}${tier ? ` | ${t} ${tier.toUpperCase()}` : ''}`;
};

@Component({
  selector: 'app-optimize',
  standalone: true,
  imports: [PageHeaderComponent, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .panel { border: 1px solid #e2e8f0; border-radius: 14px; background: #fff; padding: 16px 18px; }
      :host-context(.dark) .panel { background: #0b1324; border-color: #1e293b; }
      .h { margin-bottom: 8px; font-size: 18px; font-weight: 800; color: #0f2851; }
      :host-context(.dark) .h { color: #fff; }
      .pill { border-radius: 6px; background: #d1fae5; padding: 4px 10px; font-size: 13px; font-weight: 600; color: #065f46; }
      .note { border-radius: 6px; background: #e2e8f0; padding: 3px 10px; font-size: 12px; font-weight: 500; color: #334155; white-space: nowrap; }
      :host-context(.dark) .note { background: #1e293b; color: #cbd5e1; }
    `,
  ],
  template: `
    <div class="task-page flex flex-col gap-3">
      <app-page-header [title]="'TASKS.OPTIMIZE_TITLE' | translate" />

      <header class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div class="mt-1 flex items-center gap-3 text-xl font-bold text-[#0f2851] dark:text-white">
            {{ 'TASKS.BEST_DEST_SLOT' | translate }} <span class="rounded-lg bg-amber-300 px-3 py-0.5 text-base">{{ 'TASKS.AI_RECOMMENDED' | translate }}</span>
            <a [routerLink]="['/tasks', id]" class="text-sm font-semibold text-blue-700 hover:underline">{{ 'TASKS.TASK_PREFIX' | translate }} {{ id }}</a>
          </div>
        </div>
        <div class="flex gap-2">
          <button class="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-40 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
            [disabled]="!task() || !slot() || task()!.dest === slot() || applying()" (click)="apply()">{{ 'TASKS.APPLY_TO_TASK' | translate }}</button>
          <button class="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60" [disabled]="running()" (click)="rerun()">
            <span class="material-icons text-lg" [class.animate-spin]="running()">refresh</span> {{ 'TASKS.RERUN_OPT' | translate }}
          </button>
        </div>
      </header>

      <div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
        <section class="panel">
          <h2 class="h">{{ 'TASKS.LOCATION_SUITABILITY' | translate }}</h2>
          <div class="text-sm text-slate-600 dark:text-slate-400">{{ 'COMMON.LOCATION' | translate }}</div>
          <div class="text-3xl font-black text-slate-900 dark:text-white">{{ slot() || '—' }}</div>
          <div class="mt-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            <div class="flex items-center gap-3 border-b border-slate-200 pb-3 dark:border-slate-700">
              <span class="material-icons flex h-12 w-12 items-center justify-center rounded-full bg-sky-100 text-2xl text-amber-500">emoji_events</span>
              <div>
                <div class="text-sm text-slate-700 dark:text-slate-300">{{ 'TASKS.SUITABILITY_SCORE' | translate }}</div>
                <div class="text-3xl font-black" [class]="total() >= 75 ? 'text-emerald-700' : 'text-amber-600'">{{ total() }}% <span class="text-2xl">{{ label() }}</span></div>
              </div>
            </div>
            <div class="mt-3 flex h-32 items-end gap-0.5 overflow-hidden rounded-lg bg-slate-300 px-2 pt-6 dark:bg-slate-700">
              @for (c of rowColors; track $index) {
                <div class="flex-1 rounded-t-sm" [style.background]="c" [style.height.%]="55 + ($index % 3) * 15"></div>
              }
            </div>
            <div class="mt-3 text-base text-slate-800 dark:text-slate-200">{{ detail() }}</div>
            <div class="mt-2 flex flex-wrap gap-2">@for (tg of tags(); track tg) {<span class="pill">{{ tg }}</span>}</div>
          </div>
        </section>

        <section class="panel">
          <h2 class="h border-b border-slate-200 pb-2 dark:border-slate-700">{{ 'TASKS.SCORING_BREAKDOWN' | translate }}</h2>
          @for (f of factors(); track f.label) {
            <div class="flex items-center gap-3 border-b border-slate-100 py-3 last:border-0 dark:border-slate-800">
              <span class="material-icons-outlined flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-xl text-emerald-700">{{ f.icon }}</span>
              <span class="w-52 shrink-0 text-[15px] font-medium text-slate-800 dark:text-slate-200">{{ f.label }}</span>
              <span class="w-10 text-sm text-slate-600 dark:text-slate-400">{{ f.weight }}%</span>
              <span class="h-2.5 flex-1 rounded-full bg-slate-200 dark:bg-slate-700"><span class="block h-full rounded-full" [style.width.%]="f.score" [class]="f.score >= 80 ? 'bg-emerald-600' : 'bg-amber-400'"></span></span>
              <b class="w-9 text-right text-base text-slate-900 dark:text-white">{{ f.score }}</b>
              <span class="note hidden w-52 shrink-0 md:inline-block">{{ f.note }}</span>
            </div>
          }
        </section>
      </div>
    </div>
  `,
})
export class OptimizeComponent {
  private readonly notifier = inject(TaskNotifier);
  private readonly store = inject(TaskStore);
  private readonly api = inject(TaskApi);
  private readonly i18n = inject(LocalizationService);
  readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  readonly task = computed(() => this.store.tasks().find((t) => t.id === this.id));
  readonly rowColors = ['#b45309', '#1d4ed8', '#b91c1c', '#0f766e', '#1d4ed8', '#7c2d12', '#1e3a8a', '#15803d', '#b91c1c', '#1d4ed8', '#9a3412', '#1e40af'];

  /** The recommendation behind the task's destination (GET /tasks/{id}/optimization), refreshed by Re-run. */
  readonly rec = signal<Recommendation | undefined>(undefined);
  readonly slot = computed(() => this.rec()?.suggested?.slot ?? this.task()?.dest ?? '');
  readonly detail = computed(() => slotDetail(this.slot(), this.i18n));
  readonly tags = computed(() => this.rec()?.suggested?.tags ?? []);
  readonly factors = computed<Factor[]>(() =>
    (this.rec()?.suggested?.factors ?? []).map((f, i) => ({ icon: BASE[i]?.icon ?? 'tune', label: f.name, weight: f.weight, score: f.score, note: f.note })),
  );
  readonly running = signal(false);
  readonly applying = signal(false);
  /** Weighted sum of factor scores (weights total 100), or the score the server gave. */
  readonly total = computed(() => {
    const given = this.rec()?.suggested?.score;
    const f = this.factors();
    return given || Math.round(f.reduce((s, x) => s + x.weight * x.score, 0) / (f.reduce((s, x) => s + x.weight, 0) || 1));
  });
  readonly label = computed(() => this.rec()?.suggested?.label ?? this.i18n.translate(this.total() >= 90 ? 'TASKS.SCORE_EXCELLENT' : this.total() >= 75 ? 'TASKS.SCORE_GOOD' : 'TASKS.SCORE_FAIR'));

  constructor() {
    this.api.optimization(this.id).subscribe({
      next: (r) => this.rec.set(r),
      error: (err) => this.say(apiError(err, this.i18n.translate('TASKS.OPT_LOAD_ERROR')), 'error'),
    });
  }

  rerun(): void {
    this.running.set(true);
    this.api.rerunOptimization(this.id).subscribe({
      next: (r) => {
        this.rec.set(r);
        this.running.set(false);
        this.say(`${this.i18n.translate('TASKS.OPT_COMPLETED')} (${this.i18n.translate('TASKS.SCORE_PREFIX')}: ${this.total()}%)`);
      },
      error: (err) => {
        this.running.set(false);
        this.say(apiError(err, this.i18n.translate('TASKS.OPT_REFRESH_ERROR')), 'error');
      },
    });
  }
  apply(): void {
    this.applying.set(true);
    this.api.applyOptimization(this.id, this.slot()).subscribe({
      next: () => {
        this.applying.set(false);
        this.store.refresh();
        this.say(`${this.i18n.translate('TASKS.DEST_SET_PREFIX')} ${this.slot()}`);
      },
      error: (err) => {
        this.applying.set(false);
        this.say(apiError(err, this.i18n.translate('TASKS.DEST_APPLY_ERROR')), 'error');
      },
    });
  }
  private say(m: string, kind: ToastKind = 'success'): void {
    this.notifier.show(m, kind);
  }
}
