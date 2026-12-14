import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { forkJoin } from 'rxjs';
import { Task, TaskStore, TStatus, apiError, chainOrder, taskLines } from 'app/features/tasks/task-store';
import { AuthService } from 'core/services/auth/auth.service';
import { LocalizationService } from 'app/core/services/localization.service';
import { ALERTS, Scan, SCANS } from './operator.data';
import { activeTask, operatorKey, setActiveTask } from './active-task';
import { TaskApi } from 'app/features/tasks/task-api';
import { TaskNotifier, ToastKind } from 'app/features/tasks/task-notifier';
import { mapYardEvent } from 'app/features/tasks/pages/yard-events/yard-events.component';

export type OpTab = 'assigned' | 'unassigned' | 'completed' | 'all';
/** Which tab a task belongs to besides All: Unassigned, Completed, Assigned (any other open status), none if cancelled. */
const bucket = (t: Task): OpTab | '' => (t.status === 'Unassigned' ? 'unassigned' : t.status === 'Completed' ? 'completed' : t.status === 'Cancelled' ? '' : 'assigned');
/** Tasks of a tab. Assigned / Unassigned / Completed: this operator's own tasks (`mine`); All Tasks: everyone's (`all`). */
export function tabTasks(all: Task[], mine: Task[], tab: OpTab): Task[] {
  const list = tab === 'all' ? all : mine.filter((t) => bucket(t) === tab);
  // A cascading Sub task in this tab brings its whole group (Main + Subs, merged rows) so every tab shows the chain
  // the same way; the group is listed once.
  const mainOf = new Map(all.flatMap((m) => (m.subTasks ?? []).map((x) => [x.id, m] as const)));
  const groups = [...new Map(list.map((t) => mainOf.get(t.id) ?? t).map((t) => [t.id, t])).values()];
  // Completed: a cascading task only once its Main and every Sub task are completed.
  return tab === 'completed' ? groups.filter((g) => [g, ...(g.subTasks ?? [])].every((x) => x.status === 'Completed')) : groups;
}
/**
 * Tab counts = tasks the tab lists, a cascading task (Main + its Sub tasks) counted as ONE task; the Sub tasks the
 * API also lists on their own are not counted again.
 */
export function tabCounts(all: Task[], mine: Task[]): Record<OpTab, number> {
  const n = (k: OpTab) => taskLines(tabTasks(all, mine, k)).filter((l) => l.span).length;
  return { assigned: n('assigned'), unassigned: n('unassigned'), completed: n('completed'), all: n('all') };
}

export interface ModalAction {
  label: string;
  tone?: 'primary' | 'danger' | 'ghost' | 'green';
  run?: () => void;
}
export interface Modal {
  icon: string;
  tone: 'info' | 'warn' | 'danger' | 'ok';
  title: string;
  body: string;
  actions: ModalAction[];
}

export const STATUS_ICON: Record<TStatus, string> = {
  Unassigned: 'person_off',
  Assigned: 'pending_actions',
  'In Progress': 'play_circle',
  'Arrived at Pickup': 'place',
  'Pickup Done': 'inventory',
  Waiting: 'lock_clock',
  'On Hold': 'block',
  Completed: 'task_alt',
  Failed: 'error',
  Cancelled: 'cancel',
};
/** Statuses the operator can still work on (or see blocked). */
const OPEN: TStatus[] = ['Unassigned', 'Assigned', 'In Progress', 'Arrived at Pickup', 'Pickup Done', 'Waiting', 'On Hold'];
/** Statuses the operator can start from. */
export const STARTABLE: TStatus[] = ['Unassigned', 'Assigned', 'In Progress', 'Arrived at Pickup', 'Pickup Done'];
/** Statuses once the operator has opened the task, in step order. */
const WORKING: TStatus[] = ['In Progress', 'Arrived at Pickup', 'Pickup Done'];

export const hhmm = (ms?: number): string => (ms ? new Date(ms).toTimeString().slice(0, 5) : '--');
export const stamp = (ms?: number): string => (ms ? new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '--');

/**
 * Operator-side state. Tasks are the main Tasks module's tasks (the same TaskStore and fields), so a task created there
 * shows up here, and starting or completing it here updates it there. Everything else (scans, sync queue, modal) is local.
 */
@Injectable({ providedIn: 'root' })
export class OperatorStore {
  private readonly store = inject(TaskStore);
  private readonly auth = inject(AuthService);
  /** Every task (the All Tasks tab). */
  readonly tasks = computed(() => this.store.latest());
  /** The signed-in user is the operator. */
  readonly name = this.auth.userName;
  /** Key of this operator's remembered unfinished task (survives logout, reopened on the next login). */
  readonly key = (): string => operatorKey(this.auth);
  /** The task is this operator's: assigned to them, or completed by them (matched by name, or by user id). */
  mine(t: Task): boolean {
    const id = this.auth.getUserId();
    return (t.operator ?? '').trim().toLowerCase() === this.name().trim().toLowerCase() || (!!id && t.operatorId === id);
  }
  /** The whole cascading task (Main + all Sub tasks, latest status) that `t` belongs to; just [t] for a normal task. */
  chainOf(t: Task): Task[] {
    const all = this.tasks();
    const main = all.find((m) => m.id === t.id && m.subTasks?.length) ?? all.find((m) => m.subTasks?.some((x) => x.id === t.id));
    return main ? [main, ...(main.subTasks ?? [])].map((x) => all.find((y) => y.id === x.id) ?? x) : [t];
  }
  /**
   * The earlier step of a cascading task that is not completed yet, so `t` cannot be worked on (only viewed) until it is.
   * Work order: first Sub ... last Sub, then Main. Undefined for a normal task or when every earlier step is done.
   */
  waitingFor(t: Task): Task | undefined {
    const chain = this.chainOf(t);
    if (chain.length < 2) return undefined;
    const order = chainOrder(chain[0]).map((x) => chain.find((y) => y.id === x.id) ?? x);
    return order.slice(0, order.findIndex((x) => x.id === t.id)).find((x) => x.status !== 'Completed');
  }
  /** The steps of `t`'s cascading task after `t` that are not completed yet, in work order (empty for a normal task). */
  stepsAfter(t: Task): Task[] {
    const chain = this.chainOf(t);
    if (chain.length < 2) return [];
    const order = chainOrder(chain[0]).map((x) => chain.find((y) => y.id === x.id) ?? x);
    return order.slice(order.findIndex((x) => x.id === t.id) + 1).filter((x) => x.status !== 'Completed');
  }
  /**
   * A cascading task this operator has started (a step done or in progress) and not finished: it has to be completed,
   * Main included, before any other task can be started. Its remaining steps, in work order; empty when there is none.
   */
  readonly unfinishedChain = computed(() => {
    for (const m of this.tasks().filter((x) => x.subTasks?.length)) {
      const chain = this.chainOf(m);
      if (!chain.some((x) => this.mine(x))) continue;
      const started = chain.some((x) => x.status === 'Completed' || WORKING.includes(x.status));
      const left = chainOrder(chain[0]).map((x) => chain.find((y) => y.id === x.id) ?? x).filter((x) => x.status !== 'Completed');
      if (started && left.length) return left;
    }
    return [] as Task[];
  });
  /** Set when another task cannot be started yet: the step of the unfinished cascading task to finish first. */
  finishFirst(t: Task): Task | undefined {
    const left = this.unfinishedChain();
    return left.length && !left.some((x) => x.id === t.id) ? left[0] : undefined;
  }
  /** "Sub 1", "Sub 2" ... "Main": a step's name in its cascading task (work order). */
  stepName(t: Task): string {
    const chain = this.chainOf(t);
    if (chain.length < 2) return t.id;
    const order = chainOrder(chain[0]);
    const i = order.findIndex((x) => x.id === t.id);
    return i === order.length - 1 ? 'Main' : `Sub ${i + 1}`;
  }
  /**
   * Who can open a task: its own operator; an unassigned task anyone can pick up. A cascading task is ONE job for ONE
   * operator: once any of its steps has an operator, every step belongs to that operator only.
   */
  canOpen(t: Task): boolean {
    // A step back at Unassigned (operator cancelled it) is nobody's, even if the server still carries the old name.
    const owner = this.chainOf(t).find((x) => x.status !== 'Unassigned' && x.operator && x.operator !== 'Unassigned');
    if (owner) return this.mine(owner);
    return t.status === 'Unassigned' || this.mine(t);
  }
  /** This operator's tasks: their assigned / completed ones plus the unassigned ones anyone can take. */
  readonly myTasks = computed(() => this.tasks().filter((t) => this.canOpen(t)));
  /** Someone else's task: says so instead of opening it. */
  deny(t: Task): void {
    this.confirm({
      icon: 'lock',
      tone: 'warn',
      title: this.i18n.translate('OPERATOR.DENY_OPEN_TITLE'),
      body: `${t.id} (${t.container}) ${this.i18n.translate('OPERATOR.BELONGS_TO')} ${t.operator || this.i18n.translate('OPERATOR.ANOTHER_OPERATOR')}. ${this.i18n.translate('OPERATOR.ONLY_THAT_OPERATOR')}`,
      actions: [{ label: this.i18n.translate('COMMON.OK') }],
    });
  }
  /** Tasks this operator completed since midnight. */
  readonly completedToday = computed(() => {
    const midnight = new Date().setHours(0, 0, 0, 0);
    return this.myTasks().filter((t) => t.status === 'Completed' && (t.completedAt ?? 0) >= midnight).length;
  });
  readonly loading = this.store.loading;
  readonly error = this.store.error;
  readonly scans = signal<Scan[]>([...SCANS]);
  readonly online = signal(true);
  readonly duty = signal<'On Duty' | 'On Break'>('On Duty');
  readonly shiftEnded = signal(false);
  readonly queue = signal({ tasks: 0, scans: 0, failed: 0, lastSync: '--' });
  readonly modal = signal<Modal | null>(null);
  readonly alerts = ALERTS;

  /** Task counts per Tasks-screen tab (Home cards show the same numbers). */
  readonly counts = computed(() => tabCounts(this.tasks(), this.myTasks()));
  /** This operator's tasks still to do (open statuses). */
  readonly pending = computed(() => this.myTasks().filter((t) => OPEN.includes(t.status)));

  task(id: string): Task | undefined {
    return this.tasks().find((t) => t.id === id);
  }
  refresh(): void {
    this.store.refresh();
  }

  constructor() {
    // The remembered unfinished task is forgotten once it is finished / cancelled or given to another operator (here or in
    // the main module). Not on Assigned: right after Start the list still says Assigned until In Progress comes back.
    effect(() => {
      const id = activeTask(this.key());
      const t = id ? this.task(id) : undefined;
      if (t && (['Completed', 'Cancelled', 'Failed'].includes(t.status) || !this.canOpen(t))) setActiveTask(this.key(), null);
    });
    // Stacker pick / drop already reported by the yard: GET /yard-events/recent (latest 50) once per change of this operator's
    // open tasks or their status (a new task arrives, a pick moved one on), not on a timer.
    effect(() => {
      const open = this.pending().filter((t) => this.mine(t));
      const sig = open.map((t) => `${t.id}:${t.status}`).sort().join(',');
      if (!sig || sig === this.yardChecked) return;
      this.yardChecked = sig;
      untracked(() => this.api.recentYardEvents(50).subscribe({ next: (items) => this.autoProgress(items.map(mapYardEvent)), error: () => undefined }));
    });
  }
  private readonly api = inject(TaskApi);
  private readonly notifier = inject(TaskNotifier);
  private readonly i18n = inject(LocalizationService);
  private yardChecked = '';
  /** Asks GET /yard-events/recent again (timer in the operator layout), only while one of my tasks is started and not done. */
  recheckYard(): void {
    if (!this.pending().some((t) => this.mine(t) && STARTABLE.includes(t.status) && !this.waitingFor(t))) return;
    this.api.recentYardEvents(50).subscribe({ next: (items) => this.autoProgress(items.map(mapYardEvent)), error: () => undefined });
  }
  /** Short confirmation for the operator (toast at the top of the screen). */
  say(message: string, kind: ToastKind = 'success'): void {
    this.notifier.show(message, kind);
  }

  /**
   * From the yard's own pick events, without a button press: a pick of the task's container after the task was created
   * sets In Progress. A drop never completes the task here: only Confirm Drop (and Yes when the yard has no event) does,
   * because completing is what updates the container's yard location in Inventory. Locked cascading steps wait.
   */
  autoProgress(events: ReturnType<typeof mapYardEvent>[]): void {
    const norm = (x: string) => x.replace(/\s+/g, '').toUpperCase();
    for (const t of this.pending().filter((x) => this.mine(x) && STARTABLE.includes(x.status) && !this.waitingFor(x))) {
      const mine = events
        .filter((e) => norm(e.container) === norm(t.container) && Date.parse(e.at) >= (t.created ?? 0))
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
      const pick = mine.find((e) => e.pickup || e.status === 'PICK');
      if (pick && (t.status === 'Unassigned' || t.status === 'Assigned')) this.pickup(t, true);
    }
  }

  /**
   * Start (the task list's Start, or opening a task to work on it): POST /tasks/{id}/status In Progress with the
   * signed-in operator, so the task shows their name. Already In Progress: nothing is sent. The other steps of a
   * cascading task without an operator are assigned to them too (one job, one operator). Confirm Drop then completes it.
   */
  start(t: Task): void {
    setActiveTask(this.key(), t.id);
    if (WORKING.includes(t.status)) return;
    const me = this.name();
    const rest = this.chainOf(t).filter((x) => x.id !== t.id && (!x.operator || x.operator === 'Unassigned')).map((x) => x.id);
    if (rest.length) this.store.assign(rest, me).subscribe({ error: (e) => this.fail(e) });
    this.store.setStatus(t.id, 'In Progress', me).subscribe({
      next: () => this.say(`${this.i18n.translate('TASKS.TASK_PREFIX')} ${t.id} ${this.i18n.translate('OPERATOR.IS_IN_PROGRESS_PICK')} ${t.container} ${this.i18n.translate('OPERATOR.AT_LOWER')} ${t.source} ${this.i18n.translate('OPERATOR.DROP_AT')} ${t.dest}.`),
      error: (e) => this.fail(e),
    });
  }
  /**
   * Cancel Task on the execution screen: the task goes back to Unassigned (no operator), so every operator sees it and
   * can start it. A cascading task is one job: its other steps not started yet (Assigned) are released with it.
   */
  release(t: Task): void {
    setActiveTask(this.key(), null);
    const steps = [t, ...this.chainOf(t).filter((x) => x.id !== t.id && x.status === 'Assigned')].filter((x) => x.status === 'Assigned' || WORKING.includes(x.status));
    if (!steps.length) return;
    forkJoin(steps.map((x) => this.store.setStatus(x.id, 'Unassigned'))).subscribe({
      next: () => this.say(`${this.i18n.translate('TASKS.TASK_PREFIX')} ${t.id} ${this.i18n.translate('OPERATOR.TASK_RELEASED_NOTE')}`, 'info'),
      error: (e) => this.fail(e),
    });
  }
  /** Step 2, Pickup (container scanned and confirmed): the task becomes In Progress. Never moves a task backwards. */
  pickup(t: Task, auto = false): void {
    if (t.status === 'Unassigned' || t.status === 'Assigned')
      this.store.setStatus(t.id, 'In Progress', t.operator === 'Unassigned' ? this.name() : t.operator).subscribe({
        next: () => this.say(auto
          ? `${t.container}: ${this.i18n.translate('OPERATOR.YARD_REPORTED_PICKUP')} ${t.id} ${this.i18n.translate('OPERATOR.NOW_IN_PROGRESS_DROP')} ${t.dest}.`
          : `${this.i18n.translate('OPERATOR.PICKUP_CONFIRMED_FOR')} ${t.container}. ${this.i18n.translate('OPERATOR.NEXT_DROP_AT')} ${t.dest}.`),
        error: (e) => this.fail(e),
      });
  }

  /**
   * The server already has the task Completed (GET /tasks/{id}/status, from the yard's drop): no complete call is sent,
   * the tablet just logs the pick + drop, forgets the open task and reloads the list.
   */
  completedOnServer(t: Task): void {
    const time = hhmm(Date.now());
    setActiveTask(this.key(), null);
    const mk = (action: Scan['action']): Scan => ({ time, container: t.container, type: t.type, action, ok: true });
    this.scans.update((l) => [mk('Drop'), mk('Pick Up'), ...l]);
    this.refresh();
  }

  /** Completes the task in the main module and logs the pick + drop; counts them as queued if offline. */
  complete(t: Task): void {
    const time = hhmm(Date.now());
    setActiveTask(this.key(), null);
    const mk = (action: Scan['action']): Scan => ({ time, container: t.container, type: t.type, action, ok: true });
    this.store.completeThrough(t, t.operator === 'Unassigned' ? this.name() : t.operator).subscribe({ error: (e) => this.fail(e) }); // sends any step the screen skipped
    this.scans.update((l) => [mk('Drop'), mk('Pick Up'), ...l]);
    if (!this.online()) this.queue.update((q) => ({ ...q, tasks: q.tasks + 1, scans: q.scans + 2 }));
  }

  logManual(container: string, type: string): void {
    this.scans.update((l) => [{ time: hhmm(Date.now()), container, type, action: 'Manual', ok: true }, ...l]);
    if (!this.online()) this.queue.update((q) => ({ ...q, scans: q.scans + 1 }));
  }

  setOnline(on: boolean): void {
    this.online.set(on);
    if (!on) this.confirm({ icon: 'wifi_off', tone: 'danger', title: this.i18n.translate('OPERATOR.OFFLINE_TITLE'), body: this.i18n.translate('OPERATOR.OFFLINE_BODY'), actions: [{ label: this.i18n.translate('COMMON.OK'), tone: 'primary' }] });
  }

  sync(): void {
    this.queue.set({ tasks: 0, scans: 0, failed: 0, lastSync: stamp(Date.now()) });
    this.online.set(true);
    this.refresh();
    this.say(this.i18n.translate('OPERATOR.ALL_UPDATES_SENT'));
  }

  fail(err: unknown): void {
    this.confirm({ icon: 'error', tone: 'danger', title: this.i18n.translate('OPERATOR.COULD_NOT_UPDATE_TASK'), body: apiError(err), actions: [{ label: this.i18n.translate('COMMON.OK') }] });
  }
  confirm(m: Modal): void {
    this.modal.set(m);
  }
  closeModal(): void {
    this.modal.set(null);
  }
}
