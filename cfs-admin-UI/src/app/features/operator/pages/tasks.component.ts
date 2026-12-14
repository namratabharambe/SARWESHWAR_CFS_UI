import { typeName } from 'app/features/tasks/task-models';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { PRIORITIES, STATUSES, Task, TYPES, chainOrder, taskLines } from 'app/features/tasks/task-store';
import { OperatorStore, STATUS_ICON, hhmm, tabCounts, tabTasks } from '../operator.store';
import { OperatorPrefs } from '../operator-prefs';
import { activeTask } from '../active-task';

const SELECT =
  'h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer';

/** Screen 03: assigned tasks as a list (default) or Kanban cards, with the same search + Filters bar as the other pages. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-tasks',
  imports: [RouterLink, TranslatePipe],
  template: `
    <!-- Tabs: Assigned (has an operator, not finished), Unassigned, Completed, All (?tab=unassigned|completed|all) -->
    <!-- Back to the Stacker Operator home, in one row with the tabs -->
    <div class="tabrow">
      <a class="op-back" routerLink="/stacker-operator" [attr.aria-label]="'COMMON.BACK' | translate" [title]="'COMMON.BACK' | translate"><span class="material-icons">arrow_back</span></a>
      <nav class="tabs" role="tablist">
        @for (b of tabs; track b.key) {
          <a role="tab" [class.on]="tab() === b.key" [attr.aria-selected]="tab() === b.key" routerLink="." [queryParams]="{ tab: b.key }">
            <span class="material-icons">{{ b.icon }}</span>{{ b.label | translate }} ({{ counts()[b.key] }})
          </a>
        }
      </nav>
    </div>

    <!-- Filter bar (same pattern as the Tasks page) -->
    <section class="op-card fbar">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <!-- Wide, easy-to-see search: takes the free width of the row -->
        <div class="relative min-w-[320px] flex-[2_1_420px]">
          <span class="material-icons-outlined pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[22px] text-slate-500">search</span>
          <input type="search" [value]="search()" (input)="search.set($any($event.target).value)" [placeholder]="'OPERATOR.SEARCH_TASKS_PLACEHOLDER' | translate" [attr.aria-label]="'OPERATOR.SEARCH_TASKS_ARIA' | translate"
            class="tsearch h-12 w-full rounded-xl border-2 border-slate-300 bg-white pl-11 pr-4 text-[15px] font-semibold text-slate-900 placeholder-slate-500 focus:outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:placeholder-slate-400" />
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex h-9 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-800 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300" [title]="'TASKS.KPI_TOTAL' | translate">
            <span class="material-icons-outlined text-sm">assignment</span><span>{{ 'TASKS.KPI_TOTAL' | translate }}</span><b class="text-base">{{ counts().all }}</b>
          </div>
          @if (open()) {
            <select [class]="sel" [value]="priority()" (change)="priority.set($any($event.target).value)" [attr.aria-label]="'TASKS.PRIORITY' | translate">
              <option value="">{{ 'TASKS.PRIORITY' | translate }}: {{ 'COMMON.ALL' | translate }}</option>@for (p of priorities; track p) { <option [value]="p">{{ priorityKey(p) | translate }}</option> }
            </select>
            <select [class]="sel" [value]="status()" (change)="status.set($any($event.target).value)" [attr.aria-label]="'COMMON.STATUS' | translate">
              <option value="">{{ 'COMMON.STATUS' | translate }}: {{ 'COMMON.ALL' | translate }}</option>@for (x of statuses; track x) { <option [value]="x">{{ statusKey(x) | translate }}</option> }
            </select>
            <select [class]="sel" [value]="type()" (change)="type.set($any($event.target).value)" [attr.aria-label]="'COMMON.CONTAINER_TYPE' | translate">
              <option value="">{{ 'COMMON.TYPE' | translate }}: {{ 'COMMON.ALL' | translate }}</option>@for (t of types; track t) { <option [value]="t">{{ typeName(t) }}</option> }
            </select>
            @if (activeCount() > 0) {
              <span class="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">{{ activeCount() }} {{ 'COMMON.ACTIVE_LOWER' | translate }}</span>
              <button type="button" (click)="clear()" class="flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer" [title]="'COMMON.CLEAR_FILTERS' | translate">
                <span class="material-icons text-sm">refresh</span><span>{{ 'COMMON.CLEAR' | translate }}</span>
              </button>
            }
            <button type="button" (click)="open.set(false)" class="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 cursor-pointer" [attr.aria-label]="'COMMON.CLOSE_FILTERS' | translate" [title]="'COMMON.CLOSE_FILTERS' | translate"><span class="material-icons text-sm">close</span></button>
          } @else {
            <button type="button" (click)="open.set(true)" class="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer">
              <span class="material-icons-outlined text-sm text-blue-600">tune</span><span>{{ 'COMMON.FILTERS' | translate }}</span>
              @if (activeCount() > 0) { <span class="rounded-full bg-blue-600 px-1.5 text-[10px] text-white">{{ activeCount() }}</span> }
              <span class="material-icons text-sm text-slate-400">expand_more</span>
            </button>
          }
          <button type="button" (click)="s.refresh(); s.say(i18n.translate('OPERATOR.REFRESHING_TASK_LIST'), 'info')" class="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 cursor-pointer" [attr.aria-label]="'COMMON.REFRESH' | translate" [title]="'COMMON.REFRESH' | translate"><span class="material-icons text-sm" [class.spin]="s.loading()">refresh</span></button>
          <!-- View switch: symbols only -->
          <div class="seg" role="group" [attr.aria-label]="'TASKS.VIEW_ARIA' | translate">
            <button type="button" [class.on]="view() === 'kanban'" [attr.aria-pressed]="view() === 'kanban'" [attr.aria-label]="'TASKS.KANBAN_VIEW' | translate" [title]="'TASKS.KANBAN_VIEW' | translate" (click)="view.set('kanban')"><span class="material-icons">view_kanban</span></button>
            <button type="button" [class.on]="view() === 'list'" [attr.aria-pressed]="view() === 'list'" [attr.aria-label]="'TASKS.LIST_VIEW' | translate" [title]="'TASKS.LIST_VIEW' | translate" (click)="view.set('list')"><span class="material-icons">view_list</span></button>
          </div>
        </div>
      </div>
    </section>

    <p class="op-sub count">{{ shownCount() }} {{ 'COMMON.OF' | translate }} {{ counts()[tab()] }} {{ 'TASKS.TASKS_LOWER' | translate }}{{ s.loading() ? (' · ' + ('COMMON.LOADING_LOWER' | translate) + '...') : '' }}</p>

    @if (view() === 'kanban') {
      <div class="op-grid m2 d3">
        @for (l of lines(); track l.t.id) {
          @let t = l.t;
          <!-- Only Start / Resume opens a task; the card itself does not -->
          <div [class]="'op-card task p-' + t.priority.toLowerCase() + (closed(t) ? ' done' : '')">
            <div class="op-row op-between">
              <b class="op-mono big">{{ t.container }}</b>
              <span class="op-chip" [class]="'op-chip ' + t.priority.toLowerCase()">{{ priorityKey(t.priority) | translate }}</span>
            </div>
            <div class="op-row op-between">
              <span class="op-muted">{{ t.id }} &middot; {{ typeName(t.type) }}</span>
              <span class="op-chip orange"><span class="material-icons" style="font-size:14px">timer</span>{{ 'TASKS.DUE' | translate }} {{ time(t.due) }}</span>
            </div>
            <div class="route"><span>{{ slot(t.source, t.containerSize) }}</span><span class="material-icons">arrow_forward</span><span>{{ slot(t.dest, t.containerSize) }}</span></div>
            <div class="pos op-muted"><span>{{ t.equipment || ('OPERATOR.NO_EQUIPMENT' | translate) }}</span><span>{{ t.operator }}</span></div>
            <div class="op-row">
              <span class="material-icons st" [title]="statusKey(t.status) | translate">{{ icon(t.status) }}</span>
              <span class="op-muted">{{ statusKey(t.status) | translate }}</span>
              @if (t.sla === 'Overdue') { <span class="op-chip red">{{ 'TASKS.SLA_OVERDUE' | translate }}</span> }
            </div>
            @if (go(t)) {
              <button type="button" class="op-btn block" [disabled]="!!s.waitingFor(t) || !!s.finishFirst(t)" [class.green]="go(t) === 'Start'" (click)="begin(t)"><span class="material-icons">{{ go(t) === 'Resume' ? 'replay' : 'play_arrow' }}</span>{{ (go(t) === 'Start' ? 'TASKS.START' : 'OPERATOR.RESUME') | translate }}</button>
            } @else if (t.status === 'Completed' && s.canOpen(t)) {
              <a class="op-btn ghost block" [routerLink]="link(t)"><span class="material-icons">visibility</span>{{ 'COMMON.OPEN' | translate }}</a>
            }
          </div>
        } @empty { <p class="op-muted">{{ 'OPERATOR.NO_TASKS_MATCH' | translate }}</p> }
      </div>
    } @else {
      <div class="op-card tcard">
        <table class="gtable">
          <thead>
            <tr>@if (col('start')) {<th>{{ 'TASKS.START' | translate }}</th>}<th>{{ 'TASKS.COL_TASK_ID' | translate }}</th>@if (col('status')) {<th>{{ 'COMMON.STATUS' | translate }}</th>}@if (col('cascading')) {<th>{{ 'TASKS.CASCADING_WORD' | translate }}</th>}@if (col('container')) {<th>{{ 'COMMON.CONTAINER' | translate }}</th>}@if (col('type')) {<th>{{ 'COMMON.TYPE' | translate }}</th>}@if (col('priority')) {<th>{{ 'TASKS.PRIORITY' | translate }}</th>}@if (col('due')) {<th>{{ 'TASKS.DUE' | translate }}</th>}@if (col('source')) {<th>{{ 'TASKS.SOURCE' | translate }}</th>}@if (col('dest')) {<th>{{ 'TASKS.DESTINATION' | translate }}</th>}@if (col('equipment')) {<th>{{ 'TASKS.EQUIPMENT' | translate }}</th>}@if (col('operator')) {<th>{{ 'TASKS.OPERATOR' | translate }}</th>}@if (col('sla')) {<th>{{ 'TASKS.SLA' | translate }}</th>}@if (col('actions')) {<th>{{ 'COMMON.ACTIONS' | translate }}</th>}</tr>
          </thead>
          <tbody>
            @for (l of lines(); track l.t.id) {
              @let t = l.t;
              <!-- One task = one block: a cascading task's rows share one colour and light up together. Clicking the row
                   does not open the task: only Start / Resume (or the Actions icons) do. -->
              <tr class="trow" [class.alt]="l.gi % 2" [class.hov]="hoverGroup() === l.gi" (mouseenter)="hoverGroup.set(l.gi)" (mouseleave)="hoverGroup.set(-1)">
                <!-- First column: Start (not started yet) or Resume (started, then left) -->
                @if (col('start')) {<td (click)="$event.stopPropagation()">@if (go(t)) {<button type="button" class="startbtn" [disabled]="!!s.waitingFor(t) || !!s.finishFirst(t)" [class.resume]="go(t) === 'Resume'" (click)="$event.preventDefault(); $event.stopPropagation(); begin(t)" [title]="s.finishFirst(t) ? (i18n.translate('OPERATOR.FINISH_CHAIN_FIRST') + ' ' + s.stepName(s.finishFirst(t)!) + ' (' + s.finishFirst(t)!.id + ')') : s.waitingFor(t) ? (i18n.translate('OPERATOR.LOCKED_COMPLETE') + ' ' + s.stepName(s.waitingFor(t)!) + ' ' + i18n.translate('OPERATOR.FIRST_LOWER')) : i18n.translate(go(t) === 'Resume' ? 'OPERATOR.CONTINUE_HINT' : 'OPERATOR.START_HINT')"><span class="material-icons">{{ go(t) === 'Resume' ? 'replay' : 'play_arrow' }}</span>{{ (go(t) === 'Start' ? 'TASKS.START' : 'OPERATOR.RESUME') | translate }}</button>}
                  @else if (t.status === 'Completed' && s.canOpen(t)) {<a class="startbtn open" [routerLink]="link(t)" [title]="'OPERATOR.VIEW_COMPLETED_TASK' | translate"><span class="material-icons">visibility</span>{{ 'COMMON.OPEN' | translate }}</a>}</td>}
                @if (l.span) {<td class="nowrap" [attr.rowspan]="l.span">{{ t.id }}</td>}
                @if (col('status')) {<td><span [class]="'pill ' + tone(t.status)">{{ statusKey(t.status) | translate }}</span></td>}
                @if (col('cascading')) {<td class="role" [class]="l.role === 'Sub' ? 'sub' : l.role ? 'main' : 'none'" [title]="l.role === 'Sub' ? t.id : ''">{{ l.role || '—' }}</td>}
                @if (col('container')) {<td class="mono">{{ t.container }}</td>}
                @if (col('type') && l.span) {<td [attr.rowspan]="l.span">{{ typeName(t.type) }}</td>}
                @if (col('priority') && l.span) {<td [attr.rowspan]="l.span"><span [class]="'pill ' + (t.priority === 'High' ? 'red' : t.priority === 'Medium' ? 'blue' : 'gray')">{{ priorityKey(t.priority) | translate }}</span></td>}
                @if (col('due')) {<td class="nowrap">{{ time(t.due) }}</td>}
                @if (col('source')) {<td class="nowrap">{{ slot(t.source, t.containerSize) }}</td>}
                @if (col('dest')) {<td class="nowrap">{{ slot(t.dest, t.containerSize) }}</td>}
                @if (col('equipment')) {<td>{{ t.equipment || '-' }}</td>}
                @if (col('operator') && l.span) {<td class="nowrap" [attr.rowspan]="l.span">{{ l.op }}</td>}
                @if (col('sla')) {<td [class]="'sla ' + t.sla.replace(' ', '')">{{ slaKey(t.sla) | translate }}</td>}
                @if (col('actions')) {
                <td (click)="$event.stopPropagation()">
                  @if (s.canOpen(t)) {
                  <a class="act" [routerLink]="link(t)" [title]="'OPERATOR.OPEN_TASK' | translate" [attr.aria-label]="'OPERATOR.OPEN_TASK' | translate"><span class="material-icons">open_in_new</span></a>
                  <a class="act" [routerLink]="link(t)" [queryParams]="{ tab: 'history' }" [title]="'OPERATOR.HISTORY_TITLE' | translate" [attr.aria-label]="'OPERATOR.HISTORY_TITLE' | translate"><span class="material-icons">history</span></a>
                  } @else {
                  <button type="button" class="act" (click)="s.deny(t)" [title]="('OPERATOR.ONLY_WORD' | translate) + ' ' + t.operator + ' ' + ('OPERATOR.CAN_OPEN_THIS_TASK' | translate)" [attr.aria-label]="'OPERATOR.NO_PERMISSION' | translate"><span class="material-icons">lock</span></button>
                  }
                </td>
                }
              </tr>
            } @empty { <tr><td colspan="20" class="empty">{{ 'OPERATOR.NO_TASKS_MATCH' | translate }}</td></tr> }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: `
    /* Four tab buttons, "Assigned (4)": the open one solid blue, the others light with a border. */
    .tabrow { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
    .tabrow .op-back { flex: none; }
    .tabs { flex: 1; min-width: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    .tabs a { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 0 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--inset); color: var(--head); font-size: 14px; font-weight: 700; text-decoration: none; white-space: nowrap; }
    .tabs a:hover { border-color: var(--blue); }
    .tabs a .material-icons { font-size: 19px; }
    .tabs a.on { background: #1d4ed8; border-color: #1d4ed8; color: #fff; }
    @media (max-width: 640px) { .tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .fbar { padding: 12px; margin-bottom: 10px; position: relative; z-index: 5; } .count { margin: 0 0 10px; }
    .seg { display: inline-flex; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: var(--card); }
    .seg button { display: grid; place-items: center; width: 40px; height: 36px; border: 0; background: transparent; color: var(--muted); cursor: pointer; }
    .seg button.on { background: var(--blue); color: #fff; }
    .p-high { --c: var(--red); } .p-low { --c: #64748b; } .p-medium { --c: var(--blue); } .err { color: var(--red); margin-bottom: 10px; } .who { flex-basis: 100%; } .spin { animation: sp 1s linear infinite; } @keyframes sp { to { transform: rotate(360deg); } }

    /* kanban cards */
    .task { --c: var(--blue); display: grid; gap: 8px; text-decoration: none; color: inherit; border: 1.5px solid var(--c); background: color-mix(in srgb, var(--c) 7%, var(--card)); transition: transform .15s, box-shadow .15s; }
    .task:not(.done):hover { transform: translateY(-2px); box-shadow: 0 6px 18px -4px color-mix(in srgb, var(--c) 40%, transparent); }
    .task.done { opacity: .7; cursor: default; }
    .big { font-size: 16px; color: var(--head); }
    .route { display: flex; align-items: center; gap: 8px; background: var(--inset); border-radius: 10px; padding: 10px; font-weight: 600; flex-wrap: wrap; }
    .pos { display: flex; justify-content: space-between; font-size: 12px; padding: 0 4px; }
    .st { color: var(--muted); } .task .st { color: var(--c); }

    /* list: same structure as the Gate Events table */
    .tcard { padding: 0; overflow-x: auto; }
    .gtable { width: 100%; border-collapse: collapse; text-align: center; font-size: 12px; min-width: 1100px; }
    .gtable th { background: var(--inset); color: var(--head); font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; padding: 14px 12px; border-bottom: 1px solid var(--line); white-space: nowrap; }
    .gtable td { padding: 12px; border-top: 1px solid var(--line); } .nowrap { white-space: nowrap; } .mono { font-family: ui-monospace, Consolas, monospace; font-weight: 700; color: var(--head); white-space: nowrap; }
    .trow { transition: background .12s; } .trow.alt { background: color-mix(in srgb, var(--muted) 8%, transparent); }
    .trow.hov { background: color-mix(in srgb, var(--blue) 10%, transparent); }
    .empty { padding: 36px; color: var(--muted); }
    .gtable td { border: 1px solid var(--line); } .role { font-weight: 700; } .role.main { color: #7c3aed; } .role.sub { color: #d97706; } .role.none { color: var(--muted); }
    .pill { display: inline-flex; border: 1px solid; border-radius: 6px; padding: 2px 10px; font-size: 11px; font-weight: 700; white-space: nowrap; }
    .pill.blue { color: #1d4ed8; background: #eff6ff; border-color: #bfdbfe; } .pill.green { color: #047857; background: #ecfdf5; border-color: #a7f3d0; }
    .pill.amber { color: #b45309; background: #fffbeb; border-color: #fde68a; } .pill.red { color: #be123c; background: #fff1f2; border-color: #fecdd3; } .pill.gray { color: #475569; background: #f1f5f9; border-color: #cbd5e1; }
    .sla { font-weight: 700; } .sla.OnTrack, .sla.InTime { color: #059669; } .sla.Overdue { color: #e11d48; }
    .act { cursor: pointer; display: inline-grid; place-items: center; width: 32px; height: 32px; margin: 0 2px; border: 1px solid var(--line); border-radius: 6px; color: var(--blue); background: var(--inset); text-decoration: none; }
    .startbtn { cursor: pointer; display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 12px; border: 0; border-radius: 8px; background: #12a150; color: #fff; font-size: 12px; font-weight: 700; white-space: nowrap; }
    .startbtn.resume { background: var(--blue); } .startbtn.open { background: #475569; text-decoration: none; } .startbtn:disabled { background: #cbd5e1; color: #475569; cursor: not-allowed; } .startbtn .material-icons { font-size: 16px; }
    .act:hover { border-color: var(--blue); } .act .material-icons { font-size: 18px; }
  `,
})
export class TasksComponent {
  readonly typeName = typeName;
  readonly slot = slotLabel;
  readonly s = inject(OperatorStore);
  private readonly router = inject(Router);
  readonly i18n = inject(LocalizationService);
  readonly sel = SELECT;
  readonly priorities = PRIORITIES;
  readonly statuses = STATUSES;
  readonly types = TYPES;
  readonly view = signal<'kanban' | 'list'>('list');
  private readonly prefs = inject(OperatorPrefs);
  /** List columns switched on in Settings (Task ID and Actions always show). */
  col = (k: string) => this.prefs.shows('columns', k);
  readonly open = signal(false);
  readonly search = signal('');
  readonly priority = signal('');
  readonly status = signal('');
  readonly type = signal('');
  readonly activeCount = computed(() => [this.search(), this.priority(), this.status(), this.type()].filter(Boolean).length);
  readonly tabs = [
    { key: 'assigned', label: 'TASKS.STATUS_ASSIGNED', icon: 'assignment' },
    { key: 'unassigned', label: 'TASKS.STATUS_UNASSIGNED', icon: 'assignment_late' },
    { key: 'completed', label: 'TASKS.STATUS_COMPLETED', icon: 'task_alt' },
    { key: 'all', label: 'TASKS.ALL_TASKS', icon: 'format_list_numbered' },
  ] as const;

  priorityKey(p: string): string {
    return p === 'High' ? 'TASKS.PRIORITY_HIGH' : p === 'Medium' ? 'TASKS.PRIORITY_MEDIUM' : 'TASKS.PRIORITY_LOW';
  }
  statusKey(st: string): string {
    const m: Record<string, string> = {
      Unassigned: 'TASKS.STATUS_UNASSIGNED', Assigned: 'TASKS.STATUS_ASSIGNED', 'In Progress': 'TASKS.STATUS_IN_PROGRESS',
      'Arrived at Pickup': 'TASKS.STATUS_ARRIVED_PICKUP', 'Pickup Done': 'TASKS.STATUS_PICKUP_DONE', Waiting: 'TASKS.STATUS_WAITING',
      'On Hold': 'TASKS.STATUS_ON_HOLD', Completed: 'TASKS.STATUS_COMPLETED', Failed: 'TASKS.STATUS_FAILED', Cancelled: 'TASKS.STATUS_CANCELLED',
    };
    return m[st] ?? st;
  }
  slaKey(sla: string): string {
    return sla === 'On Track' ? 'TASKS.SLA_ON_TRACK' : sla === 'In Time' ? 'TASKS.SLA_IN_TIME' : sla === 'Overdue' ? 'TASKS.SLA_OVERDUE' : sla;
  }
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap);
  /** ?tab= when given; otherwise Assigned when this operator has assigned tasks, else Unassigned. */
  readonly tab = computed(() => {
    const t = this.query()?.get('tab');
    if (t === 'assigned' || t === 'unassigned' || t === 'completed' || t === 'all') return t;
    return this.counts().assigned ? 'assigned' : 'unassigned';
  });
  readonly counts = computed(() => tabCounts(this.s.tasks(), this.s.myTasks()));
  readonly inTab = computed(() => tabTasks(this.s.tasks(), this.s.myTasks(), this.tab()));
  readonly shown = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.inTab().filter(
      (t) =>
        (!q || [t.id, t.container, t.source, t.dest, t.operator, t.equipment].some((v) => (v ?? '').toLowerCase().includes(q))) &&
        (!this.priority() || t.priority === this.priority()) &&
        (!this.status() || t.status === this.status()) &&
        (!this.type() || t.type === this.type()),
    );
  });

  /** List view: a cascading task as Main with its Sub tasks under it (same as the admin Task List). */
  /**
   * List lines, each with its task's number (`gi`: alternating colour, shared hover) and `open`, what a click opens: for a
   * cascading task the step to work on now (first unfinished step in work order; the Main once all Sub tasks are done),
   * else the task itself.
   */
  readonly lines = computed(() => {
    let gi = -1;
    let open: Task | undefined;
    return taskLines(this.shown()).map((l) => {
      if (l.span) {
        gi++;
        const steps = l.t.subTasks?.length ? chainOrder(l.t).map((x) => this.s.task(x.id) ?? x) : [l.t];
        open = steps.find((x) => x.status !== 'Completed') ?? l.t;
      }
      return { ...l, gi, open: open! };
    });
  });
  readonly hoverGroup = signal(-1);
  /** Tasks on screen, a cascading group counted once. */
  readonly shownCount = computed(() => this.lines().filter((l) => l.span).length);
  icon = (st: Task['status']) => STATUS_ICON[st];
  time = hhmm;
  /** Finished or cancelled tasks are greyed out but can still be opened for their scans and history. */
  closed = (t: Task) => ['Completed', 'Failed', 'Cancelled'].includes(t.status);
  link = (t: Task) => (this.s.canOpen(t) ? ['/stacker-operator', t.status === 'On Hold' ? 'blocked' : 'task', t.id] : null);
  /** Another operator's task: no link, a "no permission" message instead. */
  guard = (t: Task) => this.s.canOpen(t) || this.s.deny(t);
  tone = (st: Task['status']) => ({ Unassigned: 'gray', Assigned: 'blue', 'In Progress': 'amber', 'Arrived at Pickup': 'amber', 'Pickup Done': 'blue', Waiting: 'gray', 'On Hold': 'red', Completed: 'green', Failed: 'red', Cancelled: 'gray' })[st];

  /**
   * Button for a task this operator can work on: Start when not started yet (Unassigned, or Assigned and never begun),
   * Resume when it was started and left in between (In Progress, Arrived at Pickup, Pickup Done). None otherwise.
   */
  go(t: Task): 'Start' | 'Resume' | '' {
    if (!this.s.canOpen(t)) return ''; // e.g. a step of a cascading task another operator has taken
    if (t.status === 'Unassigned') return 'Start';
    if (!this.s.mine(t)) return '';
    // Assigned and already started here (Start pressed, then back / logout): Resume, like In Progress.
    if (t.status === 'Assigned') return activeTask(this.s.key()) === t.id ? 'Resume' : 'Start';
    return ['In Progress', 'Arrived at Pickup', 'Pickup Done'].includes(t.status) ? 'Resume' : '';
  }
  /** Start / Resume: opens the task; opening it sets In Progress under the signed-in operator (once, not here too). */
  begin(t: Task): void {
    if (this.go(t) === 'Resume') this.s.say(`${this.i18n.translate('OPERATOR.RESUMING_TASK')} ${t.id} (${t.container}) ${this.i18n.translate('OPERATOR.WHERE_YOU_LEFT')}`);
    void this.router.navigate(['/stacker-operator/task', t.id]);
  }

  clear(): void {
    this.s.say(this.i18n.translate('OPERATOR.FILTERS_CLEARED'), 'info');
    this.search.set('');
    this.priority.set('');
    this.status.set('');
    this.type.set('');
  }
}
