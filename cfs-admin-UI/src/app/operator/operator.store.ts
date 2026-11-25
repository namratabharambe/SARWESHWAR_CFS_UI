import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { concat, defer } from 'rxjs';
import { Task, TaskStore, TStatus, apiError, chainOrder } from 'app/features/tasks/task-store';
import { AuthService } from 'core/auth/auth.service';
import { ALERTS, Scan, SCANS } from './operator.data';
import { activeTask, operatorKey, setActiveTask } from './active-task';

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
    const owner = this.chainOf(t).find((x) => x.operator && x.operator !== 'Unassigned');
    if (owner) return this.mine(owner);
    return t.status === 'Unassigned' || this.mine(t);
  }
  /** This operator's tasks: their assigned / completed ones plus the unassigned ones anyone can take. */
  readonly myTasks = computed(() => this.tasks().filter((t) => this.canOpen(t)));
  /** Someone else's task: says so instead of opening it. */
  deny(t: Task): void {
    this.confirm({ icon: 'lock', tone: 'warn', title: 'You do not have permission to open this task', body: `${t.id} (${t.container}) belongs to ${t.operator || 'another operator'}. Only that operator can open it.`, actions: [{ label: 'OK' }] });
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
  }

  /**
   * Opening (or pressing Start on) a task moves it to In Progress in the main module. An unassigned task is first
   * assigned to the signed-in operator, so its history shows Assigned -> In Progress.
   */
  start(t: Task): void {
    const me = t.operator === 'Unassigned' ? this.name() : t.operator;
    // Cascading task: the operator who starts any step takes the whole chain. Every other step without an operator
    // (Unassigned, or Waiting for the step before it) is assigned to them in one call, the same bulk assign the
    // Task List uses for a cascading task.
    const rest = this.chainOf(t).filter((x) => x.id !== t.id && (!x.operator || x.operator === 'Unassigned')).map((x) => x.id);
    if (rest.length) this.store.assign(rest, me).subscribe({ error: (e) => this.fail(e) });
    const go =
      t.status === 'Unassigned' ? concat(this.store.setStatus(t.id, 'Assigned', me), defer(() => this.store.setStatus(t.id, 'In Progress', me)))
      : t.status === 'Assigned' ? this.store.setStatus(t.id, 'In Progress', me)
      : null;
    go?.subscribe({ error: (e) => this.fail(e) });
    if (go || WORKING.includes(t.status)) setActiveTask(this.key(), t.id);
  }
  /** Cancelling from the execution screen puts the task back to Assigned. */
  release(t: Task): void {
    setActiveTask(this.key(), null);
    if (WORKING.includes(t.status)) this.store.setStatus(t.id, 'Assigned').subscribe({ error: (e) => this.fail(e) });
  }
  /**
   * An operator step done, shown at once in the Task List: "Arrived at Pickup" after Go to Pickup, "Pickup Done" after
   * the scan and Confirm Pickup. Never moves a task backwards.
   */
  step(t: Task, status: 'Arrived at Pickup' | 'Pickup Done'): void {
    if (WORKING.indexOf(t.status) < WORKING.indexOf(status)) this.store.setStatus(t.id, status).subscribe({ error: (e) => this.fail(e) });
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
    if (!on) this.confirm({ icon: 'wifi_off', tone: 'danger', title: 'Network Connection Lost', body: 'You are working offline. Completed tasks and scans are saved on this tablet and sent automatically when the connection returns. New moves are paused.', actions: [{ label: 'OK', tone: 'primary' }] });
  }

  sync(): void {
    this.queue.set({ tasks: 0, scans: 0, failed: 0, lastSync: stamp(Date.now()) });
    this.online.set(true);
    this.refresh();
  }

  fail(err: unknown): void {
    this.confirm({ icon: 'error', tone: 'danger', title: 'Could not update the task', body: apiError(err), actions: [{ label: 'OK' }] });
  }
  confirm(m: Modal): void {
    this.modal.set(m);
  }
  closeModal(): void {
    this.modal.set(null);
  }
}
