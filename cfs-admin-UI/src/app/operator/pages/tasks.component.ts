import { typeName } from 'app/features/tasks/task-models';
import { Component, computed, inject, signal } from '@angular/core';
import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PRIORITIES, STATUSES, Task, TYPES, chainOrder, taskLines } from 'app/features/tasks/task-store';
import { OperatorStore, STATUS_ICON, hhmm } from '../operator.store';
import { OperatorPrefs } from '../operator-prefs';
import { activeTask } from '../active-task';

const SELECT =
  'h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer';

/** Screen 03: assigned tasks as a list (default) or Kanban cards, with the same search + Filters bar as the other pages. */
@Component({
  selector: 'op-tasks',
  imports: [RouterLink],
  template: `
    <!-- Tabs: Assigned (has an operator, not finished), Unassigned, Completed, All (?tab=unassigned|completed|all) -->
    <nav class="tabs" role="tablist">
      @for (b of tabs; track b.key) {
        <a role="tab" [class.on]="tab() === b.key" [attr.aria-selected]="tab() === b.key" routerLink="." [queryParams]="{ tab: b.key }">
          <span class="material-icons">{{ b.icon }}</span>{{ b.label }}<b>{{ counts()[b.key] }}</b>
        </a>
      }
    </nav>

    <!-- Filter bar (same pattern as the Tasks page) -->
    <section class="op-card fbar">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="relative min-w-[220px] flex-1 max-w-sm">
          <span class="material-icons-outlined absolute left-3 top-2.5 text-sm text-slate-400">search</span>
          <input type="text" [value]="search()" (input)="search.set($any($event.target).value)" placeholder="Search by task, container, block, operator..."
            class="h-9 w-full rounded-xl border border-slate-200 bg-white/90 pl-9 pr-4 text-xs font-medium text-slate-900 placeholder-slate-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-500" />
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex h-9 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-800 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300" title="Total tasks">
            <span class="material-icons-outlined text-sm">assignment</span><span>Total Tasks</span><b class="text-base">{{ counts().all }}</b>
          </div>
          @if (open()) {
            <select [class]="sel" [value]="priority()" (change)="priority.set($any($event.target).value)" aria-label="Priority">
              <option value="">Priority: All</option>@for (p of priorities; track p) { <option>{{ p }}</option> }
            </select>
            <select [class]="sel" [value]="status()" (change)="status.set($any($event.target).value)" aria-label="Status">
              <option value="">Status: All</option>@for (x of statuses; track x) { <option>{{ x }}</option> }
            </select>
            <select [class]="sel" [value]="type()" (change)="type.set($any($event.target).value)" aria-label="Container type">
              <option value="">Type: All</option>@for (t of types; track t) { <option [value]="t">{{ typeName(t) }}</option> }
            </select>
            @if (activeCount() > 0) {
              <span class="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">{{ activeCount() }} active</span>
              <button type="button" (click)="clear()" class="flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer" title="Clear active filters">
                <span class="material-icons text-sm">refresh</span><span>Clear</span>
              </button>
            }
            <button type="button" (click)="open.set(false)" class="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 cursor-pointer" aria-label="Close filters" title="Close filters"><span class="material-icons text-sm">close</span></button>
          } @else {
            <button type="button" (click)="open.set(true)" class="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer">
              <span class="material-icons-outlined text-sm text-blue-600">tune</span><span>Filters</span>
              @if (activeCount() > 0) { <span class="rounded-full bg-blue-600 px-1.5 text-[10px] text-white">{{ activeCount() }}</span> }
              <span class="material-icons text-sm text-slate-400">expand_more</span>
            </button>
          }
          <button type="button" (click)="s.refresh(); s.say('Refreshing your task list…', 'info')" class="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 cursor-pointer" aria-label="Refresh" title="Refresh"><span class="material-icons text-sm" [class.spin]="s.loading()">refresh</span></button>
          <!-- View switch: symbols only -->
          <div class="seg" role="group" aria-label="View">
            <button type="button" [class.on]="view() === 'kanban'" [attr.aria-pressed]="view() === 'kanban'" aria-label="Kanban view" title="Kanban view" (click)="view.set('kanban')"><span class="material-icons">view_kanban</span></button>
            <button type="button" [class.on]="view() === 'list'" [attr.aria-pressed]="view() === 'list'" aria-label="List view" title="List view" (click)="view.set('list')"><span class="material-icons">view_list</span></button>
          </div>
        </div>
      </div>
    </section>

    <p class="op-sub count">{{ shownCount() }} of {{ counts()[tab()] }} tasks{{ s.loading() ? ' · loading...' : '' }}</p>

    @if (view() === 'kanban') {
      <div class="op-grid m2 d3">
        @for (l of lines(); track l.t.id) {
          @let t = l.t;
          <a [class]="'op-card task p-' + t.priority.toLowerCase() + (closed(t) ? ' done' : '')" [routerLink]="link(t)" (click)="guard(t)" style="cursor:pointer">
            <div class="op-row op-between">
              <b class="op-mono big">{{ t.container }}</b>
              <span class="op-chip" [class]="'op-chip ' + t.priority.toLowerCase()">{{ t.priority }}</span>
            </div>
            <div class="op-row op-between">
              <span class="op-muted">{{ t.id }} &middot; {{ typeName(t.type) }}</span>
              <span class="op-chip orange"><span class="material-icons" style="font-size:14px">timer</span>Due {{ time(t.due) }}</span>
            </div>
            <div class="route"><span>{{ slot(t.source, t.containerSize) }}</span><span class="material-icons">arrow_forward</span><span>{{ slot(t.dest, t.containerSize) }}</span></div>
            <div class="pos op-muted"><span>{{ t.equipment || 'No equipment' }}</span><span>{{ t.operator }}</span></div>
            <div class="op-row">
              <span class="material-icons st" [title]="t.status">{{ icon(t.status) }}</span>
              <span class="op-muted">{{ t.status }}</span>
              @if (t.sla === 'Overdue') { <span class="op-chip red">Overdue</span> }
            </div>
            @if (go(t)) {
              <button type="button" class="op-btn block" [disabled]="!!s.waitingFor(t) || !!s.finishFirst(t)" [class.green]="go(t) === 'Start'" (click)="$event.preventDefault(); $event.stopPropagation(); begin(t)"><span class="material-icons">{{ go(t) === 'Resume' ? 'replay' : 'play_arrow' }}</span>{{ go(t) }}</button>
            }
          </a>
        } @empty { <p class="op-muted">No tasks match the filters.</p> }
      </div>
    } @else {
      <div class="op-card tcard">
        <table class="gtable">
          <thead>
            <tr>@if (col('start')) {<th>Start</th>}<th>Task ID</th>@if (col('status')) {<th>Status</th>}@if (col('cascading')) {<th>Cascading</th>}@if (col('container')) {<th>Container</th>}@if (col('type')) {<th>Type</th>}@if (col('priority')) {<th>Priority</th>}@if (col('due')) {<th>Due</th>}@if (col('source')) {<th>Source</th>}@if (col('dest')) {<th>Destination</th>}@if (col('equipment')) {<th>Equipment</th>}@if (col('operator')) {<th>Operator</th>}@if (col('sla')) {<th>SLA</th>}@if (col('actions')) {<th>Actions</th>}</tr>
          </thead>
          <tbody>
            @for (l of lines(); track l.t.id) {
              @let t = l.t;
              <!-- One task = one block: a cascading task's rows share one colour, light up together and open as one -->
              <tr class="trow" [class.alt]="l.gi % 2" [class.hov]="hoverGroup() === l.gi" (mouseenter)="hoverGroup.set(l.gi)" (mouseleave)="hoverGroup.set(-1)"
                [routerLink]="link(l.open)" (click)="guard(l.open)" title="Open {{ l.open.container }}">
                <!-- First column: Start (not started yet) or Resume (started, then left) -->
                @if (col('start')) {<td (click)="$event.stopPropagation()">@if (go(t)) {<button type="button" class="startbtn" [disabled]="!!s.waitingFor(t) || !!s.finishFirst(t)" [class.resume]="go(t) === 'Resume'" (click)="$event.preventDefault(); $event.stopPropagation(); begin(t)" [title]="s.finishFirst(t) ? 'Finish your cascading task first: ' + s.stepName(s.finishFirst(t)!) + ' (' + s.finishFirst(t)!.id + ')' : s.waitingFor(t) ? 'Locked: complete ' + s.stepName(s.waitingFor(t)!) + ' first' : go(t) === 'Resume' ? 'Continue this task where you left off' : 'Assign this task to me and start it'"><span class="material-icons">{{ go(t) === 'Resume' ? 'replay' : 'play_arrow' }}</span>{{ go(t) }}</button>}</td>}
                @if (l.span) {<td class="nowrap" [attr.rowspan]="l.span">{{ t.id }}</td>}
                @if (col('status')) {<td><span [class]="'pill ' + tone(t.status)">{{ t.status }}</span></td>}
                @if (col('cascading')) {<td class="role" [class]="l.role === 'Sub' ? 'sub' : l.role ? 'main' : 'none'" [title]="l.role === 'Sub' ? t.id : ''">{{ l.role || '—' }}</td>}
                @if (col('container')) {<td class="mono">{{ t.container }}</td>}
                @if (col('type') && l.span) {<td [attr.rowspan]="l.span">{{ typeName(t.type) }}</td>}
                @if (col('priority') && l.span) {<td [attr.rowspan]="l.span"><span [class]="'pill ' + (t.priority === 'High' ? 'red' : t.priority === 'Medium' ? 'blue' : 'gray')">{{ t.priority }}</span></td>}
                @if (col('due')) {<td class="nowrap">{{ time(t.due) }}</td>}
                @if (col('source')) {<td class="nowrap">{{ slot(t.source, t.containerSize) }}</td>}
                @if (col('dest')) {<td class="nowrap">{{ slot(t.dest, t.containerSize) }}</td>}
                @if (col('equipment')) {<td>{{ t.equipment || '-' }}</td>}
                @if (col('operator') && l.span) {<td class="nowrap" [attr.rowspan]="l.span">{{ l.op }}</td>}
                @if (col('sla')) {<td [class]="'sla ' + t.sla.replace(' ', '')">{{ t.sla }}</td>}
                @if (col('actions')) {
                <td (click)="$event.stopPropagation()">
                  @if (s.canOpen(t)) {
                  <a class="act" [routerLink]="link(t)" title="Open task" aria-label="Open task"><span class="material-icons">open_in_new</span></a>
                  <a class="act" [routerLink]="link(t)" [queryParams]="{ tab: 'scan' }" title="Scans" aria-label="Scans"><span class="material-icons">qr_code_scanner</span></a>
                  <a class="act" [routerLink]="link(t)" [queryParams]="{ tab: 'history' }" title="History" aria-label="History"><span class="material-icons">history</span></a>
                  } @else {
                  <button type="button" class="act" (click)="s.deny(t)" title="Only {{ t.operator }} can open this task" aria-label="No permission"><span class="material-icons">lock</span></button>
                  }
                </td>
                }
              </tr>
            } @empty { <tr><td colspan="20" class="empty">No tasks match the filters.</td></tr> }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: `
    .tabs { display: flex; gap: 6px; margin-bottom: 10px; border-bottom: 1px solid var(--line); overflow-x: auto; }
    .tabs a { display: flex; align-items: center; gap: 6px; padding: 10px 14px; font-size: 13px; font-weight: 700; color: var(--muted); text-decoration: none; border-bottom: 3px solid transparent; margin-bottom: -1px; white-space: nowrap; }
    .tabs a .material-icons { font-size: 18px; } .tabs a b { background: var(--inset); color: var(--head); border-radius: 999px; padding: 0 8px; font-size: 11px; }
    .tabs a.on { color: var(--blue); border-bottom-color: var(--blue); } .tabs a.on b { background: var(--blue); color: #fff; }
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
    .trow { cursor: pointer; transition: background .12s; } .trow.alt { background: color-mix(in srgb, var(--muted) 8%, transparent); }
    .trow.hov { background: color-mix(in srgb, var(--blue) 10%, transparent); }
    .empty { padding: 36px; color: var(--muted); }
    .gtable td { border: 1px solid var(--line); } .role { font-weight: 700; } .role.main { color: #7c3aed; } .role.sub { color: #d97706; } .role.none { color: var(--muted); }
    .pill { display: inline-flex; border: 1px solid; border-radius: 6px; padding: 2px 10px; font-size: 11px; font-weight: 700; white-space: nowrap; }
    .pill.blue { color: #1d4ed8; background: #eff6ff; border-color: #bfdbfe; } .pill.green { color: #047857; background: #ecfdf5; border-color: #a7f3d0; }
    .pill.amber { color: #b45309; background: #fffbeb; border-color: #fde68a; } .pill.red { color: #be123c; background: #fff1f2; border-color: #fecdd3; } .pill.gray { color: #475569; background: #f1f5f9; border-color: #cbd5e1; }
    .sla { font-weight: 700; } .sla.OnTrack, .sla.InTime { color: #059669; } .sla.Overdue { color: #e11d48; }
    .act { cursor: pointer; display: inline-grid; place-items: center; width: 32px; height: 32px; margin: 0 2px; border: 1px solid var(--line); border-radius: 6px; color: var(--blue); background: var(--inset); text-decoration: none; }
    .startbtn { cursor: pointer; display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 12px; border: 0; border-radius: 8px; background: #12a150; color: #fff; font-size: 12px; font-weight: 700; white-space: nowrap; }
    .startbtn.resume { background: var(--blue); } .startbtn:disabled { background: #cbd5e1; color: #475569; cursor: not-allowed; } .startbtn .material-icons { font-size: 16px; }
    .act:hover { border-color: var(--blue); } .act .material-icons { font-size: 18px; }
  `,
})
export class TasksComponent {
  readonly typeName = typeName;
  readonly slot = slotLabel;
  readonly s = inject(OperatorStore);
  private readonly router = inject(Router);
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
    { key: 'assigned', label: 'Assigned', icon: 'assignment' },
    { key: 'unassigned', label: 'Unassigned', icon: 'assignment_late' },
    { key: 'completed', label: 'Completed', icon: 'task_alt' },
    { key: 'all', label: 'All Tasks', icon: 'format_list_numbered' },
  ] as const;
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap);
  /** ?tab= when given; otherwise Assigned when this operator has assigned tasks, else Unassigned. */
  readonly tab = computed(() => {
    const t = this.query()?.get('tab');
    if (t === 'assigned' || t === 'unassigned' || t === 'completed' || t === 'all') return t;
    return this.counts().assigned ? 'assigned' : 'unassigned';
  });
  /** Which tab a task belongs to besides All: Unassigned, Completed, Assigned (any other open status), none if cancelled. */
  private bucket(t: Task): 'assigned' | 'unassigned' | 'completed' | '' {
    return t.status === 'Unassigned' ? 'unassigned' : t.status === 'Completed' ? 'completed' : t.status === 'Cancelled' ? '' : 'assigned';
  }
  /** Tasks of a tab. Assigned / Unassigned / Completed: this operator's own tasks; All Tasks: everyone's (others' cannot be opened). */
  private tabTasks(tab: 'assigned' | 'unassigned' | 'completed' | 'all'): Task[] {
    const list = tab === 'all' ? this.s.tasks() : this.s.myTasks().filter((t) => this.bucket(t) === tab);
    // A cascading Sub task in this tab brings its whole group (Main + Subs, merged rows) so every tab shows the chain
    // the same way; the group is listed once.
    const mainOf = new Map(this.s.tasks().flatMap((m) => (m.subTasks ?? []).map((x) => [x.id, m] as const)));
    const groups = [...new Map(list.map((t) => mainOf.get(t.id) ?? t).map((t) => [t.id, t])).values()];
    // Completed: a cascading task only once its Main and every Sub task are completed.
    return tab === 'completed' ? groups.filter((g) => [g, ...(g.subTasks ?? [])].every((x) => x.status === 'Completed')) : groups;
  }
  /**
   * Tab counts = tasks the tab lists, a cascading task (Main + its Sub tasks) counted as ONE task; the Sub tasks the
   * API also lists on their own are not counted again.
   */
  readonly counts = computed(() => {
    const n = (k: 'assigned' | 'unassigned' | 'completed' | 'all') => taskLines(this.tabTasks(k)).filter((l) => l.span).length;
    return { assigned: n('assigned'), unassigned: n('unassigned'), completed: n('completed'), all: n('all') };
  });
  readonly inTab = computed(() => this.tabTasks(this.tab()));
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
  /** Start: assigns it to the signed-in operator (if unassigned), sets In Progress and opens it. Resume: opens it again. */
  begin(t: Task): void {
    this.s.say(this.go(t) === 'Resume' ? `Resuming task ${t.id} (${t.container}) where you left it.` : `Task ${t.id} started. Go to ${t.source} to pick up ${t.container}.`);
    this.s.start(t);
    void this.router.navigate(['/stacker-operator/task', t.id]);
  }

  clear(): void {
    this.s.say('Filters cleared. Showing all tasks.', 'info');
    this.search.set('');
    this.priority.set('');
    this.status.set('');
    this.type.set('');
  }
}
