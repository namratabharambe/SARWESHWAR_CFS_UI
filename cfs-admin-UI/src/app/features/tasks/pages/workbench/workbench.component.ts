import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { PageHeaderComponent, TaskActionsComponent } from '../../dialogs/task-header';
import { TaskStore } from '../../task-store';
import { TaskApi, enumKey, pick } from '../../task-api';
import { TaskPrefs } from '../../task-prefs';
import { TaskListComponent } from '../task-list/task-list.component';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';

interface Slice {
  label: string;
  value: number;
  color: string;
}

@Component({
  selector: 'app-task-workbench',
  standalone: true,
  imports: [PageHeaderComponent, TaskActionsComponent, TaskListComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .eye { display: inline-flex; cursor: pointer; border-radius: 8px; padding: 4px; color: #64748b; }
      .eye:hover { background: #e2e8f0; color: #0069bc; }
      :host-context(.dark) .eye:hover { background: #1e293b; }

      /* KPI tiles: same tinted tile as the main Dashboard */
      .kpi-tile { display: flex; flex-direction: column; gap: 4px; height: 100%; min-width: 0; padding: 14px 16px; border-radius: 12px; border: 1px solid var(--tile-line); background: var(--tile-bg); text-align: left; cursor: pointer; transition: box-shadow 0.15s ease, transform 0.15s ease; }
      .kpi-tile:hover { transform: translateY(-1px); box-shadow: 0 8px 20px -10px rgba(4, 29, 60, 0.25); }
      .kpi-icon { display: inline-flex; flex-shrink: 0; color: var(--tile-fg); }
      .kpi-icon svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .kpi-value { font-size: 24px; font-weight: 800; line-height: 1.1; letter-spacing: -0.01em; color: #041d3c; }
      .kpi-label { font-size: 12px; font-weight: 600; color: #5a758d; }
      .kpi-trend { font-size: 11px; font-weight: 700; color: #5a758d; }
      .kpi-trend.is-up { color: #138a55; }
      .kpi-trend.is-down { color: #d23c3c; }
      .tone-blue { --tile-bg: #e8f2fd; --tile-line: #cfe3fa; --tile-fg: #0069bc; }
      .tone-blue .kpi-label { color: #0069bc; }
      .tone-sky { --tile-bg: #e5f3fc; --tile-line: #c5e3f7; --tile-fg: #0a8fd8; }
      .tone-green { --tile-bg: #e7f7ef; --tile-line: #c6ecd9; --tile-fg: #16aa69; }
      .tone-red { --tile-bg: #fdecec; --tile-line: #f8cfcf; --tile-fg: #e5484d; }
      :host-context(.dark) .kpi-tile { background: color-mix(in srgb, var(--tile-fg) 14%, #111a2e); border-color: color-mix(in srgb, var(--tile-fg) 30%, #111a2e); }
      :host-context(.dark) .kpi-value { color: #fff; }
      :host-context(.dark) .kpi-label, :host-context(.dark) .kpi-trend { color: #b3c0dc; }
      :host-context(.dark) .kpi-trend.is-up { color: #34d399; }
      :host-context(.dark) .kpi-trend.is-down { color: #fb7185; }

      /* Donut cards */
      .seg { transition: stroke-width 0.15s ease, opacity 0.15s ease; cursor: pointer; }
      .dim .seg:not(.on) { opacity: 0.35; }
      .legend-row { display: flex; align-items: center; gap: 6px; border-radius: 6px; padding: 3px 6px; font-size: 12px; cursor: pointer; transition: background-color 0.15s; }
      .legend-row:hover, .legend-row.on { background: var(--db-accent-soft, #e5f0fc); }
      :host-context(.dark) .legend-row:hover, :host-context(.dark) .legend-row.on { background: rgba(1, 113, 253, 0.2); }
    `,
  ],
  template: `
    <div class="task-page flex flex-col gap-4">
      <!-- Visuals hidden: the header row says "Task List" next to Create Task and the eye (no separate heading row below) -->
      <app-page-header [title]="(visualsOn() ? 'TASKS.WORKBENCH_DASHBOARD' : 'TASKS.TASK_LIST') | translate" [back]="false"><app-task-actions /><button type="button" class="eye" (click)="flipAll()" [title]="(visualsOn() ? 'TASKS.HIDE_CARDS_CHARTS' : 'TASKS.SHOW_CARDS_CHARTS') | translate" [attr.aria-label]="(visualsOn() ? 'TASKS.HIDE_CARDS_CHARTS' : 'TASKS.SHOW_CARDS_CHARTS') | translate"><span class="material-icons text-xl">{{ visualsOn() ? 'visibility' : 'visibility_off' }}</span></button></app-page-header>

      <!-- Row 1: KPI tiles -->
      @if (shows('kpis')) {
      <section class="grid grid-cols-2 gap-3 lg:grid-cols-4" [attr.aria-label]="'DASHBOARD.KEY_METRICS' | translate">
        @for (k of kpis(); track k.label) {
          <button type="button" class="kpi-tile" [class]="'tone-' + k.tone" (click)="filter({ status: k.status })">
            <div class="flex min-w-0 items-center gap-2.5">
              <span class="kpi-icon" aria-hidden="true">
                @switch (k.icon) {
                  @case ('box') {<svg viewBox="0 0 24 24"><path d="M2 9h14v11H2z" /><path d="m2 9 4-4h14l-4 4" /><path d="m16 9 4-4v11l-4 4" /><path d="M6 9v11" /><path d="M10 9v11" /></svg>}
                  @case ('clock') {<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>}
                  @case ('check') {<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></svg>}
                  @default {<svg viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>}
                }
              </span>
              <span class="kpi-value">{{ k.value.toLocaleString() }}</span>
            </div>
            <span class="kpi-label truncate">{{ k.label }}</span>
            <span class="kpi-trend truncate" [class.is-up]="k.up" [class.is-down]="!k.up">{{ k.up ? '▲' : '▼' }} {{ k.trend }}</span>
          </button>
        }
      </section>
      }

      <!-- Row 2: donuts -->
      <!-- Donuts side by side from tablet width (md, 768px) up -->
      <section class="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        @for (d of donuts(); track d.key) {
         @if (shows(d.key)) {
          <div class="t-card flex flex-col rounded-2xl p-5">
            <div class="mb-3 flex items-center gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800/80">
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
                <span class="material-icons-outlined text-lg">{{ d.icon }}</span>
              </div>
              <div>
                <h3 class="text-base font-bold text-slate-900 dark:text-white">{{ d.title }}</h3>
                <span class="text-xs font-medium text-slate-500 dark:text-slate-400">{{ d.subtitle }}</span>
              </div>
            </div>

            <!-- Tablet: donut on top, legend under it. Web (lg, 1024px+): donut on the left, legend on the right. -->
            <div class="flex flex-1 flex-col items-center gap-4 lg:flex-row lg:justify-between" [class.dim]="!!hover()">
              <div class="relative flex h-36 w-36 shrink-0 items-center justify-center lg:h-32 lg:w-32 xl:h-36 xl:w-36">
                <svg class="h-full w-full -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="40" stroke-width="12" class="fill-transparent stroke-slate-100 dark:stroke-slate-800" />
                  @for (a of d.arcs; track a.label) {
                    <circle cx="50" cy="50" r="40" fill="none" class="seg" [class.on]="hover() === a.label" [attr.stroke]="a.color"
                      [attr.stroke-width]="hover() === a.label ? 15 : 12" [attr.stroke-dasharray]="a.dash" [attr.stroke-dashoffset]="a.offset"
                      (mouseenter)="hover.set(a.label)" (mouseleave)="hover.set('')" (click)="drill(d, a.label)"><title>{{ sliceLabelKey(a.label) | translate }}: {{ a.value }}</title></circle>
                  }
                </svg>
                <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span class="text-3xl font-black tracking-tight text-slate-900 dark:text-white">{{ d.center }}</span>
                  <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">{{ d.sub }}</span>
                </div>
              </div>
              <ul class="w-full min-w-0 lg:w-auto lg:flex-1">
                @for (s of d.data; track s.label) {
                  <li class="legend-row" [class.on]="hover() === s.label" (mouseenter)="hover.set(s.label)" (mouseleave)="hover.set('')" (click)="drill(d, s.label)">
                    <span class="h-2.5 w-2.5 shrink-0 rounded-full" [style.background]="s.color"></span>
                    <span class="flex-1 truncate text-slate-600 dark:text-slate-300">{{ sliceLabelKey(s.label) | translate }}</span>
                    <span class="font-bold text-slate-900 dark:text-white">{{ s.value.toLocaleString() }}</span>
                    <span class="w-9 text-right text-slate-400">{{ pct(d, s.value) }}%</span>
                  </li>
                }
              </ul>
            </div>
          </div>
         }
        }
      </section>

      <!-- Row 3: task list -->
      <app-task-list [embedded]="true" [showTitle]="visualsOn()" />
    </div>
  `,
})
export class TaskWorkbenchComponent {
  private readonly router = inject(Router);
  private readonly prefs = inject(TaskPrefs);
  private readonly i18n = inject(LocalizationService);
  /**
   * As on Inventory: KPI cards and donut charts start hidden every time; the eye shows them. Once shown, Settings >
   * Display still decides which of them appear.
   */
  readonly showVisuals = signal(false);
  shows = (k: string) => this.showVisuals() && this.prefs.shows('visuals', k);
  visualsOn = () => this.showVisuals();
  /** One eye for all summary cards and charts. */
  flipAll(): void {
    this.showVisuals.update((v) => !v);
  }
  private readonly store = inject(TaskStore);
  readonly hover = signal('');

  private readonly api = inject(TaskApi);
  private readonly all = computed(() => this.store.latest());

  /** Dashboard metrics from the server (GET /tasks/summary?view=latest); counted from the list while it is not available. */
  private readonly summary = signal<any>(undefined);
  private readonly loader = effect((onCleanup) => {
    this.store.latest(); // reload the metrics whenever the list changes
    // A newer reload cancels the previous summary request, so a slow earlier answer never shows over a newer one.
    const sub = untracked(() => this.api.summary('latest').subscribe({ next: (s) => this.summary.set(s), error: () => this.summary.set(undefined) }));
    onCleanup(() => sub.unsubscribe());
  });
  /** A card count from the summary (`byStatus`, `byType`, ... as an object or a list), or undefined when the server did not give it. */
  private served(group: string, label: string): number | undefined {
    const g = pick(this.summary(), group);
    if (!g) return undefined;
    const want = enumKey(label);
    if (Array.isArray(g)) {
      const hit = g.find((x: any) => enumKey(pick(x, 'key', 'name', 'label', 'status', 'type', 'priority', 'sla')) === want);
      return hit ? Number(pick(hit, 'count', 'value', 'total') ?? 0) : 0;
    }
    const entry = Object.entries(g).find(([k]) => enumKey(k) === want);
    return entry ? Number(typeof entry[1] === 'object' ? pick(entry[1], 'count', 'value', 'total') : entry[1]) : 0;
  }
  private count = (pred: (t: ReturnType<TaskStore['tasks']>[number]) => boolean, group?: string, label?: string) =>
    (group && label ? this.served(group, label) : undefined) ?? this.all().filter(pred).length;
  private readonly totalTasks = computed(() => Number(pick(this.summary(), 'total', 'totalTasks', 'totalCount') ?? this.all().length));
  private share = (n: number) =>
    this.i18n.translate('TASKS.PCT_OF_TOTAL', { pct: this.totalTasks() ? Math.round((n / this.totalTasks()) * 100) : 0 });

  /** Top cards: counted from the same tasks the list shows. */
  readonly kpis = computed(() => {
    const total = this.totalTasks();
    const inProg = this.count((t) => t.status === 'In Progress', 'byStatus', 'In Progress');
    const done = this.count((t) => t.status === 'Completed', 'byStatus', 'Completed');
    const failed = this.count((t) => t.status === 'Failed', 'byStatus', 'Failed');
    return [
      { label: this.i18n.translate('TASKS.TOTAL_TASKS'), value: total, trend: this.i18n.translate('TASKS.ALL_TASKS'), up: true, icon: 'box', tone: 'blue', status: 'All' },
      { label: this.i18n.translate('TASKS.STATUS_IN_PROGRESS'), value: inProg, trend: this.share(inProg), up: true, icon: 'clock', tone: 'sky', status: 'In Progress' },
      { label: this.i18n.translate('TASKS.STATUS_COMPLETED'), value: done, trend: this.share(done), up: true, icon: 'check', tone: 'green', status: 'Completed' },
      { label: this.i18n.translate('COMMON.ERROR'), value: failed, trend: this.share(failed), up: false, icon: 'warn', tone: 'red', status: 'Failed' },
    ];
  });

  /** Donuts: by task type, by priority and SLA, all derived from the list data. */
  readonly donuts = computed(() => {
    const total = this.totalTasks();
    const by = (key: 'type' | 'priority', labels: [string, string][]): Slice[] =>
      labels.map(([label, color]) => ({ label, color, value: this.count((t) => t[key] === label, key === 'type' ? 'byType' : 'byPriority', label) }));
    const overdue = this.count((t) => t.sla === 'Overdue', 'bySla', 'Overdue');
    const onTime = Math.max(0, total - overdue);
    const raw = [
      {
        key: 'byType', title: this.i18n.translate('TASKS.BY_TASK_TYPE'), param: 'type', center: String(total), sub: this.i18n.translate('NAV.TASKS'), icon: 'donut_large', subtitle: this.i18n.translate('TASKS.DIST_ACTIVE_TASKS'),
        // Four types only: Import (Drop + Import), Export (Pickup + Export), Rehandle (Rehandle + Cascading dig-outs), Empty.
        data: (([exp, pick, drop, imp, reh, cas, empty]) => [
          { label: 'Import', color: '#f5b800', value: drop.value + imp.value },
          { label: 'Export', color: '#10b981', value: exp.value + pick.value },
          { label: 'Rehandle', color: '#f08a24', value: reh.value + cas.value },
          { label: 'Empty', color: '#3b6fb6', value: empty.value },
        ])(by('type', [['Export', ''], ['Pickup', ''], ['Drop', ''], ['Import', ''], ['Rehandle', ''], ['Cascading', ''], ['Empty', '']])),
      },
      {
        key: 'byPriority', title: this.i18n.translate('TASKS.BY_PRIORITY'), param: 'priority', center: String(total), sub: this.i18n.translate('NAV.TASKS'), icon: 'flag', subtitle: this.i18n.translate('TASKS.SHARE_BY_URGENCY'),
        data: by('priority', [['High', '#e23b3b'], ['Medium', '#f5b800'], ['Low', '#1d6fe0']]),
      },
      {
        key: 'bySla', title: this.i18n.translate('TASKS.SLA_COMPLIANCE'), param: 'sla', center: `${total ? Math.round((onTime / total) * 100) : 0}%`, sub: this.i18n.translate('TASKS.WITHIN_SLA'), icon: 'timer', subtitle: this.i18n.translate('TASKS.ON_TIME_DELIVERY_SLA'),
        data: [
          { label: 'On Time', value: onTime, color: '#16a34a' },
          { label: 'At Risk', value: 0, color: '#f5b800' },
          { label: 'Overdue', value: overdue, color: '#e23b3b' },
        ],
      },
    ];
    return raw.map((d) => ({ ...d, arcs: this.arcs(d.data, 40) }));
  });

  sliceLabelKey(label: string): string {
    switch (label) {
      case 'Import': return 'TASKS.TYPE_IMPORT';
      case 'Export': return 'TASKS.TYPE_EXPORT';
      case 'Rehandle': return 'TASKS.TYPE_REHANDLE';
      case 'Empty': return 'YARD.EMPTY';
      case 'High': return 'COMMON.HIGH';
      case 'Medium': return 'COMMON.MEDIUM';
      case 'Low': return 'COMMON.LOW';
      case 'On Time': return 'TASKS.SLA_ON_TIME';
      case 'At Risk': return 'TASKS.SLA_AT_RISK';
      case 'Overdue': return 'TASKS.OVERDUE';
      default: return label;
    }
  }

  pct(d: { data: Slice[] }, v: number): number {
    const sum = d.data.reduce((s, x) => s + x.value, 0);
    return sum ? Math.round((v / sum) * 100) : 0;
  }

  /** Donut arcs via stroke-dasharray on a circle of radius r (empty slices are skipped). */
  private arcs(data: Slice[], r: number) {
    const sum = data.reduce((s, x) => s + x.value, 0);
    const C = 2 * Math.PI * r;
    let acc = 0;
    return data.filter((x) => x.value > 0 && sum > 0).map((x) => {
      const len = (x.value / sum) * C;
      const draw = Math.max(len - (data.filter((y) => y.value > 0).length > 1 ? 1.2 : 0), 0);
      const arc = { ...x, dash: `${draw} ${C - draw}`, offset: -acc };
      acc += len;
      return arc;
    });
  }

  /** Filter the embedded list below by updating the page's query params. */
  filter(params: Record<string, string>): void {
    this.router.navigate([], { queryParams: params['status'] === 'All' ? {} : params });
  }
  drill(d: { param: string }, label: string): void {
    // Import / Export are labels: the tasks themselves are typed Drop / Pickup.
    this.filter({ [d.param]: d.param === 'type' ? ({ Import: 'Drop', Export: 'Pickup' } as Record<string, string>)[label] ?? label : label });
  }
}
